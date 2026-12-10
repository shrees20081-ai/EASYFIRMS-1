import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';

// Configure ephemeral app DB & security key before importing server modules
process.env.CREDENTIAL_ENCRYPTION_KEY = process.env.CREDENTIAL_ENCRYPTION_KEY || 'e2e_cloud_persistence_secret_32_bytes_min';
process.env.STRICT_CLOUD_PERSISTENCE = 'true';

import { db, initDatabase, resetEphemeralDatabase } from '../server/db';
import { ensureDemoWorkspace } from '../server/seed';
import { decryptSensitive, encryptSensitive } from '../server/crypto';
import {
  commitCloudDatabaseSnapshot,
  getCloudPersistenceStatus,
  hydrateDatabaseOnStartup,
  MASTER_DB_GZ_KEY,
  PLATFORM_SECRETS_VAULT_KEY,
  syncAllPlatformPersistence,
} from '../server/cloudPersistence';
import { booksDb, initBooksDatabase, resetEphemeralBooksDatabase } from '../server/booksDb';
import {
  BOOKS_DB_GZ_KEY,
  commitBooksDatabaseSnapshot,
  getBooksCloudPersistenceStatus,
  hydrateBooksDatabaseOnStartup,
} from '../server/booksCloudPersistence';
import { storeFirmDocumentWithTierRouting } from '../server/routes/pmsOperations';
import { pushVariablesToNetlify, testNetlifyConnection } from '../server/secretsManager';

const TRIGIS_BUCKET_1 = 'trigis-bucket-1';
const TRIGIS_BUCKET_2 = 'trigis-bucket-2';
const R2_BUCKET = 'easyfirms-r2-failover';
const CF_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
const CF_D1_DB_ID = '11111111-2222-3333-4444-555555555555';
const CF_API_TOKEN = ['cfut', 'cloud', 'persistence', 'test', 'token', '123456'].join('_');
const TEST_NETLIFY_TOKEN = ['nfp', 'perm', 'key', '001'].join('_');
const TEST_BREVO_KEY = ['xkeysib', 'permanent', 'secret', '999'].join('_');

const objectStores = new Map<string, Map<string, { body: Buffer; contentType: string }>>([
  [TRIGIS_BUCKET_1, new Map()],
  [TRIGIS_BUCKET_2, new Map()],
  [R2_BUCKET, new Map()],
]);
const quotaFullBuckets = new Set<string>();
let simulateCloudTransientError = false;
const d1BackingDb = new Database(':memory:');
d1BackingDb.pragma('foreign_keys = OFF');
const netlifyEnvStore = new Map<string, string>([['EXISTING_SITE_VAR', 'old_val']]);

const originalFetch = globalThis.fetch;

function resolveBucketAndKey(url: URL): { bucket: string; objectKey: string } | null {
  for (const b of [TRIGIS_BUCKET_1, TRIGIS_BUCKET_2, R2_BUCKET]) {
    if (url.hostname.startsWith(`${b}.`)) {
      return { bucket: b, objectKey: decodeURIComponent(url.pathname.replace(/^\/+/, '')) };
    }
    if (url.pathname.startsWith(`/${b}/`) || url.pathname === `/${b}`) {
      const rest = url.pathname.slice(b.length + 1).replace(/^\/+/, '');
      return { bucket: b, objectKey: decodeURIComponent(rest) };
    }
  }
  return null;
}

