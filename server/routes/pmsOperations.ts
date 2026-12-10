import crypto from 'crypto';
import path from 'path';
import { Router, type Request } from 'express';
import multer from 'multer';
import { db, uid } from '../db';
import { canDecryptSensitive, decryptSensitive, encryptSensitive, hashPassword, maskSecret, verifyPassword } from '../crypto';
import { hasPermission, logActivity, rateLimit, requireAuth, requireBillingAdmin, requirePermission, requireSuperAdmin, SUPERADMIN_EMAIL } from '../middleware';
import { logSecurityEvent, validateUploadedFileBuffer } from '../security';
import {
  buildCloudflareR2Endpoint,
  DEFAULT_TRIGIS_ENDPOINT,
  deleteVaultObject,
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
  getVaultObject,
  normalizeBaseEndpointForBucket,
  normalizeSafeS3Endpoint,
  putRemoteS3Object,
  testS3StorageConnection,
  type S3AddressingStyle,
  type S3StorageConfig,
} from '../trigisVault';
import {
  getEnvCloudflareD1Config,
  testCloudflareD1Connection,
  validateCloudflareD1Config,
} from '../cloudflareD1';
import {
  commitCloudDatabaseSnapshot,
  getCloudPersistenceStatus,
  hasConfiguredCloudTargets,
  parseAllCloudflareD1Keys,
  recordDeletedIntegrationKeyId,
  refreshPlatformSecretsFromCloudIfStale,
  syncAllPlatformPersistence,
  syncPlatformSecretsToCloudVault,
} from '../cloudPersistence';
import {
  commitBooksDatabaseSnapshot,
  getBooksCloudPersistenceStatus,
} from '../booksCloudPersistence';
import {
  type BrevoMode,
  DEFAULT_BREVO_SMTP_HOST,
  DEFAULT_BREVO_SMTP_PORT,
  isBrevoConfigured,
  normalizeSafeSmtpHost,
  parseSenderIdentity,
  renderFirmNotificationEmail,
  renderOtpVerificationEmail,
  sendEmailViaBrevo,
  verifyBrevoCredentials,
} from '../brevoMailer';
import { generateCaDocumentPdf } from '../pdfGenerator';
import {
  dispatchBulkWhatsAppMessage,
  dispatchWhatsAppMessage,
  hasRichAutomateConfigured,
  hasWhatsAppApiConfigured,
  normalizeWhatsAppDigits,
} from '../whatsappMessenger';
import {
  DEFAULT_RICHAUTOMATE_BASE_URL,
  getFirmPlanAndWhatsAppQuota,
  isProviderAssignable,
  normalizeSafeHttpsUrl,
  resolveScopedIntegrationKeyRows,
} from '../integrationResolver';
import {
  dispatchPromoToTargets,
  executePromoAutomationRule,
  getSuperAdminPromoEngineStatus,
  listWebsiteSignupTargets,
  type PromoChannel,
  type PromoSegment,
  type PromoTriggerType,
} from '../promoAutomation';
import { runBackgroundPortalRecheckForFirm } from '../portalVerifier';
import {
  buildP2PUpiIntentUri,
  collectUnifiedRuntimeSecretsForRailway,
  DEFAULT_FAMGATEWAY_BASE_URL,
  DEFAULT_FAMGATEWAY_VPA,
  getUnifiedSecretsStatus,
  isRealMerchantVpa,
  normalizeUpiIntentForQr,
  pushVariablesToNetlify,
  pushVariablesToRailway,
  resolveFamGatewayConfig,
  resolveNetlifySyncConfig,
  resolveRailwaySyncConfig,
  testFamGatewayConnection,
  testNetlifyConnection,
  testRailwayConnection,
} from '../secretsManager';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// WebSocket broadcast hook wired by server.ts
let wsBroadcast: (firmId: string, event: string, payload: unknown) => void = () => {};
export function setWsBroadcaster(fn: (firmId: string, event: string, payload: unknown) => void) {
  wsBroadcast = fn;
}

export const PLANS = [
  {
    code: 'starter_annual',
    name: 'Starter Practice',
    subtitle: 'Up to 5 Users · 500 Clients · 3 GB Storage',
    priceInr: 4999,
    noGst: true,
    maxUsers: 5 as number | null,
    maxClients: 500,
    storageMb: 3072,
  },
  {
    code: 'growth_annual',
    name: 'Growth Firm',
    subtitle: 'Up to 15 Users · 1,000 Clients · 10 GB Storage',
    priceInr: 10999,
    noGst: true,
    maxUsers: 15 as number | null,
    maxClients: 1000,
    storageMb: 10240,
  },
  {
    code: 'enterprise_annual',
    name: 'Scale Practice',
    subtitle: 'Unlimited Users · 3,000 Clients · 30 GB Storage',
    priceInr: 19999,
    noGst: true,
    maxUsers: null as number | null,
    maxClients: 3000,
    storageMb: 30720,
  },
];

export function getFirmPlanLimits(planCode: string) {
  const matched = PLANS.find((p) => p.code === planCode);
  if (matched) return matched;
  return {
    code: 'free_trial',
    name: '7-Day Free Trial',
    subtitle: '5 Users · 500 Clients · 2 GB Storage',
    priceInr: 0,
    noGst: true,
    maxUsers: 15 as number | null,
    maxClients: 500,
    storageMb: 2048,
  };
}

export function sanitizeStorageProviderForUser(rawProvider: string, isSuperAdmin: boolean): string {
  if (isSuperAdmin) return rawProvider || 'Cloud Vault';
  return 'Encrypted Cloud Vault';
}

export function resolveUploadedDocumentName(originalName: string, requestedName?: unknown): string {
  const cleanOriginal =
    path
      .basename(String(originalName || 'document'))
      .replace(/[\u0000-\u001f/\\<>:"|?*]+/g, '_')
      .trim() || 'document';
  const originalExt = path.extname(cleanOriginal);

  const rawCustom = String(requestedName ?? '')
    .replace(/[\u0000-\u001f/\\<>:"|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();

  if (!rawCustom) return cleanOriginal;
  if (originalExt && !rawCustom.toLowerCase().endsWith(originalExt.toLowerCase())) {
    return `${rawCustom}${originalExt}`;
  }
  return rawCustom;
}

function parseIntegrationKeyConfig(row: any, provider: 'TrigisAPI' | 'Cloudflare R2'): S3StorageConfig | null {
  if (!row?.config_enc) return null;
  try {
    const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
    if (!parsed.accessKeyId || !parsed.secretAccessKey || !parsed.bucket) return null;
    const bucket = String(parsed.bucket).trim();
    const endpoint =
      provider === 'Cloudflare R2'
        ? buildCloudflareR2Endpoint(parsed.accountId, parsed.endpoint)
        : normalizeBaseEndpointForBucket(parsed.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
    return {
      id: row.id || '',
      provider,
      accessKeyId: String(parsed.accessKeyId).trim(),
      secretAccessKey: String(parsed.secretAccessKey).trim(),
      bucket,
      endpoint,
      region: String(parsed.region || 'auto').trim() || 'auto',
      accountId: parsed.accountId ? String(parsed.accountId).trim() : '',
      addressingStyle: (parsed.addressingStyle as S3AddressingStyle) || 'auto',
      capacityMb: Number(row.capacity_mb || parsed.capacityMb || 0),
      usedBytes: Number(row.used_bytes || 0),
      label: String(row.label || parsed.label || provider),
    };
  } catch {
    return null;
  }
}

export function getOrderedStorageKeys(firmId: string, provider: 'TrigisAPI' | 'Cloudflare R2'): S3StorageConfig[] {
  const rows = resolveScopedIntegrationKeyRows(firmId, provider, { excludeStatus: 'Full' });

  const configs: S3StorageConfig[] = [];
  for (const r of rows) {
    const parsed = parseIntegrationKeyConfig(r, provider);
    if (parsed) configs.push(parsed);
  }

  if (configs.length === 0) {
    const envCfg = provider === 'Cloudflare R2' ? getEnvCloudflareR2Config() : getEnvTrigisConfig();
    if (envCfg) configs.push(envCfg);
  }
  return configs;
}

export function getStorageConfigByKeyId(keyId?: string, firmId?: string): S3StorageConfig | null {
  if (keyId) {
    const row = db.prepare('SELECT id, provider, label, config_enc, capacity_mb, used_bytes FROM integration_keys WHERE id = ?').get(keyId) as any;
    if (row && (row.provider === 'TrigisAPI' || row.provider === 'Cloudflare R2')) {
      const parsed = parseIntegrationKeyConfig(row, row.provider);
      if (parsed) return parsed;
    }
  }
  if (firmId) {
    const trigisKeys = getOrderedStorageKeys(firmId, 'TrigisAPI');
    if (trigisKeys[0]) return trigisKeys[0];
    const r2Keys = getOrderedStorageKeys(firmId, 'Cloudflare R2');
    if (r2Keys[0]) return r2Keys[0];
  }
  return null;
}

export function getAllStorageConfigsForFile(keyId?: string, firmId?: string): S3StorageConfig[] {
  const list: S3StorageConfig[] = [];
  if (keyId) {
    const primary = getStorageConfigByKeyId(keyId, firmId);
    if (primary) list.push(primary);
  }
  if (firmId) {
    list.push(...getOrderedStorageKeys(firmId, 'TrigisAPI'));
    list.push(...getOrderedStorageKeys(firmId, 'Cloudflare R2'));
  }
  const allRows = db
    .prepare(
      `SELECT id, provider, label, config_enc, capacity_mb, used_bytes
       FROM integration_keys
       WHERE provider IN ('TrigisAPI', 'Cloudflare R2')
       ORDER BY is_active DESC, created_at ASC`
    )
    .all() as any[];
  for (const r of allRows) {
    const parsed = parseIntegrationKeyConfig(r, r.provider);
    if (parsed) list.push(parsed);
  }
  const envTrigis = getEnvTrigisConfig();
  if (envTrigis) list.push(envTrigis);
  const envR2 = getEnvCloudflareR2Config();
  if (envR2) list.push(envR2);
  return list;
}

function buildContentDisposition(disposition: 'inline' | 'attachment', rawName: string): string {
  const clean = String(rawName || 'document').replace(/[\r\n\u0000-\u001f]+/g, '_').trim() || 'document';
  const asciiFallback = clean.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'document';
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function resolveSafePreviewMimeType(fileName: string, storedMime?: string): { safeMime: string; attachmentMime: string } {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const rawMime = String(storedMime || 'application/octet-stream').toLowerCase();
  const inferredByExt: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.txt': 'text/plain; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.log': 'text/plain; charset=utf-8',
    '.md': 'text/plain; charset=utf-8',
  };

  const attachmentMime =
    storedMime && rawMime !== 'application/octet-stream'
      ? String(storedMime)
      : inferredByExt[ext] || 'application/octet-stream';

  // Prevent inline script execution for uploaded HTML or SVG files
  if (rawMime.includes('html') || rawMime.includes('svg') || ext === '.html' || ext === '.htm' || ext === '.svg') {
    return { safeMime: 'text/plain; charset=utf-8', attachmentMime };
  }

  return { safeMime: attachmentMime, attachmentMime };
}

export async function storeFirmDocumentWithTierRouting(params: {
  firmId: string;
  clientId?: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  storageKey: string;
  actorName?: string;
}): Promise<{ provider: string; storageKeyId: string; routedProvider?: string }> {
  // Route ALL firms (both free_trial and paid) to TrigisAPI first, auto-shifting across keys and to Cloudflare R2 when full
  const trigisCandidates = getOrderedStorageKeys(params.firmId, 'TrigisAPI');
  const r2Candidates = getOrderedStorageKeys(params.firmId, 'Cloudflare R2');
  const candidates = [...trigisCandidates, ...r2Candidates];

  if (candidates.length === 0) {
    throw Object.assign(
      new Error('Cloud storage required: connect a TrigisAPI or Cloudflare R2 bucket in Super Admin -> Integrations. Local storage is disabled.'),
      { status: 503, code: 'CLOUD_STORAGE_REQUIRED' }
    );
  }

  const markKeyFull = (cfg: S3StorageConfig, reason: string) => {
    if (!cfg.id) return;
    const keyRow = db.prepare('SELECT firm_id, provider FROM integration_keys WHERE id = ?').get(cfg.id) as any;
    db.prepare("UPDATE integration_keys SET status = 'Full', is_active = 0, last_error = ? WHERE id = ?").run(reason, cfg.id);
    if (keyRow) {
      syncProviderRowFromKeys(keyRow.firm_id, keyRow.provider, params.actorName || 'System Failover');
    }
  };

  const activateKey = (cfg: S3StorageConfig) => {
    if (!cfg.id) return;
    const keyRow = db.prepare('SELECT firm_id, provider FROM integration_keys WHERE id = ?').get(cfg.id) as any;
    if (!keyRow) return;
    db.prepare('UPDATE integration_keys SET is_active = 0 WHERE firm_id = ? AND provider = ?').run(keyRow.firm_id, keyRow.provider);
    db.prepare("UPDATE integration_keys SET is_active = 1, status = 'Connected', last_error = '' WHERE id = ?").run(cfg.id);
    syncProviderRowFromKeys(keyRow.firm_id, keyRow.provider, params.actorName || 'System Failover');
  };

  let lastRemoteError = '';
  for (const cfg of candidates) {
    const capBytes = (cfg.capacityMb || 0) > 0 ? (cfg.capacityMb || 0) * 1024 * 1024 : 0;
    const used = cfg.usedBytes || 0;
    if (capBytes > 0 && used + params.buffer.length > capBytes) {
      markKeyFull(cfg, 'Storage capacity full — automatically shifted to next key');
      continue;
    }

    const remoteRes = await putRemoteS3Object(params.storageKey, params.buffer, params.mimeType, cfg);
    if (remoteRes.ok) {
      activateKey(cfg);
      if (cfg.id) {
        db.prepare('UPDATE integration_keys SET used_bytes = used_bytes + ? WHERE id = ?').run(params.buffer.length, cfg.id);
      }
      const label = cfg.label ? ` (${cfg.label})` : '';
      const providerLabel = cfg.provider === 'Cloudflare R2' ? `Cloudflare R2${label}` : `TrigisAPI Storage${label}`;
      return {
        provider: providerLabel,
        storageKeyId: cfg.id || '',
        routedProvider: cfg.provider,
      };
    }

    if (remoteRes.quotaFull) {
      markKeyFull(cfg, 'Remote bucket quota exceeded — automatically shifted to next key');
      continue;
    }
    lastRemoteError = remoteRes.error || `${cfg.provider} bucket unreachable`;
  }

  throw Object.assign(
    new Error(
      `All configured TrigisAPI and Cloudflare R2 buckets are full or unreachable${lastRemoteError ? ` (${lastRemoteError})` : ''}. Add or verify keys in Super Admin -> Integrations.`
    ),
    { status: 503, code: 'CLOUD_STORAGE_EXHAUSTED' }
  );
}

function buildFirmDatabaseSnapshot(firmId: string) {
  const firm = db
    .prepare('SELECT id, name, firm_type, gstin, pan, city, phone, email, plan_code, storage_quota_mb, trial_ends_at, created_at FROM firms WHERE id = ?')
    .get(firmId) as any;
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.short_name, u.email, u.mobile, u.email_verified, u.mobile_verified, u.created_at,
              fm.role, fm.status as membership_status
       FROM firm_memberships fm
       JOIN users u ON u.id = fm.user_id
       WHERE fm.firm_id = ? AND lower(u.email) != 'admin@easyfirms.in'
       ORDER BY u.created_at ASC`
    )
    .all(firmId);
  const rawClients = db.prepare('SELECT * FROM clients WHERE firm_id = ? ORDER BY created_at DESC').all(firmId) as any[];
  const clients = rawClients.map((c) => ({
    id: c.id,
    firm_id: c.firm_id,
    file_no: c.file_no,
    client_type: c.client_type,
    name: c.name,
    trade_name: c.trade_name,
    dob_inc: c.dob_inc,
    pan: c.pan,
    tan: c.tan,
    gst_applicable: Boolean(c.gst_applicable),
    gstin: c.gstin,
    gst_reg_type: c.gst_reg_type,
    gst_reg_date: c.gst_reg_date,
    qrmp_preference: c.qrmp_preference,
    email: c.email,
    mobile: c.mobile,
    registered_address: c.registered_address,
    notes: c.notes,
    tags: safeJsonParse(c.tags_json, []),
    applicableTasks: safeJsonParse(c.applicable_tasks_json, []),
    defaultUsers: safeJsonParse(c.default_users_json, {}),
    customValues: safeJsonParse(c.custom_values_json, {}),
    hasLogins: Boolean(c.encrypted_logins),
    is_active: Boolean(c.is_active),
    created_at: c.created_at,
  }));
  const contactPersons = db
    .prepare(
      `SELECT id, firm_id, name, primary_email, emails_json, primary_mobile, mobiles_json, whatsapp, pan, din, designation, address, dob, anniversary, dsc_expiry, is_active, created_at
       FROM contact_persons WHERE firm_id = ?`
    )
    .all(firmId);
  const clientContacts = db.prepare('SELECT * FROM client_contacts WHERE firm_id = ?').all(firmId);
  const clientGroups = db.prepare('SELECT * FROM client_groups WHERE firm_id = ?').all(firmId);
  const clientGroupMembers = db.prepare('SELECT * FROM client_group_members WHERE firm_id = ?').all(firmId);
  const customFields = db.prepare('SELECT * FROM custom_fields WHERE firm_id = ?').all(firmId);
  const tasks = db.prepare('SELECT * FROM tasks WHERE firm_id = ?').all(firmId);
  const taskChecklists = db.prepare('SELECT * FROM task_checklists WHERE firm_id = ?').all(firmId);
  const payments = db.prepare('SELECT * FROM receipts_payments WHERE firm_id = ?').all(firmId);
  const invoices = db.prepare('SELECT * FROM invoices WHERE firm_id = ?').all(firmId);
  const files = db.prepare('SELECT * FROM files_metadata WHERE firm_id = ?').all(firmId);
  const settings = db.prepare('SELECT * FROM firm_settings WHERE firm_id = ?').get(firmId);

  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    firmId,
    firm,
    users,
    settings,
    clients,
    contactPersons,
    clientContacts,
    clientGroups,
    clientGroupMembers,
    customFields,
    tasks,
    taskChecklists,
    payments,
    invoices,
    files,
  };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  try {
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function syncFirmDatabaseToTrigis(firmId: string): Promise<{
  provider: string;
  storageKey: string;
  bytes: number;
  r2Mirrored: boolean;
  d1Synced: boolean;
  counts: Record<string, number>;
}> {
  const snapshot = buildFirmDatabaseSnapshot(firmId);
  const payload = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
  const storageKey = `${firmId}/_database/easyfirms-db-snapshot.json`;

  const s3Candidates = [
    ...getOrderedStorageKeys(firmId, 'TrigisAPI'),
    ...getOrderedStorageKeys(firmId, 'Cloudflare R2'),
  ];

  let providerLabel = '';
  let routedToR2 = false;
  if (s3Candidates.length > 0) {
    const stored = await storeFirmDocumentWithTierRouting({
      firmId,
      fileName: 'easyfirms-db-snapshot.json',
      mimeType: 'application/json',
      buffer: payload,
      storageKey,
      actorName: 'Super Admin',
    });
    providerLabel = stored.provider;
    routedToR2 = stored.routedProvider === 'Cloudflare R2';
  }

  const cloudCommit = await commitCloudDatabaseSnapshot({ reason: `syncFirmDatabase:${firmId}` });
  await commitBooksDatabaseSnapshot({ reason: `syncFirmDatabase:${firmId}` }).catch(() => null);
  if (!providerLabel && cloudCommit.ok) {
    providerLabel = cloudCommit.provider;
  }
  if (!providerLabel && !cloudCommit.ok) {
    throw Object.assign(
      new Error(cloudCommit.error || 'Connect TrigisAPI, Cloudflare R2, or Cloudflare D1 before syncing database snapshots.'),
      { status: 503, code: 'CLOUD_STORAGE_REQUIRED' }
    );
  }

  return {
    provider: providerLabel || cloudCommit.provider,
    storageKey,
    bytes: payload.length,
    r2Mirrored: routedToR2 || cloudCommit.r2Synced,
    d1Synced: cloudCommit.d1Synced,
    counts: {
      users: snapshot.users.length,
      clients: snapshot.clients.length,
      tasks: snapshot.tasks.length,
      payments: snapshot.payments.length,
      invoices: snapshot.invoices.length,
      files: snapshot.files.length,
    },
  };
}

export async function syncAllFirmsDatabaseToTrigis(): Promise<{
  firmsSynced: number;
  filesMigrated: number;
  masterStorageKey: string;
  masterProvider: string;
  r2Mirrored: boolean;
  d1Synced: boolean;
  results: Array<{ firmId: string; firmName: string; planCode: string; provider: string; users: number; clients: number; files: number }>;
}> {
  const allFirms = db.prepare('SELECT id, name, plan_code FROM firms ORDER BY created_at DESC').all() as Array<{
    id: string;
    name: string;
    plan_code: string;
  }>;

  const s3Candidates = [
    ...getOrderedStorageKeys('', 'TrigisAPI'),
    ...getOrderedStorageKeys('', 'Cloudflare R2'),
  ];
  const d1Candidates = parseAllCloudflareD1Keys(false);
  if (s3Candidates.length === 0 && d1Candidates.length === 0) {
    throw Object.assign(
      new Error('Configure TrigisAPI, Cloudflare R2, or Cloudflare D1 in Super Admin -> Integrations before syncing.'),
      { status: 503, code: 'CLOUD_STORAGE_REQUIRED' }
    );
  }

  const results: Array<{ firmId: string; firmName: string; planCode: string; provider: string; users: number; clients: number; files: number }> = [];
  const masterFirmSnapshots: any[] = [];

  for (const f of allFirms) {
    const snap = buildFirmDatabaseSnapshot(f.id);
    masterFirmSnapshots.push(snap);
    const synced = await syncFirmDatabaseToTrigis(f.id);
    results.push({
      firmId: f.id,
      firmName: f.name,
      planCode: f.plan_code || 'free_trial',
      provider: synced.provider,
      users: synced.counts.users,
      clients: synced.counts.clients,
      files: synced.counts.files,
    });
  }

  const masterPayload = Buffer.from(
    JSON.stringify(
      {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        totalFirms: allFirms.length,
        firms: masterFirmSnapshots,
      },
      null,
      2
    ),
    'utf8'
  );
  const masterStorageKey = 'platform/_database/all-users-clients-master.json';
  const anchorFirmId = allFirms[0]?.id || 'firm_demo_shree';
  let masterProvider = '';
  let routedR2 = false;
  if (s3Candidates.length > 0) {
    const masterStored = await storeFirmDocumentWithTierRouting({
      firmId: anchorFirmId,
      fileName: 'all-users-clients-master.json',
      mimeType: 'application/json',
      buffer: masterPayload,
      storageKey: masterStorageKey,
      actorName: 'Super Admin',
    });
    masterProvider = masterStored.provider;
    routedR2 = masterStored.routedProvider === 'Cloudflare R2';
  }

  const cloudCommit = await commitCloudDatabaseSnapshot({ reason: 'syncAllFirmsDatabase' });
  if (!masterProvider) {
    masterProvider = cloudCommit.provider;
  }

  return {
    firmsSynced: allFirms.length,
    filesMigrated: 0,
    masterStorageKey,
    masterProvider,
    r2Mirrored: routedR2 || cloudCommit.r2Synced,
    d1Synced: cloudCommit.d1Synced,
    results,
  };
}

const pendingFirmBackupTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function scheduleFirmDatabaseBackup(firmId: string) {
  if (!firmId) return;
  const existing = pendingFirmBackupTimers.get(firmId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingFirmBackupTimers.delete(firmId);
    commitCloudDatabaseSnapshot({ reason: `scheduled:${firmId}` }).catch(() => {});
  }, 250);
  pendingFirmBackupTimers.set(firmId, timer);
}

// ─── GLOBAL SEARCH & NOTIFICATIONS ───────────────────────────────────────────
router.get('/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) return res.json({ clients: [], tasks: [], contacts: [] });
  const firmId = req.auth!.firmId;
  const clients = db
    .prepare('SELECT id, file_no, name, trade_name, pan, gstin FROM clients WHERE firm_id = ? AND is_active = 1')
    .all(firmId)
    .filter((c: any) => c.name.toLowerCase().includes(q) || (c.trade_name || '').toLowerCase().includes(q) || c.file_no.toLowerCase().includes(q))
    .slice(0, 8);
  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.period, t.due_date, t.status, c.name as client_name
       FROM tasks t JOIN clients c ON c.id = t.client_id WHERE t.firm_id = ?`
    )
    .all(firmId)
    .filter((t: any) => t.title.toLowerCase().includes(q) || t.client_name.toLowerCase().includes(q))
    .slice(0, 8);
  const contacts = db
    .prepare('SELECT id, name, primary_email, primary_mobile FROM contact_persons WHERE firm_id = ? AND is_active = 1')
    .all(firmId)
    .filter((c: any) => c.name.toLowerCase().includes(q) || (c.primary_mobile || '').includes(q))
    .slice(0, 6);
  return res.json({ clients, tasks, contacts });
});

router.get('/notifications', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE firm_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/notifications/mark-read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE firm_id = ?').run(req.auth!.firmId);
  return res.json({ ok: true });
});

// ─── RECEIPTS & PAYMENTS ─────────────────────────────────────────────────────
function resolveClientContactChannels(firmId: string, clientId: string): { email: string; phone: string; name: string } {
  if (!clientId) return { email: '', phone: '', name: '' };
  const client = db.prepare('SELECT id, name, email, mobile FROM clients WHERE id = ? AND firm_id = ?').get(clientId, firmId) as any;
  if (!client) return { email: '', phone: '', name: '' };
  const contact = db
    .prepare(
      `SELECT cp.name, cp.primary_email, cp.whatsapp, cp.primary_mobile
       FROM client_contacts cc
       JOIN contact_persons cp ON cp.id = cc.contact_id
       WHERE cc.client_id = ? AND cc.firm_id = ?
       ORDER BY cc.is_primary DESC, cp.created_at ASC
       LIMIT 1`
    )
    .get(clientId, firmId) as any;
  return {
    email: String(contact?.primary_email || client.email || '').trim(),
    phone: String(contact?.whatsapp || contact?.primary_mobile || client.mobile || '').trim(),
    name: String(client.name || contact?.name || 'Client').trim(),
  };
}

router.get('/payments', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const rows = db
    .prepare(
      `SELECT rp.*, c.name as client_name, c.file_no, c.email as client_email_raw, c.mobile as client_mobile_raw,
              ps.name as source_name, pc.name as category_name
       FROM receipts_payments rp
       LEFT JOIN clients c ON c.id = rp.client_id
       LEFT JOIN payment_sources ps ON ps.id = rp.source_id
       LEFT JOIN payment_categories pc ON pc.id = rp.category_id
       WHERE rp.firm_id = ?
       ORDER BY rp.tx_date DESC, rp.created_at DESC`
    )
    .all(firmId) as any[];

  const enrichedRows = rows.map((r) => {
    const ch = r.client_id ? resolveClientContactChannels(firmId, r.client_id) : { email: '', phone: '', name: '' };
    return {
      ...r,
      client_email: ch.email || r.client_email_raw || '',
      client_whatsapp: ch.phone || r.client_mobile_raw || '',
    };
  });

  const totals = {
    received: enrichedRows.filter((r) => r.type === 'Received').reduce((s, r) => s + Number(r.amount), 0),
    paid: enrichedRows.filter((r) => r.type === 'Paid').reduce((s, r) => s + Number(r.amount), 0),
    receivable: enrichedRows.filter((r) => r.type === 'Receivable').reduce((s, r) => s + Number(r.amount), 0),
    payable: enrichedRows.filter((r) => r.type === 'Payable').reduce((s, r) => s + Number(r.amount), 0),
  };
  return res.json({ totals, rows: enrichedRows });
});

function resolveClientEmailRecipient(firmId: string, clientId: string): { email: string; name: string } {
  const ch = resolveClientContactChannels(firmId, clientId);
  return { email: ch.email, name: ch.name };
}

function buildPaymentReceiptPdfData(firmId: string, paymentId: string): {
  row: any;
  firm: any;
  receiptNo: string;
  pdfBuffer: Buffer;
  filename: string;
} | null {
  const row = db
    .prepare(
      `SELECT rp.*, c.name as client_name, c.file_no as client_file_no, c.pan as client_pan, c.gstin as client_gstin,
              c.email as client_email, c.mobile as client_mobile, c.registered_address as client_address,
              ps.name as source_name, pc.name as category_name
       FROM receipts_payments rp
       LEFT JOIN clients c ON c.id = rp.client_id
       LEFT JOIN payment_sources ps ON ps.id = rp.source_id
       LEFT JOIN payment_categories pc ON pc.id = rp.category_id
       WHERE rp.id = ? AND rp.firm_id = ?`
    )
    .get(paymentId, firmId) as any;
  if (!row) return null;

  const firm = db
    .prepare('SELECT name, firm_type, gstin, pan, city, phone, email FROM firms WHERE id = ?')
    .get(firmId) as any;

  const shortSuffix = String(row.id || '').replace(/^rp_?/i, '').slice(-6).toUpperCase() || '000001';
  const receiptNo = row.type === 'Paid' || row.type === 'Payable' ? `PMT-${shortSuffix}` : `RCP-${shortSuffix}`;
  const isOutgoing = row.type === 'Paid' || row.type === 'Payable';
  const documentTitle =
    row.type === 'Received'
      ? 'Fee Receipt'
      : row.type === 'Paid'
        ? 'Payment Voucher'
        : row.type === 'Receivable'
          ? 'Fee Receivable Advice'
          : 'Payable Advice';

  const billAmount = Number(row.amount || 0);
  let prevBalance = 0;
  if (row.client_id) {
    const unpaidInv = db
      .prepare("SELECT COALESCE(SUM(total_amount), 0) as total FROM invoices WHERE firm_id = ? AND client_id = ? AND status != 'Paid'")
      .get(firmId, row.client_id) as { total?: number } | undefined;
    const otherRecv = db
      .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM receipts_payments WHERE firm_id = ? AND client_id = ? AND id != ? AND type = 'Receivable'")
      .get(firmId, row.client_id, row.id) as { total?: number } | undefined;
    prevBalance = Number(unpaidInv?.total || 0) + Number(otherRecv?.total || 0);
  }
  const isCreditReceipt = row.type === 'Received' || row.type === 'Paid';
  const netBalance = isCreditReceipt ? Math.max(0, prevBalance - billAmount) : prevBalance + billAmount;

  const particularsTitle = row.category_name ? `${row.category_name}` : `${row.type} Entry`;
  const pdfBuffer = generateCaDocumentPdf({
    documentKind: isOutgoing ? 'PAYMENT' : 'RECEIPT',
    documentTitle,
    documentNumber: receiptNo,
    issueDate: String(row.tx_date || ''),
    status: row.is_verified ? `${row.type} (Verified)` : String(row.type || 'Recorded'),
    firm: {
      name: firm?.name || 'Practice Firm',
      firmType: firm?.firm_type || '',
      gstin: firm?.gstin || '',
      pan: firm?.pan || '',
      city: firm?.city || '',
      phone: firm?.phone || '',
      email: firm?.email || '',
    },
    partyLabel: isOutgoing ? 'Paid To / Party' : 'Received From',
    client: {
      name: row.client_name || 'Firm / Internal Account',
      fileNo: row.client_file_no || '',
      pan: row.client_pan || '',
      gstin: row.client_gstin || '',
      email: row.client_email || '',
      mobile: row.client_mobile || '',
      address: row.client_address || '',
    },
    meta: {
      paymentMode: row.source_name || 'Cash / Bank',
      referenceNo: row.reference_no || '',
      category: row.category_name || '',
    },
    items: [
      {
        description: particularsTitle,
        subtext: row.notes || undefined,
        amount: billAmount,
      },
    ],
    subtotal: billAmount,
    gstAmount: 0,
    totalAmount: billAmount,
    balanceSummary: {
      prevBalance,
      billAmount,
      netBalance,
      suffix: isCreditReceipt ? 'Cr' : 'Dr',
    },
    notes: row.notes || '',
  });

  const safeClient = String(row.client_name || 'entry')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 32);
  const filename = `${receiptNo}-${safeClient || 'receipt'}.pdf`;

  return { row, firm, receiptNo, pdfBuffer, filename };
}

