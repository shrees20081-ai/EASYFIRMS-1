import Database from 'better-sqlite3';
import crypto from 'crypto';

function configureEphemeralBooksDb(conn: Database.Database): Database.Database {
  conn.pragma('busy_timeout = 5000');
  conn.pragma('foreign_keys = ON');
  return conn;
}

function createEphemeralBooksDatabase(): Database.Database {
  // Strictly ephemeral in-memory SQLite mirror for Books — zero permanent local files on disk
  return configureEphemeralBooksDb(new Database(':memory:'));
}

let currentBooksDb: Database.Database = createEphemeralBooksDatabase();

export const booksDb: Database.Database = new Proxy({} as Database.Database, {
  get(_target, prop) {
    const val = (currentBooksDb as unknown as Record<PropertyKey, unknown>)[prop];
    return typeof val === 'function' ? (val as (...args: unknown[]) => unknown).bind(currentBooksDb) : val;
  },
});

export function booksUid(prefix = 'bk'): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function exportBooksDatabaseBuffer(): Buffer {
  return currentBooksDb.serialize();
}

export function replaceBooksDatabaseFromBuffer(buf: Buffer): void {
  const next = configureEphemeralBooksDb(new Database(buf));
  const check = next.pragma('quick_check', { simple: true });
  if (check !== 'ok') {
    next.close();
    throw new Error(`Hydrated Books SQLite snapshot integrity check failed: ${String(check)}`);
  }
  const prev = currentBooksDb;
  currentBooksDb = next;
  try {
    prev.close();
  } catch {
    // ignore close error on previous mirror
  }
}

export function resetEphemeralBooksDatabase(): void {
  const prev = currentBooksDb;
  currentBooksDb = createEphemeralBooksDatabase();
  try {
    prev.close();
  } catch {
    // ignore
  }
}

export const BOOK_ACCOUNT_NATURES = [
  'Bank',
  'Bank OD/CC',
  'Capital',
  'Cash',
  'Creditors',
  'Current Assets',
  'Current Liabilities',
  'Debtors',
  'Deposits - Assets',
  'Fixed Asset',
  'GST',
  'Indirect Expense',
  'Indirect Income',
  'Investments',
  'Loans',
  'Sales',
  'Secured Loan',
  'Stock',
  'Suspense',
  'Unsecured Loan',
  'Purchases',
] as const;

export const BOOK_UOMS = [
  'BAGS (BAG)',
  'BALE (BAL)',
  'BUNDLES (BDL)',
  'BUCKLES (BKL)',
  'BILLIONS OF UNITS (BOU)',
  'BOX (BOX)',
  'BOTTLES (BTL)',
  'BUNCHES (BUN)',
  'CANS (CAN)',
  'CUBIC METER (CBM)',
  'CUBIC CENTIMETER (CCM)',
  'CENTIMETER (CMS)',
  'CARTONS (CTN)',
  'DOZEN (DOZ)',
  'DRUM (DRM)',
  'GREAT GROSS (GGK)',
  'GRAMS (GMS)',
  'GROSS (GRS)',
  'GROSS YARDS (GYD)',
  'KILOLITER (KLR)',
  'KILOMETRE (KME)',
  'KILOGRAMS (KGS)',
  'MILLILITRE (MLT)',
  'METERS (MTR)',
  'METRIC TONS (MTS)',
  'NUMBERS (NOS)',
  'PACKS (PAC)',
  'PIECES (PCS)',
  'PAIRS (PRS)',
  'QUINTAL (QTL)',
  'ROLLS (ROL)',
  'SETS (SET)',
  'SQUARE FEET (SQF)',
  'SQUARE METERS (SQM)',
  'SQUARE YARDS (SQY)',
  'TABLETS (TBS)',
  'TEN GROSS (TGM)',
  'THOUSANDS (THD)',
  'TONNES (TON)',
  'TUBES (TUB)',
  'US GALLONS (UGS)',
  'UNITS (UNT)',
  'YARDS (YDS)',
  'OTHERS (OTH)',
] as const;

