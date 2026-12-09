import crypto from 'crypto';
import { db } from './db';

export interface CloudflareD1Config {
  id?: string;
  label?: string;
  accountId: string;
  databaseId: string;
  apiToken: string;
  capacityMb?: number;
  usedBytes?: number;
}

interface D1ApiResponse {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  messages?: Array<{ code?: number; message?: string }>;
  result?: Array<{
    success: boolean;
    results?: Array<Record<string, unknown>>;
    meta?: Record<string, unknown>;
  }>;
}

export const CANONICAL_TABLE_ORDER = [
  'firms',
  'users',
  'firm_memberships',
  'sessions',
  'email_otp_verifications',
  'task_categories',
  'task_types',
  'task_statuses',
  'contact_persons',
  'client_groups',
  'clients',
  'client_contacts',
  'client_group_members',
  'custom_fields',
  'tags',
  'firm_settings',
  'tasks',
  'task_checklists',
  'task_status_history',
  'checklist_templates',
  'successor_rules',
  'successor_queue',
  'todos',
  'payment_sources',
  'payment_categories',
  'receipts_payments',
  'register_doc_types',
  'register_kept_places',
  'register_entries',
  'conversations',
  'chat_messages',
  'message_templates',
  'bulk_campaigns',
  'bulk_campaign_logs',
  'automation_rules',
  'automation_logs',
  'attendance_records',
  'holidays',
  'time_entries',
  'fee_packages',
  'client_fee_packages',
  'invoices',
  'quotations',
  'expenses',
  'files_metadata',
  'integrations',
  'integration_keys',
  'extension_tokens',
  'extension_devices',
  'portal_verification_jobs',
  'firm_brand_assets',
  'promo_templates',
  'promo_automation_rules',
  'promo_delivery_logs',
  'notifications',
  'activity_logs',
  'payment_transactions',
  'contact_leads',
  'platform_secrets_meta',
  'dpdp_consents',
  'dpdp_requests',
  'dpdp_nominees',
  'dpdp_security_logs',
  'dpdp_breach_incidents',
];

function assertSafeIdentifier(name: string): string {
  const clean = String(name || '').trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(clean)) {
    throw new Error(`Unsafe SQLite identifier: ${clean}`);
  }
  return `"${clean}"`;
}

export function validateCloudflareD1Config(cfg: CloudflareD1Config): void {
  const acc = String(cfg.accountId || '').trim();
  const dbId = String(cfg.databaseId || '').trim();
  const token = String(cfg.apiToken || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(acc)) {
    throw new Error('Valid Cloudflare Account ID (32-char hex/slug) is required.');
  }
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(dbId)) {
    throw new Error('Valid Cloudflare D1 Database UUID is required.');
  }
  if (token.length < 10) {
    throw new Error('Valid Cloudflare D1 API Token is required.');
  }
}

export function getEnvCloudflareD1Config(): CloudflareD1Config | null {
  const accountId =
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
    process.env.R2_ACCOUNT_ID?.trim() ||
    '';
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || '';
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() || '';
  const capacityMb = Math.max(0, Math.round(Number(process.env.CLOUDFLARE_D1_CAPACITY_MB || 500)));
  if (!accountId || !databaseId || !apiToken) return null;
  return {
    provider: 'Cloudflare D1',
    label: 'Environment Cloudflare D1 Database',
    accountId,
    databaseId,
    apiToken,
    capacityMb,
  } as CloudflareD1Config;
}

export function isD1QuotaExceededResponse(status: number, message: string): boolean {
  if (status === 413 || status === 507) return true;
  return /quota|storage limit|database is full|size limit|exceeded maximum|SQLITE_FULL/i.test(message);
}