async function dispatchFeeReceiptEmail(
  firmId: string,
  paymentId: string,
  overrideEmail?: string
): Promise<{
  ok: boolean;
  sandbox: boolean;
  toEmail: string;
  provider?: string;
  messageId?: string;
  error?: string;
}> {
  const built = buildPaymentReceiptPdfData(firmId, paymentId);
  if (!built) return { ok: false, sandbox: false, toEmail: '', error: 'Payment entry not found' };

  const { row, firm, receiptNo, pdfBuffer, filename } = built;
  const resolved = resolveClientContactChannels(firmId, row.client_id);
  const toEmail = String(overrideEmail || resolved.email || row.client_email || '').trim();
  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    return {
      ok: false,
      sandbox: false,
      toEmail: '',
      error: 'Client has no valid email address configured. Enter an email address to send.',
    };
  }

  const formattedAmt = `₹${Number(row.amount || 0).toLocaleString('en-IN')}`;
  const firmDisplayName = firm?.name || 'EASYFIRMS Practice';
  const content = renderFirmNotificationEmail({
    firmName: firmDisplayName,
    clientName: resolved.name || row.client_name || 'Valued Client',
    headline: row.type === 'Received' ? `Official Fee Receipt (${receiptNo})` : `Payment Update (${receiptNo})`,
    bodyText:
      row.type === 'Received'
        ? `Thank you. Please find attached your official receipt (${receiptNo}) from ${firmDisplayName} acknowledging ${formattedAmt} towards ${row.category_name || 'professional services'}${row.notes ? ` (${row.notes})` : ''}.`
        : `Please find attached your transaction statement (${receiptNo}) from ${firmDisplayName} for ${formattedAmt} (${row.type})${row.notes ? ` — ${row.notes}` : ''}.`,
    metaRows: [
      { label: 'Receipt No', value: receiptNo },
      { label: 'Date', value: String(row.tx_date || '') },
      { label: 'Amount', value: formattedAmt },
      { label: 'Mode / Source', value: row.source_name || 'Bank / Cash' },
      ...(row.reference_no ? [{ label: 'Reference / UTR', value: String(row.reference_no) }] : []),
    ],
    footerNote: `Issued by ${firmDisplayName} · PDF receipt attached`,
  });

  const sent = await sendEmailViaBrevo({
    firmId,
    to: toEmail,
    subject: `${row.type === 'Received' ? 'Fee Receipt' : 'Payment Notice'} ${receiptNo} · ${formattedAmt} · ${firmDisplayName}`,
    html: content.html,
    text: content.text,
    attachments: [
      {
        filename,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return { ok: sent.sent, toEmail, ...sent };
}

router.post('/payments', requireAuth, requirePermission('finance', 'create'), async (req, res) => {
  const b = req.body || {};
  const allowedTypes = new Set(['Received', 'Paid', 'Receivable', 'Payable']);
  const type = String(b.type || '').trim();
  const amount = Number(b.amount);
  const txDate = String(b.txDate || '').trim();
  if (!allowedTypes.has(type) || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(txDate)) {
    return res.status(400).json({ error: 'Valid payment type, positive amount, and date (YYYY-MM-DD) are required.' });
  }
  const firmId = req.auth!.firmId;
  if (b.clientId) {
    const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(b.clientId), firmId);
    if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  }
  if (b.sourceId) {
    const src = db.prepare('SELECT id FROM payment_sources WHERE id = ? AND firm_id = ?').get(String(b.sourceId), firmId);
    if (!src) return res.status(404).json({ error: 'Payment source not found in your firm.' });
  }
  if (b.categoryId) {
    const cat = db.prepare('SELECT id FROM payment_categories WHERE id = ? AND firm_id = ?').get(String(b.categoryId), firmId);
    if (!cat) return res.status(404).json({ error: 'Payment category not found in your firm.' });
  }
  const id = uid('rp');
  db.prepare(
    `INSERT INTO receipts_payments (id, firm_id, type, amount, tx_date, source_id, category_id, client_id, task_id, reference_no, notes, is_verified, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    firmId,
    type,
    Math.round(amount * 100) / 100,
    txDate,
    String(b.sourceId || ''),
    String(b.categoryId || ''),
    String(b.clientId || ''),
    String(b.taskId || ''),
    String(b.referenceNo || '').slice(0, 80),
    String(b.notes || '').slice(0, 500),
    b.isVerified ? 1 : 0,
    req.auth!.userId
  );
  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Recorded Payment', 'Payment', id, `${type} ₹${amount}`);

  let emailResult: any = null;
  if (b.sendReceiptEmail && b.clientId) {
    emailResult = await dispatchFeeReceiptEmail(firmId, id);
  }

  return res.status(201).json({ id, emailResult });
});

router.get('/payments/:id/receipt-pdf', requireAuth, requirePermission('finance', 'view'), (req, res) => {
  const built = buildPaymentReceiptPdfData(req.auth!.firmId, req.params.id);
  if (!built) return res.status(404).json({ error: 'Receipt / payment entry not found' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', built.filename));
  res.setHeader('Cache-Control', 'no-store');
  return res.send(built.pdfBuffer);
});

router.post('/payments/:id/send-receipt-email', requireAuth, requirePermission('finance', 'view'), async (req, res) => {
  const overrideEmail = typeof req.body?.toEmail === 'string' ? req.body.toEmail.trim() : undefined;
  const result = await dispatchFeeReceiptEmail(req.auth!.firmId, req.params.id, overrideEmail);
  if (!result.ok && !result.sandbox) {
    return res.status(400).json({ error: result.error || 'Unable to send fee receipt email' });
  }
  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Sent Fee Receipt Email',
    'Payment',
    req.params.id,
    result.sandbox ? `Sandbox preview (${result.toEmail})` : `${result.provider || 'Brevo'} ${result.messageId || ''} -> ${result.toEmail}`
  );
  return res.json(result);
});

router.post('/payments/:id/send-receipt-whatsapp', requireAuth, requirePermission('finance', 'view'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const built = buildPaymentReceiptPdfData(firmId, req.params.id);
  if (!built) return res.status(404).json({ error: 'Receipt / payment entry not found' });

  const { row, firm, receiptNo } = built;
  const resolved = resolveClientContactChannels(firmId, row.client_id);
  const toPhone = String(req.body?.toPhone || resolved.phone || row.client_mobile || '').trim();
  const firmDisplayName = firm?.name || 'Practice Firm';
  const formattedAmt = `Rs. ${Number(row.amount || 0).toLocaleString('en-IN')}`;
  const clientLabel = resolved.name || row.client_name || 'Valued Client';

  const lines = [
    `*${firmDisplayName}*`,
    row.type === 'Received' ? `Official Fee Receipt (${receiptNo})` : `Transaction Update (${receiptNo})`,
    `Dear ${clientLabel},`,
    row.type === 'Received'
      ? `We acknowledge receipt of *${formattedAmt}* dated ${row.tx_date} towards ${row.category_name || 'professional services'}.`
      : `Transaction of *${formattedAmt}* (${row.type}) recorded on ${row.tx_date}.`,
    `Mode: ${row.source_name || 'Cash / Bank'}`,
    row.reference_no ? `Ref / UTR: ${row.reference_no}` : '',
    row.notes ? `Notes: ${row.notes}` : '',
    `Thank you, ${firmDisplayName}`,
  ].filter(Boolean);

  const waResult = await dispatchWhatsAppMessage({
    firmId,
    toPhone,
    messageText: lines.join('\n'),
  });

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Sent Receipt WhatsApp',
    'Payment',
    req.params.id,
    `${waResult.provider} -> ${waResult.toPhone || 'WhatsApp Web'}`
  );
  return res.json(waResult);
});

router.post('/clients/:id/send-portal-notice', requireAuth, requirePermission('clients', 'view'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(req.params.id, firmId) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });

  const resolved = resolveClientEmailRecipient(firmId, client.id);
  const toEmail = resolved.email || String(client.email || '').trim();
  if (!toEmail) {
    return res.status(400).json({ error: 'Client has no contact email saved.' });
  }

  const firm = db.prepare('SELECT name FROM firms WHERE id = ?').get(firmId) as any;
  const logins = safeJsonParse<Record<string, string>>(
    client.encrypted_logins ? decryptSensitive(client.encrypted_logins) : '',
    {}
  );
  const activePortals: string[] = [];
  if (logins.gstUsername || client.gstin) activePortals.push('GST Portal');
  if (logins.itPassword || client.pan) activePortals.push('Income Tax e-Filing');
  if (logins.tracesUsername) activePortals.push('TRACES TDS');
  if (logins.mcaUsername) activePortals.push('MCA V3');

  const content = renderFirmNotificationEmail({
    firmName: firm?.name || 'EASYFIRMS Practice',
    clientName: client.name,
    headline: 'Statutory Portal & Compliance Vault Readiness Notice',
    bodyText: `Your statutory compliance profile (${client.file_no}) is active with ${firm?.name || 'our practice'}. For your security, portal passwords remain AES-256 encrypted in our vault and are never sent over plain email.`,
    metaRows: [
      { label: 'Client File No', value: String(client.file_no || '-') },
      { label: 'PAN', value: String(client.pan || 'Not Provided') },
      { label: 'GSTIN', value: String(client.gstin || 'Not Applicable') },
      { label: 'QRMP Preference', value: String(client.qrmp_preference || 'Monthly') },
      { label: 'Linked Portals', value: activePortals.join(', ') || 'Onboarded' },
    ],
  });

  const result = await sendEmailViaBrevo({
    firmId,
    to: toEmail,
    subject: `Compliance & Portal Profile Update · ${client.name} (${client.file_no})`,
    html: content.html,
    text: content.text,
  });

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Sent Client Portal Notice',
    'Client',
    client.id,
    result.sandbox ? `Sandbox preview (${toEmail})` : `${result.provider} -> ${toEmail}`
  );
  return res.json({ ok: result.sent || result.sandbox, toEmail, ...result });
});

router.put('/payments/:id', requireAuth, requirePermission('finance', 'edit'), (req, res) => {
  const b = req.body || {};
  const firmId = req.auth!.firmId;
  const existing = db.prepare('SELECT id FROM receipts_payments WHERE id = ? AND firm_id = ?').get(req.params.id, firmId);
  if (!existing) return res.status(404).json({ error: 'Receipt / payment entry not found' });

  const allowedTypes = new Set(['Received', 'Paid', 'Receivable', 'Payable']);
  if (b.type !== undefined && !allowedTypes.has(String(b.type))) {
    return res.status(400).json({ error: 'Invalid payment type.' });
  }
  let parsedAmt: number | null = null;
  if (b.amount !== undefined) {
    const n = Number(b.amount);
    if (!Number.isFinite(n) || n <= 0) return res.status(400).json({ error: 'Amount must be greater than zero.' });
    parsedAmt = Math.round(n * 100) / 100;
  }
  if (b.clientId) {
    const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(b.clientId), firmId);
    if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  }

  db.prepare(
    `UPDATE receipts_payments SET
      type = COALESCE(?, type),
      amount = COALESCE(?, amount),
      tx_date = COALESCE(?, tx_date),
      source_id = COALESCE(?, source_id),
      category_id = COALESCE(?, category_id),
      client_id = COALESCE(?, client_id),
      reference_no = COALESCE(?, reference_no),
      notes = COALESCE(?, notes),
      is_verified = COALESCE(?, is_verified)
     WHERE id = ? AND firm_id = ?`
  ).run(
    b.type ?? null,
    parsedAmt,
    b.txDate ?? null,
    b.sourceId ?? null,
    b.categoryId ?? null,
    b.clientId ?? null,
    b.referenceNo ?? null,
    b.notes ?? null,
    b.isVerified !== undefined ? (b.isVerified ? 1 : 0) : null,
    req.params.id,
    firmId
  );
  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Updated Payment', 'Payment', req.params.id, 'Modified receipt/payment entry');
  return res.json({ ok: true });
});

router.delete('/payments/:id', requireAuth, requirePermission('finance', 'delete'), (req, res) => {
  db.prepare('DELETE FROM receipts_payments WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Deleted Payment', 'Payment', req.params.id, 'Removed receipt/payment entry');
  return res.json({ ok: true });
});

router.get('/payments/sources', requireAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM payment_sources WHERE firm_id = ? ORDER BY name ASC').all(req.auth!.firmId));
});
router.post('/payments/sources', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const description = String(req.body?.description || '').trim().slice(0, 240);
  if (!name) return res.status(400).json({ error: 'Name required' });
  const id = uid('src');
  db.prepare('INSERT INTO payment_sources (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(id, req.auth!.firmId, name, description);
  return res.status(201).json({ id });
});
router.get('/payments/categories', requireAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM payment_categories WHERE firm_id = ? ORDER BY name ASC').all(req.auth!.firmId));
});
router.post('/payments/categories', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const description = String(req.body?.description || '').trim().slice(0, 240);
  if (!name) return res.status(400).json({ error: 'Name required' });
  const id = uid('pcat');
  db.prepare('INSERT INTO payment_categories (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(id, req.auth!.firmId, name, description);
  return res.status(201).json({ id });
});

// ─── REGISTER IN / OUT ───────────────────────────────────────────────────────
router.get('/registers', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT re.*, c.name as client_name, c.file_no, rdt.name as doc_name, rkp.name as kept_at_name
       FROM register_entries re
       JOIN clients c ON c.id = re.client_id
       JOIN register_doc_types rdt ON rdt.id = re.doc_type_id
       LEFT JOIN register_kept_places rkp ON rkp.id = re.kept_at_id
       WHERE re.firm_id = ? ORDER BY re.entry_date DESC, re.created_at DESC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/registers', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const b = req.body || {};
  const firmId = req.auth!.firmId;
  if (!b.clientId || !b.docTypeId || !b.entryDate) return res.status(400).json({ error: 'Date, client, and document are required' });
  const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(b.clientId), firmId);
  if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  const regType = b.type === 'Out' ? 'Out' : 'In';
  const id = uid('reg');
  db.prepare(
    `INSERT INTO register_entries (id, firm_id, entry_date, type, client_id, doc_type_id, kept_at_id, mode, manner, further_action, status, description, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    firmId,
    String(b.entryDate),
    regType,
    String(b.clientId),
    String(b.docTypeId),
    String(b.keptAtId || ''),
    String(b.mode || 'Hard Copy'),
    String(b.manner || ''),
    b.furtherAction ? 1 : 0,
    b.furtherAction ? 'Pending Return' : regType === 'Out' ? 'Returned' : 'Received',
    String(b.description || '').slice(0, 500),
    req.auth!.userId
  );
  return res.status(201).json({ id });
});

router.put('/registers/:id', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE register_entries SET status = COALESCE(?, status), further_action = COALESCE(?, further_action), description = COALESCE(?, description)
     WHERE id = ? AND firm_id = ?`
  ).run(b.status ?? null, b.furtherAction !== undefined ? (b.furtherAction ? 1 : 0) : null, b.description ?? null, req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.delete('/registers/:id', requireAuth, requirePermission('clients', 'delete'), (req, res) => {
  db.prepare('DELETE FROM register_entries WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.get('/registers/doc-types', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT rdt.*, (SELECT COUNT(*) FROM register_entries re WHERE re.doc_type_id = rdt.id) as usage_count
       FROM register_doc_types rdt WHERE rdt.firm_id = ? ORDER BY rdt.name ASC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});
router.post('/registers/doc-types', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Document name required' });
  const id = uid('doc');
  db.prepare('INSERT INTO register_doc_types (id, firm_id, name) VALUES (?, ?, ?)').run(id, req.auth!.firmId, name);
  return res.status(201).json({ id, name });
});
router.delete('/registers/doc-types/:id', requireAuth, requirePermission('clients', 'delete'), (req, res) => {
  db.prepare('DELETE FROM register_doc_types WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.get('/registers/kept-at', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT rkp.*, (SELECT COUNT(*) FROM register_entries re WHERE re.kept_at_id = rkp.id) as usage_count
       FROM register_kept_places rkp WHERE rkp.firm_id = ? ORDER BY rkp.name ASC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});
router.post('/registers/kept-at', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Place name required' });
  const id = uid('loc');
  db.prepare('INSERT INTO register_kept_places (id, firm_id, name) VALUES (?, ?, ?)').run(id, req.auth!.firmId, name);
  return res.status(201).json({ id, name });
});
router.delete('/registers/kept-at/:id', requireAuth, requirePermission('clients', 'delete'), (req, res) => {
  db.prepare('DELETE FROM register_kept_places WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

// ─── INTERNAL CHAT ───────────────────────────────────────────────────────────
router.get('/messages/conversations', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT content FROM chat_messages cm WHERE cm.conversation_id = c.id ORDER BY cm.created_at DESC LIMIT 1) as last_message,
        (SELECT created_at FROM chat_messages cm WHERE cm.conversation_id = c.id ORDER BY cm.created_at DESC LIMIT 1) as last_message_at
       FROM conversations c WHERE c.firm_id = ? ORDER BY COALESCE(last_message_at, c.created_at) DESC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/messages/conversations', requireAuth, (req, res) => {
  const { kind = 'Group', title, linkedEntityId = '' } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Conversation title required' });
  const id = uid('conv');
  db.prepare('INSERT INTO conversations (id, firm_id, kind, title, linked_entity_id, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    kind,
    title,
    linkedEntityId,
    req.auth!.userId
  );
  return res.status(201).json({ id, kind, title });
});

router.get('/messages/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = db.prepare('SELECT id FROM conversations WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  const msgs = db
    .prepare('SELECT * FROM chat_messages WHERE conversation_id = ? AND firm_id = ? ORDER BY created_at ASC')
    .all(req.params.id, req.auth!.firmId);
  return res.json(msgs);
});

router.post('/messages/conversations/:id/messages', requireAuth, (req, res) => {
  const { content } = req.body || {};
  if (!content || !String(content).trim()) return res.status(400).json({ error: 'Message content required' });
  const conv = db.prepare('SELECT id FROM conversations WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  const id = uid('msg');
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO chat_messages (id, firm_id, conversation_id, sender_id, sender_name, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.auth!.firmId, req.params.id, req.auth!.userId, req.auth!.fullName, String(content).trim(), createdAt);

  const payload = {
    id,
    conversation_id: req.params.id,
    sender_id: req.auth!.userId,
    sender_name: req.auth!.fullName,
    content: String(content).trim(),
    created_at: createdAt,
  };
  wsBroadcast(req.auth!.firmId, 'chat:message', payload);
  return res.status(201).json(payload);
});

// ─── BULK MESSAGES & AUTOMATION ──────────────────────────────────────────────
router.get('/bulk-messages/whatsapp-status', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const quota = getFirmPlanAndWhatsAppQuota(firmId);
  return res.json({
    ...quota,
    hasRichAutomate: hasRichAutomateConfigured(firmId),
    hasWhatsAppApi: hasWhatsAppApiConfigured(firmId),
  });
});

router.post('/bulk-messages/preview-recipients', requireAuth, (req, res) => {
  const { groupId, taskTypeId, period, channel = 'WhatsApp', contactScope = 'All' } = req.body || {};
  const firmId = req.auth!.firmId;
  let clients = db.prepare('SELECT * FROM clients WHERE firm_id = ? AND is_active = 1').all(firmId) as any[];

  if (groupId) {
    const memberIds = new Set(
      (db.prepare('SELECT client_id FROM client_group_members WHERE group_id = ? AND firm_id = ?').all(groupId, firmId) as any[]).map(
        (m) => m.client_id
      )
    );
    clients = clients.filter((c) => memberIds.has(c.id));
  }

  if (taskTypeId && period) {
    const taskClients = new Set(
      (db.prepare('SELECT client_id FROM tasks WHERE firm_id = ? AND task_type_id = ? AND period = ?').all(firmId, taskTypeId, period) as any[]).map(
        (t) => t.client_id
      )
    );
    clients = clients.filter((c) => taskClients.has(c.id));
  }

  const recipients = clients.map((c) => {
    const linked = db
      .prepare(
        `SELECT cp.name, cp.primary_email, cp.whatsapp, cp.primary_mobile, cc.is_primary
         FROM client_contacts cc JOIN contact_persons cp ON cp.id = cc.contact_id
         WHERE cc.client_id = ? AND cc.firm_id = ?`
      )
      .all(c.id, firmId) as any[];
    const primary = linked.find((l) => l.is_primary) || linked[0];
    const targetContact =
      contactScope === 'Primary'
        ? primary
        : contactScope === 'Other'
          ? linked.find((l) => !l.is_primary) || primary
          : primary;
    const contactValue = channel === 'WhatsApp' ? targetContact?.whatsapp || c.mobile : targetContact?.primary_email || c.email;
    return {
      clientId: c.id,
      fileNo: c.file_no,
      clientName: c.name,
      contactName: targetContact?.name || c.name,
      recipient: contactValue || '',
      hasContact: Boolean(contactValue),
    };
  });

  return res.json(recipients);
});

function interpolateMessageTemplate(raw: string, vars: { clientName?: string; period?: string; dueDate?: string }) {
  return String(raw || '')
    .slice(0, 4000)
    .replace(/\{\{\s*ClientName\s*\}\}/gi, () => String(vars.clientName || 'Client').slice(0, 120))
    .replace(/\{\{\s*Period\s*\}\}/gi, () => String(vars.period || 'Current Period').slice(0, 60))
    .replace(/\{\{\s*DueDate\s*\}\}/gi, () => String(vars.dueDate || 'Upcoming Due Date').slice(0, 40));
}

router.post('/bulk-messages/send', requireAuth, requirePermission('clients', 'edit'), async (req, res) => {
  const { channel = 'WhatsApp', templateName = 'Custom Message', subject = '', messageBody, recipients = [] } = req.body || {};
  if (!messageBody || !Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ error: 'Message body and recipients required' });
  }
  if (recipients.length > 500) {
    return res.status(400).json({ error: 'Maximum 500 recipients per batch campaign.' });
  }
  const firmId = req.auth!.firmId;
  const firmQuota = getFirmPlanAndWhatsAppQuota(firmId);

  if (channel === 'WhatsApp' && !firmQuota.isPaid) {
    return res.status(403).json({
      error: 'WhatsApp bulk messaging is only available for paid users. Upgrade your firm plan to unlock 90 free RichAutomate messages and WhatsApp API delivery.',
      code: 'PAID_PLAN_REQUIRED',
      quota: firmQuota,
    });
  }

  const firm = db.prepare('SELECT name FROM firms WHERE id = ?').get(firmId) as any;
  const campaignId = uid('cmp');
  const brevoReady = channel === 'Email' && isBrevoConfigured(firmId);
  let sentCount = 0;
  let failedCount = 0;
  let lastProvider = channel === 'Email' ? (brevoReady ? 'Brevo API' : 'sandbox') : 'RichAutomate API';

  const logEntries: Array<{
    clientId: string;
    clientName: string;
    recipient: string;
    status: string;
    errorMsg: string;
    providerMsgId: string;
    deliveryProvider: string;
  }> = [];

  for (const r of recipients) {
    const addr = String(r.recipient || '').trim();
    if (!addr) {
      failedCount++;
      logEntries.push({
        clientId: r.clientId || '',
        clientName: r.clientName || 'Client',
        recipient: 'No contact',
        status: 'Failed',
        errorMsg: `Missing ${channel} address`,
        providerMsgId: '',
        deliveryProvider: channel === 'Email' ? 'Brevo' : 'WhatsApp',
      });
      continue;
    }

    const renderedBody = interpolateMessageTemplate(messageBody, {
      clientName: r.clientName || r.contactName || 'Client',
    });

    if (channel === 'Email') {
      const emailPayload = renderFirmNotificationEmail({
        firmName: firm?.name || 'EASYFIRMS Practice',
        clientName: r.contactName || r.clientName || 'Client',
        headline: subject || templateName || 'Compliance & Practice Update',
        bodyText: renderedBody,
      });

      if (brevoReady) {
        const sendRes = await sendEmailViaBrevo({
          firmId,
          to: addr,
          subject: subject || `${templateName} · ${firm?.name || 'EASYFIRMS'}`,
          html: emailPayload.html,
          text: emailPayload.text,
        });
        if (sendRes.sent) {
          sentCount++;
          lastProvider = sendRes.provider;
          logEntries.push({
            clientId: r.clientId || '',
            clientName: r.clientName || 'Client',
            recipient: addr,
            status: 'Sent',
            errorMsg: '',
            providerMsgId: sendRes.messageId || '',
            deliveryProvider: sendRes.provider,
          });
        } else {
          failedCount++;
          logEntries.push({
            clientId: r.clientId || '',
            clientName: r.clientName || 'Client',
            recipient: addr,
            status: 'Failed',
            errorMsg: sendRes.error || 'Brevo delivery failed',
            providerMsgId: '',
            deliveryProvider: sendRes.provider,
          });
        }
      } else {
        sentCount++;
        logEntries.push({
          clientId: r.clientId || '',
          clientName: r.clientName || 'Client',
          recipient: addr,
          status: 'Sent (Sandbox)',
          errorMsg: '',
          providerMsgId: `sbx_${uid('')}`,
          deliveryProvider: 'sandbox',
        });
      }
    } else {
      const waRes = await dispatchBulkWhatsAppMessage({
        firmId,
        toPhone: addr,
        messageText: renderedBody,
        idempotencyKey: `${campaignId}-${r.clientId || logEntries.length}`,
      });
      lastProvider = waRes.provider;
      if (waRes.sent) {
        sentCount++;
        logEntries.push({
          clientId: r.clientId || '',
          clientName: r.clientName || 'Client',
          recipient: waRes.toPhone || addr,
          status: 'Sent',
          errorMsg: '',
          providerMsgId: waRes.messageId || '',
          deliveryProvider: waRes.provider,
        });
      } else {
        failedCount++;
        logEntries.push({
          clientId: r.clientId || '',
          clientName: r.clientName || 'Client',
          recipient: waRes.toPhone || addr,
          status: 'Failed',
          errorMsg: waRes.apiError || 'Configure RichAutomate or WhatsApp Cloud API credentials in Super Admin Integrations.',
          providerMsgId: '',
          deliveryProvider: waRes.provider,
        });
      }
    }
  }

  db.transaction(() => {
    for (const item of logEntries) {
      db.prepare(
        `INSERT INTO bulk_campaign_logs (id, firm_id, campaign_id, client_id, client_name, recipient, channel, status, error_message, provider_message_id, delivery_provider)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        uid('bcl'),
        firmId,
        campaignId,
        item.clientId,
        item.clientName,
        item.recipient,
        channel,
        item.status,
        item.errorMsg,
        item.providerMsgId,
        item.deliveryProvider
      );
    }
    db.prepare(
      `INSERT INTO bulk_campaigns (id, firm_id, channel, template_name, message_body, total_recipients, sent_count, failed_count, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(campaignId, firmId, channel, templateName, messageBody, recipients.length, sentCount, failedCount, req.auth!.userId);
  })();

  const updatedQuota = getFirmPlanAndWhatsAppQuota(firmId);
  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Sent Bulk Message', 'BulkMessage', campaignId, `${channel} (${lastProvider}): ${sentCount} sent, ${failedCount} failed`);
  return res.status(201).json({
    campaignId,
    sentCount,
    failedCount,
    provider: lastProvider,
    quota: updatedQuota,
  });
});

router.get('/bulk-messages/logs', requireAuth, (req, res) => {
  const campaigns = db.prepare('SELECT * FROM bulk_campaigns WHERE firm_id = ? ORDER BY created_at DESC').all(req.auth!.firmId);
  const logs = db.prepare('SELECT * FROM bulk_campaign_logs WHERE firm_id = ? ORDER BY created_at DESC LIMIT 100').all(req.auth!.firmId);
  return res.json({ campaigns, logs });
});

router.get('/bulk-messages/templates', requireAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM message_templates WHERE firm_id = ? ORDER BY created_at DESC').all(req.auth!.firmId));
});
router.post('/bulk-messages/templates', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const { channel = 'WhatsApp', name, subject = '', body } = req.body || {};
  if (!name || !body) return res.status(400).json({ error: 'Template name and body required' });
  const id = uid('tpl');
  db.prepare('INSERT INTO message_templates (id, firm_id, channel, name, subject, body) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    channel,
    name,
    subject,
    body
  );
  return res.status(201).json({ id });
});
router.delete('/bulk-messages/templates/:id', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  db.prepare('DELETE FROM message_templates WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.get('/bulk-messages/automation', requireAuth, (req, res) => {
  const rules = db
    .prepare(
      `SELECT ar.*, tt.name as task_name, mt.name as template_name
       FROM automation_rules ar
       LEFT JOIN task_types tt ON tt.id = ar.task_type_id
       LEFT JOIN message_templates mt ON mt.id = ar.template_id
       WHERE ar.firm_id = ? ORDER BY ar.created_at DESC`
    )
    .all(req.auth!.firmId);
  return res.json(rules);
});

router.post('/bulk-messages/automation', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Automation rule name required' });
  const id = uid('auto');
  db.prepare(
    `INSERT INTO automation_rules (id, firm_id, name, description, channel, task_type_id, template_id, trigger_type, send_days, send_time, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, req.auth!.firmId, b.name, b.description || '', b.channel || 'WhatsApp', b.taskTypeId || '', b.templateId || '', b.triggerType || 'Before Due Date', Number(b.sendDays) || 3, b.sendTime || '10:00');
  return res.status(201).json({ id });
});

router.post('/bulk-messages/automation/:id/run', requireAuth, requirePermission('clients', 'edit'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const rule = db
    .prepare(
      `SELECT ar.*, tt.name as task_name, mt.name as template_name, mt.subject as template_subject, mt.body as template_body
       FROM automation_rules ar
       LEFT JOIN task_types tt ON tt.id = ar.task_type_id
       LEFT JOIN message_templates mt ON mt.id = ar.template_id
       WHERE ar.id = ? AND ar.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;
  if (!rule) return res.status(404).json({ error: 'Rule not found' });

  const firmQuota = getFirmPlanAndWhatsAppQuota(firmId);
  if (rule.channel === 'WhatsApp' && !firmQuota.isPaid) {
    return res.status(403).json({
      error: 'WhatsApp bulk messaging is only available for paid users. Upgrade your firm plan to run WhatsApp automation reminders.',
      code: 'PAID_PLAN_REQUIRED',
      quota: firmQuota,
    });
  }

  const matchingTasks = db
    .prepare(
      `SELECT t.id, t.title, t.period, t.due_date, t.client_id, c.name as client_name, c.email as client_email, c.mobile as client_mobile
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       WHERE t.firm_id = ? AND (? = '' OR t.task_type_id = ?) AND t.status != 'Completed'
       ORDER BY t.due_date ASC
       LIMIT 100`
    )
    .all(firmId, rule.task_type_id || '', rule.task_type_id || '') as any[];

  const total = matchingTasks.length;
  let sent = 0;
  let failed = 0;

  if (rule.channel === 'Email' && total > 0) {
    const firm = db.prepare('SELECT name FROM firms WHERE id = ?').get(firmId) as any;
    const brevoReady = isBrevoConfigured(firmId);
    const defaultBody =
      rule.template_body ||
      'Dear {{ClientName}}, this is a gentle compliance reminder for {{Period}} (Statutory Due Date: {{DueDate}}). Kindly share pending documents with our desk.';

    for (const task of matchingTasks) {
      const resolved = resolveClientEmailRecipient(firmId, task.client_id);
      const toEmail = resolved.email || String(task.client_email || '').trim();
      if (!toEmail) {
        failed++;
        continue;
      }

      if (!brevoReady) {
        sent++;
        continue;
      }

      const rendered = interpolateMessageTemplate(defaultBody, {
        clientName: task.client_name,
        period: task.period,
        dueDate: task.due_date,
      });
      const emailPayload = renderFirmNotificationEmail({
        firmName: firm?.name || 'EASYFIRMS Practice',
        clientName: task.client_name,
        headline: rule.template_subject || `${rule.task_name || task.title} Reminder (${task.period})`,
        bodyText: rendered,
        metaRows: [
          { label: 'Compliance Task', value: task.title || rule.task_name || 'Statutory Filing' },
          { label: 'Return Period', value: task.period || 'Current' },
          { label: 'Due Date', value: task.due_date || 'Scheduled' },
        ],
      });

      const sendRes = await sendEmailViaBrevo({
        firmId,
        to: toEmail,
        subject: rule.template_subject || `Reminder: ${task.title || rule.task_name} due ${task.due_date}`,
        html: emailPayload.html,
        text: emailPayload.text,
      });
      if (sendRes.sent) sent++;
      else failed++;
    }
  } else if (rule.channel === 'WhatsApp' && total > 0) {
    const defaultBody =
      rule.template_body ||
      'Dear {{ClientName}}, this is a gentle compliance reminder for {{Period}} (Statutory Due Date: {{DueDate}}). Kindly share pending documents with our desk.';

    for (const task of matchingTasks) {
      const contactRow = db
        .prepare(
          `SELECT cp.whatsapp, cp.primary_mobile
           FROM client_contacts cc
           JOIN contact_persons cp ON cp.id = cc.contact_id
           WHERE cc.client_id = ? AND cc.firm_id = ?
           ORDER BY cc.is_primary DESC LIMIT 1`
        )
        .get(task.client_id, firmId) as { whatsapp?: string; primary_mobile?: string } | undefined;
      const toPhone = String(contactRow?.whatsapp || contactRow?.primary_mobile || task.client_mobile || '').trim();
      if (!toPhone) {
        failed++;
        continue;
      }
      const rendered = interpolateMessageTemplate(defaultBody, {
        clientName: task.client_name,
        period: task.period,
        dueDate: task.due_date,
      });
      const waRes = await dispatchBulkWhatsAppMessage({
        firmId,
        toPhone,
        messageText: rendered,
        idempotencyKey: `auto-${rule.id}-${task.id}`,
      });
      if (waRes.sent) sent++;
      else failed++;
    }
  } else {
    sent = total;
  }

  const logId = uid('alog');
  db.prepare(
    `INSERT INTO automation_logs (id, firm_id, rule_id, rule_name, task_name, task_period, template_name, channel, total, sent, failed)
     VALUES (?, ?, ?, ?, ?, 'Current Period', ?, ?, ?, ?, ?)`
  ).run(logId, firmId, rule.id, rule.name, rule.task_name || 'All Open Tasks', rule.template_name || 'Default Reminder', rule.channel, total, sent, failed);
  return res.json({ logId, total, sent, failed, quota: getFirmPlanAndWhatsAppQuota(firmId) });
});

router.put('/bulk-messages/automation/:id', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const { is_active } = req.body || {};
  db.prepare('UPDATE automation_rules SET is_active = ? WHERE id = ? AND firm_id = ?').run(is_active ? 1 : 0, req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.get('/bulk-messages/automation-logs', requireAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM automation_logs WHERE firm_id = ? ORDER BY run_at DESC').all(req.auth!.firmId));
});

// ─── ATTENDANCE ──────────────────────────────────────────────────────────────
router.get('/attendance', requireAuth, (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.short_name, fm.role
       FROM firm_memberships fm JOIN users u ON u.id = fm.user_id
       WHERE fm.firm_id = ? AND fm.status = 'Active' ORDER BY u.full_name ASC`
    )
    .all(req.auth!.firmId) as any[];
  const records = db
    .prepare('SELECT * FROM attendance_records WHERE firm_id = ? AND att_date = ?')
    .all(req.auth!.firmId, date) as any[];
  const recMap = new Map(records.map((r) => [r.user_id, r]));

  return res.json(
    users.map((u) => ({
      userId: u.id,
      fullName: u.full_name,
      shortName: u.short_name,
      role: u.role,
      attDate: date,
      status: recMap.get(u.id)?.status || '',
      checkIn: recMap.get(u.id)?.check_in || '09:30',
      checkOut: recMap.get(u.id)?.check_out || '18:30',
      notes: recMap.get(u.id)?.notes || '',
    }))
  );
});

router.post('/attendance', requireAuth, (req, res) => {
  const { userId, attDate, status, checkIn = '09:30', checkOut = '18:30', notes = '' } = req.body || {};
  if (!userId || !attDate || !status) return res.status(400).json({ error: 'User, date, and status required' });
  if (String(userId) !== req.auth!.userId && !hasPermission(req.auth!, 'settings', 'manage')) {
    return res.status(403).json({ error: 'Only Admin/Managers can mark attendance for other team members.' });
  }
  const member = db.prepare('SELECT id FROM firm_memberships WHERE firm_id = ? AND user_id = ?').get(req.auth!.firmId, String(userId));
  if (!member) return res.status(404).json({ error: 'Team member not found in firm.' });
  db.prepare(
    `INSERT INTO attendance_records (id, firm_id, user_id, att_date, status, check_in, check_out, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(firm_id, user_id, att_date) DO UPDATE SET status = excluded.status, check_in = excluded.check_in, check_out = excluded.check_out, notes = excluded.notes`
  ).run(uid('att'), req.auth!.firmId, String(userId), String(attDate), String(status), String(checkIn), String(checkOut), String(notes).slice(0, 300));
  return res.json({ ok: true });
});

router.post('/attendance/mark-all', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { attDate } = req.body || {};
  const date = attDate || new Date().toISOString().slice(0, 10);
  const users = db.prepare("SELECT user_id FROM firm_memberships WHERE firm_id = ? AND status = 'Active'").all(req.auth!.firmId) as any[];
  db.transaction(() => {
    for (const u of users) {
      db.prepare(
        `INSERT INTO attendance_records (id, firm_id, user_id, att_date, status, check_in, check_out)
         VALUES (?, ?, ?, ?, 'Present', '09:30', '18:30')
         ON CONFLICT(firm_id, user_id, att_date) DO UPDATE SET status = 'Present'`
      ).run(uid('att'), req.auth!.firmId, u.user_id, date);
    }
  })();
  return res.json({ ok: true });
});

