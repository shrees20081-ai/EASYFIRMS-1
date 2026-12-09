import type { NextFunction, Request, Response } from 'express';
import { db, uid } from './db';
import { hashToken } from './crypto';

export const SUPERADMIN_EMAIL = 'admin@easyfirms.in';
export const SUPERADMIN_SESSION_MS = 15 * 60 * 1000; // 15 minutes sliding timeout for Super Admin
export const STANDARD_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return forwardedProto === 'https';
}

export function buildSessionCookieOptions(req: Request, maxAgeMs?: number) {
  const secure = isSecureRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
    ...(secure ? { partitioned: true } : {}),
    ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
    path: '/',
  };
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.includes('MY_APP_URL')) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.origin.toLowerCase();
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function getConfiguredAllowedOrigins(): Set<string> {
  const allowed = new Set<string>([
    'https://easyfirm.rf.gd',
    'http://easyfirm.rf.gd',
    'https://www.easyfirm.rf.gd',
  ]);
  const envList = [
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
    process.env.PUBLIC_FRONTEND_URL || '',
    process.env.FRONTEND_URL || '',
    process.env.NETLIFY_URL || '',
    process.env.URL || '',
    process.env.DEPLOY_PRIME_URL || '',
    process.env.APP_URL || '',
  ];
  for (const item of envList) {
    const norm = normalizeOrigin(item);
    if (norm) allowed.add(norm);
  }
  return allowed;
}

export function isAllowedCorsOrigin(req: Request, originHeader: string): boolean {
  const normOrigin = normalizeOrigin(originHeader);
  if (!normOrigin) return false;
  try {
    const parsed = new URL(normOrigin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) {
      return true;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    const configured = getConfiguredAllowedOrigins();
    return configured.has(normOrigin);
  } catch {
    return false;
  }
}

export interface AuthContext {
  userId: string;
  firmId: string;
  role: string;
  isSuperAdmin: boolean;
  fullName: string;
  shortName: string;
  email: string;
  permissions: Record<string, Record<string, boolean>>;
  sessionId: string;
  sessionExpiresAt: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_BUCKET_MAX = 10_000;

export function rateLimit(maxHits = 40, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const normalizedPath = `${req.baseUrl || ''}${req.path || ''}`.toLowerCase();
    const key = `${req.ip || 'local'}:${normalizedPath}`;
    const now = Date.now();
    if (rateBuckets.size >= RATE_BUCKET_MAX) {
      for (const [bKey, bVal] of rateBuckets.entries()) {
        if (now > bVal.resetAt) rateBuckets.delete(bKey);
      }
      if (rateBuckets.size >= RATE_BUCKET_MAX) {
        const oldestKey = rateBuckets.keys().next().value;
        if (oldestKey) rateBuckets.delete(oldestKey);
      }
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxHits) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    }
    bucket.count += 1;
    return next();
  };
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.ef_session;
  if (typeof cookieToken === 'string' && cookieToken.length > 10) {
    return cookieToken;
  }
  return null;
}

const SUPERADMIN_FULL_PERMS: Record<string, Record<string, boolean>> = {
  tasks: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
  clients: { view: true, create: true, edit: true, delete: true, export: true, revealLogins: true },
  finance: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
  reports: { view: true, export: true },
  settings: { manage: true },
};

