import crypto from 'crypto';
import { Router } from 'express';
import {
  BOOK_ACCOUNT_NATURES,
  BOOK_UOMS,
  booksDb,
  booksUid,
  initBooksDatabase,
  seedDefaultOrganisationLedgers,
} from '../booksDb';
import { getBooksCloudPersistenceStatus } from '../booksCloudPersistence';
import { generateBooksTableReportPdf, generateBooksVoucherPdf } from '../booksPdf';
import { escapeHtml, sendEmailViaBrevo } from '../brevoMailer';
import { hashToken, maskSecret } from '../crypto';
import { db } from '../db';
import { requireAuth, requirePermission } from '../middleware';
import { buildContentDisposition, logSecurityEvent } from '../security';

const router = Router();

const PURPOSE_OF_ISSUE_OPTIONS = [
  '01-Sales Return',
  '02-Post Sale Discount',
  '03-Deficiency in services',
  '04-Correction in Invoice',
  '05-Change in POS',
  '06-Finalization of Provisional assessment',
  '07-Others',
];

const GST_STATE_CODE_MAP: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman and Diu',
  '26': 'Dadra and Nagar Haveli',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const INDIAN_STATES = Array.from(new Set(Object.values(GST_STATE_CODE_MAP))).sort();

const VOUCHER_LABELS: Record<string, string> = {
  sales_invoice: 'Sales Invoice',
  purchases: 'Purchases',
  receipts: 'Receipts',
  payments: 'Payments',
  fund_transfer: 'Fund Transfer',
  journal_entry: 'Journal Entry',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
  quotation: 'Quotation',
  sales_order: 'Sales Order',
  delivery_challan: 'Delivery Challan',
  purchase_order: 'Purchase Order',
};

const NON_POSTING_VOUCHERS = new Set(['quotation', 'sales_order', 'delivery_challan', 'purchase_order']);

function getFyBounds(fy: string): { start: string; end: string } {
  const m = String(fy || '2025-26').match(/^(\d{4})-(\d{2})$/);
  if (!m) return { start: '2025-04-01', end: '2026-03-31' };
  const startYr = Number(m[1]);
  return {
    start: `${startYr}-04-01`,
    end: `${startYr + 1}-03-31`,
  };
}

function getFinancialYearForDate(isoDate: string): string {
  const d = String(isoDate || '').slice(0, 10);
  const m = d.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!m) return '2025-26';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const startYr = mo >= 4 ? y : y - 1;
  return `${startYr}-${String((startYr + 1) % 100).padStart(2, '0')}`;
}

