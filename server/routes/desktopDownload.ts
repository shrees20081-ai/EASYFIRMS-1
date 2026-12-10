import type { Request, Response } from 'express';
import { Router } from 'express';
import {
  markPlatformSecretsUpdated,
  parseAllProviderS3Keys,
  refreshPlatformSecretsFromCloudIfStale,
  syncAllPlatformPersistence,
} from '../cloudPersistence';
import { decryptSensitive, encryptSensitive, maskSecret } from '../crypto';
import { db, uid } from '../db';
import { requireAuth, requireSuperAdmin } from '../middleware';
import {
  createPresignedS3GetUrl,
  createPresignedS3PutUrl,
  DEFAULT_TRIGIS_ENDPOINT,
  ensureS3BucketCorsForOrigin,
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
  headRemoteS3Object,
  normalizeBaseEndpointForBucket,
  normalizeSafeS3Endpoint,
  testS3StorageConnection,
  type S3AddressingStyle,
  type S3StorageConfig,
} from '../trigisVault';

const router = Router();

export const WIN_ARTIFACT_NAME = 'EASYFIRMS-Setup.exe';
export const MAC_ARTIFACT_NAME = 'EASYFIRMS-mac-universal.dmg';

const DEFAULT_TIGRIS_WIN_KEY = `desktop/${WIN_ARTIFACT_NAME}`;
const DEFAULT_TIGRIS_MAC_KEY = `desktop/${MAC_ARTIFACT_NAME}`;
const DEFAULT_R2_WIN_KEY = `desktop/${WIN_ARTIFACT_NAME}`;
const DEFAULT_R2_MAC_KEY = `desktop/${MAC_ARTIFACT_NAME}`;

const DESKTOP_TIGRIS_META_KEY = 'desktop_tigris_release_cfg';

export type DesktopOs = 'windows' | 'mac';
export type DesktopReleaseSource = 'tigris' | 'explicit' | 'github' | 'r2' | 'unconfigured';

export interface ResolvedInstallerTarget {
  ready: boolean;
  source: DesktopReleaseSource;
  url: string | null;
  publicStatusUrl: string | null;
  filename: string;
  contentLength?: number;
  lastModified?: string;
}

interface StoredDesktopTigrisConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  publicBaseUrl?: string;
  winKey?: string;
  macKey?: string;
  addressingStyle?: S3AddressingStyle;
  updatedAt: string;
}

interface DesktopTigrisCandidate {
  cfg: S3StorageConfig;
  publicBaseUrl?: string;
  winKey?: string;
  macKey?: string;
  originType: 'saved' | 'desktop_env' | 'platform_env' | 'platform_vault';
}