export function authenticateToken(rawToken: string, options?: { slideSuperAdmin?: boolean }): AuthContext | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.user_id, s.firm_id, s.expires_at,
              u.full_name, u.short_name, u.email,
              fm.role, fm.permissions_json, fm.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN firms f ON f.id = s.firm_id
       LEFT JOIN firm_memberships fm ON fm.user_id = s.user_id AND fm.firm_id = s.firm_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as any;

  if (!row) return null;
  const isSuperAdmin = String(row.email || '').trim().toLowerCase() === SUPERADMIN_EMAIL;
  if (!isSuperAdmin && row.status !== 'Active') return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }

  let sessionExpiresAt = String(row.expires_at);
  if (isSuperAdmin && options?.slideSuperAdmin !== false) {
    sessionExpiresAt = new Date(Date.now() + SUPERADMIN_SESSION_MS).toISOString();
    db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(sessionExpiresAt, row.session_id);
  }

  let permissions: Record<string, Record<string, boolean>> = {};
  if (isSuperAdmin) {
    permissions = SUPERADMIN_FULL_PERMS;
  } else {
    try {
      permissions = JSON.parse(row.permissions_json || '{}');
    } catch {
      permissions = {};
    }
  }

  return {
    userId: row.user_id,
    firmId: row.firm_id,
    role: isSuperAdmin ? 'Super Admin' : row.role,
    isSuperAdmin,
    fullName: row.full_name,
    shortName: row.short_name,
    email: row.email,
    permissions,
    sessionId: row.session_id,
    sessionExpiresAt,
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractSessionToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const passive = req.headers['x-session-passive'] === '1';
  const ctx = authenticateToken(token, { slideSuperAdmin: !passive });
  if (!ctx) {
    if (req.cookies?.ef_session && !req.headers.authorization?.startsWith('Bearer ')) {
      res.clearCookie('ef_session', buildSessionCookieOptions(req));
    }
    return res.status(401).json({ error: 'Invalid or expired session' });
  }

  // CSRF check for cookie-authenticated state-changing requests
  const usingBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!usingBearer && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const originHeader = String(req.headers.origin || '').trim();
    const refererHeader = String(req.headers.referer || '').trim();
    const sourceUrl = originHeader || refererHeader;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const requestedWith = req.headers['x-requested-with'];
    if (sourceUrl && host) {
      try {
        const sourceParsed = new URL(sourceUrl);
        const sourceHost = sourceParsed.host.toLowerCase();
        const originExplicitlyAllowed = isAllowedCorsOrigin(req, sourceParsed.origin);
        if (sourceHost !== host && !(originExplicitlyAllowed && requestedWith)) {
          return res.status(403).json({ error: 'Cross-origin mutation blocked' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid origin header' });
      }
    } else if (req.cookies?.ef_session && !requestedWith) {
      return res.status(403).json({ error: 'Missing CSRF request verification header' });
    }
  }

  if (ctx.isSuperAdmin && !passive) {
    res.setHeader('X-Session-Expires-At', ctx.sessionExpiresAt);
    if (req.cookies?.ef_session) {
      res.cookie('ef_session', token, buildSessionCookieOptions(req, SUPERADMIN_SESSION_MS));
    }
  }

  req.auth = ctx;
  return next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
  if (!req.auth.isSuperAdmin) {
    return res.status(403).json({ error: 'Account settings are restricted to Super Admin (admin@easyfirms.in).' });
  }
  return next();
}

export function requireBillingAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
  if (!req.auth.isSuperAdmin && req.auth.role !== 'Admin') {
    return res.status(403).json({ error: 'Plan checkout and billing are restricted to Firm Admin or Super Admin.' });
  }
  return next();
}

export function hasPermission(ctx: AuthContext, moduleName: string, action: string): boolean {
  if (ctx.isSuperAdmin || ctx.role === 'Super Admin' || ctx.role === 'Admin') return true;
  return Boolean(ctx.permissions?.[moduleName]?.[action]);
}

export function requirePermission(moduleName: string, action: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Unauthorized' });
    if (!hasPermission(req.auth, moduleName, action)) {
      return res.status(403).json({ error: `Permission denied: ${moduleName}.${action}` });
    }
    return next();
  };
}

export function logActivity(
  firmId: string,
  userId: string,
  userName: string,
  action: string,
  entityType: string,
  entityId = '',
  details = ''
) {
  try {
    db.prepare(
      `INSERT INTO activity_logs (id, firm_id, user_id, user_name, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(uid('act'), firmId, userId, userName, action, entityType, entityId, details);
  } catch {
    // non-blocking audit log
  }
}
