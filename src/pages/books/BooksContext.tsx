import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { Modal, useToast } from '../../components/ui/SharedUI';
import type { BooksAccount, BooksItem, BooksOrganisation } from './booksTypes';

interface BooksMeta {
  natures: string[];
  uoms: string[];
  states: string[];
  purposeOfIssueOptions: string[];
  pmsClients: Array<{
    id: string;
    file_no: string;
    name: string;
    gstin: string;
    registered_address: string;
    email: string;
    mobile: string;
  }>;
  cloudStatus?: any;
}

interface AccountModalState {
  open: boolean;
  editing: BooksAccount | null;
  defaultNature?: string;
  onCreated?: (acc: BooksAccount) => void;
}

interface ItemModalState {
  open: boolean;
  editing: BooksItem | null;
  onCreated?: (item: BooksItem) => void;
}

interface BooksContextValue {
  organisations: BooksOrganisation[];
  loadingOrgs: boolean;
  activeOrg: BooksOrganisation | null;
  activeOrgId: string;
  fy: string;
  setFy: (fy: string) => void;
  meta: BooksMeta;
  accounts: BooksAccount[];
  items: BooksItem[];
  settings: any;
  recentTransactions: any[];
  cloudStatus: any;
  refreshOrgs: () => Promise<BooksOrganisation[]>;
  refreshWorkspace: (orgIdOverride?: string, fyOverride?: string) => Promise<void>;
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  navigateGuarded: (to: string) => boolean;
  openAccountModal: (opts?: { editing?: BooksAccount | null; defaultNature?: string; onCreated?: (acc: BooksAccount) => void }) => void;
  openItemModal: (opts?: { editing?: BooksItem | null; onCreated?: (item: BooksItem) => void }) => void;
}

const BooksContext = createContext<BooksContextValue | null>(null);

export function useBooks() {
  const ctx = useContext(BooksContext);
  if (!ctx) throw new Error('useBooks must be used inside BooksProvider');
  return ctx;
}

