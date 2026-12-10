import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import type { DesktopPreferences } from './preferences';

export interface BridgeServerHandle {
  port: number;
  baseUrl: string;
  close: () => Promise<void>;
}

function rewriteSetCookieForLoopback(headerVal: string): string {
  let updated = headerVal
    .replace(/;\s*Domain=[^;]*/gi, '')
    .replace(/;\s*Secure\b/gi, '');
  if (/;\s*SameSite=None\b/i.test(updated)) {
    updated = updated.replace(/;\s*SameSite=None\b/gi, '; SameSite=Lax');
  }
  return updated;
}

function proxyHttpRequest(
  req: express.Request,
  res: express.Response,
  targetOrigin: string,
): void {
  let targetUrl: URL;
  try {
    targetUrl = new URL(req.originalUrl, targetOrigin);
  } catch {
    res.status(400).json({ error: 'Invalid target cloud URL configured in Desktop Preferences.' });
    return;
  }

  const isHttps = targetUrl.protocol === 'https:';
  const transport = isHttps ? https : http;
  const outgoingHeaders: http.OutgoingHttpHeaders = { ...req.headers };
  delete outgoingHeaders['host'];
  delete outgoingHeaders['connection'];
  delete outgoingHeaders['content-length'];
  if (req.headers['content-length']) {
    outgoingHeaders['content-length'] = req.headers['content-length'];
  }
  outgoingHeaders['host'] = targetUrl.host;
  outgoingHeaders['origin'] = targetUrl.origin;
  outgoingHeaders['referer'] = `${targetUrl.origin}/`;

  const proxyReq = transport.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method: req.method,
      headers: outgoingHeaders,
      timeout: 60_000,
    },
    (proxyRes) => {
      const responseHeaders: http.OutgoingHttpHeaders = { ...proxyRes.headers };
      delete responseHeaders['transfer-encoding'];

      const rawSetCookie = proxyRes.headers['set-cookie'];
      if (Array.isArray(rawSetCookie)) {
        responseHeaders['set-cookie'] = rawSetCookie.map(rewriteSetCookieForLoopback);
      } else if (typeof rawSetCookie === 'string') {
        responseHeaders['set-cookie'] = rewriteSetCookieForLoopback(rawSetCookie);
      }

      res.writeHead(proxyRes.statusCode || 502, responseHeaders);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Upstream cloud server timed out'));
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({
        error: `Could not reach EASYFIRMS Cloud (${targetUrl.origin}): ${err.message}. Check your internet connection or switch to Embedded Local Mode in Tray -> Workspace Mode.`,
      });
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

let cachedEmbeddedApp: express.Express | null = null;
let embeddedInitPromise: Promise<express.Express> | null = null;
let embeddedLoadError: string | null = null;

async function getEmbeddedExpressApp(embeddedServerPath: string): Promise<express.Express> {
  if (cachedEmbeddedApp) return cachedEmbeddedApp;
  if (embeddedLoadError) throw new Error(embeddedLoadError);
  if (!embeddedInitPromise) {
    embeddedInitPromise = (async () => {
      process.env.EASYFIRMS_NO_LISTEN = '1';
      if (!process.env.NODE_ENV) {
        process.env.NODE_ENV = 'production';
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require(embeddedServerPath) as {
        app: express.Express;
        ensureServerlessAppReady: () => Promise<void>;
      };
      await mod.ensureServerlessAppReady();
      cachedEmbeddedApp = mod.app;
      return mod.app;
    })().catch((err) => {
      embeddedInitPromise = null;
      embeddedLoadError = err instanceof Error ? err.message : String(err);
      throw err;
    });
  }
  return embeddedInitPromise;
}

export async function startLocalBridgeServer(options: {
  staticDistDir: string;
  embeddedServerPath: string;
  getPreferences: () => DesktopPreferences;
}): Promise<BridgeServerHandle> {
  const bridge = express();
  bridge.disable('x-powered-by');

  bridge.use(async (req, res, next) => {
    if (!req.path.startsWith('/api') && req.path !== '/health') {
      return next();
    }

    const prefs = options.getPreferences();
    if (prefs.workspaceMode === 'local') {
      try {
        const localApp = await getEmbeddedExpressApp(options.embeddedServerPath);
        return localApp(req, res, next);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Embedded backend unavailable';
        return res.status(503).json({
          error: `Embedded local backend could not initialize (${message}). Switch to Live Cloud Workspace in Tray -> Workspace Mode.`,
        });
      }
    }

    return proxyHttpRequest(req, res, prefs.cloudUrl);
  });

  if (fs.existsSync(options.staticDistDir)) {
    bridge.use(
      '/assets',
      express.static(path.join(options.staticDistDir, 'assets'), {
        maxAge: '7d',
        immutable: true,
      }),
    );
    bridge.use(
      express.static(options.staticDistDir, {
        index: false,
      }),
    );
  }

  bridge.get('*', (req, res) => {
    const indexPath = path.join(options.staticDistDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      res.status(500).send('EASYFIRMS Desktop bundle assets (app-dist/index.html) not found.');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(indexPath);
  });

  const server = http.createServer(bridge);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3930;

  return {
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        setTimeout(resolve, 1000).unref();
      }),
  };
}
