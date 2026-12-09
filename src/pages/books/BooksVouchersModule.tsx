import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Info,
  MoreHorizontal,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { api, downloadAuthenticatedFile } from '../../lib/api';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';
import { useBooks } from './BooksContext';
import { VOUCHER_BY_SLUG, fmtAmt, getFyDefaultDate } from './booksTypes';

function getWeekdayShort(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] || '';
}

export function BooksVoucherListPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { activeOrgId, fy, refreshWorkspace } = useBooks();

  const cfg = VOUCHER_BY_SLUG[slug || 'sales'] || VOUCHER_BY_SLUG.sales;

  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [spreadsheetMode, setSpreadsheetMode] = useState(false);
  const [bulkEdits, setBulkEdits] = useState<Record<string, { voucherDate: string; voucherNumber: string; narration: string; status: string }>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const data = await api.get<any[]>(
        `/books/${activeOrgId}/vouchers?type=${encodeURIComponent(cfg.type)}&fy=${encodeURIComponent(fy)}&search=${encodeURIComponent(search)}`
      );
      setRows(data);
      const map: Record<string, any> = {};
      for (const v of data) {
        map[v.id] = {
          voucherDate: v.voucher_date,
          voucherNumber: v.voucher_number || '',
          narration: v.narration || '',
          status: v.status || 'Posted',
        };
      }
      setBulkEdits(map);
      if (data.length > 0 && !data.some((d) => d.id === selectedId)) {
        setSelectedId(data[0].id);
      }
    } catch (err: any) {
      notify(err.message || 'Unable to load vouchers', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, cfg.type, fy, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDuplicate = async (vId: string) => {
    try {
      const created = await api.post(`/books/${activeOrgId}/vouchers/${vId}/duplicate`, {});
      notify(`${cfg.label} duplicated (#${created.voucher_number}).`);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Duplicate failed', 'error');
    }
  };

  const handleDelete = async (vId: string) => {
    try {
      await api.del(`/books/${activeOrgId}/vouchers/${vId}`);
      notify(`${cfg.label} moved to Deleted Entries.`);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Delete failed', 'error');
    }
  };

  const handleDownloadPdf = async (v: any) => {
    try {
      await downloadAuthenticatedFile(
        `/books/${activeOrgId}/vouchers/${v.id}/pdf`,
        `${cfg.slug}-${v.voucher_number || v.id}.pdf`
      );
    } catch (err: any) {
      notify(err.message || 'PDF generation failed', 'error');
    }
  };

  const saveSpreadsheet = async () => {
    setSavingBulk(true);
    try {
      const payload = Object.entries(bulkEdits).map(([id, vals]) => ({ id, ...vals }));
      await api.put(`/books/${activeOrgId}/vouchers/bulk`, { vouchers: payload });
      notify('Spreadsheet changes saved.');
      setSpreadsheetMode(false);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Failed to save bulk changes', 'error');
    } finally {
      setSavingBulk(false);
    }
  };

  // List Keyboard Shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/add`);
        return;
      }
      if (inInput || spreadsheetMode) return;

      if (e.key === 'ArrowDown' && rows.length > 0) {
        e.preventDefault();
        const idx = rows.findIndex((r) => r.id === selectedId);
        const next = rows[(idx + 1) % rows.length];
        if (next) setSelectedId(next.id);
      } else if (e.key === 'ArrowUp' && rows.length > 0) {
        e.preventDefault();
        const idx = rows.findIndex((r) => r.id === selectedId);
        const prev = rows[(idx - 1 + rows.length) % rows.length];
        if (prev) setSelectedId(prev.id);
      } else if (e.key === 'Enter' && selectedId) {
        e.preventDefault();
        navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/edit/${selectedId}`);
      } else if (e.altKey && e.key.toLowerCase() === 'd' && selectedId) {
        e.preventDefault();
        handleDelete(selectedId);
      } else if (e.altKey && e.key === '2' && selectedId) {
        e.preventDefault();
        handleDuplicate(selectedId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeOrgId, fy, cfg.slug, rows, selectedId, spreadsheetMode, navigate]);

  const colHeaders = (() => {
    if (cfg.type === 'receipts') return ['DATE', 'RECEIPT NO', 'RECEIVED IN', 'RECEIVED FOR', 'AMOUNT', 'ACTIONS'];
    if (cfg.type === 'payments') return ['DATE', 'PAYMENT NO', 'PAID FROM', 'PAID FOR', 'AMOUNT', 'ACTIONS'];
    if (cfg.type === 'fund_transfer') return ['DATE', 'REF NO', 'TRANSFER FROM', 'TRANSFER TO', 'AMOUNT', 'ACTIONS'];
    if (cfg.type === 'journal_entry') return ['DATE', 'JOURNAL NO', 'ACCOUNTS', 'NARRATION', 'AMOUNT', 'ACTIONS'];
    if (cfg.type === 'purchases') return ['DATE', 'INVOICE NUMBER', 'CASH/BANK/CREDITOR ACCOUNT', 'SUPPLIER NAME', 'AMOUNT', 'STATUS', 'ACTIONS'];
    return ['DATE', 'INVOICE NUMBER', 'CASH/BANK/DEBTOR ACCOUNT', 'CUSTOMER NAME', 'AMOUNT', 'STATUS', 'ACTIONS'];
  })();

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{cfg.label}</h1>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${cfg.pluralLabel.toLowerCase()}...`}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 w-52"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            <span>Spreadsheet view</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/add`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New</span>
          </button>
        </div>
      </div>

      {/* Table or Empty State */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label={`Loading ${cfg.pluralLabel}...`} />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No {cfg.pluralLabel} Present</h3>
              <p className="text-xs text-slate-500 mt-0.5">Get started by adding a new {cfg.label}.</p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/add`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{cfg.addLabel}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  {colHeaders.map((h) => (
                    <th
                      key={h}
                      className={`py-2.5 px-3 font-semibold ${
                        h === 'AMOUNT' ? 'text-right' : h === 'ACTIONS' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((v) => {
                  const isSelected = v.id === selectedId;
                  const editRow = bulkEdits[v.id];
                  return (
                    <tr
                      key={v.id}
                      onClick={() => setSelectedId(v.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                        {spreadsheetMode && editRow ? (
                          <input
                            type="date"
                            value={editRow.voucherDate}
                            onChange={(e) =>
                              setBulkEdits((prev) => ({
                                ...prev,
                                [v.id]: { ...prev[v.id], voucherDate: e.target.value },
                              }))
                            }
                            className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs"
                          />
                        ) : (
                          v.voucher_date
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-mono-tabular font-medium">
                        {spreadsheetMode && editRow ? (
                          <input
                            value={editRow.voucherNumber}
                            maxLength={16}
                            onChange={(e) =>
                              setBulkEdits((prev) => ({
                                ...prev,
                                [v.id]: { ...prev[v.id], voucherNumber: e.target.value },
                              }))
                            }
                            className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs w-28"
                          />
                        ) : (
                          v.voucher_number || '-'
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-100">
                        {cfg.mode === 'receipt_payment' || cfg.mode === 'fund_transfer'
                          ? v.sourceAccountName || v.party_name || '-'
                          : v.party_name || '-'}
                      </td>

                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[220px] truncate">
                        {spreadsheetMode && editRow ? (
                          <input
                            value={editRow.narration}
                            onChange={(e) =>
                              setBulkEdits((prev) => ({
                                ...prev,
                                [v.id]: { ...prev[v.id], narration: e.target.value },
                              }))
                            }
                            placeholder="Narration"
                            className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs"
                          />
                        ) : cfg.mode === 'fund_transfer' ? (
                          v.targetAccountName || '-'
                        ) : cfg.mode === 'journal' ? (
                          v.narration || v.party_name || '-'
                        ) : (
                          v.party_name || '-'
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {fmtAmt(v.total_amount)}
                      </td>

                      {colHeaders.includes('STATUS') && (
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300">
                          {spreadsheetMode && editRow ? (
                            <select
                              value={editRow.status}
                              onChange={(e) =>
                                setBulkEdits((prev) => ({
                                  ...prev,
                                  [v.id]: { ...prev[v.id], status: e.target.value },
                                }))
                              }
                              className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-xs"
                            >
                              <option value="Posted">Posted</option>
                              <option value="Open">Open</option>
                              <option value="Paid">Paid</option>
                              <option value="Converted">Converted</option>
                            </select>
                          ) : (
                            v.status || 'Posted'
                          )}
                        </td>
                      )}

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/edit/${v.id}`)}
                            title="Edit"
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(v.id)}
                            title="Duplicate (Alt+2)"
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(v)}
                            title="Download PDF"
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v.id)}
                            title="Delete (Alt+D)"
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

      {/* Bottom Keyboard Shortcuts Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500">
        <span className="font-semibold text-slate-700 dark:text-slate-300">Keyboard Shortcuts:</span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + A</kbd> Add New {cfg.label}
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Enter</kbd> Edit Selected
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + D</kbd> Delete Selected
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + 2</kbd> Duplicate Selected
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">↑ / ↓</kbd> Navigate Rows
        </span>
      </div>
    </div>
  );
}

interface InvoiceItemRow {
  itemId: string;
  itemName: string;
  description: string;
  qty: string;
  price: string;
  discountPct: string;
  gstRate: string;
  amount: string;
}

interface AccountRow {
  accountId: string;
  accountName: string;
  description: string;
  amount: string;
  debit: string;
  credit: string;
}

export function BooksVoucherFormPage() {
  const { slug, voucherId } = useParams<{ slug: string; voucherId?: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const {
    activeOrg,
    activeOrgId,
    fy,
    meta,
    accounts,
    items,
    settings,
    setIsDirty,
    navigateGuarded,
    refreshWorkspace,
    openAccountModal,
    openItemModal,
  } = useBooks();

  const cfg = VOUCHER_BY_SLUG[slug || 'sales'] || VOUCHER_BY_SLUG.sales;
  const isEdit = Boolean(voucherId);
  const isPurchaseLike = ['purchases', 'purchase_order', 'debit_note'].includes(cfg.type);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);

  const [voucherDate, setVoucherDate] = useState(getFyDefaultDate(fy));
  const [voucherNumber, setVoucherNumber] = useState('');
  const [partyAccountId, setPartyAccountId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState(activeOrg?.stateName || 'Maharashtra');
  const [purposeOfIssue, setPurposeOfIssue] = useState('01-Sales Return');

  const [sourceAccountId, setSourceAccountId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');

  const [itemLines, setItemLines] = useState<InvoiceItemRow[]>([
    { itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' },
  ]);
  const [accLines, setAccLines] = useState<AccountRow[]>([
    { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
    { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
  ]);

  const [notesPreset, setNotesPreset] = useState('');
  const [notesHeading, setNotesHeading] = useState('');
  const [narration, setNarration] = useState('');
  const [roundOff, setRoundOff] = useState('0');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [showPartyMenu, setShowPartyMenu] = useState(false);
  const [showPartyHint, setShowPartyHint] = useState(false);

  // Eligible party accounts for invoice/order/note vouchers
  const partyEligibleAccounts = useMemo(() => {
    const allowed = new Set(['Cash', 'Bank', 'Bank OD/CC', 'Debtors', 'Creditors']);
    return accounts.filter((a) => allowed.has(a.nature));
  }, [accounts]);

  const liquidAccounts = useMemo(() => {
    const allowed = new Set(['Cash', 'Bank', 'Bank OD/CC']);
    return accounts.filter((a) => allowed.has(a.nature));
  }, [accounts]);

  useEffect(() => {
    if (!activeOrgId) return;
    setIsDirty(false);
    if (isEdit && voucherId) {
      setLoading(true);
      api
        .get(`/books/${activeOrgId}/vouchers/${voucherId}`)
        .then((v) => {
          setVoucherDate(v.voucher_date || getFyDefaultDate(fy));
          setVoucherNumber(v.voucher_number || '');
          setPartyAccountId(v.party_account_id || '');
          setPartyName(v.party_name || '');
          setBillingAddress(v.billing_address || '');
          setPlaceOfSupply(v.place_of_supply || activeOrg?.stateName || 'Maharashtra');
          setPurposeOfIssue(v.purpose_of_issue || '01-Sales Return');
          setSourceAccountId(v.source_account_id || '');
          setTargetAccountId(v.target_account_id || '');
          setTransferAmount(v.total_amount ? String(v.total_amount) : '');
          setNotesPreset(v.notes_preset || '');
          setNotesHeading(v.notes_heading || '');
          setNarration(v.narration || '');
          setRoundOff(String(v.round_off || 0));
          setCustomFields(v.customFields || {});

          if (Array.isArray(v.itemLines) && v.itemLines.length > 0) {
            setItemLines(
              v.itemLines.map((il: any) => ({
                itemId: il.item_id || '',
                itemName: il.item_name || '',
                description: il.description || '',
                qty: String(il.qty ?? ''),
                price: String(il.price ?? ''),
                discountPct: String(il.discount_pct ?? '0'),
                gstRate: String(il.gst_rate ?? '18'),
                amount: String(il.amount ?? ''),
              }))
            );
          } else {
            setItemLines([{ itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' }]);
          }

          if (Array.isArray(v.accountLines) && v.accountLines.length > 0) {
            setAccLines(
              v.accountLines.map((al: any) => ({
                accountId: al.account_id || '',
                accountName: al.account_name || '',
                description: al.description || '',
                amount: al.amount ? String(al.amount) : '',
                debit: al.debit ? String(al.debit) : '',
                credit: al.credit ? String(al.credit) : '',
              }))
            );
          } else {
            setAccLines(
              cfg.mode === 'journal'
                ? [
                    { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                    { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                  ]
                : [{ accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' }]
            );
          }
        })
        .catch((err) => notify(err.message || 'Unable to load voucher', 'error'))
        .finally(() => setLoading(false));
    } else {
      setVoucherDate(getFyDefaultDate(fy));
      setPartyAccountId('');
      setPartyName('');
      setBillingAddress('');
      setSourceAccountId('');
      setTargetAccountId('');
      setTransferAmount('');
      setNotesPreset('');
      setNotesHeading('');
      setNarration('');
      setRoundOff('0');
      setItemLines([{ itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' }]);
      setAccLines(
        cfg.mode === 'journal'
          ? [
              { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
              { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
            ]
          : [{ accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' }]
      );
      api
        .get(`/books/${activeOrgId}/vouchers/next-number?type=${encodeURIComponent(cfg.type)}&fy=${encodeURIComponent(fy)}`)
        .then((r) => setVoucherNumber(r.nextNumber || '1'))
        .catch(() => setVoucherNumber('1'));
    }
    return () => setIsDirty(false);
  }, [activeOrgId, fy, cfg.type, cfg.mode, isEdit, voucherId]);

  const markDirty = () => setIsDirty(true);

  const handlePartyChange = (id: string) => {
    markDirty();
    setPartyAccountId(id);
    const acc = accounts.find((a) => a.id === id);
    if (acc) {
      setPartyName(acc.name);
      if (acc.address) setBillingAddress(acc.address);
      if (acc.state_name) setPlaceOfSupply(acc.state_name);
    }
  };

  const updateItemRow = (idx: number, patch: Partial<InvoiceItemRow>) => {
    markDirty();
    setItemLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.qty !== undefined || patch.price !== undefined || patch.discountPct !== undefined) {
          const q = Number(next.qty || 0);
          const p = Number(next.price || 0);
          const d = Number(next.discountPct || 0);
          next.amount = q || p ? (q * p * (1 - d / 100)).toFixed(2) : '';
        }
        return next;
      })
    );
  };

  const selectItemForRow = (idx: number, itemId: string) => {
    const it = items.find((x) => x.id === itemId);
    if (!it) {
      updateItemRow(idx, { itemId: '', itemName: '' });
      return;
    }
    const basePrice = isPurchaseLike ? Number(it.purchase_price || it.sale_price || 0) : Number(it.sale_price || 0);
    const disc = isPurchaseLike ? Number(it.purchase_discount_pct || 0) : Number(it.sale_discount_pct || 0);
    const qty = itemLines[idx]?.qty || '1';
    const amt = Number(qty) * basePrice * (1 - disc / 100);
    updateItemRow(idx, {
      itemId: it.id,
      itemName: it.name,
      description: it.description || '',
      qty,
      price: String(basePrice),
      discountPct: String(disc),
      gstRate: String(it.gst_rate ?? 18),
      amount: amt.toFixed(2),
    });
  };

  const updateAccRow = (idx: number, patch: Partial<AccountRow>) => {
    markDirty();
    setAccLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.accountId !== undefined) {
          const acc = accounts.find((a) => a.id === patch.accountId);
          next.accountName = acc?.name || '';
        }
        return next;
      })
    );
  };

  const itemsTotal = useMemo(
    () => itemLines.reduce((s, r) => s + Number(r.amount || 0), 0),
    [itemLines]
  );
  const accountsTotal = useMemo(
    () => accLines.reduce((s, r) => s + Number(r.amount || 0), 0),
    [accLines]
  );
  const grossAmount = itemsTotal + accountsTotal;
  const totalAmount = grossAmount + Number(roundOff || 0);

  const journalDrTotal = useMemo(
    () => accLines.reduce((s, r) => s + Number(r.debit || 0), 0),
    [accLines]
  );
  const journalCrTotal = useMemo(
    () => accLines.reduce((s, r) => s + Number(r.credit || 0), 0),
    [accLines]
  );

  const saveVoucher = async (action: 'save_new' | 'save_close' | 'save_print' | 'save_duplicate') => {
    setSaveMenuOpen(false);
    setSaving(true);
    try {
      const payload = {
        voucherType: cfg.type,
        financialYear: fy,
        voucherDate,
        voucherNumber: voucherNumber.trim(),
        partyAccountId,
        partyName: partyName.trim(),
        billingAddress,
        placeOfSupply,
        purposeOfIssue: ['credit_note', 'debit_note'].includes(cfg.type) ? purposeOfIssue : '',
        sourceAccountId,
        targetAccountId,
        amount: transferAmount,
        roundOff: Number(roundOff || 0),
        notesPreset,
        notesHeading,
        narration,
        customFields,
        itemLines:
          cfg.mode === 'invoice'
            ? itemLines
                .filter((l) => l.itemId || l.itemName || Number(l.amount || 0) !== 0)
                .map((l) => ({
                  itemId: l.itemId,
                  itemName: l.itemName,
                  description: l.description,
                  qty: Number(l.qty || 0),
                  price: Number(l.price || 0),
                  discountPct: Number(l.discountPct || 0),
                  gstRate: Number(l.gstRate || 0),
                  amount: Number(l.amount || 0),
                }))
            : [],
        accountLines: accLines
          .filter((a) => a.accountId || Number(a.amount || 0) !== 0 || Number(a.debit || 0) !== 0 || Number(a.credit || 0) !== 0)
          .map((a) => ({
            accountId: a.accountId,
            accountName: a.accountName,
            description: a.description,
            amount: Number(a.amount || 0),
            debit: Number(a.debit || 0),
            credit: Number(a.credit || 0),
          })),
      };

      const saved =
        isEdit && voucherId
          ? await api.put(`/books/${activeOrgId}/vouchers/${voucherId}`, payload)
          : await api.post(`/books/${activeOrgId}/vouchers`, payload);

      setIsDirty(false);
      await refreshWorkspace();
      notify(`${cfg.label} saved successfully.`);

      if (action === 'save_print') {
        await downloadAuthenticatedFile(
          `/books/${activeOrgId}/vouchers/${saved.id}/pdf`,
          `${cfg.slug}-${saved.voucher_number || saved.id}.pdf`
        );
        navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/list`);
        return;
      }

      if (action === 'save_duplicate') {
        const dup = await api.post(`/books/${activeOrgId}/vouchers/${saved.id}/duplicate`, {});
        notify(`Duplicated as #${dup.voucher_number}.`);
        navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/edit/${dup.id}`);
        return;
      }

      if (action === 'save_new') {
        navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/add`, { replace: true });
        setPartyAccountId('');
        setPartyName('');
        setBillingAddress('');
        setTransferAmount('');
        setNarration('');
        setRoundOff('0');
        setItemLines([{ itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' }]);
        setAccLines(
          cfg.mode === 'journal'
            ? [
                { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
              ]
            : [{ accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' }]
        );
        const nxt = await api.get(`/books/${activeOrgId}/vouchers/next-number?type=${cfg.type}&fy=${fy}`);
        setVoucherNumber(nxt.nextNumber || '1');
        return;
      }

      navigate(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/list`);
    } catch (err: any) {
      notify(err.message || 'Could not save voucher', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Form Keyboard Shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveVoucher(isEdit ? 'save_close' : 'save_new');
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        saveVoucher('save_close');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        saveVoucher('save_print');
      } else if (e.altKey && e.key === '2') {
        e.preventDefault();
        saveVoucher('save_duplicate');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <LoadingSpinner label={`Loading ${cfg.label}...`} />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigateGuarded(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/list`)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {cfg.label} - {isEdit ? 'Edit' : 'Add'}
          </h1>
        </div>
        {isEdit && voucherId && (
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/books/${activeOrgId}/vouchers/${voucherId}/pdf`,
                `${cfg.slug}-${voucherNumber || voucherId}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-xs font-medium hover:border-blue-500"
          >
            <Printer className="w-3.5 h-3.5 text-blue-600" />
            Download PDF
          </button>
        )}
      </div>

      {/* Main Voucher Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-6 text-xs">
        {/* Date & Header Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-3">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Date*</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={voucherDate}
                onChange={(e) => {
                  markDirty();
                  setVoucherDate(e.target.value);
                }}
                className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
              />
              <span className="text-[11px] font-medium text-slate-400 w-8 shrink-0">{getWeekdayShort(voucherDate)}</span>
            </div>
          </div>

          {['credit_note', 'debit_note'].includes(cfg.type) && (
            <div className="sm:col-span-4">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Select Type*</label>
              <select
                value={purposeOfIssue}
                onChange={(e) => {
                  markDirty();
                  setPurposeOfIssue(e.target.value);
                }}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                {(meta.purposeOfIssueOptions.length
                  ? meta.purposeOfIssueOptions
                  : ['01-Sales Return', '02-Post Sale Discount', '03-Deficiency in services', '04-Correction in Invoice', '07-Others']
                ).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* MODE 1: INVOICE / CREDIT NOTE / DEBIT NOTE / ORDER */}
        {cfg.mode === 'invoice' && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Party Account + Add/Edit Account Trigger */}
              <div className="md:col-span-4 relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">{cfg.partyLabel}</label>
                  <button
                    type="button"
                    onClick={() => setShowPartyHint((v) => !v)}
                    title="Allowed account natures"
                    className="text-slate-400 hover:text-blue-600"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                {showPartyHint && (
                  <div className="mb-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="font-semibold mb-1">You'll only see accounts of these types:</div>
                    <div>1. Cash · 2. Bank · 3. Bank OD/CC · 4. Debtors · 5. Creditors</div>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <select
                    value={partyAccountId}
                    onChange={(e) => handlePartyChange(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">{cfg.partyPlaceholder}</option>
                    {partyEligibleAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.nature})
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowPartyMenu((v) => !v)}
                      className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      title="Account options"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {showPartyMenu && (
                      <div className="absolute right-0 mt-1 w-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 z-30">
                        <button
                          type="button"
                          onClick={() => {
                            setShowPartyMenu(false);
                            openAccountModal({
                              defaultNature: isPurchaseLike ? 'Creditors' : 'Debtors',
                              onCreated: (acc) => handlePartyChange(acc.id),
                            });
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 text-blue-600 font-medium"
                        >
                          Add New Account
                        </button>
                        <button
                          type="button"
                          disabled={!partyAccountId}
                          onClick={() => {
                            setShowPartyMenu(false);
                            const acc = accounts.find((a) => a.id === partyAccountId);
                            if (acc) openAccountModal({ editing: acc });
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          Edit Account
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="md:col-span-4">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{cfg.partyCounterLabel}</label>
                <input
                  value={partyName}
                  onChange={(e) => {
                    markDirty();
                    setPartyName(e.target.value);
                  }}
                  placeholder={`Enter ${cfg.partyCounterLabel.toLowerCase()}`}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                />
              </div>

              <div className="md:col-span-4">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">{cfg.numberLabel}</label>
                  <span className="text-[11px] font-mono-tabular text-slate-400">{voucherNumber.length} / 16</span>
                </div>
                <input
                  value={voucherNumber}
                  maxLength={16}
                  onChange={(e) => {
                    markDirty();
                    setVoucherNumber(e.target.value);
                  }}
                  placeholder="Invoice / Voucher No"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-8">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Billing Address</label>
                <textarea
                  rows={2}
                  value={billingAddress}
                  onChange={(e) => {
                    markDirty();
                    setBillingAddress(e.target.value);
                  }}
                  placeholder="Party billing address"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Place of Supply</label>
                <select
                  value={placeOfSupply}
                  onChange={(e) => {
                    markDirty();
                    setPlaceOfSupply(e.target.value);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  {(meta.states.length ? meta.states : ['Maharashtra', 'Gujarat', 'Delhi', 'Karnataka']).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Dynamic Custom Fields from Settings */}
            {Array.isArray(settings?.customFields) && settings.customFields.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                {settings.customFields.map((cf: any) => (
                  <div key={cf.id || cf.label}>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {cf.label}
                      {cf.required ? '*' : ''}
                    </label>
                    <input
                      value={customFields[cf.label] || ''}
                      onChange={(e) => {
                        markDirty();
                        setCustomFields((prev) => ({ ...prev, [cf.label]: e.target.value }));
                      }}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* ITEMS SECTION */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Items</h3>
                <button
                  type="button"
                  onClick={() => openItemModal()}
                  className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New Item
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2 text-left font-semibold min-w-[180px]">ITEM*</th>
                      <th className="py-2 px-2 text-left font-semibold min-w-[160px]">DESCRIPTION</th>
                      <th className="py-2 px-2 text-right font-semibold w-24">QUANTITY*</th>
                      <th className="py-2 px-2 text-right font-semibold w-28">PRICE*</th>
                      <th className="py-2 px-2 text-right font-semibold w-28">AMOUNT</th>
                      <th className="py-2 pl-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {itemLines.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2">
                          <select
                            value={row.itemId}
                            onChange={(e) => selectItemForRow(idx, e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          >
                            <option value="">Select Item</option>
                            {items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.gst_rate}% GST)
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            value={row.description}
                            onChange={(e) => updateItemRow(idx, { description: e.target.value })}
                            placeholder="Description"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.01"
                            value={row.qty}
                            onChange={(e) => updateItemRow(idx, { qty: e.target.value })}
                            placeholder="0"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.01"
                            value={row.price}
                            onChange={(e) => updateItemRow(idx, { price: e.target.value })}
                            placeholder="0.00"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.01"
                            value={row.amount}
                            onChange={(e) => updateItemRow(idx, { amount: e.target.value })}
                            placeholder="0.00"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-right font-mono-tabular font-semibold"
                          />
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              markDirty();
                              setItemLines((prev) =>
                                prev.length <= 1
                                  ? [{ itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' }]
                                  : prev.filter((_, i) => i !== idx)
                              );
                            }}
                            className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setItemLines((prev) => [
                      ...prev,
                      { itemId: '', itemName: '', description: '', qty: '', price: '', discountPct: '0', gstRate: '18', amount: '' },
                    ])
                  }
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
                <div className="font-semibold text-slate-700 dark:text-slate-200 font-mono-tabular">
                  Total: {fmtAmt(itemsTotal)}
                </div>
              </div>
            </div>

            {/* ACCOUNTS / TAXES SECTION */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Accounts</h3>
                <button
                  type="button"
                  onClick={() => openAccountModal({ defaultNature: 'GST' })}
                  className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add New Account
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2 text-left font-semibold min-w-[200px]">ACCOUNT*</th>
                      <th className="py-2 px-2 text-left font-semibold min-w-[200px]">DESCRIPTION</th>
                      <th className="py-2 px-2 text-right font-semibold w-32">AMOUNT*</th>
                      <th className="py-2 pl-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {accLines.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-2">
                          <select
                            value={row.accountId}
                            onChange={(e) => updateAccRow(idx, { accountId: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          >
                            <option value="">Select Account</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.nature})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            value={row.description}
                            onChange={(e) => updateAccRow(idx, { description: e.target.value })}
                            placeholder="Description (e.g. CGST 9%, Freight)"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            step="0.01"
                            value={row.amount}
                            onChange={(e) => updateAccRow(idx, { amount: e.target.value })}
                            placeholder="0.00"
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                          />
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              markDirty();
                              setAccLines((prev) =>
                                prev.length <= 1
                                  ? [{ accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' }]
                                  : prev.filter((_, i) => i !== idx)
                              );
                            }}
                            className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setAccLines((prev) => [
                      ...prev,
                      { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                    ])
                  }
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
                <div className="font-semibold text-slate-700 dark:text-slate-200 font-mono-tabular">
                  Total: {fmtAmt(accountsTotal)}
                </div>
              </div>
            </div>

            {/* NOTES & TOTALS SUMMARY */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Notes &amp; Narration</h3>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Notes</label>
                  <select
                    value={notesPreset}
                    onChange={(e) => {
                      markDirty();
                      setNotesPreset(e.target.value);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">Select Note</option>
                    <option value="Thank you for your business.">Thank you for your business.</option>
                    <option value="Subject to local jurisdiction.">Subject to local jurisdiction.</option>
                    <option value="Goods once sold will not be taken back.">Goods once sold will not be taken back.</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Notes Heading (optional)</label>
                  <input
                    value={notesHeading}
                    onChange={(e) => {
                      markDirty();
                      setNotesHeading(e.target.value);
                    }}
                    placeholder="Heading shown above notes in PDF"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Narration</label>
                  <textarea
                    rows={2}
                    value={narration}
                    onChange={(e) => {
                      markDirty();
                      setNarration(e.target.value);
                    }}
                    placeholder="Narration is not printed in invoice."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Gross Amount</span>
                  <span className="font-mono-tabular font-semibold">{fmtAmt(grossAmount)}</span>
                </div>
                <div className="flex items-center justify-between text-xs gap-4">
                  <span className="text-slate-500">Round Off</span>
                  <input
                    type="number"
                    step="0.01"
                    value={roundOff}
                    onChange={(e) => {
                      markDirty();
                      setRoundOff(e.target.value);
                    }}
                    className="w-28 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                  />
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">Total Amount</span>
                  <span className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {fmtAmt(totalAmount)}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* MODE 2: RECEIPTS / PAYMENTS */}
        {cfg.mode === 'receipt_payment' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">{cfg.partyLabel}</label>
                  <button
                    type="button"
                    onClick={() => openAccountModal({ defaultNature: 'Bank', onCreated: (a) => setSourceAccountId(a.id) })}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    + Add Account
                  </button>
                </div>
                <select
                  value={sourceAccountId}
                  onChange={(e) => {
                    markDirty();
                    setSourceAccountId(e.target.value);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  <option value="">Select Account</option>
                  {liquidAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.nature})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{cfg.numberLabel}</label>
                <input
                  value={voucherNumber}
                  maxLength={16}
                  onChange={(e) => {
                    markDirty();
                    setVoucherNumber(e.target.value);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {cfg.type === 'receipts' ? 'Received For*' : 'Paid For*'}
                </h3>
                <button
                  type="button"
                  onClick={() => openAccountModal({ defaultNature: cfg.type === 'receipts' ? 'Debtors' : 'Creditors' })}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Add New Account
                </button>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-2 text-left font-semibold">ACCOUNT*</th>
                    <th className="py-2 px-2 text-right font-semibold w-44">
                      {cfg.type === 'receipts' ? 'AMOUNT RECEIVED*' : 'AMOUNT PAID*'}
                    </th>
                    <th className="py-2 pl-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {accLines.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2">
                        <select
                          value={row.accountId}
                          onChange={(e) => updateAccRow(idx, { accountId: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        >
                          <option value="">Select Account</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.nature})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.amount}
                          onChange={(e) => updateAccRow(idx, { amount: e.target.value })}
                          placeholder="0.00"
                          className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                        />
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            markDirty();
                            setAccLines((prev) =>
                              prev.length <= 1
                                ? [{ accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' }]
                                : prev.filter((_, i) => i !== idx)
                            );
                          }}
                          className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setAccLines((prev) => [
                      ...prev,
                      { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                    ])
                  }
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
                <div className="text-sm font-bold font-mono-tabular">Total: {fmtAmt(accountsTotal)}</div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Narration</label>
              <textarea
                rows={2}
                value={narration}
                onChange={(e) => {
                  markDirty();
                  setNarration(e.target.value);
                }}
                placeholder="Enter payment/receipt narration..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
            </div>
          </div>
        )}

        {/* MODE 3: FUND TRANSFER */}
        {cfg.mode === 'fund_transfer' && (
          <div className="space-y-4 max-w-lg">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Transfer From*</label>
              <select
                value={sourceAccountId}
                onChange={(e) => {
                  markDirty();
                  setSourceAccountId(e.target.value);
                }}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="">Select Account</option>
                {liquidAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.nature})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Transfer To*</label>
              <select
                value={targetAccountId}
                onChange={(e) => {
                  markDirty();
                  setTargetAccountId(e.target.value);
                }}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="">Select Account</option>
                {liquidAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.nature})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Amount*</label>
              <input
                type="number"
                step="0.01"
                value={transferAmount}
                onChange={(e) => {
                  markDirty();
                  setTransferAmount(e.target.value);
                }}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Narration</label>
              <textarea
                rows={2}
                value={narration}
                onChange={(e) => {
                  markDirty();
                  setNarration(e.target.value);
                }}
                placeholder="Enter narration..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
            </div>
          </div>
        )}

        {/* MODE 4: JOURNAL ENTRY */}
        {cfg.mode === 'journal' && (
          <div className="space-y-4">
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Entries*</h3>
                <button
                  type="button"
                  onClick={() => openAccountModal()}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  + Add New Account
                </button>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-2 text-left font-semibold">ACCOUNT*</th>
                    <th className="py-2 px-2 text-right font-semibold w-36">DEBIT</th>
                    <th className="py-2 px-2 text-right font-semibold w-36">CREDIT</th>
                    <th className="py-2 pl-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {accLines.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-2">
                        <select
                          value={row.accountId}
                          onChange={(e) => updateAccRow(idx, { accountId: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                        >
                          <option value="">Select Account</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.nature})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.debit}
                          onChange={(e) => updateAccRow(idx, { debit: e.target.value, credit: e.target.value ? '' : row.credit })}
                          placeholder="0.00"
                          className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          value={row.credit}
                          onChange={(e) => updateAccRow(idx, { credit: e.target.value, debit: e.target.value ? '' : row.debit })}
                          placeholder="0.00"
                          className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-right font-mono-tabular"
                        />
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            markDirty();
                            setAccLines((prev) =>
                              prev.length <= 2 ? prev : prev.filter((_, i) => i !== idx)
                            );
                          }}
                          className="p-1.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setAccLines((prev) => [
                      ...prev,
                      { accountId: '', accountName: '', description: '', amount: '', debit: '', credit: '' },
                    ])
                  }
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
                <div className="flex items-center gap-6 font-mono-tabular font-bold">
                  <span>Debit: {fmtAmt(journalDrTotal)}</span>
                  <span>Credit: {fmtAmt(journalCrTotal)}</span>
                  {Math.abs(journalDrTotal - journalCrTotal) > 0.01 && (
                    <span className="text-red-600 text-xs">
                      Diff: {fmtAmt(Math.abs(journalDrTotal - journalCrTotal))}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Narration</label>
              <textarea
                rows={2}
                value={narration}
                onChange={(e) => {
                  markDirty();
                  setNarration(e.target.value);
                }}
                placeholder="Journal voucher narration..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
            </div>
          </div>
        )}

        {/* Action Buttons Row */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
          <div className="relative inline-flex rounded-lg shadow-sm">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveVoucher(isEdit ? 'save_close' : 'save_new')}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-l-lg whitespace-nowrap"
            >
              {saving ? 'Saving...' : isEdit ? 'Save & Close' : 'Save & New'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setSaveMenuOpen((v) => !v)}
              className="px-2.5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-r-lg border-l border-blue-500"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {saveMenuOpen && (
              <div className="absolute right-0 bottom-full mb-1.5 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 z-30">
                <button
                  type="button"
                  onClick={() => saveVoucher('save_new')}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save &amp; New
                </button>
                <button
                  type="button"
                  onClick={() => saveVoucher('save_close')}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save &amp; Close
                </button>
                <button
                  type="button"
                  onClick={() => saveVoucher('save_print')}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save &amp; Print
                </button>
                <button
                  type="button"
                  onClick={() => saveVoucher('save_duplicate')}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save &amp; Duplicate
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigateGuarded(`/pms/books/${activeOrgId}/${fy}/${cfg.slug}/list`)}
            className="px-5 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Form Keyboard Shortcuts Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500">
        <span className="font-semibold text-slate-700 dark:text-slate-300">Keyboard Shortcuts:</span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + S</kbd> Save &amp; New
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + Enter</kbd> Save &amp; Close
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + P</kbd> Save &amp; Print
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + 2</kbd> Save &amp; Duplicate
        </span>
      </div>
    </div>
  );
}
