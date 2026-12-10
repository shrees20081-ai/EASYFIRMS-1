import crypto from 'crypto';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { getLocalDataDir } from './crypto';

function getLocalSqliteDbPath(): string | null {
  const dir = getLocalDataDir();
  return dir ? path.join(dir, 'easyfirms.db') : null;
}

function configureSqliteConn(conn: Database.Database, fileBacked: boolean): Database.Database {
  conn.pragma('busy_timeout = 5000');
  conn.pragma('foreign_keys = ON');
  if (fileBacked) {
    try {
      conn.pragma('journal_mode = DELETE');
      conn.pragma('synchronous = NORMAL');
    } catch {
      // ignore pragma fallback
    }
  }
  return conn;
}

function openActiveDatabase(): Database.Database {
  const dbPath = getLocalSqliteDbPath();
  if (dbPath) {
    try {
      const conn = configureSqliteConn(new Database(dbPath), true);
      const check = conn.pragma('quick_check', { simple: true });
      if (check === 'ok') {
        return conn;
      }
      conn.close();
    } catch {
      // fall through to backup/clean db
    }
    try {
      if (fs.existsSync(dbPath)) {
        fs.renameSync(dbPath, `${dbPath}.corrupt.${Date.now()}`);
      }
      return configureSqliteConn(new Database(dbPath), true);
    } catch {
      // fall back to :memory: if directory became unwritable
    }
  }
  return configureSqliteConn(new Database(':memory:'), false);
}

let currentDb: Database.Database = openActiveDatabase();

export function isLocalFileSqliteActive(): boolean {
  return Boolean(getLocalSqliteDbPath());
}

export const db: Database.Database = new Proxy({} as Database.Database, {
  get(_target, prop) {
    const val = (currentDb as unknown as Record<PropertyKey, unknown>)[prop];
    return typeof val === 'function' ? (val as (...args: unknown[]) => unknown).bind(currentDb) : val;
  },
});

export function exportDatabaseBuffer(): Buffer {
  return currentDb.serialize();
}