function sanitizeHttpUrl(raw?: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

function sanitizeObjectKey(raw: string | undefined, fallback: string): string {
  const clean = String(raw || '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/\.\./g, '');
  return clean || fallback;
}

function maskAccessKey(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

function buildGithubAssetUrl(baseUrl: string, artifactName: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (/\/releases\/download\/[^/]+$/i.test(cleanBase)) {
    return `${cleanBase}/${artifactName}`;
  }
  return `${cleanBase}/download/${artifactName}`;
}

function readSavedDesktopTigrisConfig(): StoredDesktopTigrisConfig | null {
  try {
    const row = db
      .prepare('SELECT value, updated_at FROM platform_secrets_meta WHERE key = ?')
      .get(DESKTOP_TIGRIS_META_KEY) as { value?: string; updated_at?: string } | undefined;
    if (!row?.value) return null;
    const raw = decryptSensitive(row.value);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDesktopTigrisConfig>;
    if (!parsed.accessKeyId || !parsed.secretAccessKey || !parsed.bucket) return null;
    const bucket = String(parsed.bucket).trim();
    const endpoint = normalizeBaseEndpointForBucket(parsed.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
    return {
      endpoint,
      bucket,
      accessKeyId: String(parsed.accessKeyId).trim(),
      secretAccessKey: String(parsed.secretAccessKey).trim(),
      region: String(parsed.region || 'auto').trim() || 'auto',
      publicBaseUrl: sanitizeHttpUrl(parsed.publicBaseUrl) || undefined,
      winKey: parsed.winKey ? sanitizeObjectKey(parsed.winKey, DEFAULT_TIGRIS_WIN_KEY) : undefined,
      macKey: parsed.macKey ? sanitizeObjectKey(parsed.macKey, DEFAULT_TIGRIS_MAC_KEY) : undefined,
      addressingStyle: (parsed.addressingStyle as S3AddressingStyle) || 'auto',
      updatedAt: String(parsed.updatedAt || row.updated_at || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

function writeSavedDesktopTigrisConfig(cfg: StoredDesktopTigrisConfig): void {
  const enc = encryptSensitive(JSON.stringify(cfg));
  db.prepare(
    'INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES (?, ?, ?)'
  ).run(DESKTOP_TIGRIS_META_KEY, enc, cfg.updatedAt);
  markPlatformSecretsUpdated(cfg.updatedAt);
}

function getDedicatedEnvDesktopTigrisCandidate(): DesktopTigrisCandidate | null {
  const accessKeyId = (process.env.DESKTOP_TRIGIS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.DESKTOP_TRIGIS_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.DESKTOP_TRIGIS_BUCKET || '').trim();
  if (!accessKeyId || !secretAccessKey || !bucket) return null;
  let endpoint: string;
  try {
    endpoint = normalizeBaseEndpointForBucket(
      (process.env.DESKTOP_TRIGIS_ENDPOINT || '').trim() || DEFAULT_TRIGIS_ENDPOINT,
      DEFAULT_TRIGIS_ENDPOINT,
      bucket
    );
  } catch {
    return null;
  }
  const region = (process.env.DESKTOP_TRIGIS_REGION || '').trim() || 'auto';
  return {
    cfg: {
      provider: 'TrigisAPI',
      accessKeyId,
      secretAccessKey,
      bucket,
      endpoint,
      region,
      label: 'Dedicated Desktop Tigris Bucket',
    },
    publicBaseUrl: sanitizeHttpUrl(process.env.DESKTOP_TRIGIS_PUBLIC_URL) || undefined,
    winKey: process.env.DESKTOP_TRIGIS_KEY_WIN
      ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_WIN, DEFAULT_TIGRIS_WIN_KEY)
      : undefined,
    macKey: process.env.DESKTOP_TRIGIS_KEY_MAC
      ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_MAC, DEFAULT_TIGRIS_MAC_KEY)
      : undefined,
    originType: 'desktop_env',
  };
}

function collectTigrisCandidates(): DesktopTigrisCandidate[] {
  const rawList: DesktopTigrisCandidate[] = [];

  const saved = readSavedDesktopTigrisConfig();
  if (saved) {
    rawList.push({
      cfg: {
        provider: 'TrigisAPI',
        accessKeyId: saved.accessKeyId,
        secretAccessKey: saved.secretAccessKey,
        bucket: saved.bucket,
        endpoint: saved.endpoint,
        region: saved.region,
        addressingStyle: saved.addressingStyle || 'auto',
        label: 'Desktop Release Tigris Config',
      },
      publicBaseUrl: saved.publicBaseUrl,
      winKey: saved.winKey,
      macKey: saved.macKey,
      originType: 'saved',
    });
  }

  const dedicatedEnv = getDedicatedEnvDesktopTigrisCandidate();
  if (dedicatedEnv) {
    rawList.push(dedicatedEnv);
  }

  const platformEnv = getEnvTrigisConfig();
  if (platformEnv) {
    rawList.push({
      cfg: platformEnv,
      publicBaseUrl: sanitizeHttpUrl(process.env.DESKTOP_TRIGIS_PUBLIC_URL || process.env.TRIGIS_PUBLIC_URL) || undefined,
      winKey: process.env.DESKTOP_TRIGIS_KEY_WIN
        ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_WIN, DEFAULT_TIGRIS_WIN_KEY)
        : undefined,
      macKey: process.env.DESKTOP_TRIGIS_KEY_MAC
        ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_MAC, DEFAULT_TIGRIS_MAC_KEY)
        : undefined,
      originType: 'platform_env',
    });
  }

  try {
    const dbConfigs = parseAllProviderS3Keys('TrigisAPI', true);
    for (const cfg of dbConfigs) {
      rawList.push({
        cfg,
        publicBaseUrl:
          sanitizeHttpUrl(process.env.DESKTOP_TRIGIS_PUBLIC_URL || process.env.TRIGIS_PUBLIC_URL) || undefined,
        winKey: process.env.DESKTOP_TRIGIS_KEY_WIN
          ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_WIN, DEFAULT_TIGRIS_WIN_KEY)
          : undefined,
        macKey: process.env.DESKTOP_TRIGIS_KEY_MAC
          ? sanitizeObjectKey(process.env.DESKTOP_TRIGIS_KEY_MAC, DEFAULT_TIGRIS_MAC_KEY)
          : undefined,
        originType: 'platform_vault',
      });
    }
  } catch {
    // Database may not be hydrated in isolated test/serverless cold checks
  }

  const seen = new Set<string>();
  return rawList.filter((item) => {
    const { cfg } = item;
    if (!cfg?.accessKeyId || !cfg?.secretAccessKey || !cfg?.bucket) return false;
    const dedupeKey = `${cfg.endpoint || ''}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (seen.has(dedupeKey)) return false;
    seen.add(dedupeKey);
    return true;
  });
}

function getTigrisObjectKey(os: DesktopOs, candidate?: DesktopTigrisCandidate): string {
  if (os === 'windows') {
    return sanitizeObjectKey(
      candidate?.winKey || process.env.DESKTOP_TRIGIS_KEY_WIN,
      DEFAULT_TIGRIS_WIN_KEY
    );
  }
  return sanitizeObjectKey(
    candidate?.macKey || process.env.DESKTOP_TRIGIS_KEY_MAC,
    DEFAULT_TIGRIS_MAC_KEY
  );
}

function getR2ObjectKey(os: DesktopOs): string {
  const raw =
    os === 'windows'
      ? process.env.DESKTOP_R2_KEY_WIN || DEFAULT_R2_WIN_KEY
      : process.env.DESKTOP_R2_KEY_MAC || DEFAULT_R2_MAC_KEY;
  return sanitizeObjectKey(raw, os === 'windows' ? DEFAULT_R2_WIN_KEY : DEFAULT_R2_MAC_KEY);
}

function collectR2CandidateConfigs(): S3StorageConfig[] {
  const candidates: S3StorageConfig[] = [];
  const envCfg = getEnvCloudflareR2Config();
  if (envCfg) candidates.push(envCfg);
  try {
    const dbConfigs = parseAllProviderS3Keys('Cloudflare R2', true);
    for (const cfg of dbConfigs) {
      candidates.push(cfg);
    }
  } catch {
    // Database may not be hydrated in isolated test/serverless cold checks
  }

  const seen = new Set<string>();
  return candidates.filter((cfg) => {
    if (!cfg?.accessKeyId || !cfg?.secretAccessKey || !cfg?.bucket) return false;
    const key = `${cfg.endpoint || ''}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function headPublicHttpUrl(url: string): Promise<{ ok: boolean; contentLength?: number; lastModified?: string }> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { ok: false };
    const lenRaw = Number(res.headers.get('content-length') || 0);
    return {
      ok: true,
      contentLength: Number.isFinite(lenRaw) && lenRaw > 0 ? lenRaw : undefined,
      lastModified: res.headers.get('last-modified') || undefined,
    };
  } catch {
    return { ok: false };
  }
}

export async function resolveInstallerTarget(os: DesktopOs): Promise<ResolvedInstallerTarget> {
  const filename = os === 'windows' ? WIN_ARTIFACT_NAME : MAC_ARTIFACT_NAME;

  // 1. Tigris primary (Saved Desktop Config -> DESKTOP_TRIGIS_* env -> TRIGIS_* env -> Platform TrigisAPI Vault)
  const tigrisCandidates = collectTigrisCandidates();
  for (const candidate of tigrisCandidates) {
    const objectKey = getTigrisObjectKey(os, candidate);
    const head = await headRemoteS3Object(candidate.cfg, objectKey);
    if (head.exists) {
      if (candidate.publicBaseUrl) {
        const publicUrl = `${candidate.publicBaseUrl.replace(/\/+$/, '')}/${objectKey}`;
        return {
          ready: true,
          source: 'tigris',
          url: publicUrl,
          publicStatusUrl: publicUrl,
          filename,
          contentLength: head.contentLength,
          lastModified: head.lastModified,
        };
      }
      const presignedUrl = createPresignedS3GetUrl(
        { ...candidate.cfg, addressingStyle: head.addressingStyle || candidate.cfg.addressingStyle },
        objectKey,
        300,
        filename
      );
      return {
        ready: true,
        source: 'tigris',
        url: presignedUrl,
        publicStatusUrl: `/api/v1/desktop/download?os=${os}`,
        filename,
        contentLength: head.contentLength,
        lastModified: head.lastModified,
      };
    }
  }

  // Fallback check if only public Tigris URL was set without S3 credentials
  const publicTigrisBase = sanitizeHttpUrl(process.env.DESKTOP_TRIGIS_PUBLIC_URL || process.env.TRIGIS_PUBLIC_URL);
  if (publicTigrisBase) {
    const objectKey = getTigrisObjectKey(os);
    const candidateUrl = `${publicTigrisBase.replace(/\/+$/, '')}/${objectKey}`;
    const headRes = await headPublicHttpUrl(candidateUrl);
    if (headRes.ok) {
      return {
        ready: true,
        source: 'tigris',
        url: candidateUrl,
        publicStatusUrl: candidateUrl,
        filename,
        contentLength: headRes.contentLength,
        lastModified: headRes.lastModified,
      };
    }
  }

  // 2. Explicit direct installer URL
  const explicit =
    os === 'windows'
      ? sanitizeHttpUrl(process.env.DESKTOP_WIN_URL || process.env.VITE_DESKTOP_WIN_URL)
      : sanitizeHttpUrl(process.env.DESKTOP_MAC_URL || process.env.VITE_DESKTOP_MAC_URL);
  if (explicit) {
    return {
      ready: true,
      source: 'explicit',
      url: explicit,
      publicStatusUrl: explicit,
      filename,
    };
  }

  // 3. GitHub Releases base URL
  const githubBase = sanitizeHttpUrl(process.env.DESKTOP_RELEASES_URL || process.env.VITE_DESKTOP_RELEASES_URL);
  if (githubBase) {
    const url = buildGithubAssetUrl(githubBase, filename);
    return {
      ready: true,
      source: 'github',
      url,
      publicStatusUrl: url,
      filename,
    };
  }

  // 4. Cloudflare R2 public URL or S3 presigned fallback
  const r2Key = getR2ObjectKey(os);
  const r2PublicBase = sanitizeHttpUrl(process.env.DESKTOP_R2_PUBLIC_URL || process.env.R2_PUBLIC_URL);
  if (r2PublicBase) {
    const url = `${r2PublicBase.replace(/\/+$/, '')}/${r2Key}`;
    return {
      ready: true,
      source: 'r2',
      url,
      publicStatusUrl: url,
      filename,
    };
  }

  const r2Candidates = collectR2CandidateConfigs();
  for (const cfg of r2Candidates) {
    const head = await headRemoteS3Object(cfg, r2Key);
    if (head.exists) {
      const presignedUrl = createPresignedS3GetUrl(
        { ...cfg, addressingStyle: head.addressingStyle || cfg.addressingStyle },
        r2Key,
        300,
        filename
      );
      return {
        ready: true,
        source: 'r2',
        url: presignedUrl,
        publicStatusUrl: `/api/v1/desktop/download?os=${os}`,
        filename,
        contentLength: head.contentLength,
        lastModified: head.lastModified,
      };
    }
  }

  return {
    ready: false,
    source: 'unconfigured',
    url: null,
    publicStatusUrl: null,
    filename,
  };
}

// Public release readiness check (no authentication required)
router.get('/desktop/status', async (_req: Request, res: Response) => {
  try {
    const [win, mac] = await Promise.all([resolveInstallerTarget('windows'), resolveInstallerTarget('mac')]);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      windowsReady: win.ready,
      macReady: mac.ready,
      windowsSource: win.source,
      macSource: mac.source,
      windowsUrl: win.publicStatusUrl,
      macUrl: mac.publicStatusUrl,
      windowsFilename: win.filename,
      macFilename: mac.filename,
      windowsSizeBytes: win.contentLength || null,
      macSizeBytes: mac.contentLength || null,
      windowsUpdatedAt: win.lastModified || null,
      macUpdatedAt: mac.lastModified || null,
    });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      windowsReady: false,
      macReady: false,
      windowsSource: 'unconfigured',
      macSource: 'unconfigured',
      windowsUrl: null,
      macUrl: null,
      windowsFilename: WIN_ARTIFACT_NAME,
      macFilename: MAC_ARTIFACT_NAME,
      windowsSizeBytes: null,
      macSizeBytes: null,
      windowsUpdatedAt: null,
      macUpdatedAt: null,
    });
  }
});