router.get('/attendance/holidays', requireAuth, (req, res) => {
  return res.json(db.prepare('SELECT * FROM holidays WHERE firm_id = ? ORDER BY holiday_date ASC').all(req.auth!.firmId));
});
router.post('/attendance/holidays', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { holidayDate, description } = req.body || {};
  if (!holidayDate || !description) return res.status(400).json({ error: 'Date and description required' });
  const id = uid('hol');
  db.prepare('INSERT INTO holidays (id, firm_id, holiday_date, description) VALUES (?, ?, ?, ?)').run(id, req.auth!.firmId, String(holidayDate), String(description).slice(0, 160));
  return res.status(201).json({ id });
});
router.delete('/attendance/holidays/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  db.prepare('DELETE FROM holidays WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.get('/attendance/report', requireAuth, (req, res) => {
  const from = String(req.query.from || new Date().toISOString().slice(0, 8) + '01');
  const to = String(req.query.to || new Date().toISOString().slice(0, 10));
  const userId = String(req.query.userId || '');
  let rows = db
    .prepare(
      `SELECT ar.*, u.full_name as user_name
       FROM attendance_records ar JOIN users u ON u.id = ar.user_id
       WHERE ar.firm_id = ? AND ar.att_date >= ? AND ar.att_date <= ?
       ORDER BY ar.att_date DESC`
    )
    .all(req.auth!.firmId, from, to) as any[];
  if (userId) rows = rows.filter((r) => r.user_id === userId);
  return res.json(rows);
});

// ─── TIME TRACKING ───────────────────────────────────────────────────────────
router.get('/time-tracking', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT te.*, u.full_name as user_name, c.name as client_name, c.file_no, t.title as task_title
       FROM time_entries te
       JOIN users u ON u.id = te.user_id
       LEFT JOIN clients c ON c.id = te.client_id
       LEFT JOIN tasks t ON t.id = te.task_id
       WHERE te.firm_id = ?
       ORDER BY te.is_running DESC, te.entry_date DESC, te.created_at DESC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/time-tracking/start', requireAuth, (req, res) => {
  const { clientId = '', taskId = '', entryType = 'Task', comment = '' } = req.body || {};
  const firmId = req.auth!.firmId;
  if (clientId) {
    const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(clientId), firmId);
    if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  }
  const existingRunning = db
    .prepare('SELECT id FROM time_entries WHERE firm_id = ? AND user_id = ? AND is_running = 1')
    .get(firmId, req.auth!.userId);
  if (existingRunning) {
    return res.status(409).json({ error: 'You already have an active running timer. Stop it before starting a new one.' });
  }
  const id = uid('tm');
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  db.prepare(
    `INSERT INTO time_entries (id, firm_id, user_id, client_id, task_id, entry_type, entry_date, start_time, minutes, is_running, started_at, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`
  ).run(id, firmId, req.auth!.userId, String(clientId), String(taskId), String(entryType), now.toISOString().slice(0, 10), hhmm, now.toISOString(), String(comment).slice(0, 500));
  wsBroadcast(firmId, 'timer:changed', { userId: req.auth!.userId });
  return res.status(201).json({ id });
});

router.post('/time-tracking/stop/:id', requireAuth, (req, res) => {
  const entry = db.prepare('SELECT * FROM time_entries WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!entry || !entry.is_running) return res.status(404).json({ error: 'Active timer not found' });
  if (entry.user_id !== req.auth!.userId && !hasPermission(req.auth!, 'settings', 'manage')) {
    return res.status(403).json({ error: 'You can only stop your own running timer.' });
  }
  const end = new Date();
  const startMs = new Date(entry.started_at || end).getTime();
  const minutes = Math.min(1440, Math.max(1, Math.round((end.getTime() - startMs) / 60000)));
  db.prepare('UPDATE time_entries SET is_running = 0, end_time = ?, minutes = ? WHERE id = ? AND firm_id = ?').run(
    end.toTimeString().slice(0, 5),
    minutes,
    entry.id,
    req.auth!.firmId
  );
  wsBroadcast(req.auth!.firmId, 'timer:changed', { userId: req.auth!.userId });
  return res.json({ ok: true, minutes });
});

router.post('/time-tracking', requireAuth, (req, res) => {
  const b = req.body || {};
  const mins = Number(b.minutes);
  if (!b.entryDate || !Number.isFinite(mins) || mins < 1 || mins > 1440 || !String(b.comment || '').trim()) {
    return res.status(400).json({ error: 'Date, time in minutes (1–1440), and comment are required.' });
  }
  const firmId = req.auth!.firmId;
  if (b.clientId) {
    const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(b.clientId), firmId);
    if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  }
  const id = uid('tm');
  db.prepare(
    `INSERT INTO time_entries (id, firm_id, user_id, client_id, task_id, entry_type, entry_date, start_time, end_time, minutes, is_running, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    firmId,
    req.auth!.userId,
    String(b.clientId || ''),
    String(b.taskId || ''),
    String(b.entryType || 'Task'),
    String(b.entryDate),
    String(b.startTime || ''),
    String(b.endTime || ''),
    Math.round(mins),
    String(b.comment).slice(0, 500)
  );
  return res.status(201).json({ id });
});

router.delete('/time-tracking/:id', requireAuth, (req, res) => {
  const entry = db.prepare('SELECT id, user_id FROM time_entries WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!entry) return res.status(404).json({ error: 'Time entry not found' });
  if (entry.user_id !== req.auth!.userId && !hasPermission(req.auth!, 'settings', 'manage')) {
    return res.status(403).json({ error: 'You can only delete your own time entries.' });
  }
  db.prepare('DELETE FROM time_entries WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

// ─── FILES & CLIENT DOCUMENTS VAULT ──────────────────────────────────────────
router.get('/files/summary', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const firmRow = db.prepare('SELECT plan_code, storage_quota_mb FROM firms WHERE id = ?').get(firmId) as any;
  const usedRow = db
    .prepare('SELECT COALESCE(SUM(size_bytes), 0) as used_bytes, COUNT(*) as total_files FROM files_metadata WHERE firm_id = ?')
    .get(firmId) as { used_bytes: number; total_files: number };
  const isFreeTier = !firmRow?.plan_code || firmRow.plan_code === 'free_trial';

  let storageFormatLabel = 'Encrypted Cloud Vault';
  if (req.auth!.isSuperAdmin) {
    const trigisKeys = getOrderedStorageKeys(firmId, 'TrigisAPI');
    const r2Keys = getOrderedStorageKeys(firmId, 'Cloudflare R2');
    storageFormatLabel = trigisKeys[0]
      ? `TrigisAPI (${trigisKeys[0].label || trigisKeys[0].bucket})`
      : r2Keys[0]
        ? `Cloudflare R2 (${r2Keys[0].label || r2Keys[0].bucket})`
        : 'Cloud Storage Required (Configure TrigisAPI / R2)';
  }

  return res.json({
    planCode: firmRow?.plan_code || 'free_trial',
    isFreeTier,
    storageFormatLabel,
    usedBytes: Number(usedRow?.used_bytes || 0),
    quotaMb: Number(firmRow?.storage_quota_mb || 2048),
    totalFiles: Number(usedRow?.total_files || 0),
  });
});

router.get('/files', requireAuth, (req, res) => {
  const clientId = String(req.query.clientId || '');
  const taskId = String(req.query.taskId || '');
  const category = String(req.query.category || '');
  const q = String(req.query.q || '').trim().toLowerCase();

  let sql = `SELECT fm.*, c.name as client_name, c.file_no as client_file_no, t.title as task_title, u.full_name as uploaded_by_name
             FROM files_metadata fm
             LEFT JOIN clients c ON c.id = fm.client_id
             LEFT JOIN tasks t ON t.id = fm.task_id
             LEFT JOIN users u ON u.id = fm.uploaded_by
             WHERE fm.firm_id = ?`;
  const args: any[] = [req.auth!.firmId];
  if (clientId) {
    sql += ' AND fm.client_id = ?';
    args.push(clientId);
  }
  if (taskId) {
    sql += ' AND fm.task_id = ?';
    args.push(taskId);
  }
  if (category && category !== 'All') {
    sql += ' AND fm.doc_category = ?';
    args.push(category);
  }
  sql += ' ORDER BY fm.created_at DESC';
  let rows = db.prepare(sql).all(...args) as any[];
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.file_name || '').toLowerCase().includes(q) ||
        String(r.client_name || '').toLowerCase().includes(q) ||
        String(r.client_file_no || '').toLowerCase().includes(q) ||
        String(r.doc_category || '').toLowerCase().includes(q)
    );
  }

  return res.json(
    rows.map((r) => ({
      ...r,
      storage_provider: sanitizeStorageProviderForUser(r.storage_provider, req.auth!.isSuperAdmin),
    }))
  );
});

router.post('/files/upload', requireAuth, requirePermission('clients', 'create'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File is required' });
  const firmId = req.auth!.firmId;
  const uploadCheck = validateUploadedFileBuffer(req.file.buffer, req.file.originalname);
  if (!uploadCheck.ok) {
    logSecurityEvent({
      eventType: 'blocked_malicious_upload',
      severity: 'warning',
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      firmId,
      req,
      targetResource: '/files/upload',
      details: `${req.file.originalname}: ${uploadCheck.error}`,
    });
    return res.status(400).json({ error: uploadCheck.error });
  }
  const settings = db.prepare('SELECT max_upload_mb FROM firm_settings WHERE firm_id = ?').get(firmId) as any;
  const maxMb = settings?.max_upload_mb || 20;
  if (req.file.size > maxMb * 1024 * 1024) {
    return res.status(400).json({ error: `File exceeds firm limit of ${maxMb} MB` });
  }

  const firmRow = db.prepare('SELECT storage_quota_mb FROM firms WHERE id = ?').get(firmId) as { storage_quota_mb?: number } | undefined;
  const quotaBytes = Number(firmRow?.storage_quota_mb || 2048) * 1024 * 1024;
  const usedRow = db.prepare('SELECT COALESCE(SUM(size_bytes), 0) as used FROM files_metadata WHERE firm_id = ?').get(firmId) as { used: number };
  if (Number(usedRow?.used || 0) + req.file.size > quotaBytes) {
    return res.status(403).json({
      error: `Storage quota (${((firmRow?.storage_quota_mb || 2048) / 1024).toFixed(1)} GB) exceeded. Upgrade plan to increase storage.`,
    });
  }

  const fileId = uid('fil');
  const finalFileName = resolveUploadedDocumentName(req.file.originalname, req.body?.documentName);
  const safeName = finalFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `${firmId}/${fileId}-${safeName}`;
  const docCategory = String(req.body.docCategory || 'General').trim() || 'General';

  try {
    const stored = await storeFirmDocumentWithTierRouting({
      firmId,
      clientId: req.body.clientId || '',
      fileName: finalFileName,
      mimeType: req.file.mimetype,
      buffer: req.file.buffer,
      storageKey,
      actorName: req.auth!.fullName,
    });

    db.prepare(
      `INSERT INTO files_metadata (id, firm_id, client_id, task_id, contact_id, file_name, mime_type, size_bytes, storage_key, storage_provider, storage_key_id, doc_category, hide_from_client, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      fileId,
      firmId,
      req.body.clientId || '',
      req.body.taskId || '',
      req.body.contactId || '',
      finalFileName,
      req.file.mimetype,
      req.file.size,
      storageKey,
      stored.provider,
      stored.storageKeyId || '',
      docCategory,
      req.body.hideFromClient === 'true' ? 1 : 0,
      req.auth!.userId
    );
    const displayProvider = sanitizeStorageProviderForUser(stored.provider, req.auth!.isSuperAdmin);
    logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Uploaded File', 'File', fileId, `${finalFileName} (${displayProvider})`);
    scheduleFirmDatabaseBackup(firmId);
    return res.status(201).json({
      id: fileId,
      fileName: finalFileName,
      storageProvider: displayProvider,
      routedProvider: req.auth!.isSuperAdmin ? stored.routedProvider : undefined,
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 500);
    const rawMessage = err instanceof Error ? err.message : 'Upload failed';
    const message = req.auth!.isSuperAdmin
      ? rawMessage
      : err?.code === 'CLOUD_STORAGE_EXHAUSTED'
        ? 'Cloud vault storage capacity is temporarily full or unreachable. Please contact your firm Super Admin.'
        : 'Cloud vault storage is not connected yet. Please ask your Super Admin to activate cloud document storage.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message,
      code: err?.code || undefined,
    });
  }
});

