import { db } from './db';

export const NON_ASSIGNABLE_PROVIDERS = new Set(['Razorpay', 'FamGateway', 'Railway', 'Netlify']);
export const DEFAULT_RICHAUTOMATE_BASE_URL = 'https://richautomate.in/api/v1';

export interface FirmWhatsAppQuotaStatus {
  firmId: string;
  planCode: string;
  isPaid: boolean;
  isFreeTrial: boolean;
  freeLimit: number;
  freeUsed: number;
  freeRemaining: number;
}

export function isProviderAssignable(provider: string): boolean {
  return !NON_ASSIGNABLE_PROVIDERS.has(String(provider || '').trim());
}

export function getFirmPlanAndWhatsAppQuota(firmId: string): FirmWhatsAppQuotaStatus {
  const row = db
    .prepare(
      `SELECT id, plan_code, whatsapp_free_msgs_used, whatsapp_free_msgs_limit
       FROM firms
       WHERE id = ?`
    )
    .get(firmId) as
    | {
        id: string;
        plan_code?: string;
        whatsapp_free_msgs_used?: number;
        whatsapp_free_msgs_limit?: number;
      }
    | undefined;

  const planCode = String(row?.plan_code || 'free_trial').trim() || 'free_trial';
  const isPaid = Boolean(planCode && planCode !== 'free_trial');
  const freeLimit = Math.max(1, Number(row?.whatsapp_free_msgs_limit ?? 90) || 90);
  const freeUsed = Math.max(0, Number(row?.whatsapp_free_msgs_used ?? 0));
  const freeRemaining = isPaid ? Math.max(0, freeLimit - freeUsed) : 0;

  return {
    firmId,
    planCode,
    isPaid,
    isFreeTrial: !isPaid,
    freeLimit,
    freeUsed,
    freeRemaining,
  };
}

export function incrementFirmWhatsAppFreeUsage(firmId: string): boolean {
  const info = db
    .prepare(
      `UPDATE firms
       SET whatsapp_free_msgs_used = whatsapp_free_msgs_used + 1
       WHERE id = ?
         AND plan_code != 'free_trial'
         AND whatsapp_free_msgs_used < COALESCE(NULLIF(whatsapp_free_msgs_limit, 0), 90)`
    )
    .run(firmId);
  return info.changes > 0;
}

/**
 * Resolves integration_keys respecting SuperAdmin key assignment:
 * - For Free Trial firms: strictly returns keys assigned to Common Free Trial ('free_trial').
 * - For Paid firms: prefers keys explicitly assigned to that Paid Firm ('firm' + assigned_firm_id),
 *   then falls back to shared/common non-firm-locked keys (and excludes keys locked to other firms).
 */
export function resolveScopedIntegrationKeyRows(
  firmId: string | undefined,
  provider: string,
  options?: { excludeStatus?: 'Full' | 'Error' }
): any[] {
  const excluded = options?.excludeStatus || 'Error';

  if (!isProviderAssignable(provider)) {
    return db
      .prepare(
        `SELECT * FROM integration_keys
         WHERE provider = ? AND status != ?
         ORDER BY is_active DESC, created_at ASC`
      )
      .all(provider, excluded) as any[];
  }

  if (!firmId) {
    return db
      .prepare(
        `SELECT * FROM integration_keys
         WHERE provider = ?
           AND status != ?
           AND (assignment_scope = 'free_trial' OR (COALESCE(assigned_firm_id, '') = '' AND COALESCE(assignment_scope, '') != 'firm'))
         ORDER BY is_active DESC, created_at ASC`
      )
      .all(provider, excluded) as any[];
  }

  const { isPaid } = getFirmPlanAndWhatsAppQuota(firmId);

  if (isPaid) {
    const dedicated = db
      .prepare(
        `SELECT * FROM integration_keys
         WHERE provider = ?
           AND status != ?
           AND assignment_scope = 'firm'
           AND assigned_firm_id = ?
         ORDER BY is_active DESC, created_at ASC`
      )
      .all(provider, excluded, firmId) as any[];

    const sharedCommon = db
      .prepare(
        `SELECT * FROM integration_keys
         WHERE provider = ?
           AND status != ?
           AND COALESCE(assignment_scope, 'free_trial') != 'firm'
           AND COALESCE(assigned_firm_id, '') = ''
         ORDER BY CASE WHEN firm_id = ? THEN 0 ELSE 1 END ASC, is_active DESC, created_at ASC`
      )
      .all(provider, excluded, firmId) as any[];

    return [...dedicated, ...sharedCommon];
  }

  // Free Trial firm: ONLY resolve common free-trial pool keys (never paid-firm dedicated keys)
  return db
    .prepare(
      `SELECT * FROM integration_keys
       WHERE provider = ?
         AND status != ?
         AND COALESCE(assignment_scope, 'free_trial') = 'free_trial'
         AND COALESCE(assigned_firm_id, '') = ''
       ORDER BY CASE WHEN firm_id = ? THEN 0 ELSE 1 END ASC, is_active DESC, created_at ASC`
    )
    .all(provider, excluded, firmId) as any[];
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^0\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function normalizeSafeHttpsUrl(rawUrl: string | undefined, fallbackUrl: string): string {
  const raw = String(rawUrl || '').trim() || fallbackUrl;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(withScheme);
  if (parsed.protocol !== 'https:') {
    throw new Error('Endpoint URL must use HTTPS.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Private, loopback, or local network hosts are not allowed.');
  }
  return parsed.toString().replace(/\/+$/, '');
}
