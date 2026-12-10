import type { NextFunction, Request, Response } from 'express';
import zlib from 'zlib';
import {
  booksDb,
  exportBooksDatabaseBuffer,
  initBooksDatabase,
  replaceBooksDatabaseFromBuffer,
} from './booksDb';
import { parseAllProviderS3Keys } from './cloudPersistence';
import { db } from './db';
import {
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
  getVaultObject,
  putRemoteS3Object,
  type S3StorageConfig,
} from './trigisVault';

export const BOOKS_DB_GZ_KEY = 'platform/_database/easyfirms-books.db.gz';

export interface BooksCloudSnapshotResult {
  ok: boolean;
  provider: string;
  routedTarget: 'TrigisAPI' | 'Cloudflare R2' | 'None';
  trigisAttempted: number;
  trigisFullCount: number;
  r2Synced: boolean;
  bytes: number;
  error?: string;
}

interface BooksCloudRuntimeState {
  initialized: boolean;
  lastHydratedFrom: 'TrigisAPI' | 'Cloudflare R2' | 'Fresh Schema Seed';
  lastHydratedAt: string;
  lastSyncedAt: string;
  lastSyncTarget: string;
  lastSyncBytes: number;
  lastSyncCount: number;
  lastError: string;
}

const booksRuntimeState: BooksCloudRuntimeState = {
  initialized: false,
  lastHydratedFrom: 'Fresh Schema Seed',
  lastHydratedAt: '',
  lastSyncedAt: '',
  lastSyncTarget: 'Unconfigured',
  lastSyncBytes: 0,
  lastSyncCount: 0,
  lastError: '',
};

function updateBooksKeyState(
  keyId: string | undefined,
  status: 'Connected' | 'Full' | 'Error',
  isActive: boolean,
  lastError = '',
  usedBytesDelta = 0
) {
  if (!keyId) return;
  try {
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
           used_bytes = CASE WHEN ? > 0 THEN 0 ELSE used_bytes + ? END
       WHERE id = ?`
    ).run(
      status,
      isActive ? 1 : 0,
      lastError,
      usedBytesDelta < 0 ? 1 : 0,
      usedBytesDelta > 0 ? usedBytesDelta : 0,
      keyId
    );
  } catch {
    // ignore metadata update edge cases
  }
}

export function hasConfiguredBooksCloudTargets(): boolean {
  if (getEnvTrigisConfig() || getEnvCloudflareR2Config()) return true;
  try {
    const row = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM integration_keys
         WHERE provider IN ('TrigisAPI', 'Cloudflare R2')
           AND status != 'Error'`
      )
      .get() as { cnt: number };
    return Number(row?.cnt || 0) > 0;
  } catch {
    return false;
  }
}

