import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './server/db';
import { booksDb } from './server/booksDb';
import { app, ensureServerlessAppReady, isRailwayMirrorHost, resolveCanonicalSiteOrigin } from './server/app';
import { injectSeoIntoHtml } from './server/seoRenderer';
import { isAllowedCorsOrigin } from './server/middleware';
import { consumeWsTicket } from './server/security';
import { setWsBroadcaster } from './server/routes/pmsOperations';
import { setExtensionWsBroadcaster } from './server/routes/extension';
import { startPromoAutomationScheduler, stopPromoAutomationScheduler } from './server/promoAutomation';
import {
  setPortalVerifierWsBroadcaster,
  startPortalRecheckScheduler,
  stopPortalRecheckScheduler,
} from './server/portalVerifier';

const server = http.createServer(app);

// Real-time WebSocket hub scoped strictly by authenticated firmId with single-use ticket & origin validation
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const firmSockets = new Map<string, Set<WebSocket>>();
const MAX_WS_PER_FIRM = 100;

wss.on('connection', (ws, req) => {
  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader && !isAllowedCorsOrigin(req as unknown as express.Request, originHeader)) {
    ws.close(1008, 'Origin not allowed');
    return;
  }

  const url = new URL(req.url || '/ws', 'http://localhost');
  const ticket = url.searchParams.get('ticket') || '';
  const auth = ticket ? consumeWsTicket(ticket) : null;
  if (!auth) {
    ws.close(1008, 'Unauthorized: valid single-use WebSocket ticket required');
    return;
  }

  if (Date.parse(auth.sessionExpiresAt) <= Date.now()) {
    ws.close(1008, 'Session expired');
    return;
  }

  let set = firmSockets.get(auth.firmId);
  if (!set) {
    set = new Set();
    firmSockets.set(auth.firmId, set);
  }
  if (set.size >= MAX_WS_PER_FIRM) {
    ws.close(1008, 'Too many concurrent workspace sockets');
    return;
  }
  set.add(ws);

  ws.send(JSON.stringify({ event: 'presence:connected', payload: { userId: auth.userId, firmId: auth.firmId } }));

  ws.on('message', () => {
    // Reject arbitrary client-to-server WS frames safely without mutating state
  });

  ws.on('close', () => {
    firmSockets.get(auth.firmId)?.delete(ws);
  });
});

const broadcastToFirm = (firmId: string, event: string, payload: unknown) => {
  const sockets = firmSockets.get(firmId);
  if (!sockets) return;
  const msg = JSON.stringify({ event, payload });
  for (const client of sockets) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
};

setWsBroadcaster(broadcastToFirm);
setExtensionWsBroadcaster(broadcastToFirm);
setPortalVerifierWsBroadcaster(broadcastToFirm);

async function start() {
  await ensureServerlessAppReady();

  const PORT = Number(process.env.PORT || 3000);
  const apiOnly = process.env.API_ONLY === 'true' || process.env.BACKEND_ONLY === 'true';

  if (apiOnly) {
    app.get('*', (req, res, next) => {
      if (req.path === '/health' || req.path.startsWith('/api')) {
        return next();
      }
      return res.status(200).json({
        ok: true,
        service: 'EASYFIRMS API',
        mode: 'api-only',
        frontend: process.env.PUBLIC_FRONTEND_URL || null,
      });
    });
  } else if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api') || (req.path.includes('.') && !req.path.endsWith('.html'))) {
        return next();
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const mirrorBackend = isRailwayMirrorHost(req);
        if (mirrorBackend) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        const seoHtml = injectSeoIntoHtml(transformed, req.originalUrl, resolveCanonicalSiteOrigin(req), {
          noindexOverride: mirrorBackend,
        });
        return res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(seoHtml);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || (req.path.includes('.') && !req.path.endsWith('.html'))) {
        return next();
      }
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        const template = fs.readFileSync(indexHtml, 'utf8');
        const mirrorBackend = isRailwayMirrorHost(req);
        if (mirrorBackend) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        const seoHtml = injectSeoIntoHtml(template, req.originalUrl, resolveCanonicalSiteOrigin(req), {
          noindexOverride: mirrorBackend,
        });
        return res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(seoHtml);
      }
      return res.status(200).json({
        ok: true,
        service: 'EASYFIRMS API',
        mode: 'api-only',
        frontend: process.env.PUBLIC_FRONTEND_URL || null,
      });
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`EASYFIRMS running on http://0.0.0.0:${PORT}`);
    startPromoAutomationScheduler();
    startPortalRecheckScheduler();
  });
}

const shutdown = () => {
  stopPromoAutomationScheduler();
  stopPortalRecheckScheduler();
  try {
    db.close();
  } catch {
    // ignore close error on shutdown
  }
  try {
    booksDb.close();
  } catch {
    // ignore close error on shutdown
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export { app, ensureServerlessAppReady, server, wss, start };

const isServerlessRuntime =
  process.env.EASYFIRMS_NO_LISTEN === '1' ||
  Boolean(process.env.NETLIFY) ||
  Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

if (!isServerlessRuntime) {
  void start();
}
