import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { decryptSensitive, encryptSensitive, getLocalDataDir, isServerlessRuntime } from './crypto';
import { db, exportDatabaseBuffer, initDatabase, isLocalFileSqliteActive, replaceDatabaseFromBuffer } from './db';
import {
  type CloudflareD1Config,
  getEnvCloudflareD1Config,
  hydrateDatabaseFromCloudflareD1,
  hydratePlatformSecretsFromD1,
  syncDatabaseToCloudflareD1,
  syncPlatformSecretsToD1,
  validateCloudflareD1Config,
} from './cloudflareD1';
import {
  buildCloudflareR2Endpoint,
  DEFAULT_TRIGIS_ENDPOINT,
  fetchVaultObjectDetailed,
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
  normalizeBaseEndpointForBucket,
  putRemoteS3Object,
  type S3AddressingStyle,
  type S3StorageConfig,
} from './trigisVault';

export const MASTER_DB_GZ_KEY = 'platform/_database/easyfirms-master.db.gz';
export const PLATFORM_SECRETS_VAULT_KEY = 'platform/_secrets/easyfirms-platform-secrets.enc';
const DELETED_KEYS_META_KEY = 'deleted_integration_key_ids';
const LOCAL_VAULT_FILENAME = 'platform-secrets-vault.enc';

export interface CloudPersistenceSnapshotResult {
  ok: boolean;
  provider: string;
  routedTarget: 'TrigisAPI' | 'Cloudflare R2 + D1' | 'Cloudflare R2' | 'Cloudflare D1' | 'None';
  trigisAttempted: number;
  trigisFullCount: number;
  r2Synced: boolean;
  d1Synced: boolean;
  bytes: number;
  error?: string;
}

export interface PlatformVaultSyncResult {
  ok: boolean;
  targets: string[];
  error?: string;
}

export interface UnifiedPlatformSyncOutcome {
  ok: boolean;
  persistedToCloud: boolean;
  dbSynced: boolean;
  vaultSynced: boolean;
  cloudTarget: string;
  vaultTargets: string[];
  bootstrappedInEnv: boolean;
  warning: string;
  error?: string;
}

interface CloudRuntimeState {
  initialized: boolean;
  lastHydratedFrom: 'TrigisAPI' | 'Cloudflare R2' | 'Cloudflare D1' | 'Fresh Schema Seed';
  lastHydratedAt: string;
  hydrationBlockedByError: boolean;
  lastSyncedAt: string;
  lastSyncTarget: string;
  lastSyncBytes: number;
  lastSyncCount: number;
  lastError: string;
  lastVaultSyncAt: string;
  lastVaultSyncTargets: string[];
  lastVaultSyncError: string;
}

const runtimeState: CloudRuntimeState = {
  initialized: false,
  lastHydratedFrom: 'Fresh Schema Seed',
  lastHydratedAt: '',
  hydrationBlockedByError: false,
  lastSyncedAt: '',
  lastSyncTarget: 'Unconfigured',
  lastSyncBytes: 0,
  lastSyncCount: 0,
  lastError: '',
  lastVaultSyncAt: '',
  lastVaultSyncTargets: [],
  lastVaultSyncError: '',
};

export function hasConfiguredEnvBootstrap(): {
  trigis: boolean;
  cloudflareR2: boolean;
  cloudflareD1: boolean;
  any: boolean;
} {
  const trigis = Boolean(getEnvTrigisConfig());
  const cloudflareR2 = Boolean(getEnvCloudflareR2Config());
  const cloudflareD1 = Boolean(getEnvCloudflareD1Config());
  return {
    trigis,
    cloudflareR2,
    cloudflareD1,
    any: trigis || cloudflareR2 || cloudflareD1,
  };
}

export function parseAllProviderS3Keys(provider: 'TrigisAPI' | 'Cloudflare R2', includeFull = false): S3StorageConfig[] {
  const statusFilter = includeFull ? "status != 'Error'" : "status NOT IN ('Full', 'Error')";
  const rows = db
    .prepare(
      `SELECT id, firm_id, provider, label, config_enc, is_active, status, capacity_mb, used_bytes
       FROM integration_keys
       WHERE provider = ? AND ${statusFilter}
       ORDER BY is_active DESC, created_at ASC`
    )
    .all(provider) as any[];

  const configs: S3StorageConfig[] = [];
  for (const row of rows) {
    try {
      const raw = decryptSensitive(row.config_enc);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed.accessKeyId || !parsed.secretAccessKey || !parsed.bucket) continue;
      const bucket = String(parsed.bucket).trim();
      const endpoint =
        provider === 'Cloudflare R2'
          ? buildCloudflareR2Endpoint(parsed.accountId, parsed.endpoint)
          : normalizeBaseEndpointForBucket(parsed.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
      configs.push({
        id: row.id,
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
      });
    } catch {
      // ignore invalid row
    }
  }

  const envCfg = provider === 'Cloudflare R2' ? getEnvCloudflareR2Config() : getEnvTrigisConfig();
  if (envCfg) {
    const dup = configs.some(
      (c) => c.bucket === envCfg.bucket && c.accessKeyId === envCfg.accessKeyId && c.endpoint === envCfg.endpoint
    );
    if (!dup) configs.push(envCfg);
  }
  return configs;
}

export function parseAllCloudflareD1Keys(includeFull = false): CloudflareD1Config[] {
  const statusFilter = includeFull ? "status != 'Error'" : "status NOT IN ('Full', 'Error')";
  const rows = db
    .prepare(
      `SELECT id, label, config_enc, is_active, status, capacity_mb, used_bytes
       FROM integration_keys
       WHERE provider = 'Cloudflare D1' AND ${statusFilter}
       ORDER BY is_active DESC, created_at ASC`
    )
    .all() as any[];

  const configs: CloudflareD1Config[] = [];
  for (const row of rows) {
    try {
      const raw = decryptSensitive(row.config_enc);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const cfg: CloudflareD1Config = {
        id: row.id,
        label: String(row.label || parsed.label || 'Cloudflare D1'),
        accountId: String(parsed.accountId || '').trim(),
        databaseId: String(parsed.databaseId || '').trim(),
        apiToken: String(parsed.apiToken || '').trim(),
        capacityMb: Number(row.capacity_mb || parsed.capacityMb || 500),
        usedBytes: Number(row.used_bytes || 0),
      };
      validateCloudflareD1Config(cfg);
      configs.push(cfg);
    } catch {
      // ignore invalid row
    }
  }

  const envD1 = getEnvCloudflareD1Config();
  if (envD1) {
    const dup = configs.some((c) => c.databaseId === envD1.databaseId && c.accountId === envD1.accountId);
    if (!dup) configs.push(envD1);
  }
  return configs;
}

