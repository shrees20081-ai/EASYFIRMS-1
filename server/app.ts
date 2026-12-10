import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import { ensureDemoWorkspace } from './seed';
import {
  commitCloudDatabaseSnapshot,
  hasConfiguredCloudTargets,
  hydrateDatabaseOnStartup,
  strictCloudWriteMiddleware,
} from './cloudPersistence';
import {
  CANONICAL_PUBLIC_SITE_URL,
  generateRobotsTxt,
  generateSitemapXml,
  normalizePublicOrigin,
} from './seoRenderer';
import { isAllowedCorsOrigin, isSecureRequest } from './middleware';
import { prototypePollutionMiddleware } from './security';
import authRoutes from './routes/auth';
import pmsCoreRoutes from './routes/pmsCore';
import pmsOpsRoutes from './routes/pmsOperations';
import extensionRoutes from './routes/extension';
import aiStudioRoutes from './routes/aiStudio';
import booksRoutes from './routes/books';
import dpdpRoutes from './routes/dpdp';
import desktopDownloadRoutes from './routes/desktopDownload';
import { ensureDemoBooksWorkspace } from './booksDb';
import {
  commitBooksDatabaseSnapshot,
  hasConfiguredBooksCloudTargets,
  hydrateBooksDatabaseOnStartup,
  strictBooksCloudWriteMiddleware,
} from './booksCloudPersistence';

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(cookieParser());
app.use(
  express.json({
    limit: '2mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(prototypePollutionMiddleware);

// Normalize Netlify Function rewrite paths (/.netlify/functions/api/* -> /api/*)
app.use((req, _res, next) => {
  if (
    req.url === '/.netlify/functions/api' ||
    req.url.startsWith('/.netlify/functions/api/') ||
    req.url.startsWith('/.netlify/functions/api?')
  ) {
    req.url = req.url.replace('/.netlify/functions/api', '/api');
  }
  next();
});

// Security headers (preserve iframe preview compatibility under AI Studio without X-Frame-Options: DENY)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss: ws:; frame-ancestors 'self' https://*.ai.studio https://*.aistudio.google.com https://*.google.com; object-src 'none'; base-uri 'self'"
  );
  if (isSecureRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Explicit origin-allowlisted CORS for cross-origin or multi-domain clients
app.use('/api', (req, res, next) => {
  const reqOrigin = String(req.headers.origin || '').trim();
  if (!reqOrigin) {
    return next();
  }
  if (req.path.startsWith('/v1/extension/')) {
    return next();
  }
  if (!isAllowedCorsOrigin(req, reqOrigin)) {
    if (req.method === 'OPTIONS') {
      return res.status(403).json({ error: 'Origin not allowed by CORS policy' });
    }
    return next();
  }
  res.setHeader('Access-Control-Allow-Origin', reqOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, X-Requested-With, X-Session-Passive, X-Easyfirms-Sync-Token, X-Device-Id, X-Device-Label'
  );
  res.setHeader('Access-Control-Expose-Headers', 'X-Session-Expires-At, Content-Disposition');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/api/health', (_req, res) => {
  res.status(200).json({ ok: true, status: 'ok', service: 'EASYFIRMS API', ephemeralMirror: true });
});

export function resolveRequestHost(req: express.Request): string {
  return String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

export function resolveCanonicalSiteOrigin(req: express.Request): string {
  const frontendEnv = String(process.env.PUBLIC_FRONTEND_URL || '').trim();
  if (frontendEnv) {
    return normalizePublicOrigin(frontendEnv, CANONICAL_PUBLIC_SITE_URL);
  }
  const appEnv = String(process.env.APP_URL || process.env.URL || '').trim();
  if (appEnv && !appEnv.includes('MY_APP_URL') && !appEnv.includes('.up.railway.app')) {
    return normalizePublicOrigin(appEnv, CANONICAL_PUBLIC_SITE_URL);
  }
  const reqHost = resolveRequestHost(req);
  if (reqHost.endsWith('.up.railway.app') || process.env.API_ONLY === 'true' || process.env.BACKEND_ONLY === 'true') {
    return CANONICAL_PUBLIC_SITE_URL;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return normalizePublicOrigin(`${proto}://${reqHost}`, CANONICAL_PUBLIC_SITE_URL);
}

export function isRailwayMirrorHost(req: express.Request): boolean {
  const reqHost = resolveRequestHost(req);
  if (!reqHost.endsWith('.up.railway.app')) return false;
  const canonicalHost = new URL(resolveCanonicalSiteOrigin(req)).host.toLowerCase();
  return reqHost !== canonicalHost;
}

app.get('/robots.txt', (req, res) => {
  const canonicalOrigin = resolveCanonicalSiteOrigin(req);
  const mirrorBackend = isRailwayMirrorHost(req) || process.env.API_ONLY === 'true' || process.env.BACKEND_ONLY === 'true';
  res.type('text/plain; charset=utf-8').send(generateRobotsTxt(canonicalOrigin, mirrorBackend));
});

app.get(['/sitemap.xml', '/easyfirm-sitemap.xml'], (req, res) => {
  const canonicalOrigin = resolveCanonicalSiteOrigin(req);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml; charset=utf-8').send(generateSitemapXml(canonicalOrigin));
});

app.use('/api/v1', strictCloudWriteMiddleware);
app.use('/api/v1/books', strictBooksCloudWriteMiddleware);
app.use('/api/v1', authRoutes);
app.use('/api/v1', pmsCoreRoutes);
app.use('/api/v1', pmsOpsRoutes);
app.use('/api/v1', extensionRoutes);
app.use('/api/v1', aiStudioRoutes);
app.use('/api/v1', dpdpRoutes);
app.use('/api/v1', desktopDownloadRoutes);
app.use('/api/v1/books', booksRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const rawStatus = Number(err?.status || err?.statusCode || 500);
  const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  const safeMessage =
    status >= 500
      ? 'An unexpected server error occurred. Please retry or contact support.'
      : err instanceof Error
        ? err.message
        : 'Request failed';
  if (!res.headersSent) {
    res.status(status).json({ error: safeMessage });
  }
});

let serverlessReadyPromise: Promise<{ blockedByError?: boolean }> | null = null;

export async function ensureServerlessAppReady(): Promise<void> {
  if (!serverlessReadyPromise) {
    serverlessReadyPromise = (async () => {
      const hydration = await hydrateDatabaseOnStartup();
      ensureDemoWorkspace();
      console.log(`EASYFIRMS ephemeral mirror ready (${hydration.source}: ${hydration.detail})`);

      const isServerless =
        process.env.EASYFIRMS_NO_LISTEN === '1' ||
        Boolean(process.env.NETLIFY) ||
        Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

      if (hasConfiguredCloudTargets() && !hydration.blockedByError && (!isServerless || !hydration.hydrated)) {
        if (isServerless) {
          await commitCloudDatabaseSnapshot({ reason: 'startup_baseline' }).catch(() => {});
        } else {
          commitCloudDatabaseSnapshot({ reason: 'startup_baseline' }).catch(() => {});
        }
      } else if (hydration.blockedByError) {
        console.warn(`Skipped startup_baseline overwrite because startup hydration encountered an error: ${hydration.detail}`);
      }

      const booksHydration = await hydrateBooksDatabaseOnStartup();
      ensureDemoBooksWorkspace();
      console.log(`EASYFIRMS Books ephemeral mirror ready (${booksHydration.source}: ${booksHydration.detail})`);

      if (hasConfiguredBooksCloudTargets() && (!isServerless || !booksHydration.hydrated)) {
        if (isServerless) {
          await commitBooksDatabaseSnapshot({ reason: 'startup_baseline' }).catch(() => {});
        } else {
          commitBooksDatabaseSnapshot({ reason: 'startup_baseline' }).catch(() => {});
        }
      }

      return { blockedByError: hydration.blockedByError };
    })().catch((err) => {
      serverlessReadyPromise = null;
      throw err;
    });
  }
  await serverlessReadyPromise;
}

export { app };
