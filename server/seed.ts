import crypto from 'crypto';
import { db, uid } from './db';
import { decryptSensitive, encryptSensitive, hashPassword } from './crypto';

export function seedFirmDefaults(firmId: string, ownerUserId: string) {
  const existingCats = db.prepare('SELECT COUNT(*) as c FROM task_categories WHERE firm_id = ?').get(firmId) as { c: number };
  if (existingCats.c > 0) return;

  const gstCatId = uid('cat');
  const itCatId = uid('cat');
  const mcaCatId = uid('cat');
  const otherCatId = uid('cat');

  const insertCat = db.prepare(
    'INSERT INTO task_categories (id, firm_id, name, is_predefined, is_active) VALUES (?, ?, ?, 1, 1)'
  );
  insertCat.run(gstCatId, firmId, 'GST');
  insertCat.run(itCatId, firmId, 'Income Tax');
  insertCat.run(mcaCatId, firmId, 'MCA');
  insertCat.run(otherCatId, firmId, 'Other');

  const taskTypesSeed: Array<[string, string, string, number, number, string]> = [
    [gstCatId, 'CMP-08', 'Quarterly', 18, 1, 'Composition taxpayer quarterly statement'],
    [gstCatId, 'GSTR-1 (Monthly)', 'Monthly', 11, 1, 'Monthly outward supplies return'],
    [gstCatId, 'GSTR-1 (Quarterly)', 'Quarterly', 13, 1, 'QRMP quarterly outward supplies return'],
    [gstCatId, 'GSTR-1A (Monthly)', 'Monthly', 18, 1, 'Monthly GSTR-1 amendment return'],
    [gstCatId, 'GSTR-1A (Quarterly)', 'Quarterly', 18, 1, 'Quarterly GSTR-1 amendment return'],
    [gstCatId, 'GSTR-3B (Monthly)', 'Monthly', 20, 1, 'Monthly GST summary return and tax payment'],
    [gstCatId, 'GSTR-3B (Quarterly)', 'Quarterly', 22, 1, 'QRMP quarterly summary return'],
    [gstCatId, 'GSTR-4', 'Yearly', 30, 4, 'Annual return for composition taxpayers'],
    [gstCatId, 'GSTR-7', 'Monthly', 10, 1, 'TDS return under GST'],
    [gstCatId, 'GSTR-8', 'Monthly', 10, 1, 'TCS statement for e-commerce operators'],
    [gstCatId, 'GSTR-9', 'Yearly', 31, 12, 'Annual GST return'],
    [gstCatId, 'GSTR-9C', 'Yearly', 31, 12, 'Annual GST reconciliation statement'],
    [gstCatId, 'IFF', 'Monthly', 13, 1, 'Invoice Furnishing Facility for QRMP'],
    [gstCatId, 'PMT-06', 'Monthly', 25, 1, 'QRMP monthly tax challan payment'],
    [gstCatId, 'GST Audit', 'Yearly', 31, 12, 'Annual GST compliance audit'],
    [itCatId, 'Advance Tax', 'Quarterly', 15, 0, 'Quarterly advance income tax instalment'],
    [itCatId, 'Advance Tax - One Instalment', 'Yearly', 15, 3, '44AD/44ADA presumptive advance tax'],
    [itCatId, 'ITR - Income Tax Audit', 'Yearly', 31, 10, 'Income Tax Return with 44AB tax audit'],
    [itCatId, 'ITR - Stat Audit', 'Yearly', 31, 10, 'ITR for companies/entities under statutory audit'],
    [itCatId, 'ITR - Unaudited', 'Yearly', 31, 7, 'ITR for non-audit individuals, HUFs and firms'],
    [itCatId, 'SFT', 'Yearly', 31, 5, 'Statement of Financial Transactions'],
    [itCatId, 'TCS Return', 'Quarterly', 15, 1, 'Quarterly TCS Form 27EQ return'],
    [itCatId, 'TDS Return - Non Resident', 'Quarterly', 31, 1, 'Form 27Q quarterly TDS return'],
    [itCatId, 'TDS Return - Non Salary', 'Quarterly', 31, 1, 'Form 26Q quarterly TDS return'],
    [itCatId, 'TDS Return - Salary', 'Quarterly', 31, 1, 'Form 24Q quarterly TDS return'],
    [mcaCatId, 'AOC-4', 'Yearly', 30, 10, 'Filing of financial statements with ROC'],
    [mcaCatId, 'DPT-3', 'Yearly', 30, 6, 'Annual return of deposits'],
    [mcaCatId, 'Form 11', 'Yearly', 30, 5, 'LLP Annual Return'],
    [mcaCatId, 'Form 8', 'Yearly', 30, 10, 'LLP Statement of Account & Solvency'],
    [mcaCatId, 'MGT-7', 'Yearly', 30, 11, 'Company Annual Return'],
  ];

  const insertType = db.prepare(
    `INSERT INTO task_types (id, firm_id, category_id, name, frequency, due_day, due_month_offset, description, portal_kind)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const [catId, name, freq, day, offset, desc] of taskTypesSeed) {
    const portalKind =
      catId === gstCatId
        ? 'gst'
        : name.toLowerCase().includes('tds') || name.toLowerCase().includes('tcs')
          ? 'tds'
          : catId === itCatId
            ? 'income_tax'
            : catId === mcaCatId
              ? 'mca'
              : 'other';
    insertType.run(uid('tt'), firmId, catId, name, freq, day, offset, desc, portalKind);
  }

  const statuses: Array<[string, string, string]> = [
    ['Completed', '#16A34A', 'Status for tasks which are completed.'],
    ['Ignore Tracking', '#64748B', 'Status for tasks which are not tracked anymore.'],
    ['Not Required', '#94A3B8', 'Status for tasks which are not required for the client.'],
    ['Pending', '#D97706', 'Status for tasks which are pending or in progress.'],
  ];
  const insertStatus = db.prepare(
    `INSERT INTO task_statuses (id, firm_id, name, color, description, applies_to, is_system)
     VALUES (?, ?, ?, ?, ?, 'All tasks', 1)`
  );
  for (const [name, color, desc] of statuses) {
    insertStatus.run(uid('st'), firmId, name, color, desc);
  }

  db.prepare('INSERT INTO payment_sources (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(
    uid('src'),
    firmId,
    'Cash',
    'Firm petty cash account'
  );
  db.prepare('INSERT INTO payment_sources (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(
    uid('src'),
    firmId,
    'HDFC Current Account',
    'Primary firm bank account'
  );

  for (const [name, desc] of [
    ['Professional Fees', 'Statutory filing & retainer billing'],
    ['Government Challan', 'Client GST / TDS / ROC reimbursements'],
    ['Office Expense', 'Firm administrative expenses'],
  ]) {
    db.prepare('INSERT INTO payment_categories (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(
      uid('pcat'),
      firmId,
      name,
      desc
    );
  }

  for (const docName of ['Bank Statement', 'Sales & Purchase Invoices', 'PAN / Aadhaar KYC', 'DSC Token']) {
    db.prepare('INSERT INTO register_doc_types (id, firm_id, name) VALUES (?, ?, ?)').run(uid('doc'), firmId, docName);
  }
  for (const place of ['Steel Cupboard A', 'Digital Vault', 'Partner Desk Drawer']) {
    db.prepare('INSERT INTO register_kept_places (id, firm_id, name) VALUES (?, ?, ?)').run(uid('loc'), firmId, place);
  }

  db.prepare(
    `INSERT OR IGNORE INTO firm_settings
       (firm_id, verify_itr, verify_tds, verify_gst, auto_verify_background, auto_revert_unverified, auto_recheck_interval_mins, background_verification_activated, portal_rules_v2_initialized, portal_rules_v3_disabled, default_task_users_json)
     VALUES (?, 0, 0, 0, 0, 0, 30, 0, 1, 1, ?)`
  ).run(firmId, JSON.stringify([{ task: 'All Tasks (Task Type)', users: [ownerUserId], workingUser: ownerUserId }]));

  const convId = uid('conv');
  db.prepare('INSERT INTO conversations (id, firm_id, kind, title, created_by) VALUES (?, ?, ?, ?, ?)').run(
    convId,
    firmId,
    'Group',
    'Firm General Desk',
    ownerUserId
  );

  for (const provider of ['TrigisAPI', 'Cloudflare R2', 'Cloudflare D1', 'Gmail', 'Google Drive', 'Google Sheets', 'RichAutomate', 'WhatsApp', 'FamGateway', 'Finexo Books']) {
    db.prepare(
      'INSERT OR IGNORE INTO integrations (id, firm_id, provider, status) VALUES (?, ?, ?, ?)'
    ).run(uid('int'), firmId, provider, 'Not connected');
  }
}

export function ensurePromoDefaults() {
  const count = (db.prepare('SELECT COUNT(*) as c FROM promo_templates').get() as { c: number }).c;
  if (count > 0) return;

  const tplWelcome = uid('ptpl');
  const tplExpiry = uid('ptpl');
  const tplPaidUpsell = uid('ptpl');

  const insertTpl = db.prepare(
    `INSERT INTO promo_templates (id, name, channel, subject, headline, cta_label, cta_url, email_body, whatsapp_body, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'System Seed')`
  );

  insertTpl.run(
    tplWelcome,
    'Welcome New Trial Signup',
    'Both',
    'Welcome to EASYFIRMS, {{OwnerName}} — Set Up {{FirmName}} in 3 Minutes',
    'Your {{PlanName}} Workspace Is Ready',
    'Open Practice Dashboard',
    '/pms/dashboard',
    'Welcome to EASYFIRMS! Your practice {{FirmName}} is active on {{PlanName}}.\n\nQuick setup checklist:\n1. Add your client master or import from Excel/Google Sheets\n2. Generate recurring GST, TDS & ITR compliance tasks\n3. Upgrade to Starter Practice anytime to unlock 90 free RichAutomate WhatsApp reminders.\n\nNeed onboarding assistance? Reply directly to this email.',
    'Hello {{OwnerName}}, welcome to EASYFIRMS! Your workspace for {{FirmName}} ({{PlanName}}) is active until {{TrialEndsAt}}. Start managing GST, ITR & client tasks now, or upgrade at {{UpgradeLink}}.'
  );

  insertTpl.run(
    tplExpiry,
    'Trial Expiring — Upgrade to Starter Practice',
    'Both',
    '{{FirmName}}: Your 7-Day Free Trial Ends {{TrialEndsAt}} — Lock Starter Practice',
    'Continue Uninterrupted Filing & Unlock WhatsApp Reminders',
    'Upgrade to Starter Practice (₹4,999/yr)',
    '/checkout?plan=starter_annual',
    'Hello {{OwnerName}},\n\nYour 7-day trial for {{FirmName}} is ending on {{TrialEndsAt}}.\n\nUpgrade to Starter Practice (₹4,999/year, zero GST) to keep your 3 GB encrypted vault, unlimited compliance workflows, and 90 free RichAutomate WhatsApp messages once plus WhatsApp Cloud API support.',
    'Reminder for {{OwnerName}}: {{FirmName}} Free Trial ends {{TrialEndsAt}}. Upgrade to Starter Practice at ₹4,999/yr to unlock 90 free WhatsApp alerts & 3 GB cloud storage: {{UpgradeLink}}'
  );

  insertTpl.run(
    tplPaidUpsell,
    'Paid Partner Growth & Storage Pack Offer',
    'Both',
    'Thank You {{OwnerName}} — Exclusive Scaling Tips for {{FirmName}}',
    'Get More From Your {{PlanName}} Subscription',
    'Explore Growth & Storage Packs',
    '/pms/billing',
    'Thank you for choosing EASYFIRMS for {{FirmName}} ({{PlanName}}).\n\nDid you know you can enable automated 5-day GST & ITR filing nudges and pair the EASYFIRMS Portal Sync Chrome Extension for one-click Income Tax & GST verification?\n\nVisit Billing & Plans anytime to add +2 GB encrypted vault packs or upgrade to Growth Firm.',
    'Hi {{OwnerName}}, thank you for partnering with EASYFIRMS ({{PlanName}}) for {{FirmName}}! Enable automated GST/ITR client reminders or expand vault storage anytime at {{UpgradeLink}}.'
  );

  const insertRule = db.prepare(
    `INSERT INTO promo_automation_rules
       (id, name, description, target_segment, trigger_type, channel, template_id, interval_hours, expiring_within_days, cooldown_hours, is_active, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'System Seed')`
  );

  insertRule.run(
    uid('prule'),
    'Instant Welcome for New Signups',
    'Automatically greets every newly registered Free Trial firm via Email & WhatsApp',
    'free_trial',
    'on_signup',
    'Both',
    tplWelcome,
    24,
    3,
    720
  );

  insertRule.run(
    uid('prule'),
    'Trial Expiring Upgrade Nudge',
    'Sends promotional Email & WhatsApp reminders to trial firms within 3 days of expiry',
    'expiring_trial',
    'recurring',
    'Both',
    tplExpiry,
    24,
    3,
    72
  );
}

export function ensureDemoWorkspace() {
  ensurePromoDefaults();

  const existing = db.prepare('SELECT id FROM firms WHERE id = ?').get('firm_demo_shree');
  if (existing) {
    // Upgrade SuperAdmin HQ & demo practice to Paid Starter Practice ('starter_annual')
    const oneYearOut = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    db.prepare(
      `UPDATE firms
       SET plan_code = 'starter_annual',
           storage_quota_mb = CASE WHEN COALESCE(storage_quota_mb, 0) < 3072 THEN 3072 ELSE storage_quota_mb END,
           whatsapp_free_msgs_limit = CASE WHEN COALESCE(whatsapp_free_msgs_limit, 0) <= 0 THEN 90 ELSE whatsapp_free_msgs_limit END,
           trial_ends_at = ?
       WHERE (id = 'firm_demo_shree' OR lower(email) = 'admin@easyfirms.in')
         AND COALESCE(plan_code, 'free_trial') = 'free_trial'`
    ).run(oneYearOut);

    // Ensure demo firm owners are 'Admin' (only admin@easyfirms.in is Platform Super Admin)
    db.prepare("UPDATE firm_memberships SET role = 'Admin' WHERE role = 'Super Admin' AND user_id IN (SELECT id FROM users WHERE lower(email) != 'admin@easyfirms.in')").run();
    // Ensure admin@easyfirms.in row exists; NEVER overwrite a permanently saved DB password with env vars
    const existingSa = db.prepare("SELECT id, password_hash FROM users WHERE lower(email) = 'admin@easyfirms.in'").get() as any;
    const envSaPass = process.env.SUPERADMIN_PASSWORD?.trim();
    const envDigest = envSaPass ? crypto.createHash('sha256').update(`ef_sa:${envSaPass}`).digest('hex') : '';
    const storedDigestRow = db
      .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_env_digest'")
      .get() as { value?: string } | undefined;
    const uiOverrideRow = db
      .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
      .get() as { value?: string } | undefined;
    const hasPermanentDbPassword = uiOverrideRow?.value === '1' && Boolean(existingSa?.password_hash);

    if (!existingSa) {
      db.prepare(
        `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
         VALUES ('user_superadmin', 'Platform Super Admin', 'SA', 'admin@easyfirms.in', '', ?, 1, 1)`
      ).run(envSaPass ? hashPassword(envSaPass) : '');
      if (envDigest) {
        db.prepare(
          "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
        ).run(envDigest);
      }
    } else if (!hasPermanentDbPassword && envSaPass && (!existingSa.password_hash || storedDigestRow?.value !== envDigest)) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(envSaPass), existingSa.id);
      db.prepare(
        "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
      ).run(envDigest);
    }

    // Idempotent backfill of IT/TRACES credentials for pre-existing demo clients
    const demoDefaults: Array<[string, Record<string, string>]> = [
      ['cli_demo_1', { itPassword: 'Itr@2026#Secure', tracesUsername: 'SHREEAMS1', tracesPassword: 'Traces@2026' }],
      ['cli_demo_2', { itPassword: 'ApexItr@2026#', tracesUsername: 'APEXPREC1', tracesPassword: 'Traces@2026' }],
      ['cli_demo_3', { itPassword: 'NavrangItr@2026#', tracesUsername: 'NAVRANG1', tracesPassword: 'Traces@2026' }],
      ['cli_demo_4', { itPassword: 'KaveriItr@2026#', tracesUsername: 'KAVERI1', tracesPassword: 'Traces@2026' }],
    ];
    for (const [cid, patch] of demoDefaults) {
      const row = db.prepare('SELECT encrypted_logins FROM clients WHERE id = ?').get(cid) as { encrypted_logins?: string } | undefined;
      if (!row) continue;
      let dec: Record<string, string> = {};
      try {
        dec = row.encrypted_logins ? JSON.parse(decryptSensitive(row.encrypted_logins) || '{}') : {};
      } catch {
        dec = {};
      }
      if (!dec.itPassword || !dec.tracesPassword) {
        const merged = { ...patch, ...dec, itPassword: dec.itPassword || patch.itPassword, tracesUsername: dec.tracesUsername || patch.tracesUsername, tracesPassword: dec.tracesPassword || patch.tracesPassword };
        db.prepare('UPDATE clients SET encrypted_logins = ? WHERE id = ?').run(encryptSensitive(JSON.stringify(merged)), cid);
      }
    }
    return;
  }

  const now = new Date();
  const addDays = (days: number) => {
    const d = new Date(now.getTime() + days * 86400000);
    return d.toISOString().slice(0, 10);
  };

  const firmId = 'firm_demo_shree';
  const trialEnds = addDays(7);
  const starterEnds = addDays(365);

  db.prepare(
    `INSERT INTO firms (id, name, firm_type, gstin, pan, city, phone, email, plan_code, trial_ends_at, storage_quota_mb, whatsapp_free_msgs_limit, onboarding_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'starter_annual', ?, 3072, 90, ?)`
  ).run(
    firmId,
    'Shree AMS & Associates',
    'Chartered Accountants',
    '27AABCS1429B1Z5',
    'AABCS1429B',
    'Mumbai',
    '9822409887',
    'shreej20061@gmail.com',
    starterEnds,
    JSON.stringify({ staffAdded: true, staffSetupCompleted: true, clientAdded: true, gstConfigured: true, taskCreated: true })
  );

  const ownerId = 'user_demo_shree';
  const priyaId = 'user_demo_priya';
  const rohanId = 'user_demo_rohan';

  const insertUser = db.prepare(
    `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified, avatar_url)
     VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`
  );
  insertUser.run(
    ownerId,
    'Shree J',
    'SJ',
    'shreej20061@gmail.com',
    '9822409887',
    hashPassword('DemoUser@123'),
    '/src/assets/images/avatar_partner_shree_1796222485627.jpg'
  );
  insertUser.run(
    priyaId,
    'Priya Sharma',
    'PS',
    'priya@shreeams.in',
    '9820112233',
    hashPassword('DemoUser@123'),
    '/src/assets/images/avatar_manager_priya_1796222485991.jpg'
  );
  insertUser.run(rohanId, 'Rohan Mehta', 'RM', 'rohan@shreeams.in', '9820445566', hashPassword('DemoUser@123'), '');

  const fullPerms = JSON.stringify({
    tasks: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
    clients: { view: true, create: true, edit: true, delete: true, export: true, revealLogins: true },
    finance: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
    reports: { view: true, export: true },
    settings: { manage: true },
  });
  const staffPerms = JSON.stringify({
    tasks: { view: true, create: true, edit: true, delete: false, export: true, verify: false },
    clients: { view: true, create: true, edit: true, delete: false, export: false, revealLogins: false },
    finance: { view: true, create: true, edit: false, delete: false, export: false, verify: false },
    reports: { view: true, export: true },
    settings: { manage: false },
  });

  const insertMem = db.prepare(
    `INSERT INTO firm_memberships (id, firm_id, user_id, role, designation, user_color, permissions_json, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Active')`
  );
  insertMem.run(uid('mem'), firmId, ownerId, 'Admin', 'Managing Partner', '#1D4ED8', fullPerms);
  insertMem.run(uid('mem'), firmId, priyaId, 'Manager', 'Audit Manager', '#0D9488', fullPerms);
  insertMem.run(uid('mem'), firmId, rohanId, 'Employee', 'Article Assistant', '#7C3AED', staffPerms);

  // Create platform Super Admin row (password set on first login or via SUPERADMIN_PASSWORD env var)
  const envSaPass = process.env.SUPERADMIN_PASSWORD?.trim();
  db.prepare(
    `INSERT OR IGNORE INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
     VALUES ('user_superadmin', 'Platform Super Admin', 'SA', 'admin@easyfirms.in', '', ?, 1, 1)`
  ).run(envSaPass ? hashPassword(envSaPass) : '');
  if (envSaPass) {
    const envDigest = crypto.createHash('sha256').update(`ef_sa:${envSaPass}`).digest('hex');
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
    ).run(envDigest);
  }

  seedFirmDefaults(firmId, ownerId);

  const gstCat = db.prepare("SELECT id FROM task_categories WHERE firm_id = ? AND name = 'GST'").get(firmId) as { id: string };
  const itCat = db.prepare("SELECT id FROM task_categories WHERE firm_id = ? AND name = 'Income Tax'").get(firmId) as { id: string };
  const mcaCat = db.prepare("SELECT id FROM task_categories WHERE firm_id = ? AND name = 'MCA'").get(firmId) as { id: string };

  const gstr3bType = db
    .prepare("SELECT id FROM task_types WHERE firm_id = ? AND name = 'GSTR-3B (Monthly)'")
    .get(firmId) as { id: string };
  const gstr1QType = db
    .prepare("SELECT id FROM task_types WHERE firm_id = ? AND name = 'GSTR-1 (Quarterly)'")
    .get(firmId) as { id: string };
  const itrAuditType = db
    .prepare("SELECT id FROM task_types WHERE firm_id = ? AND name = 'ITR - Income Tax Audit'")
    .get(firmId) as { id: string };
  const mgt7Type = db.prepare("SELECT id FROM task_types WHERE firm_id = ? AND name = 'MGT-7'").get(firmId) as { id: string };

  // Seed clients
  const c1 = 'cli_demo_1';
  const c2 = 'cli_demo_2';
  const c3 = 'cli_demo_3';
  const c4 = 'cli_demo_4';

  const insertClient = db.prepare(
    `INSERT INTO clients (id, firm_id, file_no, client_type, name, trade_name, dob_inc, pan, tan, gst_applicable, gstin, gst_reg_type, gst_reg_date, qrmp_preference, email, mobile, registered_address, applicable_tasks_json, default_users_json, encrypted_logins, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );

  insertClient.run(
    c1,
    firmId,
    '11',
    'Limited Liability Partnership',
    'Shree AMS',
    'AMS Advisory',
    '2019-04-12',
    'AAJFS4321K',
    'MUMS12345A',
    1,
    '27AAJFS4321K1Z8',
    'Regular',
    '2019-05-01',
    'Quarterly',
    'accounts@shreeams.in',
    '9822409887',
    '402 Nariman Point, Mumbai 400021',
    JSON.stringify(['GSTR-1 (Quarterly)', 'GSTR-3B (Quarterly)', 'ITR - Unaudited', 'Form 11']),
    JSON.stringify({ workingUser: ownerId, otherUsers: [priyaId] }),
    encryptSensitive(JSON.stringify({ gstUsername: 'shreeams_gst', gstPassword: 'Gst@2026#Secure', itPassword: 'Itr@2026#Secure', tracesUsername: 'SHREEAMS1', tracesPassword: 'Traces@2026' }))
  );

  insertClient.run(
    c2,
    firmId,
    '12',
    'Private Limited Company',
    'Apex Precision Engineering Pvt Ltd',
    'Apex Precision',
    '2016-08-21',
    'AABCA9876M',
    'MUMA98765B',
    1,
    '27AABCA9876M1Z2',
    'Regular',
    '2017-07-01',
    'Monthly',
    'finance@apexprecision.co.in',
    '9820991122',
    'MIDC Phase II, Andheri East, Mumbai 400093',
    JSON.stringify(['GSTR-1 (Monthly)', 'GSTR-3B (Monthly)', 'ITR - Income Tax Audit', 'AOC-4', 'MGT-7']),
    JSON.stringify({ workingUser: priyaId, otherUsers: [ownerId, rohanId] }),
    encryptSensitive(JSON.stringify({ gstUsername: 'apex_gst_27', gstPassword: 'ApexGst#882', itPassword: 'ApexItr@2026#', tracesUsername: 'APEXPREC1', tracesPassword: 'Traces@2026', mcaV3User: 'cs@apexprecision.co.in', mcaV3Pass: 'McaV3@991' }))
  );

  insertClient.run(
    c3,
    firmId,
    '13',
    'Limited Liability Partnership',
    'Navrang Textiles LLP',
    'Navrang Silks',
    '2020-01-15',
    'AAEFN5522D',
    'SURN44123C',
    1,
    '24AAEFN5522D1Z4',
    'Regular',
    '2020-02-01',
    'Quarterly',
    'billing@navrangtextiles.in',
    '9898114477',
    'Ring Road Textile Market, Surat 395002',
    JSON.stringify(['GSTR-1 (Quarterly)', 'GSTR-3B (Quarterly)', 'IFF', 'PMT-06', 'Form 11']),
    JSON.stringify({ workingUser: rohanId, otherUsers: [priyaId] }),
    encryptSensitive(JSON.stringify({ gstUsername: 'navrang_24', gstPassword: 'Navrang#5522', itPassword: 'NavrangItr@2026#', tracesUsername: 'NAVRANG1', tracesPassword: 'Traces@2026' }))
  );

  insertClient.run(
    c4,
    firmId,
    '14',
    'Partnership Firm',
    'Kaveri Agro Exports',
    'Kaveri Exports',
    '2018-11-05',
    'AABFK7788P',
    'PNEK33219E',
    1,
    '27AABFK7788P1Z9',
    'Regular',
    '2019-01-01',
    'Monthly',
    'tax@kaveriagro.in',
    '9765001199',
    'Market Yard, Gultekdi, Pune 411037',
    JSON.stringify(['GSTR-1 (Monthly)', 'GSTR-3B (Monthly)', 'ITR - Income Tax Audit']),
    JSON.stringify({ workingUser: priyaId, otherUsers: [ownerId] }),
    encryptSensitive(JSON.stringify({ gstUsername: 'kaveri_pune', gstPassword: 'Kaveri@7788', itPassword: 'KaveriItr@2026#', tracesUsername: 'KAVERI1', tracesPassword: 'Traces@2026' }))
  );

  // Groups
  const grpGstId = uid('grp');
  db.prepare('INSERT INTO client_groups (id, firm_id, name, description) VALUES (?, ?, ?, ?)').run(
    grpGstId,
    firmId,
    'Monthly GST Filers',
    'Clients filing monthly GSTR-1 and GSTR-3B'
  );
  db.prepare('INSERT INTO client_group_members (firm_id, client_id, group_id) VALUES (?, ?, ?)').run(firmId, c2, grpGstId);
  db.prepare('INSERT INTO client_group_members (firm_id, client_id, group_id) VALUES (?, ?, ?)').run(firmId, c4, grpGstId);

  // Contact persons
  const cp1 = uid('cp');
  const cp2 = uid('cp');
  const cp3 = uid('cp');
  const insertCp = db.prepare(
    `INSERT INTO contact_persons (id, firm_id, name, primary_email, emails_json, primary_mobile, mobiles_json, whatsapp, pan, din, designation, dsc_expiry, dsc_password_enc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertCp.run(
    cp1,
    firmId,
    'Shree 2',
    'shree20061@gmail.com',
    JSON.stringify(['shree20061@gmail.com']),
    '9822409887',
    JSON.stringify(['9822409887']),
    '9822409887',
    'AAJFS4321K',
    '08421190',
    'Designated Partner',
    addDays(14),
    encryptSensitive('DscPin@4411')
  );
  insertCp.run(
    cp2,
    firmId,
    'Vikram Deshmukh',
    'vikram@apexprecision.co.in',
    JSON.stringify(['vikram@apexprecision.co.in']),
    '9820991122',
    JSON.stringify(['9820991122']),
    '9820991122',
    'ABCPD1122E',
    '07129944',
    'Managing Director',
    addDays(-12),
    encryptSensitive('ApexDsc#2025')
  );
  insertCp.run(
    cp3,
    firmId,
    'Meera Patel',
    'meera@navrangtextiles.in',
    JSON.stringify(['meera@navrangtextiles.in']),
    '9898114477',
    JSON.stringify(['9898114477']),
    '9898114477',
    'AFQPP3344K',
    '09311228',
    'Partner',
    addDays(180),
    encryptSensitive('MeeraDsc@88')
  );

  db.prepare('INSERT INTO client_contacts (id, firm_id, client_id, contact_id, designation, is_primary) VALUES (?, ?, ?, ?, ?, 1)').run(
    uid('cc'),
    firmId,
    c1,
    cp1,
    'Designated Partner'
  );
  db.prepare('INSERT INTO client_contacts (id, firm_id, client_id, contact_id, designation, is_primary) VALUES (?, ?, ?, ?, ?, 1)').run(
    uid('cc'),
    firmId,
    c2,
    cp2,
    'Managing Director'
  );
  db.prepare('INSERT INTO client_contacts (id, firm_id, client_id, contact_id, designation, is_primary) VALUES (?, ?, ?, ?, ?, 1)').run(
    uid('cc'),
    firmId,
    c3,
    cp3,
    'Partner'
  );

  // Tasks across due date buckets
  const t1 = uid('tsk');
  const t2 = uid('tsk');
  const t3 = uid('tsk');
  const t4 = uid('tsk');
  const t5 = uid('tsk');
  const t6 = uid('tsk');

  const insertTask = db.prepare(
    `INSERT INTO tasks (id, firm_id, client_id, task_type_id, category_id, title, period, due_date, status, working_user_id, other_users_json, description, fees_status, fee_amount, generated_by_rule, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertTask.run(t1, firmId, c2, gstr3bType.id, gstCat.id, 'GSTR-3B (Monthly)', 'Nov 2026', addDays(0), 'Pending', priyaId, JSON.stringify([ownerId]), 'Verify GSTR-2B ITC reconciliation before offset.', 'Not Billed', 3500, 'Compliance Engine (Monthly)', ownerId);
  insertTask.run(t2, firmId, c4, gstr3bType.id, gstCat.id, 'GSTR-3B (Monthly)', 'Nov 2026', addDays(1), 'Pending', rohanId, JSON.stringify([priyaId]), 'Collect export LUT invoice summary.', 'Not Billed', 3000, 'Compliance Engine (Monthly)', ownerId);
  insertTask.run(t3, firmId, c1, gstr1QType.id, gstCat.id, 'GSTR-1 (Quarterly)', 'Oct-Dec 2026', addDays(5), 'Pending', ownerId, JSON.stringify([priyaId]), 'QRMP quarterly B2B & HSN summary.', 'Not Billed', 2500, 'Compliance Engine (QRMP)', ownerId);
  insertTask.run(t4, firmId, c3, gstr1QType.id, gstCat.id, 'GSTR-1 (Quarterly)', 'Jul-Sep 2026', addDays(-4), 'Pending', rohanId, JSON.stringify([ownerId]), 'Pending e-invoice mismatch clarification from client.', 'Billed', 2500, 'Compliance Engine (QRMP)', ownerId);
  insertTask.run(t5, firmId, c2, itrAuditType.id, itCat.id, 'ITR - Income Tax Audit', '2025-26', addDays(18), 'Pending', priyaId, JSON.stringify([ownerId]), 'Form 3CD schedules & depreciation working.', 'Not Billed', 25000, 'Manual', ownerId);
  insertTask.run(t6, firmId, c2, mgt7Type.id, mcaCat.id, 'MGT-7', '2025-26', addDays(-10), 'Completed', priyaId, JSON.stringify([ownerId]), 'Filed with SRN AB4492011.', 'Amount Received', 6000, 'Manual', ownerId);

  // Checklists
  db.prepare('INSERT INTO checklist_templates (id, firm_id, name, task_type_id, items_json) VALUES (?, ?, ?, ?, ?)').run(
    uid('chk'),
    firmId,
    'Monthly GSTR-3B Verification Checklist',
    gstr3bType.id,
    JSON.stringify(['Download GSTR-2B JSON', 'Reconcile purchase register vs 2B', 'Verify RCM liabilities', 'Confirm cash ledger balance', 'Upload filing ARN'])
  );
  db.prepare('INSERT INTO task_checklists (id, firm_id, task_id, title, is_done, assigned_user_id) VALUES (?, ?, ?, ?, 1, ?)').run(
    uid('tchk'),
    firmId,
    t1,
    'Download GSTR-2B JSON',
    priyaId
  );
  db.prepare('INSERT INTO task_checklists (id, firm_id, task_id, title, is_done, assigned_user_id) VALUES (?, ?, ?, ?, 0, ?)').run(
    uid('tchk'),
    firmId,
    t1,
    'Reconcile purchase register vs 2B',
    priyaId
  );

  // Successor Rule
  db.prepare('INSERT INTO successor_rules (id, firm_id, source_task_type_id, target_task_type_id, delay_days) VALUES (?, ?, ?, ?, 2)').run(
    uid('succ'),
    firmId,
    gstr1QType.id,
    gstr3bType.id
  );

  // To-Dos
  db.prepare(
    `INSERT INTO todos (id, firm_id, title, description, due_date, is_starred, client_id, assigned_user_id, category, created_by)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  ).run(uid('td'), firmId, 'ITR FILE', 'Collect Form 26AS & AIS confirmation from client', addDays(15), c1, ownerId, 'Tax Filing', ownerId);
  db.prepare(
    `INSERT INTO todos (id, firm_id, title, description, due_date, is_starred, client_id, assigned_user_id, category, created_by)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
  ).run(uid('td'), firmId, 'Follow up Vikram DSC Renewal', 'DSC expired 12 days ago; schedule video KYC', addDays(1), c2, priyaId, 'Compliance', ownerId);

  // Receipts & Payments
  const cashSrc = db.prepare("SELECT id FROM payment_sources WHERE firm_id = ? AND name = 'Cash'").get(firmId) as { id: string };
  const feesCat = db.prepare("SELECT id FROM payment_categories WHERE firm_id = ? AND name = 'Professional Fees'").get(firmId) as { id: string };
  db.prepare(
    `INSERT INTO receipts_payments (id, firm_id, type, amount, tx_date, source_id, category_id, client_id, notes, is_verified, created_by)
     VALUES (?, ?, 'Received', 12000, ?, ?, ?, ?, 'Retainer advance received', 1, ?)`
  ).run(uid('rp'), firmId, addDays(0), cashSrc.id, feesCat.id, c1, ownerId);
  db.prepare(
    `INSERT INTO receipts_payments (id, firm_id, type, amount, tx_date, source_id, category_id, client_id, notes, is_verified, created_by)
     VALUES (?, ?, 'Payable', 10000, ?, ?, ?, ?, 'ROC stamp duty & challan payable', 0, ?)`
  ).run(uid('rp'), firmId, addDays(0), cashSrc.id, feesCat.id, c1, ownerId);

  // Register In Out
  const docType = db.prepare("SELECT id FROM register_doc_types WHERE firm_id = ? LIMIT 1").get(firmId) as { id: string };
  const keptAt = db.prepare("SELECT id FROM register_kept_places WHERE firm_id = ? LIMIT 1").get(firmId) as { id: string };
  db.prepare(
    `INSERT INTO register_entries (id, firm_id, entry_date, type, client_id, doc_type_id, kept_at_id, mode, manner, further_action, status, description, created_by)
     VALUES (?, ?, ?, 'In', ?, ?, ?, 'Hard Copy', 'Courier', 1, 'Pending Return', 'Original FY 2025-26 signed bank statements', ?)`
  ).run(uid('reg'), firmId, addDays(-2), c2, docType.id, keptAt.id, ownerId);

  // Chat messages
  const generalConv = db.prepare("SELECT id FROM conversations WHERE firm_id = ? LIMIT 1").get(firmId) as { id: string };
  db.prepare(
    `INSERT INTO chat_messages (id, firm_id, conversation_id, sender_id, sender_name, content)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(uid('msg'), firmId, generalConv.id, priyaId, 'Priya Sharma', 'GSTR-2B data for Apex Precision is reconciled. Ready for final review.');
  db.prepare(
    `INSERT INTO chat_messages (id, firm_id, conversation_id, sender_id, sender_name, content)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(uid('msg'), firmId, generalConv.id, ownerId, 'Shree J', 'Great, please upload the working sheet into the task files tab.');

  // Message templates & Automation rule
  const tplId = uid('tpl');
  db.prepare('INSERT INTO message_templates (id, firm_id, channel, name, subject, body) VALUES (?, ?, ?, ?, ?, ?)').run(
    tplId,
    firmId,
    'WhatsApp',
    'GST Data Reminder',
    '',
    'Dear {CONTACT_PERSON_NAME}, kindly share your sales and purchase invoices for {CLIENT_NAME} ({PERIOD}) before {DUE_DATE} so we can complete filing on time.'
  );
  db.prepare('INSERT INTO message_templates (id, firm_id, channel, name, subject, body) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid('tpl'),
    firmId,
    'Email',
    'ITR Audit Document Request',
    'Action Required: Tax Audit Documents for {CLIENT_NAME}',
    'Hello {CONTACT_PERSON_NAME}, please upload your trial balance and bank statements for {PERIOD} ahead of {DUE_DATE}.'
  );
  db.prepare(
    `INSERT INTO automation_rules (id, firm_id, name, description, channel, task_type_id, template_id, trigger_type, send_days, send_time, is_active)
     VALUES (?, ?, ?, ?, 'WhatsApp', ?, ?, 'Before Due Date', 5, '10:00', 1)`
  ).run(uid('auto'), firmId, 'Monthly GSTR-3B 5-Day Nudge', 'Automated WhatsApp reminder 5 days before GSTR-3B due date', gstr3bType.id, tplId);

  // Time entries & Attendance
  db.prepare(
    `INSERT INTO time_entries (id, firm_id, user_id, client_id, task_id, entry_type, entry_date, start_time, end_time, minutes, is_running, comment)
     VALUES (?, ?, ?, ?, ?, 'Task', ?, '10:00', '11:45', 105, 0, 'GSTR-2B ITC reconciliation and vendor follow-up')`
  ).run(uid('tm'), firmId, priyaId, c2, t1, addDays(0));

  db.prepare(
    `INSERT INTO attendance_records (id, firm_id, user_id, att_date, status, check_in, check_out)
     VALUES (?, ?, ?, ?, 'Present', '09:30', '18:30')`
  ).run(uid('att'), firmId, ownerId, addDays(0));

  // Fee packages & invoices
  const pkgId = uid('pkg');
  db.prepare('INSERT INTO fee_packages (id, firm_id, name, amount, period_type, task_type_ids_json) VALUES (?, ?, ?, 18000, ?, ?)').run(
    pkgId,
    firmId,
    'SME GST + ITR Annual Package',
    'Yearly',
    JSON.stringify([gstr3bType.id, itrAuditType.id])
  );
  db.prepare('INSERT INTO client_fee_packages (firm_id, client_id, package_id, starting_period, ending_period) VALUES (?, ?, ?, ?, ?)').run(
    firmId,
    c2,
    pkgId,
    '2026-04',
    '2027-03'
  );

  // Notifications
  db.prepare('INSERT INTO notifications (id, firm_id, user_id, title, body, link) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid('ntf'),
    firmId,
    ownerId,
    'DSC Expiring Soon',
    'Shree 2 DSC expires in 14 days. Schedule renewal.',
    '/pms/contact-person/dsc-status'
  );
  db.prepare('INSERT INTO notifications (id, firm_id, user_id, title, body, link) VALUES (?, ?, ?, ?, ?, ?)').run(
    uid('ntf'),
    firmId,
    ownerId,
    'Task Due Today',
    'GSTR-3B (Monthly) for Apex Precision Engineering Pvt Ltd is due today.',
    '/pms/tasks/list'
  );

  // Second isolated firm for multi-tenant isolation tests
  const isoFirmId = 'firm_demo_isolated';
  const isoUserId = 'user_demo_verma';
  db.prepare(
    `INSERT INTO firms (id, name, firm_type, city, email, plan_code, trial_ends_at, onboarding_json)
     VALUES (?, 'Verma & Co Chartered Accountants', 'Chartered Accountants', 'Delhi', 'verma@vermaco.in', 'free_trial', ?, ?)`
  ).run(isoFirmId, trialEnds, JSON.stringify({ staffAdded: true, staffSetupCompleted: true, clientAdded: true, gstConfigured: true, taskCreated: true }));
  db.prepare(
    `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash)
     VALUES (?, 'Anil Verma', 'AV', 'verma@vermaco.in', '9811002233', ?)`
  ).run(isoUserId, hashPassword('Verma@123'));
  db.prepare(
    `INSERT INTO firm_memberships (id, firm_id, user_id, role, designation, permissions_json)
     VALUES (?, ?, ?, 'Admin', 'Managing Partner', ?)`
  ).run(uid('mem'), isoFirmId, isoUserId, fullPerms);
  seedFirmDefaults(isoFirmId, isoUserId);
  db.prepare(
    `INSERT INTO clients (id, firm_id, file_no, client_type, name, pan, gst_applicable, gstin, qrmp_preference)
     VALUES (?, ?, 'V-01', 'Private Limited Company', 'Isolated Delhi Client Pvt Ltd', 'AAACI1111A', 1, '07AAACI1111A1Z1', 'Monthly')`
  ).run(uid('cli'), isoFirmId);
}