export function BooksProvider({
  orgId,
  fyFromUrl,
  children,
}: {
  orgId?: string;
  fyFromUrl?: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [organisations, setOrganisations] = useState<BooksOrganisation[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [meta, setMeta] = useState<BooksMeta>({
    natures: [],
    uoms: [],
    states: [],
    purposeOfIssueOptions: [],
    pmsClients: [],
  });
  const [activeOrg, setActiveOrg] = useState<BooksOrganisation | null>(null);
  const [fy, setFyState] = useState<string>(fyFromUrl || '2025-26');
  const [accounts, setAccounts] = useState<BooksAccount[]>([]);
  const [items, setItems] = useState<BooksItem[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [recentTransactions, setRecentTransactions] = useState<any[]>([]);
  const [cloudStatus, setCloudStatus] = useState<any>(null);

  const [isDirty, setIsDirty] = useState(false);
  const [pendingNavTo, setPendingNavTo] = useState<string | null>(null);

  // Account Add/Edit Modal
  const [accModal, setAccModal] = useState<AccountModalState>({ open: false, editing: null });
  const [accForm, setAccForm] = useState({
    nature: 'Bank',
    name: '',
    openingBalance: '0.00',
    openingBalanceType: 'Debit' as 'Debit' | 'Credit',
    gstin: '',
    stateName: 'Maharashtra',
    email: '',
    phone: '',
    address: '',
  });
  const [savingAcc, setSavingAcc] = useState(false);

  // Item Add/Edit Modal
  const [itemModal, setItemModal] = useState<ItemModalState>({ open: false, editing: null });
  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    itemType: 'Goods' as 'Goods' | 'Services',
    uom: 'UNITS (UNT)',
    openingQty: '',
    openingAmount: '',
    salePrice: '',
    saleDiscountPct: '',
    purchasePrice: '',
    purchaseDiscountPct: '',
    hsnSac: '',
    gstRate: '18',
  });
  const [savingItem, setSavingItem] = useState(false);

  useEffect(() => {
    if (fyFromUrl && fyFromUrl !== fy) {
      setFyState(fyFromUrl);
    }
  }, [fyFromUrl]);

  const refreshOrgs = useCallback(async () => {
    setLoadingOrgs(true);
    try {
      const [orgs, m] = await Promise.all([
        api.get<BooksOrganisation[]>('/books/organisations'),
        api.get<BooksMeta>('/books/meta'),
      ]);
      setOrganisations(orgs);
      setMeta(m);
      if (m.cloudStatus) setCloudStatus(m.cloudStatus);
      return orgs;
    } catch (err: any) {
      notify(err.message || 'Unable to load Books organisations', 'error');
      return [];
    } finally {
      setLoadingOrgs(false);
    }
  }, [notify]);

  const refreshWorkspace = useCallback(
    async (orgIdOverride?: string, fyOverride?: string) => {
      const targetOrgId = orgIdOverride || orgId || '';
      const targetFy = fyOverride || fy || '2025-26';
      if (!targetOrgId) {
        setActiveOrg(null);
        setAccounts([]);
        setItems([]);
        setRecentTransactions([]);
        return;
      }
      try {
        const ws = await api.get(`/books/${targetOrgId}/workspace?fy=${encodeURIComponent(targetFy)}`);
        setActiveOrg(ws.organisation);
        setAccounts(ws.accounts || []);
        setItems(ws.items || []);
        setSettings(ws.settings || {});
        setRecentTransactions(ws.recentTransactions || []);
        if (ws.cloudStatus) setCloudStatus(ws.cloudStatus);
      } catch (err: any) {
        notify(err.message || 'Failed to load Books workspace', 'error');
      }
    },
    [orgId, fy, notify]
  );

  useEffect(() => {
    refreshOrgs();
  }, [refreshOrgs]);

  useEffect(() => {
    if (orgId) {
      refreshWorkspace(orgId, fyFromUrl || fy);
    } else {
      setActiveOrg(null);
    }
  }, [orgId, fyFromUrl, refreshWorkspace]);

  const setFy = (nextFy: string) => {
    setFyState(nextFy);
    if (orgId) {
      refreshWorkspace(orgId, nextFy);
    }
  };

  const navigateGuarded = useCallback(
    (to: string) => {
      if (isDirty) {
        setPendingNavTo(to);
        return false;
      }
      navigate(to);
      return true;
    },
    [isDirty, navigate]
  );

  const openAccountModal = useCallback(
    (opts?: { editing?: BooksAccount | null; defaultNature?: string; onCreated?: (acc: BooksAccount) => void }) => {
      const ed = opts?.editing || null;
      setAccForm({
        nature: ed?.nature || opts?.defaultNature || 'Bank',
        name: ed?.name || '',
        openingBalance: ed ? Number(ed.opening_balance || 0).toFixed(2) : '0.00',
        openingBalanceType: (ed?.opening_balance_type as 'Debit' | 'Credit') || 'Debit',
        gstin: ed?.gstin || '',
        stateName: ed?.state_name || activeOrg?.stateName || 'Maharashtra',
        email: ed?.email || '',
        phone: ed?.phone || '',
        address: ed?.address || '',
      });
      setAccModal({ open: true, editing: ed, defaultNature: opts?.defaultNature, onCreated: opts?.onCreated });
    },
    [activeOrg?.stateName]
  );

  const openItemModal = useCallback(
    (opts?: { editing?: BooksItem | null; onCreated?: (item: BooksItem) => void }) => {
      const ed = opts?.editing || null;
      setItemForm({
        name: ed?.name || '',
        description: ed?.description || '',
        itemType: ed?.item_type || 'Goods',
        uom: ed?.uom || 'UNITS (UNT)',
        openingQty: ed ? String(ed.opening_qty ?? '') : '',
        openingAmount: ed ? String(ed.opening_amount ?? '') : '',
        salePrice: ed ? String(ed.sale_price ?? '') : '',
        saleDiscountPct: ed ? String(ed.sale_discount_pct ?? '') : '',
        purchasePrice: ed ? String(ed.purchase_price ?? '') : '',
        purchaseDiscountPct: ed ? String(ed.purchase_discount_pct ?? '') : '',
        hsnSac: ed?.hsn_sac || '',
        gstRate: ed ? String(ed.gst_rate ?? 18) : '18',
      });
      setItemModal({ open: true, editing: ed, onCreated: opts?.onCreated });
    },
    []
  );

  const submitAccount = async (saveAndNew: boolean) => {
    if (!orgId) return;
    if (!accForm.name.trim()) {
      notify('Account Name is required.', 'error');
      return;
    }
    setSavingAcc(true);
    try {
      const payload = {
        ...accForm,
        openingBalance: Number(accForm.openingBalance || 0),
      };
      const saved = accModal.editing
        ? await api.put<BooksAccount>(`/books/${orgId}/accounts/${accModal.editing.id}`, payload)
        : await api.post<BooksAccount>(`/books/${orgId}/accounts`, payload);
      notify(accModal.editing ? 'Account updated.' : 'Account added successfully.');
      await refreshWorkspace(orgId, fy);
      if (accModal.onCreated) accModal.onCreated(saved);
      if (saveAndNew) {
        setAccForm((prev) => ({
          ...prev,
          name: '',
          openingBalance: '0.00',
          gstin: '',
          email: '',
          phone: '',
          address: '',
        }));
      } else {
        setAccModal({ open: false, editing: null });
      }
    } catch (err: any) {
      notify(err.message || 'Unable to save account', 'error');
    } finally {
      setSavingAcc(false);
    }
  };

  const submitItem = async (saveAndCopy: boolean) => {
    if (!orgId) return;
    if (!itemForm.name.trim()) {
      notify('Item Name is required.', 'error');
      return;
    }
    setSavingItem(true);
    try {
      const payload = {
        ...itemForm,
        openingQty: Number(itemForm.openingQty || 0),
        openingAmount: Number(itemForm.openingAmount || 0),
        salePrice: Number(itemForm.salePrice || 0),
        saleDiscountPct: Number(itemForm.saleDiscountPct || 0),
        purchasePrice: Number(itemForm.purchasePrice || 0),
        purchaseDiscountPct: Number(itemForm.purchaseDiscountPct || 0),
        gstRate: Number(itemForm.gstRate || 0),
      };
      const saved = itemModal.editing
        ? await api.put<BooksItem>(`/books/${orgId}/items/${itemModal.editing.id}`, payload)
        : await api.post<BooksItem>(`/books/${orgId}/items`, payload);
      notify(itemModal.editing ? 'Item updated.' : 'Item added successfully.');
      await refreshWorkspace(orgId, fy);
      if (itemModal.onCreated) itemModal.onCreated(saved);
      if (saveAndCopy) {
        setItemForm((prev) => ({ ...prev, name: `${prev.name} (Copy)`.slice(0, 50) }));
      } else {
        setItemModal({ open: false, editing: null });
      }
    } catch (err: any) {
      notify(err.message || 'Unable to save item', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  const showPartyExtras = ['Debtors', 'Creditors'].includes(accForm.nature);

  return (
    <BooksContext.Provider
      value={{
        organisations,
        loadingOrgs,
        activeOrg,
        activeOrgId: orgId || '',
        fy,
        setFy,
        meta,
        accounts,
        items,
        settings,
        recentTransactions,
        cloudStatus,
        refreshOrgs,
        refreshWorkspace,
        isDirty,
        setIsDirty,
        navigateGuarded,
        openAccountModal,
        openItemModal,
      }}
    >
      {children}

      {/* Unsaved Changes Confirmation Modal */}
      <Modal open={Boolean(pendingNavTo)} onClose={() => setPendingNavTo(null)} title="Unsaved changes" maxWidth="max-w-md">
        <div className="space-y-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            You have unsaved changes. Are you sure you want to leave? Your changes will be lost.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setPendingNavTo(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingNavTo;
                setPendingNavTo(null);
                setIsDirty(false);
                if (target) navigate(target);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              Leave
            </button>
          </div>
        </div>
      </Modal>

      {/* Add / Edit Account Modal */}
      <Modal
        open={accModal.open}
        onClose={() => setAccModal({ open: false, editing: null })}
        title={accModal.editing ? 'Edit Account' : 'Add Account'}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAccount(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nature of Account*
            </label>
            <select
              value={accForm.nature}
              disabled={Boolean(accModal.editing?.is_system)}
              onChange={(e) => {
                const nat = e.target.value;
                const creditDefault = ['Capital', 'Creditors', 'Current Liabilities', 'Secured Loan', 'Unsecured Loan', 'Bank OD/CC', 'Sales', 'Indirect Income'].includes(nat);
                setAccForm((prev) => ({
                  ...prev,
                  nature: nat,
                  openingBalanceType: creditDefault ? 'Credit' : 'Debit',
                }));
              }}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              {(meta.natures.length
                ? meta.natures
                : [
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
                  ]
              ).map((nat) => (
                <option key={nat} value={nat}>
                  {nat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Name*</label>
              <span className="text-[11px] font-mono-tabular text-slate-400">{accForm.name.length} / 100</span>
            </div>
            <input
              value={accForm.name}
              maxLength={100}
              disabled={Boolean(accModal.editing?.is_system)}
              onChange={(e) => setAccForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Enter ledger account name"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Opening Balance</label>
              <input
                type="number"
                step="0.01"
                value={accForm.openingBalance}
                onChange={(e) => setAccForm((prev) => ({ ...prev, openingBalance: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Opening Balance Type</label>
              <div className="flex items-center gap-5 pt-1">
                {(['Debit', 'Credit'] as const).map((t) => (
                  <label key={t} className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="openingBalanceType"
                      checked={accForm.openingBalanceType === t}
                      onChange={() => setAccForm((prev) => ({ ...prev, openingBalanceType: t }))}
                      className="accent-blue-600"
                    />
                    <span>{t}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {showPartyExtras && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Party GSTIN</label>
                  <input
                    value={accForm.gstin}
                    maxLength={15}
                    onChange={(e) => setAccForm((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))}
                    placeholder="15-digit GSTIN"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">State</label>
                  <select
                    value={accForm.stateName}
                    onChange={(e) => setAccForm((prev) => ({ ...prev, stateName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    {(meta.states.length ? meta.states : ['Maharashtra', 'Gujarat', 'Delhi', 'Karnataka', 'Tamil Nadu']).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email (for Send Docs)</label>
                  <input
                    type="email"
                    value={accForm.email}
                    onChange={(e) => setAccForm((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="billing@party.in"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Billing Address</label>
                  <input
                    value={accForm.address}
                    onChange={(e) => setAccForm((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="City / Address"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            {!accModal.editing && (
              <button
                type="button"
                disabled={savingAcc}
                onClick={() => submitAccount(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                Save &amp; New
              </button>
            )}
            <button
              type="submit"
              disabled={savingAcc}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              {savingAcc ? 'Saving...' : 'Save & Close'}
            </button>
            <button
              type="button"
              onClick={() => setAccModal({ open: false, editing: null })}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Item Modal */}
      <Modal
        open={itemModal.open}
        onClose={() => setItemModal({ open: false, editing: null })}
        title={itemModal.editing ? 'Edit Item' : 'Add Item'}
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitItem(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Name*</label>
                  <span className="text-[11px] font-mono-tabular text-slate-400">{itemForm.name.length} / 50</span>
                </div>
                <input
                  value={itemForm.name}
                  maxLength={50}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Product or service name"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={itemForm.description}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Optional item specification"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Type*</label>
                <div className="flex items-center gap-6">
                  {(['Goods', 'Services'] as const).map((tp) => (
                    <label key={tp} className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="itemType"
                        checked={itemForm.itemType === tp}
                        onChange={() => setItemForm((prev) => ({ ...prev, itemType: tp }))}
                        className="accent-blue-600"
                      />
                      <span>{tp}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">UOM</label>
                <select
                  value={itemForm.uom}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, uom: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  {(meta.uoms.length ? meta.uoms : ['UNITS (UNT)', 'PIECES (PCS)', 'NUMBERS (NOS)', 'KILOGRAMS (KGS)']).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">HSN / SAC</label>
                  <input
                    value={itemForm.hsnSac}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, hsnSac: e.target.value }))}
                    placeholder="e.g. 998314"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">GST Rate (%)</label>
                  <select
                    value={itemForm.gstRate}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, gstRate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                  >
                    {['0', '5', '12', '18', '28'].map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Opening Balance Quantity</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.openingQty}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, openingQty: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Opening Balance Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.openingAmount}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, openingAmount: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Standard Sale Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.salePrice}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, salePrice: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Standard Sale Discount Percentage</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.saleDiscountPct}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, saleDiscountPct: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Standard Purchase Price</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.purchasePrice}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, purchasePrice: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Standard Purchase Discount Percentage</label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.purchaseDiscountPct}
                  onChange={(e) => setItemForm((prev) => ({ ...prev, purchaseDiscountPct: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              disabled={savingItem}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              {savingItem ? 'Saving...' : 'Save & Close'}
            </button>
            {!itemModal.editing && (
              <button
                type="button"
                disabled={savingItem}
                onClick={() => submitItem(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                Save &amp; Copy
              </button>
            )}
            <button
              type="button"
              onClick={() => setItemModal({ open: false, editing: null })}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </BooksContext.Provider>
  );
}