// Public direct installer download (no authentication required)
router.get('/desktop/download', async (req: Request, res: Response) => {
  const rawOs = String(req.query.os || 'windows').trim().toLowerCase();
  const os: DesktopOs = rawOs === 'mac' || rawOs === 'macos' || rawOs === 'darwin' ? 'mac' : 'windows';

  const target = await resolveInstallerTarget(os);
  res.setHeader('Cache-Control', 'no-store');

  if (target.ready && target.url) {
    return res.redirect(302, target.url);
  }

  return res.status(404).json({
    ok: false,
    error: `EASYFIRMS ${os === 'mac' ? 'macOS (.dmg)' : 'Windows (.exe)'} installer release is not published yet.`,
    setupPath: '/download?setup=1',
    filename: target.filename,
  });
});

// Super Admin: inspect active Tigris desktop credential sources (secrets masked)
router.get('/desktop/tigris-config', requireAuth, requireSuperAdmin, async (_req: Request, res: Response) => {
  await refreshPlatformSecretsFromCloudIfStale(2000).catch(() => undefined);
  const saved = readSavedDesktopTigrisConfig();
  const dedicatedEnv = getDedicatedEnvDesktopTigrisCandidate();
  const platformEnv = getEnvTrigisConfig();
  let vaultList: S3StorageConfig[] = [];
  try {
    vaultList = parseAllProviderS3Keys('TrigisAPI', true);
  } catch {
    vaultList = [];
  }
  const activeCandidate = collectTigrisCandidates()[0] || null;

  return res.json({
    ok: true,
    activeSource: activeCandidate ? activeCandidate.originType : 'none',
    activeBucket: activeCandidate?.cfg.bucket || '',
    activeEndpoint: activeCandidate?.cfg.endpoint || DEFAULT_TRIGIS_ENDPOINT,
    savedConfig: saved
      ? {
          configured: true,
          endpoint: saved.endpoint,
          bucket: saved.bucket,
          region: saved.region,
          publicBaseUrl: saved.publicBaseUrl || '',
          winKey: saved.winKey || DEFAULT_TIGRIS_WIN_KEY,
          macKey: saved.macKey || DEFAULT_TIGRIS_MAC_KEY,
          accessKeyPreview: maskAccessKey(saved.accessKeyId),
          updatedAt: saved.updatedAt,
        }
      : {
          configured: false,
          endpoint: DEFAULT_TRIGIS_ENDPOINT,
          bucket: '',
          region: 'auto',
          publicBaseUrl: '',
          winKey: DEFAULT_TIGRIS_WIN_KEY,
          macKey: DEFAULT_TIGRIS_MAC_KEY,
          accessKeyPreview: '',
          updatedAt: '',
        },
    envConfigured: Boolean(dedicatedEnv || platformEnv),
    envBucket: dedicatedEnv?.cfg.bucket || platformEnv?.bucket || '',
    platformVaultCount: vaultList.length,
    platformVaultBucket: vaultList[0]?.bucket || '',
  });
});