function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function logBooksAudit(
  firmId: string,
  orgId: string,
  userId: string,
  userName: string,
  action: string,
  entityType: string,
  entityId: string,
  details = ''
) {
  try {
    booksDb
      .prepare(
        `INSERT INTO books_audit_logs (id, firm_id, organisation_id, user_id, user_name, action, entity_type, entity_id, details)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(booksUid('bklg'), firmId, orgId, userId, userName, action, entityType, entityId, details);
  } catch {
    // non-blocking
  }
}

function assertOrg(firmId: string, orgId: string) {
  initBooksDatabase();
  const org = booksDb
    .prepare('SELECT * FROM books_organisations WHERE id = ? AND firm_id = ?')
    .get(orgId, firmId) as any;
  return org || null;
}

function sanitizeStoredApiKeysForResponse(keys: any[]) {
  if (!Array.isArray(keys)) return [];
  return keys.map((k) => ({
    id: String(k?.id || ''),
    label: String(k?.label || 'Integration Key'),
    maskedPreview: String(k?.maskedPreview || (k?.key ? maskSecret(String(k.key)) : 'efbk_live_••••')),
    createdAt: String(k?.createdAt || ''),
    createdBy: String(k?.createdBy || ''),
  }));
}

function getOrgSettings(firmId: string, orgId: string) {
  const row = booksDb
    .prepare('SELECT * FROM books_settings WHERE organisation_id = ? AND firm_id = ?')
    .get(orgId, firmId) as any;
  const rawApiKeys = parseJson<any[]>(row?.api_keys_json, []);
  return {
    lockPeriodDate: String(row?.lock_period_date || ''),
    voucherSettings: parseJson<Record<string, any>>(row?.voucher_settings_json, {}),
    templateSettings: parseJson<Record<string, any>>(row?.template_settings_json, {
      themeColor: '#1D4ED8',
      paperSize: 'A4',
      showLogo: true,
      showGstSummary: true,
      footerText: 'Authorised Signatory',
    }),
    emailTemplate: parseJson<{ subject?: string; body?: string }>(row?.email_template_json, {
      subject: 'Account Statement & Pending Vouchers - {{organisation}}',
      body: 'Dear {{party_name}},\n\nPlease find attached your statement from {{organisation}}.\n\nRegards,\nAccounting Desk',
    }),
    customFields: parseJson<any[]>(row?.custom_fields_json, []),
    apiKeys: sanitizeStoredApiKeysForResponse(rawApiKeys),
  };
}

function getSystemAccount(firmId: string, orgId: string, name: string, fallbackNature: string) {
  let row = booksDb
    .prepare('SELECT * FROM books_accounts WHERE firm_id = ? AND organisation_id = ? AND LOWER(name) = LOWER(?)')
    .get(firmId, orgId, name) as any;
  if (!row) {
    const id = booksUid('bka');
    booksDb
      .prepare(
        `INSERT INTO books_accounts (id, firm_id, organisation_id, name, nature, opening_balance, opening_balance_type, is_system)
         VALUES (?, ?, ?, ?, ?, 0, ?, 1)`
      )
      .run(id, firmId, orgId, name, fallbackNature, fallbackNature === 'Sales' ? 'Credit' : 'Debit');
    row = booksDb.prepare('SELECT * FROM books_accounts WHERE id = ?').get(id);
  }
  return row;
}

function rebuildVoucherPostings(voucherId: string) {
  booksDb.prepare('DELETE FROM books_ledger_postings WHERE voucher_id = ?').run(voucherId);
  const v = booksDb.prepare('SELECT * FROM books_vouchers WHERE id = ?').get(voucherId) as any;
  if (!v || v.is_deleted || NON_POSTING_VOUCHERS.has(v.voucher_type)) return;

  const itemLines = booksDb
    .prepare('SELECT * FROM books_voucher_item_lines WHERE voucher_id = ? ORDER BY line_order ASC')
    .all(voucherId) as any[];
  const accLines = booksDb
    .prepare('SELECT * FROM books_voucher_account_lines WHERE voucher_id = ? ORDER BY line_order ASC')
    .all(voucherId) as any[];

  const ins = booksDb.prepare(
    `INSERT INTO books_ledger_postings (
      id, firm_id, organisation_id, financial_year, voucher_id, voucher_type, entry_date, account_id, debit, credit, narration
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const narr = `${VOUCHER_LABELS[v.voucher_type] || v.voucher_type} ${v.voucher_number || ''}`.trim();
  const post = (accId: string, debit: number, credit: number) => {
    const d = round2(debit);
    const c = round2(credit);
    if (!accId || (d === 0 && c === 0)) return;
    ins.run(booksUid('bklp'), v.firm_id, v.organisation_id, v.financial_year, v.id, v.voucher_type, v.voucher_date, accId, d, c, narr);
  };

  if (v.voucher_type === 'sales_invoice') {
    post(v.party_account_id, v.total_amount, 0);
    if (Number(v.items_total || 0) !== 0) {
      const salesAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Sales', 'Sales');
      post(salesAcc.id, Number(v.items_total) < 0 ? Math.abs(v.items_total) : 0, Number(v.items_total) > 0 ? v.items_total : 0);
    }
    for (const al of accLines) {
      const amt = Number(al.amount || 0);
      if (amt > 0) post(al.account_id, 0, amt);
      else if (amt < 0) post(al.account_id, Math.abs(amt), 0);
    }
    const ro = round2(v.round_off);
    if (ro !== 0) {
      const roAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Round Off', 'Indirect Expense');
      if (ro > 0) post(roAcc.id, 0, ro);
      else post(roAcc.id, Math.abs(ro), 0);
    }
    return;
  }

  if (v.voucher_type === 'purchases') {
    post(v.party_account_id, 0, v.total_amount);
    if (Number(v.items_total || 0) !== 0) {
      const purAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Purchases', 'Purchases');
      post(purAcc.id, Number(v.items_total) > 0 ? v.items_total : 0, Number(v.items_total) < 0 ? Math.abs(v.items_total) : 0);
    }
    for (const al of accLines) {
      const amt = Number(al.amount || 0);
      if (amt > 0) post(al.account_id, amt, 0);
      else if (amt < 0) post(al.account_id, 0, Math.abs(amt));
    }
    const ro = round2(v.round_off);
    if (ro !== 0) {
      const roAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Round Off', 'Indirect Expense');
      if (ro > 0) post(roAcc.id, ro, 0);
      else post(roAcc.id, 0, Math.abs(ro));
    }
    return;
  }

  if (v.voucher_type === 'credit_note') {
    post(v.party_account_id, 0, v.total_amount);
    if (Number(v.items_total || 0) !== 0) {
      const salesAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Sales', 'Sales');
      post(salesAcc.id, Number(v.items_total) > 0 ? v.items_total : 0, Number(v.items_total) < 0 ? Math.abs(v.items_total) : 0);
    }
    for (const al of accLines) {
      const amt = Number(al.amount || 0);
      if (amt > 0) post(al.account_id, amt, 0);
      else if (amt < 0) post(al.account_id, 0, Math.abs(amt));
    }
    const ro = round2(v.round_off);
    if (ro !== 0) {
      const roAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Round Off', 'Indirect Expense');
      if (ro > 0) post(roAcc.id, ro, 0);
      else post(roAcc.id, 0, Math.abs(ro));
    }
    return;
  }

  if (v.voucher_type === 'debit_note') {
    post(v.party_account_id, v.total_amount, 0);
    if (Number(v.items_total || 0) !== 0) {
      const purAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Purchases', 'Purchases');
      post(purAcc.id, Number(v.items_total) < 0 ? Math.abs(v.items_total) : 0, Number(v.items_total) > 0 ? v.items_total : 0);
    }
    for (const al of accLines) {
      const amt = Number(al.amount || 0);
      if (amt > 0) post(al.account_id, 0, amt);
      else if (amt < 0) post(al.account_id, Math.abs(amt), 0);
    }
    const ro = round2(v.round_off);
    if (ro !== 0) {
      const roAcc = getSystemAccount(v.firm_id, v.organisation_id, 'Round Off', 'Indirect Expense');
      if (ro > 0) post(roAcc.id, 0, ro);
      else post(roAcc.id, Math.abs(ro), 0);
    }
    return;
  }

  if (v.voucher_type === 'receipts') {
    post(v.source_account_id, v.total_amount, 0);
    for (const al of accLines) {
      post(al.account_id, 0, Number(al.amount || al.credit || 0));
    }
    return;
  }

  if (v.voucher_type === 'payments') {
    post(v.source_account_id, 0, v.total_amount);
    for (const al of accLines) {
      post(al.account_id, Number(al.amount || al.debit || 0), 0);
    }
    return;
  }

  if (v.voucher_type === 'fund_transfer') {
    post(v.target_account_id, v.total_amount, 0);
    post(v.source_account_id, 0, v.total_amount);
    return;
  }

  if (v.voucher_type === 'journal_entry') {
    for (const al of accLines) {
      post(al.account_id, Number(al.debit || 0), Number(al.credit || 0));
    }
  }
}

function computeClosingStock(firmId: string, orgId: string, asOnDate: string) {
  const items = booksDb
    .prepare('SELECT * FROM books_items WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(firmId, orgId) as any[];

  const txLines = booksDb
    .prepare(
      `SELECT l.item_id, l.qty, l.taxable_amount, l.amount, v.voucher_type
       FROM books_voucher_item_lines l
       JOIN books_vouchers v ON v.id = l.voucher_id
       WHERE l.firm_id = ? AND l.organisation_id = ? AND v.is_deleted = 0 AND v.voucher_date <= ?
         AND v.voucher_type IN ('sales_invoice', 'purchases', 'credit_note', 'debit_note')`
    )
    .all(firmId, orgId, asOnDate) as any[];

  const aggMap = new Map<string, { purQty: number; purAmt: number; soldQty: number }>();
  for (const l of txLines) {
    if (!l.item_id) continue;
    const cur = aggMap.get(l.item_id) || { purQty: 0, purAmt: 0, soldQty: 0 };
    const qty = Number(l.qty || 0);
    const amt = Number(l.amount || l.taxable_amount || 0);
    if (l.voucher_type === 'purchases') {
      cur.purQty += qty;
      cur.purAmt += amt;
    } else if (l.voucher_type === 'debit_note') {
      cur.purQty -= qty;
      cur.purAmt -= amt;
    } else if (l.voucher_type === 'sales_invoice') {
      cur.soldQty += qty;
    } else if (l.voucher_type === 'credit_note') {
      cur.soldQty -= qty;
    }
    aggMap.set(l.item_id, cur);
  }

  let totalOpeningStock = 0;
  let totalClosingStock = 0;
  const rows = items.map((it) => {
    const openQty = Number(it.opening_qty || 0);
    const openAmt = Number(it.opening_amount || 0);
    totalOpeningStock += openAmt;
    const agg = aggMap.get(it.id) || { purQty: 0, purAmt: 0, soldQty: 0 };
    const closingQty = it.item_type === 'Services' ? 0 : round2(openQty + agg.purQty - agg.soldQty);
    const totalPoolQty = openQty + Math.max(0, agg.purQty);
    const totalPoolAmt = openAmt + Math.max(0, agg.purAmt);
    const avgRate =
      totalPoolQty > 0
        ? totalPoolAmt / totalPoolQty
        : Number(it.purchase_price || 0) > 0
          ? Number(it.purchase_price)
          : Number(it.sale_price || 0);
    const closingValue = it.item_type === 'Services' ? 0 : round2(Math.max(0, closingQty) * avgRate);
    totalClosingStock += closingValue;
    return {
      itemId: it.id,
      name: it.name,
      itemType: it.item_type,
      uom: it.uom,
      openingQty: round2(openQty),
      openingAmount: round2(openAmt),
      purchasedQty: round2(agg.purQty),
      soldQty: round2(agg.soldQty),
      closingQty,
      avgRate: round2(avgRate),
      closingValue,
    };
  });

  return {
    rows,
    totalOpeningStock: round2(totalOpeningStock),
    totalClosingStock: round2(totalClosingStock),
  };
}

function computeAccountsTrialBalances(firmId: string, orgId: string, asOnDate: string) {
  const accounts = booksDb
    .prepare('SELECT * FROM books_accounts WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(firmId, orgId) as any[];

  const sums = booksDb
    .prepare(
      `SELECT account_id, COALESCE(SUM(debit), 0) as sum_dr, COALESCE(SUM(credit), 0) as sum_cr
       FROM books_ledger_postings
       WHERE firm_id = ? AND organisation_id = ? AND entry_date <= ?
       GROUP BY account_id`
    )
    .all(firmId, orgId, asOnDate) as Array<{ account_id: string; sum_dr: number; sum_cr: number }>;

  const sumMap = new Map(sums.map((s) => [s.account_id, s]));

  let totalDebit = 0;
  let totalCredit = 0;

  const list = accounts.map((acc) => {
    const openSigned =
      acc.opening_balance_type === 'Credit' ? -Number(acc.opening_balance || 0) : Number(acc.opening_balance || 0);
    const mov = sumMap.get(acc.id);
    const net = round2(openSigned + Number(mov?.sum_dr || 0) - Number(mov?.sum_cr || 0));
    const debit = net > 0 ? net : 0;
    const credit = net < 0 ? Math.abs(net) : 0;
    totalDebit += debit;
    totalCredit += credit;
    return {
      ...acc,
      debit: round2(debit),
      credit: round2(credit),
      netSigned: net,
    };
  });

  return {
    accounts: list,
    totalDebit: round2(totalDebit),
    totalCredit: round2(totalCredit),
  };
}

function computeProfitAndLoss(firmId: string, orgId: string, fromDate: string, toDate: string) {
  const stockAtEnd = computeClosingStock(firmId, orgId, toDate);
  // Opening stock at period start: if prior date vouchers exist compute stock prior day, else opening item amount
  const prevDateObj = new Date(`${fromDate}T00:00:00Z`);
  prevDateObj.setUTCDate(prevDateObj.getUTCDate() - 1);
  const prevDate = Number.isNaN(prevDateObj.getTime()) ? fromDate : prevDateObj.toISOString().slice(0, 10);
  const stockAtStart = computeClosingStock(firmId, orgId, prevDate);

  const openingStock = stockAtStart.totalClosingStock;
  const closingStock = stockAtEnd.totalClosingStock;

  const accounts = booksDb
    .prepare('SELECT * FROM books_accounts WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(firmId, orgId) as any[];

  const movs = booksDb
    .prepare(
      `SELECT account_id, COALESCE(SUM(debit), 0) as sum_dr, COALESCE(SUM(credit), 0) as sum_cr
       FROM books_ledger_postings
       WHERE firm_id = ? AND organisation_id = ? AND entry_date >= ? AND entry_date <= ?
       GROUP BY account_id`
    )
    .all(firmId, orgId, fromDate, toDate) as Array<{ account_id: string; sum_dr: number; sum_cr: number }>;

  const movMap = new Map(movs.map((m) => [m.account_id, m]));

  const tradingDebit: Array<{ name: string; nature: string; amount: number }> = [];
  const tradingCredit: Array<{ name: string; nature: string; amount: number }> = [];
  const plDebit: Array<{ name: string; nature: string; amount: number }> = [];
  const plCredit: Array<{ name: string; nature: string; amount: number }> = [];

  if (openingStock > 0) {
    tradingDebit.push({ name: 'Opening Stock', nature: 'Stock', amount: openingStock });
  }

  for (const acc of accounts) {
    const mov = movMap.get(acc.id);
    const drMinusCr = round2(Number(mov?.sum_dr || 0) - Number(mov?.sum_cr || 0));
    if (acc.nature === 'Purchases') {
      tradingDebit.push({ name: acc.name, nature: acc.nature, amount: drMinusCr });
    } else if (acc.nature === 'Sales') {
      tradingCredit.push({ name: acc.name, nature: acc.nature, amount: round2(-drMinusCr) });
    } else if (acc.nature === 'Indirect Expense') {
      if (drMinusCr >= 0) {
        plDebit.push({ name: acc.name, nature: acc.nature, amount: drMinusCr });
      } else {
        plCredit.push({ name: acc.name, nature: acc.nature, amount: Math.abs(drMinusCr) });
      }
    } else if (acc.nature === 'Indirect Income') {
      const crMinusDr = round2(-drMinusCr);
      if (crMinusDr >= 0) {
        plCredit.push({ name: acc.name, nature: acc.nature, amount: crMinusDr });
      } else {
        plDebit.push({ name: acc.name, nature: acc.nature, amount: Math.abs(crMinusDr) });
      }
    }
  }

  if (closingStock > 0) {
    tradingCredit.push({ name: 'Closing Stock', nature: 'Stock', amount: closingStock });
  }

  const totalTradingDr = round2(tradingDebit.reduce((s, r) => s + r.amount, 0));
  const totalTradingCr = round2(tradingCredit.reduce((s, r) => s + r.amount, 0));
  const grossProfit = round2(totalTradingCr - totalTradingDr);

  const totalPlExpenses = round2(plDebit.reduce((s, r) => s + r.amount, 0));
  const totalPlIncomes = round2(plCredit.reduce((s, r) => s + r.amount, 0));
  const netProfit = round2(grossProfit + totalPlIncomes - totalPlExpenses);

  return {
    fromDate,
    toDate,
    openingStock,
    closingStock,
    tradingDebit,
    tradingCredit,
    totalTradingDr,
    totalTradingCr,
    grossProfit,
    plDebit,
    plCredit,
    totalPlExpenses,
    totalPlIncomes,
    netProfit,
  };
}

function computeBalanceSheet(firmId: string, orgId: string, fy: string, asOnDate: string) {
  const { accounts, totalDebit: tbDebit, totalCredit: tbCredit } = computeAccountsTrialBalances(firmId, orgId, asOnDate);
  const fyBounds = getFyBounds(fy);
  const pl = computeProfitAndLoss(firmId, orgId, fyBounds.start, asOnDate);
  const closingStock = pl.closingStock;

  const LIABILITY_NATURES = new Set([
    'Capital',
    'Secured Loan',
    'Unsecured Loan',
    'Current Liabilities',
    'Creditors',
    'Bank OD/CC',
    'GST',
    'Suspense',
  ]);
  const ASSET_NATURES = new Set([
    'Fixed Asset',
    'Investments',
    'Deposits - Assets',
    'Loans',
    'Current Assets',
    'Debtors',
    'Cash',
    'Bank',
    'Stock',
  ]);

  const liabGroups = new Map<string, Array<{ id: string; name: string; amount: number }>>();
  const assetGroups = new Map<string, Array<{ id: string; name: string; amount: number }>>();

  const pushGroup = (map: Map<string, Array<{ id: string; name: string; amount: number }>>, group: string, item: { id: string; name: string; amount: number }) => {
    const arr = map.get(group) || [];
    arr.push(item);
    map.set(group, arr);
  };

  for (const acc of accounts) {
    if (acc.nature === 'Sales' || acc.nature === 'Purchases' || acc.nature === 'Indirect Expense' || acc.nature === 'Indirect Income') {
      continue;
    }
    const netDr = Number(acc.netSigned || 0);
    if (LIABILITY_NATURES.has(acc.nature)) {
      if (netDr <= 0) {
        pushGroup(liabGroups, acc.nature, { id: acc.id, name: acc.name, amount: round2(Math.abs(netDr)) });
      } else {
        // E.g. Input GST Credit or debit balance on Liability nature -> show under Assets
        pushGroup(assetGroups, acc.nature === 'GST' ? 'GST Input Credit' : 'Current Assets', {
          id: acc.id,
          name: acc.name,
          amount: round2(netDr),
        });
      }
    } else if (ASSET_NATURES.has(acc.nature)) {
      if (netDr >= 0) {
        pushGroup(assetGroups, acc.nature, { id: acc.id, name: acc.name, amount: round2(netDr) });
      } else {
        pushGroup(liabGroups, acc.nature === 'Bank' ? 'Bank OD/CC' : 'Current Liabilities', {
          id: acc.id,
          name: acc.name,
          amount: round2(Math.abs(netDr)),
        });
      }
    }
  }

  // Closing stock under Assets
  pushGroup(assetGroups, 'Closing Stock', { id: 'closing_stock', name: 'Closing Stock (Inventory)', amount: closingStock });

  // Current period Profit & Loss A/c
  if (pl.netProfit >= 0) {
    pushGroup(liabGroups, 'Capital', {
      id: 'pl_net_profit',
      name: 'Current Period Profit & Loss A/c',
      amount: round2(pl.netProfit),
    });
  } else {
    pushGroup(assetGroups, 'Current Assets', {
      id: 'pl_net_loss',
      name: 'Current Period Loss (P&L A/c)',
      amount: round2(Math.abs(pl.netProfit)),
    });
  }

  const liabilities = Array.from(liabGroups.entries()).map(([nature, items]) => ({
    nature,
    total: round2(items.reduce((s, it) => s + it.amount, 0)),
    items,
  }));
  const assets = Array.from(assetGroups.entries()).map(([nature, items]) => ({
    nature,
    total: round2(items.reduce((s, it) => s + it.amount, 0)),
    items,
  }));

  let totalLiabilities = round2(liabilities.reduce((s, g) => s + g.total, 0));
  let totalAssets = round2(assets.reduce((s, g) => s + g.total, 0));

  const diff = round2(totalAssets - totalLiabilities);
  if (Math.abs(diff) > 0.01) {
    // Capture any unallocated opening trial balance difference so balance sheet reconciles transparently
    if (diff > 0) {
      liabilities.push({
        nature: 'Opening Balance Difference',
        total: diff,
        items: [{ id: 'open_diff', name: 'Unreconciled Opening Balance Diff', amount: diff }],
      });
      totalLiabilities = round2(totalLiabilities + diff);
    } else {
      assets.push({
        nature: 'Opening Balance Difference',
        total: Math.abs(diff),
        items: [{ id: 'open_diff', name: 'Unreconciled Opening Balance Diff', amount: Math.abs(diff) }],
      });
      totalAssets = round2(totalAssets + Math.abs(diff));
    }
  }

  return {
    asOnDate,
    fy,
    liabilities,
    assets,
    totalLiabilities,
    totalAssets,
    netProfit: pl.netProfit,
    trialCheck: { tbDebit, tbCredit },
  };
}

// ─── META & GSTIN AUTO-FILL ─────────────────────────────────────────────────
router.get('/meta', requireAuth, (req, res) => {
  initBooksDatabase();
  const pmsClients = db
    .prepare('SELECT id, file_no, name, gstin, registered_address, email, mobile, pan FROM clients WHERE firm_id = ? ORDER BY name ASC')
    .all(req.auth!.firmId) as any[];

  return res.json({
    natures: BOOK_ACCOUNT_NATURES,
    uoms: BOOK_UOMS,
    states: INDIAN_STATES,
    purposeOfIssueOptions: PURPOSE_OF_ISSUE_OPTIONS,
    pmsClients,
    cloudStatus: getBooksCloudPersistenceStatus(),
  });
});

router.get('/cloud-status', requireAuth, (_req, res) => {
  initBooksDatabase();
  return res.json(getBooksCloudPersistenceStatus());
});

router.post('/gstin-lookup', requireAuth, (req, res) => {
  const gstin = String(req.body?.gstin || '').trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return res.status(400).json({ error: 'Enter a valid 15-character Indian GSTIN (e.g. 27AABCS1429B1Z5).' });
  }
  const stateCode = gstin.slice(0, 2);
  const stateName = GST_STATE_CODE_MAP[stateCode] || 'Maharashtra';

  const matchedClient = db
    .prepare('SELECT id, name, trade_name, registered_address, city FROM clients WHERE firm_id = ? AND UPPER(gstin) = ? LIMIT 1')
    .get(req.auth!.firmId, gstin) as any;

  return res.json({
    gstin,
    stateCode,
    stateName,
    gstRegType: 'Regular',
    name: matchedClient?.trade_name || matchedClient?.name || '',
    address: matchedClient?.registered_address || (matchedClient?.city ? `${matchedClient.city}, ${stateName}` : `${stateName}, India`),
    pmsClientId: matchedClient?.id || '',
  });
});

// ─── ORGANISATIONS CRUD ─────────────────────────────────────────────────────
router.get('/organisations', requireAuth, (req, res) => {
  initBooksDatabase();
  const rows = booksDb
    .prepare('SELECT * FROM books_organisations WHERE firm_id = ? ORDER BY created_at ASC')
    .all(req.auth!.firmId) as any[];

  const pmsClients = db
    .prepare('SELECT id, name, file_no FROM clients WHERE firm_id = ?')
    .all(req.auth!.firmId) as Array<{ id: string; name: string; file_no: string }>;
  const clientMap = new Map(pmsClients.map((c) => [c.id, c]));

  const out = rows.map((r) => {
    const linked = r.pms_client_id ? clientMap.get(r.pms_client_id) : null;
    const fySet = new Set<string>(['2025-26', '2026-27', r.first_financial_year || '2025-26']);
    return {
      id: r.id,
      firmId: r.firm_id,
      pmsClientId: r.pms_client_id || '',
      pmsClientName: linked ? `${linked.name} (${linked.file_no})` : '',
      name: r.name,
      gstRegistered: Boolean(r.gst_registered),
      gstin: r.gstin || '',
      gstRegType: r.gst_reg_type || 'Regular',
      address: r.address || '',
      stateName: r.state_name || 'Maharashtra',
      firstFinancialYear: r.first_financial_year || '2025-26',
      financialYears: Array.from(fySet).sort(),
      dealsIn: r.deals_in || 'Both',
      createdAt: r.created_at,
    };
  });
  return res.json(out);
});

router.post('/organisations', requireAuth, (req, res) => {
  initBooksDatabase();
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const gstRegistered = Boolean(b.gstRegistered);
  const gstin = gstRegistered ? String(b.gstin || '').trim().toUpperCase() : '';
  const gstRegType = b.gstRegType === 'Composition' ? 'Composition' : 'Regular';
  const address = String(b.address || '').trim().slice(0, 500);
  const firstFinancialYear = String(b.firstFinancialYear || '2025-26').trim();
  const dealsIn = ['Goods', 'Services', 'Both'].includes(b.dealsIn) ? b.dealsIn : 'Both';
  const pmsClientId = String(b.pmsClientId || '').trim();

  if (!name) {
    return res.status(400).json({ error: 'Organisation Name is required.' });
  }
  if (gstRegistered && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return res.status(400).json({ error: 'Enter a valid 15-character GSTIN.' });
  }

  const dup = booksDb
    .prepare('SELECT id FROM books_organisations WHERE firm_id = ? AND LOWER(name) = LOWER(?)')
    .get(req.auth!.firmId, name);
  if (dup) {
    return res.status(409).json({ error: 'Organisation with this name already exists!' });
  }

  if (pmsClientId) {
    const cli = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(pmsClientId, req.auth!.firmId);
    if (!cli) {
      return res.status(404).json({ error: 'Selected PMS Client was not found in your firm.' });
    }
  }

  const stateName =
    (gstin ? GST_STATE_CODE_MAP[gstin.slice(0, 2)] : '') || String(b.stateName || 'Maharashtra').trim() || 'Maharashtra';

  const id = booksUid('bkorg');
  booksDb
    .prepare(
      `INSERT INTO books_organisations (
        id, firm_id, pms_client_id, name, gst_registered, gstin, gst_reg_type, address, state_name, first_financial_year, deals_in, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, req.auth!.firmId, pmsClientId, name, gstRegistered ? 1 : 0, gstin, gstRegType, address, stateName, firstFinancialYear, dealsIn, req.auth!.fullName);

  seedDefaultOrganisationLedgers(req.auth!.firmId, id, stateName);
  logBooksAudit(req.auth!.firmId, id, req.auth!.userId, req.auth!.fullName, 'Created Organisation', 'Organisation', id, name);

  return res.status(201).json({
    id,
    name,
    firstFinancialYear,
    gstRegistered,
    gstin,
    gstRegType,
    address,
    stateName,
    dealsIn,
    pmsClientId,
  });
});

router.put('/organisations/:orgId', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const b = req.body || {};
  const name = String(b.name ?? org.name).trim();
  if (!name) return res.status(400).json({ error: 'Organisation Name is required.' });

  const dup = booksDb
    .prepare('SELECT id FROM books_organisations WHERE firm_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .get(req.auth!.firmId, name, org.id);
  if (dup) return res.status(409).json({ error: 'Organisation with this name already exists!' });

  const gstRegistered = b.gstRegistered !== undefined ? Boolean(b.gstRegistered) : Boolean(org.gst_registered);
  const gstin = gstRegistered ? String(b.gstin ?? org.gstin).trim().toUpperCase() : '';
  if (gstRegistered && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return res.status(400).json({ error: 'Enter a valid 15-character GSTIN.' });
  }

  const stateName = (gstin ? GST_STATE_CODE_MAP[gstin.slice(0, 2)] : '') || String(b.stateName ?? org.state_name);
  booksDb
    .prepare(
      `UPDATE books_organisations
       SET name = ?, pms_client_id = ?, gst_registered = ?, gstin = ?, gst_reg_type = ?, address = ?, state_name = ?, deals_in = ?, first_financial_year = ?, updated_at = datetime('now')
       WHERE id = ? AND firm_id = ?`
    )
    .run(
      name,
      String(b.pmsClientId ?? org.pms_client_id),
      gstRegistered ? 1 : 0,
      gstin,
      b.gstRegType === 'Composition' ? 'Composition' : 'Regular',
      String(b.address ?? org.address).slice(0, 500),
      stateName,
      ['Goods', 'Services', 'Both'].includes(b.dealsIn) ? b.dealsIn : org.deals_in,
      String(b.firstFinancialYear ?? org.first_financial_year),
      org.id,
      req.auth!.firmId
    );

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Updated Organisation', 'Organisation', org.id, name);
  return res.json({ ok: true });
});

// ─── WORKSPACE & DASHBOARD ──────────────────────────────────────────────────
router.get('/:orgId/workspace', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const { end } = getFyBounds(fy);
  const { accounts } = computeAccountsTrialBalances(req.auth!.firmId, org.id, end);
  const items = booksDb
    .prepare('SELECT * FROM books_items WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(req.auth!.firmId, org.id);
  const recentTransactions = booksDb
    .prepare(
      `SELECT id, voucher_type, voucher_date, voucher_number, party_name, total_amount, status, created_at
       FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND is_deleted = 0
       ORDER BY voucher_date DESC, created_at DESC
       LIMIT 10`
    )
    .all(req.auth!.firmId, org.id);

  return res.json({
    organisation: {
      id: org.id,
      pmsClientId: org.pms_client_id || '',
      name: org.name,
      gstRegistered: Boolean(org.gst_registered),
      gstin: org.gstin || '',
      gstRegType: org.gst_reg_type || 'Regular',
      address: org.address || '',
      stateName: org.state_name || 'Maharashtra',
      firstFinancialYear: org.first_financial_year || '2025-26',
      dealsIn: org.deals_in || 'Both',
    },
    fy,
    accounts,
    items,
    settings: getOrgSettings(req.auth!.firmId, org.id),
    recentTransactions,
    cloudStatus: getBooksCloudPersistenceStatus(),
  });
});

router.get('/:orgId/dashboard', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const { end } = getFyBounds(fy);
  const { accounts } = computeAccountsTrialBalances(req.auth!.firmId, org.id, end);

  const liquidAccounts = accounts.filter((a) => ['Cash', 'Bank', 'Bank OD/CC'].includes(a.nature));
  const cashBankBalances = liquidAccounts.map((acc) => {
    const lastEntry = booksDb
      .prepare(
        `SELECT lp.entry_date, v.voucher_type, v.voucher_number, v.total_amount
         FROM books_ledger_postings lp
         JOIN books_vouchers v ON v.id = lp.voucher_id
         WHERE lp.account_id = ? AND lp.organisation_id = ? AND v.is_deleted = 0
         ORDER BY lp.entry_date DESC, v.created_at DESC
         LIMIT 1`
      )
      .get(acc.id, org.id) as any;

    const absVal = Math.abs(acc.netSigned);
    return {
      accountId: acc.id,
      name: acc.name,
      nature: acc.nature,
      balance: round2(absVal),
      balanceType: acc.netSigned >= 0 ? 'Dr' : 'Cr',
      lastEntry: lastEntry ? `${lastEntry.entry_date} · ${lastEntry.voucher_number || VOUCHER_LABELS[lastEntry.voucher_type]}` : 'Opening',
    };
  });

  const lastSales = booksDb
    .prepare(
      `SELECT id, voucher_date, voucher_number, party_name, total_amount
       FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = 'sales_invoice' AND is_deleted = 0
       ORDER BY voucher_date DESC, created_at DESC LIMIT 1`
    )
    .get(req.auth!.firmId, org.id, fy);

  const lastPurchase = booksDb
    .prepare(
      `SELECT id, voucher_date, voucher_number, party_name, total_amount
       FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = 'purchases' AND is_deleted = 0
       ORDER BY voucher_date DESC, created_at DESC LIMIT 1`
    )
    .get(req.auth!.firmId, org.id, fy);

  const salesCountRow = booksDb
    .prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as total
       FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = 'sales_invoice' AND is_deleted = 0`
    )
    .get(req.auth!.firmId, org.id, fy) as { cnt: number; total: number };

  const purchaseCountRow = booksDb
    .prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as total
       FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = 'purchases' AND is_deleted = 0`
    )
    .get(req.auth!.firmId, org.id, fy) as { cnt: number; total: number };

  return res.json({
    fy,
    cashBankBalances,
    lastSalesInvoice: lastSales || null,
    lastPurchaseBill: lastPurchase || null,
    salesInvoicesCount: Number(salesCountRow?.cnt || 0),
    salesInvoicesTotal: round2(salesCountRow?.total || 0),
    purchaseBillsCount: Number(purchaseCountRow?.cnt || 0),
    purchaseBillsTotal: round2(purchaseCountRow?.total || 0),
  });
});

// ─── ACCOUNTS BALANCES & CHART OF ACCOUNTS ──────────────────────────────────
router.get('/:orgId/accounts', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const { end } = getFyBounds(fy);
  const asOnDate = String(req.query.asOnDate || end);
  const hideZero = String(req.query.hideZero || '0') === '1';
  const search = String(req.query.search || '').trim().toLowerCase();

  const tb = computeAccountsTrialBalances(req.auth!.firmId, org.id, asOnDate);
  const filtered = tb.accounts.filter((acc) => {
    if (hideZero && acc.debit === 0 && acc.credit === 0) return false;
    if (search) {
      const hay = `${acc.name} ${acc.nature} ${acc.gstin || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const debitTotal = round2(filtered.reduce((s, a) => s + a.debit, 0));
  const creditTotal = round2(filtered.reduce((s, a) => s + a.credit, 0));

  return res.json({
    asOnDate,
    accounts: filtered,
    debitTotal,
    creditTotal,
  });
});

router.get('/:orgId/accounts/pdf', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const asOnDate = String(req.query.asOnDate || getFyBounds(fy).end);
  const hideZero = String(req.query.hideZero || '0') === '1';
  const tb = computeAccountsTrialBalances(req.auth!.firmId, org.id, asOnDate);
  const rowsList = hideZero ? tb.accounts.filter((a) => a.debit > 0 || a.credit > 0) : tb.accounts;

  const pdf = generateBooksTableReportPdf({
    organisationName: org.name,
    title: 'Accounts Balances',
    subtitle: `As on ${asOnDate} · Financial Year ${fy}`,
    columns: [
      { header: 'ACCOUNT NAME', widthPct: 42 },
      { header: 'NATURE OF ACCOUNT', widthPct: 26 },
      { header: 'DEBIT (Rs.)', align: 'right', widthPct: 16 },
      { header: 'CREDIT (Rs.)', align: 'right', widthPct: 16 },
    ],
    rows: rowsList.map((a) => [
      a.name,
      a.nature,
      a.debit > 0 ? a.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
      a.credit > 0 ? a.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
    ]),
    totalsRow: [
      'Total',
      '',
      rowsList.reduce((s, a) => s + a.debit, 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      rowsList.reduce((s, a) => s + a.credit, 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    ],
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', `accounts-balances-${asOnDate}.pdf`));
  return res.send(pdf);
});

router.post('/:orgId/accounts', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 100);
  const nature = String(b.nature || '').trim();
  const openingBalance = round2(Math.abs(Number(b.openingBalance || 0)));
  const openingBalanceType = b.openingBalanceType === 'Credit' ? 'Credit' : 'Debit';

  if (!name) return res.status(400).json({ error: 'Account Name is required.' });
  if (!BOOK_ACCOUNT_NATURES.includes(nature as any)) {
    return res.status(400).json({ error: 'Select a valid Nature of Account.' });
  }

  const dup = booksDb
    .prepare('SELECT id FROM books_accounts WHERE firm_id = ? AND organisation_id = ? AND LOWER(name) = LOWER(?)')
    .get(req.auth!.firmId, org.id, name);
  if (dup) {
    return res.status(409).json({ error: 'An account with this name already exists in this organisation.' });
  }

  const id = booksUid('bka');
  booksDb
    .prepare(
      `INSERT INTO books_accounts (
        id, firm_id, organisation_id, name, nature, opening_balance, opening_balance_type,
        gstin, state_name, email, phone, address, is_system
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      id,
      req.auth!.firmId,
      org.id,
      name,
      nature,
      openingBalance,
      openingBalanceType,
      String(b.gstin || '').trim().toUpperCase(),
      String(b.stateName || org.state_name || 'Maharashtra'),
      String(b.email || '').trim(),
      String(b.phone || '').trim(),
      String(b.address || '').trim()
    );

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Created Account', 'Account', id, `${name} (${nature})`);
  const created = booksDb.prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ?').get(id, req.auth!.firmId);
  return res.status(201).json(created);
});

router.put('/:orgId/accounts/bulk', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const updates = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
  const stmt = booksDb.prepare(
    `UPDATE books_accounts
     SET name = COALESCE(NULLIF(?, ''), name),
         opening_balance = ?,
         opening_balance_type = ?
     WHERE id = ? AND firm_id = ? AND organisation_id = ?`
  );
  const runTx = booksDb.transaction(() => {
    for (const row of updates) {
      if (!row?.id) continue;
      stmt.run(
        String(row.name || '').trim().slice(0, 100),
        round2(Math.abs(Number(row.openingBalance || 0))),
        row.openingBalanceType === 'Credit' ? 'Credit' : 'Debit',
        String(row.id),
        req.auth!.firmId,
        org.id
      );
    }
  });
  runTx();
  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Bulk Updated Accounts', 'Account', org.id, `${updates.length} rows`);
  return res.json({ ok: true, updated: updates.length });
});

router.put('/:orgId/accounts/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Account not found' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim().slice(0, 100);
  const nature = String(b.nature ?? existing.nature).trim();
  if (!name) return res.status(400).json({ error: 'Account Name is required.' });
  if (!BOOK_ACCOUNT_NATURES.includes(nature as any)) {
    return res.status(400).json({ error: 'Select a valid Nature of Account.' });
  }

  const dup = booksDb
    .prepare('SELECT id FROM books_accounts WHERE firm_id = ? AND organisation_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .get(req.auth!.firmId, org.id, name, existing.id);
  if (dup) return res.status(409).json({ error: 'Another account with this name already exists.' });

  booksDb
    .prepare(
      `UPDATE books_accounts
       SET name = ?, nature = ?, opening_balance = ?, opening_balance_type = ?,
           gstin = ?, state_name = ?, email = ?, phone = ?, address = ?
       WHERE id = ? AND firm_id = ? AND organisation_id = ?`
    )
    .run(
      existing.is_system ? existing.name : name,
      existing.is_system ? existing.nature : nature,
      round2(Math.abs(Number(b.openingBalance ?? existing.opening_balance))),
      (b.openingBalanceType || existing.opening_balance_type) === 'Credit' ? 'Credit' : 'Debit',
      String(b.gstin ?? existing.gstin).trim().toUpperCase(),
      String(b.stateName ?? existing.state_name),
      String(b.email ?? existing.email).trim(),
      String(b.phone ?? existing.phone).trim(),
      String(b.address ?? existing.address).trim(),
      existing.id,
      req.auth!.firmId,
      org.id
    );

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Updated Account', 'Account', existing.id, name);
  return res.json(booksDb.prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ?').get(existing.id, req.auth!.firmId));
});

router.delete('/:orgId/accounts/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Account not found' });
  if (existing.is_system) return res.status(400).json({ error: 'Default system accounts cannot be deleted.' });

  const used = booksDb
    .prepare('SELECT COUNT(*) as cnt FROM books_ledger_postings WHERE account_id = ? AND firm_id = ?')
    .get(existing.id, req.auth!.firmId) as { cnt: number };
  if (Number(used?.cnt || 0) > 0) {
    return res.status(400).json({ error: 'Cannot delete account that has posted transactions.' });
  }

  booksDb.prepare('DELETE FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?').run(existing.id, req.auth!.firmId, org.id);
  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Deleted Account', 'Account', existing.id, existing.name);
  return res.json({ ok: true });
});

// ─── ITEMS & CLOSING STOCK ──────────────────────────────────────────────────
router.get('/:orgId/items', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const search = String(req.query.search || '').trim().toLowerCase();
  const rows = booksDb
    .prepare('SELECT * FROM books_items WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(req.auth!.firmId, org.id) as any[];

  const filtered = search
    ? rows.filter((r) => `${r.name} ${r.description} ${r.hsn_sac} ${r.uom}`.toLowerCase().includes(search))
    : rows;
  return res.json(filtered);
});

router.get('/:orgId/items/pdf', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const rows = booksDb
    .prepare('SELECT * FROM books_items WHERE firm_id = ? AND organisation_id = ? ORDER BY name ASC')
    .all(req.auth!.firmId, org.id) as any[];

  const pdf = generateBooksTableReportPdf({
    organisationName: org.name,
    title: 'Item List',
    subtitle: `Active Products & Services Catalog (${rows.length} items)`,
    columns: [
      { header: 'ITEM NAME', widthPct: 30 },
      { header: 'TYPE', widthPct: 12 },
      { header: 'UOM', widthPct: 18 },
      { header: 'HSN/SAC', widthPct: 12 },
      { header: 'GST %', align: 'right', widthPct: 10 },
      { header: 'SALE PRICE', align: 'right', widthPct: 18 },
    ],
    rows: rows.map((r) => [
      r.name,
      r.item_type,
      r.uom,
      r.hsn_sac || '-',
      `${Number(r.gst_rate || 0)}%`,
      Number(r.sale_price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    ]),
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', 'item-list.pdf'));
  return res.send(pdf);
});

router.post('/:orgId/items', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 50);
  if (!name) return res.status(400).json({ error: 'Item Name is required.' });
  const dup = booksDb
    .prepare('SELECT id FROM books_items WHERE firm_id = ? AND organisation_id = ? AND LOWER(name) = LOWER(?)')
    .get(req.auth!.firmId, org.id, name);
  if (dup) return res.status(409).json({ error: 'Item with this name already exists.' });

  const id = booksUid('bki');
  booksDb
    .prepare(
      `INSERT INTO books_items (
        id, firm_id, organisation_id, name, description, item_type, uom,
        opening_qty, opening_amount, sale_price, sale_discount_pct,
        purchase_price, purchase_discount_pct, hsn_sac, gst_rate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      req.auth!.firmId,
      org.id,
      name,
      String(b.description || '').trim(),
      b.itemType === 'Services' ? 'Services' : 'Goods',
      String(b.uom || 'UNITS (UNT)'),
      Math.max(0, round2(Number(b.openingQty || 0))),
      Math.max(0, round2(Number(b.openingAmount || 0))),
      Math.max(0, round2(Number(b.salePrice || 0))),
      Math.min(100, Math.max(0, round2(Number(b.saleDiscountPct || 0)))),
      Math.max(0, round2(Number(b.purchasePrice || 0))),
      Math.min(100, Math.max(0, round2(Number(b.purchaseDiscountPct || 0)))),
      String(b.hsnSac || '').trim(),
      Math.min(100, Math.max(0, round2(Number(b.gstRate ?? 18))))
    );

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Created Item', 'Item', id, name);
  return res.status(201).json(booksDb.prepare('SELECT * FROM books_items WHERE id = ? AND firm_id = ?').get(id, req.auth!.firmId));
});

router.put('/:orgId/items/bulk', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const updates = Array.isArray(req.body?.items) ? req.body.items : [];
  const stmt = booksDb.prepare(
    `UPDATE books_items
     SET sale_price = ?, purchase_price = ?, gst_rate = ?, opening_qty = ?, opening_amount = ?
     WHERE id = ? AND firm_id = ? AND organisation_id = ?`
  );
  booksDb.transaction(() => {
    for (const r of updates) {
      if (!r?.id) continue;
      stmt.run(
        round2(Number(r.salePrice || 0)),
        round2(Number(r.purchasePrice || 0)),
        round2(Number(r.gstRate || 0)),
        round2(Number(r.openingQty || 0)),
        round2(Number(r.openingAmount || 0)),
        String(r.id),
        req.auth!.firmId,
        org.id
      );
    }
  })();
  return res.json({ ok: true, updated: updates.length });
});

router.put('/:orgId/items/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_items WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Item not found' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim().slice(0, 50);
  if (!name) return res.status(400).json({ error: 'Item Name is required.' });

  booksDb
    .prepare(
      `UPDATE books_items
       SET name = ?, description = ?, item_type = ?, uom = ?, opening_qty = ?, opening_amount = ?,
           sale_price = ?, sale_discount_pct = ?, purchase_price = ?, purchase_discount_pct = ?,
           hsn_sac = ?, gst_rate = ?
       WHERE id = ? AND firm_id = ? AND organisation_id = ?`
    )
    .run(
      name,
      String(b.description ?? existing.description).trim(),
      (b.itemType ?? existing.item_type) === 'Services' ? 'Services' : 'Goods',
      String(b.uom ?? existing.uom),
      Math.max(0, round2(Number(b.openingQty ?? existing.opening_qty))),
      Math.max(0, round2(Number(b.openingAmount ?? existing.opening_amount))),
      Math.max(0, round2(Number(b.salePrice ?? existing.sale_price))),
      Math.min(100, Math.max(0, round2(Number(b.saleDiscountPct ?? existing.sale_discount_pct)))),
      Math.max(0, round2(Number(b.purchasePrice ?? existing.purchase_price))),
      Math.min(100, Math.max(0, round2(Number(b.purchaseDiscountPct ?? existing.purchase_discount_pct)))),
      String(b.hsnSac ?? existing.hsn_sac).trim(),
      Math.min(100, Math.max(0, round2(Number(b.gstRate ?? existing.gst_rate)))),
      existing.id,
      req.auth!.firmId,
      org.id
    );

  return res.json(booksDb.prepare('SELECT * FROM books_items WHERE id = ? AND firm_id = ?').get(existing.id, req.auth!.firmId));
});

router.delete('/:orgId/items/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  booksDb.prepare('DELETE FROM books_items WHERE id = ? AND firm_id = ? AND organisation_id = ?').run(req.params.id, req.auth!.firmId, org.id);
  return res.json({ ok: true });
});

router.get('/:orgId/closing-stock', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const asOnDate = String(req.query.asOnDate || getFyBounds(fy).end);
  const stock = computeClosingStock(req.auth!.firmId, org.id, asOnDate);
  return res.json({ asOnDate, ...stock });
});

router.get('/:orgId/closing-stock/pdf', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const asOnDate = String(req.query.asOnDate || getFyBounds(fy).end);
  const stock = computeClosingStock(req.auth!.firmId, org.id, asOnDate);

  const pdf = generateBooksTableReportPdf({
    organisationName: org.name,
    title: 'Closing Stock Valuation',
    subtitle: `As on ${asOnDate} · Financial Year ${fy}`,
    columns: [
      { header: 'ITEM NAME', widthPct: 38 },
      { header: 'UOM', widthPct: 16 },
      { header: 'CLOSING QTY', align: 'right', widthPct: 14 },
      { header: 'AVG RATE', align: 'right', widthPct: 14 },
      { header: 'BALANCE STOCK (Rs.)', align: 'right', widthPct: 18 },
    ],
    rows: stock.rows.map((r) => [
      r.name,
      r.uom,
      r.closingQty.toFixed(2),
      r.avgRate.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      r.closingValue.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    ]),
    totalsRow: [
      'Total Closing Stock Value',
      '',
      '',
      '',
      stock.totalClosingStock.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
    ],
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', `closing-stock-${asOnDate}.pdf`));
  return res.send(pdf);
});

// ─── VOUCHERS (ALL 12 CATEGORIES) ───────────────────────────────────────────
function hydrateVoucher(voucher: any) {
  const itemLines = booksDb
    .prepare('SELECT * FROM books_voucher_item_lines WHERE voucher_id = ? ORDER BY line_order ASC')
    .all(voucher.id) as any[];
  const accountLines = booksDb
    .prepare('SELECT * FROM books_voucher_account_lines WHERE voucher_id = ? ORDER BY line_order ASC')
    .all(voucher.id) as any[];

  const srcAcc = voucher.source_account_id
    ? (booksDb.prepare('SELECT id, name FROM books_accounts WHERE id = ? AND firm_id = ?').get(voucher.source_account_id, voucher.firm_id) as any)
    : null;
  const tgtAcc = voucher.target_account_id
    ? (booksDb.prepare('SELECT id, name FROM books_accounts WHERE id = ? AND firm_id = ?').get(voucher.target_account_id, voucher.firm_id) as any)
    : null;

  return {
    ...voucher,
    sourceAccountName: srcAcc?.name || '',
    targetAccountName: tgtAcc?.name || '',
    customFields: parseJson<Record<string, string>>(voucher.custom_fields_json, {}),
    itemLines,
    accountLines,
  };
}

router.get('/:orgId/vouchers', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const type = String(req.query.type || '');
  const fy = String(req.query.fy || '');
  const includeDeleted = String(req.query.includeDeleted || '0') === '1';
  const search = String(req.query.search || '').trim().toLowerCase();

  let sql = 'SELECT * FROM books_vouchers WHERE firm_id = ? AND organisation_id = ? AND is_deleted = ?';
  const params: unknown[] = [req.auth!.firmId, org.id, includeDeleted ? 1 : 0];
  if (type) {
    sql += ' AND voucher_type = ?';
    params.push(type);
  }
  if (fy) {
    sql += ' AND financial_year = ?';
    params.push(fy);
  }
  sql += ' ORDER BY voucher_date DESC, created_at DESC';

  const rows = booksDb.prepare(sql).all(...params) as any[];
  const hydrated = rows.map(hydrateVoucher);
  const filtered = search
    ? hydrated.filter((v) =>
        `${v.voucher_number} ${v.party_name} ${v.sourceAccountName} ${v.targetAccountName} ${v.narration} ${v.voucher_date}`
          .toLowerCase()
          .includes(search)
      )
    : hydrated;
  return res.json(filtered);
});

router.get('/:orgId/vouchers/next-number', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const type = String(req.query.type || 'sales_invoice');
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const cntRow = booksDb
    .prepare('SELECT COUNT(*) as cnt FROM books_vouchers WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = ?')
    .get(req.auth!.firmId, org.id, fy, type) as { cnt: number };
  const settings = getOrgSettings(req.auth!.firmId, org.id);
  const seriesKey = type === 'sales_invoice' ? 'sales' : type;
  const prefix = String(settings.voucherSettings?.[seriesKey]?.prefix || '');
  const nextNum = Number(cntRow?.cnt || 0) + 1;
  return res.json({ nextNumber: `${prefix}${nextNum}` });
});

router.get('/:orgId/vouchers/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const v = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id);
  if (!v) return res.status(404).json({ error: 'Voucher not found' });
  return res.json(hydrateVoucher(v));
});

function validateAndComputeVoucher(org: any, firmId: string, body: any) {
  const voucherType = String(body.voucherType || '').trim();
  if (!VOUCHER_LABELS[voucherType]) {
    return { error: 'Invalid voucher type.' };
  }
  const voucherDate = String(body.voucherDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(voucherDate)) {
    return { error: 'Valid voucher date (YYYY-MM-DD) is required.' };
  }

  const settings = getOrgSettings(firmId, org.id);
  if (settings.lockPeriodDate && voucherDate <= settings.lockPeriodDate) {
    return { error: `Entries are locked up to ${settings.lockPeriodDate}. Choose a later date or update Lock Period in Settings.` };
  }

  const fy = String(body.financialYear || getFinancialYearForDate(voucherDate));
  const rawItems = Array.isArray(body.itemLines) ? body.itemLines : [];
  const rawAccs = Array.isArray(body.accountLines) ? body.accountLines : [];

  const itemLines: Array<{
    lineOrder: number;
    itemId: string;
    itemName: string;
    description: string;
    qty: number;
    price: number;
    discountPct: number;
    gstRate: number;
    taxableAmount: number;
    gstAmount: number;
    amount: number;
  }> = [];

  for (const l of rawItems) {
    if (!l || (!l.itemId && !l.itemName && Number(l.amount || 0) === 0)) continue;
    const qty = Number(l.qty || 0);
    const price = Number(l.price || 0);
    const disc = Number(l.discountPct || 0);
    const gstRate = Number(l.gstRate || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { error: 'Item line quantity must be greater than zero.' };
    }
    if (!Number.isFinite(price) || price < 0) {
      return { error: 'Item unit price cannot be negative.' };
    }
    if (!Number.isFinite(disc) || disc < 0 || disc > 100) {
      return { error: 'Item discount percentage must be between 0 and 100.' };
    }
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      return { error: 'GST rate must be between 0 and 100.' };
    }
    let resolvedItemName = String(l.itemName || '');
    if (l.itemId) {
      const itemRow = booksDb
        .prepare('SELECT id, name FROM books_items WHERE id = ? AND firm_id = ? AND organisation_id = ?')
        .get(String(l.itemId), firmId, org.id) as { id: string; name: string } | undefined;
      if (!itemRow) {
        return { error: 'Referenced item does not belong to this organisation.' };
      }
      resolvedItemName = itemRow.name;
    }
    const taxableAmount = round2(qty * price * (1 - disc / 100));
    const gstAmount = round2((taxableAmount * gstRate) / 100);
    itemLines.push({
      lineOrder: itemLines.length,
      itemId: String(l.itemId || ''),
      itemName: resolvedItemName,
      description: String(l.description || ''),
      qty,
      price,
      discountPct: disc,
      gstRate,
      taxableAmount,
      gstAmount,
      amount: taxableAmount,
    });
  }

  const accLines: Array<{
    lineOrder: number;
    accountId: string;
    accountName: string;
    accountNature: string;
    description: string;
    debit: number;
    credit: number;
    amount: number;
  }> = [];

  for (const a of rawAccs) {
    if (!a || (!a.accountId && Number(a.amount || 0) === 0 && Number(a.debit || 0) === 0 && Number(a.credit || 0) === 0)) continue;
    const debit = round2(Number(a.debit || 0));
    const credit = round2(Number(a.credit || 0));
    const amount = round2(Number(a.amount ?? (debit || credit)));
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || !Number.isFinite(amount) || debit < 0 || credit < 0 || amount < 0) {
      return { error: 'Account line amounts cannot be negative.' };
    }
    if (!a.accountId) {
      return { error: 'Each account row must reference a valid ledger account.' };
    }
    const acc = booksDb
      .prepare('SELECT id, name, nature FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(String(a.accountId), firmId, org.id) as any;
    if (!acc) {
      return { error: 'Referenced ledger account does not belong to this organisation.' };
    }
    accLines.push({
      lineOrder: accLines.length,
      accountId: acc.id,
      accountName: acc.name,
      accountNature: acc.nature || '',
      description: String(a.description || ''),
      debit,
      credit,
      amount,
    });
  }

  let partyAccountId = String(body.partyAccountId || '').trim();
  let partyName = String(body.partyName || '').trim();
  let partyState = org.state_name || 'Maharashtra';
  if (partyAccountId) {
    const pAcc = booksDb
      .prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(partyAccountId, firmId, org.id) as any;
    if (!pAcc) {
      return { error: 'Selected Party Account does not belong to this organisation.' };
    }
    if (!partyName) partyName = pAcc.name;
    if (pAcc.state_name) partyState = pAcc.state_name;
  }

  const sourceAccountId = String(body.sourceAccountId || '').trim();
  const targetAccountId = String(body.targetAccountId || '').trim();
  if (sourceAccountId) {
    const sAcc = booksDb
      .prepare('SELECT id FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(sourceAccountId, firmId, org.id);
    if (!sAcc) return { error: 'Source account does not belong to this organisation.' };
  }
  if (targetAccountId) {
    const tAcc = booksDb
      .prepare('SELECT id FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(targetAccountId, firmId, org.id);
    if (!tAcc) return { error: 'Target account does not belong to this organisation.' };
  }

  if (['sales_invoice', 'purchases', 'credit_note', 'debit_note', 'quotation', 'sales_order', 'delivery_challan', 'purchase_order'].includes(voucherType)) {
    if (!partyAccountId) {
      return { error: 'Please select a Party Account (Debtor / Creditor / Cash / Bank).' };
    }
    if (itemLines.length === 0 && accLines.length === 0) {
      return { error: 'Add at least one Item row or Account row.' };
    }
    const itemsTotal = round2(itemLines.reduce((s, r) => s + r.amount, 0));
    const accountsTotal = round2(accLines.reduce((s, r) => s + r.amount, 0));
    const grossAmount = round2(itemsTotal + accountsTotal);
    const roundOff = round2(Number(body.roundOff || 0));
    if (!Number.isFinite(roundOff) || Math.abs(roundOff) > 1) {
      return { error: 'Round off must be between -1.00 and +1.00.' };
    }
    const totalAmount = round2(grossAmount + roundOff);
    if (totalAmount <= 0) {
      return { error: 'Voucher total amount must be greater than zero.' };
    }

    // Derive IGST/CGST/SGST from GST-nature account lines (or explicit tax breakdown if supplied)
    let igst = 0;
    let cgst = 0;
    let sgst = 0;
    let nonGstAccTotal = 0;
    for (const al of accLines) {
      const upper = `${al.accountName} ${al.description}`.toUpperCase();
      if (al.accountNature === 'GST' || upper.includes('IGST') || upper.includes('CGST') || upper.includes('SGST')) {
        if (upper.includes('IGST')) igst += al.amount;
        else if (upper.includes('SGST') || upper.includes('UTGST')) sgst += al.amount;
        else if (upper.includes('CGST')) cgst += al.amount;
        else {
          cgst += round2(al.amount / 2);
          sgst += round2(al.amount - round2(al.amount / 2));
        }
      } else {
        nonGstAccTotal += al.amount;
      }
    }
    const taxableValue = round2(itemsTotal + nonGstAccTotal);

    return {
      voucherType,
      voucherDate,
      fy,
      voucherNumber: String(body.voucherNumber || '').trim().slice(0, 16),
      partyAccountId,
      partyName,
      billingAddress: String(body.billingAddress || '').trim(),
      placeOfSupply: String(body.placeOfSupply || partyState || org.state_name || 'Maharashtra'),
      purposeOfIssue: String(body.purposeOfIssue || '').trim(),
      sourceAccountId: '',
      targetAccountId: '',
      itemsTotal,
      accountsTotal,
      taxableValue,
      igstAmount: round2(igst),
      cgstAmount: round2(cgst),
      sgstAmount: round2(sgst),
      grossAmount,
      roundOff,
      totalAmount,
      notesPreset: String(body.notesPreset || ''),
      notesHeading: String(body.notesHeading || ''),
      narration: String(body.narration || ''),
      status: String(body.status || (NON_POSTING_VOUCHERS.has(voucherType) ? 'Open' : 'Posted')),
      customFieldsJson: JSON.stringify(body.customFields || {}),
      itemLines,
      accLines,
    };
  }

  if (voucherType === 'receipts' || voucherType === 'payments') {
    if (!sourceAccountId) {
      return { error: voucherType === 'receipts' ? 'Select "Received In" account.' : 'Select "Paid From" account.' };
    }
    if (accLines.length === 0) {
      return { error: 'Add at least one allocation row.' };
    }
    const total = round2(accLines.reduce((s, r) => s + r.amount, 0));
    if (total <= 0) return { error: 'Total amount must be greater than zero.' };

    const firstAccName = accLines.map((a) => a.accountName).filter(Boolean).join(', ');
    return {
      voucherType,
      voucherDate,
      fy,
      voucherNumber: String(body.voucherNumber || '').trim().slice(0, 16),
      partyAccountId: accLines[0]?.accountId || '',
      partyName: firstAccName,
      billingAddress: '',
      placeOfSupply: org.state_name || 'Maharashtra',
      purposeOfIssue: '',
      sourceAccountId,
      targetAccountId: '',
      itemsTotal: 0,
      accountsTotal: total,
      taxableValue: 0,
      igstAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      grossAmount: total,
      roundOff: 0,
      totalAmount: total,
      notesPreset: '',
      notesHeading: '',
      narration: String(body.narration || ''),
      status: 'Posted',
      customFieldsJson: JSON.stringify(body.customFields || {}),
      itemLines: [],
      accLines,
    };
  }

  if (voucherType === 'fund_transfer') {
    if (!sourceAccountId || !targetAccountId) {
      return { error: 'Both "Transfer From" and "Transfer To" accounts are required.' };
    }
    if (sourceAccountId === targetAccountId) {
      return { error: '"Transfer From" and "Transfer To" cannot be the same account.' };
    }
    const total = round2(Number(body.amount ?? body.totalAmount ?? 0));
    if (!Number.isFinite(total) || total <= 0) return { error: 'Transfer Amount must be greater than zero.' };
    const tgtAcc = booksDb
      .prepare('SELECT name FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(targetAccountId, firmId, org.id) as any;

    return {
      voucherType,
      voucherDate,
      fy,
      voucherNumber: String(body.voucherNumber || '').trim().slice(0, 16),
      partyAccountId: targetAccountId,
      partyName: tgtAcc?.name || '',
      billingAddress: '',
      placeOfSupply: org.state_name || 'Maharashtra',
      purposeOfIssue: '',
      sourceAccountId,
      targetAccountId,
      itemsTotal: 0,
      accountsTotal: total,
      taxableValue: 0,
      igstAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      grossAmount: total,
      roundOff: 0,
      totalAmount: total,
      notesPreset: '',
      notesHeading: '',
      narration: String(body.narration || ''),
      status: 'Posted',
      customFieldsJson: JSON.stringify(body.customFields || {}),
      itemLines: [],
      accLines: [],
    };
  }

  // Journal Entry
  if (accLines.length < 2) {
    return { error: 'Journal Entry requires at least two account rows.' };
  }
  const drSum = round2(accLines.reduce((s, r) => s + r.debit, 0));
  const crSum = round2(accLines.reduce((s, r) => s + r.credit, 0));
  if (drSum <= 0 || Math.abs(drSum - crSum) > 0.01) {
    return { error: `Journal Entry must balance: Debit (${drSum.toFixed(2)}) must equal Credit (${crSum.toFixed(2)}).` };
  }
  return {
    voucherType,
    voucherDate,
    fy,
    voucherNumber: String(body.voucherNumber || '').trim().slice(0, 16),
    partyAccountId: accLines[0]?.accountId || '',
    partyName: accLines.map((a) => a.accountName).filter(Boolean).slice(0, 2).join(' / '),
    billingAddress: '',
    placeOfSupply: org.state_name || 'Maharashtra',
    purposeOfIssue: '',
    sourceAccountId: '',
    targetAccountId: '',
    itemsTotal: 0,
    accountsTotal: drSum,
    taxableValue: 0,
    igstAmount: 0,
    cgstAmount: 0,
    sgstAmount: 0,
    grossAmount: drSum,
    roundOff: 0,
    totalAmount: drSum,
    notesPreset: '',
    notesHeading: '',
    narration: String(body.narration || ''),
    status: 'Posted',
    customFieldsJson: JSON.stringify(body.customFields || {}),
    itemLines: [],
    accLines,
  };
}

router.post('/:orgId/vouchers', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const parsed = validateAndComputeVoucher(org, req.auth!.firmId, req.body || {});
  if ('error' in parsed) return res.status(400).json({ error: parsed.error });

  const voucherId = booksUid('bkv');
  const vNum =
    parsed.voucherNumber ||
    String(
      (booksDb
        .prepare('SELECT COUNT(*) as cnt FROM books_vouchers WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = ?')
        .get(req.auth!.firmId, org.id, parsed.fy, parsed.voucherType) as { cnt: number })?.cnt + 1
    );

  booksDb.transaction(() => {
    booksDb
      .prepare(
        `INSERT INTO books_vouchers (
          id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
          party_account_id, party_name, billing_address, place_of_supply, purpose_of_issue,
          source_account_id, target_account_id, items_total, accounts_total, taxable_value,
          igst_amount, cgst_amount, sgst_amount, gross_amount, round_off, total_amount,
          notes_preset, notes_heading, narration, status, custom_fields_json, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        voucherId,
        req.auth!.firmId,
        org.id,
        parsed.fy,
        parsed.voucherType,
        parsed.voucherDate,
        vNum,
        parsed.partyAccountId,
        parsed.partyName,
        parsed.billingAddress,
        parsed.placeOfSupply,
        parsed.purposeOfIssue,
        parsed.sourceAccountId,
        parsed.targetAccountId,
        parsed.itemsTotal,
        parsed.accountsTotal,
        parsed.taxableValue,
        parsed.igstAmount,
        parsed.cgstAmount,
        parsed.sgstAmount,
        parsed.grossAmount,
        parsed.roundOff,
        parsed.totalAmount,
        parsed.notesPreset,
        parsed.notesHeading,
        parsed.narration,
        parsed.status,
        parsed.customFieldsJson,
        req.auth!.fullName
      );

    const insItem = booksDb.prepare(
      `INSERT INTO books_voucher_item_lines (
        id, voucher_id, firm_id, organisation_id, line_order, item_id, item_name, description,
        qty, price, discount_pct, gst_rate, taxable_amount, gst_amount, amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const il of parsed.itemLines) {
      insItem.run(
        booksUid('bkvl'),
        voucherId,
        req.auth!.firmId,
        org.id,
        il.lineOrder,
        il.itemId,
        il.itemName,
        il.description,
        il.qty,
        il.price,
        il.discountPct,
        il.gstRate,
        il.taxableAmount,
        il.gstAmount,
        il.amount
      );
    }

    const insAcc = booksDb.prepare(
      `INSERT INTO books_voucher_account_lines (
        id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const al of parsed.accLines) {
      insAcc.run(
        booksUid('bkva'),
        voucherId,
        req.auth!.firmId,
        org.id,
        al.lineOrder,
        al.accountId,
        al.accountName,
        al.description,
        al.debit,
        al.credit,
        al.amount
      );
    }

    rebuildVoucherPostings(voucherId);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Created ${VOUCHER_LABELS[parsed.voucherType]}`,
      'Voucher',
      voucherId,
      `${vNum} · Rs. ${parsed.totalAmount}`
    );
  })();

  const created = booksDb.prepare('SELECT * FROM books_vouchers WHERE id = ?').get(voucherId);
  return res.status(201).json(hydrateVoucher(created));
});

router.put('/:orgId/vouchers/bulk', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const rows = Array.isArray(req.body?.vouchers) ? req.body.vouchers : [];
  const settings = getOrgSettings(req.auth!.firmId, org.id);

  booksDb.transaction(() => {
    for (const r of rows) {
      if (!r?.id) continue;
      const existing = booksDb
        .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
        .get(r.id, req.auth!.firmId, org.id) as any;
      if (!existing) continue;
      const nextDate = String(r.voucherDate || existing.voucher_date);
      if (settings.lockPeriodDate && nextDate <= settings.lockPeriodDate) continue;
      booksDb
        .prepare(
          `UPDATE books_vouchers
           SET voucher_date = ?, voucher_number = ?, narration = ?, status = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(nextDate, String(r.voucherNumber ?? existing.voucher_number).slice(0, 16), String(r.narration ?? existing.narration), String(r.status ?? existing.status), existing.id);
      rebuildVoucherPostings(existing.id);
    }
  })();

  return res.json({ ok: true, updated: rows.length });
});

router.put('/:orgId/vouchers/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Voucher not found' });

  const settings = getOrgSettings(req.auth!.firmId, org.id);
  if (settings.lockPeriodDate && existing.voucher_date <= settings.lockPeriodDate) {
    return res.status(400).json({ error: `Cannot edit voucher dated ${existing.voucher_date} inside Lock Period (${settings.lockPeriodDate}).` });
  }

  const parsed = validateAndComputeVoucher(org, req.auth!.firmId, {
    ...req.body,
    voucherType: existing.voucher_type,
  });
  if ('error' in parsed) return res.status(400).json({ error: parsed.error });

  booksDb.transaction(() => {
    booksDb
      .prepare(
        `UPDATE books_vouchers
         SET financial_year = ?, voucher_date = ?, voucher_number = ?, party_account_id = ?, party_name = ?,
             billing_address = ?, place_of_supply = ?, purpose_of_issue = ?, source_account_id = ?, target_account_id = ?,
             items_total = ?, accounts_total = ?, taxable_value = ?, igst_amount = ?, cgst_amount = ?, sgst_amount = ?,
             gross_amount = ?, round_off = ?, total_amount = ?, notes_preset = ?, notes_heading = ?, narration = ?,
             status = ?, custom_fields_json = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        parsed.fy,
        parsed.voucherDate,
        parsed.voucherNumber || existing.voucher_number,
        parsed.partyAccountId,
        parsed.partyName,
        parsed.billingAddress,
        parsed.placeOfSupply,
        parsed.purposeOfIssue,
        parsed.sourceAccountId,
        parsed.targetAccountId,
        parsed.itemsTotal,
        parsed.accountsTotal,
        parsed.taxableValue,
        parsed.igstAmount,
        parsed.cgstAmount,
        parsed.sgstAmount,
        parsed.grossAmount,
        parsed.roundOff,
        parsed.totalAmount,
        parsed.notesPreset,
        parsed.notesHeading,
        parsed.narration,
        parsed.status,
        parsed.customFieldsJson,
        existing.id
      );

    booksDb.prepare('DELETE FROM books_voucher_item_lines WHERE voucher_id = ?').run(existing.id);
    booksDb.prepare('DELETE FROM books_voucher_account_lines WHERE voucher_id = ?').run(existing.id);

    const insItem = booksDb.prepare(
      `INSERT INTO books_voucher_item_lines (
        id, voucher_id, firm_id, organisation_id, line_order, item_id, item_name, description,
        qty, price, discount_pct, gst_rate, taxable_amount, gst_amount, amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const il of parsed.itemLines) {
      insItem.run(
        booksUid('bkvl'),
        existing.id,
        req.auth!.firmId,
        org.id,
        il.lineOrder,
        il.itemId,
        il.itemName,
        il.description,
        il.qty,
        il.price,
        il.discountPct,
        il.gstRate,
        il.taxableAmount,
        il.gstAmount,
        il.amount
      );
    }

    const insAcc = booksDb.prepare(
      `INSERT INTO books_voucher_account_lines (
        id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const al of parsed.accLines) {
      insAcc.run(
        booksUid('bkva'),
        existing.id,
        req.auth!.firmId,
        org.id,
        al.lineOrder,
        al.accountId,
        al.accountName,
        al.description,
        al.debit,
        al.credit,
        al.amount
      );
    }

    rebuildVoucherPostings(existing.id);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Updated ${VOUCHER_LABELS[existing.voucher_type]}`,
      'Voucher',
      existing.id,
      `${parsed.voucherNumber || existing.voucher_number} · Rs. ${parsed.totalAmount}`
    );
  })();

  const updated = booksDb.prepare('SELECT * FROM books_vouchers WHERE id = ?').get(existing.id);
  return res.json(hydrateVoucher(updated));
});

router.post('/:orgId/vouchers/:id/duplicate', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const orig = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!orig) return res.status(404).json({ error: 'Voucher not found' });

  const hydrated = hydrateVoucher(orig);
  const newId = booksUid('bkv');
  const cntRow = booksDb
    .prepare('SELECT COUNT(*) as cnt FROM books_vouchers WHERE firm_id = ? AND organisation_id = ? AND financial_year = ? AND voucher_type = ?')
    .get(req.auth!.firmId, org.id, orig.financial_year, orig.voucher_type) as { cnt: number };
  const nextNo = `${orig.voucher_number ? `${orig.voucher_number}-COPY` : String(Number(cntRow?.cnt || 0) + 1)}`.slice(0, 16);

  booksDb.transaction(() => {
    booksDb
      .prepare(
        `INSERT INTO books_vouchers (
          id, firm_id, organisation_id, financial_year, voucher_type, voucher_date, voucher_number,
          party_account_id, party_name, billing_address, place_of_supply, purpose_of_issue,
          source_account_id, target_account_id, items_total, accounts_total, taxable_value,
          igst_amount, cgst_amount, sgst_amount, gross_amount, round_off, total_amount,
          notes_preset, notes_heading, narration, status, custom_fields_json, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        newId,
        orig.firm_id,
        orig.organisation_id,
        orig.financial_year,
        orig.voucher_type,
        orig.voucher_date,
        nextNo,
        orig.party_account_id,
        orig.party_name,
        orig.billing_address,
        orig.place_of_supply,
        orig.purpose_of_issue,
        orig.source_account_id,
        orig.target_account_id,
        orig.items_total,
        orig.accounts_total,
        orig.taxable_value,
        orig.igst_amount,
        orig.cgst_amount,
        orig.sgst_amount,
        orig.gross_amount,
        orig.round_off,
        orig.total_amount,
        orig.notes_preset,
        orig.notes_heading,
        orig.narration,
        orig.status,
        orig.custom_fields_json,
        req.auth!.fullName
      );

    for (const il of hydrated.itemLines) {
      booksDb
        .prepare(
          `INSERT INTO books_voucher_item_lines (
            id, voucher_id, firm_id, organisation_id, line_order, item_id, item_name, description,
            qty, price, discount_pct, gst_rate, taxable_amount, gst_amount, amount
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          booksUid('bkvl'),
          newId,
          orig.firm_id,
          orig.organisation_id,
          il.line_order,
          il.item_id,
          il.item_name,
          il.description,
          il.qty,
          il.price,
          il.discount_pct,
          il.gst_rate,
          il.taxable_amount,
          il.gst_amount,
          il.amount
        );
    }
    for (const al of hydrated.accountLines) {
      booksDb
        .prepare(
          `INSERT INTO books_voucher_account_lines (
            id, voucher_id, firm_id, organisation_id, line_order, account_id, account_name, description, debit, credit, amount
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          booksUid('bkva'),
          newId,
          orig.firm_id,
          orig.organisation_id,
          al.line_order,
          al.account_id,
          al.account_name,
          al.description,
          al.debit,
          al.credit,
          al.amount
        );
    }

    rebuildVoucherPostings(newId);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Duplicated ${VOUCHER_LABELS[orig.voucher_type]}`,
      'Voucher',
      newId,
      `${nextNo} from ${orig.voucher_number}`
    );
  })();

  const dup = booksDb.prepare('SELECT * FROM books_vouchers WHERE id = ?').get(newId);
  return res.status(201).json(hydrateVoucher(dup));
});

router.delete('/:orgId/vouchers/:id', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Voucher not found' });

  const settings = getOrgSettings(req.auth!.firmId, org.id);
  if (settings.lockPeriodDate && existing.voucher_date <= settings.lockPeriodDate) {
    return res.status(400).json({ error: `Cannot delete voucher dated ${existing.voucher_date} inside Lock Period.` });
  }

  booksDb.transaction(() => {
    booksDb
      .prepare("UPDATE books_vouchers SET is_deleted = 1, deleted_at = datetime('now'), deleted_by = ? WHERE id = ?")
      .run(req.auth!.fullName, existing.id);
    booksDb.prepare('DELETE FROM books_ledger_postings WHERE voucher_id = ?').run(existing.id);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Moved ${VOUCHER_LABELS[existing.voucher_type]} to Deleted Entries`,
      'Voucher',
      existing.id,
      existing.voucher_number
    );
  })();

  return res.json({ ok: true });
});

router.post('/:orgId/vouchers/:id/restore', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const existing = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Deleted voucher not found' });

  const settings = getOrgSettings(req.auth!.firmId, org.id);
  if (settings.lockPeriodDate && existing.voucher_date <= settings.lockPeriodDate) {
    return res.status(400).json({ error: `Cannot restore voucher dated ${existing.voucher_date} inside Lock Period.` });
  }

  booksDb.transaction(() => {
    booksDb
      .prepare("UPDATE books_vouchers SET is_deleted = 0, deleted_at = '', deleted_by = '', updated_at = datetime('now') WHERE id = ?")
      .run(existing.id);
    rebuildVoucherPostings(existing.id);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Restored ${VOUCHER_LABELS[existing.voucher_type]}`,
      'Voucher',
      existing.id,
      existing.voucher_number
    );
  })();

  return res.json({ ok: true });
});

router.delete('/:orgId/vouchers/:id/permanent', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const existing = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!existing) return res.status(404).json({ error: 'Voucher not found' });

  booksDb.transaction(() => {
    booksDb.prepare('DELETE FROM books_ledger_postings WHERE voucher_id = ?').run(existing.id);
    booksDb.prepare('DELETE FROM books_voucher_item_lines WHERE voucher_id = ?').run(existing.id);
    booksDb.prepare('DELETE FROM books_voucher_account_lines WHERE voucher_id = ?').run(existing.id);
    booksDb.prepare('DELETE FROM books_vouchers WHERE id = ?').run(existing.id);
    logBooksAudit(
      req.auth!.firmId,
      org.id,
      req.auth!.userId,
      req.auth!.fullName,
      `Permanently Deleted ${VOUCHER_LABELS[existing.voucher_type]}`,
      'Voucher',
      existing.id,
      existing.voucher_number
    );
  })();

  return res.json({ ok: true });
});

router.get('/:orgId/vouchers/:id/pdf', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const vRow = booksDb
    .prepare('SELECT * FROM books_vouchers WHERE id = ? AND firm_id = ? AND organisation_id = ?')
    .get(req.params.id, req.auth!.firmId, org.id) as any;
  if (!vRow) return res.status(404).json({ error: 'Voucher not found' });

  const v = hydrateVoucher(vRow);
  const partyAcc = v.party_account_id
    ? (booksDb.prepare('SELECT gstin FROM books_accounts WHERE id = ? AND firm_id = ?').get(v.party_account_id, req.auth!.firmId) as any)
    : null;

  const pdf = generateBooksVoucherPdf({
    organisationName: org.name,
    organisationGstin: org.gstin || '',
    organisationAddress: org.address || '',
    voucherLabel: VOUCHER_LABELS[v.voucher_type] || v.voucher_type,
    voucherNumber: v.voucher_number || '-',
    voucherDate: v.voucher_date,
    financialYear: v.financial_year,
    partyName: v.party_name || v.sourceAccountName || 'Self / Cash',
    partyAddress: v.billing_address || '',
    partyGstin: partyAcc?.gstin || '',
    purposeOfIssue: v.purpose_of_issue || '',
    items: v.itemLines.map((il: any) => ({
      name: il.item_name || 'Item',
      description: il.description,
      qty: Number(il.qty || 0),
      price: Number(il.price || 0),
      amount: Number(il.amount || 0),
    })),
    accounts: v.accountLines.map((al: any) => ({
      name: al.account_name || 'Account',
      description: al.description,
      debit: Number(al.debit || 0),
      credit: Number(al.credit || 0),
      amount: Number(al.amount || 0),
    })),
    grossAmount: Number(v.gross_amount || 0),
    roundOff: Number(v.round_off || 0),
    totalAmount: Number(v.total_amount || 0),
    notesHeading: v.notes_heading || '',
    notes: v.notes_preset || '',
    narration: v.narration || '',
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', `${v.voucher_type}-${v.voucher_number || v.id}.pdf`));
  return res.send(pdf);
});

// ─── BALANCE SHEET, PROFIT & LOSS, OTHER REPORTS ────────────────────────────
router.get('/:orgId/reports/balance-sheet', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const asOnDate = String(req.query.asOnDate || getFyBounds(fy).end);
  return res.json(computeBalanceSheet(req.auth!.firmId, org.id, fy, asOnDate));
});

router.get('/:orgId/reports/profit-loss', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const bounds = getFyBounds(fy);
  const fromDate = String(req.query.fromDate || bounds.start);
  const toDate = String(req.query.toDate || bounds.end);
  return res.json(computeProfitAndLoss(req.auth!.firmId, org.id, fromDate, toDate));
});

function buildAnalyticalReport(firmId: string, org: any, fy: string, kind: string, periodMode = 'monthly') {
  const isPurchase = kind.startsWith('purchases-');
  const mainType = isPurchase ? 'purchases' : 'sales_invoice';
  const returnType = isPurchase ? 'debit_note' : 'credit_note';
  const { start, end } = getFyBounds(fy);
  const startYr = Number(start.slice(0, 4));

  if (kind === 'logs') {
    const logs = booksDb
      .prepare('SELECT * FROM books_audit_logs WHERE firm_id = ? AND organisation_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(firmId, org.id) as any[];
    return {
      title: 'Activity & Audit Logs',
      columns: ['TIMESTAMP', 'USER', 'ACTION', 'ENTITY', 'DETAILS'],
      rows: logs.map((l) => ({
        label: l.created_at,
        cells: [l.created_at, l.user_name || '-', l.action, `${l.entity_type}`, l.details || '-'],
      })),
    };
  }

  const vouchers = booksDb
    .prepare(
      `SELECT * FROM books_vouchers
       WHERE firm_id = ? AND organisation_id = ? AND financial_year = ?
         AND voucher_type IN (?, ?) AND is_deleted = 0
       ORDER BY voucher_date ASC`
    )
    .all(firmId, org.id, fy, mainType, returnType) as any[];

  if (kind === 'sales-by-month' || kind === 'purchases-by-month') {
    const monthLabels = [
      { key: `${startYr}-04`, label: `Apr ${String(startYr).slice(2)}`, q: 'Q1 (Apr-Jun)' },
      { key: `${startYr}-05`, label: `May ${String(startYr).slice(2)}`, q: 'Q1 (Apr-Jun)' },
      { key: `${startYr}-06`, label: `Jun ${String(startYr).slice(2)}`, q: 'Q1 (Apr-Jun)' },
      { key: `${startYr}-07`, label: `Jul ${String(startYr).slice(2)}`, q: 'Q2 (Jul-Sep)' },
      { key: `${startYr}-08`, label: `Aug ${String(startYr).slice(2)}`, q: 'Q2 (Jul-Sep)' },
      { key: `${startYr}-09`, label: `Sep ${String(startYr).slice(2)}`, q: 'Q2 (Jul-Sep)' },
      { key: `${startYr}-10`, label: `Oct ${String(startYr).slice(2)}`, q: 'Q3 (Oct-Dec)' },
      { key: `${startYr}-11`, label: `Nov ${String(startYr).slice(2)}`, q: 'Q3 (Oct-Dec)' },
      { key: `${startYr}-12`, label: `Dec ${String(startYr).slice(2)}`, q: 'Q3 (Oct-Dec)' },
      { key: `${startYr + 1}-01`, label: `Jan ${String(startYr + 1).slice(2)}`, q: 'Q4 (Jan-Mar)' },
      { key: `${startYr + 1}-02`, label: `Feb ${String(startYr + 1).slice(2)}`, q: 'Q4 (Jan-Mar)' },
      { key: `${startYr + 1}-03`, label: `Mar ${String(startYr + 1).slice(2)}`, q: 'Q4 (Jan-Mar)' },
    ];

    const buckets = new Map<string, any>();
    const listKeys =
      periodMode === 'quarterly'
        ? ['Q1 (Apr-Jun)', 'Q2 (Jul-Sep)', 'Q3 (Oct-Dec)', 'Q4 (Jan-Mar)']
        : monthLabels.map((m) => m.label);
    for (const k of listKeys) {
      buckets.set(k, {
        label: k,
        sTaxable: 0,
        sIgst: 0,
        sCgst: 0,
        sSgst: 0,
        rTaxable: 0,
        rIgst: 0,
        rCgst: 0,
        rSgst: 0,
      });
    }

    const ymToBucket = new Map(monthLabels.map((m) => [m.key, periodMode === 'quarterly' ? m.q : m.label]));
    for (const v of vouchers) {
      const ym = String(v.voucher_date || '').slice(0, 7);
      const bKey = ymToBucket.get(ym);
      if (!bKey || !buckets.has(bKey)) continue;
      const b = buckets.get(bKey);
      if (v.voucher_type === mainType) {
        b.sTaxable += Number(v.taxable_value || 0);
        b.sIgst += Number(v.igst_amount || 0);
        b.sCgst += Number(v.cgst_amount || 0);
        b.sSgst += Number(v.sgst_amount || 0);
      } else {
        b.rTaxable += Number(v.taxable_value || 0);
        b.rIgst += Number(v.igst_amount || 0);
        b.rCgst += Number(v.cgst_amount || 0);
        b.rSgst += Number(v.sgst_amount || 0);
      }
    }

    const rows = Array.from(buckets.values()).map((b) => ({
      label: b.label,
      sTaxable: round2(b.sTaxable),
      sIgst: round2(b.sIgst),
      sCgst: round2(b.sCgst),
      sSgst: round2(b.sSgst),
      rTaxable: round2(b.rTaxable),
      rIgst: round2(b.rIgst),
      rCgst: round2(b.rCgst),
      rSgst: round2(b.rSgst),
      nTaxable: round2(b.sTaxable - b.rTaxable),
      nIgst: round2(b.sIgst - b.rIgst),
      nCgst: round2(b.sCgst - b.rCgst),
      nSgst: round2(b.sSgst - b.rSgst),
    }));

    return {
      title: isPurchase ? `Purchases By ${periodMode === 'quarterly' ? 'Quarter' : 'Month'}` : `Sales By ${periodMode === 'quarterly' ? 'Quarter' : 'Month'}`,
      isMonthGrid: true,
      isPurchase,
      periodStart: start,
      periodEnd: end,
      rows,
    };
  }

  if (kind === 'sales-by-customer' || kind === 'purchases-by-customer') {
    const map = new Map<string, { name: string; gross: number; ret: number }>();
    for (const v of vouchers) {
      const k = v.party_name || 'Cash / Counter';
      const cur = map.get(k) || { name: k, gross: 0, ret: 0 };
      if (v.voucher_type === mainType) cur.gross += Number(v.total_amount || 0);
      else cur.ret += Number(v.total_amount || 0);
      map.set(k, cur);
    }
    const rows = Array.from(map.values()).map((r) => ({
      label: r.name,
      gross: round2(r.gross),
      ret: round2(r.ret),
      net: round2(r.gross - r.ret),
    }));
    return {
      title: isPurchase ? 'Purchases By Vendor / Creditor' : 'Sales By Customer',
      columns: [isPurchase ? 'SUPPLIER' : 'CUSTOMER', isPurchase ? 'PURCHASES' : 'SALES', isPurchase ? 'DEBIT NOTES' : 'SALES RETURN', isPurchase ? 'NET PURCHASES' : 'NET SALES'],
      rows: rows.map((r) => ({ label: r.label, numeric: [r.gross, r.ret, r.net] })),
    };
  }

  if (kind === 'sales-by-state' || kind === 'purchases-by-state') {
    const map = new Map<string, { state: string; gross: number; ret: number }>();
    for (const v of vouchers) {
      const k = v.place_of_supply || org.state_name || 'Maharashtra';
      const cur = map.get(k) || { state: k, gross: 0, ret: 0 };
      if (v.voucher_type === mainType) cur.gross += Number(v.taxable_value || v.total_amount || 0);
      else cur.ret += Number(v.taxable_value || v.total_amount || 0);
      map.set(k, cur);
    }
    return {
      title: isPurchase ? 'Purchases By State' : 'Sales By State',
      columns: ['STATE', 'TAXABLE VALUE', 'RETURN VALUE', 'NET VALUE'],
      rows: Array.from(map.values()).map((r) => ({ label: r.state, numeric: [round2(r.gross), round2(r.ret), round2(r.gross - r.ret)] })),
    };
  }

  if (kind === 'sales-by-day' || kind === 'purchases-by-day') {
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const buckets = new Map<string, { gross: number; ret: number; count: number }>();
    dayNames.forEach((d) => buckets.set(d, { gross: 0, ret: 0, count: 0 }));
    for (const v of vouchers) {
      const dt = new Date(`${v.voucher_date}T00:00:00Z`);
      const name = dayNames[Number.isNaN(dt.getTime()) ? 0 : dt.getUTCDay()];
      const cur = buckets.get(name)!;
      if (v.voucher_type === mainType) {
        cur.gross += Number(v.total_amount || 0);
        cur.count++;
      } else cur.ret += Number(v.total_amount || 0);
    }
    return {
      title: isPurchase ? 'Purchases By Day Of Week' : 'Sales By Day Of Week',
      columns: ['DAY OF WEEK', 'BILLS / INVOICES', 'GROSS VALUE', 'NET VALUE'],
      rows: Array.from(buckets.entries()).map(([d, v]) => ({
        label: d,
        numeric: [v.count, round2(v.gross), round2(v.gross - v.ret)],
      })),
    };
  }

  if (kind === 'sales-by-item' || kind === 'purchases-by-item') {
    const lines = booksDb
      .prepare(
        `SELECT l.item_name, l.qty, l.amount, v.voucher_type
         FROM books_voucher_item_lines l
         JOIN books_vouchers v ON v.id = l.voucher_id
         WHERE l.firm_id = ? AND l.organisation_id = ? AND v.financial_year = ?
           AND v.voucher_type IN (?, ?) AND v.is_deleted = 0`
      )
      .all(firmId, org.id, fy, mainType, returnType) as any[];
    const map = new Map<string, { qty: number; val: number }>();
    for (const l of lines) {
      const k = l.item_name || 'General Item';
      const cur = map.get(k) || { qty: 0, val: 0 };
      const sign = l.voucher_type === mainType ? 1 : -1;
      cur.qty += sign * Number(l.qty || 0);
      cur.val += sign * Number(l.amount || 0);
      map.set(k, cur);
    }
    return {
      title: isPurchase ? 'Purchases By Item' : 'Sales By Item',
      columns: ['ITEM NAME', 'NET QUANTITY', 'NET VALUE'],
      rows: Array.from(map.entries()).map(([k, v]) => ({ label: k, numeric: [round2(v.qty), round2(v.val)] })),
    };
  }

  // sales-by-gst-rate / purchases-by-gst-rate
  const lines = booksDb
    .prepare(
      `SELECT l.gst_rate, l.taxable_amount, l.gst_amount, v.voucher_type
       FROM books_voucher_item_lines l
       JOIN books_vouchers v ON v.id = l.voucher_id
       WHERE l.firm_id = ? AND l.organisation_id = ? AND v.financial_year = ?
         AND v.voucher_type IN (?, ?) AND v.is_deleted = 0`
    )
    .all(firmId, org.id, fy, mainType, returnType) as any[];
  const rateMap = new Map<string, { taxable: number; gst: number }>();
  for (const l of lines) {
    const k = `${Number(l.gst_rate || 0)}% GST`;
    const cur = rateMap.get(k) || { taxable: 0, gst: 0 };
    const sign = l.voucher_type === mainType ? 1 : -1;
    cur.taxable += sign * Number(l.taxable_amount || 0);
    cur.gst += sign * Number(l.gst_amount || 0);
    rateMap.set(k, cur);
  }
  return {
    title: isPurchase ? 'Purchases By GST Rate' : 'Sales By GST Rate',
    columns: ['GST SLAB', 'TAXABLE VALUE', 'EST. GST TAX'],
    rows: Array.from(rateMap.entries()).map(([k, v]) => ({ label: k, numeric: [round2(v.taxable), round2(v.gst)] })),
  };
}

router.get('/:orgId/reports/:kind/pdf', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const kind = req.params.kind;
  const bounds = getFyBounds(fy);

  if (kind === 'balance-sheet') {
    const asOnDate = String(req.query.asOnDate || bounds.end);
    const bs = computeBalanceSheet(req.auth!.firmId, org.id, fy, asOnDate);
    const rows: string[][] = [];
    const maxLen = Math.max(bs.liabilities.length, bs.assets.length);
    for (let i = 0; i < maxLen; i++) {
      const l = bs.liabilities[i];
      const a = bs.assets[i];
      rows.push([
        l ? l.nature : '',
        l ? l.total.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
        a ? a.nature : '',
        a ? a.total.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
      ]);
    }
    const pdf = generateBooksTableReportPdf({
      organisationName: org.name,
      title: 'Balance Sheet',
      subtitle: `As on ${asOnDate} · Financial Year ${fy}`,
      columns: [
        { header: 'LIABILITIES', widthPct: 32 },
        { header: 'AMOUNT (Rs.)', align: 'right', widthPct: 18 },
        { header: 'ASSETS', widthPct: 32 },
        { header: 'AMOUNT (Rs.)', align: 'right', widthPct: 18 },
      ],
      rows,
      totalsRow: [
        'Total Liabilities',
        bs.totalLiabilities.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        'Total Assets',
        bs.totalAssets.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      ],
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDisposition('attachment', `balance-sheet-${asOnDate}.pdf`));
    return res.send(pdf);
  }

  if (kind === 'profit-loss') {
    const fromDate = String(req.query.fromDate || bounds.start);
    const toDate = String(req.query.toDate || bounds.end);
    const pl = computeProfitAndLoss(req.auth!.firmId, org.id, fromDate, toDate);
    const left = [...pl.tradingDebit, ...pl.plDebit];
    const right = [...pl.tradingCredit, ...pl.plCredit];
    const rows: string[][] = [];
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      rows.push([
        left[i]?.name || '',
        left[i] ? left[i].amount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
        right[i]?.name || '',
        right[i] ? right[i].amount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
      ]);
    }
    rows.push([
      pl.netProfit >= 0 ? 'Net Profit' : '',
      pl.netProfit >= 0 ? pl.netProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
      pl.netProfit < 0 ? 'Net Loss' : '',
      pl.netProfit < 0 ? Math.abs(pl.netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '',
    ]);
    const pdf = generateBooksTableReportPdf({
      organisationName: org.name,
      title: 'Profit or Loss A/c',
      subtitle: `Period: From ${fromDate} to ${toDate}`,
      columns: [
        { header: 'PARTICULARS (DR)', widthPct: 32 },
        { header: 'AMOUNT (Rs.)', align: 'right', widthPct: 18 },
        { header: 'PARTICULARS (CR)', widthPct: 32 },
        { header: 'AMOUNT (Rs.)', align: 'right', widthPct: 18 },
      ],
      rows,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDisposition('attachment', `profit-loss-${fy}.pdf`));
    return res.send(pdf);
  }

  const periodMode = String(req.query.period || 'monthly');
  const rep = buildAnalyticalReport(req.auth!.firmId, org, fy, kind, periodMode) as any;

  if (rep.isMonthGrid) {
    const pdf = generateBooksTableReportPdf({
      organisationName: org.name,
      title: rep.title,
      subtitle: `Financial Year ${fy}`,
      columns: [
        { header: periodMode === 'quarterly' ? 'QUARTER' : 'MONTH', widthPct: 16 },
        { header: 'TAXABLE', align: 'right', widthPct: 17 },
        { header: 'IGST', align: 'right', widthPct: 14 },
        { header: 'CGST', align: 'right', widthPct: 14 },
        { header: 'SGST', align: 'right', widthPct: 14 },
        { header: 'RETURN', align: 'right', widthPct: 12 },
        { header: 'NET', align: 'right', widthPct: 13 },
      ],
      rows: rep.rows.map((r: any) => [
        r.label,
        r.sTaxable.toFixed(2),
        r.sIgst.toFixed(2),
        r.sCgst.toFixed(2),
        r.sSgst.toFixed(2),
        r.rTaxable.toFixed(2),
        r.nTaxable.toFixed(2),
      ]),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDisposition('attachment', `${kind}-${fy}.pdf`));
    return res.send(pdf);
  }

  const cols = (rep.columns || ['PARTICULAR', 'VALUE']).map((h: string, i: number) => ({
    header: h,
    align: i === 0 ? ('left' as const) : ('right' as const),
    widthPct: i === 0 ? 40 : Math.floor(60 / Math.max(1, rep.columns.length - 1)),
  }));
  const rows = (rep.rows || []).map((r: any) =>
    r.cells ? r.cells : [r.label, ...(r.numeric || []).map((n: number) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }))]
  );
  const pdf = generateBooksTableReportPdf({
    organisationName: org.name,
    title: rep.title || kind,
    subtitle: `Financial Year ${fy}`,
    columns: cols,
    rows,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', `${kind}-${fy}.pdf`));
  return res.send(pdf);
});

router.get('/:orgId/reports/:kind', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const periodMode = String(req.query.period || 'monthly');
  return res.json(buildAnalyticalReport(req.auth!.firmId, org, fy, req.params.kind, periodMode));
});

// ─── SETTINGS, USERS & MULTIPLE DOCS TOOL ───────────────────────────────────
router.get('/:orgId/settings', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });
  return res.json(getOrgSettings(req.auth!.firmId, org.id));
});

router.put('/:orgId/settings', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const curRow = booksDb
    .prepare('SELECT api_keys_json FROM books_settings WHERE organisation_id = ? AND firm_id = ?')
    .get(org.id, req.auth!.firmId) as { api_keys_json?: string } | undefined;
  const cur = getOrgSettings(req.auth!.firmId, org.id);
  const b = req.body || {};

  const lockPeriodDate = b.lockPeriodDate !== undefined ? String(b.lockPeriodDate || '').trim() : cur.lockPeriodDate;
  const voucherSettings = b.voucherSettings !== undefined ? b.voucherSettings : cur.voucherSettings;
  const templateSettings = b.templateSettings !== undefined ? b.templateSettings : cur.templateSettings;
  const emailTemplate = b.emailTemplate !== undefined ? b.emailTemplate : cur.emailTemplate;
  const customFields = Array.isArray(b.customFields) ? b.customFields : cur.customFields;
  // Never overwrite cryptographic API keys via generic settings PUT; use /:orgId/api-keys endpoints
  const existingStoredKeys = parseJson<any[]>(curRow?.api_keys_json, []);

  booksDb
    .prepare(
      `INSERT INTO books_settings (
        organisation_id, firm_id, lock_period_date, voucher_settings_json, template_settings_json,
        email_template_json, custom_fields_json, api_keys_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(organisation_id) DO UPDATE SET
        lock_period_date = excluded.lock_period_date,
        voucher_settings_json = excluded.voucher_settings_json,
        template_settings_json = excluded.template_settings_json,
        email_template_json = excluded.email_template_json,
        custom_fields_json = excluded.custom_fields_json,
        updated_at = datetime('now')`
    )
    .run(
      org.id,
      req.auth!.firmId,
      lockPeriodDate,
      JSON.stringify(voucherSettings),
      JSON.stringify(templateSettings),
      JSON.stringify(emailTemplate),
      JSON.stringify(customFields),
      JSON.stringify(existingStoredKeys)
    );

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Updated Books Settings', 'Settings', org.id, lockPeriodDate ? `Lock Period: ${lockPeriodDate}` : 'Updated configuration');
  return res.json(getOrgSettings(req.auth!.firmId, org.id));
});

router.post('/:orgId/api-keys', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const label = String(req.body?.label || 'Automation Integration').trim().slice(0, 80) || 'Automation Integration';
  const plaintextKey = `efbk_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyHash = hashToken(plaintextKey);
  const maskedPreview = `efbk_live_...${plaintextKey.slice(-6)}`;
  const keyId = booksUid('bkey');

  const curRow = booksDb
    .prepare('SELECT api_keys_json FROM books_settings WHERE organisation_id = ? AND firm_id = ?')
    .get(org.id, req.auth!.firmId) as { api_keys_json?: string } | undefined;
  const existingKeys = parseJson<any[]>(curRow?.api_keys_json, []);
  const nextKeys = [
    ...existingKeys,
    {
      id: keyId,
      label,
      keyHash,
      maskedPreview,
      createdAt: new Date().toISOString().slice(0, 10),
      createdBy: req.auth!.email,
    },
  ];

  booksDb
    .prepare(
      `INSERT INTO books_settings (organisation_id, firm_id, api_keys_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(organisation_id) DO UPDATE SET api_keys_json = excluded.api_keys_json, updated_at = datetime('now')`
    )
    .run(org.id, req.auth!.firmId, JSON.stringify(nextKeys));

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Generated Books API Key', 'API Key', keyId, label);
  logSecurityEvent({
    eventType: 'books_api_key_generated',
    severity: 'warning',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: `${org.id}:${keyId}`,
    details: `Issued Books API key ${maskedPreview}`,
  });

  return res.status(201).json({
    id: keyId,
    label,
    maskedPreview,
    plaintextKey,
    createdAt: new Date().toISOString().slice(0, 10),
    apiKeys: sanitizeStoredApiKeysForResponse(nextKeys),
  });
});

router.delete('/:orgId/api-keys/:keyId', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const curRow = booksDb
    .prepare('SELECT api_keys_json FROM books_settings WHERE organisation_id = ? AND firm_id = ?')
    .get(org.id, req.auth!.firmId) as { api_keys_json?: string } | undefined;
  const existingKeys = parseJson<any[]>(curRow?.api_keys_json, []);
  const nextKeys = existingKeys.filter((k) => String(k?.id || '') !== req.params.keyId);

  booksDb
    .prepare("UPDATE books_settings SET api_keys_json = ?, updated_at = datetime('now') WHERE organisation_id = ? AND firm_id = ?")
    .run(JSON.stringify(nextKeys), org.id, req.auth!.firmId);

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Revoked Books API Key', 'API Key', req.params.keyId, 'Revoked');
  return res.json({ ok: true, apiKeys: sanitizeStoredApiKeysForResponse(nextKeys) });
});

router.get('/:orgId/users', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const members = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, fm.role, fm.designation, fm.status
       FROM firm_memberships fm
       JOIN users u ON u.id = fm.user_id
       WHERE fm.firm_id = ?
       ORDER BY u.full_name ASC`
    )
    .all(req.auth!.firmId);
  return res.json(members);
});

router.get('/:orgId/tools/multiple-docs', requireAuth, (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const fy = String(req.query.fy || org.first_financial_year || '2025-26');
  const search = String(req.query.search || '').trim().toLowerCase();
  const { end } = getFyBounds(fy);
  const tb = computeAccountsTrialBalances(req.auth!.firmId, org.id, end);

  const parties = tb.accounts
    .filter((a) => (a.nature === 'Debtors' || a.nature === 'Creditors') && Math.abs(a.netSigned) > 0.009)
    .map((a) => {
      const vouchers = booksDb
        .prepare(
          `SELECT id, voucher_type, voucher_date, voucher_number, total_amount
           FROM books_vouchers
           WHERE firm_id = ? AND organisation_id = ? AND party_account_id = ? AND is_deleted = 0
           ORDER BY voucher_date DESC LIMIT 20`
        )
        .all(req.auth!.firmId, org.id, a.id);
      return {
        accountId: a.id,
        name: a.name,
        nature: a.nature,
        email: a.email || '',
        phone: a.phone || '',
        balance: round2(Math.abs(a.netSigned)),
        balanceType: a.netSigned >= 0 ? 'Dr' : 'Cr',
        vouchers,
      };
    })
    .filter((p) => (!search ? true : `${p.name} ${p.email} ${p.nature}`.toLowerCase().includes(search)));

  return res.json(parties);
});

router.post('/:orgId/tools/send-multiple-docs', requireAuth, async (req, res) => {
  const org = assertOrg(req.auth!.firmId, req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organisation not found' });

  const accountIds = Array.isArray(req.body?.accountIds) ? req.body.accountIds.map(String) : [];
  if (accountIds.length === 0) {
    return res.status(400).json({ error: 'Select at least one Creditor/Debtor account to dispatch statements.' });
  }

  const settings = getOrgSettings(req.auth!.firmId, org.id);
  const results: Array<{ accountId: string; name: string; toEmail: string; ok: boolean; note: string }> = [];

  for (const accId of accountIds) {
    const acc = booksDb
      .prepare('SELECT * FROM books_accounts WHERE id = ? AND firm_id = ? AND organisation_id = ?')
      .get(accId, req.auth!.firmId, org.id) as any;
    if (!acc) continue;

    const toEmail = String(req.body?.overrideEmail || acc.email || '').trim();
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      results.push({ accountId: acc.id, name: acc.name, toEmail: '', ok: false, note: 'No valid email on account' });
      continue;
    }

    const vouchers = booksDb
      .prepare(
        `SELECT voucher_date, voucher_type, voucher_number, total_amount
         FROM books_vouchers
         WHERE firm_id = ? AND organisation_id = ? AND party_account_id = ? AND is_deleted = 0
         ORDER BY voucher_date DESC LIMIT 25`
      )
      .all(req.auth!.firmId, org.id, acc.id) as any[];

    const pdf = generateBooksTableReportPdf({
      organisationName: org.name,
      title: `Account Statement - ${acc.name}`,
      subtitle: `${acc.nature} · Generated on ${new Date().toISOString().slice(0, 10)}`,
      columns: [
        { header: 'DATE', widthPct: 18 },
        { header: 'VOUCHER TYPE', widthPct: 28 },
        { header: 'NUMBER', widthPct: 26 },
        { header: 'AMOUNT (Rs.)', align: 'right', widthPct: 28 },
      ],
      rows: vouchers.map((v) => [
        v.voucher_date,
        VOUCHER_LABELS[v.voucher_type] || v.voucher_type,
        v.voucher_number || '-',
        Number(v.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      ]),
    });

    const subj = String(settings.emailTemplate?.subject || `Statement - ${org.name}`).replace(/\{\{organisation\}\}/g, () => org.name);
    const bodyText = String(settings.emailTemplate?.body || `Please find attached your statement from ${org.name}.`)
      .replace(/\{\{organisation\}\}/g, () => org.name)
      .replace(/\{\{party_name\}\}/g, () => acc.name);

    const sent = await sendEmailViaBrevo({
      firmId: req.auth!.firmId,
      to: toEmail,
      subject: subj,
      text: bodyText,
      html: `<p>${escapeHtml(bodyText).replace(/\n/g, '<br/>')}</p>`,
      attachments: [{ filename: `statement-${acc.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`, content: pdf, contentType: 'application/pdf' }],
    });

    results.push({
      accountId: acc.id,
      name: acc.name,
      toEmail,
      ok: Boolean(sent.sent || sent.sandbox),
      note: sent.sent ? `Sent via ${sent.provider}` : sent.sandbox ? 'Prepared in Sandbox mode (configure Brevo key for live send)' : sent.error || 'Failed',
    });
  }

  logBooksAudit(req.auth!.firmId, org.id, req.auth!.userId, req.auth!.fullName, 'Sent Multiple Statements', 'Tools', org.id, `${results.length} party statements processed`);
  return res.json({ results });
});

export default router;
