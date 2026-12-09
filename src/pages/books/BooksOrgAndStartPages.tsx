import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  FileText,
  Landmark,
  LayoutDashboard,
  Package,
  Plus,
  Scale,
  Settings,
  ShoppingCart,
  Sparkles,
  Trash2,
  Warehouse,
} from 'lucide-react';
import { api } from '../../lib/api';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';
import { useBooks } from './BooksContext';
import { fmtAmt } from './booksTypes';

export function BooksEntryRedirect() {
  const { organisations, loadingOrgs } = useBooks();

  if (loadingOrgs) {
    return (
      <div className="py-20 flex items-center justify-center">
        <LoadingSpinner label="Opening EASYFIRMS Books..." />
      </div>
    );
  }

  if (organisations.length > 0) {
    const first = organisations[0];
    return <Navigate to={`/pms/books/${first.id}/${first.firstFinancialYear || '2025-26'}/start`} replace />;
  }

  return <Navigate to="/pms/books/add-organisation" replace />;
}

export function CreateOrganisationPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { organisations, meta, refreshOrgs, activeOrgId, fy } = useBooks();

  const [gstRegistered, setGstRegistered] = useState<'yes' | 'no' | ''>('');
  const [gstin, setGstin] = useState('');
  const [gstRegType, setGstRegType] = useState<'Regular' | 'Composition'>('Regular');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [firstFinancialYear, setFirstFinancialYear] = useState<'2026-27' | '2025-26'>('2025-26');
  const [dealsIn, setDealsIn] = useState<'Goods' | 'Services' | 'Both' | ''>('');
  const [pmsClientId, setPmsClientId] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const handleGstinLookup = async (val?: string) => {
    const code = (val ?? gstin).trim().toUpperCase();
    if (code.length !== 15) {
      notify('Enter a 15-character GSTIN to auto-fill details.', 'error');
      return;
    }
    setLookupBusy(true);
    setFormError('');
    try {
      const res = await api.post('/books/gstin-lookup', { gstin: code });
      if (res.stateName) setStateName(res.stateName);
      if (res.gstRegType) setGstRegType(res.gstRegType);
      if (res.name && !name.trim()) setName(res.name);
      if (res.address && !address.trim()) setAddress(res.address);
      if (res.pmsClientId) setPmsClientId(res.pmsClientId);
      notify(`GSTIN validated (${res.stateName}).`);
    } catch (err: any) {
      notify(err.message || 'Invalid GSTIN format', 'error');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleLinkPmsClient = (clientId: string) => {
    setPmsClientId(clientId);
    if (!clientId) return;
    const cli = meta.pmsClients.find((c) => c.id === clientId);
    if (!cli) return;
    if (!name.trim()) setName(cli.name);
    if (!address.trim() && cli.registered_address) setAddress(cli.registered_address);
    if (cli.gstin && cli.gstin.length === 15) {
      setGstRegistered('yes');
      setGstin(cli.gstin.toUpperCase());
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!gstRegistered) {
      setFormError('Please select whether you are Registered in GST.');
      return;
    }
    if (gstRegistered === 'yes' && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase())) {
      setFormError('Enter a valid 15-character GSTIN.');
      return;
    }
    if (!name.trim()) {
      setFormError('Organisation Name is required.');
      return;
    }
    if (!dealsIn) {
      setFormError('Please select what you mainly deal in (Goods, Services, or Both).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.post('/books/organisations', {
        name: name.trim(),
        gstRegistered: gstRegistered === 'yes',
        gstin: gstRegistered === 'yes' ? gstin.trim().toUpperCase() : '',
        gstRegType,
        address: address.trim(),
        stateName,
        firstFinancialYear,
        dealsIn,
        pmsClientId,
      });
      notify('Organisation added successfully.');
      await refreshOrgs();
      navigate(`/pms/books/${created.id}/${created.firstFinancialYear || firstFinancialYear}/start`, { replace: true });
    } catch (err: any) {
      const msg = err.message || 'Unable to create organisation';
      setFormError(msg);
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white text-center mb-6">
          Create an Organisation
        </h1>

        {formError && (
          <div className="mb-5 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-medium">
            <div className="font-semibold">Please solve the issues</div>
            <div>{formError}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 text-xs">
          {/* Optional Link to PMS Client */}
          {meta.pmsClients.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center pb-4 border-b border-slate-100 dark:border-slate-800">
              <label className="sm:col-span-4 font-medium text-slate-600 dark:text-slate-300">
                Link to PMS Client <span className="text-slate-400">(Optional)</span>
              </label>
              <div className="sm:col-span-8">
                <select
                  value={pmsClientId}
                  onChange={(e) => handleLinkPmsClient(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  <option value="">Standalone Organisation (No PMS Client Link)</option>
                  {meta.pmsClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.file_no})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* GST Registration Question */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
            <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200">
              Are you Registered in GST? *
            </label>
            <div className="sm:col-span-8 flex items-center gap-6">
              {(['yes', 'no'] as const).map((choice) => (
                <label key={choice} className="inline-flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="radio"
                    name="gstRegistered"
                    checked={gstRegistered === choice}
                    onChange={() => setGstRegistered(choice)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span className="capitalize font-medium">{choice === 'yes' ? 'Yes' : 'No'}</span>
                </label>
              ))}
            </div>
          </div>

          {gstRegistered !== '' && (
            <>
              {gstRegistered === 'yes' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                    <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200 pt-2">
                      GSTIN *
                    </label>
                    <div className="sm:col-span-8 space-y-1">
                      <div className="flex gap-2 items-center">
                        <input
                          value={gstin}
                          maxLength={15}
                          onChange={(e) => setGstin(e.target.value.toUpperCase())}
                          placeholder="e.g. 27AABCS1429B1Z5"
                          className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/60 font-mono-tabular uppercase"
                        />
                        <button
                          type="button"
                          disabled={lookupBusy}
                          onClick={() => handleGstinLookup()}
                          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:border-blue-500 whitespace-nowrap"
                        >
                          {lookupBusy ? 'Checking...' : 'Fetch GSTIN'}
                        </button>
                        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">{gstin.length} / 15</span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Name, GST registration Type and address will be filled automatically from GSTIN details when available
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
                    <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200">
                      GST Registration Type*
                    </label>
                    <div className="sm:col-span-8 flex items-center gap-6">
                      {(['Regular', 'Composition'] as const).map((t) => (
                        <label key={t} className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="gstRegType"
                            checked={gstRegType === t}
                            onChange={() => setGstRegType(t)}
                            className="accent-blue-600"
                          />
                          <span>{t}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
                <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200">Name*</label>
                <div className="sm:col-span-8">
                  <input
                    value={name}
                    maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Organisation legal or trade name"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200 pt-2">Address</label>
                <div className="sm:col-span-8 flex items-start gap-2">
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Registered office address / city"
                    className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                  <span className="text-[11px] font-mono-tabular text-slate-400 pt-2 shrink-0">{address.length} / 500</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                <div className="sm:col-span-4">
                  <div className="font-medium text-slate-700 dark:text-slate-200">First Financial Year*</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    (From which year you want to start accounting in EASYFIRMS Books)
                  </div>
                </div>
                <div className="sm:col-span-8 space-y-1.5 pt-1">
                  {(['2026-27', '2025-26'] as const).map((fyChoice) => (
                    <label key={fyChoice} className="flex items-center gap-2 cursor-pointer font-mono-tabular">
                      <input
                        type="radio"
                        name="firstFinancialYear"
                        checked={firstFinancialYear === fyChoice}
                        onChange={() => setFirstFinancialYear(fyChoice)}
                        className="accent-blue-600"
                      />
                      <span>{fyChoice}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                <label className="sm:col-span-4 font-medium text-slate-700 dark:text-slate-200 pt-1">
                  You mainly deals in*
                </label>
                <div className="sm:col-span-8 space-y-1.5">
                  {(['Goods', 'Services', 'Both'] as const).map((d) => (
                    <label key={d} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="dealsIn"
                        checked={dealsIn === d}
                        onChange={() => setDealsIn(d)}
                        className="accent-blue-600"
                      />
                      <span>{d}</span>
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="pt-4 flex items-center justify-center gap-3">
            {gstRegistered !== '' && (
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
              >
                {submitting ? 'Creating...' : 'Create Organisation'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (activeOrgId) {
                  navigate(`/pms/books/${activeOrgId}/${fy}/start`);
                } else if (organisations[0]) {
                  navigate(`/pms/books/${organisations[0].id}/${organisations[0].firstFinancialYear || '2025-26'}/start`);
                } else {
                  navigate('/pms/dashboard');
                }
              }}
              className="px-5 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BooksStartPage() {
  const navigate = useNavigate();
  const { activeOrg, activeOrgId, fy } = useBooks();
  const base = `/pms/books/${activeOrgId}/${fy}`;

  const tiles = [
    { label: 'Dashboard', icon: LayoutDashboard, to: `${base}/dashboard` },
    { label: 'New Entry', icon: Plus, to: `${base}/sales/add` },
    { label: 'Entries List', icon: FileText, to: `${base}/sales/list` },
    { label: 'Accounts Balances', icon: Scale, to: `${base}/account/list` },
    { label: 'Items', icon: Package, to: `${base}/items/list` },
    { label: 'Closing Stock', icon: Warehouse, to: `${base}/items/closing-stock` },
    { label: 'Reports', icon: BarChart3, to: `${base}/reports` },
    { label: 'Settings', icon: Settings, to: `${base}/settings/accounts` },
    { label: 'Delete Entries', icon: Trash2, to: `${base}/deleted/sales` },
  ];

  return (
    <div className="max-w-xl mx-auto py-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Start</h1>
          {activeOrg && (
            <p className="text-xs text-slate-500 mt-0.5">
              {activeOrg.name} · FY {fy} {activeOrg.gstin ? `· ${activeOrg.gstin}` : '· Unregistered'}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate('/pms/books/add-organisation')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-xs font-medium hover:border-blue-500 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-blue-600" /> Add Organisation
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 shadow-sm">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.label}
              type="button"
              onClick={() => navigate(t.to)}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100">
                <Icon className="w-4 h-4 text-slate-500" />
                <span>{t.label}</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function BooksDashboardPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { activeOrgId, fy } = useBooks();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeOrgId) return;
    setLoading(true);
    api
      .get(`/books/${activeOrgId}/dashboard?fy=${encodeURIComponent(fy)}`)
      .then(setData)
      .catch((err) => notify(err.message || 'Unable to load dashboard', 'error'))
      .finally(() => setLoading(false));
  }, [activeOrgId, fy, notify]);

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <LoadingSpinner label="Loading Books Dashboard..." />
      </div>
    );
  }

  const base = `/pms/books/${activeOrgId}/${fy}`;

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Dashboard</h1>
          <p className="text-xs text-slate-500">Cash, bank positions &amp; voucher activity for FY {fy}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`${base}/sales/add`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Sales Invoice
          </button>
          <button
            type="button"
            onClick={() => navigate(`${base}/purchases/add`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-xs font-medium hover:border-blue-500 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-600" /> Add Purchase
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Cash & Bank Balance */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center">
              <Landmark className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Cash &amp; Bank Balance</h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 text-left font-semibold">CASH &amp; BANK ACCOUNTS</th>
                  <th className="py-2 text-right font-semibold">BALANCE</th>
                  <th className="py-2 text-right font-semibold">LAST ENTRY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.cashBankBalances || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-400">
                      No Cash or Bank ledgers yet.
                    </td>
                  </tr>
                ) : (
                  (data?.cashBankBalances || []).map((row: any) => (
                    <tr key={row.accountId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 font-medium text-slate-800 dark:text-slate-100">{row.name}</td>
                      <td className="py-2.5 text-right font-mono-tabular font-semibold">
                        {fmtAmt(row.balance)} <span className="text-[10px] text-slate-400">{row.balanceType}</span>
                      </td>
                      <td className="py-2.5 text-right text-[11px] text-slate-500 truncate max-w-[130px]">{row.lastEntry}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: 4 KPI Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between min-h-[155px]">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Last Sales Invoice Entered</div>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
            </div>
            {data?.lastSalesInvoice ? (
              <div className="space-y-1">
                <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
                  Rs. {fmtAmt(data.lastSalesInvoice.total_amount)}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  #{data.lastSalesInvoice.voucher_number || '-'} · {data.lastSalesInvoice.party_name} · {data.lastSalesInvoice.voucher_date}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400">No Sales Invoice Entered in Selected Year</div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between min-h-[155px]">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Last Purchase Bill Entered</div>
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
                <ShoppingCart className="w-4 h-4" />
              </div>
            </div>
            {data?.lastPurchaseBill ? (
              <div className="space-y-1">
                <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
                  Rs. {fmtAmt(data.lastPurchaseBill.total_amount)}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  #{data.lastPurchaseBill.voucher_number || '-'} · {data.lastPurchaseBill.party_name} · {data.lastPurchaseBill.voucher_date}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400">No Purchase Bill Entered in Selected Year</div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between min-h-[155px]">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Sales Invoices Count</div>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
            </div>
            {Number(data?.salesInvoicesCount || 0) > 0 ? (
              <div className="space-y-1">
                <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {data.salesInvoicesCount}
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular">
                  Total Turnover: Rs. {fmtAmt(data.salesInvoicesTotal || 0)}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400">No Sales Invoices Entered in Selected Year</div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between min-h-[155px]">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Purchase Bill Count</div>
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            {Number(data?.purchaseBillsCount || 0) > 0 ? (
              <div className="space-y-1">
                <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {data.purchaseBillsCount}
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular">
                  Total Purchases: Rs. {fmtAmt(data.purchaseBillsTotal || 0)}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400">No Purchase Bill Entered in Selected Year</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