// Super Admin: save & verify dedicated desktop Tigris credentials (encrypted on server)
router.post('/desktop/tigris-config', requireAuth, requireSuperAdmin, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const bucket = String(body.bucket || '').trim();
    const rawAccessKey = String(body.accessKeyId || '').trim();
    const rawSecretKey = String(body.secretAccessKey || '').trim();
    const rawEndpoint = String(body.endpoint || '').trim() || DEFAULT_TRIGIS_ENDPOINT;
    const region = String(body.region || '').trim() || 'auto';
    const rawPublicUrl = String(body.publicBaseUrl || '').trim();
    const winKey = sanitizeObjectKey(String(body.winKey || ''), DEFAULT_TIGRIS_WIN_KEY);
    const macKey = sanitizeObjectKey(String(body.macKey || ''), DEFAULT_TIGRIS_MAC_KEY);

    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
      return res.status(400).json({ error: 'Valid Tigris bucket name is required (3–63 lowercase letters, numbers, dots, or hyphens).' });
    }

    const existing = readSavedDesktopTigrisConfig();
    const accessKeyId = rawAccessKey || existing?.accessKeyId || '';
    const secretAccessKey =
      rawSecretKey || (existing && (!rawAccessKey || rawAccessKey === existing.accessKeyId) ? existing.secretAccessKey : '');

    if (accessKeyId.length < 4) {
      return res.status(400).json({ error: 'Valid Tigris Access Key ID is required.' });
    }
    if (secretAccessKey.length < 6) {
      return res.status(400).json({ error: 'Valid Tigris Secret Access Key is required.' });
    }

    let safeEndpoint: string;
    try {
      safeEndpoint = normalizeBaseEndpointForBucket(rawEndpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Tigris endpoint URL.' });
    }

    let safePublicUrl: string | undefined;
    if (rawPublicUrl) {
      try {
        safePublicUrl = normalizeSafeS3Endpoint(rawPublicUrl, DEFAULT_TRIGIS_ENDPOINT);
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Public URL.' });
      }
    }

    const testCfg: S3StorageConfig = {
      provider: 'TrigisAPI',
      endpoint: safeEndpoint,
      bucket,
      accessKeyId,
      secretAccessKey,
      region,
      addressingStyle: 'auto',
      label: 'Desktop Release Tigris Config',
    };

    const connRes = await testS3StorageConnection(testCfg);
    if (!connRes.ok) {
      return res.status(400).json({ error: connRes.error || 'Could not verify Tigris credentials.' });
    }

    const toStore: StoredDesktopTigrisConfig = {
      endpoint: safeEndpoint,
      bucket,
      accessKeyId,
      secretAccessKey,
      region,
      publicBaseUrl: safePublicUrl,
      winKey,
      macKey,
      addressingStyle: connRes.addressingStyle || 'virtual-hosted',
      updatedAt: new Date().toISOString(),
    };
    writeSavedDesktopTigrisConfig(toStore);
    db.prepare("DELETE FROM platform_secrets_meta WHERE key = 'deleted_desktop_tigris_at'").run();

    // Mirror into platform TrigisAPI integration_keys if this (bucket, accessKeyId, endpoint) is not already stored
    try {
      const existingTrigis = parseAllProviderS3Keys('TrigisAPI', true);
      const alreadyMirrored = existingTrigis.some(
        (c) =>
          c.id &&
          c.bucket === toStore.bucket &&
          c.accessKeyId === toStore.accessKeyId &&
          (c.endpoint || DEFAULT_TRIGIS_ENDPOINT) === toStore.endpoint
      );
      if (!alreadyMirrored) {
        const firmRow =
          (db.prepare('SELECT id FROM firms WHERE id = ?').get(req.auth!.firmId) as { id: string } | undefined) ||
          (db.prepare('SELECT id FROM firms ORDER BY created_at ASC LIMIT 1').get() as { id: string } | undefined);
        if (firmRow?.id) {
          const totalFreeTrialTrigis = (
            db
              .prepare(
                "SELECT COUNT(*) as cnt FROM integration_keys WHERE provider = 'TrigisAPI' AND COALESCE(assignment_scope, 'free_trial') = 'free_trial' AND COALESCE(assigned_firm_id, '') = ''"
              )
              .get() as { cnt: number }
          ).cnt;
          const makeActive = totalFreeTrialTrigis === 0 ? 1 : 0;
          const mirrorPayload = encryptSensitive(
            JSON.stringify({
              label: `Desktop Tigris · ${toStore.bucket}`,
              accountId: '',
              accessKeyId: toStore.accessKeyId,
              secretAccessKey: toStore.secretAccessKey,
              bucket: toStore.bucket,
              endpoint: toStore.endpoint,
              region: toStore.region,
              addressingStyle: toStore.addressingStyle || 'auto',
              capacityMb: 0,
            })
          );
          const mirrorKeyId = uid('ikey');
          db.prepare(
            `INSERT INTO integration_keys (id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, capacity_mb, used_bytes, assignment_scope, assigned_firm_id, last_tested_at, last_error, created_by)
             VALUES (?, ?, 'TrigisAPI', ?, ?, ?, ?, ?, 'Connected', 0, 0, 'free_trial', '', datetime('now'), '', ?)`
          ).run(
            mirrorKeyId,
            firmRow.id,
            `Desktop Tigris · ${toStore.bucket}`,
            maskSecret(toStore.accessKeyId),
            `${toStore.bucket} · ${toStore.endpoint}`,
            mirrorPayload,
            makeActive,
            req.auth!.fullName
          );
          if (makeActive) {
            db.prepare(
              `INSERT INTO integrations (id, firm_id, provider, status, config_enc, connected_by, last_tested_at, last_error)
               VALUES (?, ?, 'TrigisAPI', 'Connected', ?, ?, datetime('now'), '')
               ON CONFLICT(firm_id, provider) DO UPDATE SET
                 status = 'Connected',
                 config_enc = excluded.config_enc,
                 connected_by = excluded.connected_by,
                 last_tested_at = excluded.last_tested_at,
                 last_error = ''`
            ).run(uid('int'), firmRow.id, mirrorPayload, req.auth!.fullName);
          }
        }
      }
    } catch {
      // Non-fatal if integration_keys mirror could not be inserted
    }

    const persistence = await syncAllPlatformPersistence('desktop_tigris_saved').catch(() => null);

    return res.json({
      ok: true,
      note: connRes.note || `Connected to Tigris bucket "${bucket}".`,
      persistedToCloud: persistence?.persistedToCloud ?? false,
      cloudTarget: persistence?.cloudTarget ?? '',
      warning: persistence?.warning ?? '',
      savedConfig: {
        configured: true,
        endpoint: toStore.endpoint,
        bucket: toStore.bucket,
        region: toStore.region,
        publicBaseUrl: toStore.publicBaseUrl || '',
        winKey: toStore.winKey || DEFAULT_TIGRIS_WIN_KEY,
        macKey: toStore.macKey || DEFAULT_TIGRIS_MAC_KEY,
        accessKeyPreview: maskAccessKey(toStore.accessKeyId),
        updatedAt: toStore.updatedAt,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save Tigris config.' });
  }
});

// Super Admin: remove dedicated saved desktop Tigris config (falls back to env/platform vault)
router.delete('/desktop/tigris-config', requireAuth, requireSuperAdmin, async (_req: Request, res: Response) => {
  const deletedAt = new Date().toISOString();
  db.prepare('DELETE FROM platform_secrets_meta WHERE key = ?').run(DESKTOP_TIGRIS_META_KEY);
  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('deleted_desktop_tigris_at', ?, ?)"
  ).run(deletedAt, deletedAt);
  markPlatformSecretsUpdated(deletedAt);
  await syncAllPlatformPersistence('desktop_tigris_cleared').catch(() => null);
  return res.json({ ok: true });
});