export function initBooksDatabase(): void {
  booksDb.exec(`
    CREATE TABLE IF NOT EXISTS books_organisations (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      pms_client_id TEXT DEFAULT '',
      name TEXT NOT NULL,
      gst_registered INTEGER NOT NULL DEFAULT 0,
      gstin TEXT DEFAULT '',
      gst_reg_type TEXT NOT NULL DEFAULT 'Regular',
      address TEXT DEFAULT '',
      state_name TEXT NOT NULL DEFAULT 'Maharashtra',
      first_financial_year TEXT NOT NULL DEFAULT '2025-26',
      deals_in TEXT NOT NULL DEFAULT 'Both',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(firm_id, name COLLATE NOCASE)
    );

    CREATE INDEX IF NOT EXISTS idx_books_org_firm ON books_organisations(firm_id);

    CREATE TABLE IF NOT EXISTS books_accounts (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      name TEXT NOT NULL,
      nature TEXT NOT NULL,
      opening_balance REAL NOT NULL DEFAULT 0,
      opening_balance_type TEXT NOT NULL DEFAULT 'Debit',
      gstin TEXT DEFAULT '',
      state_name TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(organisation_id, name COLLATE NOCASE)
    );

    CREATE INDEX IF NOT EXISTS idx_books_acc_org ON books_accounts(firm_id, organisation_id);

    CREATE TABLE IF NOT EXISTS books_items (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      item_type TEXT NOT NULL DEFAULT 'Goods',
      uom TEXT NOT NULL DEFAULT 'UNITS (UNT)',
      opening_qty REAL NOT NULL DEFAULT 0,
      opening_amount REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      sale_discount_pct REAL NOT NULL DEFAULT 0,
      purchase_price REAL NOT NULL DEFAULT 0,
      purchase_discount_pct REAL NOT NULL DEFAULT 0,
      hsn_sac TEXT DEFAULT '',
      gst_rate REAL NOT NULL DEFAULT 18,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(organisation_id, name COLLATE NOCASE)
    );

    CREATE INDEX IF NOT EXISTS idx_books_items_org ON books_items(firm_id, organisation_id);

    CREATE TABLE IF NOT EXISTS books_vouchers (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      voucher_type TEXT NOT NULL,
      voucher_date TEXT NOT NULL,
      voucher_number TEXT DEFAULT '',
      party_account_id TEXT DEFAULT '',
      party_name TEXT DEFAULT '',
      billing_address TEXT DEFAULT '',
      place_of_supply TEXT DEFAULT '',
      purpose_of_issue TEXT DEFAULT '',
      source_account_id TEXT DEFAULT '',
      target_account_id TEXT DEFAULT '',
      items_total REAL NOT NULL DEFAULT 0,
      accounts_total REAL NOT NULL DEFAULT 0,
      taxable_value REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      gross_amount REAL NOT NULL DEFAULT 0,
      round_off REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      notes_preset TEXT DEFAULT '',
      notes_heading TEXT DEFAULT '',
      narration TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Posted',
      custom_fields_json TEXT DEFAULT '{}',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT DEFAULT '',
      deleted_by TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_books_vouchers_org_fy ON books_vouchers(firm_id, organisation_id, financial_year, voucher_type, is_deleted);

    CREATE TABLE IF NOT EXISTS books_voucher_item_lines (
      id TEXT PRIMARY KEY,
      voucher_id TEXT NOT NULL,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      line_order INTEGER NOT NULL DEFAULT 0,
      item_id TEXT DEFAULT '',
      item_name TEXT DEFAULT '',
      description TEXT DEFAULT '',
      qty REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 0,
      taxable_amount REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_books_vil_voucher ON books_voucher_item_lines(voucher_id);

    CREATE TABLE IF NOT EXISTS books_voucher_account_lines (
      id TEXT PRIMARY KEY,
      voucher_id TEXT NOT NULL,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      line_order INTEGER NOT NULL DEFAULT 0,
      account_id TEXT NOT NULL,
      account_name TEXT DEFAULT '',
      description TEXT DEFAULT '',
      debit REAL NOT NULL DEFAULT 0,
      credit REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_books_val_voucher ON books_voucher_account_lines(voucher_id);

    CREATE TABLE IF NOT EXISTS books_ledger_postings (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      voucher_id TEXT NOT NULL,
      voucher_type TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      account_id TEXT NOT NULL,
      debit REAL NOT NULL DEFAULT 0,
      credit REAL NOT NULL DEFAULT 0,
      narration TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_books_ledger_org_acc ON books_ledger_postings(firm_id, organisation_id, entry_date, account_id);
    CREATE INDEX IF NOT EXISTS idx_books_ledger_voucher ON books_ledger_postings(voucher_id);

    CREATE TABLE IF NOT EXISTS books_settings (
      organisation_id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      lock_period_date TEXT DEFAULT '',
      voucher_settings_json TEXT DEFAULT '{}',
      template_settings_json TEXT DEFAULT '{}',
      email_template_json TEXT DEFAULT '{}',
      custom_fields_json TEXT DEFAULT '[]',
      api_keys_json TEXT DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS books_audit_logs (
      id TEXT PRIMARY KEY,
      firm_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL,
      user_id TEXT DEFAULT '',
      user_name TEXT DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_books_logs_org ON books_audit_logs(firm_id, organisation_id, created_at);
  `);
}