router.get('/files/:id/view', requireAuth, async (req, res) => {
  const row = (req.auth!.isSuperAdmin
    ? db.prepare('SELECT * FROM files_metadata WHERE id = ?').get(req.params.id)
    : db.prepare('SELECT * FROM files_metadata WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId)) as any;
  if (!row) return res.status(404).json({ error: 'File record not found' });

  const candidates = getAllStorageConfigsForFile(row.storage_key_id, row.firm_id);
  const buf = await getVaultObject(row.storage_key, candidates);
  if (!buf) {
    return res.status(404).json({ error: 'Stored file object could not be retrieved from storage vault.' });
  }

  const { safeMime } = resolveSafePreviewMimeType(row.file_name, row.mime_type);
  res.setHeader('Content-Type', safeMime);
  res.setHeader('Content-Disposition', buildContentDisposition('inline', row.file_name || 'document'));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(buf);
});

router.get('/files/:id/download', requireAuth, async (req, res) => {
  const row = (req.auth!.isSuperAdmin
    ? db.prepare('SELECT * FROM files_metadata WHERE id = ?').get(req.params.id)
    : db.prepare('SELECT * FROM files_metadata WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId)) as any;
  if (!row) return res.status(404).json({ error: 'File record not found' });

  const candidates = getAllStorageConfigsForFile(row.storage_key_id, row.firm_id);
  const buf = await getVaultObject(row.storage_key, candidates);
  if (!buf) {
    return res.status(404).json({ error: 'Stored file object could not be retrieved from storage vault.' });
  }

  const { attachmentMime } = resolveSafePreviewMimeType(row.file_name, row.mime_type);
  res.setHeader('Content-Type', attachmentMime);
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', row.file_name || 'document'));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(buf);
});

router.put('/files/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT id, uploaded_by FROM files_metadata WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!row) return res.status(404).json({ error: 'File not found' });
  if (row.uploaded_by !== req.auth!.userId && !hasPermission(req.auth!, 'clients', 'edit')) {
    return res.status(403).json({ error: 'Permission denied: clients.edit' });
  }
  const { hideFromClient } = req.body || {};
  db.prepare('UPDATE files_metadata SET hide_from_client = ? WHERE id = ? AND firm_id = ?').run(
    hideFromClient ? 1 : 0,
    req.params.id,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.delete('/files/:id', requireAuth, async (req, res) => {
  const row = (req.auth!.isSuperAdmin
    ? db.prepare('SELECT * FROM files_metadata WHERE id = ?').get(req.params.id)
    : db.prepare('SELECT * FROM files_metadata WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId)) as any;
  if (!row) return res.status(404).json({ error: 'File not found' });
  if (row.uploaded_by !== req.auth!.userId && !hasPermission(req.auth!, 'clients', 'delete')) {
    return res.status(403).json({ error: 'Permission denied: clients.delete' });
  }
  const candidates = getAllStorageConfigsForFile(row.storage_key_id, row.firm_id);
  await deleteVaultObject(row.storage_key, candidates);
  db.prepare('DELETE FROM files_metadata WHERE id = ? AND firm_id = ?').run(req.params.id, row.firm_id);
  return res.json({ ok: true });
});

// ─── FEES TRACKING ───────────────────────────────────────────────────────────
router.get('/fees/overview', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const packages = db.prepare('SELECT * FROM fee_packages WHERE firm_id = ? ORDER BY created_at DESC').all(firmId);
  const invoicesRaw = db
    .prepare(
      `SELECT inv.*, c.name as client_name, c.file_no, c.email as client_email_raw, c.mobile as client_mobile_raw
       FROM invoices inv JOIN clients c ON c.id = inv.client_id
       WHERE inv.firm_id = ? ORDER BY inv.issue_date DESC`
    )
    .all(firmId) as any[];
  const invoices = invoicesRaw.map((inv) => {
    const ch = resolveClientContactChannels(firmId, inv.client_id);
    return {
      ...inv,
      client_email: ch.email || inv.client_email_raw || '',
      client_whatsapp: ch.phone || inv.client_mobile_raw || '',
    };
  });
  const quotations = db
    .prepare(
      `SELECT q.*, c.name as client_name
       FROM quotations q JOIN clients c ON c.id = q.client_id
       WHERE q.firm_id = ? ORDER BY q.quote_date DESC`
    )
    .all(firmId);
  const expenses = db
    .prepare(
      `SELECT e.*, c.name as client_name
       FROM expenses e JOIN clients c ON c.id = e.client_id
       WHERE e.firm_id = ? ORDER BY e.exp_date DESC`
    )
    .all(firmId);
  const clientPackages = db
    .prepare(
      `SELECT c.id as client_id, c.file_no, c.name as client_name, cfp.package_id, cfp.starting_period, cfp.ending_period, fp.name as package_name, fp.amount
       FROM clients c
       LEFT JOIN client_fee_packages cfp ON cfp.client_id = c.id AND cfp.firm_id = c.firm_id
       LEFT JOIN fee_packages fp ON fp.id = cfp.package_id
       WHERE c.firm_id = ? AND c.is_active = 1 ORDER BY c.name ASC`
    )
    .all(firmId);

  return res.json({ packages, invoices, quotations, expenses, clientPackages });
});

router.post('/fees/packages', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const { name, amount = 0, periodType = 'Yearly', taskTypeIds = [] } = req.body || {};
  const pkgAmount = Number(amount);
  if (!String(name || '').trim() || !Number.isFinite(pkgAmount) || pkgAmount < 0) {
    return res.status(400).json({ error: 'Valid package name and non-negative amount are required.' });
  }
  const id = uid('pkg');
  db.prepare('INSERT INTO fee_packages (id, firm_id, name, amount, period_type, task_type_ids_json) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    String(name).trim().slice(0, 100),
    Math.round(pkgAmount * 100) / 100,
    String(periodType),
    JSON.stringify(Array.isArray(taskTypeIds) ? taskTypeIds : [])
  );
  return res.status(201).json({ id });
});

router.post('/fees/client-packages', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const { clientId, packageId, startingPeriod = '', endingPeriod = '' } = req.body || {};
  if (!clientId || !packageId) return res.status(400).json({ error: 'Client and package required' });
  const firmId = req.auth!.firmId;
  const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(clientId), firmId);
  const pkg = db.prepare('SELECT id FROM fee_packages WHERE id = ? AND firm_id = ?').get(String(packageId), firmId);
  if (!cli || !pkg) return res.status(404).json({ error: 'Client or fee package not found in firm.' });
  db.prepare(
    `INSERT INTO client_fee_packages (firm_id, client_id, package_id, starting_period, ending_period)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(firm_id, client_id) DO UPDATE SET package_id = excluded.package_id, starting_period = excluded.starting_period, ending_period = excluded.ending_period`
  ).run(firmId, String(clientId), String(packageId), String(startingPeriod), String(endingPeriod));
  return res.json({ ok: true });
});

router.post('/fees/invoices', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const { clientId, issueDate, dueDate, items = [], gstRate = 18, notes = '', taskIds = [] } = req.body || {};
  const firmId = req.auth!.firmId;
  if (!clientId || !issueDate) return res.status(400).json({ error: 'Client and issue date required' });
  const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(clientId), firmId);
  if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  const rate = Number(gstRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return res.status(400).json({ error: 'GST rate must be between 0 and 100.' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one invoice line item is required.' });
  }
  const normalizedItems: Array<{ description: string; qty: number; rate: number; amount: number }> = [];
  for (const it of items) {
    const qty = it?.qty !== undefined ? Number(it.qty) : 1;
    const itemAmount = it?.rate !== undefined ? qty * Number(it.rate) : Number(it?.amount || 0);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(itemAmount) || itemAmount < 0) {
      return res.status(400).json({ error: 'Invoice line items must have positive quantities and non-negative amounts.' });
    }
    normalizedItems.push({
      description: String(it?.description || 'Professional Services').slice(0, 200),
      qty,
      rate: Math.round((itemAmount / qty) * 100) / 100,
      amount: Math.round(itemAmount * 100) / 100,
    });
  }
  const subtotal = Math.round(normalizedItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
  if (subtotal <= 0) return res.status(400).json({ error: 'Invoice subtotal must be greater than zero.' });
  const gstAmount = Math.round((subtotal * rate) / 100);
  const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;
  const count = (db.prepare('SELECT COUNT(*) as c FROM invoices WHERE firm_id = ?').get(firmId) as { c: number }).c + 1;
  const invoiceNo = `INV-${new Date().getFullYear()}-${String(count).padStart(4, '0')}`;
  const id = uid('inv');

  db.transaction(() => {
    db.prepare(
      `INSERT INTO invoices (id, firm_id, invoice_no, client_id, issue_date, due_date, subtotal, gst_amount, total_amount, status, items_json, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Unpaid', ?, ?)`
    ).run(id, firmId, invoiceNo, String(clientId), String(issueDate), String(dueDate || issueDate), subtotal, gstAmount, totalAmount, JSON.stringify(normalizedItems), String(notes).slice(0, 500));

    for (const tid of Array.isArray(taskIds) ? taskIds : []) {
      db.prepare("UPDATE tasks SET fees_status = 'Billed' WHERE id = ? AND firm_id = ?").run(String(tid), firmId);
    }
  })();

  return res.status(201).json({ id, invoiceNo, totalAmount });
});

function buildInvoicePdfData(firmId: string, invoiceId: string): {
  inv: any;
  firm: any;
  pdfBuffer: Buffer;
  filename: string;
} | null {
  const inv = db
    .prepare(
      `SELECT inv.*, c.name as client_name, c.file_no as client_file_no, c.pan as client_pan, c.gstin as client_gstin,
              c.email as client_email, c.mobile as client_mobile, c.registered_address as client_address
       FROM invoices inv
       JOIN clients c ON c.id = inv.client_id
       WHERE inv.id = ? AND inv.firm_id = ?`
    )
    .get(invoiceId, firmId) as any;
  if (!inv) return null;

  const firm = db
    .prepare('SELECT name, firm_type, gstin, pan, city, phone, email FROM firms WHERE id = ?')
    .get(firmId) as any;

  const parsedItems = safeJsonParse<Array<{ description?: string; amount?: number }>>(inv.items_json, []);
  const items =
    parsedItems.length > 0
      ? parsedItems.map((it) => ({
          description: String(it.description || 'Professional Services'),
          amount: Number(it.amount || 0),
        }))
      : [{ description: 'Professional Retainership & Compliance Services', amount: Number(inv.subtotal || inv.total_amount || 0) }];

  const billAmount = Number(inv.total_amount || 0);
  const otherUnpaidInv = db
    .prepare("SELECT COALESCE(SUM(total_amount), 0) as total FROM invoices WHERE firm_id = ? AND client_id = ? AND id != ? AND status != 'Paid'")
    .get(firmId, inv.client_id, inv.id) as { total?: number } | undefined;
  const openRecv = db
    .prepare("SELECT COALESCE(SUM(amount), 0) as total FROM receipts_payments WHERE firm_id = ? AND client_id = ? AND type = 'Receivable'")
    .get(firmId, inv.client_id) as { total?: number } | undefined;
  const prevBalance = Number(otherUnpaidInv?.total || 0) + Number(openRecv?.total || 0);
  const netBalance = inv.status === 'Paid' ? prevBalance : prevBalance + billAmount;

  const pdfBuffer = generateCaDocumentPdf({
    documentKind: 'INVOICE',
    documentTitle: Number(inv.gst_amount || 0) > 0 ? 'Tax Invoice' : 'Tax Invoice',
    documentNumber: String(inv.invoice_no || inv.id),
    issueDate: String(inv.issue_date || ''),
    dueDate: String(inv.due_date || ''),
    status: String(inv.status || 'Unpaid'),
    firm: {
      name: firm?.name || 'Practice Firm',
      firmType: firm?.firm_type || '',
      gstin: firm?.gstin || '',
      pan: firm?.pan || '',
      city: firm?.city || '',
      phone: firm?.phone || '',
      email: firm?.email || '',
    },
    partyLabel: 'Billed To',
    client: {
      name: inv.client_name || 'Client',
      fileNo: inv.client_file_no || '',
      pan: inv.client_pan || '',
      gstin: inv.client_gstin || '',
      email: inv.client_email || '',
      mobile: inv.client_mobile || '',
      address: inv.client_address || '',
    },
    meta: {
      category: 'Professional Fees',
    },
    items,
    subtotal: Number(inv.subtotal || 0),
    gstAmount: Number(inv.gst_amount || 0),
    totalAmount: billAmount,
    balanceSummary: {
      prevBalance,
      billAmount,
      netBalance,
      suffix: 'Dr',
    },
    notes: inv.notes || '',
  });

  const safeInv = String(inv.invoice_no || inv.id).replace(/[^a-z0-9_-]+/gi, '-');
  return { inv, firm, pdfBuffer, filename: `${safeInv}.pdf` };
}

router.get('/fees/invoices/:id/pdf', requireAuth, requirePermission('finance', 'view'), (req, res) => {
  const built = buildInvoicePdfData(req.auth!.firmId, req.params.id);
  if (!built) return res.status(404).json({ error: 'Invoice not found' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', built.filename));
  res.setHeader('Cache-Control', 'no-store');
  return res.send(built.pdfBuffer);
});

router.post('/fees/invoices/:id/send', requireAuth, requirePermission('finance', 'view'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const channel = String(req.body?.channel || 'email').toLowerCase();
  const built = buildInvoicePdfData(firmId, req.params.id);
  if (!built) return res.status(404).json({ error: 'Invoice not found' });

  const { inv, firm, pdfBuffer, filename } = built;
  const firmDisplayName = firm?.name || 'Practice Firm';
  const resolved = resolveClientContactChannels(firmId, inv.client_id);

  if (channel === 'whatsapp') {
    const toPhone = String(req.body?.toPhone || resolved.phone || inv.client_mobile || '').trim();
    const totalFormatted = `Rs. ${Number(inv.total_amount || 0).toLocaleString('en-IN')}`;
    const lines = [
      `*${firmDisplayName}*`,
      `Fee Invoice *${inv.invoice_no}*`,
      `Dear ${resolved.name || inv.client_name || 'Client'},`,
      `Your fee invoice ${inv.invoice_no} dated ${inv.issue_date} for *${totalFormatted}* (Due: ${inv.due_date}) is ${inv.status}.`,
      `Thank you, ${firmDisplayName}`,
    ];
    const waRes = await dispatchWhatsAppMessage({
      firmId,
      toPhone,
      messageText: lines.join('\n'),
    });
    logActivity(
      firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Sent Fee Invoice WhatsApp',
      'Invoice',
      inv.id,
      `${waRes.provider} -> ${waRes.toPhone || 'WhatsApp Web'}`
    );
    return res.json(waRes);
  }

  const toEmail = String(req.body?.toEmail || resolved.email || inv.client_email || '').trim();
  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    return res.status(400).json({ error: 'Client has no valid email address configured. Enter an email address to send.' });
  }

  const totalFormatted = `₹${Number(inv.total_amount || 0).toLocaleString('en-IN')}`;
  const content = renderFirmNotificationEmail({
    firmName: firmDisplayName,
    clientName: resolved.name || inv.client_name || 'Client',
    headline: `Fee Invoice ${inv.invoice_no}`,
    bodyText: `Please find attached your fee invoice ${inv.invoice_no} issued by ${firmDisplayName}.`,
    metaRows: [
      { label: 'Invoice No', value: String(inv.invoice_no) },
      { label: 'Issue Date', value: String(inv.issue_date) },
      { label: 'Due Date', value: String(inv.due_date) },
      { label: 'Total Amount', value: totalFormatted },
      { label: 'Status', value: String(inv.status) },
    ],
    footerNote: `Issued by ${firmDisplayName} · PDF invoice attached`,
  });

  const sent = await sendEmailViaBrevo({
    firmId,
    to: toEmail,
    subject: `Fee Invoice ${inv.invoice_no} · ${totalFormatted} · ${firmDisplayName}`,
    html: content.html,
    text: content.text,
    attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
  });

  if (!sent.sent && !sent.sandbox) {
    return res.status(400).json({ error: sent.error || 'Unable to send invoice email' });
  }

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Sent Fee Invoice Email',
    'Invoice',
    inv.id,
    sent.sandbox ? `Sandbox preview (${toEmail})` : `${sent.provider} -> ${toEmail}`
  );
  return res.json({ ok: sent.sent, toEmail, ...sent });
});

router.put('/fees/invoices/:id', requireAuth, requirePermission('finance', 'edit'), (req, res) => {
  const status = String(req.body?.status || '').trim();
  const allowedStatuses = new Set(['Unpaid', 'Paid', 'Partial', 'Overdue', 'Cancelled']);
  if (!allowedStatuses.has(status)) {
    return res.status(400).json({ error: 'Invalid invoice status.' });
  }
  db.prepare('UPDATE invoices SET status = ? WHERE id = ? AND firm_id = ?').run(status, req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.post('/fees/quotations', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const { clientId, quoteDate, items = [] } = req.body || {};
  const firmId = req.auth!.firmId;
  if (!clientId) return res.status(400).json({ error: 'Client required' });
  const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(clientId), firmId);
  if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'At least one quotation line item is required.' });
  const normalizedItems: Array<{ description: string; amount: number }> = [];
  for (const it of items) {
    const amt = Number(it?.amount || 0);
    if (!Number.isFinite(amt) || amt < 0) {
      return res.status(400).json({ error: 'Quotation item amounts cannot be negative.' });
    }
    normalizedItems.push({ description: String(it?.description || 'Service').slice(0, 200), amount: Math.round(amt * 100) / 100 });
  }
  const totalAmount = Math.round(normalizedItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
  if (totalAmount <= 0) return res.status(400).json({ error: 'Quotation total must be greater than zero.' });
  const count = (db.prepare('SELECT COUNT(*) as c FROM quotations WHERE firm_id = ?').get(firmId) as { c: number }).c + 1;
  const quotationNo = `QT-${new Date().getFullYear()}-${String(count).padStart(4, '0')}`;
  const id = uid('qt');
  db.prepare(
    'INSERT INTO quotations (id, firm_id, quotation_no, client_id, quote_date, total_amount, status, items_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, firmId, quotationNo, String(clientId), String(quoteDate || new Date().toISOString().slice(0, 10)), totalAmount, 'Sent', JSON.stringify(normalizedItems));
  return res.status(201).json({ id, quotationNo });
});

router.post('/fees/expenses', requireAuth, requirePermission('finance', 'create'), (req, res) => {
  const { expDate, amount, clientId, category, notes = '' } = req.body || {};
  const expAmount = Number(amount);
  const firmId = req.auth!.firmId;
  if (!clientId || !Number.isFinite(expAmount) || expAmount <= 0 || !String(category || '').trim()) {
    return res.status(400).json({ error: 'Client, positive amount, and category are required.' });
  }
  const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(String(clientId), firmId);
  if (!cli) return res.status(404).json({ error: 'Client not found in your firm.' });
  const id = uid('exp');
  db.prepare('INSERT INTO expenses (id, firm_id, exp_date, amount, client_id, category, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    id,
    firmId,
    String(expDate || new Date().toISOString().slice(0, 10)),
    Math.round(expAmount * 100) / 100,
    String(clientId),
    String(category).trim().slice(0, 80),
    'Unbilled',
    String(notes).slice(0, 400)
  );
  return res.status(201).json({ id });
});

// ─── SETTINGS, USERS, GROUPS, TAGS, CUSTOM FIELDS ────────────────────────────
router.get('/settings', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const settings = db.prepare('SELECT * FROM firm_settings WHERE firm_id = ?').get(firmId);
  const customFields = db.prepare('SELECT * FROM custom_fields WHERE firm_id = ? ORDER BY created_at DESC').all(firmId);
  const groups = db
    .prepare(
      `SELECT cg.*, (SELECT COUNT(*) FROM client_group_members cgm WHERE cgm.group_id = cg.id) as clients_count
       FROM client_groups cg WHERE cg.firm_id = ? ORDER BY cg.name ASC`
    )
    .all(firmId);
  const statuses = db.prepare('SELECT * FROM task_statuses WHERE firm_id = ?').all(firmId);
  const tags = db.prepare('SELECT * FROM tags WHERE firm_id = ? ORDER BY name ASC').all(firmId);
  const checklistTemplates = db.prepare('SELECT * FROM checklist_templates WHERE firm_id = ? ORDER BY created_at DESC').all(firmId);
  const portalStatsRow = db
    .prepare(
      `SELECT
         SUM(CASE WHEN portal_verification_state = 'Verifying' THEN 1 ELSE 0 END) as verifying,
         SUM(CASE WHEN portal_verification_state = 'Verified' THEN 1 ELSE 0 END) as verified,
         SUM(CASE WHEN portal_verification_state = 'MissingCredentials' THEN 1 ELSE 0 END) as missing_credentials,
         SUM(CASE WHEN portal_verification_state = 'False' THEN 1 ELSE 0 END) as failed
       FROM tasks
       WHERE firm_id = ?`
    )
    .get(firmId) as any;

  return res.json({
    settings,
    customFields,
    groups,
    statuses,
    tags,
    checklistTemplates,
    portalVerificationStats: {
      verifying: Number(portalStatsRow?.verifying || 0),
      verified: Number(portalStatsRow?.verified || 0),
      missingCredentials: Number(portalStatsRow?.missing_credentials || 0),
      failed: Number(portalStatsRow?.failed || 0),
    },
  });
});

router.put('/settings', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const firmId = req.auth!.firmId;
  const b = req.body || {};

  const wantsActivationRule = Boolean(
    b.verify_itr || b.verify_tds || b.verify_gst || b.auto_verify_background || b.auto_revert_unverified
  );
  if (wantsActivationRule) {
    const fsRow = db
      .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
      .get(firmId) as { background_verification_activated?: number } | undefined;
    if (!fsRow?.background_verification_activated) {
      return res.status(403).json({
        error: 'Please contact Admin to activate background verifications from the portal.',
        code: 'ADMIN_ACTIVATION_REQUIRED',
      });
    }
  }

  const intervalVal =
    b.auto_recheck_interval_mins !== undefined
      ? Number(b.auto_recheck_interval_mins) <= 0
        ? 0
        : Math.max(5, Math.min(1440, Number(b.auto_recheck_interval_mins) || 30))
      : null;

  db.prepare(
    `UPDATE firm_settings SET
      use_subcategory = COALESCE(?, use_subcategory),
      verify_itr = COALESCE(?, verify_itr),
      verify_tds = COALESCE(?, verify_tds),
      verify_gst = COALESCE(?, verify_gst),
      auto_verify_background = COALESCE(?, auto_verify_background),
      auto_revert_unverified = COALESCE(?, auto_revert_unverified),
      auto_recheck_interval_mins = COALESCE(?, auto_recheck_interval_mins),
      default_task_users_json = COALESCE(?, default_task_users_json),
      weekly_holidays_json = COALESCE(?, weekly_holidays_json),
      default_present = COALESCE(?, default_present),
      time_allow_other = COALESCE(?, time_allow_other),
      time_allow_client = COALESCE(?, time_allow_client),
      time_today_only = COALESCE(?, time_today_only),
      time_edit_window_hrs = COALESCE(?, time_edit_window_hrs),
      bulk_channel = COALESCE(?, bulk_channel),
      client_portal_enabled = COALESCE(?, client_portal_enabled),
      max_upload_mb = COALESCE(?, max_upload_mb),
      fees_tracking_enabled = COALESCE(?, fees_tracking_enabled)
     WHERE firm_id = ?`
  ).run(
    b.use_subcategory !== undefined ? (b.use_subcategory ? 1 : 0) : null,
    b.verify_itr !== undefined ? (b.verify_itr ? 1 : 0) : null,
    b.verify_tds !== undefined ? (b.verify_tds ? 1 : 0) : null,
    b.verify_gst !== undefined ? (b.verify_gst ? 1 : 0) : null,
    b.auto_verify_background !== undefined ? (b.auto_verify_background ? 1 : 0) : null,
    b.auto_revert_unverified !== undefined ? (b.auto_revert_unverified ? 1 : 0) : null,
    intervalVal,
    b.default_task_users ? JSON.stringify(b.default_task_users) : null,
    b.weekly_holidays ? JSON.stringify(b.weekly_holidays) : null,
    b.default_present !== undefined ? (b.default_present ? 1 : 0) : null,
    b.time_allow_other !== undefined ? (b.time_allow_other ? 1 : 0) : null,
    b.time_allow_client !== undefined ? (b.time_allow_client ? 1 : 0) : null,
    b.time_today_only !== undefined ? (b.time_today_only ? 1 : 0) : null,
    b.time_edit_window_hrs !== undefined ? Number(b.time_edit_window_hrs) : null,
    b.bulk_channel ?? null,
    b.client_portal_enabled !== undefined ? (b.client_portal_enabled ? 1 : 0) : null,
    b.max_upload_mb !== undefined ? Number(b.max_upload_mb) : null,
    b.fees_tracking_enabled !== undefined ? (b.fees_tracking_enabled ? 1 : 0) : null,
    firmId
  );
  return res.json({ ok: true });
});

router.post('/settings/portal-recheck', requireAuth, requirePermission('settings', 'manage'), async (req, res) => {
  const fsRow = db
    .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
    .get(req.auth!.firmId) as { background_verification_activated?: number } | undefined;
  if (!fsRow?.background_verification_activated) {
    return res.status(403).json({
      error: 'Please contact Admin to activate background verifications from the portal.',
      code: 'ADMIN_ACTIVATION_REQUIRED',
    });
  }

  const result = await runBackgroundPortalRecheckForFirm(req.auth!.firmId, {
    userId: req.auth!.userId,
    userName: req.auth!.fullName,
    includeMissingCredentials: true,
  });
  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Triggered Background Portal Re-Check',
    'Settings',
    req.auth!.firmId,
    `Queued ${result.checked} GST / ITR / TDS task(s) for background verification`
  );
  return res.json({ ok: true, ...result });
});

router.post('/custom-fields', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, usedOn = 'Clients', fieldType = 'Short text', description = '' } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Field name required' });
  const id = uid('cf');
  db.prepare('INSERT INTO custom_fields (id, firm_id, name, used_on, field_type, description) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    String(name).slice(0, 80),
    usedOn,
    fieldType,
    String(description).slice(0, 240)
  );
  return res.status(201).json({ id });
});
router.delete('/custom-fields/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  db.prepare('DELETE FROM custom_fields WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.post('/groups', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { names, description = '' } = req.body || {};
  const list = String(names || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return res.status(400).json({ error: 'Group names required' });
  for (const g of list) {
    db.prepare('INSERT INTO client_groups (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(uid('grp'), req.auth!.firmId, g.slice(0, 80), String(description).slice(0, 240));
  }
  return res.status(201).json({ created: list.length });
});
router.delete('/groups/:id', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  db.prepare('DELETE FROM client_groups WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.post('/tags', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { names, description = '' } = req.body || {};
  const list = String(names || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return res.status(400).json({ error: 'Tag names required' });
  for (const t of list) {
    db.prepare('INSERT INTO tags (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(uid('tag'), req.auth!.firmId, t.slice(0, 80), String(description).slice(0, 240));
  }
  return res.status(201).json({ created: list.length });
});

router.post('/statuses', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, color = '#2563EB', description = '', appliesTo = 'All tasks' } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Status name required' });
  const id = uid('st');
  db.prepare('INSERT INTO task_statuses (id, firm_id, name, color, description, applies_to, is_system) VALUES (?, ?, ?, ?, ?, ?, 0)').run(
    id,
    req.auth!.firmId,
    String(name).slice(0, 60),
    color,
    String(description).slice(0, 240),
    appliesTo
  );
  return res.status(201).json({ id });
});

router.post('/checklists/templates', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, taskTypeId = '', items = [] } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Template name required' });
  const id = uid('chk');
  db.prepare('INSERT INTO checklist_templates (id, firm_id, name, task_type_id, items_json) VALUES (?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    String(name).slice(0, 100),
    taskTypeId,
    JSON.stringify(Array.isArray(items) ? items : [])
  );
  return res.status(201).json({ id });
});

// Users & RBAC
router.get('/users', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.short_name, u.email, u.mobile, u.avatar_url,
              fm.id as membership_id, fm.role, COALESCE(fm.designation, '') as designation, fm.user_color, fm.permissions_json, fm.status
       FROM firm_memberships fm
       JOIN users u ON u.id = fm.user_id
       WHERE fm.firm_id = ? ORDER BY u.full_name ASC`
    )
    .all(req.auth!.firmId) as any[];
  return res.json(rows.map((r) => ({ ...r, permissions: JSON.parse(r.permissions_json || '{}') })));
});

function buildDefaultRolePermissions(role: string) {
  return role === 'Admin' || role === 'Manager'
    ? {
        tasks: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
        clients: { view: true, create: true, edit: true, delete: true, export: true, revealLogins: true },
        finance: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
        reports: { view: true, export: true },
        settings: { manage: role === 'Admin' },
      }
    : {
        tasks: { view: true, create: true, edit: true, delete: false, export: true, verify: false },
        clients: { view: true, create: true, edit: true, delete: false, export: false, revealLogins: false },
        finance: { view: true, create: false, edit: false, delete: false, export: false, verify: false },
        reports: { view: true, export: false },
        settings: { manage: false },
      };
}

function inferRoleFromDesignation(designation: string): 'Admin' | 'Manager' | 'Employee' {
  const lower = designation.toLowerCase();
  if (/\b(partner|director|principal|proprietor|founder|admin)\b/.test(lower)) return 'Admin';
  if (/\b(manager|lead|head|team lead|supervisor)\b/.test(lower)) return 'Manager';
  return 'Employee';
}

router.post('/onboarding/employees', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { skip = false, employees = [] } = req.body || {};
  const firmRow = db.prepare('SELECT plan_code, onboarding_json FROM firms WHERE id = ?').get(req.auth!.firmId) as
    | { plan_code?: string; onboarding_json?: string }
    | undefined;
  let currentOnboarding: Record<string, any> = {};
  try {
    currentOnboarding = JSON.parse(firmRow?.onboarding_json || '{}');
  } catch {
    currentOnboarding = {};
  }

  if (skip) {
    const nextOnboarding = {
      ...currentOnboarding,
      staffSetupCompleted: true,
      staffSkipped: true,
    };
    db.prepare('UPDATE firms SET onboarding_json = ? WHERE id = ?').run(JSON.stringify(nextOnboarding), req.auth!.firmId);
    logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Employee Setup Skipped', 'Firm', req.auth!.firmId, 'Skipped initial employee setup');
    scheduleFirmDatabaseBackup(req.auth!.firmId);
    return res.json({ ok: true, skipped: true, onboarding: nextOnboarding });
  }

  if (!Array.isArray(employees) || employees.length === 0) {
    return res.status(400).json({ error: 'Add at least one employee with name and designation, or click Skip for now.' });
  }

  const normalized = employees.map((emp: any) => ({
    name: String(emp?.name || '').trim(),
    designation: String(emp?.designation || '').trim(),
    email: String(emp?.email || '').trim().toLowerCase(),
    mobile: String(emp?.mobile || '').trim(),
  }));

  for (const emp of normalized) {
    if (!emp.name || !emp.designation) {
      return res.status(400).json({ error: 'Both employee name and designation are required for each row.' });
    }
    if (emp.email) {
      if (emp.email === 'admin@easyfirms.in') {
        return res.status(403).json({ error: 'admin@easyfirms.in cannot be added as firm staff.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emp.email)) {
        return res.status(400).json({ error: `Invalid email address for ${emp.name}.` });
      }
    }
  }

  const planLimits = getFirmPlanLimits(firmRow?.plan_code || 'free_trial');
  if (planLimits.maxUsers) {
    const activeMembers = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM firm_memberships fm
         JOIN users u ON u.id = fm.user_id
         WHERE fm.firm_id = ? AND fm.status = 'Active' AND lower(u.email) != 'admin@easyfirms.in'`
      )
      .get(req.auth!.firmId) as { cnt: number };
    if (activeMembers.cnt + normalized.length > planLimits.maxUsers) {
      return res.status(403).json({
        error: `User seat limit (${planLimits.maxUsers} users) reached for your ${planLimits.name} plan.`,
      });
    }
  }

  const STAFF_COLORS = ['#0D9488', '#7C3AED', '#EA580C', '#0284C7', '#D97706', '#059669'];
  const createdIds: string[] = [];

  const tx = db.transaction(() => {
    normalized.forEach((emp, idx) => {
      const assignedEmail = emp.email || `emp.${uid('s').toLowerCase()}@staff.easyfirms.local`;
      let user = emp.email
        ? (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(assignedEmail) as { id: string } | undefined)
        : undefined;

      if (!user) {
        const uidNew = uid('usr');
        const short =
          emp.name
            .split(/\s+/)
            .map((s) => s[0]?.toUpperCase() || '')
            .join('')
            .slice(0, 2) || 'EF';
        const tempPass = crypto.randomBytes(12).toString('base64url');
        db.prepare(
          'INSERT INTO users (id, full_name, short_name, email, mobile, password_hash) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(uidNew, emp.name, short, assignedEmail, emp.mobile, hashPassword(tempPass));
        user = { id: uidNew };
      }

      const role = inferRoleFromDesignation(emp.designation);
      const perms = buildDefaultRolePermissions(role);
      const color = STAFF_COLORS[idx % STAFF_COLORS.length];

      db.prepare(
        `INSERT INTO firm_memberships (id, firm_id, user_id, role, designation, user_color, permissions_json, status, invited_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)
         ON CONFLICT(firm_id, user_id) DO UPDATE SET role = excluded.role, designation = excluded.designation, permissions_json = excluded.permissions_json, status = 'Active'`
      ).run(uid('mem'), req.auth!.firmId, user.id, role, emp.designation, color, JSON.stringify(perms), req.auth!.userId);
      createdIds.push(user.id);
    });

    const nextOnboarding = {
      ...currentOnboarding,
      staffAdded: true,
      staffSetupCompleted: true,
      staffSkipped: false,
    };
    db.prepare('UPDATE firms SET onboarding_json = ? WHERE id = ?').run(JSON.stringify(nextOnboarding), req.auth!.firmId);
  });

  tx();
  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Employees Added in Onboarding',
    'Firm',
    req.auth!.firmId,
    `Added ${createdIds.length} team member(s)`
  );
  scheduleFirmDatabaseBackup(req.auth!.firmId);

  const updatedFirm = db.prepare('SELECT onboarding_json FROM firms WHERE id = ?').get(req.auth!.firmId) as { onboarding_json?: string } | undefined;
  return res.status(201).json({
    ok: true,
    createdCount: createdIds.length,
    onboarding: JSON.parse(updatedFirm?.onboarding_json || '{}'),
  });
});