export function hasConfiguredCloudTargets(): boolean {
  const envConfigured = Boolean(getEnvTrigisConfig() || getEnvCloudflareR2Config() || getEnvCloudflareD1Config());
  if (envConfigured) return true;
  const row = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM integration_keys
       WHERE provider IN ('TrigisAPI', 'Cloudflare R2', 'Cloudflare D1')
         AND status != 'Error'`
    )
    .get() as { cnt: number };
  return Number(row?.cnt || 0) > 0;
}

function updateIntegrationKeyState(
  keyId: string | undefined,
  status: 'Connected' | 'Full' | 'Error',
  isActive: boolean,
  lastError = '',
  usedBytesDelta = 0
) {
  if (!keyId) return;
  const keyRow = db
    .prepare("SELECT firm_id, provider, COALESCE(assignment_scope, 'free_trial') as assignment_scope, COALESCE(assigned_firm_id, '') as assigned_firm_id FROM integration_keys WHERE id = ?")
    .get(keyId) as { firm_id: string; provider: string; assignment_scope: string; assigned_firm_id: string } | undefined;
  if (!keyRow) return;

  if (isActive) {
    db.prepare(
      `UPDATE integration_keys
       SET is_active = 0
       WHERE provider = ? AND COALESCE(assignment_scope, 'free_trial') = ? AND COALESCE(assigned_firm_id, '') = ?`
    ).run(keyRow.provider, keyRow.assignment_scope, keyRow.assigned_firm_id);
  }

  db.prepare(
    `UPDATE integration_keys
     SET status = ?,
         is_active = ?,
         last_error = ?,
         last_tested_at = datetime('now'),
         used_bytes = CASE WHEN ? > 0 THEN ? ELSE used_bytes + ? END
     WHERE id = ?`
  ).run(
    status,
    isActive ? 1 : 0,
    lastError,
    usedBytesDelta < 0 ? 1 : 0,
    usedBytesDelta < 0 ? 0 : usedBytesDelta,
    usedBytesDelta > 0 ? usedBytesDelta : 0,
    keyId
  );

  if (isActive) {
    const configRow = db.prepare('SELECT config_enc, created_by FROM integration_keys WHERE id = ?').get(keyId) as any;
    db.prepare(
      `INSERT INTO integrations (id, firm_id, provider, status, config_enc, connected_by, last_tested_at, last_error)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?)
       ON CONFLICT(firm_id, provider) DO UPDATE SET
         status = excluded.status,
         config_enc = excluded.config_enc,
         last_tested_at = datetime('now'),
         last_error = excluded.last_error`
    ).run(
      `int_${keyId}`,
      keyRow.firm_id,
      keyRow.provider,
      status === 'Error' ? 'Error' : 'Connected',
      configRow?.config_enc || '',
      configRow?.created_by || 'System Failover',
      lastError
    );
  }
}

export function markPlatformSecretsUpdated(timestampIso?: string): string {
  const ts = timestampIso || new Date().toISOString();
  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('vault_updated_at', ?, ?)"
  ).run(ts, ts);
  return ts;
}

function dedupeS3Configs(list: S3StorageConfig[]): S3StorageConfig[] {
  const seen = new Set<string>();
  const out: S3StorageConfig[] = [];
  for (const cfg of list) {
    const sig = `${cfg.provider || ''}|${cfg.endpoint || ''}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(cfg);
  }
  return out;
}