function installCloudFetchInterceptor() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl);

    if (simulateCloudTransientError) {
      return new Response('Upstream storage outage', { status: 503 });
    }

    // 1. Cloudflare D1 REST API interceptor
    if (url.hostname === 'api.cloudflare.com' && url.pathname.includes(`/d1/database/${CF_D1_DB_ID}/query`)) {
      const auth = new Headers(init?.headers || {}).get('Authorization') || '';
      if (!auth.includes(CF_API_TOKEN)) {
        return new Response(JSON.stringify({ success: false, errors: [{ message: 'Invalid Cloudflare token' }] }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const rawBody = typeof init?.body === 'string' ? init.body : '';
      const payload = JSON.parse(rawBody || '{}') as { sql?: string; params?: unknown[] };
      const sql = String(payload.sql || '').trim();
      const params = Array.isArray(payload.params) ? payload.params : [];

      try {
        if (params.length > 0) {
          if (/^(SELECT|PRAGMA|WITH)\b/i.test(sql)) {
            const rows = d1BackingDb.prepare(sql).all(...params);
            return new Response(JSON.stringify({ success: true, result: [{ success: true, results: rows }] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          d1BackingDb.prepare(sql).run(...params);
          return new Response(JSON.stringify({ success: true, result: [{ success: true, results: [] }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (/^(SELECT|PRAGMA|WITH)\b/i.test(sql) && !sql.includes(';')) {
          const rows = d1BackingDb.prepare(sql).all();
          return new Response(JSON.stringify({ success: true, result: [{ success: true, results: rows }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        d1BackingDb.exec(sql);
        return new Response(JSON.stringify({ success: true, result: [{ success: true, results: [] }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({
            success: false,
            errors: [{ message: err instanceof Error ? err.message : 'D1 SQL error' }],
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    // 2. TrigisAPI & Cloudflare R2 S3-compatible interceptor
    const s3Target = resolveBucketAndKey(url);
    if (s3Target) {
      const store = objectStores.get(s3Target.bucket)!;
      const method = String(init?.method || 'GET').toUpperCase();

      if (method === 'PUT') {
        if (quotaFullBuckets.has(s3Target.bucket)) {
          return new Response(
            '<?xml version="1.0" encoding="UTF-8"?><Error><Code>QuotaExceeded</Code><Message>Storage bucket quota full</Message></Error>',
            { status: 507, headers: { 'Content-Type': 'application/xml' } }
          );
        }
        const rawBody = init?.body;
        const buf = Buffer.isBuffer(rawBody)
          ? Buffer.from(rawBody)
          : rawBody instanceof Uint8Array
            ? Buffer.from(rawBody)
            : Buffer.from(String(rawBody || ''), 'utf8');
        const ct = new Headers(init?.headers || {}).get('Content-Type') || 'application/octet-stream';
        store.set(s3Target.objectKey, { body: buf, contentType: ct });
        return new Response('', { status: 200, headers: { ETag: '"mock-etag"' } });
      }

      if (method === 'GET' || method === 'HEAD') {
        if (!s3Target.objectKey) {
          return new Response('<ListBucketResult><Name>' + s3Target.bucket + '</Name></ListBucketResult>', {
            status: 200,
            headers: { 'Content-Type': 'application/xml' },
          });
        }
        const entry = store.get(s3Target.objectKey);
        if (!entry) {
          return new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 });
        }
        return new Response(method === 'HEAD' ? null : new Uint8Array(entry.body), {
          status: 200,
          headers: { 'Content-Type': entry.contentType },
        });
      }

      if (method === 'DELETE') {
        store.delete(s3Target.objectKey);
        return new Response('', { status: 204 });
      }
    }

    // 3. Netlify REST API interceptor (site lookup + account env list/create/update)
    if (url.hostname === 'api.netlify.com' && url.pathname.startsWith('/api/v1/')) {
      const auth = new Headers(init?.headers || {}).get('Authorization') || '';
      if (!auth.includes(TEST_NETLIFY_TOKEN)) {
        return new Response(JSON.stringify({ message: 'Unauthorized Netlify token' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.pathname === '/api/v1/sites/site-easyfirms-001' && (init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'site-easyfirms-001',
            name: 'easyfirms-prod',
            account_id: 'acc_netlify_001',
            account_slug: 'easyfirms',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.pathname === '/api/v1/accounts/acc_netlify_001/env' && (init?.method || 'GET').toUpperCase() === 'GET') {
        const list = Array.from(netlifyEnvStore.entries()).map(([key, value]) => ({
          key,
          values: [{ context: 'all', value }],
        }));
        return new Response(JSON.stringify(list), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.pathname === '/api/v1/accounts/acc_netlify_001/env' && (init?.method || '').toUpperCase() === 'POST') {
        const items = JSON.parse(String(init?.body || '[]')) as Array<{ key: string; values: Array<{ value: string }> }>;
        for (const item of items) {
          netlifyEnvStore.set(item.key, item.values?.[0]?.value || '');
        }
        return new Response(JSON.stringify(items), { status: 201, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.pathname.startsWith('/api/v1/accounts/acc_netlify_001/env/') && (init?.method || '').toUpperCase() === 'PUT') {
        const key = decodeURIComponent(url.pathname.split('/').pop() || '');
        const body = JSON.parse(String(init?.body || '{}')) as { values?: Array<{ value: string }> };
        netlifyEnvStore.set(key, body.values?.[0]?.value || '');
        return new Response(JSON.stringify({ key }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }

    return originalFetch(input, init);
  }) as typeof fetch;
}

function insertIntegrationKey(params: {
  id: string;
  firmId: string;
  provider: string;
  label: string;
  config: Record<string, unknown>;
  isActive: number;
  capacityMb: number;
}) {
  db.prepare(
    `INSERT INTO integration_keys (
      id, firm_id, provider, label, key_preview, endpoint_or_target, config_enc, is_active, status, capacity_mb, used_bytes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Connected', ?, 0, 'Cloud Test')`
  ).run(
    params.id,
    params.firmId,
    params.provider,
    params.label,
    'test_key_***',
    String(params.config.bucket || params.config.databaseId || ''),
    encryptSensitive(JSON.stringify(params.config)),
    params.isActive,
    params.capacityMb
  );
}

async function run() {
  console.log('Running Zero-Local Cloud Persistence & Failover Tests...');
  installCloudFetchInterceptor();

  try {
    // 1. Fresh ephemeral boot — confirm zero local SQLite files exist on disk
    resetEphemeralDatabase();
    initDatabase();
    ensureDemoWorkspace();
    resetEphemeralBooksDatabase();
    initBooksDatabase();
    assert.equal(fs.existsSync('data/easyfirms.db'), false, 'data/easyfirms.db must never be created');
    assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false, 'data/easyfirms-free-storage.sqlite3 must never be created');
    assert.equal(fs.existsSync('data/easyfirms-books.db'), false, 'data/easyfirms-books.db must never be created');

    // 2. Without any cloud keys configured, strict document routing MUST reject (never fall back locally)
    await assert.rejects(
      () =>
        storeFirmDocumentWithTierRouting({
          firmId: 'firm_demo_shree',
          fileName: 'unconfigured.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Must reject without remote keys'),
          storageKey: 'firm_demo_shree/unconfigured.txt',
        }),
      (err: any) => err?.code === 'CLOUD_STORAGE_REQUIRED' && err?.status === 503
    );
    assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false, 'Rejected upload must not write local sqlite3 file');

    // 3. Configure Trigis Key 1 (Primary), Trigis Key 2 (Secondary), Cloudflare R2, and Cloudflare D1
    insertIntegrationKey({
      id: 'ikey_trigis_1',
      firmId: 'firm_demo_shree',
      provider: 'TrigisAPI',
      label: 'Trigis Bucket 1',
      config: {
        provider: 'TrigisAPI',
        label: 'Trigis Bucket 1',
        accessKeyId: 'tid_test_1',
        secretAccessKey: 'tsec_test_1',
        bucket: TRIGIS_BUCKET_1,
        endpoint: 'https://t3.storage.dev',
        region: 'auto',
        capacityMb: 5,
      },
      isActive: 1,
      capacityMb: 5,
    });
    insertIntegrationKey({
      id: 'ikey_trigis_2',
      firmId: 'firm_demo_shree',
      provider: 'TrigisAPI',
      label: 'Trigis Bucket 2',
      config: {
        provider: 'TrigisAPI',
        label: 'Trigis Bucket 2',
        accessKeyId: 'tid_test_2',
        secretAccessKey: 'tsec_test_2',
        bucket: TRIGIS_BUCKET_2,
        endpoint: 'https://t3.storage.dev',
        region: 'auto',
        capacityMb: 5,
      },
      isActive: 0,
      capacityMb: 5,
    });
    insertIntegrationKey({
      id: 'ikey_r2_1',
      firmId: 'firm_demo_shree',
      provider: 'Cloudflare R2',
      label: 'R2 Failover Bucket',
      config: {
        provider: 'Cloudflare R2',
        label: 'R2 Failover Bucket',
        accountId: CF_ACCOUNT_ID,
        accessKeyId: 'r2_ak_1',
        secretAccessKey: 'r2_sk_1',
        bucket: R2_BUCKET,
        region: 'auto',
        capacityMb: 50,
      },
      isActive: 1,
      capacityMb: 50,
    });
    insertIntegrationKey({
      id: 'ikey_d1_1',
      firmId: 'firm_demo_shree',
      provider: 'Cloudflare D1',
      label: 'Cloudflare D1 Failover SQL',
      config: {
        label: 'Cloudflare D1 Failover SQL',
        accountId: CF_ACCOUNT_ID,
        databaseId: CF_D1_DB_ID,
        apiToken: CF_API_TOKEN,
        capacityMb: 500,
      },
      isActive: 1,
      capacityMb: 500,
    });

    // Seed custom client + encrypted portal logins + task
    const encLogins = encryptSensitive(JSON.stringify({ gstUser: 'cloud_gst', gstPass: 'CloudSecret#99' }));
    db.prepare(
      `INSERT INTO clients (id, firm_id, file_no, client_type, name, pan, gst_applicable, gstin, email, mobile, encrypted_logins)
       VALUES (?, 'firm_demo_shree', 'CLD-01', 'Private Limited Company', 'Cloud Test Mfg Pvt Ltd', 'AAACC1234F', 1, '27AAACC1234F1Z5', 'tax@cloudmfg.in', '9823994723', ?)`
    ).run('cli_cloud_1', encLogins);

    // 4. Primary sync must write compressed DB snapshot to Trigis Bucket 1
    const snap1 = await commitCloudDatabaseSnapshot({ reason: 'test_primary_trigis' });
    assert.equal(snap1.ok, true);
    assert.equal(snap1.routedTarget, 'TrigisAPI');
    assert.ok(snap1.provider.includes('Trigis Bucket 1'));
    assert.ok(objectStores.get(TRIGIS_BUCKET_1)!.has(MASTER_DB_GZ_KEY), 'Expected master DB snapshot in Trigis Bucket 1');
    assert.equal(objectStores.get(R2_BUCKET)!.has(MASTER_DB_GZ_KEY), false, 'R2 master DB snapshot should remain standby while Trigis has free capacity');
    assert.ok(objectStores.get(R2_BUCKET)!.has(PLATFORM_SECRETS_VAULT_KEY), 'Expected encrypted secrets vault replicated across R2 for key durability');

    // 4b. Separate Books DB sync must also commit primary snapshot to Trigis Bucket 1 under BOOKS_DB_GZ_KEY
    booksDb
      .prepare(
        `INSERT INTO books_organisations (id, firm_id, name, gst_registered, gstin, state_name, first_financial_year, deals_in)
         VALUES ('bkorg_cloud_1', 'firm_demo_shree', 'Books Cloud Enterprise', 1, '27AABCB1234C1Z9', 'Maharashtra', '2025-26', 'Both')`
      )
      .run();
    const booksSnap1 = await commitBooksDatabaseSnapshot({ reason: 'test_books_primary_trigis' });
    assert.equal(booksSnap1.ok, true);
    assert.equal(booksSnap1.routedTarget, 'TrigisAPI');
    assert.ok(objectStores.get(TRIGIS_BUCKET_1)!.has(BOOKS_DB_GZ_KEY), 'Expected separate Books DB snapshot in Trigis Bucket 1');
    assert.equal(objectStores.get(R2_BUCKET)!.has(BOOKS_DB_GZ_KEY), false, 'Books R2 snapshot should remain standby while Trigis has capacity');

    // 5. Simulate Trigis Bucket 1 quota full -> must automatically mark Key 1 Full and shift to Trigis Bucket 2
    quotaFullBuckets.add(TRIGIS_BUCKET_1);
    const snap2 = await commitCloudDatabaseSnapshot({ reason: 'test_rotate_trigis2' });
    assert.equal(snap2.ok, true);
    assert.equal(snap2.routedTarget, 'TrigisAPI');
    assert.ok(snap2.provider.includes('Trigis Bucket 2'));
    assert.ok(objectStores.get(TRIGIS_BUCKET_2)!.has(MASTER_DB_GZ_KEY), 'Expected failover snapshot in Trigis Bucket 2');
    const k1State = db.prepare("SELECT status, is_active FROM integration_keys WHERE id = 'ikey_trigis_1'").get() as any;
    assert.equal(k1State.status, 'Full', 'Trigis Key 1 must be marked Full after quota exhaustion');
    assert.equal(k1State.is_active, 0);

    // 6. Simulate Trigis Bucket 2 ALSO full -> must fail over automatically to Cloudflare R2 + Cloudflare D1
    quotaFullBuckets.add(TRIGIS_BUCKET_2);
    db.prepare(
      `INSERT INTO clients (id, firm_id, file_no, client_type, name, pan, gst_applicable, gstin, email, mobile, encrypted_logins)
       VALUES (?, 'firm_demo_shree', 'CLD-02', 'LLP', 'Post-Failover Tax Advisors LLP', 'AABFP9988K', 1, '27AABFP9988K1Z1', 'hello@postfailover.in', '9823994723', ?)`
    ).run('cli_cloud_2', encryptSensitive(JSON.stringify({ itPassword: 'D1RestoredPassword#1' })));

    const snap3 = await commitCloudDatabaseSnapshot({ reason: 'test_failover_cloudflare' });
    assert.equal(snap3.ok, true, `Cloudflare failover failed: ${snap3.error}`);
    assert.equal(snap3.routedTarget, 'Cloudflare R2 + D1');
    assert.equal(snap3.r2Synced, true);
    assert.equal(snap3.d1Synced, true);
    assert.ok(objectStores.get(R2_BUCKET)!.has(MASTER_DB_GZ_KEY), 'Expected master DB snapshot in Cloudflare R2');

    const k2State = db.prepare("SELECT status, is_active FROM integration_keys WHERE id = 'ikey_trigis_2'").get() as any;
    assert.equal(k2State.status, 'Full', 'Trigis Key 2 must be marked Full');

    // Verify D1 backing relational SQL database actually holds cli_cloud_2
    const d1ClientRow = d1BackingDb.prepare("SELECT name, email FROM clients WHERE id = 'cli_cloud_2'").get() as any;
    assert.equal(d1ClientRow?.name, 'Post-Failover Tax Advisors LLP');

    const posture = getCloudPersistenceStatus();
    assert.equal(posture.zeroLocalPersistence, true);
    assert.equal(posture.trigisAllFull, true);
    assert.ok(posture.activeMode.startsWith('Cloudflare Failover Active'));
    assert.equal(posture.providers.trigis.fullKeys, 2);
    assert.equal(posture.providers.cloudflareR2.availableKeys, 1);
    assert.equal(posture.providers.cloudflareD1.availableKeys, 1);

    // 6b. With Trigis full, Books DB commit must automatically fail over to Cloudflare R2
    booksDb
      .prepare(
        `INSERT INTO books_organisations (id, firm_id, name, gst_registered, gstin, state_name, first_financial_year, deals_in)
         VALUES ('bkorg_cloud_2', 'firm_demo_shree', 'Books R2 Failover Org', 0, '', 'Maharashtra', '2025-26', 'Services')`
      )
      .run();
    const booksSnapR2 = await commitBooksDatabaseSnapshot({ reason: 'test_books_failover_r2' });
    assert.equal(booksSnapR2.ok, true, `Books R2 failover failed: ${booksSnapR2.error}`);
    assert.equal(booksSnapR2.routedTarget, 'Cloudflare R2');
    assert.equal(booksSnapR2.r2Synced, true);
    assert.ok(objectStores.get(R2_BUCKET)!.has(BOOKS_DB_GZ_KEY), 'Expected separate Books DB snapshot in Cloudflare R2');
    const booksPosture = getBooksCloudPersistenceStatus();
    assert.equal(booksPosture.snapshotKey, BOOKS_DB_GZ_KEY);
    assert.equal(booksPosture.orgCount >= 2, true);

    // 7. Cold-boot hydration test A: Hydrate completely empty RAM DB from TrigisAPI
    process.env.TRIGIS_ENDPOINT = 'https://t3.storage.dev';
    process.env.TRIGIS_ACCESS_KEY_ID = 'tid_test_1';
    process.env.TRIGIS_SECRET_ACCESS_KEY = 'tsec_test_1';
    process.env.TRIGIS_BUCKET = TRIGIS_BUCKET_1;
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_D1_DATABASE_ID;

    resetEphemeralDatabase();
    const hydTrigis = await hydrateDatabaseOnStartup();
    assert.equal(hydTrigis.hydrated, true);
    assert.equal(hydTrigis.source, 'TrigisAPI');
    const restoredTrigisClient = db.prepare("SELECT name, encrypted_logins FROM clients WHERE id = 'cli_cloud_1'").get() as any;
    assert.equal(restoredTrigisClient?.name, 'Cloud Test Mfg Pvt Ltd');
    assert.equal(JSON.parse(decryptSensitive(restoredTrigisClient.encrypted_logins)).gstPass, 'CloudSecret#99');

    // Separate Books DB cold-boot hydration from TrigisAPI
    resetEphemeralBooksDatabase();
    const hydBooksTrigis = await hydrateBooksDatabaseOnStartup();
    assert.equal(hydBooksTrigis.hydrated, true);
    assert.equal(hydBooksTrigis.source, 'TrigisAPI');
    const restoredBooksTrigis = booksDb.prepare("SELECT name FROM books_organisations WHERE id = 'bkorg_cloud_1'").get() as any;
    assert.equal(restoredBooksTrigis?.name, 'Books Cloud Enterprise');

    // 8. Cold-boot hydration test B: Clear Trigis env -> Hydrate completely empty RAM DB from Cloudflare R2
    delete process.env.TRIGIS_ACCESS_KEY_ID;
    delete process.env.TRIGIS_SECRET_ACCESS_KEY;
    delete process.env.TRIGIS_BUCKET;
    process.env.R2_ACCOUNT_ID = CF_ACCOUNT_ID;
    process.env.R2_ACCESS_KEY_ID = 'r2_ak_1';
    process.env.R2_SECRET_ACCESS_KEY = 'r2_sk_1';
    process.env.R2_BUCKET_NAME = R2_BUCKET;

    resetEphemeralDatabase();
    const hydR2 = await hydrateDatabaseOnStartup();
    assert.equal(hydR2.hydrated, true);
    assert.equal(hydR2.source, 'Cloudflare R2');
    const restoredR2Client = db.prepare("SELECT name FROM clients WHERE id = 'cli_cloud_2'").get() as any;
    assert.equal(restoredR2Client?.name, 'Post-Failover Tax Advisors LLP');

    // Separate Books DB cold-boot hydration from Cloudflare R2 failover
    resetEphemeralBooksDatabase();
    const hydBooksR2 = await hydrateBooksDatabaseOnStartup();
    assert.equal(hydBooksR2.hydrated, true);
    assert.equal(hydBooksR2.source, 'Cloudflare R2');
    const restoredBooksR2 = booksDb.prepare("SELECT name FROM books_organisations WHERE id = 'bkorg_cloud_2'").get() as any;
    assert.equal(restoredBooksR2?.name, 'Books R2 Failover Org');

    // 9. Cold-boot hydration test C: Clear R2 env -> Hydrate completely empty RAM DB from Cloudflare D1 SQL REST API
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET_NAME;
    process.env.CLOUDFLARE_ACCOUNT_ID = CF_ACCOUNT_ID;
    process.env.CLOUDFLARE_D1_DATABASE_ID = CF_D1_DB_ID;
    process.env.CLOUDFLARE_API_TOKEN = CF_API_TOKEN;

    resetEphemeralDatabase();
    const hydD1 = await hydrateDatabaseOnStartup();
    assert.equal(hydD1.hydrated, true, `D1 hydration failed: ${hydD1.detail}`);
    assert.equal(hydD1.source, 'Cloudflare D1');
    const restoredD1Client = db.prepare("SELECT name, encrypted_logins FROM clients WHERE id = 'cli_cloud_2'").get() as any;
    assert.equal(restoredD1Client?.name, 'Post-Failover Tax Advisors LLP');
    assert.equal(JSON.parse(decryptSensitive(restoredD1Client.encrypted_logins)).itPassword, 'D1RestoredPassword#1');

    // Confirm uploaded gzip buffers were genuine gzipped SQLite binaries
    const gz = objectStores.get(R2_BUCKET)!.get(MASTER_DB_GZ_KEY)!.body;
    const rawSqlite = zlib.gunzipSync(gz);
    assert.equal(rawSqlite.subarray(0, 15).toString('utf8'), 'SQLite format 3');

    const booksGz = objectStores.get(R2_BUCKET)!.get(BOOKS_DB_GZ_KEY)!.body;
    const rawBooksSqlite = zlib.gunzipSync(booksGz);
    assert.equal(rawBooksSqlite.subarray(0, 15).toString('utf8'), 'SQLite format 3');

    // Confirm zero local DB files after full run
    assert.equal(fs.existsSync('data/easyfirms.db'), false);
    assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false);
    assert.equal(fs.existsSync('data/easyfirms-books.db'), false);

    // 10. Multi-provider Super Admin API keys persistence across restarts (S3 + D1 Platform Vault)
    quotaFullBuckets.clear();
    resetEphemeralDatabase();
    initDatabase();
    ensureDemoWorkspace();

    insertIntegrationKey({
      id: 'ikey_trigis_persist',
      firmId: 'firm_demo_shree',
      provider: 'TrigisAPI',
      label: 'Primary Trigis',
      config: {
        provider: 'TrigisAPI',
        accessKeyId: 'tid_test_1',
        secretAccessKey: 'tsec_test_1',
        bucket: TRIGIS_BUCKET_1,
        endpoint: 'https://t3.storage.dev',
        region: 'auto',
      },
      isActive: 1,
      capacityMb: 0,
    });
    insertIntegrationKey({
      id: 'ikey_d1_persist',
      firmId: 'firm_demo_shree',
      provider: 'Cloudflare D1',
      label: 'Primary D1',
      config: {
        accountId: CF_ACCOUNT_ID,
        databaseId: CF_D1_DB_ID,
        apiToken: CF_API_TOKEN,
        capacityMb: 500,
      },
      isActive: 1,
      capacityMb: 500,
    });
    insertIntegrationKey({
      id: 'ikey_brevo_persist',
      firmId: 'firm_demo_shree',
      provider: 'Brevo Email',
      label: 'Brevo Production',
      config: { mode: 'api', apiKey: TEST_BREVO_KEY, senderEmail: 'ops@easyfirms.in' },
      isActive: 1,
      capacityMb: 0,
    });
    insertIntegrationKey({
      id: 'ikey_rich_persist',
      firmId: 'firm_demo_shree',
      provider: 'RichAutomate',
      label: 'RichAutomate Live',
      config: { apiKey: 'ra_live_perm_123', senderId: 'EFIRM', baseUrl: 'https://richautomate.in/api/v1' },
      isActive: 1,
      capacityMb: 0,
    });
    insertIntegrationKey({
      id: 'ikey_wa_persist',
      firmId: 'firm_demo_shree',
      provider: 'WhatsApp',
      label: 'WhatsApp Temporary Key',
      config: { apiKey: 'wa_perm_secret_777', endpointOrSender: '919823994723' },
      isActive: 1,
      capacityMb: 0,
    });
    insertIntegrationKey({
      id: 'ikey_netlify_persist',
      firmId: 'firm_demo_shree',
      provider: 'Netlify',
      label: 'Netlify Production Site',
      config: { authToken: TEST_NETLIFY_TOKEN, siteId: 'site-easyfirms-001' },
      isActive: 1,
      capacityMb: 0,
    });

    const unifiedSync = await syncAllPlatformPersistence('test_all_providers_persist');
    assert.equal(unifiedSync.persistedToCloud, true);
    assert.equal(unifiedSync.vaultSynced, true);
    assert.ok(objectStores.get(TRIGIS_BUCKET_1)!.has(PLATFORM_SECRETS_VAULT_KEY), 'Expected all-provider encrypted vault in Trigis');

    // Simulate cold start via Trigis env bootstrap and wipe RAM DB completely
    process.env.TRIGIS_ENDPOINT = 'https://t3.storage.dev';
    process.env.TRIGIS_ACCESS_KEY_ID = 'tid_test_1';
    process.env.TRIGIS_SECRET_ACCESS_KEY = 'tsec_test_1';
    process.env.TRIGIS_BUCKET = TRIGIS_BUCKET_1;
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_D1_DATABASE_ID;

    resetEphemeralDatabase();
    const hydAllProviders = await hydrateDatabaseOnStartup();
    assert.equal(hydAllProviders.hydrated, true);
    const restoredBrevo = db.prepare("SELECT config_enc FROM integration_keys WHERE id = 'ikey_brevo_persist'").get() as any;
    assert.equal(JSON.parse(decryptSensitive(restoredBrevo.config_enc)).apiKey, TEST_BREVO_KEY);
    const restoredNetlify = db.prepare("SELECT config_enc FROM integration_keys WHERE id = 'ikey_netlify_persist'").get() as any;
    assert.equal(JSON.parse(decryptSensitive(restoredNetlify.config_enc)).siteId, 'site-easyfirms-001');

    // 11. Manual deletion permanence: delete WhatsApp key -> sync -> wipe DB -> cold boot -> deleted key stays deleted
    db.prepare("DELETE FROM integration_keys WHERE id = 'ikey_wa_persist'").run();
    await syncAllPlatformPersistence('test_manual_delete');
    // Even if master DB snapshot was absent and only D1 vault survived, deleted key stays deleted
    objectStores.get(TRIGIS_BUCKET_1)!.delete(MASTER_DB_GZ_KEY);
    objectStores.get(TRIGIS_BUCKET_1)!.delete(PLATFORM_SECRETS_VAULT_KEY);
    delete process.env.TRIGIS_ACCESS_KEY_ID;
    delete process.env.TRIGIS_SECRET_ACCESS_KEY;
    delete process.env.TRIGIS_BUCKET;
    process.env.CLOUDFLARE_ACCOUNT_ID = CF_ACCOUNT_ID;
    process.env.CLOUDFLARE_D1_DATABASE_ID = CF_D1_DB_ID;
    process.env.CLOUDFLARE_API_TOKEN = CF_API_TOKEN;

    resetEphemeralDatabase();
    initDatabase();
    ensureDemoWorkspace();
    // Clear relational integration_keys in D1 snapshot table so hydration exercises D1 platform vault
    d1BackingDb.exec('DELETE FROM integration_keys');
    const hydD1Vault = await hydrateDatabaseOnStartup();
    assert.equal(hydD1Vault.blockedByError, false);
    const deletedKeyCheck = db.prepare("SELECT id FROM integration_keys WHERE id = 'ikey_wa_persist'").get();
    assert.equal(deletedKeyCheck, undefined, 'Manually deleted API key must stay deleted after cold restart');
    const survivingRich = db.prepare("SELECT config_enc FROM integration_keys WHERE id = 'ikey_rich_persist'").get() as any;
    assert.equal(JSON.parse(decryptSensitive(survivingRich.config_enc)).apiKey, 'ra_live_perm_123');

    // 12. Startup transient error guard: 503 from storage must return blockedByError=true so baseline does not overwrite backups
    simulateCloudTransientError = true;
    process.env.TRIGIS_ENDPOINT = 'https://t3.storage.dev';
    process.env.TRIGIS_ACCESS_KEY_ID = 'tid_test_1';
    process.env.TRIGIS_SECRET_ACCESS_KEY = 'tsec_test_1';
    process.env.TRIGIS_BUCKET = TRIGIS_BUCKET_1;
    resetEphemeralDatabase();
    const blockedBoot = await hydrateDatabaseOnStartup();
    assert.equal(blockedBoot.blockedByError, true, 'Transient 503 during startup hydration must set blockedByError=true');
    simulateCloudTransientError = false;
    const recoveredBoot = await hydrateDatabaseOnStartup();
    assert.equal(recoveredBoot.blockedByError, false);

    // 13. Encryption fallback decryption across missing/added CREDENTIAL_ENCRYPTION_KEY
    const prevKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
    delete process.env.CREDENTIAL_ENCRYPTION_KEY;
    const legacyCipher = encryptSensitive(JSON.stringify({ apiKey: 'saved_before_env_key_added' }));
    process.env.CREDENTIAL_ENCRYPTION_KEY = prevKey;
    assert.equal(JSON.parse(decryptSensitive(legacyCipher)).apiKey, 'saved_before_env_key_added');

    // 14. Netlify Site verification and Environment Variable push (create + update, filtering NETLIFY_* meta vars)
    const netlifyCheck = await testNetlifyConnection({ authToken: TEST_NETLIFY_TOKEN, siteId: 'site-easyfirms-001' });
    assert.equal(netlifyCheck.ok, true);
    assert.equal(netlifyCheck.siteName, 'easyfirms-prod');
    const netlifyPush = await pushVariablesToNetlify({
      TRIGIS_BUCKET: TRIGIS_BUCKET_1,
      EXISTING_SITE_VAR: 'updated_val',
      NETLIFY_AUTH_TOKEN: 'should_not_echo_back',
    });
    assert.equal(netlifyPush.ok, true);
    assert.equal(netlifyPush.syncedCount, 2);
    assert.equal(netlifyEnvStore.get('TRIGIS_BUCKET'), TRIGIS_BUCKET_1);
    assert.equal(netlifyEnvStore.get('EXISTING_SITE_VAR'), 'updated_val');
    assert.equal(netlifyEnvStore.has('NETLIFY_AUTH_TOKEN'), false);

    // 15. Netlify Functions Express handler cold-start hydration & rewrite routing (/.netlify/functions/api/health)
    process.env.EASYFIRMS_NO_LISTEN = '1';
    const { handler: netlifyApiHandler } = await import('../netlify/functions/api');
    const healthRes = (await netlifyApiHandler(
      {
        path: '/.netlify/functions/api/health',
        httpMethod: 'GET',
        headers: { host: 'easyfirms.netlify.app' },
        queryStringParameters: {},
        body: null,
        isBase64Encoded: false,
      },
      { callbackWaitsForEmptyEventLoop: true }
    )) as { statusCode: number; body: string };
    assert.equal(healthRes.statusCode, 200);
    assert.equal(JSON.parse(healthRes.body).ok, true);

    console.log('ALL ZERO-LOCAL CLOUD PERSISTENCE, NETLIFY FUNCTIONS & HYDRATION TESTS PASSED!');
  } finally {
    globalThis.fetch = originalFetch;
    d1BackingDb.close();
  }
}

run().catch((err) => {
  console.error('CLOUD PERSISTENCE TEST FAILED:', err);
  process.exit(1);
});