// Super Admin: generate short-lived presigned PUT URL for direct browser-to-Tigris .exe/.dmg upload
router.post('/desktop/upload/presign', requireAuth, requireSuperAdmin, async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawOs = String(body.os || 'windows').trim().toLowerCase();
    if (rawOs !== 'windows' && rawOs !== 'mac') {
      return res.status(400).json({ error: 'Target platform must be "windows" or "mac".' });
    }
    const os: DesktopOs = rawOs;
    const rawFileName = String(body.fileName || '').trim().toLowerCase();
    if (rawFileName) {
      if (os === 'windows' && !rawFileName.endsWith('.exe')) {
        return res.status(400).json({ error: 'Windows installer upload must be a valid .exe file.' });
      }
      if (os === 'mac' && !rawFileName.endsWith('.dmg')) {
        return res.status(400).json({ error: 'macOS installer upload must be a valid .dmg file.' });
      }
    }

    const candidate = collectTigrisCandidates()[0];
    if (!candidate) {
      return res.status(400).json({
        error: 'No Tigris credentials are configured yet. Save Tigris credentials below or configure TRIGIS_* keys first.',
      });
    }

    const objectKey = getTigrisObjectKey(os, candidate);
    const filename = os === 'windows' ? WIN_ARTIFACT_NAME : MAC_ARTIFACT_NAME;

    const reqOrigin = String(req.headers.origin || '').trim() || '*';
    const corsRes = await ensureS3BucketCorsForOrigin(candidate.cfg, reqOrigin);

    const uploadUrl = createPresignedS3PutUrl(candidate.cfg, objectKey, 600);
    return res.json({
      ok: true,
      uploadUrl,
      objectKey,
      filename,
      bucket: candidate.cfg.bucket,
      endpoint: candidate.cfg.endpoint || DEFAULT_TRIGIS_ENDPOINT,
      corsConfigured: corsRes.ok,
      corsNote: corsRes.error || '',
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to prepare upload URL.' });
  }
});

// Super Admin: verify uploaded installer exists on Tigris and return updated status
router.post('/desktop/upload/verify', requireAuth, requireSuperAdmin, async (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawOs = String(body.os || 'windows').trim().toLowerCase();
  const os: DesktopOs = rawOs === 'mac' ? 'mac' : 'windows';
  const target = await resolveInstallerTarget(os);
  if (!target.ready) {
    return res.status(404).json({
      ok: false,
      error: `Installer object was not found yet for ${os === 'mac' ? 'macOS (.dmg)' : 'Windows (.exe)'}. Check bucket permissions and retry.`,
    });
  }
  return res.json({
    ok: true,
    ready: true,
    source: target.source,
    filename: target.filename,
    url: target.publicStatusUrl,
    contentLength: target.contentLength || null,
    lastModified: target.lastModified || null,
  });
});

export default router;
