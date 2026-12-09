import React, { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';

interface EmployeeDraft {
  id: string;
  name: string;
  designation: string;
  showContact: boolean;
  email: string;
  mobile: string;
}

const DESIGNATION_SUGGESTIONS = [
  'Partner',
  'Senior Manager',
  'Audit Manager',
  'Tax Manager',
  'Senior Associate',
  'Article Assistant',
  'GST Executive',
  'Accounts Executive',
  'Company Secretary',
  'Office Coordinator',
];

function getSafeInternalRedirect(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) return null;
  return trimmed;
}

function createDraftRow(): EmployeeDraft {
  const randHex = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
  return {
    id: `${Date.now()}_${randHex}`,
    name: '',
    designation: '',
    showContact: false,
    email: '',
    mobile: '',
  };
}

export default function OnboardingEmployeesPage() {
  const { user, firm, isSuperAdmin, loading: authLoading, refreshMe, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = getSafeInternalRedirect(searchParams.get('redirect'));

  const [rows, setRows] = useState<EmployeeDraft[]>([createDraftRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-slate-950">
        <LoadingSpinner label="Loading firm workspace..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const onboardingDone =
    isSuperAdmin ||
    !firm ||
    firm.onboarding?.staffSetupCompleted === true ||
    firm.onboarding?.staffAdded === true;

  if (onboardingDone) {
    return <Navigate to={redirectTarget || '/pms/dashboard'} replace />;
  }

  const addRow = () => {
    setRows((prev) => [...prev, createDraftRow()]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const updateRow = (id: string, patch: Partial<EmployeeDraft>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleSaveEmployees = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = rows.map((r) => ({
      name: r.name.trim(),
      designation: r.designation.trim(),
      email: r.email.trim(),
      mobile: r.mobile.trim(),
    }));

    const incomplete = cleaned.some((r) => !r.name || !r.designation);
    if (incomplete) {
      notify('Enter both Name and Designation for each employee, or click Skip for now.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/onboarding/employees', { employees: cleaned });
      await refreshMe();
      notify(`Added ${res.createdCount || cleaned.length} employee${cleaned.length === 1 ? '' : 's'} to ${firm?.name || 'your firm'}.`);
      navigate(redirectTarget || '/pms/dashboard', { replace: true });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save employees', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkipForNow = async () => {
    setSkipping(true);
    try {
      await api.post('/onboarding/employees', { skip: true });
      await refreshMe();
      notify('Skipped employee setup for now. You can add staff anytime from Settings → Users.');
      navigate(redirectTarget || '/pms/dashboard', { replace: true });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to skip step', 'error');
    } finally {
      setSkipping(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-slate-950 flex flex-col justify-center items-center px-4 py-10">
      <div className="mb-6">
        <BrandLogo variant="auth" />
      </div>

      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm">
        {/* Progress indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Firm Created
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Email Verified
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-semibold">
              <Users className="w-4 h-4" /> Add Employees
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Before Dashboard
          </span>
        </div>

        <div className="flex items-start gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Add employees to {firm?.name || 'your firm'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Add your CA partners, managers, articles, or staff with their name and designation before opening your workspace. You can also skip for now and add team members later.
            </p>
          </div>
        </div>

        <datalist id="ca-designation-options">
          {DESIGNATION_SUGGESTIONS.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        <form onSubmit={handleSaveEmployees} className="space-y-4">
          <div className="space-y-3">
            {rows.map((row, idx) => (
              <div
                key={row.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Employee #{idx + 1}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => updateRow(row.id, { showContact: !row.showContact })}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      {row.showContact ? 'Hide email / mobile' : '+ Optional email & mobile'}
                    </button>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700 font-medium"
                        aria-label={`Remove employee ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Employee Name *
                    </label>
                    <input
                      required
                      value={row.name}
                      onChange={(e) => updateRow(row.id, { name: e.target.value })}
                      placeholder="e.g. Rohan Mehta"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Designation *
                    </label>
                    <input
                      required
                      list="ca-designation-options"
                      value={row.designation}
                      onChange={(e) => updateRow(row.id, { designation: e.target.value })}
                      placeholder="e.g. Article Assistant, Audit Manager"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {row.showContact && (
                  <div className="grid sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Work Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={row.email}
                        onChange={(e) => updateRow(row.id, { email: e.target.value })}
                        placeholder="rohan@firm.in"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Mobile Number (Optional)
                      </label>
                      <input
                        value={row.mobile}
                        onChange={(e) => updateRow(row.id, { mobile: e.target.value })}
                        placeholder="9820011223"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono-tabular"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-400 border border-dashed border-blue-300 dark:border-blue-800 rounded-lg hover:bg-blue-50/60 dark:hover:bg-blue-950/30 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Another Employee
          </button>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              type="button"
              disabled={submitting || skipping}
              onClick={handleSkipForNow}
              className="px-5 py-2.5 text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {skipping ? 'Skipping...' : 'Skip for now'}
            </button>
            <button
              type="submit"
              disabled={submitting || skipping}
              className="px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
            >
              {submitting ? 'Saving Employees...' : 'Save Employees & Open Dashboard'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span>Signed in as {user.full_name} ({user.email})</span>
          <button
            type="button"
            onClick={() => logout()}
            className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