export async function executeCloudflareD1Sql(
  cfg: CloudflareD1Config,
  sql: string,
  params: unknown[] = [],
  timeoutMs = 15000
): Promise<{
  ok: boolean;
  status: number;
  results: Array<Record<string, unknown>>;
  meta?: Record<string, unknown>;
  quotaFull?: boolean;
  error?: string;
}> {
  validateCloudflareD1Config(cfg);
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId.trim())}/d1/database/${encodeURIComponent(cfg.databaseId.trim())}/query`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params.length > 0 ? { sql, params } : { sql }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const data = (await res.json().catch(() => null)) as D1ApiResponse | null;
    if (!res.ok || !data?.success) {
      const errMsg =
        data?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
        `Cloudflare D1 HTTP ${res.status}`;
      return {
        ok: false,
        status: res.status,
        results: [],
        quotaFull: isD1QuotaExceededResponse(res.status, errMsg),
        error: errMsg,
      };
    }

    const first = data.result?.[0];
    if (first && first.success === false) {
      return {
        ok: false,
        status: res.status,
        results: [],
        quotaFull: isD1QuotaExceededResponse(res.status, 'Query failed'),
        error: 'Cloudflare D1 query execution returned success=false',
      };
    }

    return {
      ok: true,
      status: res.status,
      results: Array.isArray(first?.results) ? first.results : [],
      meta: first?.meta,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      results: [],
      quotaFull: false,
      error: err instanceof Error ? err.message : 'Unable to reach Cloudflare D1 API',
    };
  }
}

export async function testCloudflareD1Connection(cfg: CloudflareD1Config): Promise<{
  ok: boolean;
  note?: string;
  error?: string;
}> {
  try {
    validateCloudflareD1Config(cfg);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid Cloudflare D1 configuration.' };
  }

  const ping = await executeCloudflareD1Sql(cfg, 'SELECT 1 AS d1_ok', [], 10000);
  if (!ping.ok) {
    return { ok: false, error: ping.error || 'Cloudflare D1 verification failed.' };
  }
  return {
    ok: true,
    note: `Cloudflare D1 database ${cfg.databaseId.slice(0, 8)}… verified via REST API`,
  };
}

let lastAppliedSchemaDigest = '';
const d1SchemaVerifiedDbIds = new Set<string>();

function getOrderedTableNamesFromDb(): string[] {
  const existing = (
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{
      name: string;
    }>
  ).map((r) => r.name);
  const existingSet = new Set(existing);
  const ordered = CANONICAL_TABLE_ORDER.filter((t) => existingSet.has(t));
  for (const t of existing) {
    if (!ordered.includes(t)) ordered.push(t);
  }
  return ordered;
}

export async function ensureCloudflareD1Schema(cfg: CloudflareD1Config): Promise<{ ok: boolean; quotaFull?: boolean; error?: string }> {
  const ddlRows = db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'
       ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name ASC`
    )
    .all() as Array<{ type: string; name: string; sql: string }>;

  const statements = ddlRows.map((row) => {
    const raw = row.sql.trim().replace(/;+$/, '');
    if (row.type === 'table') {
      return raw.replace(/^CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\s)/i, 'CREATE TABLE IF NOT EXISTS ') + ';';
    }
    return raw.replace(/^CREATE\s+(UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\s)/i, 'CREATE $1INDEX IF NOT EXISTS ') + ';';
  });

  const digest = crypto.createHash('sha1').update(statements.join('\n')).digest('hex');
  const cacheKey = `${cfg.databaseId}:${digest}`;
  if (d1SchemaVerifiedDbIds.has(cacheKey) && lastAppliedSchemaDigest === digest) {
    return { ok: true };
  }

  // Batch DDL statements into compact chunks under D1 HTTP payload limits
  const chunkSize = 12;
  for (let i = 0; i < statements.length; i += chunkSize) {
    const batchSql = statements.slice(i, i + chunkSize).join('\n');
    const res = await executeCloudflareD1Sql(cfg, batchSql, [], 20000);
    if (!res.ok) {
      return { ok: false, quotaFull: res.quotaFull, error: res.error };
    }
  }

  lastAppliedSchemaDigest = digest;
  d1SchemaVerifiedDbIds.add(cacheKey);
  return { ok: true };
}