function dedupeD1Configs(list: CloudflareD1Config[]): CloudflareD1Config[] {
  const seen = new Set<string>();
  const out: CloudflareD1Config[] = [];
  for (const cfg of list) {
    const sig = `${cfg.accountId}|${cfg.databaseId}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(cfg);
  }
  return out;
}

interface ParsedPlatformVault {
  version: number;
  updatedAt: string;
  deleted_integration_key_ids?: string[];
  superadmin?: { id: string; password_hash: string } | null;
  platform_secrets_meta?: Array<{ key: string; value: string; updated_at?: string }>;
  firms?: any[];
  integration_keys?: any[];
  integrations?: any[];
  famgateway_keys?: any[];
  famgateway_integrations?: any[];
}

function getLocalEncryptedVaultPath(): string | null {
  const dir = getLocalDataDir();
  return dir ? path.join(dir, LOCAL_VAULT_FILENAME) : null;
}

export function getDeletedIntegrationKeyIds(): Set<string> {
  try {
    const row = db
      .prepare('SELECT value FROM platform_secrets_meta WHERE key = ?')
      .get(DELETED_KEYS_META_KEY) as { value?: string } | undefined;
    if (!row?.value) return new Set();
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

export function saveDeletedIntegrationKeyIds(ids: Iterable<string>): string[] {
  const list = Array.from(new Set(Array.from(ids).map((v) => String(v || '').trim()).filter(Boolean))).slice(-500);
  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES (?, ?, datetime('now'))"
  ).run(DELETED_KEYS_META_KEY, JSON.stringify(list));
  return list;
}

export function recordDeletedIntegrationKeyId(keyId: string): void {
  const cleanId = String(keyId || '').trim();
  if (!cleanId) return;
  const set = getDeletedIntegrationKeyIds();
  set.add(cleanId);
  saveDeletedIntegrationKeyIds(set);
  markPlatformSecretsUpdated();
}

export function clearDeletedIntegrationKeyId(keyId: string): void {
  const cleanId = String(keyId || '').trim();
  if (!cleanId) return;
  const set = getDeletedIntegrationKeyIds();
  if (set.delete(cleanId)) {
    saveDeletedIntegrationKeyIds(set);
  }
}

function captureCurrentDbVaultSnapshot(): ParsedPlatformVault {
  const saUser = db
    .prepare("SELECT id, password_hash FROM users WHERE lower(email) = 'admin@easyfirms.in'")
    .get() as { id: string; password_hash?: string } | undefined;

  const existingVaultMeta = db
    .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'vault_updated_at'")
    .get() as { value?: string } | undefined;
  const updatedAt = existingVaultMeta?.value?.trim() || markPlatformSecretsUpdated();

  const metaRows = db
    .prepare('SELECT key, value, updated_at FROM platform_secrets_meta')
    .all() as Array<{ key: string; value: string; updated_at: string }>;
  const allKeys = db.prepare('SELECT * FROM integration_keys ORDER BY created_at ASC').all() as any[];
  const allIntegrations = db.prepare('SELECT * FROM integrations ORDER BY provider ASC').all() as any[];
  const deletedIds = Array.from(getDeletedIntegrationKeyIds());

  const firmIdSet = new Set<string>();
  for (const k of allKeys) {
    if (k?.firm_id) firmIdSet.add(String(k.firm_id));
    if (k?.assigned_firm_id) firmIdSet.add(String(k.assigned_firm_id));
  }
  for (const i of allIntegrations) {
    if (i?.firm_id) firmIdSet.add(String(i.firm_id));
  }
  const firmIds = Array.from(firmIdSet);
  const firmRefs =
    firmIds.length > 0
      ? (db
          .prepare(
            `SELECT id, name, firm_type, gstin, pan, city, phone, email, plan_code, trial_ends_at,
                    storage_quota_mb, whatsapp_free_msgs_used, whatsapp_free_msgs_limit, created_at
             FROM firms WHERE id IN (${firmIds.map(() => '?').join(', ')})`
          )
          .all(...firmIds) as any[])
      : [];

  return {
    version: 3,
    updatedAt,
    deleted_integration_key_ids: deletedIds,
    superadmin: saUser?.password_hash ? { id: saUser.id, password_hash: saUser.password_hash } : null,
    platform_secrets_meta: metaRows,
    firms: firmRefs,
    integration_keys: allKeys,
    integrations: allIntegrations,
    famgateway_keys: allKeys.filter((k) => k.provider === 'FamGateway'),
    famgateway_integrations: allIntegrations.filter((i) => i.provider === 'FamGateway'),
  };
}

function writeLocalEncryptedVaultFile(encryptedText: string): boolean {
  const vaultPath = getLocalEncryptedVaultPath();
  if (!vaultPath || !encryptedText) return false;
  try {
    const tmpPath = `${vaultPath}.tmp`;
    fs.writeFileSync(tmpPath, encryptedText, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, vaultPath);
    return true;
  } catch {
    return false;
  }
}

function readLocalEncryptedVaultCandidate(): ParsedPlatformVault | null {
  const vaultPath = getLocalEncryptedVaultPath();
  if (!vaultPath) return null;
  try {
    if (!fs.existsSync(vaultPath)) return null;
    const raw = fs.readFileSync(vaultPath, 'utf8');
    if (!raw.trim()) return null;
    return parseEncryptedVaultEnvelope(raw);
  } catch {
    return null;
  }
}

export async function syncPlatformSecretsToCloudVaultDetailed(): Promise<PlatformVaultSyncResult> {
  try {
    // Safety: Before writing a vault snapshot, merge any remote vault keys first if local DB has zero keys and zero tombstones
    const localCountRow = db.prepare('SELECT COUNT(*) as cnt FROM integration_keys').get() as { cnt: number };
    const localCount = Number(localCountRow?.cnt || 0);
    const localTombstones = getDeletedIntegrationKeyIds();
    if (localCount === 0 && localTombstones.size === 0) {
      await hydratePlatformSecretsFromCloud().catch(() => 0);
    }

    const snapshot = captureCurrentDbVaultSnapshot();
    const encryptedText = encryptSensitive(JSON.stringify(snapshot));
    const encryptedBuf = Buffer.from(encryptedText, 'utf8');

    // Always mirror encrypted vault to durable local disk when available
    writeLocalEncryptedVaultFile(encryptedText);

    const s3Targets = dedupeS3Configs([
      ...parseAllProviderS3Keys('TrigisAPI', false),
      ...parseAllProviderS3Keys('Cloudflare R2', false),
    ]);
    const d1Targets = dedupeD1Configs(parseAllCloudflareD1Keys(false));

    const syncedTargets: string[] = [];
    const errors: string[] = [];

    for (const cfg of s3Targets) {
      const res = await putRemoteS3Object(PLATFORM_SECRETS_VAULT_KEY, encryptedBuf, 'application/octet-stream', cfg);
      if (res.ok) {
        syncedTargets.push(`${cfg.provider} (${cfg.label || cfg.bucket})`);
      } else if (res.error) {
        errors.push(`${cfg.provider} (${cfg.bucket}): ${res.error}`);
      }
    }

    for (const d1Cfg of d1Targets) {
      const res = await syncPlatformSecretsToD1(d1Cfg, encryptedText, snapshot.updatedAt);
      if (res.ok) {
        syncedTargets.push(`Cloudflare D1 (${d1Cfg.label || d1Cfg.databaseId.slice(0, 8)})`);
      } else if (res.error) {
        errors.push(`Cloudflare D1 (${d1Cfg.databaseId.slice(0, 8)}): ${res.error}`);
      }
    }

    if (syncedTargets.length > 0) {
      runtimeState.lastVaultSyncAt = new Date().toISOString();
      runtimeState.lastVaultSyncTargets = syncedTargets;
      runtimeState.lastVaultSyncError = '';
      return { ok: true, targets: syncedTargets };
    }

    const errMsg = errors.join(' | ') || 'No healthy S3 or Cloudflare D1 vault targets available.';
    runtimeState.lastVaultSyncTargets = [];
    runtimeState.lastVaultSyncError = errMsg;
    return { ok: false, targets: [], error: errMsg };
  } catch (err: any) {
    const errMsg = err?.message || 'Unable to sync platform secrets vault.';
    runtimeState.lastVaultSyncTargets = [];
    runtimeState.lastVaultSyncError = errMsg;
    return { ok: false, targets: [], error: errMsg };
  }
}

export async function syncPlatformSecretsToCloudVault(): Promise<boolean> {
  const res = await syncPlatformSecretsToCloudVaultDetailed();
  return res.ok;
}

function parseEncryptedVaultEnvelope(encryptedText: string): ParsedPlatformVault | null {
  try {
    const plain = decryptSensitive(encryptedText.trim());
    if (!plain) return null;
    const parsed = JSON.parse(plain) as ParsedPlatformVault;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...parsed,
      version: Number(parsed.version || 1),
      updatedAt: String(parsed.updatedAt || ''),
    };
  } catch {
    return null;
  }
}

function toEpochMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function ensureFirmRefsPresent(firms?: any[]) {
  if (!Array.isArray(firms) || firms.length === 0) return;
  const insertFirm = db.prepare(
    `INSERT OR IGNORE INTO firms
     (id, name, firm_type, gstin, pan, city, phone, email, plan_code, trial_ends_at,
      storage_quota_mb, whatsapp_free_msgs_used, whatsapp_free_msgs_limit, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
  );
  for (const f of firms) {
    if (!f?.id) continue;
    insertFirm.run(
      f.id,
      f.name || 'Practice Workspace',
      f.firm_type || 'Chartered Accountants',
      f.gstin || '',
      f.pan || '',
      f.city || '',
      f.phone || '',
      f.email || '',
      f.plan_code || 'free_trial',
      f.trial_ends_at || '',
      Number(f.storage_quota_mb || 2048),
      Number(f.whatsapp_free_msgs_used || 0),
      Number(f.whatsapp_free_msgs_limit || 90),
      f.created_at || null
    );
  }
}

function extractTombstonesFromVault(vault: ParsedPlatformVault): string[] {
  const out = new Set<string>();
  if (Array.isArray(vault.deleted_integration_key_ids)) {
    for (const id of vault.deleted_integration_key_ids) {
      const clean = String(id || '').trim();
      if (clean) out.add(clean);
    }
  }
  if (Array.isArray(vault.platform_secrets_meta)) {
    const row = vault.platform_secrets_meta.find((m) => m?.key === DELETED_KEYS_META_KEY);
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            const clean = String(id || '').trim();
            if (clean) out.add(clean);
          }
        }
      } catch {
        // ignore malformed tombstone meta
      }
    }
  }
  return Array.from(out);
}

