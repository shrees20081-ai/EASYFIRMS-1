export type VoucherTypeKey =
  | 'sales_invoice'
  | 'purchases'
  | 'receipts'
  | 'payments'
  | 'fund_transfer'
  | 'journal_entry'
  | 'credit_note'
  | 'debit_note'
  | 'quotation'
  | 'sales_order'
  | 'delivery_challan'
  | 'purchase_order';

export interface VoucherMetaConfig {
  type: VoucherTypeKey;
  slug: string;
  label: string;
  pluralLabel: string;
  addLabel: string;
  partyLabel: string;
  partyPlaceholder: string;
  partyCounterLabel: string;
  numberLabel: string;
  isOtherEntry?: boolean;
  mode: 'invoice' | 'receipt_payment' | 'fund_transfer' | 'journal';
}

export const VOUCHER_CONFIGS: Record<VoucherTypeKey, VoucherMetaConfig> = {
  sales_invoice: {
    type: 'sales_invoice',
    slug: 'sales',
    label: 'Sales Invoice',
    pluralLabel: 'Sales Invoices',
    addLabel: 'Add Sales Invoice',
    partyLabel: 'Invoice To*',
    partyPlaceholder: 'Select Debtor/Cash',
    partyCounterLabel: 'Customer Name',
    numberLabel: 'Invoice Number*',
    mode: 'invoice',
  },
  purchases: {
    type: 'purchases',
    slug: 'purchases',
    label: 'Purchases',
    pluralLabel: 'Purchases',
    addLabel: 'Add Purchase',
    partyLabel: 'Invoice From*',
    partyPlaceholder: 'Select Creditor/Cash',
    partyCounterLabel: 'Supplier Name',
    numberLabel: 'Invoice Number*',
    mode: 'invoice',
  },
  receipts: {
    type: 'receipts',
    slug: 'receipt',
    label: 'Receipts',
    pluralLabel: 'Receipts',
    addLabel: 'Add Receipt',
    partyLabel: 'Received In*',
    partyPlaceholder: 'Select Account',
    partyCounterLabel: 'Account Name',
    numberLabel: 'Receipt Number',
    mode: 'receipt_payment',
  },
  payments: {
    type: 'payments',
    slug: 'payment',
    label: 'Payments',
    pluralLabel: 'Payments',
    addLabel: 'Add Payment',
    partyLabel: 'Paid From*',
    partyPlaceholder: 'Select Account',
    partyCounterLabel: 'Account Name',
    numberLabel: 'Payment Number',
    mode: 'receipt_payment',
  },
  fund_transfer: {
    type: 'fund_transfer',
    slug: 'fund-transfer',
    label: 'Fund Transfer',
    pluralLabel: 'Fund Transfers',
    addLabel: 'Add Fund Transfer',
    partyLabel: 'Transfer From*',
    partyPlaceholder: 'Select Account',
    partyCounterLabel: 'Transfer To*',
    numberLabel: 'Reference Number',
    mode: 'fund_transfer',
  },
  journal_entry: {
    type: 'journal_entry',
    slug: 'journal',
    label: 'Journal Entry',
    pluralLabel: 'Journal Entries',
    addLabel: 'Add Journal Entry',
    partyLabel: 'Entries*',
    partyPlaceholder: 'Select Account',
    partyCounterLabel: 'Account',
    numberLabel: 'Journal Number',
    mode: 'journal',
  },
  credit_note: {
    type: 'credit_note',
    slug: 'credit-note',
    label: 'Credit Note',
    pluralLabel: 'Credit Notes',
    addLabel: 'Add Credit Note',
    partyLabel: 'Issued To*',
    partyPlaceholder: 'Select Debtor/Cash',
    partyCounterLabel: 'Customer Name',
    numberLabel: 'Credit Note Number*',
    mode: 'invoice',
  },
  debit_note: {
    type: 'debit_note',
    slug: 'debit-note',
    label: 'Debit Note',
    pluralLabel: 'Debit Notes',
    addLabel: 'Add Debit Note',
    partyLabel: 'Issued To*',
    partyPlaceholder: 'Select Debtor/Cash',
    partyCounterLabel: 'Customer / Supplier Name',
    numberLabel: 'Debit Note Number*',
    mode: 'invoice',
  },
  quotation: {
    type: 'quotation',
    slug: 'quotation',
    label: 'Quotation',
    pluralLabel: 'Quotations',
    addLabel: 'Add Quotation',
    partyLabel: 'Select Debtor/Creditor Account',
    partyPlaceholder: 'Select Debtor/Creditor',
    partyCounterLabel: 'Customer Name',
    numberLabel: 'Quotation Number*',
    isOtherEntry: true,
    mode: 'invoice',
  },
  sales_order: {
    type: 'sales_order',
    slug: 'sales-order',
    label: 'Sales Order',
    pluralLabel: 'Sales Orders',
    addLabel: 'Add Sales Order',
    partyLabel: 'Select Debtor/Creditor Account',
    partyPlaceholder: 'Select Debtor/Creditor',
    partyCounterLabel: 'Customer Name',
    numberLabel: 'Sales Order Number*',
    isOtherEntry: true,
    mode: 'invoice',
  },
  delivery_challan: {
    type: 'delivery_challan',
    slug: 'delivery-challan',
    label: 'Delivery Challan',
    pluralLabel: 'Delivery Challans',
    addLabel: 'Add Delivery Challan',
    partyLabel: 'Select Debtor/Creditor Account',
    partyPlaceholder: 'Select Debtor/Creditor',
    partyCounterLabel: 'Customer Name',
    numberLabel: 'Challan Number*',
    isOtherEntry: true,
    mode: 'invoice',
  },
  purchase_order: {
    type: 'purchase_order',
    slug: 'purchase-order',
    label: 'Purchase Order',
    pluralLabel: 'Purchase Orders',
    addLabel: 'Add Purchase Order',
    partyLabel: 'Select Debtor/Creditor Account',
    partyPlaceholder: 'Select Debtor/Creditor',
    partyCounterLabel: 'Supplier Name',
    numberLabel: 'Purchase Order Number*',
    isOtherEntry: true,
    mode: 'invoice',
  },
};