export function seedDefaultOrganisationLedgers(firmId: string, orgId: string, stateName = 'Maharashtra'): void {
  const defaults: Array<{ name: string; nature: string; openingBalanceType: 'Debit' | 'Credit'; isSystem: number }> = [
    { name: 'Cash', nature: 'Cash', openingBalanceType: 'Debit', isSystem: 1 },
    { name: 'Profit and Loss A/c', nature: 'Capital', openingBalanceType: 'Credit', isSystem: 1 },
    { name: 'Purchases', nature: 'Purchases', openingBalanceType: 'Debit', isSystem: 1 },
    { name: 'Round Off', nature: 'Indirect Expense', openingBalanceType: 'Debit', isSystem: 1 },
    { name: 'Sales', nature: 'Sales', openingBalanceType: 'Credit', isSystem: 1 },
  ];

  const insert = booksDb.prepare(
    `INSERT OR IGNORE INTO books_accounts (
      id, firm_id, organisation_id, name, nature, opening_balance, opening_balance_type, state_name, is_system
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
  );

  for (const acc of defaults) {
    insert.run(booksUid('bka'), firmId, orgId, acc.name, acc.nature, acc.openingBalanceType, stateName, acc.isSystem);
  }

  booksDb
    .prepare(
      `INSERT OR IGNORE INTO books_settings (
        organisation_id, firm_id, lock_period_date, voucher_settings_json, template_settings_json, email_template_json, custom_fields_json, api_keys_json
      ) VALUES (?, ?, '', ?, ?, ?, '[]', '[]')`
    )
    .run(
      orgId,
      firmId,
      JSON.stringify({
        sales: { prefix: 'INV-', nextNumber: 1, defaultTerms: 'Subject to jurisdiction. Goods once sold will not be taken back.' },
        purchases: { prefix: 'PUR-', nextNumber: 1, defaultTerms: '' },
        credit_note: { prefix: 'CN-', nextNumber: 1, defaultTerms: '' },
        debit_note: { prefix: 'DN-', nextNumber: 1, defaultTerms: '' },
        quotation: { prefix: 'QTN-', nextNumber: 1, defaultTerms: 'Valid for 15 days.' },
        sales_order: { prefix: 'SO-', nextNumber: 1, defaultTerms: '' },
        delivery_challan: { prefix: 'DC-', nextNumber: 1, defaultTerms: '' },
        purchase_order: { prefix: 'PO-', nextNumber: 1, defaultTerms: '' },
      }),
      JSON.stringify({
        themeColor: '#1D4ED8',
        paperSize: 'A4',
        showLogo: true,
        showGstSummary: true,
        footerText: 'Authorised Signatory',
      }),
      JSON.stringify({
        subject: 'Account Statement & Pending Invoices - {{organisation}}',
        body: 'Dear {{party_name}},\n\nPlease find attached your statement and pending voucher summary from {{organisation}}.\n\nWarm regards,\nAccounting Desk',
      })
    );
}

export function ensureDemoBooksWorkspace(): void {
  initBooksDatabase();
  const demoFirmId = 'firm_demo_shree';
  const existing = booksDb.prepare('SELECT id FROM books_organisations WHERE firm_id = ? LIMIT 1').get(demoFirmId) as
    | { id: string }
    | undefined;
  if (existing) return;

  const orgId = 'bkorg_demo_shree_books';
  booksDb
    .prepare(
      `INSERT INTO books_organisations (
        id, firm_id, pms_client_id, name, gst_registered, gstin, gst_reg_type, address, state_name, first_financial_year, deals_in, created_by
      ) VALUES (?, ?, 'cli_demo_1', 'Shree Advisory Books (Demo)', 1, '27AABCS1429B1Z5', 'Regular', 'Nariman Point, Mumbai 400021, Maharashtra', 'Maharashtra', '2025-26', 'Both', 'Shree Associates Admin')`
    )
    .run(orgId, demoFirmId);

  seedDefaultOrganisationLedgers(demoFirmId, orgId, 'Maharashtra');

  // Seed sample accounts, items & balanced vouchers so Dashboard, Ledgers, Stock, Balance Sheet & P&L immediately shine
  const addAcc = booksDb.prepare(
    `INSERT OR IGNORE INTO books_accounts (
      id, firm_id, organisation_id, name, nature, opening_balance, opening_balance_type, gstin, state_name, email, phone, address, is_system
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  );
  addAcc.run('bka_demo_hdfc', demoFirmId, orgId, 'HDFC Bank Current A/c', 'Bank', 245000, 'Debit', '', 'Maharashtra', '', '', 'Mumbai');
  addAcc.run('bka_demo_capital', demoFirmId, orgId, 'Partners Capital A/c', 'Capital', 350000, 'Credit', '', 'Maharashtra', '', '', 'Mumbai');
  addAcc.run('bka_demo_debtor1', demoFirmId, orgId, 'Aarav Texspin Pvt Ltd', 'Debtors', 0, 'Debit', '27AABCA1122K1Z4', 'Maharashtra', 'accounts@aaravtexspin.in', '9820011223', 'MIDC Andheri, Mumbai');
  addAcc.run('bka_demo_debtor2', demoFirmId, orgId, 'Kaveri Precision Tech', 'Debtors', 0, 'Debit', '29AABCK3344M1Z9', 'Karnataka', 'billing@kaveritech.in', '9845099887', 'Peenya, Bengaluru');
  addAcc.run('bka_demo_creditor1', demoFirmId, orgId, 'Mehta Infotech Distributors', 'Creditors', 0, 'Credit', '27AABCM5566R1Z2', 'Maharashtra', 'sales@mehtainfotech.in', '9821144556', 'Lamington Road, Mumbai');
  addAcc.run('bka_demo_cgst', demoFirmId, orgId, 'Output CGST 9%', 'GST', 0, 'Credit', '', 'Maharashtra', '', '', '');
  addAcc.run('bka_demo_sgst', demoFirmId, orgId, 'Output SGST 9%', 'GST', 0, 'Credit', '', 'Maharashtra', '', '', '');
  addAcc.run('bka_demo_igst', demoFirmId, orgId, 'Output IGST 18%', 'GST', 0, 'Credit', '', 'Maharashtra', '', '', '');
  addAcc.run('bka_demo_rent', demoFirmId, orgId, 'Office Rent & Utilities', 'Indirect Expense', 0, 'Debit', '', 'Maharashtra', '', '', '');

  const addItem = booksDb.prepare(
    `INSERT OR IGNORE INTO books_items (
      id, firm_id, organisation_id, name, description, item_type, uom, opening_qty, opening_amount,
      sale_price, sale_discount_pct, purchase_price, purchase_discount_pct, hsn_sac, gst_rate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  addItem.run('bki_demo_1', demoFirmId, orgId, 'Cloud ERP Annual License', 'Multi-user GST & compliance subscription', 'Services', 'UNITS (UNT)', 0, 0, 25000, 0, 15000, 0, '998314', 18);
  addItem.run('bki_demo_2', demoFirmId, orgId, 'Biometric Token Hardware', 'Class-3 DSC FIPS USB token', 'Goods', 'PIECES (PCS)', 25, 30000, 1800, 0, 1200, 0, '852351', 18);

  // Set opening balance on Cash to balance HDFC + Stock + Opening Capital (245000 + 75000 Cash + 30000 Stock = 350000 Capital)
  booksDb.prepare("UPDATE books_accounts SET opening_balance = 75000 WHERE organisation_id = ? AND name = 'Cash'").run(orgId);

  // Sample Sales Invoice 1 (Intra-state)
  const v1 = 'bkv_demo_sales_1';
  booksDb
    .prepare(
      `INSERT INTO books_vouchers (
        id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
        party_account_id, party_name, billing_address, place_of_supply, items_total, accounts_total,
        taxable_value, igst_amount, cgst_amount, sgst_amount, gross_amount, round_off, total_amount,
        notes_preset, notes_heading, narration, status, created_by
      ) VALUES (?, ?, ?, '2025-26', 'sales_invoice', '2026-03-18', 'INV-001',
        'bka_demo_debtor1', 'Aarav Texspin Pvt Ltd', 'MIDC Andheri, Mumbai', 'Maharashtra', 50000, 9000,
        50000, 0, 4500, 4500, 59000, 0, 59000,
        'Standard Payment Terms', 'Payment due within 15 days', 'Annual ERP subscription billing', 'Unpaid', 'Demo Seed')`
    )
    .run(v1, demoFirmId, orgId);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_item_lines (id, voucher_id, firm_id, organisation_id, line_order, item_id, item_name, description, qty, price, discount_pct, gst_rate, taxable_amount, gst_amount, amount)
       VALUES (?, ?, ?, ?, 0, 'bki_demo_1', 'Cloud ERP Annual License', 'Multi-user license', 2, 25000, 0, 18, 50000, 9000, 50000)`
    )
    .run('bkvl_demo_1', v1, demoFirmId, orgId);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_account_lines (id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('bkva_demo_1', v1, demoFirmId, orgId, 0, 'bka_demo_cgst', 'Output CGST 9%', 'CGST @ 9%', 0, 4500, 4500);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_account_lines (id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run('bkva_demo_2', v1, demoFirmId, orgId, 1, 'bka_demo_sgst', 'Output SGST 9%', 'SGST @ 9%', 0, 4500, 4500);

  const salesAcc = booksDb.prepare("SELECT id FROM books_accounts WHERE organisation_id = ? AND name = 'Sales'").get(orgId) as { id: string };
  const purAcc = booksDb.prepare("SELECT id FROM books_accounts WHERE organisation_id = ? AND name = 'Purchases'").get(orgId) as { id: string };

  const addPost = booksDb.prepare(
    `INSERT INTO books_ledger_postings (id, firm_id, organisation_id, financial_year, voucher_id, voucher_type, entry_date, account_id, debit, credit, narration)
     VALUES (?, ?, ?, '2025-26', ?, ?, ?, ?, ?, ?, ?)`
  );
  addPost.run('bklp_1', demoFirmId, orgId, v1, 'sales_invoice', '2026-03-18', 'bka_demo_debtor1', 59000, 0, 'Sales INV-001');
  addPost.run('bklp_2', demoFirmId, orgId, v1, 'sales_invoice', '2026-03-18', salesAcc.id, 0, 50000, 'Sales INV-001');
  addPost.run('bklp_3', demoFirmId, orgId, v1, 'sales_invoice', '2026-03-18', 'bka_demo_cgst', 0, 4500, 'Sales INV-001');
  addPost.run('bklp_4', demoFirmId, orgId, v1, 'sales_invoice', '2026-03-18', 'bka_demo_sgst', 0, 4500, 'Sales INV-001');

  // Sample Purchase 1
  const v2 = 'bkv_demo_pur_1';
  booksDb
    .prepare(
      `INSERT INTO books_vouchers (
        id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
        party_account_id, party_name, billing_address, place_of_supply, items_total, accounts_total,
        taxable_value, igst_amount, cgst_amount, sgst_amount, gross_amount, round_off, total_amount,
        narration, status, created_by
      ) VALUES (?, ?, ?, '2025-26', 'purchases', '2026-03-10', 'PUR-014',
        'bka_demo_creditor1', 'Mehta Infotech Distributors', 'Lamington Road, Mumbai', 'Maharashtra', 12000, 0,
        12000, 0, 1080, 1080, 14160, 0, 14160,
        'Hardware token stock procurement', 'Posted', 'Demo Seed')`
    )
    .run(v2, demoFirmId, orgId);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_item_lines (id, voucher_id, firm_id, organisation_id, line_order, item_id, item_name, description, qty, price, discount_pct, gst_rate, taxable_amount, gst_amount, amount)
       VALUES (?, ?, ?, ?, 0, 'bki_demo_2', 'Biometric Token Hardware', 'FIPS tokens', 10, 1200, 0, 18, 12000, 2160, 12000)`
    )
    .run('bkvl_demo_2', v2, demoFirmId, orgId);
  addPost.run('bklp_5', demoFirmId, orgId, v2, 'purchases', '2026-03-10', purAcc.id, 14160, 0, 'Purchase PUR-014');
  addPost.run('bklp_6', demoFirmId, orgId, v2, 'purchases', '2026-03-10', 'bka_demo_creditor1', 0, 14160, 'Purchase PUR-014');

  // Sample Receipt 1
  const v3 = 'bkv_demo_rcp_1';
  booksDb
    .prepare(
      `INSERT INTO books_vouchers (
        id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
        source_account_id, party_account_id, party_name, total_amount, gross_amount, narration, status, created_by
      ) VALUES (?, ?, ?, '2025-26', 'receipts', '2026-03-22', 'RCP-001',
        'bka_demo_hdfc', 'bka_demo_debtor1', 'Aarav Texspin Pvt Ltd', 25000, 25000, 'Part collection against INV-001', 'Posted', 'Demo Seed')`
    )
    .run(v3, demoFirmId, orgId);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_account_lines (id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount)
       VALUES (?, ?, ?, ?, 0, 'bka_demo_debtor1', 'Aarav Texspin Pvt Ltd', 'Part payment', 0, 25000, 25000)`
    )
    .run('bkva_demo_3', v3, demoFirmId, orgId);
  addPost.run('bklp_7', demoFirmId, orgId, v3, 'receipts', '2026-03-22', 'bka_demo_hdfc', 25000, 0, 'Receipt RCP-001');
  addPost.run('bklp_8', demoFirmId, orgId, v3, 'receipts', '2026-03-22', 'bka_demo_debtor1', 0, 25000, 'Receipt RCP-001');

  // Sample Payment 1 (Rent)
  const v4 = 'bkv_demo_pmt_1';
  booksDb
    .prepare(
      `INSERT INTO books_vouchers (
        id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
        source_account_id, party_account_id, party_name, total_amount, gross_amount, narration, status, created_by
      ) VALUES (?, ?, ?, '2025-26', 'payments', '2026-03-25', 'PMT-001',
        'bka_demo_hdfc', 'bka_demo_rent', 'Office Rent & Utilities', 15000, 15000, 'March office rent paid via NEFT', 'Posted', 'Demo Seed')`
    )
    .run(v4, demoFirmId, orgId);
  booksDb
    .prepare(
      `INSERT INTO books_voucher_account_lines (id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount)
       VALUES (?, ?, ?, ?, 0, 'bka_demo_rent', 'Office Rent & Utilities', 'Office rent', 15000, 0, 15000)`
    )
    .run('bkva_demo_4', v4, demoFirmId, orgId);
  addPost.run('bklp_9', demoFirmId, orgId, v4, 'payments', '2026-03-25', 'bka_demo_rent', 15000, 0, 'Payment PMT-001');
  addPost.run('bklp_10', demoFirmId, orgId, v4, 'payments', '2026-03-25', 'bka_demo_hdfc', 0, 15000, 'Payment PMT-001');

  booksDb
    .prepare(
      `INSERT INTO books_audit_logs (id, firm_id, organisation_id, user_id, user_name, action, entity_type, entity_id, details)
       VALUES (?, ?, ?, 'usr_demo_admin', 'Shree Associates Admin', 'Initialized Organisation', 'Organisation', ?, 'Created Shree Advisory Books (Demo) with starter FY 2025-26 ledgers')`
    )
    .run(booksUid('bklg'), demoFirmId, orgId, orgId);
}