export async function syncDatabaseToCloudflareD1(cfg: CloudflareD1Config): Promise<{
  ok: boolean;
  rowsSynced: number;
  tablesSynced: number;
  bytesEstimated: number;
  quotaFull?: boolean;
  error?: string;
}> {
  const schemaRes = await ensureCloudflareD1Schema(cfg);
  if (!schemaRes.ok) {
    return {
      ok: false,
      rowsSynced: 0,
      tablesSynced: 0,
      bytesEstimated: 0,
      quotaFull: schemaRes.quotaFull,
      error: schemaRes.error,
    };
  }

  const orderedTables = getOrderedTableNamesFromDb();
  let rowsSynced = 0;
  let tablesSynced = 0;
  let bytesEstimated = 0;

  for (const table of orderedTables) {
    const safeTable = assertSafeIdentifier(table);
    const rows = db.prepare(`SELECT * FROM ${safeTable}`).all() as Array<Record<string, unknown>>;
    if (rows.length === 0) continue;

    const cols = Object.keys(rows[0]);
    if (cols.length === 0) continue;
    const quotedCols = cols.map(assertSafeIdentifier).join(', ');
    const singlePlaceholder = `(${cols.map(() => '?').join(', ')})`;

    // Cloudflare D1 enforces <=100 bound parameters per SQL statement
    const maxRowsPerQuery = Math.max(1, Math.floor(90 / cols.length));

    for (let i = 0; i < rows.length; i += maxRowsPerQuery) {
      const chunk = rows.slice(i, i + maxRowsPerQuery);
      const valuesClause = chunk.map(() => singlePlaceholder).join(', ');
      const sql = `INSERT OR REPLACE INTO ${safeTable} (${quotedCols}) VALUES ${valuesClause}`;
      const params: unknown[] = [];
      for (const r of chunk) {
        for (const c of cols) {
          const val = r[c];
          if (val === undefined) {
            params.push(null);
          } else if (Buffer.isBuffer(val)) {
            params.push(val.toString('base64'));
          } else {
            params.push(val);
          }
        }
      }
      bytesEstimated += Buffer.byteLength(JSON.stringify(params), 'utf8');
      const res = await executeCloudflareD1Sql(cfg, sql, params, 20000);
      if (!res.ok) {
        return {
          ok: false,
          rowsSynced,
          tablesSynced,
          bytesEstimated,
          quotaFull: res.quotaFull,
          error: `D1 sync failed on ${table}: ${res.error || 'unknown error'}`,
        };
      }
      rowsSynced += chunk.length;
    }
    tablesSynced++;
  }

  return { ok: true, rowsSynced, tablesSynced, bytesEstimated };
}