export const VOUCHER_BY_SLUG: Record<string, VoucherMetaConfig> = Object.values(VOUCHER_CONFIGS).reduce(
  (acc, cfg) => {
    acc[cfg.slug] = cfg;
    return acc;
  },
  {} as Record<string, VoucherMetaConfig>
);

export const ORDERED_PRIMARY_VOUCHERS: VoucherMetaConfig[] = [
  VOUCHER_CONFIGS.sales_invoice,
  VOUCHER_CONFIGS.purchases,
  VOUCHER_CONFIGS.receipts,
  VOUCHER_CONFIGS.payments,
  VOUCHER_CONFIGS.fund_transfer,
  VOUCHER_CONFIGS.journal_entry,
  VOUCHER_CONFIGS.credit_note,
  VOUCHER_CONFIGS.debit_note,
];

export const ORDERED_OTHER_VOUCHERS: VoucherMetaConfig[] = [
  VOUCHER_CONFIGS.quotation,
  VOUCHER_CONFIGS.sales_order,
  VOUCHER_CONFIGS.delivery_challan,
  VOUCHER_CONFIGS.purchase_order,
];

export const ALL_VOUCHER_LIST: VoucherMetaConfig[] = [...ORDERED_PRIMARY_VOUCHERS, ...ORDERED_OTHER_VOUCHERS];

export interface BooksOrganisation {
  id: string;
  firmId: string;
  pmsClientId: string;
  pmsClientName?: string;
  name: string;
  gstRegistered: boolean;
  gstin: string;
  gstRegType: 'Regular' | 'Composition';
  address: string;
  stateName: string;
  firstFinancialYear: string;
  financialYears: string[];
  dealsIn: 'Goods' | 'Services' | 'Both';
  createdAt?: string;
}

export interface BooksAccount {
  id: string;
  name: string;
  nature: string;
  opening_balance: number;
  opening_balance_type: 'Debit' | 'Credit';
  gstin?: string;
  state_name?: string;
  email?: string;
  phone?: string;
  address?: string;
  is_system: number;
  debit?: number;
  credit?: number;
  netSigned?: number;
}

export interface BooksItem {
  id: string;
  name: string;
  description: string;
  item_type: 'Goods' | 'Services';
  uom: string;
  opening_qty: number;
  opening_amount: number;
  sale_price: number;
  sale_discount_pct: number;
  purchase_price: number;
  purchase_discount_pct: number;
  hsn_sac: string;
  gst_rate: number;
}

export function fmtAmt(amount: number): string {
  return Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getFyDefaultDate(fy: string): string {
  const m = String(fy || '2025-26').match(/^(\d{4})-(\d{2})$/);
  if (!m) return new Date().toISOString().slice(0, 10);
  const startYr = Number(m[1]);
  const today = new Date().toISOString().slice(0, 10);
  const fyStart = `${startYr}-04-01`;
  const fyEnd = `${startYr + 1}-03-31`;
  if (today >= fyStart && today <= fyEnd) return today;
  return fyEnd;
}