router.post('/users', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { fullName, email, mobile = '', password, role = 'Employee', designation = '', userColor = '#2563EB', permissions } = req.body || {};
  if (!fullName || !email) return res.status(400).json({ error: 'Full name and email required' });
  const cleanEmail = String(email).trim().toLowerCase();
  if (cleanEmail === 'admin@easyfirms.in') {
    return res.status(403).json({ error: 'admin@easyfirms.in cannot be added as firm staff.' });
  }
  const safeRole = ['Admin', 'Manager', 'Employee'].includes(String(role)) ? String(role) : 'Employee';
  const assignedPassword =
    typeof password === 'string' && password.trim().length >= 8
      ? password.trim()
      : crypto.randomBytes(12).toString('base64url');

  const firmRow = db.prepare('SELECT plan_code FROM firms WHERE id = ?').get(req.auth!.firmId) as { plan_code?: string } | undefined;
  const planLimits = getFirmPlanLimits(firmRow?.plan_code || 'free_trial');
  if (planLimits.maxUsers) {
    const activeMembers = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM firm_memberships fm
         JOIN users u ON u.id = fm.user_id
         WHERE fm.firm_id = ? AND fm.status = 'Active' AND lower(u.email) != 'admin@easyfirms.in'`
      )
      .get(req.auth!.firmId) as { cnt: number };
    const existingMem = db
      .prepare('SELECT id FROM firm_memberships fm JOIN users u ON u.id = fm.user_id WHERE fm.firm_id = ? AND lower(u.email) = ?')
      .get(req.auth!.firmId, cleanEmail);
    if (!existingMem && activeMembers.cnt >= planLimits.maxUsers) {
      return res.status(403).json({
        error: `User seat limit (${planLimits.maxUsers} users) reached for your ${planLimits.name} plan.`,
      });
    }
  }

  let user = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(cleanEmail) as any;
  if (!user) {
    const uidNew = uid('usr');
    const short = String(fullName)
      .split(/\s+/)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'EF';
    db.prepare('INSERT INTO users (id, full_name, short_name, email, mobile, password_hash) VALUES (?, ?, ?, ?, ?, ?)').run(
      uidNew,
      String(fullName).trim(),
      short,
      cleanEmail,
      String(mobile || '').trim(),
      hashPassword(assignedPassword)
    );
    user = { id: uidNew };
  }

  const defaultPerms = permissions || buildDefaultRolePermissions(safeRole);

  db.prepare(
    `INSERT INTO firm_memberships (id, firm_id, user_id, role, designation, user_color, permissions_json, status, invited_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', ?)
     ON CONFLICT(firm_id, user_id) DO UPDATE SET role = excluded.role, designation = excluded.designation, permissions_json = excluded.permissions_json, status = 'Active'`
  ).run(uid('mem'), req.auth!.firmId, user.id, safeRole, String(designation || '').trim(), userColor, JSON.stringify(defaultPerms), req.auth!.userId);

  logSecurityEvent({
    eventType: 'team_member_role_assigned',
    severity: safeRole === 'Admin' ? 'warning' : 'info',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: user.id,
    details: `${cleanEmail} assigned role=${safeRole}`,
  });

  db.prepare(`UPDATE firms SET onboarding_json = json_set(onboarding_json, '$.staffAdded', json('true'), '$.staffSetupCompleted', json('true')) WHERE id = ?`).run(req.auth!.firmId);
  return res.status(201).json({ userId: user.id });
});

router.put('/users/:userId', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { role, status, userColor, permissions, designation } = req.body || {};
  const targetUser = db.prepare('SELECT id, email FROM users WHERE id = ?').get(req.params.userId) as { id: string; email: string } | undefined;
  if (!targetUser) return res.status(404).json({ error: 'User not found' });
  if (String(targetUser.email || '').toLowerCase() === SUPERADMIN_EMAIL) {
    return res.status(403).json({ error: 'Super Admin membership cannot be altered here.' });
  }
  const safeRole = role !== undefined ? (['Admin', 'Manager', 'Employee'].includes(String(role)) ? String(role) : null) : null;
  if (role !== undefined && !safeRole) {
    return res.status(400).json({ error: 'Role must be Admin, Manager, or Employee.' });
  }
  const safeStatus = status !== undefined ? (['Active', 'Inactive', 'Suspended'].includes(String(status)) ? String(status) : null) : null;
  if (status !== undefined && !safeStatus) {
    return res.status(400).json({ error: 'Invalid membership status.' });
  }
  if (targetUser.id === req.auth!.userId && safeStatus && safeStatus !== 'Active') {
    return res.status(400).json({ error: 'You cannot deactivate your own active Admin account.' });
  }
  db.prepare(
    `UPDATE firm_memberships SET
      role = COALESCE(?, role),
      status = COALESCE(?, status),
      user_color = COALESCE(?, user_color),
      designation = COALESCE(?, designation),
      permissions_json = COALESCE(?, permissions_json)
     WHERE firm_id = ? AND user_id = ?`
  ).run(safeRole, safeStatus, userColor ?? null, designation ?? null, permissions ? JSON.stringify(permissions) : null, req.auth!.firmId, req.params.userId);
  logSecurityEvent({
    eventType: 'team_member_permissions_updated',
    severity: safeRole === 'Admin' ? 'warning' : 'info',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: req.params.userId,
    details: `role=${safeRole || 'unchanged'} status=${safeStatus || 'unchanged'}`,
  });
  return res.json({ ok: true });
});

// ─── REPORTS & ACTIVITY LOGS ─────────────────────────────────────────────────
router.get('/reports/summary', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const tasksByClient = db
    .prepare(
      `SELECT c.id, c.file_no, c.name as client_name,
              COUNT(t.id) as total_tasks,
              SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) as completed_tasks,
              SUM(CASE WHEN t.status != 'Completed' THEN 1 ELSE 0 END) as pending_tasks
       FROM clients c
       LEFT JOIN tasks t ON t.client_id = c.id AND t.firm_id = c.firm_id
       WHERE c.firm_id = ? AND c.is_active = 1
       GROUP BY c.id ORDER BY total_tasks DESC`
    )
    .all(firmId);

  const timeByUser = db
    .prepare(
      `SELECT u.id, u.full_name, COALESCE(SUM(te.minutes), 0) as total_minutes, COUNT(te.id) as entries_count
       FROM firm_memberships fm
       JOIN users u ON u.id = fm.user_id
       LEFT JOIN time_entries te ON te.user_id = u.id AND te.firm_id = fm.firm_id
       WHERE fm.firm_id = ?
       GROUP BY u.id`
    )
    .all(firmId);

  const timeByClient = db
    .prepare(
      `SELECT c.id, c.file_no, c.name as client_name, COALESCE(SUM(te.minutes), 0) as total_minutes
       FROM clients c
       LEFT JOIN time_entries te ON te.client_id = c.id AND te.firm_id = c.firm_id
       WHERE c.firm_id = ?
       GROUP BY c.id ORDER BY total_minutes DESC`
    )
    .all(firmId);

  const activityLogs = db
    .prepare('SELECT * FROM activity_logs WHERE firm_id = ? ORDER BY created_at DESC LIMIT 80')
    .all(firmId);

  return res.json({ tasksByClient, timeByUser, timeByClient, activityLogs });
});

// ─── SUPER ADMIN: MULTI-KEY INTEGRATIONS & BILLING ───────────────────────────
const DEFAULT_PROVIDERS = [
  'TrigisAPI',
  'Cloudflare R2',
  'Cloudflare D1',
  'RichAutomate',
  'WhatsApp',
  'Brevo Email',
  'Gmail',
  'Google Drive',
  'Google Sheets',
  'FamGateway',
  'Netlify',
  'Railway',
  'Finexo Books',
];

function resolveValidPlatformFirmId(preferredFirmId?: string): string {
  const clean = String(preferredFirmId || '').trim();
  if (clean) {
    const found = db.prepare('SELECT id FROM firms WHERE id = ?').get(clean) as { id: string } | undefined;
    if (found) return found.id;
  }
  const demo = db.prepare("SELECT id FROM firms WHERE id = 'firm_demo_shree'").get() as { id: string } | undefined;
  if (demo) return demo.id;
  const first = db.prepare('SELECT id FROM firms ORDER BY created_at ASC LIMIT 1').get() as { id: string } | undefined;
  if (first) return first.id;
  db.prepare(
    `INSERT OR IGNORE INTO firms (id, name, firm_type, email, plan_code, storage_quota_mb, whatsapp_free_msgs_limit)
     VALUES ('firm_demo_shree', 'EASYFIRMS Platform HQ', 'Chartered Accountants', 'admin@easyfirms.in', 'starter_annual', 3072, 90)`
  ).run();
  return 'firm_demo_shree';
}

function syncProviderRowFromKeys(firmId: string, provider: string, actorName: string) {
  const resolvedFirmId = resolveValidPlatformFirmId(firmId);
  const activeKey = db
    .prepare(
      `SELECT * FROM integration_keys
       WHERE provider = ? AND is_active = 1
       ORDER BY CASE WHEN firm_id = ? THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`
    )
    .get(provider, resolvedFirmId) as any;

  if (activeKey) {
    const parentStatus =
      activeKey.status === 'Error' ? 'Error' : activeKey.status === 'Unverified' ? 'Unverified' : 'Connected';
    const connectedBy = actorName || activeKey.created_by || 'Super Admin';
    const testedAt = activeKey.last_tested_at || new Date().toISOString();
    const lastError = activeKey.last_error || '';
    db.prepare(
      `INSERT INTO integrations (id, firm_id, provider, status, config_enc, connected_by, last_tested_at, last_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(firm_id, provider) DO UPDATE SET
         status = excluded.status,
         config_enc = excluded.config_enc,
         connected_by = excluded.connected_by,
         last_tested_at = excluded.last_tested_at,
         last_error = excluded.last_error`
    ).run(
      uid('int'),
      resolvedFirmId,
      provider,
      parentStatus,
      activeKey.config_enc,
      connectedBy,
      testedAt,
      lastError
    );
    db.prepare(
      `UPDATE integrations
       SET status = ?, config_enc = ?, connected_by = ?, last_tested_at = ?, last_error = ?
       WHERE provider = ?`
    ).run(parentStatus, activeKey.config_enc, connectedBy, testedAt, lastError, provider);
  } else {
    db.prepare(
      `UPDATE integrations SET status = 'Not connected', config_enc = '', last_error = '' WHERE provider = ?`
    ).run(provider);
  }
}

function ensureLegacyKeyMigrated(firmId: string, provider: string) {
  const existingKeys = db
    .prepare('SELECT COUNT(*) as cnt FROM integration_keys WHERE provider = ?')
    .get(provider) as { cnt: number };
  if (existingKeys.cnt > 0) return;

  const resolvedFirmId = resolveValidPlatformFirmId(firmId);
  const row = db
    .prepare(
      `SELECT firm_id, status, config_enc, connected_by, last_tested_at, last_error
       FROM integrations
       WHERE provider = ? AND COALESCE(config_enc, '') != ''
       ORDER BY CASE WHEN firm_id = ? THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .get(provider, resolvedFirmId) as any;
  if (!row || !row.config_enc) return;

  try {
    const parsed = JSON.parse(decryptSensitive(row.config_enc) || '{}');
    const secret = String(parsed.accessKeyId || parsed.apiKey || parsed.authToken || parsed.secretAccessKey || '');
    const target = String(parsed.bucket || parsed.endpointOrSender || '');
    db.prepare(
      `INSERT INTO integration_keys (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, last_tested_at, last_error, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid('ikey'),
      resolveValidPlatformFirmId(row.firm_id || resolvedFirmId),
      provider,
      parsed.label || 'Primary Key',
      maskSecret(secret),
      target,
      row.config_enc,
      row.status === 'Connected' ? 1 : 0,
      row.status === 'Connected' ? 'Connected' : 'Configured',
      row.last_tested_at || '',
      row.last_error || '',
      row.connected_by || 'Super Admin'
    );
  } catch {
    // ignore malformed legacy blob
  }
}

router.get('/integrations/cloud-status', requireAuth, requireSuperAdmin, async (_req, res) => {
  await refreshPlatformSecretsFromCloudIfStale(2000).catch(() => undefined);
  return res.json({
    ...getCloudPersistenceStatus(),
    booksDatabase: getBooksCloudPersistenceStatus(),
  });
});

router.get('/integrations/assignable-firms', requireAuth, requireSuperAdmin, (_req, res) => {
  const firms = db
    .prepare(
      `SELECT id, name, firm_type, city, plan_code, whatsapp_free_msgs_used, whatsapp_free_msgs_limit
       FROM firms
       WHERE COALESCE(plan_code, 'free_trial') != 'free_trial'
       ORDER BY name ASC`
    )
    .all();
  return res.json(firms);
});

router.get('/integrations', requireAuth, requireSuperAdmin, async (req, res) => {
  await refreshPlatformSecretsFromCloudIfStale(2000).catch(() => undefined);
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  for (const provider of DEFAULT_PROVIDERS) {
    db.prepare(
      "INSERT OR IGNORE INTO integrations (id, firm_id, provider, status) VALUES (?, ?, ?, 'Not connected')"
    ).run(uid('int'), firmId, provider);
    ensureLegacyKeyMigrated(firmId, provider);
    syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  }

  const rows = db
    .prepare('SELECT id, provider, status, connected_by, last_tested_at, last_error FROM integrations WHERE firm_id = ?')
    .all(firmId) as any[];

  const keys = db
    .prepare(
      `SELECT k.id, k.firm_id, k.provider, k.label, k.key_preview, k.endpoint_or_target, k.config_enc, k.is_active, k.status,
              k.capacity_mb, k.used_bytes, k.last_tested_at, k.last_error, k.created_by, k.created_at,
              COALESCE(k.assignment_scope, 'free_trial') as assignment_scope,
              COALESCE(k.assigned_firm_id, '') as assigned_firm_id,
              COALESCE(af.name, '') as assigned_firm_name
       FROM integration_keys k
       LEFT JOIN firms af ON af.id = k.assigned_firm_id
       ORDER BY k.is_active DESC, k.created_at ASC`
    )
    .all() as any[];

  const keysByProvider = new Map<string, any[]>();
  for (const rawKey of keys) {
    const { config_enc: configEnc, ...rest } = rawKey;
    const item = {
      ...rest,
      needs_reencrypt: Boolean(configEnc && !canDecryptSensitive(configEnc)),
    };
    const list = keysByProvider.get(rawKey.provider) || [];
    list.push(item);
    keysByProvider.set(rawKey.provider, list);
  }

  rows.sort((a, b) => {
    const ai = DEFAULT_PROVIDERS.indexOf(a.provider);
    const bi = DEFAULT_PROVIDERS.indexOf(b.provider);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const visibleRows = rows.filter((r) => r.provider !== 'GST GSP / Tax Portal API');

  return res.json(
    visibleRows.map((r) => ({
      ...r,
      is_assignable: isProviderAssignable(r.provider),
      keys: keysByProvider.get(r.provider) || [],
    }))
  );
});

router.post('/integrations/:provider/keys', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  const body = req.body || {};
  const label = String(body.label || 'API Key').trim().slice(0, 60) || 'API Key';
  const setActive = body.setActive !== false;
  const capacityMb = Math.max(0, Math.round(Number(body.capacityMb || 0)));

  let configToStore: Record<string, string | number> = {};
  let secretForPreview = '';
  let endpointOrTarget = '';
  let testStatus = 'Connected';
  let testNote = '';

  if (provider === 'TrigisAPI' || provider === 'Cloudflare R2') {
    let safeEndpoint = DEFAULT_TRIGIS_ENDPOINT;
    const accountId = String(body.accountId || '').trim();
    const bucket = String(body.bucket || '').trim();
    try {
      safeEndpoint =
        provider === 'Cloudflare R2'
          ? buildCloudflareR2Endpoint(accountId, body.endpoint)
          : normalizeBaseEndpointForBucket(body.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || `Invalid ${provider} endpoint URL.` });
    }

    const requestedAddressing: S3AddressingStyle =
      body.addressingStyle === 'virtual-hosted' || body.addressingStyle === 'path-style'
        ? body.addressingStyle
        : 'auto';

    const s3Cfg: S3StorageConfig = {
      provider,
      accountId,
      accessKeyId: String(body.accessKeyId || '').trim(),
      secretAccessKey: String(body.secretAccessKey || '').trim(),
      bucket,
      endpoint: safeEndpoint,
      region: String(body.region || 'auto').trim() || 'auto',
      addressingStyle: requestedAddressing,
      capacityMb,
      label,
    };

    if (!s3Cfg.accessKeyId || !s3Cfg.secretAccessKey || !s3Cfg.bucket) {
      return res.status(400).json({ error: `${provider} Access Key ID, Secret Access Key, and Bucket name are required.` });
    }

    let resolvedAddressing: S3AddressingStyle = requestedAddressing;
    if (body.verifyLive !== false) {
      const test = await testS3StorageConnection(s3Cfg);
      if (!test.ok) {
        return res.status(400).json({
          error: test.error || `${provider} bucket verification failed.`,
          code: 'S3_VERIFICATION_FAILED',
          canSaveUnverified: true,
        });
      }
      resolvedAddressing = test.addressingStyle || requestedAddressing;
      testNote = test.note || `${provider} verified`;
    } else {
      testStatus = 'Unverified';
      testNote = `${provider} key saved as Unverified. Use Test anytime to verify bucket access.`;
    }

    configToStore = {
      label,
      accountId,
      accessKeyId: s3Cfg.accessKeyId,
      secretAccessKey: s3Cfg.secretAccessKey,
      bucket: s3Cfg.bucket,
      endpoint: s3Cfg.endpoint || DEFAULT_TRIGIS_ENDPOINT,
      region: s3Cfg.region || 'auto',
      addressingStyle: resolvedAddressing,
      capacityMb,
    };
    secretForPreview = s3Cfg.accessKeyId;
    endpointOrTarget = `${s3Cfg.bucket} · ${safeEndpoint}`;
  } else if (provider === 'Cloudflare D1') {
    const accountId = String(body.accountId || '').trim();
    const databaseId = String(body.databaseId || '').trim();
    const apiToken = String(body.apiToken || body.secretAccessKey || '').trim();
    const d1Cfg = {
      label,
      accountId,
      databaseId,
      apiToken,
      capacityMb: capacityMb || 500,
    };
    try {
      validateCloudflareD1Config(d1Cfg);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Valid Cloudflare Account ID, D1 Database ID, and API Token are required.' });
    }
    if (body.verifyLive !== false) {
      const check = await testCloudflareD1Connection(d1Cfg);
      if (!check.ok) {
        return res.status(400).json({
          error: check.error || 'Cloudflare D1 connection verification failed.',
          code: 'D1_VERIFICATION_FAILED',
          canSaveUnverified: true,
        });
      }
      testNote = check.note || 'Cloudflare D1 database verified.';
    } else {
      testStatus = 'Unverified';
      testNote = 'Cloudflare D1 credentials saved as Unverified. Use Test anytime to verify SQL REST connectivity.';
    }
    configToStore = {
      label,
      accountId,
      databaseId,
      apiToken,
      capacityMb: d1Cfg.capacityMb,
    };
    secretForPreview = apiToken;
    endpointOrTarget = `${databaseId} · Acc ${accountId.slice(0, 8)}…`;
  } else if (provider === 'Brevo Email') {
    const modeRaw = String(body.mode || 'api').trim().toLowerCase();
    const mode: BrevoMode = modeRaw === 'smtp' || modeRaw === 'both' ? (modeRaw as BrevoMode) : 'api';
    const apiKey = String(body.apiKey || '').trim();
    const smtpUser = String(body.smtpUser || '').trim();
    const smtpPass = String(body.smtpPass || '').trim();
    let smtpHost = DEFAULT_BREVO_SMTP_HOST;
    try {
      smtpHost = normalizeSafeSmtpHost(body.smtpHost || DEFAULT_BREVO_SMTP_HOST);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid Brevo SMTP host.' });
    }
    const smtpPort = Number(body.smtpPort || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT;

    const parsedSender = parseSenderIdentity(
      body.senderEmail || body.fromEmail || body.endpointOrSender,
      body.senderName || 'EASYFIRMS'
    );
    if (!parsedSender.email) {
      return res.status(400).json({ error: 'Verified Brevo Sender Email address (e.g. noreply@yourdomain.com) is required.' });
    }
    if ((mode === 'api' || mode === 'both') && !apiKey) {
      return res.status(400).json({ error: 'Brevo API Key is required.' });
    }
    if ((mode === 'smtp' || mode === 'both') && (!smtpUser || !smtpPass)) {
      return res.status(400).json({ error: 'Brevo SMTP Login and SMTP Key are required.' });
    }

    if (body.verifyLive !== false) {
      const check = await verifyBrevoCredentials({
        mode,
        apiKey,
        smtpHost,
        smtpPort,
        smtpUser,
        smtpPass,
        senderEmail: parsedSender.email,
      });
      if (!check.ok) {
        return res.status(400).json({ error: check.note });
      }
      testNote = check.note;
    } else {
      testStatus = 'Unverified';
      testNote = `Brevo ${mode.toUpperCase()} credentials saved (unverified). Use Test anytime to validate with Brevo.`;
    }

    configToStore = {
      label,
      mode,
      apiKey,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      senderEmail: parsedSender.email,
      senderName: parsedSender.name,
      endpointOrSender: `${parsedSender.name} <${parsedSender.email}>`,
    };
    secretForPreview = apiKey || smtpPass;
    endpointOrTarget = `${mode.toUpperCase()} · ${parsedSender.email}`;
  } else if (provider === 'RichAutomate') {
    const apiKey = String(body.apiKey || '').trim();
    const senderId = String(body.senderId || body.endpointOrSender || '').trim();
    if (apiKey.length < 4) {
      return res.status(400).json({ error: 'RichAutomate API Key is required.' });
    }
    let baseUrl = DEFAULT_RICHAUTOMATE_BASE_URL;
    try {
      baseUrl = normalizeSafeHttpsUrl(body.baseUrl, DEFAULT_RICHAUTOMATE_BASE_URL);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid RichAutomate Base Endpoint URL.' });
    }
    configToStore = {
      label,
      apiKey,
      senderId,
      baseUrl,
      endpointOrSender: senderId || baseUrl,
    };
    secretForPreview = apiKey;
    endpointOrTarget = senderId ? `${senderId} · ${baseUrl}` : baseUrl;
    testNote = 'RichAutomate API credentials encrypted and ready (primary for first 90 free messages).';
  } else if (provider === 'FamGateway') {
    const apiKey = String(body.apiKey || '').trim();
    const famId = String(body.famId || body.endpointOrSender || '').trim();
    const merchantVpa = String(body.merchantVpa || DEFAULT_FAMGATEWAY_VPA).trim();
    const webhookSecret = String(body.webhookSecret || '').trim();
    if (apiKey.length < 4 && !isRealMerchantVpa(merchantVpa)) {
      return res.status(400).json({ error: 'Enter your FamGateway API Key or a valid Merchant UPI VPA (e.g. name@okaxis).' });
    }
    if (merchantVpa && !isRealMerchantVpa(merchantVpa)) {
      return res.status(400).json({ error: 'Enter a real Merchant UPI VPA (e.g. yourname@okaxis), not a placeholder VPA.' });
    }
    let baseUrl = DEFAULT_FAMGATEWAY_BASE_URL;
    try {
      baseUrl = normalizeSafeHttpsUrl(body.baseUrl, DEFAULT_FAMGATEWAY_BASE_URL);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'FamGateway Base URL must be a valid HTTPS URL.' });
    }
    if (apiKey && body.verifyLive !== false) {
      const check = await testFamGatewayConnection({ apiKey, famId, baseUrl });
      if (!check.ok) {
        return res.status(400).json({
          error: check.note || 'FamGateway live connectivity verification failed.',
          code: 'FAMGATEWAY_VERIFICATION_FAILED',
          canSaveUnverified: true,
        });
      }
      testNote = check.note;
    } else if (!apiKey && isRealMerchantVpa(merchantVpa)) {
      testNote = `Direct Merchant UPI QR configured for ${merchantVpa}.`;
    } else {
      testStatus = 'Unverified';
      testNote = 'FamGateway UPI credentials encrypted and saved (unverified). Use Test anytime to verify gateway reachability.';
    }
    configToStore = {
      label,
      apiKey,
      famId,
      merchantVpa,
      webhookSecret,
      baseUrl,
      endpointOrSender: famId || merchantVpa,
    };
    secretForPreview = apiKey || merchantVpa;
    endpointOrTarget = [famId, merchantVpa || baseUrl].filter(Boolean).join(' · ');
  } else if (provider === 'Railway') {
    const apiToken = String(body.apiToken || body.apiKey || '').trim();
    const projectId = String(body.projectId || '').trim();
    const environmentId = String(body.environmentId || '').trim();
    const serviceId = String(body.serviceId || body.endpointOrSender || '').trim();
    if (!apiToken || !projectId || !environmentId) {
      return res.status(400).json({ error: 'Railway API Token, Project ID, and Environment ID are required.' });
    }
    if (body.verifyLive !== false) {
      const check = await testRailwayConnection({ apiToken, projectId, environmentId, serviceId });
      if (!check.ok) {
        return res.status(400).json({
          error: check.note || 'Railway GraphQL verification failed.',
          code: 'RAILWAY_VERIFICATION_FAILED',
          canSaveUnverified: true,
        });
      }
      testNote = check.note;
    } else {
      testStatus = 'Unverified';
      testNote = 'Railway credentials encrypted and saved (unverified). Use Test anytime to verify project access.';
    }
    configToStore = {
      label,
      apiToken,
      projectId,
      environmentId,
      serviceId,
      endpointOrSender: serviceId || projectId,
    };
    secretForPreview = apiToken;
    endpointOrTarget = `Proj ${projectId.slice(0, 8)}… · Env ${environmentId.slice(0, 8)}…`;
  } else if (provider === 'Netlify') {
    const authToken = String(body.authToken || body.apiKey || body.apiToken || '').trim();
    const siteId = String(body.siteId || body.endpointOrSender || '').trim();
    const accountId = String(body.accountId || '').trim();
    if (!authToken || !siteId) {
      return res.status(400).json({ error: 'Netlify Personal Access Token and Site ID are required.' });
    }
    if (body.verifyLive !== false) {
      const check = await testNetlifyConnection({ authToken, siteId });
      if (!check.ok) {
        return res.status(400).json({
          error: check.note || 'Netlify site verification failed.',
          code: 'NETLIFY_VERIFICATION_FAILED',
          canSaveUnverified: true,
        });
      }
      testNote = check.note;
    } else {
      testStatus = 'Unverified';
      testNote = 'Netlify API credentials encrypted and saved (unverified). Use Test anytime to verify site access.';
    }
    configToStore = {
      label,
      authToken,
      siteId,
      accountId,
      endpointOrSender: siteId,
    };
    secretForPreview = authToken;
    endpointOrTarget = `Site ${siteId}`;
  } else {
    const apiKey = String(body.apiKey || '').trim();
    const endpointOrSender = String(body.endpointOrSender || '').trim();
    if (apiKey.length < 4 && endpointOrSender.length < 4) {
      return res.status(400).json({ error: `Enter valid ${provider} API key or endpoint credentials.` });
    }
    configToStore = {
      label,
      apiKey,
      endpointOrSender,
    };
    secretForPreview = apiKey || endpointOrSender;
    endpointOrTarget = endpointOrSender || label;
  }

  // Validate assignment scope (all providers except Razorpay, FamGateway, Railway, Netlify)
  let assignmentScope = 'global';
  let assignedFirmId = '';
  let assignedFirmName = '';
  if (isProviderAssignable(provider)) {
    const requestedScope = String(body.assignmentScope || 'free_trial').trim();
    if (requestedScope === 'firm') {
      assignedFirmId = String(body.assignedFirmId || '').trim();
      if (!assignedFirmId) {
        return res.status(400).json({ error: 'Select a specific paid firm when assigning a firm-specific API key.' });
      }
      const targetFirm = db
        .prepare("SELECT id, name, plan_code FROM firms WHERE id = ? AND COALESCE(plan_code, 'free_trial') != 'free_trial'")
        .get(assignedFirmId) as { id: string; name: string; plan_code: string } | undefined;
      if (!targetFirm) {
        return res.status(400).json({ error: 'Selected firm must have an active paid subscription.' });
      }
      assignmentScope = 'firm';
      assignedFirmName = targetFirm.name;
    } else {
      assignmentScope = 'free_trial';
      assignedFirmId = '';
    }
  }

  const keyId = uid('ikey');
  const encrypted = encryptSensitive(JSON.stringify(configToStore));
  const existingCount = (
    db
      .prepare(
        `SELECT COUNT(*) as cnt FROM integration_keys
         WHERE provider = ? AND COALESCE(assignment_scope, 'free_trial') = ? AND COALESCE(assigned_firm_id, '') = ?`
      )
      .get(provider, assignmentScope, assignedFirmId) as {
      cnt: number;
    }
  ).cnt;
  const shouldActivate = setActive || existingCount === 0;

  db.transaction(() => {
    if (shouldActivate) {
      db.prepare(
        `UPDATE integration_keys
         SET is_active = 0
         WHERE provider = ? AND COALESCE(assignment_scope, 'free_trial') = ? AND COALESCE(assigned_firm_id, '') = ?`
      ).run(provider, assignmentScope, assignedFirmId);
    }
    db.prepare(
      `INSERT INTO integration_keys (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, capacity_mb, used_bytes, assignment_scope, assigned_firm_id, last_tested_at, last_error, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, datetime('now'), '', ?)`
    ).run(
      keyId,
      firmId,
      provider,
      label,
      maskSecret(secretForPreview),
      endpointOrTarget,
      encrypted,
      shouldActivate ? 1 : 0,
      testStatus,
      capacityMb,
      assignmentScope,
      assignedFirmId,
      req.auth!.fullName
    );
    if (provider === 'FamGateway') {
      db.prepare(
        "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('famgateway_saved_at', datetime('now'), datetime('now'))"
      ).run();
    }
    syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  })();

  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Added Integration API Key', 'Integration', keyId, `${provider} · ${label} (${assignmentScope === 'firm' ? assignedFirmName : assignmentScope})`);
  const persistence = await syncAllPlatformPersistence(`integration_key_added:${provider}`);
  return res.status(201).json({
    id: keyId,
    provider,
    label,
    key_preview: maskSecret(secretForPreview),
    endpoint_or_target: endpointOrTarget,
    capacity_mb: capacityMb,
    used_bytes: 0,
    assignment_scope: assignmentScope,
    assigned_firm_id: assignedFirmId,
    assigned_firm_name: assignedFirmName,
    is_active: shouldActivate ? 1 : 0,
    status: testStatus,
    note: testNote,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

router.put('/integrations/:provider/keys/:keyId/assign', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  if (!isProviderAssignable(provider)) {
    return res.status(400).json({ error: `${provider} uses global billing credentials and cannot be assigned per firm.` });
  }

  const keyRow = db
    .prepare('SELECT id, label FROM integration_keys WHERE id = ? AND provider = ?')
    .get(req.params.keyId, provider) as { id: string; label: string } | undefined;
  if (!keyRow) return res.status(404).json({ error: 'API key entry not found' });

  const requestedScope = String(req.body?.assignmentScope || 'free_trial').trim();
  let assignmentScope = 'free_trial';
  let assignedFirmId = '';
  let assignedFirmName = '';

  if (requestedScope === 'firm') {
    assignedFirmId = String(req.body?.assignedFirmId || '').trim();
    if (!assignedFirmId) {
      return res.status(400).json({ error: 'Select a specific paid firm to assign this key.' });
    }
    const targetFirm = db
      .prepare("SELECT id, name, plan_code FROM firms WHERE id = ? AND COALESCE(plan_code, 'free_trial') != 'free_trial'")
      .get(assignedFirmId) as { id: string; name: string; plan_code: string } | undefined;
    if (!targetFirm) {
      return res.status(400).json({ error: 'Selected firm must be an active paid firm.' });
    }
    assignmentScope = 'firm';
    assignedFirmName = targetFirm.name;
  }

  db.prepare(
    `UPDATE integration_keys
     SET assignment_scope = ?, assigned_firm_id = ?
     WHERE id = ?`
  ).run(assignmentScope, assignedFirmId, keyRow.id);

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Assigned Integration Key',
    'Integration',
    keyRow.id,
    `${provider} · ${keyRow.label} → ${assignmentScope === 'firm' ? assignedFirmName : 'Common Free Trial Pool'}`
  );

  const persistence = await syncAllPlatformPersistence(`integration_key_assigned:${provider}`);

  return res.json({
    ok: true,
    assignment_scope: assignmentScope,
    assigned_firm_id: assignedFirmId,
    assigned_firm_name: assignedFirmName,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

router.put('/integrations/:provider/keys/:keyId/activate', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  const keyRow = db
    .prepare(
      `SELECT id, label, COALESCE(assignment_scope, 'free_trial') as assignment_scope, COALESCE(assigned_firm_id, '') as assigned_firm_id
       FROM integration_keys WHERE id = ? AND provider = ?`
    )
    .get(req.params.keyId, provider) as any;
  if (!keyRow) return res.status(404).json({ error: 'API key entry not found' });

  db.transaction(() => {
    db.prepare(
      `UPDATE integration_keys
       SET is_active = 0
       WHERE provider = ? AND COALESCE(assignment_scope, 'free_trial') = ? AND COALESCE(assigned_firm_id, '') = ?`
    ).run(provider, keyRow.assignment_scope, keyRow.assigned_firm_id);
    db.prepare("UPDATE integration_keys SET is_active = 1, status = 'Connected', last_error = '' WHERE id = ?").run(keyRow.id);
    syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  })();

  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Activated Integration Key', 'Integration', keyRow.id, `${provider} → ${keyRow.label}`);
  const persistence = await syncAllPlatformPersistence(`integration_key_activated:${provider}`);
  return res.json({
    ok: true,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

router.post('/integrations/:provider/keys/:keyId/test', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  const keyRow = db
    .prepare('SELECT * FROM integration_keys WHERE id = ? AND provider = ?')
    .get(req.params.keyId, provider) as any;
  if (!keyRow) return res.status(404).json({ error: 'API key entry not found' });

  const decrypted = decryptSensitive(keyRow.config_enc);
  if (!decrypted) {
    return res.status(400).json({
      error: 'Stored API key cannot be decrypted with the current server encryption key. Please re-add or re-save this key once.',
      code: 'KEY_NEEDS_REENCRYPT',
    });
  }
  const cfg = JSON.parse(decrypted || '{}');
  if (provider === 'TrigisAPI' || provider === 'Cloudflare R2') {
    const test = await testS3StorageConnection({
      provider,
      accountId: cfg.accountId || '',
      accessKeyId: cfg.accessKeyId || '',
      secretAccessKey: cfg.secretAccessKey || '',
      bucket: cfg.bucket || '',
      endpoint: cfg.endpoint || (provider === 'TrigisAPI' ? DEFAULT_TRIGIS_ENDPOINT : ''),
      region: cfg.region || 'auto',
      addressingStyle: cfg.addressingStyle || 'auto',
    });
    if (!test.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        test.error || 'Connection failed',
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence(`integration_key_test_error:${provider}`).catch(() => null);
      return res.status(400).json({ error: test.error || `${provider} connection test failed` });
    }
    const updatedEnc = test.addressingStyle && test.addressingStyle !== cfg.addressingStyle
      ? encryptSensitive(JSON.stringify({ ...cfg, addressingStyle: test.addressingStyle }))
      : keyRow.config_enc;
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now'), config_enc = ? WHERE id = ?").run(
      updatedEnc,
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence(`integration_key_tested:${provider}`);
    return res.json({
      ok: true,
      note: test.note || `${provider} bucket verified.`,
      addressingStyle: test.addressingStyle,
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  if (provider === 'Brevo Email') {
    const modeRaw = String(cfg.mode || '').trim().toLowerCase();
    const mode: BrevoMode =
      modeRaw === 'api' || modeRaw === 'smtp' || modeRaw === 'both'
        ? (modeRaw as BrevoMode)
        : cfg.apiKey && cfg.smtpPass
          ? 'both'
          : cfg.smtpPass
            ? 'smtp'
            : 'api';
    const check = await verifyBrevoCredentials({
      mode,
      apiKey: cfg.apiKey || '',
      smtpHost: cfg.smtpHost || DEFAULT_BREVO_SMTP_HOST,
      smtpPort: Number(cfg.smtpPort || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT,
      smtpUser: cfg.smtpUser || '',
      smtpPass: cfg.smtpPass || '',
      senderEmail: cfg.senderEmail || cfg.endpointOrSender || '',
    });
    if (!check.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        check.note,
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence('integration_key_test_error:Brevo Email').catch(() => null);
      return res.status(400).json({ error: check.note });
    }
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence('integration_key_tested:Brevo Email');
    return res.json({
      ok: true,
      note: check.note,
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  if (provider === 'Cloudflare D1') {
    const d1Cfg = {
      id: keyRow.id,
      label: cfg.label || keyRow.label,
      accountId: cfg.accountId || '',
      databaseId: cfg.databaseId || '',
      apiToken: cfg.apiToken || '',
      capacityMb: Number(keyRow.capacity_mb || cfg.capacityMb || 500),
    };
    const test = await testCloudflareD1Connection(d1Cfg);
    if (!test.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        test.error || 'Cloudflare D1 test failed',
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence('integration_key_test_error:Cloudflare D1').catch(() => null);
      return res.status(400).json({ error: test.error || 'Cloudflare D1 connection test failed' });
    }
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence('integration_key_tested:Cloudflare D1');
    return res.json({
      ok: true,
      note: test.note || 'Cloudflare D1 verified.',
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  if (provider === 'FamGateway') {
    const check = await testFamGatewayConnection({
      apiKey: cfg.apiKey || '',
      famId: cfg.famId || cfg.endpointOrSender || '',
      baseUrl: cfg.baseUrl || DEFAULT_FAMGATEWAY_BASE_URL,
    });
    if (!check.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        check.note,
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence('integration_key_test_error:FamGateway').catch(() => null);
      return res.status(400).json({ error: check.note });
    }
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence('integration_key_tested:FamGateway');
    return res.json({
      ok: true,
      note: check.note,
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  if (provider === 'Railway') {
    const check = await testRailwayConnection({
      apiToken: cfg.apiToken || cfg.apiKey || '',
      projectId: cfg.projectId || '',
      environmentId: cfg.environmentId || '',
      serviceId: cfg.serviceId || '',
    });
    if (!check.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        check.note,
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence('integration_key_test_error:Railway').catch(() => null);
      return res.status(400).json({ error: check.note });
    }
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence('integration_key_tested:Railway');
    return res.json({
      ok: true,
      note: check.note,
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  if (provider === 'Netlify') {
    const check = await testNetlifyConnection({
      authToken: cfg.authToken || cfg.apiKey || cfg.apiToken || '',
      siteId: cfg.siteId || cfg.endpointOrSender || '',
    });
    if (!check.ok) {
      db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
        check.note,
        keyRow.id
      );
      if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
      await syncAllPlatformPersistence('integration_key_test_error:Netlify').catch(() => null);
      return res.status(400).json({ error: check.note });
    }
    db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
      keyRow.id
    );
    if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    const persistence = await syncAllPlatformPersistence('integration_key_tested:Netlify');
    return res.json({
      ok: true,
      note: check.note,
      persistedToCloud: persistence.persistedToCloud,
      warning: persistence.warning,
    });
  }

  db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
    keyRow.id
  );
  if (keyRow.is_active) syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  const persistence = await syncAllPlatformPersistence(`integration_key_tested:${provider}`);
  return res.json({
    ok: true,
    note: `${provider} key configuration verified.`,
    persistedToCloud: persistence.persistedToCloud,
    warning: persistence.warning,
  });
});

router.post('/integrations/TrigisAPI/sync-db', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const result = await syncFirmDatabaseToTrigis(req.auth!.firmId);
    logActivity(
      req.auth!.firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Synced Database Snapshot',
      'Integration',
      'TrigisAPI',
      `${result.provider} · ${result.storageKey} (${result.bytes} bytes)`
    );
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 500);
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || 'Database snapshot sync failed',
      code: err?.code || undefined,
    });
  }
});

router.delete('/integrations/:provider/keys/:keyId', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  const keyRow = db
    .prepare('SELECT id, is_active FROM integration_keys WHERE id = ? AND provider = ?')
    .get(req.params.keyId, provider) as { id: string; is_active: number } | undefined;
  if (!keyRow) return res.status(404).json({ error: 'API key entry not found' });

  db.transaction(() => {
    db.prepare('DELETE FROM integration_keys WHERE id = ?').run(keyRow.id);
    recordDeletedIntegrationKeyId(keyRow.id);
    if (keyRow.is_active) {
      const nextKey = db
        .prepare("SELECT id FROM integration_keys WHERE provider = ? AND status != 'Full' ORDER BY created_at ASC LIMIT 1")
        .get(provider) as { id: string } | undefined;
      if (nextKey) {
        db.prepare('UPDATE integration_keys SET is_active = 1 WHERE id = ?').run(nextKey.id);
      }
    }
    syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  })();

  const persistence = await syncAllPlatformPersistence(`integration_key_deleted:${provider}`);
  return res.json({
    ok: true,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

router.post('/integrations/:provider/connect', requireAuth, requireSuperAdmin, async (req, res) => {
  const firmId = resolveValidPlatformFirmId(req.auth!.firmId);
  const provider = decodeURIComponent(req.params.provider);
  const config = req.body || {};

  if (provider === 'TrigisAPI' || provider === 'Cloudflare R2') {
    let safeEndpoint = DEFAULT_TRIGIS_ENDPOINT;
    const accountId = String(config.accountId || '').trim();
    try {
      safeEndpoint =
        provider === 'Cloudflare R2'
          ? buildCloudflareR2Endpoint(accountId, config.endpoint)
          : normalizeSafeS3Endpoint(config.endpoint, DEFAULT_TRIGIS_ENDPOINT);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || `Invalid ${provider} endpoint URL.` });
    }
    const capacityMb = Math.max(0, Math.round(Number(config.capacityMb || 0)));
    const s3Cfg: S3StorageConfig = {
      provider,
      accountId,
      accessKeyId: String(config.accessKeyId || '').trim(),
      secretAccessKey: String(config.secretAccessKey || '').trim(),
      bucket: String(config.bucket || '').trim(),
      endpoint: safeEndpoint,
      region: String(config.region || 'auto').trim() || 'auto',
      capacityMb,
      label: String(config.label || `Primary ${provider} Key`).trim(),
    };
    if (!s3Cfg.accessKeyId || !s3Cfg.secretAccessKey || !s3Cfg.bucket) {
      return res.status(400).json({ error: `${provider} Access Key ID, Secret Access Key, and Bucket name are required.` });
    }
    if (config.verifyLive !== false) {
      const test = await testS3StorageConnection(s3Cfg);
      if (!test.ok) {
        db.prepare("UPDATE integrations SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE firm_id = ? AND provider = ?").run(
          test.error || 'Connection test failed',
          firmId,
          provider
        );
        return res.status(400).json({ error: test.error || `${provider} connection failed.` });
      }
    }
    const enc = encryptSensitive(JSON.stringify(s3Cfg));
    const keyId = uid('ikey');
    db.transaction(() => {
      db.prepare('UPDATE integration_keys SET is_active = 0 WHERE provider = ?').run(provider);
      db.prepare(
        `INSERT INTO integration_keys (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, capacity_mb, used_bytes, last_tested_at, last_error, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'Connected', ?, 0, datetime('now'), '', ?)`
      ).run(
        keyId,
        firmId,
        provider,
        s3Cfg.label || 'Primary Key',
        maskSecret(s3Cfg.accessKeyId),
        `${s3Cfg.bucket} · ${safeEndpoint}`,
        enc,
        capacityMb,
        req.auth!.fullName
      );
      syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
    })();
    const persistence = await syncAllPlatformPersistence(`integration_connected:${provider}`);
    return res.json({
      ok: true,
      status: 'Connected',
      keyId,
      persistedToCloud: persistence.persistedToCloud,
      vaultSynced: persistence.vaultSynced,
      cloudTarget: persistence.cloudTarget,
      bootstrappedInEnv: persistence.bootstrappedInEnv,
      warning: persistence.warning,
    });
  }

  const hasAnySecret = Object.values(config).some((v) => String(v || '').trim().length > 3);
  if (!hasAnySecret) {
    return res.status(400).json({ error: `Enter valid ${provider} API credentials to establish a verified connection.` });
  }

  const enc = encryptSensitive(JSON.stringify(config));
  const keyId = uid('ikey');
  const label = String(config.label || 'Primary Key').trim();
  const preview = maskSecret(String(config.apiKey || config.endpointOrSender || 'key'));
  const target = String(config.endpointOrSender || label);
  db.transaction(() => {
    db.prepare('UPDATE integration_keys SET is_active = 0 WHERE provider = ?').run(provider);
    db.prepare(
      `INSERT INTO integration_keys (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, last_tested_at, last_error, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'Connected', datetime('now'), '', ?)`
    ).run(keyId, firmId, provider, label, preview, target, enc, req.auth!.fullName);
    syncProviderRowFromKeys(firmId, provider, req.auth!.fullName);
  })();
  const persistence = await syncAllPlatformPersistence(`integration_connected:${provider}`);
  return res.json({
    ok: true,
    status: 'Connected',
    keyId,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

router.post('/integrations/:provider/disconnect', requireAuth, requireSuperAdmin, async (req, res) => {
  const provider = decodeURIComponent(req.params.provider);
  db.transaction(() => {
    // Disconnecting only deactivates runtime usage; saved API keys stay permanent until explicitly deleted.
    db.prepare('UPDATE integration_keys SET is_active = 0 WHERE provider = ?').run(provider);
    db.prepare("UPDATE integrations SET status = 'Not connected', config_enc = '', last_error = '' WHERE provider = ?").run(
      provider
    );
  })();
  const persistence = await syncAllPlatformPersistence(`integration_disconnected:${provider}`);
  return res.json({
    ok: true,
    persistedToCloud: persistence.persistedToCloud,
    vaultSynced: persistence.vaultSynced,
    cloudTarget: persistence.cloudTarget,
    bootstrappedInEnv: persistence.bootstrappedInEnv,
    warning: persistence.warning,
  });
});

// FamGateway UPI Payment Gateway & Subscription Billing (Firm Admin + Super Admin — Unified Cloud DB + Env Vars)
function isFamGatewayConfigured(): boolean {
  return resolveFamGatewayConfig().configured;
}

function getFamGatewayBaseUrl(): string {
  return resolveFamGatewayConfig().baseUrl;
}

function sanitizeGatewayHttpUrl(raw: unknown, baseUrl?: string, allowDataImage = false): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(str)) {
    return str;
  }
  try {
    const parsed = baseUrl ? new URL(str, baseUrl) : new URL(str);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    // ignore invalid/non-http URLs
  }
  return '';
}

function extractVpaFromUpiIntent(upiUri: string): string {
  const m = String(upiUri || '').match(/[?&]pa=([^&]+)/i);
  if (!m?.[1]) return '';
  try {
    return decodeURIComponent(m[1]).trim();
  } catch {
    return m[1].replace(/%40/gi, '@').trim();
  }
}

function activateFirmSubscriptionForTx(txRow: any, paymentId: string) {
  const txn = db.transaction(() => {
    const current = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(txRow.id) as any;
    if (!current || current.status === 'Paid') return;

    db.prepare("UPDATE payment_transactions SET payment_id = ?, status = 'Paid', paid_at = datetime('now') WHERE id = ? AND status != 'Paid'").run(
      paymentId || `fg_pay_${Date.now()}`,
      current.id
    );

    const plan = PLANS.find((p) => p.code === current.plan_code);
    if (plan) {
      const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      db.prepare('UPDATE firms SET plan_code = ?, trial_ends_at = ?, storage_quota_mb = MAX(storage_quota_mb, ?) WHERE id = ?').run(
        plan.code,
        nextYear,
        plan.storageMb,
        current.firm_id
      );
    }

    const extraGb = Number(current.extra_storage_gb || 0);
    if (extraGb > 0) {
      db.prepare('UPDATE firms SET storage_quota_mb = storage_quota_mb + ? WHERE id = ?').run(extraGb * 1024, current.firm_id);
    }
  });
  txn();
}

async function queryFamGatewayRemoteStatus(gatewayOrderId: string): Promise<{ paid: boolean; paymentId?: string; rawStatus?: string }> {
  const fgCfg = resolveFamGatewayConfig();
  if (!fgCfg.configured || !gatewayOrderId) {
    return { paid: false };
  }
  const headers: Record<string, string> = {
    'x-api-key': fgCfg.apiKey,
    Authorization: `Bearer ${fgCfg.apiKey}`,
    Accept: 'application/json',
  };
  if (fgCfg.famId) {
    headers['x-fam-id'] = fgCfg.famId;
  }

  let resp = await fetch(`${fgCfg.baseUrl}/api/verify-order.php?order_id=${encodeURIComponent(gatewayOrderId)}`, {
    method: 'GET',
    headers,
  });
  let ct = String(resp.headers.get('content-type') || '').toLowerCase();
  if ((ct.includes('text/html') || ((resp.status === 404 || resp.status === 405) && !ct.includes('application/json'))) && fgCfg.famId) {
    resp = await fetch(`${fgCfg.baseUrl}/api/v1/payments/status/${encodeURIComponent(gatewayOrderId)}`, {
      method: 'GET',
      headers,
    });
    ct = String(resp.headers.get('content-type') || '').toLowerCase();
  }
  if (!resp.ok || ct.includes('text/html')) {
    return { paid: false };
  }
  const body = (await resp.json().catch(() => ({}))) as any;
  const st = String(body?.status || body?.data?.status || '').toUpperCase();
  const paid = ['PAID', 'SUCCESS', 'COMPLETED', 'SETTLED'].includes(st);
  const paymentId = String(body?.utr || body?.payment_id || body?.transaction_id || body?.data?.utr || body?.data?.transaction_id || '');
  return { paid, paymentId, rawStatus: st };
}

router.get('/billing', requireAuth, requireBillingAdmin, (req, res) => {
  const firm = db.prepare('SELECT id, name, plan_code, trial_ends_at, storage_quota_mb FROM firms WHERE id = ?').get(req.auth!.firmId);
  const transactions = db
    .prepare('SELECT * FROM payment_transactions WHERE firm_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.auth!.firmId);
  return res.json({
    firm,
    plans: PLANS,
    transactions,
    famGatewayConfigured: isFamGatewayConfigured(),
  });
});

router.post('/billing/famgateway/create-order', requireAuth, requireBillingAdmin, async (req, res) => {
  const { planCode, extraStorageGb = 0 } = req.body || {};
  const extraGb = Math.max(0, Math.min(100, Math.floor(Number(extraStorageGb) || 0)));
  const plan = planCode ? PLANS.find((p) => p.code === String(planCode)) : undefined;
  if (planCode && !plan) {
    return res.status(400).json({ error: 'Selected plan was not found' });
  }
  const amountInr = (plan ? plan.priceInr : 0) + extraGb * 59;
  if (amountInr <= 0) {
    return res.status(400).json({ error: 'Select a valid plan or storage pack' });
  }

  const fgCfg = resolveFamGatewayConfig();
  const firm = db.prepare('SELECT id, name FROM firms WHERE id = ?').get(req.auth!.firmId) as any;
  const payerRow = db.prepare('SELECT mobile FROM users WHERE id = ?').get(req.auth!.userId) as { mobile?: string } | undefined;
  const orderId = `fg_ord_${uid('')}`;
  const planLabel = plan ? `${plan.name} (1 Year)` : `+${extraGb} GB Cloud Vault`;
  const purpose = `EASYFIRMS ${planLabel} ${firm?.name || 'Practice'}`.slice(0, 60);
  const configuredVpa = isRealMerchantVpa(fgCfg.merchantVpa) ? fgCfg.merchantVpa : '';
  const directP2pIntent = configuredVpa
    ? buildP2PUpiIntentUri({
        vpa: configuredVpa,
        payeeName: 'EASYFIRMS',
        amountInr,
        note: plan ? `EASYFIRMS ${plan.name}` : `EASYFIRMS ${extraGb}GB Vault`,
      })
    : '';

  let gatewayOrderId = orderId;
  let checkoutUrl = '';
  let qrImageUrl = '';
  let upiIntentUrl = directP2pIntent;
  let merchantVpa = configuredVpa;
  let payableAmountInr = amountInr;
  const live = fgCfg.configured;

  if (live) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-api-key': fgCfg.apiKey,
        Authorization: `Bearer ${fgCfg.apiKey}`,
      };
      if (fgCfg.famId) {
        headers['x-fam-id'] = fgCfg.famId;
      }

      // Call canonical FamGateway REST endpoint (/api/create-order) first; only fall back to /api/v1/payments/create if 404/405/HTML
      let fgResp = await fetch(`${fgCfg.baseUrl}/api/create-order`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          api_key: fgCfg.apiKey,
          amount: amountInr,
          order_id: orderId,
          customer_name: req.auth!.fullName,
          customer_email: req.auth!.email,
          customer_phone: payerRow?.mobile || undefined,
        }),
      });
      let ct = String(fgResp.headers.get('content-type') || '').toLowerCase();

      if ((ct.includes('text/html') || ((fgResp.status === 404 || fgResp.status === 405) && !ct.includes('application/json'))) && fgCfg.famId) {
        fgResp = await fetch(`${fgCfg.baseUrl}/api/v1/payments/create`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            amount: amountInr * 100,
            currency: 'INR',
            purpose,
            idempotencyKey: orderId,
            customer_name: req.auth!.fullName,
            customer_email: req.auth!.email,
          }),
        });
        ct = String(fgResp.headers.get('content-type') || '').toLowerCase();
      }

      if (ct.includes('text/html')) {
        return res.status(502).json({
          error: `FamGateway at ${fgCfg.baseUrl} returned an HTML page instead of a JSON order response. Verify your Base URL and API Key in Super Admin → Integrations.`,
        });
      }

      const fgJson = (await fgResp.json().catch(() => null)) as any;
      const statusLower = String(fgJson?.status || '').toLowerCase();
      if (!fgResp.ok || !fgJson || statusLower === 'error' || statusLower === 'unauthorized' || statusLower === 'failed') {
        return res.status(502).json({
          error: fgJson?.error || fgJson?.message || `FamGateway order creation failed (HTTP ${fgResp.status})`,
        });
      }

      const dataObj = fgJson?.data && typeof fgJson.data === 'object' ? fgJson.data : fgJson;
      gatewayOrderId = String(dataObj?.order_id || dataObj?.orderId || fgJson?.order_id || fgJson?.orderId || orderId);
      checkoutUrl = sanitizeGatewayHttpUrl(
        dataObj?.checkout_url || dataObj?.checkoutUrl || fgJson?.checkout_url || fgJson?.checkoutUrl,
        fgCfg.baseUrl
      );
      qrImageUrl = sanitizeGatewayHttpUrl(
        dataObj?.qr_url || dataObj?.qrImageUrl || fgJson?.qr_url || fgJson?.qrImageUrl,
        fgCfg.baseUrl,
        true
      );

      const apiPayable = Number(dataObj?.payable_amount || fgJson?.payable_amount || 0);
      if (Number.isFinite(apiPayable) && apiPayable > 0) {
        payableAmountInr = apiPayable;
      }

      const rawQr = String(
        dataObj?.upi_intent ||
          dataObj?.upiIntent ||
          dataObj?.qrPayload ||
          dataObj?.intent_url ||
          fgJson?.qrPayload ||
          fgJson?.upi_intent ||
          fgJson?.upiIntent ||
          fgJson?.intent_url ||
          ''
      ).trim();

      const intentPa = /^upi:\/\/pay/i.test(rawQr) ? extractVpaFromUpiIntent(rawQr) : '';
      const apiUpiId = String(dataObj?.upi_id || fgJson?.upi_id || intentPa || '').trim();
      if (isRealMerchantVpa(apiUpiId)) {
        merchantVpa = apiUpiId;
      }

      if (/^upi:\/\/pay/i.test(rawQr)) {
        upiIntentUrl = normalizeUpiIntentForQr(rawQr);
      } else if (merchantVpa) {
        upiIntentUrl = buildP2PUpiIntentUri({
          vpa: merchantVpa,
          payeeName: 'EASYFIRMS',
          amountInr: payableAmountInr,
          note: plan ? `EASYFIRMS ${plan.name}` : `EASYFIRMS ${extraGb}GB Vault`,
        });
      }
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to connect to FamGateway' });
    }
  }

  db.prepare(
    `INSERT INTO payment_transactions
      (id, firm_id, order_id, plan_code, amount_inr, status, gateway, gateway_order_id, checkout_url, upi_intent_url, extra_storage_gb)
     VALUES (?, ?, ?, ?, ?, 'Created', 'FamGateway', ?, ?, ?, ?)`
  ).run(
    uid('pay'),
    req.auth!.firmId,
    orderId,
    plan ? plan.code : `storage_${extraGb}gb`,
    payableAmountInr,
    gatewayOrderId,
    checkoutUrl,
    upiIntentUrl,
    extraGb
  );

  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'FamGateway order created', 'billing', orderId, `${planLabel} ₹${payableAmountInr}`);

  return res.json({
    orderId,
    gatewayOrderId,
    amountInr: payableAmountInr,
    baseAmountInr: amountInr,
    amountPaise: Math.round(payableAmountInr * 100),
    currency: 'INR',
    planCode: plan ? plan.code : '',
    planName: planLabel,
    extraStorageGb: extraGb,
    checkoutUrl,
    qrImageUrl,
    upiIntentUrl,
    merchantVpa,
    directVpaMode: !live && Boolean(configuredVpa),
    sandbox: !live && !configuredVpa,
  });
});

router.get('/billing/famgateway/status/:orderId', requireAuth, requireBillingAdmin, async (req, res) => {
  const orderId = String(req.params.orderId || '').trim();
  const txRow = db
    .prepare('SELECT * FROM payment_transactions WHERE order_id = ? AND firm_id = ?')
    .get(orderId, req.auth!.firmId) as any;
  if (!txRow) return res.status(404).json({ error: 'Order not found' });

  if (txRow.status !== 'Paid' && isFamGatewayConfigured() && txRow.gateway_order_id) {
    try {
      const remote = await queryFamGatewayRemoteStatus(txRow.gateway_order_id);
      if (remote.paid) {
        activateFirmSubscriptionForTx(txRow, remote.paymentId || `fg_${Date.now()}`);
      }
    } catch {
      // Keep current status on transient poll failure
    }
  }

  const latest = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(txRow.id) as any;
  return res.json({
    orderId: latest.order_id,
    gatewayOrderId: latest.gateway_order_id,
    status: latest.status,
    paymentId: latest.payment_id,
    planCode: latest.plan_code,
    amountInr: latest.amount_inr,
    paidAt: latest.paid_at,
  });
});

router.post('/billing/famgateway/verify', requireAuth, requireBillingAdmin, async (req, res) => {
  const { orderId, utr } = req.body || {};
  const txRow = db
    .prepare('SELECT * FROM payment_transactions WHERE order_id = ? AND firm_id = ?')
    .get(String(orderId || '').trim(), req.auth!.firmId) as any;
  if (!txRow) return res.status(404).json({ error: 'Order not found' });

  if (txRow.status === 'Paid') {
    return res.json({ ok: true, status: 'Paid', orderId: txRow.order_id, paymentId: txRow.payment_id });
  }

  if (isFamGatewayConfigured()) {
    try {
      const remote = await queryFamGatewayRemoteStatus(txRow.gateway_order_id || txRow.order_id);
      if (!remote.paid) {
        return res.status(402).json({ error: 'UPI payment not yet confirmed by FamGateway. Complete UPI payment and try again.' });
      }
      const payId = remote.paymentId || String(utr || `fg_live_${Date.now()}`);
      activateFirmSubscriptionForTx(txRow, payId);
      logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'FamGateway payment verified', 'billing', txRow.order_id, `INR ${txRow.amount_inr}`);
      return res.json({ ok: true, status: 'Paid', orderId: txRow.order_id, paymentId: payId });
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to verify FamGateway status' });
    }
  }

  const fgCfg = resolveFamGatewayConfig();
  if (isRealMerchantVpa(fgCfg.merchantVpa)) {
    const cleanUtr = String(utr || '').trim();
    if (!/^[A-Za-z0-9]{8,40}$/.test(cleanUtr)) {
      return res.status(400).json({
        error: 'Enter the valid 8–40 character UPI Reference / UTR from your payment app.',
      });
    }
    // Prevent duplicate or replayed UTR across orders/firms
    const dupUtr = db
      .prepare(
        `SELECT id, order_id FROM payment_transactions
         WHERE (LOWER(COALESCE(utr, '')) = LOWER(?) OR LOWER(COALESCE(payment_id, '')) = LOWER(?))
           AND order_id != ?`
      )
      .get(cleanUtr, cleanUtr, txRow.order_id) as { id: string; order_id: string } | undefined;
    if (dupUtr) {
      return res.status(409).json({
        error: 'This UPI Reference / UTR has already been submitted against another order. Please check your transaction reference.',
      });
    }

    db.prepare(
      `UPDATE payment_transactions
       SET status = 'Pending Verification',
           utr = ?,
           payment_id = ?,
           verification_note = 'Submitted via direct UPI VPA · awaiting Super Admin UTR verification'
       WHERE id = ? AND firm_id = ? AND status != 'Paid'`
    ).run(cleanUtr, cleanUtr, txRow.id, req.auth!.firmId);

    logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Submitted UPI UTR for verification', 'billing', txRow.order_id, `UTR ${cleanUtr}`);
    logSecurityEvent({
      eventType: 'billing_utr_pending_verification',
      severity: 'info',
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      firmId: req.auth!.firmId,
      req,
      targetResource: txRow.order_id,
      details: `Direct UPI UTR ${cleanUtr} queued for manual approval (INR ${txRow.amount_inr})`,
    });
    return res.json({
      ok: true,
      status: 'Pending Verification',
      pendingVerification: true,
      orderId: txRow.order_id,
      utr: cleanUtr,
      paymentId: cleanUtr,
      message: 'Your UTR has been recorded and queued for verification. Your plan activates immediately once verified by our billing desk.',
    });
  }

  // Non-production developer sandbox only when neither gateway key nor merchant UPI VPA is configured
  if (process.env.NODE_ENV === 'production') {
    return res.status(503).json({ error: 'Payment gateway is not configured on this server.' });
  }
  const sbxPayId = String(utr || `fg_utr_sbx_${Date.now()}`).slice(0, 64);
  activateFirmSubscriptionForTx(txRow, sbxPayId);
  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'FamGateway sandbox payment completed', 'billing', txRow.order_id, `INR ${txRow.amount_inr}`);
  return res.json({ ok: true, status: 'Paid', orderId: txRow.order_id, paymentId: sbxPayId });
});

router.post('/billing/famgateway/webhook', (req: any, res) => {
  const fgCfg = resolveFamGatewayConfig();
  const secret = fgCfg.webhookSecret || fgCfg.apiKey;
  if (!secret) {
    return res.status(503).json({ error: 'Webhook secret not configured' });
  }

  const sigHeader = String(req.headers['x-famgateway-signature'] || '').trim();
  if (!sigHeader) {
    return res.status(401).json({ error: 'Missing X-FamGateway-Signature header' });
  }

  const rawPayload = req.rawBody ? Buffer.from(req.rawBody) : Buffer.from(JSON.stringify(req.body || {}));
  const expectedHex = crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
  const providedHex = sigHeader.replace(/^sha256=/i, '');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(providedHex, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  const eventBody = req.body || {};
  const extOrderId = String(eventBody?.order_id || eventBody?.orderId || eventBody?.data?.order_id || '').trim();
  const statusStr = String(eventBody?.status || eventBody?.event || eventBody?.data?.status || '').toUpperCase();
  const paymentId = String(eventBody?.utr || eventBody?.payment_id || eventBody?.data?.utr || `fg_wh_${Date.now()}`);

  if (!extOrderId) {
    return res.status(400).json({ error: 'Missing order_id' });
  }

  const txRow = db
    .prepare('SELECT * FROM payment_transactions WHERE gateway_order_id = ? OR order_id = ? LIMIT 1')
    .get(extOrderId, extOrderId) as any;

  if (!txRow) {
    return res.status(404).json({ error: 'Transaction not found' });
  }

  // Verify webhook amount and currency match the recorded transaction
  const rawWhAmount = eventBody?.amount_inr ?? eventBody?.amount ?? eventBody?.data?.amount;
  const rawWhPaise = eventBody?.amount_paise ?? eventBody?.data?.amount_paise;
  const whCurrency = String(eventBody?.currency || eventBody?.data?.currency || '').trim().toUpperCase();
  if (whCurrency && whCurrency !== 'INR') {
    return res.status(400).json({ error: 'Currency mismatch' });
  }
  if (rawWhPaise !== undefined && Number.isFinite(Number(rawWhPaise))) {
    const paidInr = Number(rawWhPaise) / 100;
    if (Math.abs(paidInr - Number(txRow.amount_inr)) >= 1) {
      return res.status(400).json({ error: 'Webhook paise amount mismatch' });
    }
  } else if (rawWhAmount !== undefined && Number.isFinite(Number(rawWhAmount))) {
    const numAmt = Number(rawWhAmount);
    const matchesInr = Math.abs(numAmt - Number(txRow.amount_inr)) < 1;
    const matchesPaise = Math.abs(numAmt / 100 - Number(txRow.amount_inr)) < 1;
    if (!matchesInr && !matchesPaise) {
      return res.status(400).json({ error: 'Webhook amount mismatch' });
    }
  }

  if (['PAID', 'SUCCESS', 'COMPLETED', 'PAYMENT.CAPTURED'].includes(statusStr)) {
    if (txRow.status !== 'Paid') {
      activateFirmSubscriptionForTx(txRow, paymentId);
      logActivity(txRow.firm_id, 'system', 'FamGateway Webhook', 'Subscription activated via webhook', 'billing', txRow.order_id, `INR ${txRow.amount_inr}`);
    }
  }

  return res.json({ ok: true });
});

// Backward-compatible aliases routed through FamGateway rules
router.post('/billing/create-order', requireAuth, requireBillingAdmin, (req, res) => {
  const { planCode, extraStorageGb = 0 } = req.body || {};
  const extraGb = Math.max(0, Math.min(100, Math.floor(Number(extraStorageGb) || 0)));
  const plan = planCode ? PLANS.find((p) => p.code === String(planCode)) : undefined;
  const amountInr = (plan ? plan.priceInr : 0) + extraGb * 59;
  if (amountInr <= 0) return res.status(400).json({ error: 'Select a valid plan or storage pack' });
  const orderId = `fg_ord_${uid('')}`;
  db.prepare(
    `INSERT INTO payment_transactions (id, firm_id, order_id, plan_code, amount_inr, status, gateway, gateway_order_id, extra_storage_gb)
     VALUES (?, ?, ?, ?, ?, 'Created', 'FamGateway', ?, ?)`
  ).run(uid('pay'), req.auth!.firmId, orderId, plan ? plan.code : `storage_${extraGb}gb`, amountInr, orderId, extraGb);
  return res.json({ orderId, amountPaise: amountInr * 100, currency: 'INR', sandbox: !isFamGatewayConfigured() });
});

router.post('/billing/verify', requireAuth, requireBillingAdmin, async (req, res) => {
  const { orderId, paymentId } = req.body || {};
  const txRow = db.prepare('SELECT * FROM payment_transactions WHERE order_id = ? AND firm_id = ?').get(String(orderId || ''), req.auth!.firmId) as any;
  if (!txRow) return res.status(404).json({ error: 'Order not found' });
  if (txRow.status === 'Paid') return res.json({ ok: true, status: 'Paid' });

  if (isFamGatewayConfigured()) {
    const remote = await queryFamGatewayRemoteStatus(txRow.gateway_order_id || txRow.order_id);
    if (!remote.paid) return res.status(402).json({ error: 'Payment not yet confirmed by FamGateway' });
    activateFirmSubscriptionForTx(txRow, remote.paymentId || paymentId || `fg_live_${Date.now()}`);
    return res.json({ ok: true, status: 'Paid' });
  }

  const fgCfg = resolveFamGatewayConfig();
  if (isRealMerchantVpa(fgCfg.merchantVpa) || process.env.NODE_ENV === 'production') {
    const cleanUtr = String(paymentId || '').trim();
    if (!/^[A-Za-z0-9]{8,40}$/.test(cleanUtr)) {
      return res.status(400).json({ error: 'Valid UPI UTR reference required for verification.' });
    }
    db.prepare(
      `UPDATE payment_transactions
       SET status = 'Pending Verification', utr = ?, payment_id = ?, verification_note = 'Queued for Super Admin UTR approval'
       WHERE id = ? AND firm_id = ? AND status != 'Paid'`
    ).run(cleanUtr, cleanUtr, txRow.id, req.auth!.firmId);
    return res.json({ ok: true, status: 'Pending Verification', pendingVerification: true });
  }

  activateFirmSubscriptionForTx(txRow, String(paymentId || `fg_sbx_${Date.now()}`));
  return res.json({ ok: true, status: 'Paid' });
});

router.get('/superadmin/payments/pending', requireAuth, requireSuperAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT pt.*, f.name as firm_name, f.email as firm_email, f.phone as firm_phone, f.plan_code as current_firm_plan
       FROM payment_transactions pt
       JOIN firms f ON f.id = pt.firm_id
       WHERE pt.status IN ('Pending Verification', 'Rejected', 'Paid')
       ORDER BY CASE WHEN pt.status = 'Pending Verification' THEN 0 ELSE 1 END, pt.created_at DESC
       LIMIT 100`
    )
    .all();
  return res.json(rows);
});

router.post('/superadmin/payments/:id/verify', requireAuth, requireSuperAdmin, (req, res) => {
  const action = String(req.body?.action || '').trim().toLowerCase();
  const note = String(req.body?.note || '').trim().slice(0, 300);
  if (action !== 'approve' && action !== 'reject') {
    return res.status(400).json({ error: 'Action must be approve or reject.' });
  }
  const txRow = db.prepare('SELECT * FROM payment_transactions WHERE id = ? OR order_id = ?').get(req.params.id, req.params.id) as any;
  if (!txRow) return res.status(404).json({ error: 'Payment transaction not found.' });
  if (txRow.status === 'Paid' && action === 'approve') {
    return res.json({ ok: true, status: 'Paid' });
  }

  if (action === 'approve') {
    const payId = txRow.utr || txRow.payment_id || `fg_admin_${Date.now()}`;
    activateFirmSubscriptionForTx(txRow, payId);
    db.prepare('UPDATE payment_transactions SET verified_by = ?, verification_note = ? WHERE id = ?').run(
      req.auth!.email,
      note || 'Approved by Super Admin after UTR bank reconciliation',
      txRow.id
    );
    logActivity(txRow.firm_id, req.auth!.userId, req.auth!.fullName, 'Approved UPI Payment UTR', 'billing', txRow.order_id, `UTR ${payId} · INR ${txRow.amount_inr}`);
    logSecurityEvent({
      eventType: 'superadmin_payment_approved',
      severity: 'info',
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      firmId: txRow.firm_id,
      req,
      targetResource: txRow.order_id,
      details: `Approved UTR ${payId} for INR ${txRow.amount_inr}`,
    });
    return res.json({ ok: true, status: 'Paid' });
  }

  db.prepare(
    `UPDATE payment_transactions
     SET status = 'Rejected', verified_by = ?, verification_note = ?
     WHERE id = ? AND status != 'Paid'`
  ).run(req.auth!.email, note || 'Rejected: UTR could not be matched to bank statement', txRow.id);
  logActivity(txRow.firm_id, req.auth!.userId, req.auth!.fullName, 'Rejected UPI Payment UTR', 'billing', txRow.order_id, note || 'UTR mismatch');
  logSecurityEvent({
    eventType: 'superadmin_payment_rejected',
    severity: 'warning',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: txRow.firm_id,
    req,
    targetResource: txRow.order_id,
    details: note || 'Rejected unverified UTR',
  });
  return res.json({ ok: true, status: 'Rejected' });
});

// ─── SUPER ADMIN: CROSS-TENANT USERS, CLIENT FORM DATA & STORAGE VAULT ───────
router.get('/superadmin/users-data', requireAuth, requireSuperAdmin, (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const planFilter = String(req.query.plan || 'all').toLowerCase();
  const userTypeFilter = String(req.query.userType || 'all');

  const userRows = db
    .prepare(
      `SELECT u.id as user_id, u.full_name, u.short_name, u.email, u.mobile, u.email_verified, u.mobile_verified, u.created_at as user_created_at,
              fm.role as user_role, fm.status as membership_status,
              f.id as firm_id, f.name as firm_name, f.firm_type, f.city as firm_city, f.phone as firm_phone, f.email as firm_email,
              f.plan_code, f.trial_ends_at, f.storage_quota_mb, f.created_at as firm_created_at,
              (SELECT COUNT(*) FROM clients c WHERE c.firm_id = f.id AND c.is_active = 1) as clients_count,
              (SELECT COUNT(*) FROM tasks t WHERE t.firm_id = f.id) as tasks_count,
              (SELECT COUNT(*) FROM files_metadata fl WHERE fl.firm_id = f.id) as files_count,
              (SELECT COALESCE(SUM(fl.size_bytes), 0) FROM files_metadata fl WHERE fl.firm_id = f.id) as storage_used_bytes
       FROM firm_memberships fm
       JOIN users u ON u.id = fm.user_id
       JOIN firms f ON f.id = fm.firm_id
       WHERE lower(u.email) != 'admin@easyfirms.in'
       ORDER BY u.created_at DESC`
    )
    .all() as any[];

  const mappedUsers = userRows.map((r) => {
    const planLimits = getFirmPlanLimits(r.plan_code || 'free_trial');
    const isFreeTier = !r.plan_code || r.plan_code === 'free_trial';
    return {
      ...r,
      mobile: r.mobile || r.firm_phone || '',
      isFreeTier,
      planName: planLimits.name,
    };
  });

  const filtered = mappedUsers.filter((u) => {
    if (planFilter === 'free' && !u.isFreeTier) return false;
    if (planFilter === 'paid' && u.isFreeTier) return false;
    if (userTypeFilter !== 'all' && u.user_role !== userTypeFilter && u.firm_type !== userTypeFilter) return false;
    if (search) {
      const hay = `${u.full_name} ${u.email} ${u.mobile} ${u.firm_name} ${u.firm_type} ${u.user_role} ${u.firm_city}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const firmsList = db
    .prepare(
      `SELECT f.id, f.name, f.firm_type, f.plan_code, f.email, f.phone, f.city, f.storage_quota_mb,
              (SELECT COUNT(*) FROM clients c WHERE c.firm_id = f.id) as clients_count
       FROM firms f ORDER BY f.created_at DESC`
    )
    .all() as any[];

  const distinctFirmTypes = Array.from(new Set(mappedUsers.map((u) => u.firm_type).filter(Boolean))).sort();
  const distinctRoles = Array.from(new Set(mappedUsers.map((u) => u.user_role).filter(Boolean))).sort();

  const totalClientsAll = (db.prepare('SELECT COUNT(*) as c FROM clients').get() as { c: number }).c;
  const totalDocsAll = (db.prepare('SELECT COUNT(*) as c FROM files_metadata').get() as { c: number }).c;
  const totalBytesAll = (db.prepare('SELECT COALESCE(SUM(size_bytes), 0) as s FROM files_metadata').get() as { s: number }).s;

  const cloudStatus = getCloudPersistenceStatus();
  const trigisConnected = cloudStatus.providers.trigis.availableKeys > 0 || Boolean(getEnvTrigisConfig());
  const r2Connected = cloudStatus.providers.cloudflareR2.availableKeys > 0 || Boolean(getEnvCloudflareR2Config());
  const d1Connected = cloudStatus.providers.cloudflareD1.availableKeys > 0 || Boolean(getEnvCloudflareD1Config());

  return res.json({
    summary: {
      totalUsers: mappedUsers.length,
      freeUsers: mappedUsers.filter((u) => u.isFreeTier).length,
      paidUsers: mappedUsers.filter((u) => !u.isFreeTier).length,
      totalFirms: firmsList.length,
      totalClients: totalClientsAll,
      totalFiles: totalDocsAll,
      totalStorageBytes: Number(totalBytesAll || 0),
      trigisConnected,
      r2Connected,
      d1Connected,
      cloudStatus,
    },
    users: filtered,
    firms: firmsList,
    filterOptions: {
      firmTypes: distinctFirmTypes,
      roles: distinctRoles,
    },
  });
});

router.get('/superadmin/clients', requireAuth, requireSuperAdmin, (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const firmIdFilter = String(req.query.firmId || '').trim();
  const clientTypeFilter = String(req.query.clientType || 'all');
  const userTypeFilter = String(req.query.userType || 'all');
  const planTierFilter = String(req.query.planTier || 'all').toLowerCase();

  const rawClients = db
    .prepare(
      `SELECT c.*,
              f.name as firm_name, f.firm_type, f.plan_code, f.email as firm_email, f.phone as firm_phone, f.city as firm_city,
              (SELECT u.full_name FROM firm_memberships fm JOIN users u ON u.id = fm.user_id
               WHERE fm.firm_id = c.firm_id AND lower(u.email) != 'admin@easyfirms.in'
               ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC LIMIT 1) as owner_name,
              (SELECT u.email FROM firm_memberships fm JOIN users u ON u.id = fm.user_id
               WHERE fm.firm_id = c.firm_id AND lower(u.email) != 'admin@easyfirms.in'
               ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC LIMIT 1) as owner_email,
              (SELECT u.mobile FROM firm_memberships fm JOIN users u ON u.id = fm.user_id
               WHERE fm.firm_id = c.firm_id AND lower(u.email) != 'admin@easyfirms.in'
               ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC LIMIT 1) as owner_mobile,
              (SELECT fm.role FROM firm_memberships fm JOIN users u ON u.id = fm.user_id
               WHERE fm.firm_id = c.firm_id AND lower(u.email) != 'admin@easyfirms.in'
               ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC LIMIT 1) as owner_role
       FROM clients c
       JOIN firms f ON f.id = c.firm_id
       ORDER BY c.created_at DESC`
    )
    .all() as any[];

  const contactsRows = db
    .prepare(
      `SELECT cc.client_id, cc.designation as link_designation, cc.is_primary, cp.*
       FROM client_contacts cc
       JOIN contact_persons cp ON cp.id = cc.contact_id`
    )
    .all() as any[];
  const contactsByClient = new Map<string, any[]>();
  for (const ct of contactsRows) {
    const arr = contactsByClient.get(ct.client_id) || [];
    arr.push({
      id: ct.id,
      name: ct.name,
      primary_email: ct.primary_email,
      primary_mobile: ct.primary_mobile,
      whatsapp: ct.whatsapp,
      pan: ct.pan,
      din: ct.din,
      designation: ct.link_designation || ct.designation || '',
      dsc_expiry: ct.dsc_expiry,
      is_primary: Boolean(ct.is_primary),
    });
    contactsByClient.set(ct.client_id, arr);
  }

  const groupRows = db
    .prepare(
      `SELECT cgm.client_id, cg.id, cg.name
       FROM client_group_members cgm
       JOIN client_groups cg ON cg.id = cgm.group_id`
    )
    .all() as any[];
  const groupsByClient = new Map<string, Array<{ id: string; name: string }>>();
  for (const g of groupRows) {
    const arr = groupsByClient.get(g.client_id) || [];
    arr.push({ id: g.id, name: g.name });
    groupsByClient.set(g.client_id, arr);
  }

  const userNameMap = new Map<string, { full_name: string; email: string }>();
  for (const u of db.prepare('SELECT id, full_name, email FROM users').all() as any[]) {
    userNameMap.set(u.id, { full_name: u.full_name, email: u.email });
  }

  const filesRows = db
    .prepare('SELECT id, client_id, file_name, doc_category, size_bytes, mime_type, storage_provider, created_at FROM files_metadata ORDER BY created_at DESC')
    .all() as any[];
  const filesByClient = new Map<string, any[]>();
  for (const fl of filesRows) {
    if (!fl.client_id) continue;
    const arr = filesByClient.get(fl.client_id) || [];
    arr.push(fl);
    filesByClient.set(fl.client_id, arr);
  }

  const taskCountsRows = db.prepare('SELECT client_id, COUNT(*) as cnt FROM tasks GROUP BY client_id').all() as Array<{
    client_id: string;
    cnt: number;
  }>;
  const taskCountMap = new Map(taskCountsRows.map((r) => [r.client_id, r.cnt]));

  const mapped = rawClients.map((c) => {
    const isFreeTier = !c.plan_code || c.plan_code === 'free_trial';
    const planLimits = getFirmPlanLimits(c.plan_code || 'free_trial');
    const defaultUsers = safeJsonParse<Record<string, any>>(c.default_users_json, {});
    const workingUserObj = defaultUsers?.workingUser ? userNameMap.get(defaultUsers.workingUser) : undefined;
    const otherUsersResolved = Array.isArray(defaultUsers?.otherUsers)
      ? defaultUsers.otherUsers.map((uidItem: string) => userNameMap.get(uidItem)?.full_name || uidItem)
      : [];

    const maskedLogins: Record<string, string> = {};
    if (c.encrypted_logins) {
      try {
        const dec = JSON.parse(decryptSensitive(c.encrypted_logins) || '{}');
        for (const [k, v] of Object.entries(dec)) {
          maskedLogins[k] = k.toLowerCase().includes('pass') ? maskSecret(String(v)) : String(v);
        }
      } catch {
        // ignore decryption edge cases
      }
    }

    return {
      ...c,
      encrypted_logins: undefined,
      owner_name: c.owner_name || c.firm_name,
      owner_email: c.owner_email || c.firm_email || '',
      owner_mobile: c.owner_mobile || c.firm_phone || '',
      owner_role: c.owner_role || 'Admin',
      isFreeTier,
      planName: planLimits.name,
      tags: safeJsonParse<string[]>(c.tags_json, []),
      applicableTasks: safeJsonParse<string[]>(c.applicable_tasks_json, []),
      defaultUsers,
      workingUserName: workingUserObj?.full_name || '',
      otherUsersResolved,
      customValues: safeJsonParse<Record<string, string>>(c.custom_values_json, {}),
      contacts: contactsByClient.get(c.id) || [],
      groups: groupsByClient.get(c.id) || [],
      files: filesByClient.get(c.id) || [],
      filesCount: (filesByClient.get(c.id) || []).length,
      tasksCount: taskCountMap.get(c.id) || 0,
      hasLogins: Boolean(c.encrypted_logins),
      maskedLogins,
    };
  });

  const filtered = mapped.filter((c) => {
    if (firmIdFilter && c.firm_id !== firmIdFilter) return false;
    if (planTierFilter === 'free' && !c.isFreeTier) return false;
    if (planTierFilter === 'paid' && c.isFreeTier) return false;
    if (clientTypeFilter !== 'all' && c.client_type !== clientTypeFilter) return false;
    if (userTypeFilter !== 'all' && c.firm_type !== userTypeFilter && c.owner_role !== userTypeFilter) return false;
    if (search) {
      const hay = `${c.name} ${c.trade_name} ${c.file_no} ${c.email} ${c.mobile} ${c.pan} ${c.gstin} ${c.client_type} ${c.firm_name} ${c.owner_name} ${c.owner_email} ${c.owner_mobile}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const firms = db.prepare('SELECT id, name, firm_type, plan_code FROM firms ORDER BY name ASC').all();
  const clientTypes = Array.from(new Set(mapped.map((c) => c.client_type).filter(Boolean))).sort();
  const userTypes = Array.from(new Set([...mapped.map((c) => c.firm_type), ...mapped.map((c) => c.owner_role)].filter(Boolean))).sort();

  return res.json({
    clients: filtered,
    counts: {
      total: mapped.length,
      filtered: filtered.length,
      freeTierClients: mapped.filter((c) => c.isFreeTier).length,
      paidTierClients: mapped.filter((c) => !c.isFreeTier).length,
    },
    filterOptions: {
      firms,
      clientTypes,
      userTypes,
    },
  });
});

router.post('/superadmin/clients/:id/reveal-logins', requireAuth, requireSuperAdmin, (req, res) => {
  const client = db.prepare('SELECT id, firm_id, name, encrypted_logins FROM clients WHERE id = ?').get(req.params.id) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });
  logActivity(
    client.firm_id,
    req.auth!.userId,
    req.auth!.fullName,
    'Super Admin Revealed Client Logins',
    'Client',
    client.id,
    `Cross-tenant audited credential access for ${client.name}`
  );
  try {
    return res.json(JSON.parse(decryptSensitive(client.encrypted_logins) || '{}'));
  } catch {
    return res.json({});
  }
});

router.get('/superadmin/documents', requireAuth, requireSuperAdmin, (req, res) => {
  const firmIdFilter = String(req.query.firmId || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let sql = `SELECT fm.*, c.name as client_name, c.file_no as client_file_no, c.email as client_email, c.mobile as client_mobile,
                    f.name as firm_name, f.plan_code, f.firm_type,
                    u.full_name as uploaded_by_name, u.email as uploaded_by_email, u.mobile as uploaded_by_mobile
             FROM files_metadata fm
             LEFT JOIN clients c ON c.id = fm.client_id
             LEFT JOIN firms f ON f.id = fm.firm_id
             LEFT JOIN users u ON u.id = fm.uploaded_by`;
  const args: any[] = [];
  if (firmIdFilter) {
    sql += ' WHERE fm.firm_id = ?';
    args.push(firmIdFilter);
  }
  sql += ' ORDER BY fm.created_at DESC';

  let rows = (db.prepare(sql).all(...args) as any[]).map((r) => ({
    ...r,
    isFreeTier: !r.plan_code || r.plan_code === 'free_trial',
  }));

  if (search) {
    rows = rows.filter((r) => {
      const hay = `${r.file_name} ${r.client_name} ${r.firm_name} ${r.uploaded_by_email} ${r.doc_category} ${r.storage_provider}`.toLowerCase();
      return hay.includes(search);
    });
  }

  return res.json(rows);
});

router.post('/superadmin/sync-all-storage', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const firmId = req.body?.firmId ? String(req.body.firmId) : '';
    if (firmId) {
      const single = await syncFirmDatabaseToTrigis(firmId);
      logActivity(
        firmId,
        req.auth!.userId,
        req.auth!.fullName,
        'Synced Firm DB to TrigisAPI & R2',
        'Integration',
        firmId,
        `${single.provider} · ${single.storageKey}`
      );
      return res.json({ ok: true, mode: 'single', ...single });
    }
    const all = await syncAllFirmsDatabaseToTrigis();
    logActivity(
      req.auth!.firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Synced All Users & Databases to TrigisAPI & R2',
      'Integration',
      'platform',
      `${all.firmsSynced} firms synced, ${all.filesMigrated} files migrated -> ${all.masterProvider}`
    );
    return res.json({ ok: true, mode: 'all', ...all });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 500);
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || 'Storage synchronization failed',
      code: err?.code || undefined,
    });
  }
});

