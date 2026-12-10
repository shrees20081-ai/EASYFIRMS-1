import { db } from './db';
import { decryptSensitive, getLocalDataDir, getSessionSecret, maskSecret } from './crypto';
import { normalizeSafeHttpsUrl, resolveScopedIntegrationKeyRows } from './integrationResolver';
import {
  getEnvCloudflareD1Config,
} from './cloudflareD1';
import {
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
} from './trigisVault';
import { hasConfiguredEnvBootstrap, parseAllCloudflareD1Keys, parseAllProviderS3Keys } from './cloudPersistence';

export const DEFAULT_FAMGATEWAY_BASE_URL = 'https://famgateway.in';
export const DEFAULT_FAMGATEWAY_VPA = '';
const PLACEHOLDER_VPAS = new Set(['easyfirms@fam', 'merchant@fam', 'test@upi', 'example@upi']);
const RAILWAY_GRAPHQL_ENDPOINT = 'https://backboard.railway.com/graphql/v2';
const NETLIFY_API_BASE = 'https://api.netlify.com/api/v1';

export function isRealMerchantVpa(raw?: string): boolean {
  const clean = String(raw || '').trim();
  if (!clean || !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(clean)) return false;
  return !PLACEHOLDER_VPAS.has(clean.toLowerCase());
}

export function normalizeUpiIntentForQr(rawUri: string): string {
  const trimmed = String(rawUri || '').trim();
  if (!/^upi:\/\/pay\?/i.test(trimmed)) return '';
  const queryStart = trimmed.indexOf('?');
  if (queryStart === -1) return trimmed;
  const rawQuery = trimmed.slice(queryStart + 1);
  const parts = rawQuery.split('&').filter(Boolean);
  const fixedParts = parts.map((part) => {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) return part;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1);
    if (key.toLowerCase() === 'pa') {
      try {
        const decodedPa = decodeURIComponent(val).trim();
        return `pa=${decodedPa}`;
      } catch {
        return `pa=${val.replace(/%40/gi, '@').trim()}`;
      }
    }
    return `${key}=${val}`;
  });
  return `upi://pay?${fixedParts.join('&')}`;
}