export async function hydrateDatabaseFromCloudflareD1(cfg: CloudflareD1Config): Promise<{
  ok: boolean;
  rowsRestored: number;
  tablesRestored: number;
  empty?: boolean;
  error?: string;
}> {
  const countCheck = await executeCloudflareD1Sql(cfg, 'SELECT COUNT(*) AS cnt FROM firms', [], 10000);
  if (!countCheck.ok) {
    const noSuchTable = /no such table/i.test(countCheck.error || '');
    return {
      ok: false,
      rowsRestored: 0,
      tablesRestored: 0,
      empty: noSuchTable,
      error: countCheck.error,
    };
  }
  const firmsCount = Number((countCheck.results[0] as { cnt?: number })?.cnt || 0);
  if (firmsCount <= 0) {
    return { ok: false, rowsRestored: 0, tablesRestored: 0, empty: true, error: 'D1 database contains zero firm rows' };
  }

  const orderedTables = getOrderedTableNamesFromDb();
  const tableData = new Map<string, Array<Record<string, unknown>>>();

  for (const table of orderedTables) {
    const safeTable = assertSafeIdentifier(table);
    const res = await executeCloudflareD1Sql(cfg, `SELECT * FROM ${safeTable}`, [], 15000);
    if (!res.ok) {
      // Table might not exist yet on an older D1 schema; continue safely
      continue;
    }
    if (res.results.length > 0) {
      tableData.set(table, res.results);
    }
  }

  if (!tableData.has('firms') || (tableData.get('firms')?.length || 0) === 0) {
    return { ok: false, rowsRestored: 0, tablesRestored: 0, empty: true, error: 'No firms data found in Cloudflare D1' };
  }

  let rowsRestored = 0;
  let tablesRestored = 0;

  db.pragma('foreign_keys = OFF');
  try {
    const restoreTx = db.transaction(() => {
      // Clear initial empty/seed state before applying authoritative remote rows
      for (const table of [...orderedTables].reverse()) {
        const safeTable = assertSafeIdentifier(table);
        db.prepare(`DELETE FROM ${safeTable}`).run();
      }

      for (const table of orderedTables) {
        const rows = tableData.get(table);
        if (!rows || rows.length === 0) continue;

        const tableColsInfo = db.prepare(`PRAGMA table_info(${assertSafeIdentifier(table)})`).all() as Array<{ name: string }>;
        const validColSet = new Set(tableColsInfo.map((c) => c.name));
        const cols = Object.keys(rows[0]).filter((c) => validColSet.has(c));
        if (cols.length === 0) continue;

        const safeTable = assertSafeIdentifier(table);
        const quotedCols = cols.map(assertSafeIdentifier).join(', ');
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT OR REPLACE INTO ${safeTable} (${quotedCols}) VALUES (${placeholders})`);

        for (const r of rows) {
          stmt.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
          rowsRestored++;
        }
        tablesRestored++;
      }
    });
    restoreTx();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  return { ok: true, rowsRestored, tablesRestored };
}

const D1_PLATFORM_VAULT_DDL = `
  CREATE TABLE IF NOT EXISTS easyfirms_platform_vault (
    id TEXT PRIMARY KEY,
    payload_enc TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

export async function syncPlatformSecretsToD1(
  cfg: CloudflareD1Config,
  encryptedEnvelope: string,
  updatedAt: string
): Promise<{ ok: boolean; error?: string }> {
  const ddlRes = await executeCloudflareD1Sql(cfg, D1_PLATFORM_VAULT_DDL, [], 10000);
  if (!ddlRes.ok) {
    return { ok: false, error: ddlRes.error || 'Failed to prepare D1 platform vault table' };
  }
  const upsertRes = await executeCloudflareD1Sql(
    cfg,
    'INSERT OR REPLACE INTO easyfirms_platform_vault (id, payload_enc, updated_at) VALUES (?, ?, ?)',
    ['primary', encryptedEnvelope, updatedAt],
    12000
  );
  if (!upsertRes.ok) {
    return { ok: false, error: upsertRes.error || 'Failed to write D1 platform vault' };
  }
  return { ok: true };
}

export async function hydratePlatformSecretsFromD1(
  cfg: CloudflareD1Config
): Promise<{ encryptedEnvelope: string | null; updatedAt?: string; error?: string }> {
  const res = await executeCloudflareD1Sql(
    cfg,
    'SELECT payload_enc, updated_at FROM easyfirms_platform_vault WHERE id = ?',
    ['primary'],
    10000
  );
  if (!res.ok) {
    return { encryptedEnvelope: null, error: res.error };
  }
  const row = res.results[0] as { payload_enc?: unknown; updated_at?: unknown } | undefined;
  if (!row || typeof row.payload_enc !== 'string' || !row.payload_enc) {
    return { encryptedEnvelope: null };
  }
  return {
    encryptedEnvelope: row.payload_enc,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}