function ensureFallbackFirmForOrphanKey(preferredFirmId?: string): string {
  const clean = String(preferredFirmId || '').trim();
  if (clean) {
    const exists = db.prepare('SELECT id FROM firms WHERE id = ?').get(clean) as { id: string } | undefined;
    if (exists) return exists.id;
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

/**
 * Merges one or more decrypted platform vaults into the active database WITHOUT deleting
 * any existing API keys except those explicitly recorded in `deleted_integration_key_ids`
 * tombstones (created strictly by manual Super Admin deletion).
 */
function mergePlatformVaultCandidatesIntoDb(candidates: ParsedPlatformVault[]): number {
  if (candidates.length === 0) return 0;

  // Sort oldest -> newest so newer updates win per-key, while all non-deleted keys union cleanly
  const ordered = [...candidates].sort((a, b) => {
    const diff = toEpochMs(a.updatedAt) - toEpochMs(b.updatedAt);
    if (diff !== 0) return diff;
    return (a.version || 1) - (b.version || 1);
  });

  let mergedKeyCount = 0;

  db.transaction(() => {
    const combinedTombstones = getDeletedIntegrationKeyIds();
    for (const v of ordered) {
      for (const tid of extractTombstonesFromVault(v)) {
        combinedTombstones.add(tid);
      }
    }

    // Apply tombstones ONLY for keys explicitly deleted by Super Admin
    for (const tid of combinedTombstones) {
      db.prepare('DELETE FROM integration_keys WHERE id = ?').run(tid);
    }

    const existingRows = db.prepare('SELECT * FROM integration_keys').all() as any[];
    const existingById = new Map<string, any>();
    for (const r of existingRows) {
      existingById.set(String(r.id), r);
    }

    const localMetaUpdatedAtMap = new Map<string, number>();
    const metaRowsCurrent = db
      .prepare('SELECT key, updated_at FROM platform_secrets_meta')
      .all() as Array<{ key: string; updated_at?: string }>;
    for (const m of metaRowsCurrent) {
      localMetaUpdatedAtMap.set(m.key, toEpochMs(m.updated_at));
    }

    const upsertMeta = db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES (?, ?, COALESCE(?, datetime('now')))"
    );
    const upsertKey = db.prepare(
      `INSERT OR REPLACE INTO integration_keys
       (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status,
        capacity_mb, used_bytes, assignment_scope, assigned_firm_id, last_tested_at, last_error, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const upsertInt = db.prepare(
      `INSERT INTO integrations (id, firm_id, provider, status, config_enc, connected_by, last_tested_at, last_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(firm_id, provider) DO UPDATE SET
         status = CASE WHEN excluded.status = 'Not connected' AND integrations.status = 'Connected' THEN integrations.status ELSE excluded.status END,
         config_enc = CASE WHEN excluded.config_enc = '' AND integrations.config_enc != '' THEN integrations.config_enc ELSE excluded.config_enc END,
         connected_by = COALESCE(NULLIF(excluded.connected_by, ''), integrations.connected_by),
         last_tested_at = CASE WHEN excluded.last_tested_at != '' THEN excluded.last_tested_at ELSE integrations.last_tested_at END,
         last_error = excluded.last_error`
    );

    const localVaultMs = localMetaUpdatedAtMap.get('vault_updated_at') || 0;

    for (const vault of ordered) {
      ensureFirmRefsPresent(vault.firms);

      const vaultMs = toEpochMs(vault.updatedAt);
      if (Array.isArray(vault.platform_secrets_meta)) {
        for (const row of vault.platform_secrets_meta) {
          if (!row?.key) continue;
          if (row.key === DELETED_KEYS_META_KEY) continue;
          if (row.key === 'vault_updated_at' && localVaultMs >= vaultMs) continue;
          const existingRowMs = localMetaUpdatedAtMap.get(row.key) || 0;
          const candidateRowMs = Math.max(toEpochMs(row.updated_at), vaultMs);
          if (existingRowMs > 0 && candidateRowMs > 0 && existingRowMs > candidateRowMs) {
            continue;
          }
          upsertMeta.run(row.key, row.value ?? '', row.updated_at || vault.updatedAt || null);
          if (candidateRowMs > existingRowMs) {
            localMetaUpdatedAtMap.set(row.key, candidateRowMs);
          }
        }
      }

      const deletedDesktopRow = db
        .prepare("SELECT value, updated_at FROM platform_secrets_meta WHERE key = 'deleted_desktop_tigris_at'")
        .get() as { value?: string; updated_at?: string } | undefined;
      const savedDesktopRow = db
        .prepare("SELECT updated_at FROM platform_secrets_meta WHERE key = 'desktop_tigris_release_cfg'")
        .get() as { updated_at?: string } | undefined;
      if (deletedDesktopRow && savedDesktopRow) {
        const delMs = Math.max(toEpochMs(deletedDesktopRow.value), toEpochMs(deletedDesktopRow.updated_at));
        const cfgMs = toEpochMs(savedDesktopRow.updated_at);
        if (delMs >= cfgMs) {
          db.prepare("DELETE FROM platform_secrets_meta WHERE key = 'desktop_tigris_release_cfg'").run();
        }
      }

      if (vault.superadmin?.password_hash) {
        const existingSa = db
          .prepare("SELECT id, password_hash FROM users WHERE lower(email) = 'admin@easyfirms.in'")
          .get() as { id: string; password_hash?: string } | undefined;
        const saOverrideNewer = localVaultMs > 0 && vaultMs > 0 && localVaultMs > vaultMs && Boolean(existingSa?.password_hash);
        if (!saOverrideNewer) {
          if (existingSa) {
            db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
              vault.superadmin.password_hash,
              existingSa.id
            );
          } else {
            db.prepare(
              `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
               VALUES (?, 'Platform Super Admin', 'SA', 'admin@easyfirms.in', '', ?, 1, 1)`
            ).run(vault.superadmin.id || 'user_superadmin', vault.superadmin.password_hash);
          }
        }
      }

      const keysList =
        vault.version >= 2 && Array.isArray(vault.integration_keys)
          ? vault.integration_keys
          : Array.isArray(vault.famgateway_keys)
            ? vault.famgateway_keys.map((k) => ({ ...k, provider: k.provider || 'FamGateway' }))
            : [];

      for (const k of keysList) {
        const keyId = String(k?.id || '').trim();
        if (!keyId || !k?.provider || combinedTombstones.has(keyId)) continue;

        const existingLocal = existingById.get(keyId);
        // If local already has this key and local vault timestamp is strictly newer than this candidate, keep local version
        if (existingLocal && localVaultMs > 0 && vaultMs > 0 && localVaultMs > vaultMs) {
          continue;
        }

        const resolvedFirmId = ensureFirmRefsPresentAndFindFirm(k.firm_id);
        upsertKey.run(
          keyId,
          resolvedFirmId,
          k.provider,
          k.label || k.provider,
          k.key_preview || '',
          k.endpoint_or_target || '',
          k.config_enc || '',
          Number(k.is_active || 0),
          k.status || 'Configured',
          Number(k.capacity_mb || 0),
          Number(k.used_bytes || 0),
          k.assignment_scope || 'free_trial',
          k.assigned_firm_id || '',
          k.last_tested_at || '',
          k.last_error || '',
          k.created_by || 'Super Admin',
          k.created_at || new Date().toISOString()
        );
        existingById.set(keyId, k);
        mergedKeyCount++;
      }

      if (Array.isArray(vault.integrations)) {
        for (const row of vault.integrations) {
          if (!row?.id || !row?.provider) continue;
          const resolvedFirmId = ensureFallbackFirmForOrphanKey(row.firm_id);
          upsertInt.run(
            row.id,
            resolvedFirmId,
            row.provider,
            row.status || 'Not connected',
            row.config_enc || '',
            row.connected_by || 'Super Admin',
            row.last_tested_at || '',
            row.last_error || ''
          );
        }
      }
    }

    saveDeletedIntegrationKeyIds(combinedTombstones);
  })();

  return mergedKeyCount;
}

function ensureFirmRefsPresentAndFindFirm(firmId?: string): string {
  return ensureFallbackFirmForOrphanKey(firmId);
}

let inFlightVaultHydration: Promise<number> | null = null;

async function hydratePlatformSecretsFromCloud(): Promise<number> {
  if (inFlightVaultHydration) {
    return inFlightVaultHydration;
  }
  inFlightVaultHydration = (async () => {
    const candidates: ParsedPlatformVault[] = [];

    const localDiskVault = readLocalEncryptedVaultCandidate();
    if (localDiskVault) {
      candidates.push(localDiskVault);
    }

    const s3Targets = dedupeS3Configs([
      ...([getEnvTrigisConfig(), getEnvCloudflareR2Config()].filter(Boolean) as S3StorageConfig[]),
      ...parseAllProviderS3Keys('TrigisAPI', false),
      ...parseAllProviderS3Keys('Cloudflare R2', false),
    ]);
    const d1Targets = dedupeD1Configs([
      ...([getEnvCloudflareD1Config()].filter(Boolean) as CloudflareD1Config[]),
      ...parseAllCloudflareD1Keys(false),
    ]);

    for (const cfg of s3Targets) {
      try {
        const res = await fetchVaultObjectDetailed(PLATFORM_SECRETS_VAULT_KEY, [cfg]);
        if (!res.buffer || res.buffer.length === 0) continue;
        const parsed = parseEncryptedVaultEnvelope(res.buffer.toString('utf8'));
        if (parsed) candidates.push(parsed);
      } catch {
        // ignore failed S3 vault read
      }
    }

    for (const d1Cfg of d1Targets) {
      try {
        const d1Vault = await hydratePlatformSecretsFromD1(d1Cfg);
        if (!d1Vault.encryptedEnvelope) continue;
        const parsed = parseEncryptedVaultEnvelope(d1Vault.encryptedEnvelope);
        if (parsed) {
          if (!parsed.updatedAt && d1Vault.updatedAt) parsed.updatedAt = d1Vault.updatedAt;
          candidates.push(parsed);
        }
      } catch {
        // ignore failed D1 vault read
      }
    }

    if (candidates.length === 0) return 0;

    const merged = mergePlatformVaultCandidatesIntoDb(candidates);
    const totalKeysRow = db.prepare('SELECT COUNT(*) as cnt FROM integration_keys').get() as { cnt: number };
    const totalKeys = Number(totalKeysRow?.cnt || 0);

    // Ensure local encrypted backup reflects the unioned set
    if (totalKeys > 0) {
      const snapshot = captureCurrentDbVaultSnapshot();
      writeLocalEncryptedVaultFile(encryptSensitive(JSON.stringify(snapshot)));
    }

    return Math.max(merged, totalKeys);
  })().finally(() => {
    inFlightVaultHydration = null;
  });

  return inFlightVaultHydration;
}

let lastVaultRefreshMs = 0;

export async function refreshPlatformSecretsFromCloudIfStale(maxAgeMs = 3000): Promise<void> {
  if (!runtimeState.initialized) return;

  const now = Date.now();
  if (maxAgeMs > 0 && now - lastVaultRefreshMs < maxAgeMs) return;
  lastVaultRefreshMs = now;
  await hydratePlatformSecretsFromCloud().catch(() => 0);
}

export async function hydrateDatabaseOnStartup(): Promise<{
  hydrated: boolean;
  source: CloudRuntimeState['lastHydratedFrom'];
  detail: string;
  blockedByError?: boolean;
}> {
  // Initialize schema on active DB first so local disk SQLite tables are readable
  initDatabase();

  // Capture any pre-existing local keys/vault BEFORE remote DB replacement could swap the DB file
  const preExistingLocalCandidates: ParsedPlatformVault[] = [];
  const localDiskVault = readLocalEncryptedVaultCandidate();
  if (localDiskVault) {
    preExistingLocalCandidates.push(localDiskVault);
  }
  try {
    const localKeysPre = db.prepare('SELECT COUNT(*) as cnt FROM integration_keys').get() as { cnt: number };
    const localTombPre = getDeletedIntegrationKeyIds();
    if (Number(localKeysPre?.cnt || 0) > 0 || localTombPre.size > 0) {
      preExistingLocalCandidates.push(captureCurrentDbVaultSnapshot());
    }
  } catch {
    // ignore pre-read error
  }

  const envTrigis = getEnvTrigisConfig();
  const envR2 = getEnvCloudflareR2Config();
  const envD1 = getEnvCloudflareD1Config();

  // Also check any Trigis / R2 / D1 keys already persisted in local durable SQLite or local encrypted vault
  if (preExistingLocalCandidates.length > 0) {
    mergePlatformVaultCandidatesIntoDb(preExistingLocalCandidates);
  }

  runtimeState.hydrationBlockedByError = false;
  let hadTransientError = false;
  const bootErrors: string[] = [];

  // 1. Primary cloud boot hydration: TrigisAPI compressed master DB
  const trigisHydrateCfg = envTrigis || parseAllProviderS3Keys('TrigisAPI', false)[0] || null;
  if (trigisHydrateCfg) {
    try {
      const trigisRes = await fetchVaultObjectDetailed(MASTER_DB_GZ_KEY, [trigisHydrateCfg]);
      if (trigisRes.buffer && trigisRes.buffer.length > 0) {
        const rawDb = zlib.gunzipSync(trigisRes.buffer);
        replaceDatabaseFromBuffer(rawDb);
        initDatabase();
        if (preExistingLocalCandidates.length > 0) {
          mergePlatformVaultCandidatesIntoDb(preExistingLocalCandidates);
        }
        await hydratePlatformSecretsFromCloud();
        runtimeState.initialized = true;
        runtimeState.lastHydratedFrom = 'TrigisAPI';
        runtimeState.lastHydratedAt = new Date().toISOString();
        runtimeState.lastSyncTarget = `TrigisAPI (${trigisHydrateCfg.bucket})`;
        runtimeState.lastError = '';
        return { hydrated: true, source: 'TrigisAPI', detail: `Hydrated ${rawDb.length} bytes from TrigisAPI`, blockedByError: false };
      }
      if (!trigisRes.notFound && trigisRes.error) {
        hadTransientError = true;
        bootErrors.push(`TrigisAPI: ${trigisRes.error}`);
      }
    } catch (err) {
      hadTransientError = true;
      bootErrors.push(`TrigisAPI: ${err instanceof Error ? err.message : 'hydration failed'}`);
    }
  }

  // 2. Secondary cloud boot hydration: Cloudflare R2 compressed master DB
  const r2HydrateCfg = envR2 || parseAllProviderS3Keys('Cloudflare R2', false)[0] || null;
  if (r2HydrateCfg) {
    try {
      const r2Res = await fetchVaultObjectDetailed(MASTER_DB_GZ_KEY, [r2HydrateCfg]);
      if (r2Res.buffer && r2Res.buffer.length > 0) {
        const rawDb = zlib.gunzipSync(r2Res.buffer);
        replaceDatabaseFromBuffer(rawDb);
        initDatabase();
        if (preExistingLocalCandidates.length > 0) {
          mergePlatformVaultCandidatesIntoDb(preExistingLocalCandidates);
        }
        await hydratePlatformSecretsFromCloud();
        runtimeState.initialized = true;
        runtimeState.lastHydratedFrom = 'Cloudflare R2';
        runtimeState.lastHydratedAt = new Date().toISOString();
        runtimeState.lastSyncTarget = `Cloudflare R2 (${r2HydrateCfg.bucket})`;
        runtimeState.lastError = '';
        return { hydrated: true, source: 'Cloudflare R2', detail: `Hydrated ${rawDb.length} bytes from Cloudflare R2`, blockedByError: false };
      }
      if (!r2Res.notFound && r2Res.error) {
        hadTransientError = true;
        bootErrors.push(`Cloudflare R2: ${r2Res.error}`);
      }
    } catch (err) {
      hadTransientError = true;
      bootErrors.push(`Cloudflare R2: ${err instanceof Error ? err.message : 'hydration failed'}`);
    }
  }

  // 3. Tertiary cloud boot hydration: Cloudflare D1 REST API
  const d1HydrateCfg = envD1 || parseAllCloudflareD1Keys(false)[0] || null;
  if (d1HydrateCfg) {
    try {
      const d1Res = await hydrateDatabaseFromCloudflareD1(d1HydrateCfg);
      if (d1Res.ok) {
        initDatabase();
        if (preExistingLocalCandidates.length > 0) {
          mergePlatformVaultCandidatesIntoDb(preExistingLocalCandidates);
        }
        await hydratePlatformSecretsFromCloud();
        runtimeState.initialized = true;
        runtimeState.lastHydratedFrom = 'Cloudflare D1';
        runtimeState.lastHydratedAt = new Date().toISOString();
        runtimeState.lastSyncTarget = `Cloudflare D1 (${d1HydrateCfg.databaseId.slice(0, 8)}…)`;
        runtimeState.lastError = '';
        return {
          hydrated: true,
          source: 'Cloudflare D1',
          detail: `Hydrated ${d1Res.rowsRestored} rows across ${d1Res.tablesRestored} tables from Cloudflare D1`,
          blockedByError: false,
        };
      }
      if (!d1Res.empty && d1Res.error) {
        hadTransientError = true;
        bootErrors.push(`Cloudflare D1: ${d1Res.error}`);
      }
    } catch (err) {
      hadTransientError = true;
      bootErrors.push(`Cloudflare D1: ${err instanceof Error ? err.message : 'hydration failed'}`);
    }
  }

  const restoredKeys = await hydratePlatformSecretsFromCloud();
  runtimeState.initialized = true;
  runtimeState.lastHydratedFrom = 'Fresh Schema Seed';
  runtimeState.lastHydratedAt = new Date().toISOString();

  if (hadTransientError) {
    runtimeState.hydrationBlockedByError = true;
    runtimeState.lastError =
      `Protected remote backup from overwrite after startup fetch error (${bootErrors.join(' | ')})`;
    return {
      hydrated: restoredKeys > 0,
      source: 'Fresh Schema Seed',
      detail: runtimeState.lastError,
      blockedByError: true,
    };
  }

  return {
    hydrated: restoredKeys > 0,
    source: 'Fresh Schema Seed',
    detail:
      restoredKeys > 0
        ? `Restored ${restoredKeys} integration key(s) from durable local / encrypted Cloud Vault`
        : isLocalFileSqliteActive()
          ? 'Initialized durable local SQLite database'
          : 'Started fresh ephemeral query mirror',
    blockedByError: false,
  };
}

let inFlightCommit: Promise<CloudPersistenceSnapshotResult> | null = null;
let queuedCommitRequested = false;

async function executeCloudDatabaseSnapshot(options?: {
  reason?: string;
  forceCloudflareFailover?: boolean;
}): Promise<CloudPersistenceSnapshotResult> {
  const rawBuf = exportDatabaseBuffer();
  const gzBuf = zlib.gzipSync(rawBuf, { level: 6 });

  const trigisKeys = parseAllProviderS3Keys('TrigisAPI', false);
  const r2Keys = parseAllProviderS3Keys('Cloudflare R2', false);
  const d1Keys = parseAllCloudflareD1Keys(false);

  let trigisAttempted = 0;
  let trigisFullCount = 0;
  const errors: string[] = [];

  // Step 1: Primary storage on TrigisAPI (auto-rotate across all Trigis keys when full)
  if (!options?.forceCloudflareFailover) {
    for (const cfg of trigisKeys) {
      const capBytes = (cfg.capacityMb || 0) > 0 ? (cfg.capacityMb || 0) * 1024 * 1024 : 0;
      const used = cfg.usedBytes || 0;
      if (capBytes > 0 && used + gzBuf.length > capBytes) {
        trigisFullCount++;
        updateIntegrationKeyState(
          cfg.id,
          'Full',
          false,
          'TrigisAPI capacity limit reached — shifted automatically to next key / Cloudflare'
        );
        continue;
      }

      trigisAttempted++;
      const putRes = await putRemoteS3Object(MASTER_DB_GZ_KEY, gzBuf, 'application/gzip', cfg);
      if (putRes.ok) {
        updateIntegrationKeyState(cfg.id, 'Connected', true, '', gzBuf.length);
        await syncPlatformSecretsToCloudVaultDetailed();
        runtimeState.lastSyncedAt = new Date().toISOString();
        runtimeState.lastSyncTarget = `TrigisAPI · ${cfg.label || cfg.bucket}`;
        runtimeState.lastSyncBytes = gzBuf.length;
        runtimeState.lastSyncCount++;
        runtimeState.lastError = '';
        return {
          ok: true,
          provider: `TrigisAPI (${cfg.label || cfg.bucket})`,
          routedTarget: 'TrigisAPI',
          trigisAttempted,
          trigisFullCount,
          r2Synced: false,
          d1Synced: false,
          bytes: gzBuf.length,
        };
      }

      if (putRes.quotaFull) {
        trigisFullCount++;
        updateIntegrationKeyState(
          cfg.id,
          'Full',
          false,
          'Remote TrigisAPI bucket quota exceeded — failing over to next TrigisAPI key / Cloudflare APIs'
        );
      } else {
        errors.push(`TrigisAPI (${cfg.bucket}): ${putRes.error || 'write failed'}`);
      }
    }
  }

  // Step 2: All TrigisAPI keys/buckets exhausted or unavailable -> Fail over to Cloudflare R2 + Cloudflare D1
  let r2Synced = false;
  let r2ProviderLabel = '';
  for (const r2Cfg of r2Keys) {
    const capBytes = (r2Cfg.capacityMb || 0) > 0 ? (r2Cfg.capacityMb || 0) * 1024 * 1024 : 0;
    const used = r2Cfg.usedBytes || 0;
    if (capBytes > 0 && used + gzBuf.length > capBytes) {
      updateIntegrationKeyState(r2Cfg.id, 'Full', false, 'Cloudflare R2 key capacity reached — shifted to next R2 key');
      continue;
    }

    const r2Res = await putRemoteS3Object(MASTER_DB_GZ_KEY, gzBuf, 'application/gzip', r2Cfg);
    if (r2Res.ok) {
      r2Synced = true;
      r2ProviderLabel = `Cloudflare R2 (${r2Cfg.label || r2Cfg.bucket})`;
      updateIntegrationKeyState(r2Cfg.id, 'Connected', true, '', gzBuf.length);
      break;
    }
    if (r2Res.quotaFull) {
      updateIntegrationKeyState(r2Cfg.id, 'Full', false, 'Cloudflare R2 bucket quota exceeded');
    } else {
      errors.push(`Cloudflare R2 (${r2Cfg.bucket}): ${r2Res.error || 'write failed'}`);
    }
  }

  let d1Synced = false;
  let d1ProviderLabel = '';
  for (const d1Cfg of d1Keys) {
    const capBytes = (d1Cfg.capacityMb || 0) > 0 ? (d1Cfg.capacityMb || 0) * 1024 * 1024 : 0;
    const used = d1Cfg.usedBytes || 0;
    if (capBytes > 0 && used + rawBuf.length > capBytes) {
      updateIntegrationKeyState(d1Cfg.id, 'Full', false, 'Cloudflare D1 capacity limit reached');
      continue;
    }

    const d1Res = await syncDatabaseToCloudflareD1(d1Cfg);
    if (d1Res.ok) {
      d1Synced = true;
      d1ProviderLabel = `Cloudflare D1 (${d1Cfg.label || d1Cfg.databaseId.slice(0, 8)})`;
      updateIntegrationKeyState(d1Cfg.id, 'Connected', true, '', d1Res.bytesEstimated);
      break;
    }
    if (d1Res.quotaFull) {
      updateIntegrationKeyState(d1Cfg.id, 'Full', false, 'Cloudflare D1 storage limit exceeded');
    } else {
      errors.push(`Cloudflare D1 (${d1Cfg.databaseId.slice(0, 8)}): ${d1Res.error || 'sync failed'}`);
    }
  }

  if (r2Synced || d1Synced) {
    await syncPlatformSecretsToCloudVaultDetailed();
    const target =
      r2Synced && d1Synced
        ? 'Cloudflare R2 + D1'
        : r2Synced
          ? 'Cloudflare R2'
          : 'Cloudflare D1';
    const providerStr = [r2ProviderLabel, d1ProviderLabel].filter(Boolean).join(' + ');
    runtimeState.lastSyncedAt = new Date().toISOString();
    runtimeState.lastSyncTarget = providerStr;
    runtimeState.lastSyncBytes = gzBuf.length;
    runtimeState.lastSyncCount++;
    runtimeState.lastError = '';
    return {
      ok: true,
      provider: providerStr,
      routedTarget: target,
      trigisAttempted,
      trigisFullCount,
      r2Synced,
      d1Synced,
      bytes: gzBuf.length,
    };
  }

  const finalError =
    errors.join(' | ') ||
    'No healthy TrigisAPI, Cloudflare R2, or Cloudflare D1 targets are available for persistence.';
  runtimeState.lastError = finalError;
  return {
    ok: false,
    provider: 'None',
    routedTarget: 'None',
    trigisAttempted,
    trigisFullCount,
    r2Synced: false,
    d1Synced: false,
    bytes: gzBuf.length,
    error: finalError,
  };
}

export async function commitCloudDatabaseSnapshot(options?: {
  reason?: string;
  forceCloudflareFailover?: boolean;
}): Promise<CloudPersistenceSnapshotResult> {
  if (inFlightCommit) {
    queuedCommitRequested = true;
    await inFlightCommit.catch(() => undefined);
    if (!queuedCommitRequested && !options?.forceCloudflareFailover) {
      // Another coalesced commit already flushed while waiting
    }
  }

  queuedCommitRequested = false;
  inFlightCommit = executeCloudDatabaseSnapshot(options).finally(() => {
    inFlightCommit = null;
  });
  return inFlightCommit;
}

export async function syncAllPlatformPersistence(reason: string): Promise<UnifiedPlatformSyncOutcome> {
  markPlatformSecretsUpdated();
  const envBoot = hasConfiguredEnvBootstrap();

  // Always write local encrypted vault mirror even before cloud targets are configured
  const localSnapshot = captureCurrentDbVaultSnapshot();
  const localVaultSaved = writeLocalEncryptedVaultFile(encryptSensitive(JSON.stringify(localSnapshot)));

  if (!hasConfiguredCloudTargets()) {
    return {
      ok: true,
      persistedToCloud: false,
      dbSynced: false,
      vaultSynced: localVaultSaved,
      cloudTarget: isLocalFileSqliteActive() ? 'Local Durable SQLite' : 'None (RAM only)',
      vaultTargets: localVaultSaved ? ['Local Encrypted Vault'] : [],
      bootstrappedInEnv: envBoot.any,
      warning: isLocalFileSqliteActive()
        ? 'Saved permanently in local durable SQLite & encrypted vault. Add TrigisAPI, Cloudflare R2, or Cloudflare D1 storage keys if you also want remote multi-host cloud backup.'
        : 'Saved in temporary server memory only. Add TrigisAPI, Cloudflare R2, or Cloudflare D1 storage keys AND configure at least one storage key in Environment Variables so API keys survive serverless cold starts.',
    };
  }

  const dbRes = await commitCloudDatabaseSnapshot({ reason });
  const vaultRes = await syncPlatformSecretsToCloudVaultDetailed();
  const persistedToCloud = Boolean(dbRes.ok || vaultRes.ok);
  const cloudTarget = dbRes.ok
    ? dbRes.provider
    : vaultRes.targets.length > 0
      ? vaultRes.targets.join(', ')
      : isLocalFileSqliteActive()
        ? 'Local Durable SQLite'
        : 'None';

  let warning = '';
  if (!persistedToCloud) {
    warning = isLocalFileSqliteActive()
      ? `Saved permanently in local durable SQLite, but remote cloud backup failed: ${dbRes.error || vaultRes.error || 'Unknown error'}.`
      : `Saved locally in RAM, but cloud backup failed: ${dbRes.error || vaultRes.error || 'Unknown error'}.`;
  } else if (!envBoot.any && isServerlessRuntime()) {
    warning =
      `Synced to ${cloudTarget}, but Netlify Environment Variables have no bootstrap storage credentials yet — set at least one storage provider (TRIGIS_*, R2_*, or CLOUDFLARE_*) plus CREDENTIAL_ENCRYPTION_KEY in Netlify Site Configuration so cold starts restore this vault automatically.`;
  }

  return {
    ok: true,
    persistedToCloud,
    dbSynced: dbRes.ok,
    vaultSynced: vaultRes.ok || localVaultSaved,
    cloudTarget,
    vaultTargets: vaultRes.targets,
    bootstrappedInEnv: envBoot.any,
    warning,
    error: !persistedToCloud ? dbRes.error || vaultRes.error || 'Cloud sync failed.' : undefined,
  };
}

export function getCloudPersistenceStatus() {
  const allTrigis = parseAllProviderS3Keys('TrigisAPI', true);
  const activeTrigis = parseAllProviderS3Keys('TrigisAPI', false);
  const allR2 = parseAllProviderS3Keys('Cloudflare R2', true);
  const activeR2 = parseAllProviderS3Keys('Cloudflare R2', false);
  const allD1 = parseAllCloudflareD1Keys(true);
  const activeD1 = parseAllCloudflareD1Keys(false);

  const envBoot = hasConfiguredEnvBootstrap();
  const envTrigis = envBoot.trigis;
  const envR2 = envBoot.cloudflareR2;
  const envD1 = envBoot.cloudflareD1;

  const trigisAllFull = allTrigis.length > 0 && activeTrigis.length === 0;
  const activeMode =
    activeTrigis.length > 0
      ? 'Primary: TrigisAPI (Cloudflare Failover Ready)'
      : activeR2.length > 0 || activeD1.length > 0
        ? `Cloudflare Failover Active (${[activeR2.length > 0 ? 'R2' : '', activeD1.length > 0 ? 'D1' : ''].filter(Boolean).join(' + ')})`
        : 'Bootstrap Mode (Add TrigisAPI / Cloudflare Keys)';

  const durableLocal = isLocalFileSqliteActive();

  return {
    storageMode: durableLocal
      ? 'Durable Local SQLite + Non-Destructive Cloud Vault Sync'
      : 'Ephemeral Memory Mirror + Strict Cloud Persistence',
    zeroLocalPersistence: !durableLocal,
    durableLocalPersistence: durableLocal,
    configured: hasConfiguredCloudTargets(),
    bootstrappedInEnv: envBoot.any,
    envProviders: {
      trigis: envTrigis,
      cloudflareR2: envR2,
      cloudflareD1: envD1,
    },
    activeMode,
    trigisAllFull,
    lastHydratedFrom: runtimeState.lastHydratedFrom,
    lastHydratedAt: runtimeState.lastHydratedAt,
    hydrationBlockedByError: runtimeState.hydrationBlockedByError,
    lastSyncedAt: runtimeState.lastSyncedAt,
    lastSyncTarget: runtimeState.lastSyncTarget,
    lastSyncBytes: runtimeState.lastSyncBytes,
    lastSyncCount: runtimeState.lastSyncCount,
    lastError: runtimeState.lastError,
    lastVaultSyncAt: runtimeState.lastVaultSyncAt,
    lastVaultSyncTargets: runtimeState.lastVaultSyncTargets,
    lastVaultSyncError: runtimeState.lastVaultSyncError,
    providers: {
      trigis: {
        configured: allTrigis.length > 0,
        envConfigured: envTrigis,
        totalKeys: allTrigis.length,
        availableKeys: activeTrigis.length,
        fullKeys: allTrigis.length - activeTrigis.length,
      },
      cloudflareR2: {
        configured: allR2.length > 0,
        envConfigured: envR2,
        totalKeys: allR2.length,
        availableKeys: activeR2.length,
        fullKeys: allR2.length - activeR2.length,
      },
      cloudflareD1: {
        configured: allD1.length > 0,
        envConfigured: envD1,
        totalKeys: allD1.length,
        availableKeys: activeD1.length,
        fullKeys: allD1.length - activeD1.length,
      },
    },
  };
}

const STRICT_EXEMPT_PREFIXES = [
  '/auth/login',
  '/auth/logout',
  '/auth/session-keepalive',
  '/auth/superadmin-status',
  '/auth/superadmin-claim',
  '/auth/switch-firm',
  '/books',
  '/integrations',
  '/superadmin/sync-all-storage',
  '/extension/worker/ping',
  '/public/',
];

function isStrictWriteExempt(pathName: string): boolean {
  return STRICT_EXEMPT_PREFIXES.some((prefix) => pathName === prefix || pathName.startsWith(prefix));
}

export function strictCloudWriteMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (isStrictWriteExempt(req.path)) {
    return next();
  }

  const strictForced = process.env.STRICT_CLOUD_PERSISTENCE === 'true';
  const cloudEnabled = hasConfiguredCloudTargets();
  if (!cloudEnabled && !strictForced) {
    return next();
  }

  const preSnapshot = exportDatabaseBuffer();
  const origJson = res.json.bind(res);
  let intercepted = false;

  (res as any).json = (body: unknown) => {
    if (intercepted) {
      return origJson(body);
    }
    intercepted = true;

    if (res.statusCode >= 400) {
      return origJson(body);
    }

    void commitCloudDatabaseSnapshot({ reason: `${method} ${req.path}` })
      .then((syncRes) => {
        if (!syncRes.ok) {
          try {
            replaceDatabaseFromBuffer(preSnapshot);
          } catch {
            // ignore rollback edge errors
          }
          res.status(503);
          return origJson({
            error:
              syncRes.error ||
              'Cloud database write failed across TrigisAPI and Cloudflare failover. Add or inspect keys in Super Admin -> Integrations.',
            code: 'CLOUD_PERSISTENCE_FAILED',
          });
        }
        return origJson(body);
      })
      .catch((err) => {
        try {
          replaceDatabaseFromBuffer(preSnapshot);
        } catch {
          // ignore
        }
        res.status(503);
        return origJson({
          error: err instanceof Error ? err.message : 'Cloud write failed.',
          code: 'CLOUD_PERSISTENCE_FAILED',
        });
      });

    return res;
  };

  return next();
}