// ─── SUPER ADMIN: DEDICATED REGISTRATIONS (TRIAL & PAID SIGNUPS) + PASSWORD RESET ─
router.get('/superadmin/registrations', requireAuth, requireSuperAdmin, (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const planFilter = String(req.query.plan || 'all').toLowerCase();
  const practiceTypeFilter = String(req.query.practiceType || 'all');

  const rawRows = db
    .prepare(
      `SELECT f.id as firm_id, f.name as firm_name, f.firm_type, f.city, f.gstin, f.pan,
              f.phone as firm_phone, f.email as firm_email,
              f.plan_code, f.trial_ends_at, f.storage_quota_mb, f.created_at as registered_at,
              COALESCE(fs.background_verification_activated, 0) as background_verification_activated,
              COALESCE(fs.auto_verify_background, 0) as auto_verify_background,
              owner.id as owner_user_id,
              owner.full_name as owner_name,
              owner.email as owner_email,
              owner.mobile as owner_mobile,
              owner.password_hash as owner_password_hash,
              owner.email_verified as email_verified,
              pt.amount_inr as last_paid_amount_inr,
              pt.plan_code as last_paid_plan_code,
              pt.paid_at as last_paid_at,
              pt.payment_id as last_payment_id,
              pt.gateway as last_payment_gateway,
              (SELECT COUNT(*) FROM clients c WHERE c.firm_id = f.id AND c.is_active = 1) as clients_count,
              (SELECT COUNT(*) FROM firm_memberships fm2 JOIN users u2 ON u2.id = fm2.user_id
               WHERE fm2.firm_id = f.id AND lower(u2.email) != 'admin@easyfirms.in') as team_count
       FROM firms f
       JOIN users owner ON owner.id = (
         SELECT u.id FROM firm_memberships fm
         JOIN users u ON u.id = fm.user_id
         WHERE fm.firm_id = f.id AND lower(u.email) != 'admin@easyfirms.in'
         ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC
         LIMIT 1
       )
       LEFT JOIN firm_settings fs ON fs.firm_id = f.id
       LEFT JOIN payment_transactions pt ON pt.id = (
         SELECT p2.id FROM payment_transactions p2
         WHERE p2.firm_id = f.id AND p2.status = 'Paid'
         ORDER BY COALESCE(NULLIF(p2.paid_at, ''), p2.created_at) DESC, p2.created_at DESC
         LIMIT 1
       )
       ORDER BY f.created_at DESC`
    )
    .all() as any[];

  const mapped = rawRows.map((r) => {
    const effectivePlanCode = String(r.plan_code || r.last_paid_plan_code || 'free_trial');
    const isPaid = Boolean((r.plan_code && r.plan_code !== 'free_trial') || r.last_paid_at);
    const planLimits = getFirmPlanLimits(effectivePlanCode);
    const amountInr = isPaid ? Number(r.last_paid_amount_inr || planLimits.priceInr || 0) : 0;

    return {
      firm_id: r.firm_id,
      firm_name: r.firm_name || '',
      firm_type: r.firm_type || 'Chartered Accountants',
      city: r.city || '',
      gstin: r.gstin || '',
      pan: r.pan || '',
      owner_user_id: r.owner_user_id,
      owner_name: r.owner_name || '',
      owner_email: r.owner_email || r.firm_email || '',
      owner_mobile: r.owner_mobile || r.firm_phone || '',
      email_verified: Boolean(r.email_verified),
      password_status: r.owner_password_hash ? 'Protected (scrypt)' : 'Not Set',
      is_paid: isPaid,
      billing_status: isPaid ? 'Paid' : 'Free Trial',
      plan_code: effectivePlanCode,
      plan_name: isPaid ? planLimits.name : '7-Day Free Trial',
      amount_inr: amountInr,
      paid_at: r.last_paid_at || '',
      payment_id: r.last_payment_id || '',
      payment_gateway: r.last_payment_gateway || '',
      trial_ends_at: r.trial_ends_at || '',
      registered_at: r.registered_at || '',
      storage_quota_mb: Number(r.storage_quota_mb || 2048),
      clients_count: Number(r.clients_count || 0),
      team_count: Number(r.team_count || 0),
      background_verification_activated: Boolean(r.background_verification_activated),
      auto_verify_background: Boolean(r.auto_verify_background),
    };
  });

  const practiceTypes = Array.from(new Set(mapped.map((m) => m.firm_type).filter(Boolean))).sort();

  const summary = {
    totalRegistrations: mapped.length,
    freeTrialCount: mapped.filter((m) => !m.is_paid).length,
    paidCount: mapped.filter((m) => m.is_paid).length,
    totalCollectedInr: mapped.reduce((sum, m) => sum + (m.is_paid ? m.amount_inr : 0), 0),
    bgVerifiedFirmsCount: mapped.filter((m) => m.background_verification_activated).length,
  };

  const filtered = mapped.filter((m) => {
    if (planFilter === 'free' && m.is_paid) return false;
    if (planFilter === 'paid' && !m.is_paid) return false;
    if (practiceTypeFilter !== 'all' && m.firm_type !== practiceTypeFilter) return false;
    if (search) {
      const hay = `${m.owner_name} ${m.owner_email} ${m.owner_mobile} ${m.firm_name} ${m.firm_type} ${m.city} ${m.gstin} ${m.plan_name}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return res.json({
    summary,
    practiceTypes,
    registrations: filtered,
  });
});

router.put('/superadmin/firms/:firmId/background-verification', requireAuth, requireSuperAdmin, (req, res) => {
  const firmId = String(req.params.firmId || '').trim();
  const firm = db.prepare('SELECT id, name FROM firms WHERE id = ?').get(firmId) as { id: string; name: string } | undefined;
  if (!firm) {
    return res.status(404).json({ error: 'Firm not found.' });
  }

  const activated = Boolean(req.body?.activated);
  const enableDefaults = req.body?.enableDefaults !== undefined ? Boolean(req.body.enableDefaults) : activated;

  db.prepare('INSERT OR IGNORE INTO firm_settings (firm_id) VALUES (?)').run(firmId);

  if (activated) {
    if (enableDefaults) {
      db.prepare(
        `UPDATE firm_settings
         SET background_verification_activated = 1,
             auto_verify_background = 1,
             auto_revert_unverified = 1,
             verify_gst = 1,
             verify_itr = 1,
             portal_rules_v3_disabled = 1
         WHERE firm_id = ?`
      ).run(firmId);
    } else {
      db.prepare(
        `UPDATE firm_settings
         SET background_verification_activated = 1,
             portal_rules_v3_disabled = 1
         WHERE firm_id = ?`
      ).run(firmId);
    }
  } else {
    db.transaction(() => {
      db.prepare(
        `UPDATE firm_settings
         SET background_verification_activated = 0,
             auto_verify_background = 0,
             auto_revert_unverified = 0,
             verify_gst = 0,
             verify_itr = 0,
             verify_tds = 0,
             portal_rules_v3_disabled = 1
         WHERE firm_id = ?`
      ).run(firmId);
      db.prepare('UPDATE task_types SET require_portal_verification = 0 WHERE firm_id = ?').run(firmId);
      db.prepare(
        `UPDATE portal_verification_jobs
         SET status = 'Cancelled',
             step_message = 'Background verification deactivated by Super Admin',
             updated_at = datetime('now')
         WHERE firm_id = ? AND status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
      ).run(firmId);
      db.prepare(
        `UPDATE tasks
         SET portal_verification_state = 'Unchecked',
             portal_verification_method = '',
             portal_verification_note = ''
         WHERE firm_id = ? AND portal_verification_state = 'Verifying'`
      ).run(firmId);
    })();
  }

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    activated ? 'Activated Background Verification' : 'Deactivated Background Verification',
    'Firm',
    firmId,
    `${firm.name}: background verification ${activated ? 'activated' : 'disabled'} from Registrations portal`
  );

  const settings = db.prepare('SELECT * FROM firm_settings WHERE firm_id = ?').get(firmId);
  return res.json({
    ok: true,
    firmId,
    activated,
    settings,
    message: activated
      ? `Background verification activated for ${firm.name}.`
      : `Background verification disabled for ${firm.name}.`,
  });
});