export function buildP2PUpiIntentUri(params: {
  vpa: string;
  payeeName?: string;
  amountInr: number;
  note?: string;
}): string {
  const cleanVpa = String(params.vpa || '').trim();
  if (!isRealMerchantVpa(cleanVpa)) return '';
  const cleanPn = String(params.payeeName || 'EASYFIRMS')
    .replace(/[^a-zA-Z0-9 .]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || 'EASYFIRMS';
  const cleanTn = String(params.note || 'EASYFIRMS Plan')
    .replace(/[^a-zA-Z0-9 .]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 45) || 'EASYFIRMS Plan';
  const amount = Math.max(1, Number(params.amountInr || 0)).toFixed(2);
  // Keep literal @ in pa= and omit tr= so GPay/PhonePe/Paytm accept both P2P & merchant VPAs cleanly.
  return `upi://pay?pa=${cleanVpa}&pn=${encodeURIComponent(cleanPn)}&am=${amount}&cu=INR&tn=${encodeURIComponent(cleanTn)}`;
}

export interface UnifiedFamGatewayConfig {
  configured: boolean;
  source: 'unified' | 'cloud_db' | 'env' | 'sandbox';
  keyId?: string;
  keyLabel?: string;
  apiKey: string;
  famId: string;
  merchantVpa: string;
  webhookSecret: string;
  baseUrl: string;
}

export interface UnifiedRailwayConfig {
  configured: boolean;
  source: 'cloud_db' | 'env' | 'unified' | 'none';
  keyId?: string;
  keyLabel?: string;
  apiToken: string;
  projectId: string;
  environmentId: string;
  serviceId: string;
}

interface RailwaySyncRuntimeMeta {
  lastSyncedAt: string;
  lastSyncStatus: 'success' | 'error' | 'never';
  lastSyncedCount: number;
  lastSyncedKeys: string[];
  lastError: string;
}

const railwayRuntimeMeta: RailwaySyncRuntimeMeta = {
  lastSyncedAt: '',
  lastSyncStatus: 'never',
  lastSyncedCount: 0,
  lastSyncedKeys: [],
  lastError: '',
};

export interface UnifiedNetlifyConfig {
  configured: boolean;
  source: 'cloud_db' | 'env' | 'unified' | 'none';
  keyId?: string;
  keyLabel?: string;
  authToken: string;
  siteId: string;
  accountId?: string;
}

interface NetlifySyncRuntimeMeta {
  lastSyncedAt: string;
  lastSyncStatus: 'success' | 'error' | 'never';
  lastSyncedCount: number;
  lastSyncedKeys: string[];
  lastError: string;
  deployTriggered: boolean;
  siteName: string;
}

const netlifyRuntimeMeta: NetlifySyncRuntimeMeta = {
  lastSyncedAt: '',
  lastSyncStatus: 'never',
  lastSyncedCount: 0,
  lastSyncedKeys: [],
  lastError: '',
  deployTriggered: false,
  siteName: '',
};

function sanitizeGatewayBaseUrl(raw?: string): string {
  const candidate = String(raw || DEFAULT_FAMGATEWAY_BASE_URL).trim();
  try {
    return normalizeSafeHttpsUrl(candidate, DEFAULT_FAMGATEWAY_BASE_URL);
  } catch {
    return DEFAULT_FAMGATEWAY_BASE_URL;
  }
}

export function resolveFamGatewayConfig(): UnifiedFamGatewayConfig {
  const nonErrorRows = resolveScopedIntegrationKeyRows(undefined, 'FamGateway', { excludeStatus: 'Error' });
  const allSavedRows =
    nonErrorRows.length > 0
      ? nonErrorRows
      : (db
          .prepare("SELECT * FROM integration_keys WHERE provider = 'FamGateway' ORDER BY is_active DESC, created_at DESC")
          .all() as any[]);
  let dbCfg: Record<string, string> = {};
  let dbRowId = '';
  let dbRowLabel = '';

  for (const row of allSavedRows) {
    try {
      const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const apiKey = String(parsed.apiKey || '').trim();
      const famId = String(parsed.famId || parsed.endpointOrSender || '').trim();
      const parsedVpa = String(parsed.merchantVpa || '').trim();
      if (apiKey || famId || isRealMerchantVpa(parsedVpa) || parsed.webhookSecret) {
        dbCfg = {
          apiKey,
          famId,
          merchantVpa: parsedVpa,
          webhookSecret: String(parsed.webhookSecret || '').trim(),
          baseUrl: String(parsed.baseUrl || '').trim(),
        };
        dbRowId = row.id;
        dbRowLabel = row.label || 'FamGateway';
        break;
      }
    } catch {
      // ignore malformed encrypted row
    }
  }

  const envApiKey = String(process.env.FAMGATEWAY_API_KEY || '').trim();
  const envFamId = String(process.env.FAMGATEWAY_FAM_ID || '').trim();
  const envVpa = String(process.env.FAMGATEWAY_MERCHANT_VPA || '').trim();
  const envWebhook = String(process.env.FAMGATEWAY_WEBHOOK_SECRET || '').trim();
  const envBaseUrl = String(process.env.FAMGATEWAY_BASE_URL || '').trim();

  // Permanently saved DB / Cloud Vault credentials always take precedence over env vars
  const hasDbRecord = Boolean(dbRowId);
  const apiKey = hasDbRecord ? dbCfg.apiKey : envApiKey;
  const famId = hasDbRecord ? dbCfg.famId || envFamId : envFamId;
  const rawVpa = hasDbRecord ? dbCfg.merchantVpa || '' : envVpa || '';
  const merchantVpa = isRealMerchantVpa(rawVpa) ? rawVpa : '';
  const webhookSecret = hasDbRecord ? dbCfg.webhookSecret || envWebhook : envWebhook;
  const baseUrl = sanitizeGatewayBaseUrl((hasDbRecord ? dbCfg.baseUrl : '') || envBaseUrl || DEFAULT_FAMGATEWAY_BASE_URL);

  const hasDbCreds = Boolean(dbCfg.apiKey || merchantVpa);
  const hasEnvCreds = Boolean(envApiKey);
  const configured = Boolean(apiKey);

  const source: UnifiedFamGatewayConfig['source'] =
    hasDbCreds ? 'cloud_db' : hasEnvCreds ? 'env' : configured ? 'unified' : 'sandbox';

  return {
    configured,
    source,
    keyId: dbRowId || undefined,
    keyLabel: dbRowLabel || (hasEnvCreds ? 'Env Fallback' : merchantVpa ? 'Direct Merchant VPA' : 'Sandbox'),
    apiKey,
    famId,
    merchantVpa,
    webhookSecret,
    baseUrl,
  };
}

export async function testFamGatewayConnection(params: {
  apiKey: string;
  famId?: string;
  baseUrl?: string;
}): Promise<{ ok: boolean; note: string }> {
  const apiKey = String(params.apiKey || '').trim();
  const famId = String(params.famId || '').trim();
  if (!apiKey) {
    return { ok: false, note: 'FamGateway API Key is required.' };
  }

  let safeBaseUrl = DEFAULT_FAMGATEWAY_BASE_URL;
  try {
    safeBaseUrl = normalizeSafeHttpsUrl(params.baseUrl, DEFAULT_FAMGATEWAY_BASE_URL);
  } catch (err: any) {
    return { ok: false, note: err?.message || 'FamGateway Base URL must be a valid HTTPS URL.' };
  }

  const headers: Record<string, string> = {
    'x-api-key': apiKey,
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
  if (famId) {
    headers['x-fam-id'] = famId;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    // Official famgateway.in verify endpoint (avoid /api/v1/* first since famgateway.in returns 200 HTML SPA fallback for unknown paths)
    let resp = await fetch(`${safeBaseUrl}/api/verify-order.php?order_id=fg_health_probe`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    let ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if ((ct.includes('text/html') || ((resp.status === 404 || resp.status === 405) && !ct.includes('application/json'))) && famId) {
      resp = await fetch(`${safeBaseUrl}/api/v1/payments/status/fg_health_probe`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      ct = String(resp.headers.get('content-type') || '').toLowerCase();
    }
    if (resp.status === 401 || resp.status === 403) {
      return { ok: false, note: `FamGateway rejected API credentials (HTTP ${resp.status}).` };
    }
    if (resp.status >= 500) {
      return { ok: false, note: `FamGateway server returned HTTP ${resp.status}.` };
    }
    if (ct.includes('text/html')) {
      return { ok: false, note: `FamGateway endpoint at ${safeBaseUrl} returned HTML instead of JSON API response.` };
    }
    const probeJson = (await resp.json().catch(() => null)) as any;
    const probeStatus = String(probeJson?.status || '').toLowerCase();
    if (probeStatus === 'unauthorized') {
      return { ok: false, note: probeJson?.message || 'FamGateway rejected API key (unauthorized).' };
    }
    return { ok: true, note: `FamGateway JSON API verified at ${safeBaseUrl} (HTTP ${resp.status}).` };
  } catch (err: any) {
    return {
      ok: false,
      note: err?.name === 'AbortError' ? 'FamGateway connection timed out after 8s.' : err?.message || 'Unable to reach FamGateway.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveRailwaySyncConfig(): UnifiedRailwayConfig {
  const dbRows = resolveScopedIntegrationKeyRows(undefined, 'Railway', { excludeStatus: 'Error' });
  let dbCfg: Record<string, string> = {};
  let keyId = '';
  let keyLabel = '';

  for (const row of dbRows) {
    try {
      const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const apiToken = String(parsed.apiToken || parsed.apiKey || '').trim();
      const projectId = String(parsed.projectId || '').trim();
      const environmentId = String(parsed.environmentId || '').trim();
      const serviceId = String(parsed.serviceId || '').trim();
      if (apiToken || projectId || environmentId || serviceId) {
        dbCfg = { apiToken, projectId, environmentId, serviceId };
        keyId = row.id;
        keyLabel = row.label || 'Railway';
        break;
      }
    } catch {
      // ignore malformed row
    }
  }

  const envToken = String(process.env.EF_RAILWAY_TOKEN || process.env.RAILWAY_API_TOKEN || '').trim();
  const envProject = String(process.env.EF_RAILWAY_PROJECT_ID || process.env.RAILWAY_PROJECT_ID || '').trim();
  const envEnv = String(process.env.EF_RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_ENVIRONMENT_ID || '').trim();
  const envService = String(process.env.EF_RAILWAY_SERVICE_ID || process.env.RAILWAY_SERVICE_ID || '').trim();

  const apiToken = dbCfg.apiToken || envToken;
  const projectId = dbCfg.projectId || envProject;
  const environmentId = dbCfg.environmentId || envEnv;
  const serviceId = dbCfg.serviceId || envService;

  const hasDb = Boolean(dbCfg.apiToken && dbCfg.projectId && dbCfg.environmentId);
  const hasEnv = Boolean(envToken && envProject && envEnv);
  const configured = Boolean(apiToken && projectId && environmentId);

  const source: UnifiedRailwayConfig['source'] =
    hasDb && hasEnv ? 'unified' : hasDb ? 'cloud_db' : hasEnv ? 'env' : configured ? 'unified' : 'none';

  return {
    configured,
    source,
    keyId: keyId || undefined,
    keyLabel: keyLabel || (hasEnv ? 'Railway Env' : 'Unconfigured'),
    apiToken,
    projectId,
    environmentId,
    serviceId,
  };
}

export async function testRailwayConnection(params: {
  apiToken: string;
  projectId: string;
  environmentId: string;
  serviceId?: string;
}): Promise<{ ok: boolean; note: string; projectName?: string }> {
  const apiToken = String(params.apiToken || '').trim();
  const projectId = String(params.projectId || '').trim();
  const environmentId = String(params.environmentId || '').trim();
  if (!apiToken || !projectId || !environmentId) {
    return { ok: false, note: 'Railway API Token, Project ID, and Environment ID are required.' };
  }

  const query = `
    query verifyRailwayProject($projectId: String!) {
      project(id: $projectId) {
        id
        name
        environments {
          edges {
            node {
              id
              name
            }
          }
        }
      }
    }
  `;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(RAILWAY_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables: { projectId } }),
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok || Array.isArray(payload?.errors)) {
      const msg = payload?.errors?.[0]?.message || `HTTP ${resp.status}`;
      return { ok: false, note: `Railway verification failed: ${msg}` };
    }
    const project = payload?.data?.project;
    if (!project?.id) {
      return { ok: false, note: 'Railway project not found or token lacks project access.' };
    }
    const envs = (project.environments?.edges || []).map((e: any) => e?.node).filter(Boolean);
    const matchedEnv = envs.find((e: any) => e.id === environmentId);
    if (!matchedEnv) {
      return {
        ok: false,
        note: `Connected to "${project.name}", but Environment ID ${environmentId} was not found.`,
      };
    }
    return {
      ok: true,
      projectName: project.name,
      note: `Connected to Railway project "${project.name}" (${matchedEnv.name}).`,
    };
  } catch (err: any) {
    return {
      ok: false,
      note: err?.name === 'AbortError' ? 'Railway GraphQL request timed out.' : err?.message || 'Unable to reach Railway API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function resolveNetlifySyncConfig(): UnifiedNetlifyConfig {
  const dbRows = resolveScopedIntegrationKeyRows(undefined, 'Netlify', { excludeStatus: 'Error' });
  let dbCfg: Record<string, string> = {};
  let keyId = '';
  let keyLabel = '';

  for (const row of dbRows) {
    try {
      const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const authToken = String(parsed.authToken || parsed.apiKey || parsed.apiToken || '').trim();
      const siteId = String(parsed.siteId || parsed.endpointOrSender || '').trim();
      const accountId = String(parsed.accountId || '').trim();
      if (authToken || siteId) {
        dbCfg = { authToken, siteId, accountId };
        keyId = row.id;
        keyLabel = row.label || 'Netlify';
        break;
      }
    } catch {
      // ignore malformed row
    }
  }

  const envAuthToken = String(process.env.NETLIFY_AUTH_TOKEN || process.env.NETLIFY_API_TOKEN || '').trim();
  const envSiteId = String(process.env.NETLIFY_SITE_ID || process.env.SITE_ID || '').trim();
  const envAccountId = String(process.env.NETLIFY_ACCOUNT_ID || '').trim();

  const authToken = dbCfg.authToken || envAuthToken;
  const siteId = dbCfg.siteId || envSiteId;
  const accountId = dbCfg.accountId || envAccountId;

  const hasDb = Boolean(dbCfg.authToken && dbCfg.siteId);
  const hasEnv = Boolean(envAuthToken && envSiteId);
  const configured = Boolean(authToken && siteId);

  const source: UnifiedNetlifyConfig['source'] =
    hasDb && hasEnv ? 'unified' : hasDb ? 'cloud_db' : hasEnv ? 'env' : configured ? 'unified' : 'none';

  return {
    configured,
    source,
    keyId: keyId || undefined,
    keyLabel: keyLabel || (hasEnv ? 'Netlify Env' : 'Unconfigured'),
    authToken,
    siteId,
    accountId: accountId || undefined,
  };
}

function validateNetlifySiteId(siteId: string): string {
  const clean = String(siteId || '').trim();
  if (!/^[a-zA-Z0-9._-]{4,100}$/.test(clean)) {
    throw new Error('Netlify Site ID (API ID or site domain like my-site.netlify.app) is invalid.');
  }
  return clean;
}

async function fetchNetlifySiteInfo(
  authToken: string,
  siteId: string
): Promise<{
  ok: boolean;
  siteName?: string;
  accountId?: string;
  accountSlug?: string;
  note: string;
}> {
  let safeSiteId = '';
  try {
    safeSiteId = validateNetlifySiteId(siteId);
  } catch (err: any) {
    return { ok: false, note: err?.message || 'Valid Netlify Site ID is required.' };
  }
  if (!authToken) {
    return { ok: false, note: 'Netlify Personal Access Token is required.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(`${NETLIFY_API_BASE}/sites/${encodeURIComponent(safeSiteId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok) {
      const msg = payload?.message || payload?.error || `HTTP ${resp.status}`;
      return { ok: false, note: `Netlify API check failed: ${msg}` };
    }
    const siteName = String(payload?.name || payload?.custom_domain || payload?.default_domain || safeSiteId);
    const accountId = String(payload?.account_id || payload?.account_slug || '').trim();
    const accountSlug = String(payload?.account_slug || '').trim();
    return {
      ok: true,
      siteName,
      accountId,
      accountSlug,
      note: `Connected to Netlify site "${siteName}" (${safeSiteId}).`,
    };
  } catch (err: any) {
    return {
      ok: false,
      note: err?.name === 'AbortError' ? 'Netlify API request timed out.' : err?.message || 'Unable to reach Netlify API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testNetlifyConnection(params: {
  authToken: string;
  siteId: string;
}): Promise<{ ok: boolean; note: string; siteName?: string; accountId?: string }> {
  const res = await fetchNetlifySiteInfo(String(params.authToken || '').trim(), String(params.siteId || '').trim());
  return {
    ok: res.ok,
    note: res.note,
    siteName: res.siteName,
    accountId: res.accountId || res.accountSlug,
  };
}

function isPlaceholderEnvValue(val: string): boolean {
  const clean = val.trim();
  if (!clean) return true;
  return clean === 'MY_GEMINI_API_KEY' || clean === 'MY_APP_URL';
}

function readActiveDbProviderConfig(provider: string): Record<string, any> | null {
  const rows = resolveScopedIntegrationKeyRows(undefined, provider, { excludeStatus: 'Error' });
  for (const row of rows) {
    try {
      const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // ignore malformed
    }
  }
  return null;
}

export function collectUnifiedRuntimeSecretsForRailway(overrides?: {
  superadminPassword?: string;
}): Record<string, string> {
  const out: Record<string, string> = {};
  const setIfValid = (key: string, val?: string | number | null) => {
    const str = String(val ?? '').trim();
    if (!str || isPlaceholderEnvValue(str)) return;
    out[key] = str;
  };

  // Core runtime security & app URLs (only sync SESSION_SECRET if env-set or durably persisted on disk)
  if (process.env.SESSION_SECRET?.trim() || getLocalDataDir()) {
    setIfValid('SESSION_SECRET', process.env.SESSION_SECRET || getSessionSecret());
  }
  setIfValid('CREDENTIAL_ENCRYPTION_KEY', process.env.CREDENTIAL_ENCRYPTION_KEY);
  const uiOverrideRow = db
    .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
    .get() as { value?: string } | undefined;
  const saPasswordToSync =
    overrides?.superadminPassword ||
    (uiOverrideRow?.value === '1' ? '' : process.env.SUPERADMIN_PASSWORD);
  setIfValid('SUPERADMIN_PASSWORD', saPasswordToSync);
  setIfValid('APP_URL', process.env.APP_URL);
  setIfValid('PUBLIC_FRONTEND_URL', process.env.PUBLIC_FRONTEND_URL);
  setIfValid('ALLOWED_ORIGINS', process.env.ALLOWED_ORIGINS);
  setIfValid('API_ONLY', process.env.API_ONLY);
  setIfValid('STRICT_CLOUD_PERSISTENCE', process.env.STRICT_CLOUD_PERSISTENCE);
  setIfValid('GEMINI_API_KEY', process.env.GEMINI_API_KEY);
  setIfValid('TURNSTILE_SECRET_KEY', process.env.TURNSTILE_SECRET_KEY);
  setIfValid('VITE_TURNSTILE_SITE_KEY', process.env.VITE_TURNSTILE_SITE_KEY);
  setIfValid('GOOGLE_CLIENT_ID', process.env.GOOGLE_CLIENT_ID);
  setIfValid('GOOGLE_CLIENT_SECRET', process.env.GOOGLE_CLIENT_SECRET);

  // Unified FamGateway UPI
  const fg = resolveFamGatewayConfig();
  if (fg.apiKey) setIfValid('FAMGATEWAY_API_KEY', fg.apiKey);
  if (fg.famId) setIfValid('FAMGATEWAY_FAM_ID', fg.famId);
  if (fg.baseUrl) setIfValid('FAMGATEWAY_BASE_URL', fg.baseUrl);
  if (fg.webhookSecret) setIfValid('FAMGATEWAY_WEBHOOK_SECRET', fg.webhookSecret);
  if (fg.merchantVpa) setIfValid('FAMGATEWAY_MERCHANT_VPA', fg.merchantVpa);

  // TrigisAPI primary
  const trigisCfg = parseAllProviderS3Keys('TrigisAPI', false)[0] || getEnvTrigisConfig();
  if (trigisCfg) {
    setIfValid('TRIGIS_ENDPOINT', trigisCfg.endpoint);
    setIfValid('TRIGIS_ACCESS_KEY_ID', trigisCfg.accessKeyId);
    setIfValid('TRIGIS_SECRET_ACCESS_KEY', trigisCfg.secretAccessKey);
    setIfValid('TRIGIS_BUCKET', trigisCfg.bucket);
    setIfValid('TRIGIS_REGION', trigisCfg.region || 'auto');
    if (trigisCfg.capacityMb !== undefined) setIfValid('TRIGIS_CAPACITY_MB', String(trigisCfg.capacityMb));
  }

  // Cloudflare R2
  const r2Cfg = parseAllProviderS3Keys('Cloudflare R2', false)[0] || getEnvCloudflareR2Config();
  if (r2Cfg) {
    setIfValid('R2_ACCOUNT_ID', r2Cfg.accountId);
    setIfValid('R2_ACCESS_KEY_ID', r2Cfg.accessKeyId);
    setIfValid('R2_SECRET_ACCESS_KEY', r2Cfg.secretAccessKey);
    setIfValid('R2_BUCKET_NAME', r2Cfg.bucket);
    if (r2Cfg.capacityMb !== undefined) setIfValid('R2_CAPACITY_MB', String(r2Cfg.capacityMb));
  }

  // Cloudflare D1
  const d1Cfg = parseAllCloudflareD1Keys(false)[0] || getEnvCloudflareD1Config();
  if (d1Cfg) {
    setIfValid('CLOUDFLARE_ACCOUNT_ID', d1Cfg.accountId);
    setIfValid('CLOUDFLARE_D1_DATABASE_ID', d1Cfg.databaseId);
    setIfValid('CLOUDFLARE_API_TOKEN', d1Cfg.apiToken);
    if (d1Cfg.capacityMb !== undefined) setIfValid('CLOUDFLARE_D1_CAPACITY_MB', String(d1Cfg.capacityMb));
  }

  // Brevo Email
  const brevoDb = readActiveDbProviderConfig('Brevo Email');
  setIfValid('BREVO_API_KEY', brevoDb?.apiKey || process.env.BREVO_API_KEY);
  setIfValid('BREVO_SENDER_EMAIL', brevoDb?.senderEmail || process.env.BREVO_SENDER_EMAIL);
  setIfValid('BREVO_SENDER_NAME', brevoDb?.senderName || process.env.BREVO_SENDER_NAME);
  setIfValid('BREVO_SMTP_HOST', brevoDb?.smtpHost || process.env.BREVO_SMTP_HOST);
  setIfValid('BREVO_SMTP_PORT', brevoDb?.smtpPort || process.env.BREVO_SMTP_PORT);
  setIfValid('BREVO_SMTP_USER', brevoDb?.smtpUser || process.env.BREVO_SMTP_USER);
  setIfValid('BREVO_SMTP_PASS', brevoDb?.smtpPass || process.env.BREVO_SMTP_PASS);

  // RichAutomate & WhatsApp
  const richDb = readActiveDbProviderConfig('RichAutomate');
  setIfValid('RICHAUTOMATE_API_KEY', richDb?.apiKey || process.env.RICHAUTOMATE_API_KEY);
  setIfValid('RICHAUTOMATE_SENDER_ID', richDb?.senderId || process.env.RICHAUTOMATE_SENDER_ID);
  setIfValid('RICHAUTOMATE_BASE_URL', richDb?.baseUrl || process.env.RICHAUTOMATE_BASE_URL);

  const waDb = readActiveDbProviderConfig('WhatsApp');
  setIfValid('WHATSAPP_API_TOKEN', waDb?.apiKey || waDb?.token || process.env.WHATSAPP_API_TOKEN);
  setIfValid(
    'WHATSAPP_PHONE_NUMBER_ID',
    waDb?.phoneNumberId || waDb?.endpointOrSender || process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  setIfValid('WHATSAPP_SUPPORT_PHONE', process.env.WHATSAPP_SUPPORT_PHONE);

  return out;
}

export async function pushVariablesToRailway(
  variables: Record<string, string>,
  options?: { skipDeploys?: boolean }
): Promise<{
  ok: boolean;
  syncedCount: number;
  syncedKeys: string[];
  error?: string;
}> {
  const cfg = resolveRailwaySyncConfig();
  if (!cfg.configured) {
    const err = 'Railway sync is not configured. Add a Railway key (API Token, Project ID, Environment ID) in Integrations or Railway Variables.';
    railwayRuntimeMeta.lastSyncStatus = 'error';
    railwayRuntimeMeta.lastError = err;
    return { ok: false, syncedCount: 0, syncedKeys: [], error: err };
  }

  const cleanEntries = Object.entries(variables).filter(
    ([k, v]) => !k.startsWith('RAILWAY_') && Boolean(String(v || '').trim())
  );
  if (cleanEntries.length === 0) {
    return { ok: false, syncedCount: 0, syncedKeys: [], error: 'No populated secret variables found to push.' };
  }

  const cleanVars = Object.fromEntries(cleanEntries);
  const syncedKeys = Object.keys(cleanVars);

  const input: Record<string, unknown> = {
    projectId: cfg.projectId,
    environmentId: cfg.environmentId,
    variables: cleanVars,
    skipDeploys: options?.skipDeploys ?? false,
  };
  if (cfg.serviceId) {
    input.serviceId = cfg.serviceId;
  }

  const mutation = `
    mutation variableCollectionUpsert($input: VariableCollectionUpsertInput!) {
      variableCollectionUpsert(input: $input)
    }
  `;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(RAILWAY_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: mutation, variables: { input } }),
      signal: controller.signal,
    });
    const payload = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok || Array.isArray(payload?.errors)) {
      const msg = payload?.errors?.[0]?.message || `Railway API returned HTTP ${resp.status}`;
      railwayRuntimeMeta.lastSyncStatus = 'error';
      railwayRuntimeMeta.lastError = msg;
      return { ok: false, syncedCount: 0, syncedKeys: [], error: msg };
    }

    railwayRuntimeMeta.lastSyncedAt = new Date().toISOString();
    railwayRuntimeMeta.lastSyncStatus = 'success';
    railwayRuntimeMeta.lastSyncedCount = syncedKeys.length;
    railwayRuntimeMeta.lastSyncedKeys = syncedKeys;
    railwayRuntimeMeta.lastError = '';

    return {
      ok: true,
      syncedCount: syncedKeys.length,
      syncedKeys,
    };
  } catch (err: any) {
    const msg = err?.name === 'AbortError' ? 'Railway variable sync timed out.' : err?.message || 'Railway variable sync failed.';
    railwayRuntimeMeta.lastSyncStatus = 'error';
    railwayRuntimeMeta.lastError = msg;
    return { ok: false, syncedCount: 0, syncedKeys: [], error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function isSensitiveEnvName(key: string): boolean {
  return /(KEY|SECRET|TOKEN|PASSWORD|PASS)/i.test(key);
}

export async function pushVariablesToNetlify(
  variables: Record<string, string>,
  options?: { triggerDeploy?: boolean }
): Promise<{
  ok: boolean;
  syncedCount: number;
  syncedKeys: string[];
  deployTriggered: boolean;
  siteName?: string;
  error?: string;
}> {
  const cfg = resolveNetlifySyncConfig();
  if (!cfg.configured) {
    const err =
      'Netlify sync is not configured. Add a Netlify key (Personal Access Token + Site ID) in Integrations or NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID in Netlify Environment Variables.';
    netlifyRuntimeMeta.lastSyncStatus = 'error';
    netlifyRuntimeMeta.lastError = err;
    return { ok: false, syncedCount: 0, syncedKeys: [], deployTriggered: false, error: err };
  }

  let safeSiteId = '';
  try {
    safeSiteId = validateNetlifySiteId(cfg.siteId);
  } catch (err: any) {
    const msg = err?.message || 'Invalid Netlify Site ID.';
    netlifyRuntimeMeta.lastSyncStatus = 'error';
    netlifyRuntimeMeta.lastError = msg;
    return { ok: false, syncedCount: 0, syncedKeys: [], deployTriggered: false, error: msg };
  }

  const cleanEntries = Object.entries(variables).filter(
    ([k, v]) =>
      !k.startsWith('RAILWAY_') &&
      !k.startsWith('RENDER_') &&
      !k.startsWith('NETLIFY_') &&
      k !== 'SITE_ID' &&
      k !== 'ACCOUNT_ID' &&
      k !== 'URL' &&
      k !== 'DEPLOY_PRIME_URL' &&
      Boolean(String(v || '').trim())
  );
  if (cleanEntries.length === 0) {
    return {
      ok: false,
      syncedCount: 0,
      syncedKeys: [],
      deployTriggered: false,
      error: 'No populated secret variables found to push to Netlify.',
    };
  }

  const siteInfo = await fetchNetlifySiteInfo(cfg.authToken, safeSiteId);
  if (!siteInfo.ok) {
    netlifyRuntimeMeta.lastSyncStatus = 'error';
    netlifyRuntimeMeta.lastError = siteInfo.note;
    return { ok: false, syncedCount: 0, syncedKeys: [], deployTriggered: false, error: siteInfo.note };
  }

  const accountId = String(cfg.accountId || siteInfo.accountId || siteInfo.accountSlug || '').trim();
  if (!accountId) {
    const msg = 'Unable to determine Netlify Account ID for this site. Add your Netlify Account ID or slug.';
    netlifyRuntimeMeta.lastSyncStatus = 'error';
    netlifyRuntimeMeta.lastError = msg;
    return { ok: false, syncedCount: 0, syncedKeys: [], deployTriggered: false, error: msg };
  }

  const syncedKeys: string[] = [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    // Discover existing site variables so we create missing keys via POST and update existing keys via PUT
    const existingKeys = new Set<string>();
    const listResp = await fetch(
      `${NETLIFY_API_BASE}/accounts/${encodeURIComponent(accountId)}/env?site_id=${encodeURIComponent(safeSiteId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cfg.authToken}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    if (listResp.ok) {
      const existingList = (await listResp.json().catch(() => [])) as any[];
      if (Array.isArray(existingList)) {
        for (const item of existingList) {
          if (item?.key) existingKeys.add(String(item.key));
        }
      }
    }

    const toCreate: Array<{
      key: string;
      is_secret: boolean;
      values: Array<{ context: string; value: string }>;
    }> = [];
    const toUpdate: Array<[string, string]> = [];

    for (const [envKey, envValue] of cleanEntries) {
      if (existingKeys.has(envKey)) {
        toUpdate.push([envKey, String(envValue)]);
      } else {
        toCreate.push({
          key: envKey,
          is_secret: isSensitiveEnvName(envKey),
          values: [{ context: 'all', value: String(envValue) }],
        });
      }
    }

    if (toCreate.length > 0) {
      const createResp = await fetch(
        `${NETLIFY_API_BASE}/accounts/${encodeURIComponent(accountId)}/env?site_id=${encodeURIComponent(safeSiteId)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.authToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(toCreate),
          signal: controller.signal,
        }
      );
      if (!createResp.ok) {
        const errPayload = (await createResp.json().catch(() => ({}))) as any;
        const msg = errPayload?.message || `Netlify API rejected env creation (HTTP ${createResp.status})`;
        netlifyRuntimeMeta.lastSyncStatus = 'error';
        netlifyRuntimeMeta.lastError = msg;
        return { ok: false, syncedCount: 0, syncedKeys: [], deployTriggered: false, error: msg };
      }
      for (const item of toCreate) {
        syncedKeys.push(item.key);
      }
    }

    for (const [envKey, envValue] of toUpdate) {
      const putResp = await fetch(
        `${NETLIFY_API_BASE}/accounts/${encodeURIComponent(accountId)}/env/${encodeURIComponent(envKey)}?site_id=${encodeURIComponent(safeSiteId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${cfg.authToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            key: envKey,
            is_secret: isSensitiveEnvName(envKey),
            values: [{ context: 'all', value: envValue }],
          }),
          signal: controller.signal,
        }
      );
      if (!putResp.ok) {
        const errPayload = (await putResp.json().catch(() => ({}))) as any;
        const msg = errPayload?.message || `Netlify API rejected update for ${envKey} (HTTP ${putResp.status})`;
        netlifyRuntimeMeta.lastSyncStatus = 'error';
        netlifyRuntimeMeta.lastError = msg;
        return {
          ok: false,
          syncedCount: syncedKeys.length,
          syncedKeys,
          deployTriggered: false,
          error: msg,
        };
      }
      syncedKeys.push(envKey);
    }

    let deployTriggered = false;
    if (options?.triggerDeploy) {
      const deployResp = await fetch(
        `${NETLIFY_API_BASE}/sites/${encodeURIComponent(safeSiteId)}/builds`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.authToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ clear_cache: false }),
          signal: controller.signal,
        }
      );
      deployTriggered = deployResp.ok;
    }

    netlifyRuntimeMeta.lastSyncedAt = new Date().toISOString();
    netlifyRuntimeMeta.lastSyncStatus = 'success';
    netlifyRuntimeMeta.lastSyncedCount = syncedKeys.length;
    netlifyRuntimeMeta.lastSyncedKeys = syncedKeys;
    netlifyRuntimeMeta.lastError = '';
    netlifyRuntimeMeta.deployTriggered = deployTriggered;
    netlifyRuntimeMeta.siteName = siteInfo.siteName || safeSiteId;

    return {
      ok: true,
      syncedCount: syncedKeys.length,
      syncedKeys,
      deployTriggered,
      siteName: netlifyRuntimeMeta.siteName,
    };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError' ? 'Netlify variable sync timed out.' : err?.message || 'Netlify variable sync failed.';
    netlifyRuntimeMeta.lastSyncStatus = 'error';
    netlifyRuntimeMeta.lastError = msg;
    return { ok: false, syncedCount: syncedKeys.length, syncedKeys, deployTriggered: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export function getUnifiedSecretsStatus() {
  const fg = resolveFamGatewayConfig();
  const railway = resolveRailwaySyncConfig();
  const netlifyCfg = resolveNetlifySyncConfig();
  const envBoot = hasConfiguredEnvBootstrap();

  const saRow = db
    .prepare("SELECT password_hash FROM users WHERE lower(email) = 'admin@easyfirms.in'")
    .get() as { password_hash?: string } | undefined;
  const uiOverrideRow = db
    .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
    .get() as { value?: string } | undefined;
  const hasPermanentUiPass = uiOverrideRow?.value === '1' && Boolean(saRow?.password_hash);
  const hasEnvSaPass = Boolean(process.env.SUPERADMIN_PASSWORD?.trim());
  const hasDbSaPass = Boolean(saRow?.password_hash && saRow.password_hash.length > 0);

  const metaUpdatedRow = db
    .prepare("SELECT updated_at FROM platform_secrets_meta WHERE key = 'superadmin_password_updated_at'")
    .get() as { updated_at?: string } | undefined;

  const hasCustomEncryptionKey = Boolean(process.env.CREDENTIAL_ENCRYPTION_KEY?.trim());
  const hasCustomSessionSecret = Boolean(process.env.SESSION_SECRET?.trim());

  const trigisDb = parseAllProviderS3Keys('TrigisAPI', false).length > 0;
  const trigisEnv = Boolean(getEnvTrigisConfig());
  const r2Db = parseAllProviderS3Keys('Cloudflare R2', false).length > 0;
  const r2Env = Boolean(getEnvCloudflareR2Config());
  const d1Db = parseAllCloudflareD1Keys(false).length > 0;
  const d1Env = Boolean(getEnvCloudflareD1Config());
  const brevoDb = Boolean(readActiveDbProviderConfig('Brevo Email'));
  const brevoEnv = Boolean(process.env.BREVO_API_KEY?.trim() || process.env.BREVO_SMTP_PASS?.trim());
  const richDb = Boolean(readActiveDbProviderConfig('RichAutomate'));
  const richEnv = Boolean(process.env.RICHAUTOMATE_API_KEY?.trim());

  const checklist = [
    {
      key: 'SUPERADMIN_PASSWORD',
      group: 'Admin & Security',
      isSet: hasEnvSaPass || hasDbSaPass,
      source: hasPermanentUiPass
        ? 'Permanent DB + Cloud Vault'
        : hasDbSaPass
          ? 'Cloud DB Hash'
          : hasEnvSaPass
            ? 'Env Fallback'
            : 'Not Set',
    },
    {
      key: 'CREDENTIAL_ENCRYPTION_KEY',
      group: 'Admin & Security',
      isSet: hasCustomEncryptionKey,
      source: hasCustomEncryptionKey ? 'Host Env' : 'Dev Fallback (Set in Netlify!)',
    },
    {
      key: 'SESSION_SECRET',
      group: 'Admin & Security',
      isSet: hasCustomSessionSecret || Boolean(getLocalDataDir()),
      source: hasCustomSessionSecret
        ? 'Host Env'
        : getLocalDataDir()
          ? 'Local Durable Secret'
          : 'Ephemeral RAM Fallback',
    },
    {
      key: 'FAMGATEWAY_API_KEY',
      group: 'FamGateway UPI',
      isSet: Boolean(fg.apiKey),
      source: fg.source === 'unified' ? 'Unified (Both)' : fg.source === 'cloud_db' ? 'Cloud DB' : fg.source === 'env' ? 'Host Env' : 'Not Set',
    },
    {
      key: 'FAMGATEWAY_FAM_ID',
      group: 'FamGateway UPI',
      isSet: Boolean(fg.famId),
      source: fg.source === 'unified' ? 'Unified (Both)' : fg.source === 'cloud_db' ? 'Cloud DB' : fg.source === 'env' ? 'Host Env' : 'Not Set',
    },
    {
      key: 'FAMGATEWAY_MERCHANT_VPA',
      group: 'FamGateway UPI',
      isSet: Boolean(fg.merchantVpa),
      source: !fg.merchantVpa
        ? 'Not Set'
        : process.env.FAMGATEWAY_MERCHANT_VPA && fg.keyId
          ? 'Unified (Both)'
          : process.env.FAMGATEWAY_MERCHANT_VPA
            ? 'Host Env'
            : 'Cloud DB',
    },
    {
      key: 'FAMGATEWAY_WEBHOOK_SECRET',
      group: 'FamGateway UPI',
      isSet: Boolean(fg.webhookSecret),
      source: fg.webhookSecret ? (process.env.FAMGATEWAY_WEBHOOK_SECRET ? 'Unified / Env' : 'Cloud DB') : 'Not Set',
    },
    {
      key: 'TRIGIS_ACCESS_KEY_ID',
      group: 'Cloud Persistence',
      isSet: trigisDb || trigisEnv,
      source: trigisDb && trigisEnv ? 'Unified (Both)' : trigisDb ? 'Cloud DB' : trigisEnv ? 'Host Env' : 'Not Set',
    },
    {
      key: 'R2_ACCESS_KEY_ID',
      group: 'Cloud Persistence',
      isSet: r2Db || r2Env,
      source: r2Db && r2Env ? 'Unified (Both)' : r2Db ? 'Cloud DB' : r2Env ? 'Host Env' : 'Not Set',
    },
    {
      key: 'CLOUDFLARE_API_TOKEN',
      group: 'Cloud Persistence',
      isSet: d1Db || d1Env,
      source: d1Db && d1Env ? 'Unified (Both)' : d1Db ? 'Cloud DB' : d1Env ? 'Host Env' : 'Not Set',
    },
    {
      key: 'BREVO_API_KEY',
      group: 'Messaging',
      isSet: brevoDb || brevoEnv,
      source: brevoDb && brevoEnv ? 'Unified (Both)' : brevoDb ? 'Cloud DB' : brevoEnv ? 'Host Env' : 'Not Set',
    },
    {
      key: 'RICHAUTOMATE_API_KEY',
      group: 'Messaging',
      isSet: richDb || richEnv,
      source: richDb && richEnv ? 'Unified (Both)' : richDb ? 'Cloud DB' : richEnv ? 'Host Env' : 'Not Set',
    },
    {
      key: 'NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID',
      group: 'Netlify Sync',
      isSet: netlifyCfg.configured,
      source: netlifyCfg.source === 'unified' ? 'Unified (Both)' : netlifyCfg.source === 'cloud_db' ? 'Cloud DB' : netlifyCfg.source === 'env' ? 'Host Env' : 'Not Set',
    },
    {
      key: 'EF_RAILWAY_TOKEN / RAILWAY_API_TOKEN',
      group: 'Railway Sync',
      isSet: railway.configured,
      source: railway.source === 'unified' ? 'Unified (Both)' : railway.source === 'cloud_db' ? 'Cloud DB' : railway.source === 'env' ? 'Host Env' : 'Not Set',
    },
  ];

  return {
    bootstrappedInEnv: envBoot.any,
    envProviders: envBoot,
    famGateway: {
      configured: fg.configured,
      directVpaConfigured: !fg.configured && Boolean(fg.merchantVpa),
      source: fg.source,
      baseUrl: fg.baseUrl,
      merchantVpa: fg.merchantVpa,
      hasWebhookSecret: Boolean(fg.webhookSecret),
      apiKeyPreview: maskSecret(fg.apiKey),
      famIdPreview: maskSecret(fg.famId),
    },
    superAdminPassword: {
      configured: hasEnvSaPass || hasDbSaPass,
      hasEnvPassword: hasEnvSaPass,
      hasDbPasswordHash: hasDbSaPass,
      source: hasPermanentUiPass
        ? 'Permanent DB + Cloud Vault'
        : hasDbSaPass
          ? 'Cloud DB'
          : hasEnvSaPass
            ? 'Env Fallback'
            : 'Unclaimed',
      updatedAt: metaUpdatedRow?.updated_at || '',
    },
    encryption: {
      hasCustomEncryptionKey,
      hasCustomSessionSecret,
      railwayReady: hasCustomEncryptionKey && hasCustomSessionSecret,
      netlifyReady: hasCustomEncryptionKey && hasCustomSessionSecret && envBoot.any,
    },
    netlify: {
      configured: netlifyCfg.configured,
      source: netlifyCfg.source,
      siteIdPreview: maskSecret(netlifyCfg.siteId),
      siteName: netlifyRuntimeMeta.siteName,
      lastSyncedAt: netlifyRuntimeMeta.lastSyncedAt,
      lastSyncStatus: netlifyRuntimeMeta.lastSyncStatus,
      lastSyncedCount: netlifyRuntimeMeta.lastSyncedCount,
      lastSyncedKeys: netlifyRuntimeMeta.lastSyncedKeys,
      lastError: netlifyRuntimeMeta.lastError,
      deployTriggered: netlifyRuntimeMeta.deployTriggered,
    },
    railway: {
      configured: railway.configured,
      source: railway.source,
      projectIdPreview: maskSecret(railway.projectId),
      environmentIdPreview: maskSecret(railway.environmentId),
      serviceIdPreview: railway.serviceId ? maskSecret(railway.serviceId) : 'Project-wide',
      lastSyncedAt: railwayRuntimeMeta.lastSyncedAt,
      lastSyncStatus: railwayRuntimeMeta.lastSyncStatus,
      lastSyncedCount: railwayRuntimeMeta.lastSyncedCount,
      lastSyncedKeys: railwayRuntimeMeta.lastSyncedKeys,
      lastError: railwayRuntimeMeta.lastError,
    },
    readyVariableCount: Object.keys(collectUnifiedRuntimeSecretsForRailway()).length,
    checklist,
  };
}
