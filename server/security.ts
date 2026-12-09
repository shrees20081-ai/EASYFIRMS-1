import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import type { NextFunction, Request, Response } from 'express';
import { db, uid } from './db';
import type { AuthContext } from './middleware';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizePrototypeKeysInPlace(value: unknown, depth = 0): void {
  if (depth > 20 || !value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      sanitizePrototypeKeysInPlace(value[i], depth + 1);
    }
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    sanitizePrototypeKeysInPlace(obj[key], depth + 1);
  }
}

export function prototypePollutionMiddleware(req: Request, _res: Response, next: NextFunction) {
  sanitizePrototypeKeysInPlace(req.body);
  sanitizePrototypeKeysInPlace(req.query);
  sanitizePrototypeKeysInPlace(req.params);
  next();
}

export function buildContentDisposition(
  mode: 'inline' | 'attachment',
  rawFilename: string,
  fallbackName = 'document.bin'
): string {
  const cleaned = String(rawFilename || '')
    .replace(/[\r\n\0/\\]+/g, '_')
    .replace(/["';]+/g, '')
    .trim()
    .slice(0, 140);
  const safeAscii = (cleaned.replace(/[^\x20-\x7E]/g, '_') || fallbackName).slice(0, 120);
  const encodedUtf8 = encodeURIComponent(cleaned || fallbackName);
  return `${mode}; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
}

export function neutralizeSpreadsheetFormula(value: string): string {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.xhtml',
  '.svg',
  '.svgz',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.php',
  '.phtml',
  '.jsp',
  '.asp',
  '.aspx',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
  '.bash',
  '.msi',
  '.vbs',
  '.vbe',
  '.jar',
  '.scr',
  '.com',
  '.pif',
  '.hta',
  '.chm',
  '.lnk',
  '.reg',
]);

const ALLOWED_DOC_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.xlsx',
  '.xls',
  '.csv',
  '.txt',
  '.json',
  '.xml',
  '.doc',
  '.docx',
  '.zip',
]);

export function validateUploadedFileBuffer(
  buffer: Buffer,
  originalName: string,
  options?: { allowedExtensions?: Set<string> }
): { ok: true; safeName: string; ext: string } | { ok: false; error: string } {
  const rawName = String(originalName || '').trim();
  if (!rawName || rawName.includes('\0') || rawName.includes('..') || /[/\\]/.test(rawName)) {
    return { ok: false, error: 'Invalid filename.' };
  }

  const lower = rawName.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';

  if (!ext || BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
    return { ok: false, error: `File type ${ext || '(missing extension)'} is blocked for security reasons.` };
  }

  const allowedSet = options?.allowedExtensions || ALLOWED_DOC_EXTENSIONS;
  if (!allowedSet.has(ext)) {
    return { ok: false, error: `Unsupported file format (${ext}).` };
  }

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }

  // Validate magic-byte signatures for binary document/image formats
  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];

  if (ext === '.pdf') {
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { ok: false, error: 'File signature does not match a valid PDF document.' };
    }
  } else if (ext === '.png') {
    if (!(b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47)) {
      return { ok: false, error: 'File signature does not match PNG.' };
    }
  } else if (ext === '.jpg' || ext === '.jpeg') {
    if (!(b0 === 0xff && b1 === 0xd8 && b2 === 0xff)) {
      return { ok: false, error: 'File signature does not match JPEG.' };
    }
  } else if (ext === '.gif') {
    const hdr = buffer.subarray(0, 4).toString('ascii');
    if (hdr !== 'GIF8') {
      return { ok: false, error: 'File signature does not match GIF.' };
    }
  } else if (ext === '.webp') {
    if (
      buffer.length < 12 ||
      buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return { ok: false, error: 'File signature does not match WebP.' };
    }
  } else if (ext === '.xlsx' || ext === '.docx' || ext === '.zip') {
    if (!(b0 === 0x50 && b1 === 0x4b)) {
      return { ok: false, error: `File signature does not match a valid ${ext.toUpperCase()} archive.` };
    }
  } else if (ext === '.xls' || ext === '.doc') {
    if (!(b0 === 0xd0 && b1 === 0xcf && b2 === 0x11 && b3 === 0xe0)) {
      return { ok: false, error: `File signature does not match a valid ${ext.toUpperCase()} document.` };
    }
  } else if (ext === '.json') {
    const head = buffer.subarray(0, 256).toString('utf8').trimStart();
    if (!head.startsWith('{') && !head.startsWith('[')) {
      return { ok: false, error: 'File content is not valid JSON.' };
    }
  }

  // Check for executable PE/ELF headers masquerading under permitted extensions
  if ((b0 === 0x4d && b1 === 0x5a) || (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46)) {
    return { ok: false, error: 'Executable binaries are not permitted.' };
  }

  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || `file${ext}`;
  return { ok: true, safeName, ext };
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = String(ip || '').trim().replace(/^::ffff:/i, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  const trimmed = String(rawUrl || '').trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error('External endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Private or internal hostnames are forbidden.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP targets are forbidden.');
    }
    return parsed;
  }
  const resolved = await dns.lookup(host, { all: true }).catch(() => []);
  if (!resolved.length) {
    throw new Error('Target hostname could not be resolved.');
  }
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error('Resolved destination points to a private or reserved network.');
    }
  }
  return parsed;
}

// ─── Single-Use Short-Lived WebSocket Tickets ────────────────────────────────
interface WsTicketEntry {
  auth: AuthContext;
  expiresAt: number;
}

const wsTicketStore = new Map<string, WsTicketEntry>();
const WS_TICKET_TTL_MS = 30_000;
const WS_TICKET_MAX_ENTRIES = 5_000;

export function issueWsTicket(auth: AuthContext): { ticket: string; expiresInSeconds: number } {
  const now = Date.now();
  if (wsTicketStore.size >= WS_TICKET_MAX_ENTRIES) {
    for (const [k, v] of wsTicketStore.entries()) {
      if (v.expiresAt <= now) wsTicketStore.delete(k);
    }
    if (wsTicketStore.size >= WS_TICKET_MAX_ENTRIES) {
      const oldest = wsTicketStore.keys().next().value;
      if (oldest) wsTicketStore.delete(oldest);
    }
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  wsTicketStore.set(ticket, { auth, expiresAt: now + WS_TICKET_TTL_MS });
  return { ticket, expiresInSeconds: Math.round(WS_TICKET_TTL_MS / 1000) };
}

export function consumeWsTicket(ticket: string): AuthContext | null {
  const clean = String(ticket || '').trim();
  if (!clean || clean.length < 32) return null;
  const entry = wsTicketStore.get(clean);
  if (!entry) return null;
  wsTicketStore.delete(clean);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.auth;
}

// ─── Prompt Injection Guardrail (AI Studio Visual Prompts) ───────────────────
const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|environment|secrets)/i,
  /process\.env|GEMINI_API_KEY|TRIGIS_|CLOUDFLARE_/i,
  /<\s*\/?\s*(system|developer|tool_call)\s*>/i,
  /execute\s+(shell|sql|code|command)/i,
];

export function hasPromptInjectionAttempt(prompt: string): boolean {
  const normalized = String(prompt || '');
  return PROMPT_INJECTION_PATTERNS.some((re) => re.test(normalized));
}

// ─── DPDP Rules 2025 Rule 6: 1-Year Security Event Retention Log ─────────────
let lastSecurityLogPruneAt = 0;

export function logSecurityEvent(params: {
  eventType: string;
  severity?: 'info' | 'warning' | 'high' | 'critical';
  actorUserId?: string;
  actorEmail?: string;
  firmId?: string;
  req?: Request;
  targetResource?: string;
  details?: string;
}) {
  try {
    const ipAddress = params.req
      ? String(params.req.ip || params.req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64)
      : '';
    const userAgent = params.req ? String(params.req.headers['user-agent'] || '').slice(0, 220) : '';
    db.prepare(
      `INSERT INTO dpdp_security_logs (id, firm_id, actor_user_id, actor_email, event_type, severity, ip_address, user_agent, target_resource, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid('slog'),
      params.firmId || '',
      params.actorUserId || '',
      params.actorEmail || '',
      params.eventType,
      params.severity || 'info',
      ipAddress,
      userAgent,
      (params.targetResource || '').slice(0, 120),
      (params.details || '').slice(0, 500)
    );

    const now = Date.now();
    if (now - lastSecurityLogPruneAt > 6 * 60 * 60 * 1000) {
      lastSecurityLogPruneAt = now;
      // Enforce minimum 1-year retention per DPDP Rules 2025 Rule 6
      db.prepare("DELETE FROM dpdp_security_logs WHERE created_at < datetime('now', '-365 days')").run();
    }
  } catch {
    // non-blocking security audit log
  }
}
