import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { api, exportToExcel, formatDateDisplay, formatINR } from '../../lib/api';
import { EmptyState, Modal, TableSkeleton, useToast } from '../../components/ui/SharedUI';

interface RegistrationRow {
  firm_id: string;
  firm_name: string;
  firm_type: string;
  city: string;
  gstin: string;
  pan: string;
  owner_user_id: string;
  owner_name: string;
  owner_email: string;
  owner_mobile: string;
  email_verified: boolean;
  password_status: string;
  is_paid: boolean;
  billing_status: string;
  plan_code: string;
  plan_name: string;
  amount_inr: number;
  paid_at: string;
  payment_id: string;
  payment_gateway: string;
  trial_ends_at: string;
  registered_at: string;
  storage_quota_mb: number;
  clients_count: number;
  team_count: number;
  background_verification_activated: boolean;
  auto_verify_background: boolean;
}

export function AccountRegistrationsPage() {
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState({
    totalRegistrations: 0,
    freeTrialCount: 0,
    paidCount: 0,
    totalCollectedInr: 0,
    bgVerifiedFirmsCount: 0,
  });
  const [practiceTypes, setPracticeTypes] = useState<string[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [verifyingPayId, setVerifyingPayId] = useState('');
  const [togglingFirmId, setTogglingFirmId] = useState<string>('');

  const [planFilter, setPlanFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [practiceType, setPracticeType] = useState('all');
  const [search, setSearch] = useState('');

  // Admin password reset modal state
  const [resetTarget, setResetTarget] = useState<RegistrationRow | null>(null);
  const [resetMode, setResetMode] = useState<'direct' | 'otp'>('direct');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetResult, setResetResult] = useState<{ message: string; sandboxResetCode?: string } | null>(null);

  const loadRegistrations = async (opts?: { q?: string; plan?: 'all' | 'free' | 'paid'; type?: string }) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const q = (opts?.q ?? search).trim();
      const p = opts?.plan ?? planFilter;
      const t = opts?.type ?? practiceType;

      const params = new URLSearchParams();
      if (p !== 'all') params.set('plan', p);
      if (t !== 'all') params.set('practiceType', t);
      if (q) params.set('search', q);

      const [res, payRes] = await Promise.all([
        api.get(`/superadmin/registrations?${params.toString()}`),
        api.get('/superadmin/payments/pending').catch(() => []),
      ]);
      setSummary(
        res.summary || {
          totalRegistrations: 0,
          freeTrialCount: 0,
          paidCount: 0,
          totalCollectedInr: 0,
        }
      );
      setPracticeTypes(Array.isArray(res.practiceTypes) ? res.practiceTypes : []);
      setRegistrations(Array.isArray(res.registrations) ? res.registrations : []);
      setPendingPayments(Array.isArray(payRes) ? payRes : []);
    } catch (err: any) {
      const msg = err?.message || 'Unable to load registered workspaces.';
      setErrorMsg(msg);
      notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentDecision = async (txId: string, action: 'approve' | 'reject') => {
    setVerifyingPayId(txId);
    try {
      await api.post(`/superadmin/payments/${encodeURIComponent(txId)}/verify`, { action });
      notify(action === 'approve' ? 'UTR verified and firm plan activated.' : 'UTR submission rejected.');
      await loadRegistrations();
    } catch (err: any) {
      notify(err?.message || 'Unable to update payment status', 'error');
    } finally {
      setVerifyingPayId('');
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadRegistrations();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [planFilter, practiceType, search]);

  const openResetModal = (row: RegistrationRow) => {
    setResetTarget(row);
    setResetMode('direct');
    setNewPassword('');
    setShowPassword(false);
    setResetError('');
    setResetResult(null);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetMode === 'direct' && newPassword.length < 6) {
      setResetError('Enter a new password of at least 6 characters.');
      return;
    }

    setResetBusy(true);
    setResetError('');
    setResetResult(null);
    try {
      const payload =
        resetMode === 'otp' ? { mode: 'otp' } : { mode: 'direct', newPassword };
      const res = await api.post(`/superadmin/users/${resetTarget.owner_user_id}/reset-password`, payload);
      setResetResult({
        message: res.message || 'Password action completed.',
        sandboxResetCode: res.sandboxResetCode,
      });
      notify(res.message || 'Password updated.');
      if (resetMode === 'direct') {
        setNewPassword('');
      }
      loadRegistrations();
    } catch (err: any) {
      const msg = err?.message || 'Unable to reset user password.';
      setResetError(msg);
      notify(msg, 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const toggleBgVerification = async (row: RegistrationRow) => {
    const nextVal = !row.background_verification_activated;
    setTogglingFirmId(row.firm_id);
    try {
      const res = await api.put(`/superadmin/firms/${row.firm_id}/background-verification`, {
        activated: nextVal,
        enableDefaults: nextVal,
      });
      setRegistrations((prev) =>
        prev.map((item) =>
          item.firm_id === row.firm_id
            ? {
                ...item,
                background_verification_activated: nextVal,
                auto_verify_background: nextVal,
              }
            : item
        )
      );
      setSummary((prev) => ({
        ...prev,
        bgVerifiedFirmsCount: Math.max(0, (prev.bgVerifiedFirmsCount || 0) + (nextVal ? 1 : -1)),
      }));
      notify(res.message || `Background verification ${nextVal ? 'activated' : 'disabled'} for ${row.firm_name}.`);
    } catch (err: any) {
      notify(err?.message || 'Unable to update background verification activation.', 'error');
    } finally {
      setTogglingFirmId('');
    }
  };

  const handleExport = () => {
    exportToExcel(
      registrations.map((r) => ({
        OwnerName: r.owner_name,
        OwnerEmail: r.owner_email,
        MobileNo: r.owner_mobile || '',
        PasswordStatus: r.password_status,
        FirmName: r.firm_name,
        PracticeType: r.firm_type,
        City: r.city || '',
        GSTIN: r.gstin || '',
        PaidOrTrial: r.billing_status,
        PlanSelected: r.plan_name,
        BackgroundVerification: r.background_verification_activated ? 'Activated' : 'Off',
        AmountINR: r.amount_inr || 0,
        PaymentDate: r.paid_at ? formatDateDisplay(r.paid_at) : '',
        TrialEndsAt: r.trial_ends_at ? formatDateDisplay(r.trial_ends_at) : '',
        RegisteredDate: r.registered_at ? formatDateDisplay(r.registered_at) : '',
      })),
      'easyfirms-trial-and-paid-signups.xlsx',
      'Registrations'
    );
  };

  const resetFilters = () => {
    setPlanFilter('all');
    setPracticeType('all');
    setSearch('');
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserPlus className="w-6 h-6 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>Trial &amp; Paid Signups</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Dedicated Super Admin ledger of every registered practice owner—tracking contact details, account security, GSTIN, city, free-trial expiry, and paid plan conversions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadRegistrations()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={registrations.length === 0}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Registered Firms</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {summary.totalRegistrations}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">All trial &amp; active practices</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Free Trial Accounts</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
            {summary.freeTrialCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">7-day trial · Unpaid</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Paid Subscriptions</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
            {summary.paidCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Upgraded annual plans</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Collected Subscription Revenue</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-blue-700 dark:text-blue-400">
            {formatINR(summary.totalCollectedInr || 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Settled plan charges</div>
        </div>
      </div>

      {/* Pending Direct UPI UTR Reconciliation Queue */}
      {pendingPayments.filter((p) => p.status === 'Pending Verification').length > 0 && (
        <section className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-2 text-xs">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Pending UPI UTR Approvals ({pendingPayments.filter((p) => p.status === 'Pending Verification').length})
              </span>
            </div>
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              Match incoming bank UTR before activating firm plans
            </span>
          </div>
          <div className="overflow-x-auto bg-white dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Firm &amp; Order ID</th>
                  <th className="px-4 py-2.5 font-semibold">Submitted UTR</th>
                  <th className="px-4 py-2.5 font-semibold">Plan</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Reconciliation Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingPayments
                  .filter((p) => p.status === 'Pending Verification')
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{p.firm_name}</div>
                        <div className="text-[11px] font-mono-tabular text-slate-500">{p.order_id}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular font-semibold text-blue-700 dark:text-blue-400">
                        {p.utr || p.payment_id || '-'}
                      </td>
                      <td className="px-4 py-2.5">{p.plan_code}</td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">
                        {formatINR(p.amount_inr || 0)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={verifyingPayId === p.id}
                            onClick={() => handlePaymentDecision(p.id, 'approve')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-md font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={verifyingPayId === p.id}
                            onClick={() => handlePaymentDecision(p.id, 'reject')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md font-medium"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { key: 'all', label: `All Signups (${summary.totalRegistrations})` },
              { key: 'free', label: `Free Trial (${summary.freeTrialCount})` },
              { key: 'paid', label: `Paid Plans (${summary.paidCount})` },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setPlanFilter(item.key as 'all' | 'free' | 'paid')}
                className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  planFilter === item.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            value={practiceType}
            onChange={(e) => setPracticeType(e.target.value)}
            aria-label="Filter by practice type"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Practice Types</option>
            {practiceTypes.map((pt) => (
              <option key={pt} value={pt}>
                {pt}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search owner, email, mobile, firm, city, GSTIN..."
            className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Error State */}
      {errorMsg && !loading && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => loadRegistrations()}
            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Registrations Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={6} cols={7} />
          </div>
        ) : registrations.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title="No matching firm registrations"
            description="Adjust your Free Trial / Paid filter, Practice Type, or search query to inspect registered firm owners."
            actionLabel={planFilter !== 'all' || practiceType !== 'all' || search ? 'Reset Filters' : undefined}
            onAction={planFilter !== 'all' || practiceType !== 'all' || search ? resetFilters : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Owner &amp; Contact</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Password</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Firm &amp; Practice Type</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">City &amp; GSTIN</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Paid Status &amp; Plan</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Background Verify</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Amount &amp; Date</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {registrations.map((row) => (
                  <tr
                    key={row.firm_id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                  >
                    <td className="px-4 py-3 min-w-[220px]">
                      <div className="font-semibold text-slate-900 dark:text-white">{row.owner_name}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono-tabular mt-0.5">
                        {row.owner_email}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                        Mobile: {row.owner_mobile || 'Not provided'}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Protected</span>
                      </div>
                      <div className="mt-1.5">
                        <button
                          type="button"
                          onClick={() => openResetModal(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                        >
                          <KeyRound className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          Reset Password
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-3 min-w-[200px]">
                      <div className="font-semibold text-slate-900 dark:text-white">{row.firm_name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{row.firm_type}</div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono-tabular mt-0.5">
                        {row.team_count} users · {row.clients_count} clients
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{row.city || '—'}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                        {row.gstin || 'No GSTIN'}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.is_paid ? (
                        <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Paid</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Free Trial (Unpaid)</span>
                        </div>
                      )}
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        Plan: <strong className="font-semibold">{row.plan_name}</strong>
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={row.background_verification_activated}
                          aria-label={`Toggle background verification for ${row.firm_name}`}
                          disabled={togglingFirmId === row.firm_id}
                          onClick={() => toggleBgVerification(row)}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 ${
                            row.background_verification_activated
                              ? 'bg-emerald-600 border-emerald-600'
                              : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                              row.background_verification_activated ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            row.background_verification_activated
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {togglingFirmId === row.firm_id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                          ) : row.background_verification_activated ? (
                            'Activated'
                          ) : (
                            'Off'
                          )}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {row.background_verification_activated ? 'Portal rules unlocked' : 'Locked by default'}
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono-tabular">
                      {row.is_paid ? (
                        <>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {formatINR(row.amount_inr || 0)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {row.paid_at ? `Paid: ${formatDateDisplay(row.paid_at)}` : 'Plan active'}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-slate-400 font-semibold">₹0</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {row.trial_ends_at ? `Ends: ${formatDateDisplay(row.trial_ends_at)}` : '7-day trial'}
                          </div>
                        </>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono-tabular text-slate-600 dark:text-slate-300">
                      {row.registered_at ? formatDateDisplay(row.registered_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Super Admin Password Reset Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Owner Password · ${resetTarget?.owner_name || ''}`}
      >
        {resetTarget && (
          <form onSubmit={handleResetSubmit} className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">{resetTarget.firm_name}</div>
              <div className="text-slate-600 dark:text-slate-300 font-mono-tabular">
                {resetTarget.owner_email}
                {resetTarget.owner_mobile ? ` · ${resetTarget.owner_mobile}` : ''}
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">Reset Method</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetMode('direct');
                    setResetError('');
                    setResetResult(null);
                  }}
                  className={`px-3 py-2 rounded-lg border font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    resetMode === 'direct'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Set New Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMode('otp');
                    setResetError('');
                    setResetResult(null);
                  }}
                  className={`px-3 py-2 rounded-lg border font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    resetMode === 'otp'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Send Reset OTP (Brevo)
                </button>
              </div>
            </div>

            {resetMode === 'direct' ? (
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Password (min 6 characters) *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter temporary password"
                    className="w-full pl-3 pr-9 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Passwords are saved using one-way hashing and immediately sign out existing active sessions for this user.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-slate-700 dark:text-slate-200 flex items-start gap-2">
                <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Generates a fresh 6-digit password-reset OTP (valid 10 minutes) and sends it via Brevo to{' '}
                  <strong className="font-mono-tabular">{resetTarget.owner_email}</strong>.
                </span>
              </div>
            )}

            {resetError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300">
                {resetError}
              </div>
            )}

            {resetResult && (
              <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{resetResult.message}</span>
                </div>
                {resetResult.sandboxResetCode && (
                  <div className="pt-1 text-[11px]">
                    Preview Sandbox OTP:{' '}
                    <strong className="font-mono-tabular text-sm tracking-[0.2em] select-all">
                      {resetResult.sandboxResetCode}
                    </strong>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
              >
                {resetBusy
                  ? 'Processing...'
                  : resetMode === 'direct'
                    ? 'Save New Password'
                    : 'Send Reset OTP'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