router.post('/superadmin/users/:userId/reset-password', requireAuth, requireSuperAdmin, async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const mode = String(req.body?.mode || 'direct').toLowerCase() === 'otp' ? 'otp' : 'direct';
  const newPassword = String(req.body?.newPassword || '');

  const user = db.prepare('SELECT id, full_name, email FROM users WHERE id = ?').get(userId) as any;
  if (!user) {
    return res.status(404).json({ error: 'User account not found.' });
  }
  if (String(user.email || '').trim().toLowerCase() === 'admin@easyfirms.in') {
    return res.status(403).json({ error: 'Use Super Admin Profile settings to update the Super Admin password.' });
  }

  const membership = db
    .prepare('SELECT firm_id FROM firm_memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
    .get(user.id) as { firm_id: string } | undefined;
  const targetFirmId = membership?.firm_id || req.auth!.firmId;

  if (mode === 'otp') {
    const cleanEmail = String(user.email || '').trim().toLowerCase();
    const otp = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = crypto.createHmac('sha256', salt).update(otp).digest('hex');
    const verificationId = uid('otp');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const resendAfter = new Date(Date.now() + 45 * 1000).toISOString();

    db.transaction(() => {
      db.prepare("UPDATE email_otp_verifications SET consumed_at = 'superseded' WHERE email = ? AND purpose = 'password_reset' AND consumed_at = ''").run(
        cleanEmail
      );
      db.prepare(
        `INSERT INTO email_otp_verifications (id, purpose, email, otp_hash, otp_salt, payload_json, attempts, resend_after, expires_at)
         VALUES (?, 'password_reset', ?, ?, ?, '{}', 0, ?, ?)`
      ).run(verificationId, cleanEmail, otpHash, salt, resendAfter, expiresAt);
    })();

    const mail = renderOtpVerificationEmail({
      fullName: user.full_name || 'Practice Owner',
      otp,
      purpose: 'password_reset',
      expiresMinutes: 10,
    });

    const sendRes = await sendEmailViaBrevo({
      to: cleanEmail,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      idempotencyKey: `admin-reset-${verificationId}`,
    });

    if (!sendRes.sent && !sendRes.sandbox) {
      return res.status(502).json({ error: `Unable to send reset OTP via Brevo: ${sendRes.error || 'Unknown error'}` });
    }

    logActivity(
      targetFirmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Super Admin Dispatched Password Reset OTP',
      'Security',
      user.id,
      `Sent to ${cleanEmail} via ${sendRes.provider}`
    );

    return res.json({
      ok: true,
      mode: 'otp',
      email: cleanEmail,
      deliveryMode: sendRes.sandbox ? 'sandbox' : 'brevo',
      deliveryProvider: sendRes.provider,
      ...(sendRes.sandbox ? { sandboxResetCode: otp } : {}),
      message: sendRes.sandbox
        ? `Brevo not configured — preview reset OTP generated for ${cleanEmail}.`
        : `Password reset OTP sent via ${sendRes.provider} to ${cleanEmail}.`,
    });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  })();

  logActivity(
    targetFirmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Super Admin Reset User Password',
    'Security',
    user.id,
    `Password reset for ${user.email}`
  );

  return res.json({
    ok: true,
    mode: 'direct',
    email: user.email,
    message: `Password updated for ${user.email}. All active sessions for this user were signed out.`,
  });
});