export function replaceDatabaseFromBuffer(buf: Buffer): void {
  const dbPath = getLocalSqliteDbPath();
  if (dbPath) {
    const tmpPath = `${dbPath}.tmp.${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmpPath, buf, { mode: 0o600 });
    const verifyConn = configureSqliteConn(new Database(tmpPath), true);
    const check = verifyConn.pragma('quick_check', { simple: true });
    verifyConn.close();
    if (check !== 'ok') {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      throw new Error(`Hydrated SQLite snapshot integrity check failed: ${String(check)}`);
    }

    const prev = currentDb;
    try {
      prev.close();
    } catch {
      // ignore
    }
    for (const suffix of ['-wal', '-shm', '-journal']) {
      try {
        if (fs.existsSync(`${dbPath}${suffix}`)) fs.unlinkSync(`${dbPath}${suffix}`);
      } catch {
        // ignore
      }
    }
    fs.renameSync(tmpPath, dbPath);
    currentDb = configureSqliteConn(new Database(dbPath), true);
    return;
  }

  const next = configureSqliteConn(new Database(buf), false);
  const check = next.pragma('quick_check', { simple: true });
  if (check !== 'ok') {
    next.close();
    throw new Error(`Hydrated SQLite snapshot integrity check failed: ${String(check)}`);
  }
  const prev = currentDb;
  currentDb = next;
  try {
    prev.close();
  } catch {
    // ignore close error on previous ephemeral mirror
  }
}

export function resetEphemeralDatabase(): void {
  const prev = currentDb;
  try {
    prev.close();
  } catch {
    // ignore
  }
  const dbPath = getLocalSqliteDbPath();
  if (dbPath) {
    for (const target of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, `${dbPath}-journal`]) {
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {
        // ignore
      }
    }
  }
  currentDb = openActiveDatabase();
}

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDatabase() {
  const candidates = [
    path.resolve(process.cwd(), 'cloudflare', 'migrations', '0001_initial.sql'),
    path.resolve(process.cwd(), '..', 'cloudflare', 'migrations', '0001_initial.sql'),
    path.resolve(process.cwd(), '..', '..', 'cloudflare', 'migrations', '0001_initial.sql'),
  ];
  const migrationPath = candidates.find((p) => fs.existsSync(p));
  if (!migrationPath) {
    throw new Error('Database migration SQL file cloudflare/migrations/0001_initial.sql not found.');
  }
  const sql = fs.readFileSync(migrationPath, 'utf8');
  db.exec(sql);

  // Idempotent upgrades for schema parity across hydrated cloud snapshots & Cloudflare D1
  ensureColumn('task_types', 'require_portal_verification', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('task_types', 'portal_kind', "TEXT NOT NULL DEFAULT 'none'");
  ensureColumn('tasks', 'portal_verified', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tasks', 'portal_verification_state', "TEXT NOT NULL DEFAULT 'Unchecked'");
  ensureColumn('tasks', 'portal_verified_at', "TEXT DEFAULT ''");
  ensureColumn('tasks', 'portal_ack_no', "TEXT DEFAULT ''");
  ensureColumn('tasks', 'portal_filed_date', "TEXT DEFAULT ''");
  ensureColumn('tasks', 'portal_verification_method', "TEXT DEFAULT ''");
  ensureColumn('tasks', 'portal_confidence', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tasks', 'portal_verification_note', "TEXT DEFAULT ''");
  ensureColumn('firm_settings', 'verify_gst', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'auto_verify_background', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'auto_revert_unverified', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'auto_recheck_interval_mins', 'INTEGER NOT NULL DEFAULT 30');
  ensureColumn('firm_settings', 'background_verification_activated', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'portal_rules_v2_initialized', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'portal_rules_v3_disabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firm_settings', 'last_portal_recheck_at', "TEXT DEFAULT ''");

  // Disable background & portal verification by default across firms/tasks unless explicitly activated
  const needsV3Reset = db
    .prepare('SELECT COUNT(*) as c FROM firm_settings WHERE COALESCE(portal_rules_v3_disabled, 0) = 0')
    .get() as { c: number };
  if (needsV3Reset.c > 0) {
    db.exec(`
      UPDATE firm_settings
      SET verify_gst = 0,
          verify_itr = 0,
          verify_tds = 0,
          auto_verify_background = 0,
          auto_revert_unverified = 0,
          background_verification_activated = 0,
          portal_rules_v2_initialized = 1,
          portal_rules_v3_disabled = 1
      WHERE COALESCE(portal_rules_v3_disabled, 0) = 0;

      UPDATE task_types SET require_portal_verification = 0 WHERE require_portal_verification != 0;

      UPDATE portal_verification_jobs
      SET status = 'Cancelled',
          step_message = 'Background verification disabled by default',
          updated_at = datetime('now')
      WHERE status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile');

      UPDATE tasks
      SET portal_verification_state = 'Unchecked',
          portal_verification_method = '',
          portal_verification_note = ''
      WHERE portal_verification_state IN ('Verifying', 'False', 'MissingCredentials');
    `);
  }

  db.exec(`
    UPDATE task_types
    SET portal_kind = CASE
      WHEN category_id IN (SELECT id FROM task_categories WHERE name = 'GST') THEN 'gst'
      WHEN lower(name) LIKE '%tds%' OR lower(name) LIKE '%tcs%' THEN 'tds'
      WHEN category_id IN (SELECT id FROM task_categories WHERE name = 'Income Tax') THEN 'income_tax'
      WHEN category_id IN (SELECT id FROM task_categories WHERE name = 'MCA') THEN 'mca'
      ELSE 'other'
    END
    WHERE portal_kind IS NULL OR portal_kind = 'none';
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS extension_tokens (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Chrome Extension',
      token_hash TEXT NOT NULL UNIQUE,
      token_prefix TEXT NOT NULL DEFAULT '',
      token_enc TEXT DEFAULT '',
      scope TEXT NOT NULL DEFAULT 'firm',
      created_by_user_id TEXT DEFAULT '',
      created_by_name TEXT DEFAULT '',
      last_seen_at TEXT DEFAULT '',
      revoked_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_extension_tokens_firm ON extension_tokens(firm_id, revoked_at);

    CREATE TABLE IF NOT EXISTS extension_devices (
      id TEXT PRIMARY KEY,
      token_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      device_name TEXT DEFAULT '',
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_claimed_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(token_id, device_id),
      FOREIGN KEY (token_id) REFERENCES extension_tokens(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_extension_devices_token_seen ON extension_devices(token_id, last_seen_at);

    CREATE TABLE IF NOT EXISTS integration_keys (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Primary Key',
      key_preview TEXT NOT NULL DEFAULT '',
      endpoint_or_target TEXT NOT NULL DEFAULT '',
      config_enc TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Configured',
      last_tested_at TEXT DEFAULT '',
      last_error TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_integration_keys_firm_provider ON integration_keys(firm_id, provider, is_active);

    CREATE TABLE IF NOT EXISTS portal_verification_jobs (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      batch_id TEXT DEFAULT '',
      task_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      requested_by_user_id TEXT DEFAULT '',
      requested_by_name TEXT DEFAULT '',
      portal_kind TEXT NOT NULL DEFAULT 'income_tax',
      status TEXT NOT NULL DEFAULT 'Queued',
      completion_date TEXT NOT NULL DEFAULT '',
      step_message TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      result_json TEXT DEFAULT '{}',
      claimed_by_token_id TEXT DEFAULT '',
      claimed_at TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_portal_jobs_firm_status ON portal_verification_jobs(firm_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_portal_jobs_batch ON portal_verification_jobs(firm_id, batch_id);
  `);
  ensureColumn('firm_memberships', 'designation', "TEXT DEFAULT ''");
  ensureColumn('extension_tokens', 'token_enc', "TEXT DEFAULT ''");
  ensureColumn('extension_tokens', 'scope', "TEXT NOT NULL DEFAULT 'firm'");
  ensureColumn('portal_verification_jobs', 'mode', "TEXT NOT NULL DEFAULT 'extension'");
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_otp_verifications (
      id TEXT PRIMARY KEY,
      purpose TEXT NOT NULL DEFAULT 'signup',
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      otp_salt TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      attempts INTEGER NOT NULL DEFAULT 0,
      resend_after TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_email_otp_lookup ON email_otp_verifications(email, purpose, consumed_at, created_at);

    CREATE TABLE IF NOT EXISTS firm_brand_assets (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'create',
      prompt TEXT NOT NULL,
      aspect_ratio TEXT NOT NULL DEFAULT '16:9',
      image_size TEXT NOT NULL DEFAULT '1K',
      mime_type TEXT NOT NULL DEFAULT 'image/png',
      storage_key TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      text_note TEXT DEFAULT '',
      saved_file_id TEXT DEFAULT '',
      is_website_banner INTEGER NOT NULL DEFAULT 0,
      created_by_user_id TEXT DEFAULT '',
      created_by_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_brand_assets_firm ON firm_brand_assets(firm_id, created_at);

    CREATE TABLE IF NOT EXISTS promo_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'Both',
      subject TEXT NOT NULL DEFAULT '',
      headline TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT 'Upgrade to Starter Practice',
      cta_url TEXT NOT NULL DEFAULT '/checkout',
      email_body TEXT NOT NULL DEFAULT '',
      whatsapp_body TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT 'Super Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promo_automation_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      target_segment TEXT NOT NULL DEFAULT 'free_trial',
      trigger_type TEXT NOT NULL DEFAULT 'recurring',
      channel TEXT NOT NULL DEFAULT 'Both',
      template_id TEXT DEFAULT '',
      interval_hours INTEGER NOT NULL DEFAULT 24,
      expiring_within_days INTEGER NOT NULL DEFAULT 3,
      cooldown_hours INTEGER NOT NULL DEFAULT 72,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT DEFAULT '',
      created_by TEXT DEFAULT 'Super Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promo_delivery_logs (
      id TEXT PRIMARY KEY,
      rule_id TEXT DEFAULT '',
      rule_name TEXT NOT NULL DEFAULT 'Manual Broadcast',
      template_id TEXT DEFAULT '',
      target_firm_id TEXT NOT NULL,
      target_firm_name TEXT NOT NULL DEFAULT '',
      target_user_id TEXT DEFAULT '',
      recipient_name TEXT NOT NULL DEFAULT '',
      recipient_email TEXT DEFAULT '',
      recipient_mobile TEXT DEFAULT '',
      channel TEXT NOT NULL,
      delivery_provider TEXT NOT NULL DEFAULT '',
      provider_message_id TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Sent',
      error_message TEXT DEFAULT '',
      dispatch_source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_promo_logs_dedup ON promo_delivery_logs(rule_id, target_firm_id, channel, created_at);

    CREATE TABLE IF NOT EXISTS platform_secrets_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureColumn('integration_keys', 'capacity_mb', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('integration_keys', 'used_bytes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('integration_keys', 'assignment_scope', "TEXT NOT NULL DEFAULT 'free_trial'");
  ensureColumn('integration_keys', 'assigned_firm_id', "TEXT DEFAULT ''");
  ensureColumn('firms', 'whatsapp_free_msgs_used', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('firms', 'whatsapp_free_msgs_limit', 'INTEGER NOT NULL DEFAULT 90');
  ensureColumn('files_metadata', 'storage_key_id', "TEXT DEFAULT ''");
  ensureColumn('files_metadata', 'doc_category', "TEXT DEFAULT 'General'");
  ensureColumn('payment_transactions', 'gateway', "TEXT NOT NULL DEFAULT 'FamGateway'");
  ensureColumn('payment_transactions', 'gateway_order_id', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'checkout_url', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'upi_intent_url', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'extra_storage_gb', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('payment_transactions', 'paid_at', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'utr', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'verification_note', "TEXT DEFAULT ''");
  ensureColumn('payment_transactions', 'verified_by', "TEXT DEFAULT ''");
  ensureColumn('bulk_campaign_logs', 'provider_message_id', "TEXT DEFAULT ''");
  ensureColumn('bulk_campaign_logs', 'delivery_provider', "TEXT DEFAULT ''");
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_integration_keys_scope ON integration_keys(provider, assignment_scope, assigned_firm_id, is_active)'
  );

  // Idempotent DPDP Act 2023 & Rules 2025 tables for hydrated cloud snapshots
  db.exec(`
    CREATE TABLE IF NOT EXISTS dpdp_consents (
      id TEXT PRIMARY KEY,
      firm_id TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      subject_email TEXT DEFAULT '',
      subject_name TEXT DEFAULT '',
      visitor_id TEXT DEFAULT '',
      purpose TEXT NOT NULL,
      granted INTEGER NOT NULL DEFAULT 1,
      notice_version TEXT NOT NULL DEFAULT '2025.1',
      source TEXT NOT NULL DEFAULT 'web',
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      withdrawn_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_dpdp_consents_subject ON dpdp_consents(user_id, subject_email, purpose);

    CREATE TABLE IF NOT EXISTS dpdp_requests (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL,
      requester_name TEXT NOT NULL DEFAULT '',
      requester_email TEXT NOT NULL DEFAULT '',
      request_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted',
      details TEXT DEFAULT '',
      statutory_hold_reason TEXT DEFAULT '',
      statutory_hold_until TEXT DEFAULT '',
      resolution_note TEXT DEFAULT '',
      resolved_by TEXT DEFAULT '',
      resolved_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_dpdp_requests_user ON dpdp_requests(user_id, firm_id, status);

    CREATE TABLE IF NOT EXISTS dpdp_nominees (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      firm_id TEXT DEFAULT '',
      nominee_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT '',
      nominee_email TEXT NOT NULL DEFAULT '',
      nominee_phone TEXT DEFAULT '',
      identity_note TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dpdp_security_logs (
      id TEXT PRIMARY KEY,
      firm_id TEXT DEFAULT '',
      actor_user_id TEXT DEFAULT '',
      actor_email TEXT DEFAULT '',
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      target_resource TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_dpdp_sec_logs_time ON dpdp_security_logs(created_at, event_type);

    CREATE TABLE IF NOT EXISTS dpdp_breach_incidents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'Medium',
      affected_firms_count INTEGER NOT NULL DEFAULT 0,
      affected_principals_count INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL DEFAULT '',
      containment_actions TEXT DEFAULT '',
      discovered_at TEXT NOT NULL DEFAULT (datetime('now')),
      board_notified_at TEXT DEFAULT '',
      principals_notified_at TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Investigating',
      reported_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Remove deprecated Firebase and Resend provider rows cleanly
  db.exec(`
    DELETE FROM integration_keys WHERE provider IN ('Firebase', 'Resend Email');
    DELETE FROM integrations WHERE provider = 'Resend Email';
    DELETE FROM integrations
    WHERE provider = 'Firebase'
      AND firm_id IN (SELECT firm_id FROM integrations WHERE provider = 'TrigisAPI');
    UPDATE integrations
    SET provider = 'TrigisAPI', status = 'Not connected', config_enc = '', last_error = ''
    WHERE provider = 'Firebase';
  `);
}

export function uid(prefix = ''): string {
  const rand = crypto.randomBytes(6).toString('hex') + Date.now().toString(36);
  return prefix ? `${prefix}_${rand}` : rand;
}