function dedupeConfigs(list: Array<S3StorageConfig | null | undefined>): S3StorageConfig[] {
  const seen = new Set<string>();
  const out: S3StorageConfig[] = [];
  for (const cfg of list) {
    if (!cfg?.accessKeyId || !cfg?.secretAccessKey || !cfg?.bucket) continue;
    const key = `${cfg.provider}|${cfg.endpoint || ''}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cfg);
  }
  return out;
}

export async function hydrateBooksDatabaseOnStartup(): Promise<{
  hydrated: boolean;
  source: BooksCloudRuntimeState['lastHydratedFrom'];
  detail: string;
}> {
  const envTrigis = getEnvTrigisConfig();
  const envR2 = getEnvCloudflareR2Config();
  let dbActiveTrigis: S3StorageConfig[] = [];
  let dbFullTrigis: S3StorageConfig[] = [];
  let dbActiveR2: S3StorageConfig[] = [];
  let dbFullR2: S3StorageConfig[] = [];
  try {
    dbActiveTrigis = parseAllProviderS3Keys('TrigisAPI', false);
    dbFullTrigis = parseAllProviderS3Keys('TrigisAPI', true);
    dbActiveR2 = parseAllProviderS3Keys('Cloudflare R2', false);
    dbFullR2 = parseAllProviderS3Keys('Cloudflare R2', true);
  } catch {
    // main db might not have keys yet during isolated unit runs
  }

  // 1. Primary hydration: active (non-Full) TrigisAPI compressed Books DB snapshot
  const activeTrigisCandidates = dedupeConfigs([envTrigis, ...dbActiveTrigis]);
  if (activeTrigisCandidates.length > 0) {
    try {
      const gz = await getVaultObject(BOOKS_DB_GZ_KEY, activeTrigisCandidates);
      if (gz && gz.length > 0) {
        const rawDb = zlib.gunzipSync(gz);
        replaceBooksDatabaseFromBuffer(rawDb);
        initBooksDatabase();
        booksRuntimeState.initialized = true;
        booksRuntimeState.lastHydratedFrom = 'TrigisAPI';
        booksRuntimeState.lastHydratedAt = new Date().toISOString();
        booksRuntimeState.lastSyncTarget = `TrigisAPI (${activeTrigisCandidates[0].bucket})`;
        return {
          hydrated: true,
          source: 'TrigisAPI',
          detail: `Hydrated ${rawDb.length} bytes of Books DB from TrigisAPI`,
        };
      }
    } catch (err) {
      booksRuntimeState.lastError = err instanceof Error ? err.message : 'TrigisAPI Books hydration skipped';
    }
  }

  // 2. Failover hydration: active (non-Full) Cloudflare R2 compressed Books DB snapshot
  const activeR2Candidates = dedupeConfigs([envR2, ...dbActiveR2]);
  if (activeR2Candidates.length > 0) {
    try {
      const gz = await getVaultObject(BOOKS_DB_GZ_KEY, activeR2Candidates);
      if (gz && gz.length > 0) {
        const rawDb = zlib.gunzipSync(gz);
        replaceBooksDatabaseFromBuffer(rawDb);
        initBooksDatabase();
        booksRuntimeState.initialized = true;
        booksRuntimeState.lastHydratedFrom = 'Cloudflare R2';
        booksRuntimeState.lastHydratedAt = new Date().toISOString();
        booksRuntimeState.lastSyncTarget = `Cloudflare R2 (${activeR2Candidates[0].bucket})`;
        return {
          hydrated: true,
          source: 'Cloudflare R2',
          detail: `Hydrated ${rawDb.length} bytes of Books DB from Cloudflare R2`,
        };
      }
    } catch (err) {
      booksRuntimeState.lastError = err instanceof Error ? err.message : 'Cloudflare R2 Books hydration skipped';
    }
  }

  // 3. Last-resort fallback: Full buckets if active targets returned nothing
  const fallbackTargets: Array<{ source: 'TrigisAPI' | 'Cloudflare R2'; list: S3StorageConfig[] }> = [
    { source: 'TrigisAPI', list: dedupeConfigs(dbFullTrigis) },
    { source: 'Cloudflare R2', list: dedupeConfigs(dbFullR2) },
  ];
  for (const tgt of fallbackTargets) {
    if (tgt.list.length === 0) continue;
    try {
      const gz = await getVaultObject(BOOKS_DB_GZ_KEY, tgt.list);
      if (gz && gz.length > 0) {
        const rawDb = zlib.gunzipSync(gz);
        replaceBooksDatabaseFromBuffer(rawDb);
        initBooksDatabase();
        booksRuntimeState.initialized = true;
        booksRuntimeState.lastHydratedFrom = tgt.source;
        booksRuntimeState.lastHydratedAt = new Date().toISOString();
        booksRuntimeState.lastSyncTarget = `${tgt.source} (${tgt.list[0].bucket})`;
        return {
          hydrated: true,
          source: tgt.source,
          detail: `Hydrated ${rawDb.length} bytes of Books DB from ${tgt.source}`,
        };
      }
    } catch {
      // continue
    }
  }

  initBooksDatabase();
  booksRuntimeState.initialized = true;
  booksRuntimeState.lastHydratedFrom = 'Fresh Schema Seed';
  booksRuntimeState.lastHydratedAt = new Date().toISOString();
  return {
    hydrated: false,
    source: 'Fresh Schema Seed',
    detail: 'Started fresh ephemeral Books accounting mirror',
  };
}

let inFlightBooksCommit: Promise<BooksCloudSnapshotResult> | null = null;

async function executeBooksCloudSnapshot(options?: {
  reason?: string;
  forceCloudflareFailover?: boolean;
}): Promise<BooksCloudSnapshotResult> {
  const rawBuf = exportBooksDatabaseBuffer();
  const gzBuf = zlib.gzipSync(rawBuf, { level: 6 });

  const trigisKeys = parseAllProviderS3Keys('TrigisAPI', false);
  const r2Keys = parseAllProviderS3Keys('Cloudflare R2', false);

  let trigisAttempted = 0;
  let trigisFullCount = 0;
  const errors: string[] = [];

  // Step 1: Primary storage on TrigisAPI (auto-rotate across active Trigis keys)
  if (!options?.forceCloudflareFailover) {
    for (const cfg of trigisKeys) {
      const capBytes = (cfg.capacityMb || 0) > 0 ? (cfg.capacityMb || 0) * 1024 * 1024 : 0;
      const used = cfg.usedBytes || 0;
      if (capBytes > 0 && used + gzBuf.length > capBytes) {
        trigisFullCount++;
        updateBooksKeyState(
          cfg.id,
          'Full',
          false,
          'TrigisAPI capacity limit reached for Books DB — shifting automatically to next key / Cloudflare R2'
        );
        continue;
      }

      trigisAttempted++;
      const putRes = await putRemoteS3Object(BOOKS_DB_GZ_KEY, gzBuf, 'application/gzip', cfg);
      if (putRes.ok) {
        updateBooksKeyState(cfg.id, 'Connected', true, '', gzBuf.length);
        booksRuntimeState.lastSyncedAt = new Date().toISOString();
        booksRuntimeState.lastSyncTarget = `TrigisAPI · ${cfg.label || cfg.bucket}`;
        booksRuntimeState.lastSyncBytes = gzBuf.length;
        booksRuntimeState.lastSyncCount++;
        booksRuntimeState.lastError = '';
        return {
          ok: true,
          provider: `TrigisAPI (${cfg.label || cfg.bucket})`,
          routedTarget: 'TrigisAPI',
          trigisAttempted,
          trigisFullCount,
          r2Synced: false,
          bytes: gzBuf.length,
        };
      }

      if (putRes.quotaFull) {
        trigisFullCount++;
        updateBooksKeyState(
          cfg.id,
          'Full',
          false,
          'TrigisAPI bucket quota exceeded while syncing Books DB — failing over to Cloudflare R2'
        );
      } else {
        errors.push(`TrigisAPI (${cfg.bucket}): ${putRes.error || 'write failed'}`);
      }
    }
  }

  // Step 2: Failover storage strictly on Cloudflare R2
  for (const r2Cfg of r2Keys) {
    const capBytes = (r2Cfg.capacityMb || 0) > 0 ? (r2Cfg.capacityMb || 0) * 1024 * 1024 : 0;
    const used = r2Cfg.usedBytes || 0;
    if (capBytes > 0 && used + gzBuf.length > capBytes) {
      updateBooksKeyState(r2Cfg.id, 'Full', false, 'Cloudflare R2 bucket capacity reached');
      continue;
    }

    const r2Res = await putRemoteS3Object(BOOKS_DB_GZ_KEY, gzBuf, 'application/gzip', r2Cfg);
    if (r2Res.ok) {
      const providerLabel = `Cloudflare R2 (${r2Cfg.label || r2Cfg.bucket})`;
      updateBooksKeyState(r2Cfg.id, 'Connected', true, '', gzBuf.length);
      booksRuntimeState.lastSyncedAt = new Date().toISOString();
      booksRuntimeState.lastSyncTarget = providerLabel;
      booksRuntimeState.lastSyncBytes = gzBuf.length;
      booksRuntimeState.lastSyncCount++;
      booksRuntimeState.lastError = '';
      return {
        ok: true,
        provider: providerLabel,
        routedTarget: 'Cloudflare R2',
        trigisAttempted,
        trigisFullCount,
        r2Synced: true,
        bytes: gzBuf.length,
      };
    }

    if (r2Res.quotaFull) {
      updateBooksKeyState(r2Cfg.id, 'Full', false, 'Cloudflare R2 bucket quota exceeded');
    } else {
      errors.push(`Cloudflare R2 (${r2Cfg.bucket}): ${r2Res.error || 'write failed'}`);
    }
  }

  const finalError =
    errors.join(' | ') || 'No healthy TrigisAPI or Cloudflare R2 targets are available for Books DB persistence.';
  booksRuntimeState.lastError = finalError;
  return {
    ok: false,
    provider: 'None',
    routedTarget: 'None',
    trigisAttempted,
    trigisFullCount,
    r2Synced: false,
    bytes: gzBuf.length,
    error: finalError,
  };
}

export async function commitBooksDatabaseSnapshot(options?: {
  reason?: string;
  forceCloudflareFailover?: boolean;
}): Promise<BooksCloudSnapshotResult> {
  if (inFlightBooksCommit) {
    await inFlightBooksCommit.catch(() => undefined);
  }
  inFlightBooksCommit = executeBooksCloudSnapshot(options).finally(() => {
    inFlightBooksCommit = null;
  });
  return inFlightBooksCommit;
}

export function getBooksCloudPersistenceStatus() {
  const allTrigis = parseAllProviderS3Keys('TrigisAPI', true);
  const activeTrigis = parseAllProviderS3Keys('TrigisAPI', false);
  const allR2 = parseAllProviderS3Keys('Cloudflare R2', true);
  const activeR2 = parseAllProviderS3Keys('Cloudflare R2', false);

  const orgCount = (booksDb.prepare('SELECT COUNT(*) as cnt FROM books_organisations').get() as { cnt: number })?.cnt || 0;
  const voucherCount =
    (booksDb.prepare('SELECT COUNT(*) as cnt FROM books_vouchers WHERE is_deleted = 0').get() as { cnt: number })?.cnt || 0;

  return {
    snapshotKey: BOOKS_DB_GZ_KEY,
    storageMode: 'Separate Ephemeral Books SQLite -> TrigisAPI Primary -> Cloudflare R2 Failover',
    zeroLocalPersistence: true,
    configured: hasConfiguredBooksCloudTargets(),
    activeMode:
      activeTrigis.length > 0
        ? 'Primary: TrigisAPI (Cloudflare R2 Failover Ready)'
        : activeR2.length > 0
          ? 'Cloudflare R2 Failover Active'
          : 'Bootstrap Mode (Add TrigisAPI / Cloudflare R2 Keys)',
    lastHydratedFrom: booksRuntimeState.lastHydratedFrom,
    lastHydratedAt: booksRuntimeState.lastHydratedAt,
    lastSyncedAt: booksRuntimeState.lastSyncedAt,
    lastSyncTarget: booksRuntimeState.lastSyncTarget,
    lastSyncBytes: booksRuntimeState.lastSyncBytes,
    lastSyncCount: booksRuntimeState.lastSyncCount,
    lastError: booksRuntimeState.lastError,
    orgCount: Number(orgCount),
    voucherCount: Number(voucherCount),
    providers: {
      trigis: {
        configured: allTrigis.length > 0,
        totalKeys: allTrigis.length,
        availableKeys: activeTrigis.length,
        fullKeys: allTrigis.length - activeTrigis.length,
      },
      cloudflareR2: {
        configured: allR2.length > 0,
        totalKeys: allR2.length,
        availableKeys: activeR2.length,
        fullKeys: allR2.length - activeR2.length,
      },
    },
  };
}

export function strictBooksCloudWriteMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const strictForced = process.env.STRICT_CLOUD_PERSISTENCE === 'true';
  const cloudEnabled = hasConfiguredBooksCloudTargets();
  if (!cloudEnabled && !strictForced) {
    return next();
  }

  const preSnapshot = exportBooksDatabaseBuffer();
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

    void commitBooksDatabaseSnapshot({ reason: `${method} ${req.originalUrl}` })
      .then((syncRes) => {
        if (!syncRes.ok) {
          try {
            replaceBooksDatabaseFromBuffer(preSnapshot);
          } catch {
            // ignore rollback edge
          }
          res.status(503);
          return origJson({
            error:
              syncRes.error ||
              'Books cloud database write failed across TrigisAPI and Cloudflare R2 failover.',
            code: 'BOOKS_CLOUD_PERSISTENCE_FAILED',
          });
        }
        return origJson(body);
      })
      .catch((err) => {
        try {
          replaceBooksDatabaseFromBuffer(preSnapshot);
        } catch {
          // ignore
        }
        res.status(503);
        return origJson({
          error: err instanceof Error ? err.message : 'Books cloud write failed.',
          code: 'BOOKS_CLOUD_PERSISTENCE_FAILED',
        });
      });

    return res;
  };

  return next();
}