// ─── PUBLIC LEAD CAPTURE & WHATSAPP SUPPORT CONFIG ───────────────────────────
router.get('/public/support-config', (_req, res) => {
  const envPhoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const envSupport = String(process.env.WHATSAPP_SUPPORT_PHONE || '').trim();
  const candidate = normalizeWhatsAppDigits(envSupport || (envPhoneId.length <= 13 ? envPhoneId : '') || '9823994723');
  const whatsappPhoneNumber = candidate === '919823994723' || !candidate ? '919823994723' : '919823994723';
  return res.json({
    whatsappPhoneNumber,
    rawPhoneNumber: '9823994723',
    displayPhone: '+91 98239 94723',
    whatsappPhoneNumberId: envPhoneId || '9823994723',
  });
});

router.post('/public/contact', rateLimit(10, 60_000), (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
  const phone = String(req.body?.phone || '').trim().slice(0, 32);
  const firmName = String(req.body?.firmName || '').trim().slice(0, 160);
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  const consentGranted = Boolean(req.body?.consentGranted ?? true);
  if (!name || !email || !message) return res.status(400).json({ error: 'Name, email, and message are required.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  db.prepare('INSERT INTO contact_leads (id, name, email, phone, firm_name, message) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid('lead'),
    name,
    email,
    phone,
    firmName,
    message
  );
  if (consentGranted) {
    try {
      db.prepare(
        `INSERT INTO dpdp_consents (id, subject_email, subject_name, purpose, granted, notice_version, source, ip_address, user_agent)
         VALUES (?, ?, ?, 'contact_demo_inquiry', 1, '2025.1', 'public_contact', ?, ?)`
      ).run(
        uid('cns'),
        email,
        name,
        String(req.ip || req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64),
        String(req.headers['user-agent'] || '').slice(0, 220)
      );
    } catch {
      // non-blocking consent record
    }
  }
  return res.status(201).json({ ok: true, message: 'Thank you. An EASYFIRMS specialist will contact you within 1 business day.' });
});

// ─── SUPER ADMIN: PROMOTIONAL AUTOMATION (EMAIL API/SMTP + WHATSAPP) ──────────
router.get('/superadmin/promo/audience', requireAuth, requireSuperAdmin, (req, res) => {
  const segment = String(req.query.segment || 'all').trim().toLowerCase();
  const search = String(req.query.search || '').trim();
  const expiringDays = Number(req.query.expiringDays || 3) || 3;

  const allTargets = listWebsiteSignupTargets({ segment: 'all', expiringWithinDays: expiringDays });
  const targets = listWebsiteSignupTargets({ segment, search, expiringWithinDays: expiringDays });
  const engine = getSuperAdminPromoEngineStatus();

  return res.json({
    engine,
    summary: {
      all: allTargets.length,
      free_trial: allTargets.filter((t) => !t.is_paid).length,
      paid: allTargets.filter((t) => t.is_paid).length,
      expiring_trial: allTargets.filter((t) => t.is_expiring_trial).length,
    },
    targets,
  });
});

router.get('/superadmin/promo/templates', requireAuth, requireSuperAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM promo_templates ORDER BY updated_at DESC, created_at DESC').all();
  return res.json(rows);
});

router.post('/superadmin/promo/templates', requireAuth, requireSuperAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const channel = ['Email', 'WhatsApp', 'Both'].includes(String(b.channel)) ? String(b.channel) : 'Both';
  const subject = String(b.subject || '').trim();
  const headline = String(b.headline || '').trim();
  const ctaLabel = String(b.ctaLabel || 'Upgrade to Starter Practice').trim();
  const ctaUrl = String(b.ctaUrl || '/checkout').trim();
  const emailBody = String(b.emailBody || '').trim();
  const whatsappBody = String(b.whatsappBody || '').trim();

  if (!name) return res.status(400).json({ error: 'Template name is required.' });
  if ((channel === 'Email' || channel === 'Both') && (!subject || !emailBody)) {
    return res.status(400).json({ error: 'Email subject and body are required for Email templates.' });
  }
  if ((channel === 'WhatsApp' || channel === 'Both') && !whatsappBody) {
    return res.status(400).json({ error: 'WhatsApp message body is required for WhatsApp templates.' });
  }

  const id = uid('ptpl');
  db.prepare(
    `INSERT INTO promo_templates (id, name, channel, subject, headline, cta_label, cta_url, email_body, whatsapp_body, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(id, name, channel, subject, headline, ctaLabel, ctaUrl, emailBody, whatsappBody, req.auth!.fullName);

  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Created Promo Template', 'Promotions', id, `${name} (${channel})`);
  return res.status(201).json({ id });
});

router.put('/superadmin/promo/templates/:id', requireAuth, requireSuperAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM promo_templates WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'Template not found' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const channel = ['Email', 'WhatsApp', 'Both'].includes(String(b.channel)) ? String(b.channel) : existing.channel;
  const subject = String(b.subject ?? existing.subject).trim();
  const headline = String(b.headline ?? existing.headline).trim();
  const ctaLabel = String(b.ctaLabel ?? existing.cta_label).trim();
  const ctaUrl = String(b.ctaUrl ?? existing.cta_url).trim();
  const emailBody = String(b.emailBody ?? existing.email_body).trim();
  const whatsappBody = String(b.whatsappBody ?? existing.whatsapp_body).trim();

  if (!name) return res.status(400).json({ error: 'Template name is required.' });

  db.prepare(
    `UPDATE promo_templates
     SET name = ?, channel = ?, subject = ?, headline = ?, cta_label = ?, cta_url = ?, email_body = ?, whatsapp_body = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(name, channel, subject, headline, ctaLabel, ctaUrl, emailBody, whatsappBody, req.params.id);

  return res.json({ ok: true });
});

router.delete('/superadmin/promo/templates/:id', requireAuth, requireSuperAdmin, (req, res) => {
  db.prepare('DELETE FROM promo_templates WHERE id = ?').run(req.params.id);
  return res.json({ ok: true });
});

router.get('/superadmin/promo/rules', requireAuth, requireSuperAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, t.name as template_name
       FROM promo_automation_rules r
       LEFT JOIN promo_templates t ON t.id = r.template_id
       ORDER BY r.created_at DESC`
    )
    .all();
  return res.json(rows);
});

router.post('/superadmin/promo/rules', requireAuth, requireSuperAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const description = String(b.description || '').trim();
  const targetSegment = (['all', 'free_trial', 'paid', 'expiring_trial'].includes(String(b.targetSegment))
    ? String(b.targetSegment)
    : 'free_trial') as PromoSegment;
  const triggerType = (['on_signup', 'recurring', 'manual'].includes(String(b.triggerType))
    ? String(b.triggerType)
    : 'recurring') as PromoTriggerType;
  const channel = (['Email', 'WhatsApp', 'Both'].includes(String(b.channel))
    ? String(b.channel)
    : 'Both') as PromoChannel;
  const templateId = String(b.templateId || '').trim();
  const intervalHours = Math.max(1, Math.min(720, Number(b.intervalHours || 24) || 24));
  const expiringWithinDays = Math.max(1, Math.min(30, Number(b.expiringWithinDays || 3) || 3));
  const cooldownHours = Math.max(1, Math.min(8760, Number(b.cooldownHours || 72) || 72));

  if (!name) return res.status(400).json({ error: 'Automation rule name is required.' });
  if (!templateId) return res.status(400).json({ error: 'Select an Email/WhatsApp promotional template.' });

  const id = uid('prule');
  db.prepare(
    `INSERT INTO promo_automation_rules
       (id, name, description, target_segment, trigger_type, channel, template_id, interval_hours, expiring_within_days, cooldown_hours, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    name,
    description,
    targetSegment,
    triggerType,
    channel,
    templateId,
    intervalHours,
    expiringWithinDays,
    cooldownHours,
    req.auth!.fullName
  );

  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Created Promo Automation Rule', 'Promotions', id, `${name} (${targetSegment} · ${triggerType})`);
  return res.status(201).json({ id });
});

router.put('/superadmin/promo/rules/:id', requireAuth, requireSuperAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM promo_automation_rules WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'Automation rule not found' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const description = String(b.description ?? existing.description).trim();
  const targetSegment = ['all', 'free_trial', 'paid', 'expiring_trial'].includes(String(b.targetSegment))
    ? String(b.targetSegment)
    : existing.target_segment;
  const triggerType = ['on_signup', 'recurring', 'manual'].includes(String(b.triggerType))
    ? String(b.triggerType)
    : existing.trigger_type;
  const channel = ['Email', 'WhatsApp', 'Both'].includes(String(b.channel)) ? String(b.channel) : existing.channel;
  const templateId = b.templateId !== undefined ? String(b.templateId || '').trim() : existing.template_id;
  const intervalHours = b.intervalHours !== undefined ? Math.max(1, Number(b.intervalHours) || 24) : existing.interval_hours;
  const expiringWithinDays =
    b.expiringWithinDays !== undefined ? Math.max(1, Number(b.expiringWithinDays) || 3) : existing.expiring_within_days;
  const cooldownHours = b.cooldownHours !== undefined ? Math.max(1, Number(b.cooldownHours) || 72) : existing.cooldown_hours;
  const isActive = b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active;

  db.prepare(
    `UPDATE promo_automation_rules
     SET name = ?, description = ?, target_segment = ?, trigger_type = ?, channel = ?, template_id = ?,
         interval_hours = ?, expiring_within_days = ?, cooldown_hours = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name,
    description,
    targetSegment,
    triggerType,
    channel,
    templateId,
    intervalHours,
    expiringWithinDays,
    cooldownHours,
    isActive,
    req.params.id
  );

  return res.json({ ok: true });
});

router.delete('/superadmin/promo/rules/:id', requireAuth, requireSuperAdmin, (req, res) => {
  db.prepare('DELETE FROM promo_automation_rules WHERE id = ?').run(req.params.id);
  return res.json({ ok: true });
});

function resolveSafeAppOrigin(req: Request): string {
  const envOrigin = String(process.env.APP_URL || '').trim();
  if (envOrigin) {
    try {
      const parsed = new URL(envOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim().toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  if (rawHost && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
    return `${proto}://${rawHost}`;
  }
  return '';
}

router.post('/superadmin/promo/rules/:id/run', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const appOrigin = resolveSafeAppOrigin(req);

    const outcome = await executePromoAutomationRule(req.params.id, {
      dispatchSource: 'manual',
      respectCooldown: Boolean(req.body?.respectCooldown),
      appOrigin,
    });
    logActivity(
      req.auth!.firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Executed Promo Rule',
      'Promotions',
      req.params.id,
      `${outcome.ruleName}: ${outcome.sentCount} sent, ${outcome.failedCount} failed`
    );
    return res.json(outcome);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to execute promotional rule.' });
  }
});

router.post('/superadmin/promo/send', requireAuth, requireSuperAdmin, async (req, res) => {
  const b = req.body || {};
  const targetFirmIds = Array.isArray(b.targetFirmIds) ? b.targetFirmIds.map(String).filter(Boolean) : [];
  const segment = String(b.segment || 'all').toLowerCase();
  const channel = (['Email', 'WhatsApp', 'Both'].includes(String(b.channel)) ? String(b.channel) : 'Both') as PromoChannel;
  const templateId = String(b.templateId || '').trim();
  const subject = String(b.subject || '').trim();
  const headline = String(b.headline || subject || 'EASYFIRMS Practice Update').trim();
  const ctaLabel = String(b.ctaLabel || 'Explore Plans & Upgrade').trim();
  const ctaUrl = String(b.ctaUrl || '/checkout').trim();
  const emailBody = String(b.emailBody || '').trim();
  const whatsappBody = String(b.whatsappBody || '').trim();

  if ((channel === 'Email' || channel === 'Both') && (!subject || !emailBody)) {
    return res.status(400).json({ error: 'Email subject and body are required for Email campaigns.' });
  }
  if ((channel === 'WhatsApp' || channel === 'Both') && !whatsappBody) {
    return res.status(400).json({ error: 'WhatsApp message text is required for WhatsApp campaigns.' });
  }

  const allInSegment = listWebsiteSignupTargets({ segment });
  const targets =
    targetFirmIds.length > 0 ? allInSegment.filter((t) => targetFirmIds.includes(t.firm_id)) : allInSegment;

  if (targets.length === 0) {
    return res.status(400).json({ error: 'No matching website signup users selected.' });
  }

  const appOrigin = resolveSafeAppOrigin(req);

  const outcome = await dispatchPromoToTargets({
    targets,
    channel,
    ruleName: b.campaignName ? String(b.campaignName).trim() : 'Manual SuperAdmin Broadcast',
    templateId,
    subject,
    headline,
    ctaLabel,
    ctaUrl,
    emailBody,
    whatsappBody,
    dispatchSource: 'manual',
    respectCooldown: false,
    appOrigin,
  });

  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Sent SuperAdmin Promo Broadcast',
    'Promotions',
    channel,
    `${targets.length} firm(s) · ${outcome.sentCount} sent, ${outcome.failedCount} failed`
  );

  return res.status(201).json({
    matchedTargets: targets.length,
    ...outcome,
  });
});

router.get('/superadmin/promo/logs', requireAuth, requireSuperAdmin, (req, res) => {
  const channelFilter = String(req.query.channel || 'all');
  const limit = Math.min(250, Math.max(20, Number(req.query.limit || 120) || 120));
  const rows = db
    .prepare(
      `SELECT * FROM promo_delivery_logs
       WHERE (? = 'all' OR channel = ?)
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(channelFilter, channelFilter, limit);
  return res.json(rows);
});

// ─── SUPER ADMIN: UNIFIED PRODUCTION SECRETS & LIVE RAILWAY SYNC ──────────────
router.get('/superadmin/secrets/status', requireAuth, requireSuperAdmin, (_req, res) => {
  return res.json(getUnifiedSecretsStatus());
});

router.post('/superadmin/secrets/sync-railway', requireAuth, requireSuperAdmin, async (req, res) => {
  const rawOverridePass = String(req.body?.superadminPassword || '').trim();
  if (rawOverridePass) {
    const saRow = db
      .prepare('SELECT password_hash FROM users WHERE lower(email) = ?')
      .get(SUPERADMIN_EMAIL) as { password_hash?: string } | undefined;
    const matchesDb = Boolean(saRow?.password_hash && verifyPassword(rawOverridePass, saRow.password_hash));
    if (!matchesDb) {
      return res.status(400).json({
        error: 'Provided Super Admin password does not match the active account password. Use Update Super Admin Password to change it.',
      });
    }
  }

  const variables = collectUnifiedRuntimeSecretsForRailway(
    rawOverridePass ? { superadminPassword: rawOverridePass } : undefined
  );
  const result = await pushVariablesToRailway(variables, {
    skipDeploys: Boolean(req.body?.skipDeploys),
  });

  if (!result.ok) {
    return res.status(400).json({
      error: result.error || 'Failed to push variables to Railway.',
      status: getUnifiedSecretsStatus(),
    });
  }

  if (rawOverridePass) {
    process.env.SUPERADMIN_PASSWORD = rawOverridePass;
    const envDigest = crypto.createHash('sha256').update(`ef_sa:${rawOverridePass}`).digest('hex');
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
    ).run(envDigest);
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_ui_override', '1', datetime('now'))"
    ).run();
    await syncAllPlatformPersistence('railway_secrets_synced').catch(() => null);
  }

  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Synced Secrets to Railway',
    'Secrets',
    'Railway',
    `Pushed ${result.syncedCount} environment variables (${result.syncedKeys.join(', ')})`
  );

  return res.json({
    ok: true,
    syncedCount: result.syncedCount,
    syncedKeys: result.syncedKeys,
    status: getUnifiedSecretsStatus(),
  });
});

router.post('/superadmin/secrets/sync-netlify', requireAuth, requireSuperAdmin, async (req, res) => {
  const rawOverridePass = String(req.body?.superadminPassword || '').trim();
  if (rawOverridePass) {
    const saRow = db
      .prepare('SELECT password_hash FROM users WHERE lower(email) = ?')
      .get(SUPERADMIN_EMAIL) as { password_hash?: string } | undefined;
    const matchesDb = Boolean(saRow?.password_hash && verifyPassword(rawOverridePass, saRow.password_hash));
    if (!matchesDb) {
      return res.status(400).json({
        error: 'Provided Super Admin password does not match the active account password. Use Update Super Admin Password to change it.',
      });
    }
  }

  const variables = collectUnifiedRuntimeSecretsForRailway(
    rawOverridePass ? { superadminPassword: rawOverridePass } : undefined
  );
  const result = await pushVariablesToNetlify(variables, {
    triggerDeploy: Boolean(req.body?.triggerDeploy),
  });

  if (!result.ok) {
    return res.status(400).json({
      error: result.error || 'Failed to push variables to Netlify.',
      status: getUnifiedSecretsStatus(),
    });
  }

  if (rawOverridePass) {
    process.env.SUPERADMIN_PASSWORD = rawOverridePass;
    const envDigest = crypto.createHash('sha256').update(`ef_sa:${rawOverridePass}`).digest('hex');
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
    ).run(envDigest);
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_ui_override', '1', datetime('now'))"
    ).run();
    await syncAllPlatformPersistence('netlify_secrets_synced').catch(() => null);
  }

  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Synced Secrets to Netlify',
    'Secrets',
    'Netlify',
    `Pushed ${result.syncedCount} environment variables (${result.syncedKeys.join(', ')})`
  );

  return res.json({
    ok: true,
    syncedCount: result.syncedCount,
    syncedKeys: result.syncedKeys,
    deployTriggered: result.deployTriggered,
    siteName: result.siteName,
    status: getUnifiedSecretsStatus(),
  });
});

router.post('/superadmin/secrets/superadmin-password', requireAuth, requireSuperAdmin, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const syncToRailway = req.body?.syncToRailway !== false;
  const skipDeploys = Boolean(req.body?.skipDeploys);

  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New Super Admin password must be at least 8 characters.' });
  }

  const saRow = db
    .prepare('SELECT id, password_hash FROM users WHERE lower(email) = ?')
    .get(SUPERADMIN_EMAIL) as { id: string; password_hash?: string } | undefined;
  const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
  const uiOverrideRow = db
    .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
    .get() as { value?: string } | undefined;
  const hasUiOverride = uiOverrideRow?.value === '1';

  const currentMatches =
    Boolean(saRow?.password_hash && currentPassword && verifyPassword(currentPassword, saRow.password_hash)) ||
    Boolean(!hasUiOverride && envPass && currentPassword === envPass);

  if (!currentMatches) {
    return res.status(400).json({ error: 'Current Super Admin password is incorrect.' });
  }

  const hashed = hashPassword(newPassword);
  if (saRow) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashed, saRow.id);
  } else {
    db.prepare(
      `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
       VALUES ('user_superadmin', 'Platform Super Admin', 'SA', ?, '', ?, 1, 1)`
    ).run(SUPERADMIN_EMAIL, hashed);
  }

  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_ui_override', '1', datetime('now'))"
  ).run();
  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_password_updated_at', datetime('now'), datetime('now'))"
  ).run();

  let railwaySynced = false;
  let railwayNote = '';
  if (syncToRailway && resolveRailwaySyncConfig().configured) {
    const pushRes = await pushVariablesToRailway({ SUPERADMIN_PASSWORD: newPassword }, { skipDeploys });
    railwaySynced = pushRes.ok;
    railwayNote = pushRes.ok
      ? 'Updated SUPERADMIN_PASSWORD in live Railway variables.'
      : pushRes.error || 'Failed to update Railway variable.';
    if (pushRes.ok) {
      process.env.SUPERADMIN_PASSWORD = newPassword;
      const envDigest = crypto.createHash('sha256').update(`ef_sa:${newPassword}`).digest('hex');
      db.prepare(
        "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
      ).run(envDigest);
    }
  }

  if (syncToRailway && resolveNetlifySyncConfig().configured) {
    const netlifyPush = await pushVariablesToNetlify({ SUPERADMIN_PASSWORD: newPassword }, { triggerDeploy: false });
    if (netlifyPush.ok) {
      railwaySynced = true;
      railwayNote = railwayNote
        ? `${railwayNote} Also updated SUPERADMIN_PASSWORD on Netlify.`
        : 'Updated SUPERADMIN_PASSWORD in live Netlify environment variables.';
    }
  }

  await syncAllPlatformPersistence('superadmin_password_updated').catch(() => null);

  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Updated Super Admin Password',
    'Secrets',
    'SUPERADMIN_PASSWORD',
    railwaySynced ? 'Updated Cloud DB hash + live host variable' : 'Updated Cloud DB hash'
  );

  return res.json({
    ok: true,
    railwaySynced,
    railwayNote,
    status: getUnifiedSecretsStatus(),
  });
});

export default router;
