import React, { useCallback, useEffect, useState } from 'react';
import { Download, Edit3, FileSpreadsheet, Package, Plus, Save, Search, Trash2, Warehouse } from 'lucide-react';
import { api, downloadAuthenticatedFile } from '../../lib/api';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';
import { useBooks } from './BooksContext';
import { fmtAmt, getFyDefaultDate, type BooksAccount, type BooksItem } from './booksTypes';

export function AccountsBalancesPage({ title = 'Accounts List' }: { title?: string }) {
  const { notify } = useToast();
  const { activeOrgId, fy, openAccountModal, refreshWorkspace } = useBooks();

  const [asOnDate, setAsOnDate] = useState(getFyDefaultDate(fy));
  const [appliedDate, setAppliedDate] = useState(getFyDefaultDate(fy));
  const [hideZero, setHideZero] = useState(false);
  const [search, setSearch] = useState('');
  const [spreadsheetMode, setSpreadsheetMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<BooksAccount[]>([]);
  const [debitTotal, setDebitTotal] = useState(0);
  const [creditTotal, setCreditTotal] = useState(0);
  const [edits, setEdits] = useState<Record<string, { name: string; openingBalance: string; openingBalanceType: 'Debit' | 'Credit' }>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  useEffect(() => {
    const def = getFyDefaultDate(fy);
    setAsOnDate(def);
    setAppliedDate(def);
  }, [fy]);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const res = await api.get<{ accounts: BooksAccount[]; debitTotal: number; creditTotal: number }>(
        `/books/${activeOrgId}/accounts?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(appliedDate)}&hideZero=${hideZero ? '1' : '0'}&search=${encodeURIComponent(search)}`
      );
      setAccounts(res.accounts || []);
      setDebitTotal(Number(res.debitTotal || 0));
      setCreditTotal(Number(res.creditTotal || 0));
      const map: Record<string, any> = {};
      for (const a of res.accounts || []) {
        map[a.id] = {
          name: a.name,
          openingBalance: String(a.opening_balance ?? 0),
          openingBalanceType: a.opening_balance_type === 'Credit' ? 'Credit' : 'Debit',
        };
      }
      setEdits(map);
    } catch (err: any) {
      notify(err.message || 'Failed to load accounts', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, fy, appliedDate, hideZero, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSpreadsheet = async () => {
    setSavingBulk(true);
    try {
      const payload = Object.entries(edits).map(([id, v]) => ({
        id,
        name: v.name,
        openingBalance: Number(v.openingBalance || 0),
        openingBalanceType: v.openingBalanceType,
      }));
      await api.put(`/books/${activeOrgId}/accounts/bulk`, { accounts: payload });
      notify('Opening balances updated.');
      setSpreadsheetMode(false);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Unable to save opening balances', 'error');
    } finally {
      setSavingBulk(false);
    }
  };

  const deleteAccount = async (acc: BooksAccount) => {
    try {
      await api.del(`/books/${activeOrgId}/accounts/${acc.id}`);
      notify(`Account "${acc.name}" deleted.`);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Cannot delete account', 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
            <span>as on</span>
            <input
              type="date"
              value={asOnDate}
              onChange={(e) => setAsOnDate(e.target.value)}
              className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono-tabular text-xs"
            />
            <button
              type="button"
              onClick={() => setAppliedDate(asOnDate)}
              className="text-blue-600 font-semibold hover:underline"
            >
              Change Date
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {spreadsheetMode && (
            <button
              type="button"
              disabled={savingBulk}
              onClick={saveSpreadsheet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingBulk ? 'Saving...' : 'Save Changes'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSpreadsheetMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-medium whitespace-nowrap ${
              spreadsheetMode
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Spreadsheet view
          </button>
          <button
            type="button"
            onClick={() => openAccountModal({ onCreated: () => load() })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Account
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/books/${activeOrgId}/accounts/pdf?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(appliedDate)}&hideZero=${hideZero ? '1' : '0'}`,
                `accounts-balances-${appliedDate}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Account Name, Amount or Nature"
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={hideZero}
            onChange={(e) => setHideZero(e.target.checked)}
            className="w-4 h-4 accent-blue-600 rounded"
          />
          <span>Hide Rows with Zero Balances</span>
        </label>
      </div>

      {/* Ledger Balances Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Computing ledger balances..." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 text-left font-semibold">ACCOUNT NAME</th>
                  <th className="py-2.5 px-4 text-left font-semibold">NATURE OF ACCOUNT</th>
                  {spreadsheetMode && <th className="py-2.5 px-4 text-right font-semibold">OPENING BALANCE</th>}
                  {spreadsheetMode && <th className="py-2.5 px-4 text-left font-semibold">OPENING TYPE</th>}
                  <th className="py-2.5 px-4 text-right font-semibold">DEBIT</th>
                  <th className="py-2.5 px-4 text-right font-semibold">CREDIT</th>
                  <th className="py-2.5 px-4 text-right font-semibold">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {accounts.map((acc) => {
                  const rowEdit = edits[acc.id];
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{acc.name}</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{acc.nature}</td>
                      {spreadsheetMode && rowEdit && (
                        <>
                          <td className="py-2 px-4 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={rowEdit.openingBalance}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [acc.id]: { ...prev[acc.id], openingBalance: e.target.value },
                                }))
                              }
                              className="w-28 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-right font-mono-tabular"
                            />
                          </td>
                          <td className="py-2 px-4">
                            <select
                              value={rowEdit.openingBalanceType}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [acc.id]: {
                                    ...prev[acc.id],
                                    openingBalanceType: e.target.value === 'Credit' ? 'Credit' : 'Debit',
                                  },
                                }))
                              }
                              className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs"
                            >
                              <option value="Debit">Debit</option>
                              <option value="Credit">Credit</option>
                            </select>
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {Number(acc.debit || 0) > 0 ? fmtAmt(Number(acc.debit)) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {Number(acc.credit || 0) > 0 ? fmtAmt(Number(acc.credit)) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAccountModal({ editing: acc, onCreated: () => load() })}
                            title="Edit Account"
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {!acc.is_system && (
                            <button
                              type="button"
                              onClick={() => deleteAccount(acc)}
                              title="Delete Account"
                              className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 font-bold">
                <tr>
                  <td className="py-2.5 px-4">Total</td>
                  <td />
                  {spreadsheetMode && (
                    <>
                      <td />
                      <td />
                    </>
                  )}
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{fmtAmt(debitTotal)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{fmtAmt(creditTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ItemListPage() {
  const { notify } = useToast();
  const { activeOrgId, openItemModal, refreshWorkspace } = useBooks();

  const [rows, setRows] = useState<BooksItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [spreadsheetMode, setSpreadsheetMode] = useState(false);
  const [edits, setEdits] = useState<Record<string, { salePrice: string; purchasePrice: string; gstRate: string; openingQty: string; openingAmount: string }>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const data = await api.get<BooksItem[]>(`/books/${activeOrgId}/items?search=${encodeURIComponent(search)}`);
      setRows(data);
      const map: Record<string, any> = {};
      for (const it of data) {
        map[it.id] = {
          salePrice: String(it.sale_price ?? 0),
          purchasePrice: String(it.purchase_price ?? 0),
          gstRate: String(it.gst_rate ?? 18),
          openingQty: String(it.opening_qty ?? 0),
          openingAmount: String(it.opening_amount ?? 0),
        };
      }
      setEdits(map);
    } catch (err: any) {
      notify(err.message || 'Unable to load items', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const saveBulk = async () => {
    setSavingBulk(true);
    try {
      const itemsPayload = Object.entries(edits).map(([id, v]) => ({
        id,
        salePrice: Number(v.salePrice || 0),
        purchasePrice: Number(v.purchasePrice || 0),
        gstRate: Number(v.gstRate || 0),
        openingQty: Number(v.openingQty || 0),
        openingAmount: Number(v.openingAmount || 0),
      }));
      await api.put(`/books/${activeOrgId}/items/bulk`, { items: itemsPayload });
      notify('Item prices & opening stock updated.');
      setSpreadsheetMode(false);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Failed to update items', 'error');
    } finally {
      setSavingBulk(false);
    }
  };

  const deleteItem = async (item: BooksItem) => {
    try {
      await api.del(`/books/${activeOrgId}/items/${item.id}`);
      notify(`Deleted item "${item.name}".`);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Items List</h1>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items or HSN..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 w-52"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {spreadsheetMode && (
            <button
              type="button"
              disabled={savingBulk}
              onClick={saveBulk}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingBulk ? 'Saving...' : 'Save Changes'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSpreadsheetMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-medium whitespace-nowrap ${
              spreadsheetMode
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Spreadsheet view
          </button>
          <button
            type="button"
            onClick={() => openItemModal({ onCreated: () => load() })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
          <button
            type="button"
            onClick={() => downloadAuthenticatedFile(`/books/${activeOrgId}/items/pdf`, 'item-list.pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Loading items..." />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Items Present</h3>
              <p className="text-xs text-slate-500 mt-0.5">Get started by adding a new item.</p>
            </div>
            <button
              type="button"
              onClick={() => openItemModal({ onCreated: () => load() })}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left font-semibold">ITEM NAME</th>
                  <th className="py-2.5 px-3 text-left font-semibold">TYPE</th>
                  <th className="py-2.5 px-3 text-right font-semibold">OPENING QTY</th>
                  <th className="py-2.5 px-3 text-right font-semibold">OPENING AMT</th>
                  <th className="py-2.5 px-3 text-left font-semibold">UOM</th>
                  <th className="py-2.5 px-3 text-right font-semibold">SALE PRICE</th>
                  <th className="py-2.5 px-3 text-right font-semibold">PURCHASE PRICE</th>
                  <th className="py-2.5 px-3 text-left font-semibold">HSN/SAC</th>
                  <th className="py-2.5 px-3 text-right font-semibold">GST RATE</th>
                  <th className="py-2.5 px-3 text-right font-semibold">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((it) => {
                  const ed = edits[it.id];
                  return (
                    <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                        <div>{it.name}</div>
                        {it.description && <div className="text-[11px] text-slate-400 truncate max-w-[180px]">{it.description}</div>}
                      </td>
                      <td className="py-2.5 px-3">{it.item_type}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {spreadsheetMode && ed ? (
                          <input
                            type="number"
                            value={ed.openingQty}
                            onChange={(e) => setEdits((p) => ({ ...p, [it.id]: { ...p[it.id], openingQty: e.target.value } }))}
                            className="w-20 px-2 py-1 border rounded text-right bg-white dark:bg-slate-900"
                          />
                        ) : (
                          it.opening_qty
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {spreadsheetMode && ed ? (
                          <input
                            type="number"
                            value={ed.openingAmount}
                            onChange={(e) => setEdits((p) => ({ ...p, [it.id]: { ...p[it.id], openingAmount: e.target.value } }))}
                            className="w-24 px-2 py-1 border rounded text-right bg-white dark:bg-slate-900"
                          />
                        ) : (
                          fmtAmt(it.opening_amount)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500">{it.uom}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {spreadsheetMode && ed ? (
                          <input
                            type="number"
                            value={ed.salePrice}
                            onChange={(e) => setEdits((p) => ({ ...p, [it.id]: { ...p[it.id], salePrice: e.target.value } }))}
                            className="w-24 px-2 py-1 border rounded text-right bg-white dark:bg-slate-900"
                          />
                        ) : (
                          fmtAmt(it.sale_price)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {spreadsheetMode && ed ? (
                          <input
                            type="number"
                            value={ed.purchasePrice}
                            onChange={(e) => setEdits((p) => ({ ...p, [it.id]: { ...p[it.id], purchasePrice: e.target.value } }))}
                            className="w-24 px-2 py-1 border rounded text-right bg-white dark:bg-slate-900"
                          />
                        ) : (
                          fmtAmt(it.purchase_price)
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular">{it.hsn_sac || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {spreadsheetMode && ed ? (
                          <input
                            type="number"
                            value={ed.gstRate}
                            onChange={(e) => setEdits((p) => ({ ...p, [it.id]: { ...p[it.id], gstRate: e.target.value } }))}
                            className="w-16 px-2 py-1 border rounded text-right bg-white dark:bg-slate-900"
                          />
                        ) : (
                          `${it.gst_rate}%`
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openItemModal({ editing: it, onCreated: () => load() })}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteItem(it)}
                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ClosingStockPage() {
  const { notify } = useToast();
  const { activeOrgId, fy, openItemModal } = useBooks();

  const [asOnDate, setAsOnDate] = useState(getFyDefaultDate(fy));
  const [data, setData] = useState<{ rows: any[]; totalClosingStock: number }>({ rows: [], totalClosingStock: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const res = await api.get(`/books/${activeOrgId}/closing-stock?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(asOnDate)}`);
      setData({ rows: res.rows || [], totalClosingStock: Number(res.totalClosingStock || 0) });
    } catch (err: any) {
      notify(err.message || 'Unable to compute closing stock', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, fy, asOnDate, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Closing Stock</h1>
          <input
            type="date"
            value={asOnDate}
            onChange={(e) => setAsOnDate(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-xs font-mono-tabular"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openItemModal({ onCreated: () => load() })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/books/${activeOrgId}/closing-stock/pdf?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(asOnDate)}`,
                `closing-stock-${asOnDate}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Calculating Closing Stock..." />
          </div>
        ) : data.rows.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <Warehouse className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Item Entry</h3>
              <p className="text-xs text-slate-500 mt-0.5">Get started by adding a new item.</p>
            </div>
            <button
              type="button"
              onClick={() => openItemModal({ onCreated: () => load() })}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 text-left font-semibold">ITEM NAME</th>
                  <th className="py-2.5 px-4 text-left font-semibold">UOM</th>
                  <th className="py-2.5 px-4 text-right font-semibold">OPENING QTY</th>
                  <th className="py-2.5 px-4 text-right font-semibold">PURCHASED</th>
                  <th className="py-2.5 px-4 text-right font-semibold">SOLD</th>
                  <th className="py-2.5 px-4 text-right font-semibold">CLOSING QTY</th>
                  <th className="py-2.5 px-4 text-right font-semibold">AVG RATE</th>
                  <th className="py-2.5 px-4 text-right font-semibold">BALANCE STOCK</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.rows.map((r) => (
                  <tr key={r.itemId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{r.name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{r.uom}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{r.openingQty}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{r.purchasedQty}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{r.soldQty}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">{r.closingQty}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{fmtAmt(r.avgRate)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">{fmtAmt(r.closingValue)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 font-bold">
                <tr>
                  <td colSpan={7} className="py-2.5 px-4">Total Balance Stock</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{fmtAmt(data.totalClosingStock)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
