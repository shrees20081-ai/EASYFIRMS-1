import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, downloadAuthenticatedFile, formatDateDisplay, formatINR, getApiOrigin } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';

export function SettingsCustomFieldsPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', usedOn: 'Clients', fieldType: 'Short text', description: '' });

  const load = () => api.get('/settings').then((d) => setRows(d.customFields || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/custom-fields', form);
      notify('Custom field created.');
      setForm({ name: '', usedOn: 'Clients', fieldType: 'Short text', description: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await api.del(`/custom-fields/${id}`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Custom Fields</h1>
        <p className="text-xs text-slate-500 mt-0.5">Add firm-specific metadata attributes on Client and Task profiles</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Field Name (e.g. Tally Serial)"
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <select
          value={form.usedOn}
          onChange={(e) => setForm({ ...form, usedOn: e.target.value })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        >
          <option value="Clients" className="text-slate-900">Clients</option>
          <option value="Tasks" className="text-slate-900">Tasks</option>
        </select>
        <select
          value={form.fieldType}
          onChange={(e) => setForm({ ...form, fieldType: e.target.value })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        >
          <option value="Short text" className="text-slate-900">Short text</option>
          <option value="Number" className="text-slate-900">Number</option>
          <option value="Date" className="text-slate-900">Date</option>
        </select>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Field</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 flex items-center justify-between">
            <div>
              <span className="font-semibold">{r.name}</span>
              <span className="text-slate-500 ml-2">
                {r.used_on} · {r.field_type}
              </span>
            </div>
            <button onClick={() => remove(r.id)} className="text-slate-400 hover:text-red-600 p-1">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsGroupsPage() {
  const { notify } = useToast();
  const [groups, setGroups] = useState<any[]>([]);
  const [names, setNames] = useState('');

  const load = () => api.get('/settings').then((d) => setGroups(d.groups || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/groups', { names });
      notify('Client group(s) created.');
      setNames('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Client Groups</h1>
        <p className="text-xs text-slate-500 mt-0.5">Group family businesses, MSMEs, or audit retainers (one per line to bulk add)</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <textarea
          required
          rows={3}
          value={names}
          onChange={(e) => setNames(e.target.value)}
          placeholder="Enter group names (one per line)..."
          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Create Groups</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {groups.map((g) => (
          <div key={g.id} className="px-4 py-3 flex items-center justify-between">
            <div>
              <span className="font-semibold">{g.name}</span>
              <span className="ml-2 text-slate-500 font-mono-tabular">({g.clients_count || 0} clients)</span>
            </div>
            <button
              onClick={async () => {
                try {
                  await api.del(`/groups/${g.id}`);
                  load();
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
              className="text-slate-400 hover:text-red-600 p-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsRecurringTasksPage() {
  const { notify } = useToast();
  const [types, setTypes] = useState<any[]>([]);
  const load = () =>
    api
      .get('/tasks/types')
      .then((rows) => setTypes(rows.filter((r: any) => r.frequency !== 'One Time')))
      .catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const toggle = async (tt: any) => {
    try {
      await api.put(`/tasks/types/${tt.id}`, { is_active: !tt.is_active });
      notify(`${tt.name} ${tt.is_active ? 'paused' : 'activated'}.`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Recurring Compliance Schedules</h1>
        <p className="text-xs text-slate-500 mt-0.5">Control which monthly, quarterly, and annual statutory tasks auto-generate</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="px-4 py-3">Task Type</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Frequency</th>
              <th className="px-4 py-3">Due Day</th>
              <th className="px-4 py-3 text-right">Auto Schedule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {types.map((tt) => (
              <tr key={tt.id}>
                <td className="px-4 py-3 font-medium">{tt.name}</td>
                <td className="px-4 py-3">{tt.category_name}</td>
                <td className="px-4 py-3">{tt.frequency}</td>
                <td className="px-4 py-3 font-mono-tabular">Day {tt.due_day}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => toggle(tt)}
                    className={`px-3 py-1 rounded border font-medium ${
                      tt.is_active ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-slate-200 text-slate-400'
                    }`}
                  >
                    {tt.is_active ? 'Active' : 'Paused'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsStatusesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', color: '#2563EB', appliesTo: 'All tasks', description: '' });
  const load = () => api.get('/settings').then((d) => setRows(d.statuses || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/statuses', form);
      notify('Custom task status added.');
      setForm({ name: '', color: '#2563EB', appliesTo: 'All tasks', description: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Task Workflow Statuses</h1>
        <p className="text-xs text-slate-500 mt-0.5">Define custom filing statuses beyond Pending, In Progress, Review, and Completed</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap gap-3 text-xs">
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Status Name (e.g. Waiting for Client OTP)"
          className="flex-1 min-w-[220px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          type="color"
          value={form.color}
          onChange={(e) => setForm({ ...form, color: e.target.value })}
          className="w-12 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Status</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full" style={{ backgroundColor: r.color || '#2563EB' }} />
              <span className="font-semibold">{r.name}</span>
              <span className="text-slate-400">{r.is_system ? 'System' : 'Custom'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsTasksPage() {
  const { user, firm, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [settings, setSettings] = useState<any>({});
  const [portalStats, setPortalStats] = useState<{ verifying: number; verified: number; missingCredentials: number; failed: number }>({
    verifying: 0,
    verified: 0,
    missingCredentials: 0,
    failed: 0,
  });
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [catFilter, setCatFilter] = useState('All');
  const [rechecking, setRechecking] = useState(false);
  const [contactAdminOpen, setContactAdminOpen] = useState(false);
  const [requestedSettingLabel, setRequestedSettingLabel] = useState('');
  const [supportConfig, setSupportConfig] = useState<{ whatsappPhoneNumber: string; displayPhone: string }>({
    whatsappPhoneNumber: '919823994723',
    displayPhone: '+91 98239 94723',
  });

  const isBgActivated = Boolean(settings.background_verification_activated);

  const load = async () => {
    try {
      const [st, tts, sup] = await Promise.all([
        api.get('/settings'),
        api.get('/tasks/types'),
        api.get('/public/support-config').catch(() => null),
      ]);
      setSettings(st.settings || {});
      if (st.portalVerificationStats) setPortalStats(st.portalVerificationStats);
      setTaskTypes(tts || []);
      if (sup?.whatsappPhoneNumber) {
        setSupportConfig({
          whatsappPhoneNumber: sup.whatsappPhoneNumber,
          displayPhone: sup.displayPhone || '+91 98239 94723',
        });
      }
    } catch (err: any) {
      notify(err?.message || 'Failed to load task settings', 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openContactAdminPopup = (settingLabel: string) => {
    setRequestedSettingLabel(settingLabel);
    setContactAdminOpen(true);
  };

  const save = async (patch: any, settingLabel?: string) => {
    const enablingVerificationRule = Boolean(
      patch.verify_itr ||
        patch.verify_tds ||
        patch.verify_gst ||
        patch.auto_verify_background ||
        patch.auto_revert_unverified
    );
    if (enablingVerificationRule && !isBgActivated) {
      openContactAdminPopup(settingLabel || 'Background Verification');
      return;
    }

    const prev = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      await api.put('/settings', patch);
      notify('Portal verification rules saved.');
    } catch (err: any) {
      setSettings(prev);
      if (err?.code === 'ADMIN_ACTIVATION_REQUIRED' || String(err?.message || '').toLowerCase().includes('contact admin')) {
        openContactAdminPopup(settingLabel || 'Background Verification');
      } else {
        notify(err?.message || 'Failed to save setting', 'error');
      }
    }
  };

  const runRecheckNow = async () => {
    if (!isBgActivated) {
      openContactAdminPopup('Background Re-Check Engine');
      return;
    }
    setRechecking(true);
    try {
      const res = await api.post('/settings/portal-recheck', {});
      notify(
        res.checked > 0
          ? `Background portal verification queued for ${res.checked} task(s).`
          : 'No unverified or failed GST / ITR tasks pending re-check.'
      );
      await load();
    } catch (err: any) {
      if (err?.code === 'ADMIN_ACTIVATION_REQUIRED' || String(err?.message || '').toLowerCase().includes('contact admin')) {
        openContactAdminPopup('Background Re-Check Engine');
      } else {
        notify(err?.message || 'Unable to trigger background re-check', 'error');
      }
    } finally {
      setRechecking(false);
    }
  };

  const toggleTaskTypeVerify = async (tt: any) => {
    const nextVal = !tt.require_portal_verification;
    if (nextVal && !isBgActivated) {
      openContactAdminPopup(`${tt.name} Portal Verification`);
      return;
    }
    setTaskTypes((prev) =>
      prev.map((row) => (row.id === tt.id ? { ...row, require_portal_verification: nextVal ? 1 : 0 } : row))
    );
    try {
      await api.put(`/tasks/types/${tt.id}`, { require_portal_verification: nextVal });
      notify(`${tt.name}: portal verification ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err: any) {
      setTaskTypes((prev) =>
        prev.map((row) => (row.id === tt.id ? { ...row, require_portal_verification: tt.require_portal_verification } : row))
      );
      if (err?.code === 'ADMIN_ACTIVATION_REQUIRED' || String(err?.message || '').toLowerCase().includes('contact admin')) {
        openContactAdminPopup(`${tt.name} Portal Verification`);
      } else {
        notify(err?.message || 'Failed to update task rule', 'error');
      }
    }
  };

  const visibleTypes = taskTypes.filter(
    (tt) => catFilter === 'All' || tt.category_name === catFilter
  );

  const firmDisplayName = firm?.name || 'My Practice';
  const accountEmail = user?.email || '';
  const whatsappMessage = encodeURIComponent(
    `Hello Admin, please activate Background Verification from the EASYFIRMS portal for firm "${firmDisplayName}" (${accountEmail || 'workspace account'}).`
  );
  const whatsappHref = `https://wa.me/${supportConfig.whatsappPhoneNumber}?text=${whatsappMessage}`;
  const mailSubject = encodeURIComponent(`Activate Background Verification — ${firmDisplayName}`);
  const mailBody = encodeURIComponent(
    `Hello EASYFIRMS Admin,\n\nPlease activate Background Portal Verification from the admin portal for our workspace:\n\nFirm: ${firmDisplayName}\nUser Email: ${accountEmail}\nRequested Setting: ${requestedSettingLabel || 'Background Verification'}\n\nThank you.`
  );
  const mailHref = `mailto:admin@easyfirms.in?subject=${mailSubject}&body=${mailBody}`;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Task &amp; Portal Verification Rules</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Automatically verify GST, Income Tax (ITR), TDS, and MCA returns in the background using saved client credentials when tasks are marked Completed.
        </p>
      </div>

      {/* Background Auto-Verification Engine Rules */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <span>Background Auto-Verification Engine</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              {isBgActivated ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Activated by Admin
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <Lock className="w-3.5 h-3.5" />
                  Admin Activation Required
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular flex flex-wrap items-center gap-2">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">{portalStats.verified} Verified</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-600 dark:text-amber-400 font-medium">{portalStats.verifying} Verifying</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-600 dark:text-red-400 font-medium">
                {portalStats.missingCredentials} Missing Logins
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-red-600 dark:text-red-400 font-medium">{portalStats.failed} Failed</span>
            </div>
          </div>
          <button
            type="button"
            onClick={runRecheckNow}
            disabled={rechecking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {rechecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Run Background Re-Check Now
          </button>
        </div>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isBgActivated && Boolean(settings.auto_verify_background)}
            onChange={(e) => {
              if (!isBgActivated) {
                e.preventDefault();
                openContactAdminPopup('Automatic Background Verification');
                return;
              }
              save({ auto_verify_background: e.target.checked }, 'Automatic Background Verification');
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">
              Automatically verify in background when task is marked Completed
            </div>
            <div className="text-slate-500">
              Completes GST &amp; ITR tasks immediately without blocking dialogs, checks saved client GST/PAN/portal passwords, and verifies live filing status directly via any connected Chrome Extension device.
            </div>
          </div>
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isBgActivated && Boolean(settings.auto_revert_unverified)}
            onChange={(e) => {
              if (!isBgActivated) {
                e.preventDefault();
                openContactAdminPopup('Auto-Revert Unverified Tasks');
                return;
              }
              save({ auto_revert_unverified: e.target.checked }, 'Auto-Revert Unverified Tasks');
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">
              Auto-revert task to Pending on verification failure or missing credentials
            </div>
            <div className="text-slate-500">
              If saved GST/PAN portal passwords are missing in Client Details or portal verification fails, flags the task and reverts its status back to Pending automatically.
            </div>
          </div>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">Background Re-Check Schedule</div>
            <div className="text-slate-500">
              Automatically re-queues Pending/Missing Credentials tasks after client logins or ITR-V/GST receipts are updated.
            </div>
          </div>
          <select
            value={Number(settings.auto_recheck_interval_mins ?? 30)}
            disabled={!isBgActivated}
            onChange={(e) => save({ auto_recheck_interval_mins: Number(e.target.value) })}
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-medium disabled:opacity-50"
          >
            <option value={15}>Every 15 minutes</option>
            <option value={30}>Every 30 minutes</option>
            <option value={60}>Every 1 hour</option>
            <option value={360}>Every 6 hours</option>
            <option value={0}>Manual Re-Check Only</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Category-Wide Rules</div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isBgActivated && Boolean(settings.verify_gst)}
            onChange={(e) => {
              if (!isBgActivated) {
                e.preventDefault();
                openContactAdminPopup('Verify GST Portal Filings');
                return;
              }
              save({ verify_gst: e.target.checked }, 'Verify GST Portal Filings');
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold">Verify GST Portal filings using saved GSTIN, Username &amp; Password</div>
            <div className="text-slate-500">
              Automatically queues saved Client Logins through connected Chrome Extension devices (or verifies uploaded GST ARN receipts) when GST returns are marked Completed.
            </div>
          </div>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isBgActivated && Boolean(settings.verify_itr)}
            onChange={(e) => {
              if (!isBgActivated) {
                e.preventDefault();
                openContactAdminPopup('Verify Income Tax (ITR) Filings');
                return;
              }
              save({ verify_itr: e.target.checked }, 'Verify Income Tax (ITR) Filings');
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold">Verify Income Tax (ITR) filings using saved PAN &amp; IT Portal Password</div>
            <div className="text-slate-500">
              Checks client PAN + saved Income Tax portal password via connected Chrome Extension (or archived ITR-V proofs) automatically on ITR completion.
            </div>
          </div>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isBgActivated && Boolean(settings.verify_tds)}
            onChange={(e) => {
              if (!isBgActivated) {
                e.preventDefault();
                openContactAdminPopup('Verify TRACES / TDS & TCS Returns');
                return;
              }
              save({ verify_tds: e.target.checked }, 'Verify TRACES / TDS & TCS Returns');
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold">Verify TRACES / Portal filings for TDS &amp; TCS returns</div>
            <div className="text-slate-500">Checks 24Q / 26Q / 27Q / 27EQ tasks against saved TRACES credentials on completion.</div>
          </div>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.use_subcategory)}
            onChange={(e) => save({ use_subcategory: e.target.checked })}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold">Enable Task Subcategories</div>
            <div className="text-slate-500">Show granular sub-classifications in Task Add &amp; Bulk Compliance Generator.</div>
          </div>
        </label>
      </div>

      {/* Per-Task-Type Toggle Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-sm text-slate-900 dark:text-white">Per-Task-Type Portal Verification</div>
            <div className="text-[11px] text-slate-500">
              Enable individual return types across GST, Income Tax, MCA, or Other even if category-wide rules are off.
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {['All', 'GST', 'Income Tax', 'MCA', 'Other'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap shrink-0 ${
                  catFilter === cat
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <table className="w-full text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-2.5">Task Type</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5">Portal Target</th>
              <th className="px-4 py-2.5 text-right">Verify on Complete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleTypes.map((tt) => {
              const inherited =
                isBgActivated &&
                ((tt.portal_kind === 'gst' && settings.verify_gst) ||
                  (tt.portal_kind === 'income_tax' && settings.verify_itr) ||
                  (tt.portal_kind === 'tds' && settings.verify_tds));
              const enabled = isBgActivated && (Boolean(tt.require_portal_verification) || Boolean(inherited));
              return (
                <tr key={tt.id}>
                  <td className="px-4 py-2.5 font-medium">{tt.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{tt.category_name}</td>
                  <td className="px-4 py-2.5">
                    {tt.portal_kind === 'gst'
                      ? 'GST Portal'
                      : tt.portal_kind === 'income_tax'
                        ? 'Income Tax (PAN)'
                        : tt.portal_kind === 'tds'
                          ? 'IT / TRACES'
                          : tt.portal_kind === 'mca'
                            ? 'MCA V3 Portal'
                            : 'e-File / Compliance Portal'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleTaskTypeVerify(tt)}
                      className={`px-3 py-1 rounded border font-medium whitespace-nowrap shrink-0 ${
                        enabled
                          ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {isBgActivated && tt.require_portal_verification
                        ? 'Enabled'
                        : inherited
                          ? 'Enabled (Category Rule)'
                          : 'Off'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Contact Admin Activation Modal */}
      <Modal
        open={contactAdminOpen}
        onClose={() => setContactAdminOpen(false)}
        title="Contact Admin to Activate Background Verifications"
        subtitle="Portal activation required before enabling verification rules"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Background verification is off by default
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Please contact the EASYFIRMS Admin to activate background verifications from the portal for your practice before enabling{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {requestedSettingLabel || 'portal verification rules'}
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Workspace: {firmDisplayName}</span>
            {accountEmail && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{accountEmail}</span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>WhatsApp Admin</span>
            </a>
            <a
              href={mailHref}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>Email Admin</span>
            </a>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            WhatsApp: <span className="font-mono-tabular">{supportConfig.displayPhone}</span>
            <span aria-hidden="true"> · </span>
            Email: <span className="font-mono-tabular">admin@easyfirms.in</span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {isSuperAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setContactAdminOpen(false);
                  navigate('/superadmin/registrations');
                }}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Open Registrations Portal
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setContactAdminOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SettingsTagsPage() {
  const { notify } = useToast();
  const [tags, setTags] = useState<any[]>([]);
  const [names, setNames] = useState('');
  const load = () => api.get('/settings').then((d) => setTags(d.tags || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/tags', { names });
      notify('Tags added.');
      setNames('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Practice Tags</h1>
        <p className="text-xs text-slate-500 mt-0.5">Add priority or service tags used across tasks and clients</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <textarea
          required
          rows={2}
          value={names}
          onChange={(e) => setNames(e.target.value)}
          placeholder="One tag per line (e.g. Priority, Audit Client, NRI)..."
          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Tags</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap gap-2 text-xs">
        {tags.map((t) => (
          <span key={t.id} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium">
            {t.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SettingsChecklistsPage() {
  const { notify } = useToast();
  const [templates, setTemplates] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [itemsText, setItemsText] = useState('');

  const load = () => api.get('/settings').then((d) => setTemplates(d.checklistTemplates || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = itemsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await api.post('/checklists/templates', { name, items });
      notify('Checklist template saved.');
      setName('');
      setItemsText('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Checklist Templates</h1>
        <p className="text-xs text-slate-500 mt-0.5">Standardize quality review steps attached automatically to statutory filings</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Checklist Name (e.g. Statutory Tax Audit Review)"
          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <textarea
          required
          rows={3}
          value={itemsText}
          onChange={(e) => setItemsText(e.target.value)}
          placeholder="Checklist steps (one per line)..."
          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Save Checklist Template</button>
      </form>
      <div className="space-y-3">
        {templates.map((tpl) => {
          let items: string[] = [];
          try {
            items = JSON.parse(tpl.items_json || '[]');
          } catch {
            items = [];
          }
          return (
            <div key={tpl.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs">
              <div className="font-semibold text-sm">{tpl.name}</div>
              <ul className="mt-2 list-disc list-inside text-slate-600 dark:text-slate-300 space-y-0.5">
                {items.map((it: string, i: number) => (
                  <li key={i}>{it}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsUsersPage() {
  const { notify } = useToast();
  const [users, setUsers] = useState<any[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [permModalUser, setPermModalUser] = useState<any | null>(null);
  const [inviteForm, setInviteForm] = useState({ fullName: '', designation: '', email: '', mobile: '', role: 'Employee', password: '' });

  const load = () => api.get('/users').then(setUsers).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/users', inviteForm);
      notify('Team member invited and added to firm.');
      setInviteOpen(false);
      setInviteForm({ fullName: '', designation: '', email: '', mobile: '', role: 'Employee', password: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const savePermissions = async () => {
    if (!permModalUser) return;
    try {
      await api.put(`/users/${permModalUser.id}`, {
        role: permModalUser.role,
        designation: permModalUser.designation || '',
        permissions: permModalUser.permissions,
      });
      notify(`Updated RBAC permissions for ${permModalUser.full_name}.`);
      setPermModalUser(null);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const togglePerm = (module: string, action: string) => {
    setPermModalUser((prev: any) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [module]: {
          ...(prev.permissions?.[module] || {}),
          [action]: !prev.permissions?.[module]?.[action],
        },
      },
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Team Users & Role Permissions (RBAC)</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage partners, managers, articles, designations, and granular permission flags</p>
        </div>
        <button
          onClick={() => setInviteOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" /> Invite Team Member
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Email & Mobile</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Permissions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u) => {
              const isPlaceholderEmail = String(u.email || '').endsWith('@staff.easyfirms.local');
              return (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-semibold">{u.full_name}</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{u.designation || '—'}</td>
                  <td className="px-4 py-3">
                    <div className={isPlaceholderEmail ? 'text-slate-400 italic' : ''}>
                      {isPlaceholderEmail ? 'No login email set' : u.email}
                    </div>
                    <div className="font-mono-tabular text-slate-500">{u.mobile || '-'}</div>
                  </td>
                  <td className="px-4 py-3">{u.role}</td>
                  <td className="px-4 py-3"><StatusText status={u.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setPermModalUser(JSON.parse(JSON.stringify(u)))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Shield className="w-3 h-3" /> Edit RBAC
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Firm Team Member">
        <form onSubmit={invite} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Full Name *</label>
              <input
                required
                value={inviteForm.fullName}
                onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
                placeholder="e.g. Rohan Mehta"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Designation</label>
              <input
                value={inviteForm.designation}
                onChange={(e) => setInviteForm({ ...inviteForm, designation: e.target.value })}
                placeholder="e.g. Article Assistant"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Work Email *</label>
            <input
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Role</label>
              <select
                value={inviteForm.role}
                onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Employee" className="text-slate-900">Employee / Article</option>
                <option value="Manager" className="text-slate-900">Manager</option>
                <option value="Admin" className="text-slate-900">Partner / Admin</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Initial Password</label>
              <input
                type="password"
                value={inviteForm.password}
                onChange={(e) => setInviteForm({ ...inviteForm, password: e.target.value })}
                placeholder="Default: Welcome@123"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add User</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(permModalUser)} onClose={() => setPermModalUser(null)} title={`RBAC Matrix · ${permModalUser?.full_name || ''}`} maxWidth="max-w-3xl">
        {permModalUser && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Firm Role</label>
                <select
                  value={permModalUser.role}
                  onChange={(e) => setPermModalUser({ ...permModalUser, role: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                >
                  <option value="Employee" className="text-slate-900">Employee</option>
                  <option value="Manager" className="text-slate-900">Manager</option>
                  <option value="Admin" className="text-slate-900">Admin</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Designation</label>
                <input
                  value={permModalUser.designation || ''}
                  onChange={(e) => setPermModalUser({ ...permModalUser, designation: e.target.value })}
                  placeholder="e.g. Article Assistant, Audit Manager"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
            </div>
            <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              {[
                { mod: 'tasks', actions: ['view', 'create', 'edit', 'delete', 'export', 'verify'] },
                { mod: 'clients', actions: ['view', 'create', 'edit', 'delete', 'export', 'revealLogins'] },
                { mod: 'finance', actions: ['view', 'create', 'edit', 'delete', 'export', 'verify'] },
                { mod: 'reports', actions: ['view', 'export'] },
                { mod: 'settings', actions: ['manage'] },
              ].map((row) => (
                <div key={row.mod} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <span className="font-semibold capitalize w-20">{row.mod}</span>
                  <div className="flex flex-wrap gap-2">
                    {row.actions.map((act) => (
                      <label key={act} className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(permModalUser.permissions?.[row.mod]?.[act])}
                          onChange={() => togglePerm(row.mod, act)}
                        />
                        <span>{act}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPermModalUser(null)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button onClick={savePermissions} className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                Save Permissions
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function SettingsPolicyPage({ section }: { section: 'notifications' | 'time-tracking' | 'bulk-messages' | 'client-portal' | 'attachments' }) {
  const { notify } = useToast();
  const [settings, setSettings] = useState<any>({});
  useEffect(() => {
    api.get('/settings').then((d) => setSettings(d.settings || {})).catch((err) => notify(err.message, 'error'));
  }, []);

  const save = async (patch: any) => {
    const prev = settings;
    setSettings((p: any) => ({ ...p, ...patch }));
    try {
      await api.put('/settings', patch);
      notify('Preference saved.');
    } catch (err: any) {
      setSettings(prev);
      notify(err.message, 'error');
    }
  };

  const titles: Record<string, string> = {
    notifications: 'Notification Preferences',
    'time-tracking': 'Time Tracking Policies',
    'bulk-messages': 'Bulk Messaging & WhatsApp Settings',
    'client-portal': 'Client Self-Service Portal',
    attachments: 'File Storage & Attachment Limits',
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">{titles[section]}</h1>
        <p className="text-xs text-slate-500 mt-0.5">Configure firm-wide defaults and operational guardrails</p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        {section === 'time-tracking' && (
          <>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.time_allow_other)}
                onChange={(e) => save({ time_allow_other: e.target.checked })}
              />
              <span>Allow logging time on internal / non-client tasks</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.time_allow_client)}
                onChange={(e) => save({ time_allow_client: e.target.checked })}
              />
              <span>Allow general client advisory time entries</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.time_today_only)}
                onChange={(e) => save({ time_today_only: e.target.checked })}
              />
              <span>Restrict manual time entries to today only</span>
            </label>
          </>
        )}

        {section === 'client-portal' && (
          <>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.client_portal_enabled)}
                onChange={(e) => save({ client_portal_enabled: e.target.checked })}
              />
              <span className="font-semibold">Enable Client Portal access for OTP/document exchange</span>
            </label>
            <p className="text-slate-500">
              When enabled, files flagged &quot;Hide from client portal&quot; remain restricted to firm staff only.
            </p>
          </>
        )}

        {section === 'attachments' && (
          <div>
            <label className="block font-semibold mb-1.5">Maximum File Upload Size (MB)</label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={5}
                max={50}
                value={settings.max_upload_mb || 20}
                onChange={(e) => save({ max_upload_mb: Number(e.target.value) })}
                className="w-28 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
              />
              <span className="text-slate-500">Objects and database backups are stored securely inside your firm vault.</span>
            </div>
          </div>
        )}

        {section === 'bulk-messages' && (
          <div>
            <label className="block font-semibold mb-1.5">Default Dispatch Channel</label>
            <select
              value={settings.bulk_channel || 'WhatsApp'}
              onChange={(e) => save({ bulk_channel: e.target.value })}
              className="w-60 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            >
              <option value="WhatsApp" className="text-slate-900">WhatsApp Business</option>
              <option value="Email" className="text-slate-900">Email (Brevo API / SMTP)</option>
            </select>
          </div>
        )}

        {section === 'notifications' && (
          <div className="space-y-2 text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">Automatic In-App Alerts Active</div>
            <p>Partners and assigned staff receive instant top-bar notifications for overdue tasks, DSC expiries within 30 days, and client portal uploads.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function AccountFirmsPage() {
  const { firms, firm, switchFirm, refreshMe } = useAuth();
  const { notify } = useToast();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');

  const createFirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post('/firms', { name, city });
      await refreshMe();
      notify(`Created and switched to ${name}.`);
      setName('');
      setCity('');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Firm Workspaces</h1>
        <p className="text-xs text-slate-500 mt-0.5">Manage multiple CA/CS firm branches or switch active tenant workspace</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {firms.map((f) => {
          const isCurrent = f.id === firm?.id;
          return (
            <div
              key={f.id}
              className={`bg-white dark:bg-slate-900 border rounded-xl p-4 flex items-center justify-between gap-3 ${
                isCurrent ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="font-semibold text-sm flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" /> {f.name}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Role: {f.role} · Plan: {f.plan_code}
                </div>
              </div>
              {isCurrent ? (
                <span className="text-xs font-semibold text-blue-600">Active</span>
              ) : (
                <button
                  onClick={async () => {
                    try {
                      await switchFirm(f.id);
                    } catch (err: any) {
                      notify(err.message, 'error');
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white rounded-lg"
                >
                  Switch
                </button>
              )}
            </div>
          );
        })}
      </div>

      <form onSubmit={createFirm} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
        <div className="font-semibold text-sm">Add Another Practice / Branch</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Firm / LLP Name"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
          <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Create Firm Workspace</button>
        </div>
      </form>
    </div>
  );
}

export function AccountProfilePage() {
  const { user, refreshMe } = useAuth();
  const { notify } = useToast();
  const [form, setForm] = useState({
    fullName: user?.full_name || '',
    shortName: user?.short_name || '',
    mobile: user?.mobile || '',
    currentPassword: '',
    newPassword: '',
    syncToRailway: true,
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword.trim() && !form.currentPassword) {
      notify('Enter your current password to set a new Super Admin password.', 'error');
      return;
    }
    try {
      const res: any = await api.put('/auth/profile', form);
      await refreshMe();
      if (res?.railwaySynced) {
        notify('Profile updated and SUPERADMIN_PASSWORD synced to live Railway variables.');
      } else if (form.newPassword.trim() && res?.railwayNote) {
        notify(`Password updated in Cloud DB. ${res.railwayNote}`);
      } else {
        notify('Profile updated.');
      }
      setForm((prev) => ({ ...prev, currentPassword: '', newPassword: '' }));
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">User Profile &amp; Security</h1>
        <p className="text-xs text-slate-500 mt-0.5">Manage your display name, initials badge, and Super Admin login password</p>
      </div>

      <form onSubmit={save} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Full Name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Short Initials</label>
            <input
              maxLength={3}
              value={form.shortName}
              onChange={(e) => setForm({ ...form, shortName: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent uppercase"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Mobile</label>
            <input
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
            />
          </div>
          <div className="hidden sm:block" />
          <div>
            <label className="block font-medium mb-1">Current Password (Required to Change Password)</label>
            <input
              type="password"
              value={form.currentPassword}
              onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
              placeholder="Enter current password"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">New Password (Optional)</label>
            <input
              type="password"
              value={form.newPassword}
              onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
              placeholder="Min 8 chars to change"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
        </div>
        {form.newPassword.trim().length > 0 && (
          <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.syncToRailway}
              onChange={(e) => setForm({ ...form, syncToRailway: e.target.checked })}
            />
            <span>Also push new SUPERADMIN_PASSWORD to live Railway service variables (if Railway Sync is configured)</span>
          </label>
        )}
        <button className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Save Profile</button>
      </form>
    </div>
  );
}

export function AccountIntegrationsPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [paidFirms, setPaidFirms] = useState<any[]>([]);
  const [activeProvider, setActiveProvider] = useState<string | null>(null);
  const [assignmentTarget, setAssignmentTarget] = useState<{
    assignmentScope: 'free_trial' | 'firm';
    assignedFirmId: string;
  }>({ assignmentScope: 'free_trial', assignedFirmId: '' });
  const [trigisForm, setTrigisForm] = useState({
    label: 'Primary TrigisAPI Vault',
    accountId: '',
    accessKeyId: '',
    secretAccessKey: '',
    bucket: '',
    endpoint: 'https://t3.storage.dev',
    region: 'auto',
    capacityMb: '0',
    verifyLive: true,
    setActive: true,
  });
  const [richForm, setRichForm] = useState({
    label: 'Primary RichAutomate Key',
    apiKey: '',
    senderId: '',
    baseUrl: 'https://richautomate.in/api/v1',
    setActive: true,
  });
  const [genericForm, setGenericForm] = useState({
    label: '',
    apiKey: '',
    endpointOrSender: '',
    verifyLive: true,
    setActive: true,
  });
  const [brevoForm, setBrevoForm] = useState({
    label: 'Primary Brevo Email Key',
    mode: 'api' as 'api' | 'smtp' | 'both',
    apiKey: '',
    smtpHost: 'smtp-relay.brevo.com',
    smtpPort: '587',
    smtpUser: '',
    smtpPass: '',
    senderEmail: '',
    senderName: 'EASYFIRMS',
    verifyLive: true,
    setActive: true,
  });
  const [testing, setTesting] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [keyModalError, setKeyModalError] = useState('');
  const [keyModalCanSaveUnverified, setKeyModalCanSaveUnverified] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<any | null>(null);
  const [secretsStatus, setSecretsStatus] = useState<any | null>(null);
  const [syncingRailway, setSyncingRailway] = useState(false);
  const [syncingNetlify, setSyncingNetlify] = useState(false);
  const [copiedEnvKeys, setCopiedEnvKeys] = useState(false);
  const [saPassModalOpen, setSaPassModalOpen] = useState(false);
  const [savingSaPass, setSavingSaPass] = useState(false);
  const [saPassForm, setSaPassForm] = useState({
    currentPassword: '',
    newPassword: '',
    syncToRailway: true,
  });
  const [d1Form, setD1Form] = useState({
    label: 'Primary Cloudflare D1 Failover',
    accountId: '',
    databaseId: '',
    apiToken: '',
    capacityMb: '500',
    verifyLive: true,
    setActive: true,
  });
  const [famForm, setFamForm] = useState({
    label: 'Primary FamGateway UPI',
    apiKey: '',
    famId: '',
    merchantVpa: '',
    webhookSecret: '',
    baseUrl: 'https://famgateway.in',
    verifyLive: true,
    setActive: true,
  });
  const [railwayForm, setRailwayForm] = useState({
    label: 'Primary Railway Live Sync',
    apiToken: '',
    projectId: '',
    environmentId: '',
    serviceId: '',
    verifyLive: true,
    setActive: true,
  });
  const [netlifyForm, setNetlifyForm] = useState({
    label: 'Primary Netlify Site',
    authToken: '',
    siteId: '',
    verifyLive: true,
    setActive: true,
  });

  // Chrome Extension & Single Shared Multi-Device Sync Token State
  const [extState, setExtState] = useState<{
    sharedToken?: {
      id: string;
      label: string;
      rawToken: string;
      tokenPrefix: string;
      lastSeenAt?: string;
      createdByName?: string;
      createdAt: string;
    };
    tokens: any[];
    devices: Array<{
      deviceId: string;
      deviceName: string;
      lastSeenAt: string;
      lastClaimedAt?: string;
      online: boolean;
    }>;
    connected: boolean;
    activeDeviceCount: number;
    lastSeenAt: string;
    stats: { queued: number; inProgress: number; finished: number };
  }>({
    tokens: [],
    devices: [],
    connected: false,
    activeDeviceCount: 0,
    lastSeenAt: '',
    stats: { queued: 0, inProgress: 0, finished: 0 },
  });
  const [tokenRevealed, setTokenRevealed] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const canAssignProvider = (provider: string | null) =>
    Boolean(provider && provider !== 'Razorpay' && provider !== 'FamGateway' && provider !== 'Railway' && provider !== 'Netlify');

  const load = () => {
    api.get('/integrations').then(setRows).catch((err) => notify(err.message, 'error'));
    api.get('/integrations/assignable-firms').then(setPaidFirms).catch(() => {});
    api.get('/integrations/cloud-status').then(setCloudStatus).catch(() => {});
    api.get('/superadmin/secrets/status').then(setSecretsStatus).catch(() => {});
  };
  const loadExtension = () =>
    api
      .get('/extension/tokens')
      .then(setExtState)
      .catch(() => {});

  useEffect(() => {
    load();
    loadExtension();
    const onHeartbeat = () => loadExtension();
    const onJobUpdate = () => loadExtension();
    window.addEventListener('easyfirms:extension-heartbeat', onHeartbeat);
    window.addEventListener('easyfirms:portal-job', onJobUpdate);
    const pollTimer = window.setInterval(loadExtension, 5000);
    return () => {
      window.removeEventListener('easyfirms:extension-heartbeat', onHeartbeat);
      window.removeEventListener('easyfirms:portal-job', onJobUpdate);
      window.clearInterval(pollTimer);
    };
  }, []);

  const formatHeartbeatTime = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return formatDateDisplay(iso);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  const copySharedSyncToken = async () => {
    const raw = extState.sharedToken?.rawToken;
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedToken(true);
      notify('Shared Sync Token copied — paste it into Chrome Extension on any desktop or laptop.');
      setTimeout(() => setCopiedToken(false), 2000);
      return;
    } catch {
      // Fall back to hidden textarea copy inside restricted iframe contexts
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = raw;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const copied = document.execCommand('copy');
      ta.remove();
      if (copied) {
        setCopiedToken(true);
        notify('Shared Sync Token copied — paste it into Chrome Extension on any desktop or laptop.');
        setTimeout(() => setCopiedToken(false), 2000);
        return;
      }
    } catch {
      // fall through
    }
    setTokenRevealed(true);
    notify('Clipboard access blocked — token revealed below so you can copy it manually.', 'error');
  };

  const rotateSharedSyncToken = async () => {
    setRotatingToken(true);
    try {
      await api.post('/extension/tokens/rotate', {});
      setConfirmRotate(false);
      setTokenRevealed(true);
      setCopiedToken(false);
      notify('Shared Sync Token rotated — paste the new token into your Chrome Extensions.');
      loadExtension();
    } catch (err: any) {
      notify(err.message || 'Unable to rotate Sync Token', 'error');
    } finally {
      setRotatingToken(false);
    }
  };

  const handleDownloadExtension = async () => {
    setDownloadingZip(true);
    try {
      const apiOrigin = getApiOrigin();
      const originParam = apiOrigin ? `?origin=${encodeURIComponent(apiOrigin)}` : '';
      await downloadAuthenticatedFile(`/extension/download${originParam}`, 'easyfirms-portal-sync-extension.zip');
      notify('Downloaded EASYFIRMS Portal Sync Chrome Extension (.zip).');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setDownloadingZip(false);
    }
  };

  const openAddKeyModal = (provider: string, existingCount: number) => {
    setActiveProvider(provider);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    setAssignmentTarget({ assignmentScope: 'free_trial', assignedFirmId: '' });
    if (provider === 'TrigisAPI') {
      setTrigisForm({
        label: existingCount === 0 ? 'Primary TrigisAPI Vault' : `TrigisAPI Key #${existingCount + 1}`,
        accountId: '',
        accessKeyId: '',
        secretAccessKey: '',
        bucket: '',
        endpoint: 'https://t3.storage.dev',
        region: 'auto',
        capacityMb: '0',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'Cloudflare R2') {
      setTrigisForm({
        label: existingCount === 0 ? 'Cloudflare R2 Fallback Vault' : `Cloudflare R2 Key #${existingCount + 1}`,
        accountId: '',
        accessKeyId: '',
        secretAccessKey: '',
        bucket: '',
        endpoint: '',
        region: 'auto',
        capacityMb: '0',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'Cloudflare D1') {
      setD1Form({
        label: existingCount === 0 ? 'Cloudflare D1 SQL Failover' : `Cloudflare D1 Key #${existingCount + 1}`,
        accountId: '',
        databaseId: '',
        apiToken: '',
        capacityMb: '500',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'Brevo Email') {
      setBrevoForm({
        label: existingCount === 0 ? 'Primary Brevo Email Key' : `Brevo Backup Key #${existingCount + 1}`,
        mode: 'api',
        apiKey: '',
        smtpHost: 'smtp-relay.brevo.com',
        smtpPort: '587',
        smtpUser: '',
        smtpPass: '',
        senderEmail: '',
        senderName: 'EASYFIRMS',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'RichAutomate') {
      setRichForm({
        label: existingCount === 0 ? 'Primary RichAutomate Key' : `RichAutomate Key #${existingCount + 1}`,
        apiKey: '',
        senderId: '',
        baseUrl: 'https://richautomate.in/api/v1',
        setActive: true,
      });
    } else if (provider === 'FamGateway') {
      setFamForm({
        label: existingCount === 0 ? 'Primary FamGateway UPI' : `FamGateway Key #${existingCount + 1}`,
        apiKey: '',
        famId: '',
        merchantVpa: '',
        webhookSecret: '',
        baseUrl: 'https://famgateway.in',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'Railway') {
      setRailwayForm({
        label: existingCount === 0 ? 'Primary Railway Live Sync' : `Railway Sync Key #${existingCount + 1}`,
        apiToken: '',
        projectId: '',
        environmentId: '',
        serviceId: '',
        verifyLive: true,
        setActive: true,
      });
    } else if (provider === 'Netlify') {
      setNetlifyForm({
        label: existingCount === 0 ? 'Primary Netlify Site' : `Netlify Sync Key #${existingCount + 1}`,
        authToken: '',
        siteId: '',
        verifyLive: true,
        setActive: true,
      });
    } else {
      setGenericForm({
        label: existingCount === 0 ? 'Primary API Key' : `Backup API Key #${existingCount + 1}`,
        apiKey: '',
        endpointOrSender: '',
        verifyLive: true,
        setActive: true,
      });
    }
  };

  const notifyPersistenceOutcome = (defaultMsg: string, res?: any) => {
    if (res?.warning) {
      notify(`${defaultMsg} ${res.warning}`, res.persistedToCloud ? 'info' : 'error');
      return;
    }
    if (res?.persistedToCloud) {
      notify(`${defaultMsg} Synced permanently to Encrypted Cloud Vault.`);
      return;
    }
    notify(defaultMsg);
  };

  const getAssignmentPayload = () => {
    if (!canAssignProvider(activeProvider)) return {};
    if (assignmentTarget.assignmentScope === 'firm' && !assignmentTarget.assignedFirmId) {
      throw new Error('Select a specific paid firm or switch to Common Free Trial Pool.');
    }
    return {
      assignmentScope: assignmentTarget.assignmentScope,
      assignedFirmId: assignmentTarget.assignmentScope === 'firm' ? assignmentTarget.assignedFirmId : '',
    };
  };

  const submitS3StorageKey = async (forceUnverified = false) => {
    if (!activeProvider) return;
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const assignMeta = getAssignmentPayload();
      const payload = {
        ...trigisForm,
        ...assignMeta,
        verifyLive: forceUnverified ? false : trigisForm.verifyLive,
        addressingStyle: 'auto',
        capacityMb: Math.max(0, Math.round(Number(trigisForm.capacityMb || 0))),
      };
      const res = await api.post(`/integrations/${encodeURIComponent(activeProvider)}/keys`, payload);
      notifyPersistenceOutcome(res.note || `${activeProvider} key saved.`, res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || `Unable to verify ${activeProvider} key.`;
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(trigisForm.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addS3StorageKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitS3StorageKey(false);
  };

  const syncTrigisDb = async () => {
    setSyncingDb(true);
    try {
      const res = await api.post('/integrations/TrigisAPI/sync-db', {});
      const extras = [res.r2Mirrored ? 'R2' : '', res.d1Synced ? 'D1' : ''].filter(Boolean).join(' + ');
      notify(
        `Database synced to ${res.provider}${extras ? ` (+ ${extras} failover)` : ''} (${res.counts?.clients || 0} clients, ${res.counts?.tasks || 0} tasks).`
      );
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSyncingDb(false);
    }
  };

  const submitCloudflareD1Key = async (forceUnverified = false) => {
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const assignMeta = getAssignmentPayload();
      const payload = {
        ...d1Form,
        ...assignMeta,
        verifyLive: forceUnverified ? false : d1Form.verifyLive,
        capacityMb: Math.max(0, Math.round(Number(d1Form.capacityMb || 500))),
      };
      const res = await api.post(`/integrations/${encodeURIComponent('Cloudflare D1')}/keys`, payload);
      notifyPersistenceOutcome(res.note || 'Cloudflare D1 credentials saved.', res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Cloudflare D1 connection.';
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(d1Form.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addCloudflareD1Key = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCloudflareD1Key(false);
  };

  const submitBrevoKey = async (forceUnverified = false) => {
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const assignMeta = getAssignmentPayload();
      const payload = {
        ...brevoForm,
        ...assignMeta,
        smtpPort: Number(brevoForm.smtpPort || 587) || 587,
        verifyLive: forceUnverified ? false : brevoForm.verifyLive,
      };
      const res = await api.post('/integrations/Brevo%20Email/keys', payload);
      notifyPersistenceOutcome(res.note || 'Brevo Email credentials saved.', res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Brevo credentials.';
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(brevoForm.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addBrevoKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitBrevoKey(false);
  };

  const addRichAutomateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    try {
      const assignMeta = getAssignmentPayload();
      const res = await api.post('/integrations/RichAutomate/keys', {
        ...richForm,
        ...assignMeta,
      });
      notifyPersistenceOutcome(res.note || 'RichAutomate API credentials saved.', res);
      setActiveProvider(null);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addGenericKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProvider) return;
    setTesting(true);
    try {
      const assignMeta = getAssignmentPayload();
      const res = await api.post(`/integrations/${encodeURIComponent(activeProvider)}/keys`, {
        ...genericForm,
        ...assignMeta,
      });
      notifyPersistenceOutcome(res.note || `${activeProvider} API key added.`, res);
      setActiveProvider(null);
      setGenericForm({ label: '', apiKey: '', endpointOrSender: '', verifyLive: true, setActive: true });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const submitFamGatewayKey = async (forceUnverified = false) => {
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const res = await api.post('/integrations/FamGateway/keys', {
        ...famForm,
        verifyLive: forceUnverified ? false : famForm.verifyLive,
      });
      notifyPersistenceOutcome(res.note || 'FamGateway UPI credentials saved.', res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify FamGateway UPI credentials.';
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(famForm.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addFamGatewayKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitFamGatewayKey(false);
  };

  const submitRailwayKey = async (forceUnverified = false) => {
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const res = await api.post('/integrations/Railway/keys', {
        ...railwayForm,
        verifyLive: forceUnverified ? false : railwayForm.verifyLive,
      });
      notifyPersistenceOutcome(res.note || 'Railway Live Sync credentials saved.', res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Railway project credentials.';
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(railwayForm.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addRailwayKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitRailwayKey(false);
  };

  const submitNetlifyKey = async (forceUnverified = false) => {
    setTesting(true);
    setKeyModalError('');
    setKeyModalCanSaveUnverified(false);
    try {
      const res = await api.post('/integrations/Netlify/keys', {
        ...netlifyForm,
        verifyLive: forceUnverified ? false : netlifyForm.verifyLive,
      });
      notifyPersistenceOutcome(res.note || 'Netlify site credentials saved.', res);
      setActiveProvider(null);
      setKeyModalError('');
      setKeyModalCanSaveUnverified(false);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Netlify site credentials.';
      setKeyModalError(msg);
      setKeyModalCanSaveUnverified(Boolean(netlifyForm.verifyLive));
      notify(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const addNetlifyKey = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitNetlifyKey(false);
  };

  const handleSyncRailwaySecrets = async () => {
    setSyncingRailway(true);
    try {
      const res: any = await api.post('/superadmin/secrets/sync-railway', { skipDeploys: false });
      if (res?.status) setSecretsStatus(res.status);
      notify(`Synced ${res?.syncedCount || 0} unified secret variables to live Railway service!`);
      load();
    } catch (err: any) {
      notify(err?.message || 'Failed to sync secrets to Railway.', 'error');
      load();
    } finally {
      setSyncingRailway(false);
    }
  };

  const handleSyncNetlifySecrets = async () => {
    setSyncingNetlify(true);
    try {
      const res: any = await api.post('/superadmin/secrets/sync-netlify', { triggerDeploy: false });
      if (res?.status) setSecretsStatus(res.status);
      notify(`Pushed ${res?.syncedCount || 0} bootstrap environment variables directly to Netlify!`);
      load();
    } catch (err: any) {
      notify(err?.message || 'Failed to sync secrets to Netlify.', 'error');
      load();
    } finally {
      setSyncingNetlify(false);
    }
  };

  const handleUpdateSaPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSaPass(true);
    try {
      const res: any = await api.post('/superadmin/secrets/superadmin-password', saPassForm);
      if (res?.status) setSecretsStatus(res.status);
      notify(
        res?.railwaySynced
          ? 'Super Admin password updated in Cloud DB and pushed to live host variables!'
          : res?.railwayNote
            ? `Super Admin password updated in Cloud DB. ${res.railwayNote}`
            : 'Super Admin password updated in Cloud DB.'
      );
      setSaPassModalOpen(false);
      setSaPassForm({ currentPassword: '', newPassword: '', syncToRailway: true });
      load();
    } catch (err: any) {
      notify(err?.message || 'Unable to update Super Admin password.', 'error');
    } finally {
      setSavingSaPass(false);
    }
  };

  const copyRequiredEnvKeys = async () => {
    const template = [
      '# Required in Netlify Environment Variables for Permanent Key Survival Across Cold Starts',
      'CREDENTIAL_ENCRYPTION_KEY=',
      'SESSION_SECRET=',
      'SUPERADMIN_PASSWORD=',
      '# Set AT LEAST ONE Storage Provider below in Netlify Environment Variables:',
      'TRIGIS_ENDPOINT=https://t3.storage.dev',
      'TRIGIS_ACCESS_KEY_ID=',
      'TRIGIS_SECRET_ACCESS_KEY=',
      'TRIGIS_BUCKET=',
      'R2_ACCOUNT_ID=',
      'R2_ACCESS_KEY_ID=',
      'R2_SECRET_ACCESS_KEY=',
      'R2_BUCKET_NAME=',
      'CLOUDFLARE_ACCOUNT_ID=',
      'CLOUDFLARE_D1_DATABASE_ID=',
      'CLOUDFLARE_API_TOKEN=',
      '# Optional Messaging, Billing & Host Sync Variables:',
      'FAMGATEWAY_API_KEY=',
      'FAMGATEWAY_FAM_ID=',
      'FAMGATEWAY_MERCHANT_VPA=',
      'FAMGATEWAY_WEBHOOK_SECRET=',
      'FAMGATEWAY_BASE_URL=https://famgateway.in',
      'BREVO_API_KEY=',
      'BREVO_SENDER_EMAIL=',
      'NETLIFY_AUTH_TOKEN=',
      'NETLIFY_SITE_ID=',
      'RAILWAY_API_TOKEN=',
      'RAILWAY_PROJECT_ID=',
      'RAILWAY_ENVIRONMENT_ID=',
      'RAILWAY_SERVICE_ID=',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(template);
      setCopiedEnvKeys(true);
      notify('Copied Netlify Environment Variable template to clipboard.');
      setTimeout(() => setCopiedEnvKeys(false), 2000);
      return;
    } catch {
      // Fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = template;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setCopiedEnvKeys(true);
      notify('Copied Netlify Environment Variable template to clipboard.');
      setTimeout(() => setCopiedEnvKeys(false), 2000);
    } catch {
      notify('Clipboard access blocked by browser.', 'error');
    }
  };

  const assignKeyTarget = async (provider: string, keyId: string, encodedTarget: string) => {
    setBusyKeyId(keyId);
    try {
      const isFirm = encodedTarget.startsWith('firm:');
      const assignmentScope = isFirm ? 'firm' : 'free_trial';
      const assignedFirmId = isFirm ? encodedTarget.slice(5) : '';
      const res = await api.put(`/integrations/${encodeURIComponent(provider)}/keys/${keyId}/assign`, {
        assignmentScope,
        assignedFirmId,
      });
      notifyPersistenceOutcome(
        isFirm ? 'Assigned API key to selected paid firm.' : 'Assigned API key to Common Free Trial pool.',
        res
      );
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  };

  const activateKey = async (provider: string, keyId: string) => {
    setBusyKeyId(keyId);
    try {
      const res = await api.put(`/integrations/${encodeURIComponent(provider)}/keys/${keyId}/activate`, {});
      notifyPersistenceOutcome(`Switched active ${provider} API key.`, res);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  };

  const testKey = async (provider: string, keyId: string) => {
    setBusyKeyId(keyId);
    try {
      const res = await api.post(`/integrations/${encodeURIComponent(provider)}/keys/${keyId}/test`, {});
      notifyPersistenceOutcome(res.note || `${provider} key verified.`, res);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
      load();
    } finally {
      setBusyKeyId(null);
    }
  };

  const deleteKey = async (provider: string, keyId: string) => {
    setBusyKeyId(keyId);
    try {
      const res = await api.del(`/integrations/${encodeURIComponent(provider)}/keys/${keyId}`);
      notifyPersistenceOutcome(`${provider} API key permanently deleted.`, res);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  };

  const disconnect = async (provider: string) => {
    try {
      const res = await api.post(`/integrations/${encodeURIComponent(provider)}/disconnect`);
      notifyPersistenceOutcome(`${provider} disconnected.`, res);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Super Admin Integrations &amp; Multi-Key Storage Hub</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage Brevo API &amp; SMTP failover keys, TrigisAPI multi-key storage with Cloudflare R2 + Cloudflare D1 failover, live database sync, and the Portal Sync Chrome Extension
        </p>
      </div>

      {/* Zero-Local Cloud Persistence Posture */}
      {cloudStatus && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {cloudStatus.durableLocalPersistence
                    ? 'Permanent Local SQLite + Cloud Vault Failover Posture'
                    : 'Cloud Database Persistence & Failover Posture'}
                </div>
                <div className="text-xs text-slate-500">
                  {cloudStatus.durableLocalPersistence
                    ? 'Saved API keys persist permanently on local disk (.easyfirms-data) AND sync non-destructively to TrigisAPI, Cloudflare R2 & Cloudflare D1 until manually deleted.'
                    : 'Runtime SQLite runs ephemerally in serverless RAM. All writes commit to TrigisAPI first and fail over to Cloudflare R2 & Cloudflare D1 when full.'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                  String(cloudStatus.activeMode || '').startsWith('Primary:')
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : String(cloudStatus.activeMode || '').startsWith('Cloudflare Failover')
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {cloudStatus.activeMode || 'Bootstrap Mode'}
              </span>
              <button
                type="button"
                disabled={syncingDb}
                onClick={syncTrigisDb}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingDb ? 'animate-spin' : ''}`} />
                {syncingDb ? 'Syncing Snapshot...' : 'Force Cloud Sync'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">TrigisAPI Pool</div>
              <div className="font-semibold text-slate-900 dark:text-white font-mono-tabular mt-0.5">
                {cloudStatus.providers?.trigis?.availableKeys || 0} available · {cloudStatus.providers?.trigis?.fullKeys || 0} full
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Cloudflare Failover</div>
              <div className="font-semibold text-slate-900 dark:text-white font-mono-tabular mt-0.5">
                {cloudStatus.providers?.cloudflareR2?.availableKeys || 0} R2 · {cloudStatus.providers?.cloudflareD1?.availableKeys || 0} D1
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Last Boot Hydration</div>
              <div className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                {cloudStatus.lastHydratedFrom || 'Fresh Schema Seed'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Last Remote Commit</div>
              <div className="font-semibold text-slate-900 dark:text-white truncate mt-0.5 font-mono-tabular">
                {cloudStatus.lastSyncTarget && cloudStatus.lastSyncTarget !== 'Unconfigured'
                  ? `${cloudStatus.lastSyncTarget} (${Math.round((cloudStatus.lastSyncBytes || 0) / 1024)} KB)`
                  : 'Pending remote sync'}
              </div>
            </div>
          </div>
          {cloudStatus.booksDatabase && (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Separate Books Database (<span className="font-mono-tabular text-[11px]">{cloudStatus.booksDatabase.snapshotKey}</span>)
                </div>
                <div className="text-[11px] text-slate-500">
                  {cloudStatus.booksDatabase.activeMode} · {cloudStatus.booksDatabase.orgCount || 0} orgs ·{' '}
                  {cloudStatus.booksDatabase.voucherCount || 0} vouchers
                </div>
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300">
                {cloudStatus.booksDatabase.lastSyncTarget && cloudStatus.booksDatabase.lastSyncTarget !== 'Unconfigured'
                  ? `Synced: ${cloudStatus.booksDatabase.lastSyncTarget} (${Math.round((cloudStatus.booksDatabase.lastSyncBytes || 0) / 1024)} KB)`
                  : `Hydrated: ${cloudStatus.booksDatabase.lastHydratedFrom || 'Fresh Schema Seed'}`}
              </div>
            </div>
          )}
          {cloudStatus.hydrationBlockedByError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2.5 rounded-lg flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Remote cloud hydration failed on startup — backup protected</div>
                <div className="text-[11px] mt-0.5">
                  The server skipped writing an empty startup baseline so your existing remote API keys and firm data are not overwritten. Verify your storage credentials or network reachability and click Force Cloud Sync once ready.
                </div>
              </div>
            </div>
          )}
          {!cloudStatus.bootstrappedInEnv && !cloudStatus.durableLocalPersistence && (
            <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Netlify Environment Bootstrap Missing — Cold Starts Will Not Auto-Discover This Vault
                  </div>
                  <p className="text-[11px] mt-0.5 leading-relaxed">
                    Your Netlify Functions backend runs SQLite in ephemeral RAM. All API keys you save here are backed up to the Encrypted Cloud Vault (
                    {cloudStatus.lastVaultSyncTargets?.length
                      ? cloudStatus.lastVaultSyncTargets.join(', ')
                      : cloudStatus.configured
                        ? 'Synced when storage is reachable'
                        : 'No storage key added yet'}
                    ), but Netlify needs <strong>at least one storage provider</strong> (<span className="font-mono">TRIGIS_*</span>, <span className="font-mono">R2_*</span>, or <span className="font-mono">CLOUDFLARE_*</span>) plus{' '}
                    <span className="font-mono">CREDENTIAL_ENCRYPTION_KEY</span> in Netlify Environment Variables to restore all saved keys after cold starts or redeploys.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={copyRequiredEnvKeys}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  {copiedEnvKeys ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedEnvKeys ? 'Copied Netlify Env Keys' : 'Copy Netlify Env Keys'}
                </button>
                {secretsStatus?.netlify?.configured ? (
                  <button
                    type="button"
                    disabled={syncingNetlify}
                    onClick={handleSyncNetlifySecrets}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingNetlify ? 'animate-spin' : ''}`} />
                    {syncingNetlify ? 'Pushing to Netlify...' : 'Push Storage Keys to Netlify'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAddKeyModal('Netlify', 0)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Link Netlify Site
                  </button>
                )}
              </div>
            </div>
          )}
          {cloudStatus.lastError && (
            <div className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-2.5 py-1.5 rounded">
              Last remote sync notice: {cloudStatus.lastError}
            </div>
          )}
        </div>
      )}

      {/* Production Secrets & Live Host (Netlify / Railway) Variable Sync */}
      {secretsStatus && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Production Secrets &amp; Live Host Sync (Netlify / Railway)
                </div>
                <div className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                  All Super Admin keys sync to the encrypted Cloud Vault and can be pushed directly into your Netlify Site or Railway Service Environment Variables.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSaPassModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                Update Super Admin Password
              </button>
              <button
                type="button"
                onClick={copyRequiredEnvKeys}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {copiedEnvKeys ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedEnvKeys ? 'Copied Keys' : 'Copy Env Keys List'}
              </button>
              <button
                type="button"
                disabled={syncingNetlify || !secretsStatus.netlify?.configured}
                onClick={handleSyncNetlifySecrets}
                title={
                  secretsStatus.netlify?.configured
                    ? `Push ${secretsStatus.readyVariableCount || 0} unified variables to Netlify`
                    : 'Add Netlify credentials in the Integrations grid below or NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID in Netlify'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNetlify ? 'animate-spin' : ''}`} />
                {syncingNetlify
                  ? 'Pushing to Netlify...'
                  : `Sync All Secrets to Netlify (${secretsStatus.readyVariableCount || 0})`}
              </button>
              <button
                type="button"
                disabled={syncingRailway || !secretsStatus.railway?.configured}
                onClick={handleSyncRailwaySecrets}
                title={
                  secretsStatus.railway?.configured
                    ? `Push ${secretsStatus.readyVariableCount || 0} unified variables to Railway`
                    : 'Add Railway credentials in the Integrations grid below or EF_RAILWAY_TOKEN in Railway'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingRailway ? 'animate-spin' : ''}`} />
                {syncingRailway
                  ? 'Pushing to Railway...'
                  : `Sync All Secrets to Railway (${secretsStatus.readyVariableCount || 0})`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">FamGateway UPI</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {secretsStatus.famGateway?.configured
                  ? 'Live Unified'
                  : secretsStatus.famGateway?.directVpaConfigured
                    ? 'Direct UPI VPA'
                    : 'Sandbox Mode'}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                {secretsStatus.famGateway?.configured
                  ? [secretsStatus.famGateway.famIdPreview !== 'Not set' ? secretsStatus.famGateway.famIdPreview : '', secretsStatus.famGateway.merchantVpa]
                      .filter(Boolean)
                      .join(' · ') || 'API Key active'
                  : secretsStatus.famGateway?.directVpaConfigured
                    ? secretsStatus.famGateway.merchantVpa
                    : 'Add FamGateway key or VPA below'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">Super Admin Password</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {secretsStatus.superAdminPassword?.source || 'Unclaimed'}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                {secretsStatus.superAdminPassword?.updatedAt
                  ? `Updated ${formatDateDisplay(secretsStatus.superAdminPassword.updatedAt)}`
                  : 'Synced via scrypt hash / env'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">Vault Encryption Key</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {secretsStatus.encryption?.hasCustomEncryptionKey ? 'Permanent Key Set' : 'Dev Fallback Active'}
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {secretsStatus.encryption?.hasCustomSessionSecret ? 'Custom SESSION_SECRET set' : 'RAM SESSION_SECRET'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">Netlify Site</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {secretsStatus.netlify?.configured ? `Connected (${secretsStatus.netlify.source})` : 'Not Linked'}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                {secretsStatus.netlify?.configured
                  ? `Site ${secretsStatus.netlify.siteName || secretsStatus.netlify.siteIdPreview}`
                  : 'Add Netlify card below'}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="text-[11px] text-slate-500">Railway Live Target</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {secretsStatus.railway?.configured ? `Connected (${secretsStatus.railway.source})` : 'Not Linked'}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                {secretsStatus.railway?.configured
                  ? `${secretsStatus.railway.projectIdPreview} · ${secretsStatus.railway.environmentIdPreview}`
                  : 'Add Railway card below'}
              </div>
            </div>
          </div>

          {!secretsStatus.encryption?.hasCustomEncryptionKey && (
            <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Set a permanent 32+ character <span className="font-mono font-semibold">CREDENTIAL_ENCRYPTION_KEY</span> and{' '}
                <span className="font-mono font-semibold">SESSION_SECRET</span> in Netlify Environment Variables (or Railway) so encrypted API keys &amp; client logins remain decryptable across cold starts.
              </span>
            </div>
          )}

          {secretsStatus.netlify?.lastSyncStatus === 'success' && (
            <div className="text-[11px] text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 px-3 py-1.5 rounded-lg">
              Last Netlify sync pushed {secretsStatus.netlify.lastSyncedCount} variables at{' '}
              {formatHeartbeatTime(secretsStatus.netlify.lastSyncedAt)} ({(secretsStatus.netlify.lastSyncedKeys || []).join(', ')}).
            </div>
          )}
          {secretsStatus.netlify?.lastSyncStatus === 'error' && secretsStatus.netlify?.lastError && (
            <div className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-1.5 rounded-lg">
              Last Netlify sync notice: {secretsStatus.netlify.lastError}
            </div>
          )}

          {secretsStatus.railway?.lastSyncStatus === 'success' && (
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg">
              Last Railway sync pushed {secretsStatus.railway.lastSyncedCount} variables at{' '}
              {formatHeartbeatTime(secretsStatus.railway.lastSyncedAt)} ({(secretsStatus.railway.lastSyncedKeys || []).join(', ')}).
            </div>
          )}
          {secretsStatus.railway?.lastSyncStatus === 'error' && secretsStatus.railway?.lastError && (
            <div className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-1.5 rounded-lg">
              Last Railway sync notice: {secretsStatus.railway.lastError}
            </div>
          )}

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Environment Secret</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Active Source</th>
                  <th className="px-3 py-2 text-right">Readiness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(secretsStatus.checklist || []).map((item: any) => (
                  <tr key={item.key}>
                    <td className="px-3 py-1.5 font-mono-tabular font-medium text-slate-900 dark:text-white">{item.key}</td>
                    <td className="px-3 py-1.5 text-slate-500">{item.group}</td>
                    <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">{item.source}</td>
                    <td className="px-3 py-1.5 text-right">
                      {item.isSet ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Ready
                        </span>
                      ) : (
                        <span className="text-slate-400 font-medium">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Chrome Extension & Firm Sync Token Hub */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                EASYFIRMS Portal Sync — Shared Multi-Device Chrome Extension
              </div>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                Directly verifies GST &amp; Income Tax filings through Chrome without external GSP/ITR API keys. Copy your single Shared Sync Token across unlimited office desktops and laptops — whichever PC is online automatically picks saved client logins, handles CAPTCHA/OTP cleanly, and updates tasks in real time.
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-semibold ${extState.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {extState.connected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {extState.connected
                    ? `${extState.activeDeviceCount || 1} Device${(extState.activeDeviceCount || 1) === 1 ? '' : 's'} Connected`
                    : 'All Devices Offline (Waiting for Heartbeat)'}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-500 font-mono-tabular">
                  {extState.lastSeenAt ? `Last ping ${formatHeartbeatTime(extState.lastSeenAt)}` : 'Not paired yet'}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-600 dark:text-slate-300 font-mono-tabular">
                  {extState.stats.queued} Queued · {extState.stats.inProgress} Running · {extState.stats.finished} Verified
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadExtension}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingZip ? 'Packaging ZIP...' : 'Download Chrome Extension (.zip)'}
          </button>
        </div>

        {/* Single Persistent Shared Sync Token */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                <span>Shared Multi-Device Sync Token</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Reuse this single token on every staff computer or browser — click Copy Sync Token (or Reveal) before pasting into Chrome.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTokenRevealed((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg font-medium whitespace-nowrap"
              >
                {tokenRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {tokenRevealed ? 'Mask' : 'Reveal'}
              </button>
              <button
                type="button"
                disabled={!extState.sharedToken?.rawToken}
                onClick={copySharedSyncToken}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap"
              >
                {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedToken ? 'Copied' : 'Copy Sync Token'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRotate((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg font-medium whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Rotate Token
              </button>
            </div>
          </div>

          <div
            className={`font-mono-tabular text-[11px] px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 break-all ${
              tokenRevealed ? 'select-all' : 'select-none text-slate-500'
            }`}
          >
            {extState.sharedToken
              ? tokenRevealed
                ? extState.sharedToken.rawToken
                : `${extState.sharedToken.tokenPrefix} · •••••••••••••••••••••••••••••••••••••••• (use Copy Sync Token)`
              : 'Loading workspace Sync Token...'}
          </div>

          {confirmRotate && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/25 flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-900 dark:text-amber-200">
                Rotating replaces the global Sync Token immediately. Existing Chrome Extensions must paste the new token to stay connected.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmRotate(false)}
                  className="px-3 py-1 border border-slate-300 dark:border-slate-700 rounded font-medium bg-white dark:bg-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rotatingToken}
                  onClick={rotateSharedSyncToken}
                  className="px-3 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded font-semibold"
                >
                  {rotatingToken ? 'Rotating...' : 'Confirm Rotate'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Connected Devices List */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-3 py-2">Connected Device</th>
                <th className="px-3 py-2">Device ID</th>
                <th className="px-3 py-2">Last Heartbeat</th>
                <th className="px-3 py-2">Last Job Claimed</th>
                <th className="px-3 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {extState.devices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                    No Chrome Extension devices paired yet. Download the ZIP above and paste the Shared Sync Token into Chrome on any office computer.
                  </td>
                </tr>
              ) : (
                extState.devices.map((dev) => (
                  <tr key={dev.deviceId}>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Laptop className="w-3.5 h-3.5 text-slate-400" />
                      <span>{dev.deviceName}</span>
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">{dev.deviceId.slice(0, 14)}</td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">
                      {dev.lastSeenAt ? formatHeartbeatTime(dev.lastSeenAt) : '—'}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">
                      {dev.lastClaimedAt ? formatHeartbeatTime(dev.lastClaimedAt) : 'Idle'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {dev.online ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Online
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400 font-medium">
                          <Clock className="w-3 h-3" /> Offline
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
          <span><strong>Setup:</strong> 1. Download &amp; unzip extension</span>
          <span aria-hidden="true">·</span>
          <span>2. Open <span className="font-mono-tabular">chrome://extensions</span> &amp; enable Developer mode</span>
          <span aria-hidden="true">·</span>
          <span>3. Click Load unpacked &amp; select folder</span>
          <span aria-hidden="true">·</span>
          <span>4. Paste the same Shared Sync Token on every staff Chrome browser</span>
        </div>
      </div>

      {/* Multi-API-Key Integrations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((row) => {
          const connected = row.status === 'Connected';
          const isTrigis = row.provider === 'TrigisAPI';
          const isR2 = row.provider === 'Cloudflare R2';
          const isD1 = row.provider === 'Cloudflare D1';
          const isS3Storage = isTrigis || isR2;
          const isCapacityTrackable = isS3Storage || isD1;
          const isMessaging = row.provider === 'RichAutomate' || row.provider === 'WhatsApp';
          const isAssignable = row.is_assignable ?? canAssignProvider(row.provider);
          const keys: any[] = Array.isArray(row.keys) ? row.keys : [];
          return (
            <div key={row.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center shrink-0">
                      {isS3Storage ? (
                        <HardDrive className="w-4 h-4" />
                      ) : isD1 ? (
                        <Database className="w-4 h-4" />
                      ) : row.provider === 'Brevo Email' ? (
                        <Mail className="w-4 h-4" />
                      ) : isMessaging ? (
                        <MessageSquare className="w-4 h-4" />
                      ) : row.provider === 'Razorpay' || row.provider === 'FamGateway' ? (
                        <CreditCard className="w-4 h-4" />
                      ) : row.provider === 'Railway' || row.provider === 'Netlify' ? (
                        <Shield className="w-4 h-4" />
                      ) : (
                        <Cloud className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-sm flex items-center gap-2">
                        <span>{row.provider}</span>
                        <span className="text-[11px] font-mono-tabular font-normal text-slate-400">
                          {keys.length} {keys.length === 1 ? 'key' : 'keys'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {isTrigis
                          ? 'Primary storage & structured DB snapshots for ALL users. Auto-shifts across Trigis keys and fails over to Cloudflare R2 + Cloudflare D1 when full.'
                          : isR2
                            ? 'Secondary/failover object storage & mirrored DB snapshots for all firms when TrigisAPI keys reach capacity.'
                            : isD1
                              ? 'SQL relational database failover target when TrigisAPI keys reach capacity. Connected via Cloudflare Account ID, D1 Database ID & API Token.'
                              : row.provider === 'RichAutomate'
                                ? 'Primary bulk WhatsApp engine for the first 90 free messages once per paid firm (API Key, Sender/Instance ID & Base URL).'
                                : row.provider === 'WhatsApp'
                                  ? 'WhatsApp Cloud API fallback for bulk & automated messages after a paid firm uses its 90 free RichAutomate messages.'
                                  : row.provider === 'Brevo Email'
                                    ? 'Brevo Transactional API v3 (primary) with Brevo SMTP failover (smtp-relay.brevo.com). Powers Signup OTPs, Password Resets, Bulk Campaigns, Reminders & Fee Receipts.'
                                    : row.provider === 'FamGateway'
                                      ? 'Global FamGateway UPI payment gateway (API Key, FAM ID, Merchant VPA & Webhook Secret) unified across Cloud Vault and Host Variables.'
                                      : row.provider === 'Netlify'
                                        ? 'Global Netlify site sync (Personal Access Token + Site ID) to push bootstrap storage & encryption variables directly to Netlify Environment Variables.'
                                        : row.provider === 'Railway'
                                          ? 'Global Railway deployment target (API Token, Project ID, Environment ID & Service ID) used to push UI-saved secrets directly to Railway.'
                                          : row.provider === 'Razorpay'
                                            ? 'Global platform payment gateway credentials (shared across checkout; not per-firm scoped).'
                                            : 'Manage primary and fallback API keys encrypted with AES-256-GCM'}
                      </div>
                    </div>
                  </div>
                  <StatusText status={row.status} />
                </div>

                {row.last_error && (
                  <div className="text-[11px] text-red-600 bg-red-50 dark:bg-red-950/30 px-2.5 py-1.5 rounded">
                    {row.last_error}
                  </div>
                )}

                {/* Saved API Keys List */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  {keys.length === 0 ? (
                    <div className="px-3 py-2.5 text-[11px] text-slate-500">
                      No API keys saved yet. Add one or more keys to enable {row.provider}.
                    </div>
                  ) : (
                    keys.map((k) => {
                      const busy = busyKeyId === k.id;
                      const usedMb = ((Number(k.used_bytes || 0)) / (1024 * 1024)).toFixed(2);
                      const capMb = Number(k.capacity_mb || 0);
                      const targetValue =
                        k.assignment_scope === 'firm' && k.assigned_firm_id ? `firm:${k.assigned_firm_id}` : 'free_trial';
                      return (
                        <div key={k.id} className="px-3 py-2.5 flex flex-col gap-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-slate-900 dark:text-white truncate">{k.label}</span>
                                {k.status === 'Full' ? (
                                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                    · Full (Shifted)
                                  </span>
                                ) : k.status === 'Unverified' ? (
                                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                    {k.is_active ? '· Active (Unverified)' : '· Unverified'}
                                  </span>
                                ) : k.is_active ? (
                                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    · Active
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">· Standby</span>
                                )}
                                {k.status === 'Error' && (
                                  <span className="text-[11px] font-medium text-red-600">· Error</span>
                                )}
                                {k.needs_reencrypt && (
                                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                    · Re-save Required
                                  </span>
                                )}
                                {isAssignable && (
                                  <span
                                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                      k.assignment_scope === 'firm' && k.assigned_firm_id
                                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {k.assignment_scope === 'firm' && k.assigned_firm_id
                                      ? `Paid Firm · ${k.assigned_firm_name || k.assigned_firm_id}`
                                      : 'Common · Free Trial'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-slate-500 truncate mt-0.5">
                                {k.key_preview}
                                {k.endpoint_or_target ? ` · ${k.endpoint_or_target}` : ''}
                                {isCapacityTrackable ? ` · ${usedMb} MB${capMb > 0 ? ` / ${capMb} MB` : ' (Unlimited cap)'}` : ''}
                              </div>
                              {k.last_error && (
                                <div className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 truncate" title={k.last_error}>
                                  {k.last_error}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!k.is_active && k.status !== 'Full' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => activateKey(row.provider, k.id)}
                                  className="px-2 py-1 text-[11px] font-medium border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                >
                                  Set Active
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => testKey(row.provider, k.id)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
                                title="Test key"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => deleteKey(row.provider, k.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                                title="Delete key"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isAssignable && (
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70">
                              <span className="text-[11px] text-slate-500">Assigned Target:</span>
                              <select
                                disabled={busy}
                                value={targetValue}
                                onChange={(e) => assignKeyTarget(row.provider, k.id, e.target.value)}
                                className="max-w-[230px] px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                              >
                                <option value="free_trial">Common Free Trial Pool</option>
                                {paidFirms.length > 0 && (
                                  <optgroup label="Specific Paid Firm">
                                    {paidFirms.map((f) => (
                                      <option key={f.id} value={`firm:${f.id}`}>
                                        {f.name} ({f.plan_code})
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                {k.assignment_scope === 'firm' &&
                                  k.assigned_firm_id &&
                                  !paidFirms.some((f) => f.id === k.assigned_firm_id) && (
                                    <option value={`firm:${k.assigned_firm_id}`}>
                                      {k.assigned_firm_name || k.assigned_firm_id}
                                    </option>
                                  )}
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-400">
                  {row.connected_by
                    ? `By ${row.connected_by}`
                    : isTrigis
                      ? 'Add TrigisAPI key (Zero local disk storage)'
                      : isR2
                        ? 'Standby object failover target'
                        : isD1
                          ? 'Standby SQL failover target'
                          : 'Not connected'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {(isTrigis || isD1) && (
                    <button
                      type="button"
                      disabled={syncingDb}
                      onClick={syncTrigisDb}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncingDb ? 'animate-spin' : ''}`} />
                      {syncingDb ? 'Syncing DB...' : 'Sync DB'}
                    </button>
                  )}
                  {connected && (
                    <button
                      type="button"
                      onClick={() => disconnect(row.provider)}
                      className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-red-600"
                    >
                      Disconnect
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openAddKeyModal(row.provider, keys.length)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add API Key
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={Boolean(activeProvider)}
        onClose={() => setActiveProvider(null)}
        title={`Add API Key · ${activeProvider || ''}`}
      >
        {activeProvider === 'TrigisAPI' || activeProvider === 'Cloudflare R2' ? (
          <form onSubmit={addS3StorageKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              {activeProvider === 'TrigisAPI'
                ? 'Add one or more TrigisAPI (Tigris S3-compatible) keys. When a key reaches its capacity limit, uploads automatically shift to the next TrigisAPI key, then to Cloudflare R2.'
                : 'Add Cloudflare R2 S3-compatible credentials used automatically whenever all TrigisAPI storage keys are full.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Key Label *</label>
                <input
                  required
                  value={trigisForm.label}
                  onChange={(e) => setTrigisForm({ ...trigisForm, label: e.target.value })}
                  placeholder={activeProvider === 'Cloudflare R2' ? 'e.g. R2 Overflow Bucket' : 'e.g. Primary Production TrigisAPI'}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Key Capacity Limit (MB, 0 = Unlimited)</label>
                <input
                  type="number"
                  min={0}
                  value={trigisForm.capacityMb}
                  onChange={(e) => setTrigisForm({ ...trigisForm, capacityMb: e.target.value })}
                  placeholder="0"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                />
              </div>
            </div>
            {activeProvider === 'Cloudflare R2' && (
              <div>
                <label className="block font-medium mb-1">Cloudflare Account ID *</label>
                <input
                  required={!trigisForm.endpoint}
                  value={trigisForm.accountId}
                  onChange={(e) => setTrigisForm({ ...trigisForm, accountId: e.target.value })}
                  placeholder="32-char Cloudflare Account ID"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Bucket Name *</label>
                <input
                  required
                  value={trigisForm.bucket}
                  onChange={(e) => setTrigisForm({ ...trigisForm, bucket: e.target.value })}
                  placeholder="easyfirms-vault"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Region</label>
                <input
                  value={trigisForm.region}
                  onChange={(e) => setTrigisForm({ ...trigisForm, region: e.target.value })}
                  placeholder="auto"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">
                {activeProvider === 'Cloudflare R2' ? 'Custom R2 Endpoint URL (Optional)' : 'TrigisAPI Endpoint URL'}
              </label>
              <input
                value={trigisForm.endpoint}
                onChange={(e) => setTrigisForm({ ...trigisForm, endpoint: e.target.value })}
                placeholder={
                  activeProvider === 'Cloudflare R2'
                    ? 'https://<account-id>.r2.cloudflarestorage.com'
                    : 'https://t3.storage.dev'
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Access Key ID *</label>
              <input
                required
                value={trigisForm.accessKeyId}
                onChange={(e) => setTrigisForm({ ...trigisForm, accessKeyId: e.target.value })}
                placeholder={activeProvider === 'Cloudflare R2' ? 'R2 Access Key ID' : 'tid_...'}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Secret Access Key *</label>
              <input
                type="password"
                required
                value={trigisForm.secretAccessKey}
                onChange={(e) => setTrigisForm({ ...trigisForm, secretAccessKey: e.target.value })}
                placeholder={activeProvider === 'Cloudflare R2' ? 'R2 Secret Access Key' : 'tsec_...'}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            {canAssignProvider(activeProvider) && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
                <label className="block font-semibold text-slate-700 dark:text-slate-200">
                  Key Assignment Scope
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentTarget({ assignmentScope: 'free_trial', assignedFirmId: '' })}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'free_trial'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Common Free Trial Pool
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignmentTarget({
                        assignmentScope: 'firm',
                        assignedFirmId: assignmentTarget.assignedFirmId || paidFirms[0]?.id || '',
                      })
                    }
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'firm'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Specific Paid Firm
                  </button>
                </div>
                {assignmentTarget.assignmentScope === 'firm' && (
                  <select
                    required
                    value={assignmentTarget.assignedFirmId}
                    onChange={(e) =>
                      setAssignmentTarget({ assignmentScope: 'firm', assignedFirmId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">Select paid firm...</option>
                    {paidFirms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.plan_code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trigisForm.verifyLive}
                  onChange={(e) => setTrigisForm({ ...trigisForm, verifyLive: e.target.checked })}
                />
                <span>Verify live {activeProvider} bucket handshake (auto-tries virtual-hosted &amp; path-style URLs)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trigisForm.setActive}
                  onChange={(e) => setTrigisForm({ ...trigisForm, setActive: e.target.checked })}
                />
                <span>Activate this {activeProvider} key immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && trigisForm.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitS3StorageKey(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {testing ? `Verifying ${activeProvider}...` : `Save ${activeProvider} Key`}
              </button>
            </div>
          </form>
        ) : activeProvider === 'Cloudflare D1' ? (
          <form onSubmit={addCloudflareD1Key} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Connect a Cloudflare D1 relational SQL database via REST API as an automatic database failover target whenever TrigisAPI keys reach capacity.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Key Label *</label>
                <input
                  required
                  value={d1Form.label}
                  onChange={(e) => setD1Form({ ...d1Form, label: e.target.value })}
                  placeholder="e.g. Cloudflare D1 Failover DB"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Capacity Limit (MB, 0 = Unlimited)</label>
                <input
                  type="number"
                  min={0}
                  value={d1Form.capacityMb}
                  onChange={(e) => setD1Form({ ...d1Form, capacityMb: e.target.value })}
                  placeholder="500"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Cloudflare Account ID *</label>
              <input
                required
                value={d1Form.accountId}
                onChange={(e) => setD1Form({ ...d1Form, accountId: e.target.value })}
                placeholder="32-char hex Cloudflare Account ID"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">D1 Database ID *</label>
              <input
                required
                value={d1Form.databaseId}
                onChange={(e) => setD1Form({ ...d1Form, databaseId: e.target.value })}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Cloudflare API Token (D1 Edit Permission) *</label>
              <input
                type="password"
                required
                value={d1Form.apiToken}
                onChange={(e) => setD1Form({ ...d1Form, apiToken: e.target.value })}
                placeholder="cfut_... or Cloudflare D1 scoped API Token"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={d1Form.verifyLive}
                  onChange={(e) => setD1Form({ ...d1Form, verifyLive: e.target.checked })}
                />
                <span>Verify live Cloudflare D1 SQL REST API handshake</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={d1Form.setActive}
                  onChange={(e) => setD1Form({ ...d1Form, setActive: e.target.checked })}
                />
                <span>Activate this Cloudflare D1 target immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && d1Form.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitCloudflareD1Key(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {testing ? 'Verifying Cloudflare D1...' : 'Save Cloudflare D1 Key'}
              </button>
            </div>
          </form>
        ) : activeProvider === 'Brevo Email' ? (
          <form onSubmit={addBrevoKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Configure Brevo Transactional API v3 (primary) and/or Brevo SMTP Relay (automatic failover) with your verified sender address for OTPs and firm automations.
            </p>
            <div>
              <label className="block font-medium mb-1">Delivery Mode *</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'api', label: 'Brevo API (Railway)' },
                  { id: 'both', label: 'API + SMTP Pair' },
                  { id: 'smtp', label: 'Brevo SMTP Only' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBrevoForm({ ...brevoForm, mode: opt.id as 'api' | 'smtp' | 'both' })}
                    className={`px-3 py-2 rounded-lg border font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      brevoForm.mode === opt.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Use <strong>Brevo API (HTTPS port 443)</strong> on Railway Free/Hobby plans where outbound SMTP ports (587/465) are blocked.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Key Label *</label>
                <input
                  required
                  value={brevoForm.label}
                  onChange={(e) => setBrevoForm({ ...brevoForm, label: e.target.value })}
                  placeholder="e.g. Primary Brevo Email Key"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Sender Display Name</label>
                <input
                  value={brevoForm.senderName}
                  onChange={(e) => setBrevoForm({ ...brevoForm, senderName: e.target.value })}
                  placeholder="EASYFIRMS"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Verified Sender Email *</label>
              <input
                type="email"
                required
                value={brevoForm.senderEmail}
                onChange={(e) => setBrevoForm({ ...brevoForm, senderEmail: e.target.value })}
                placeholder="noreply@yourdomain.com"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Must be a verified sender or authenticated domain in your Brevo account.
              </p>
            </div>
            {(brevoForm.mode === 'api' || brevoForm.mode === 'both') && (
              <div>
                <label className="block font-medium mb-1">Brevo API Key (xkeysib-...) *</label>
                <input
                  required
                  type="password"
                  value={brevoForm.apiKey}
                  onChange={(e) => setBrevoForm({ ...brevoForm, apiKey: e.target.value })}
                  placeholder="xkeysib-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            )}
            {(brevoForm.mode === 'smtp' || brevoForm.mode === 'both') && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Brevo SMTP Relay Credentials {brevoForm.mode === 'both' ? '(Automatic Failover)' : ''}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium mb-1">SMTP Host *</label>
                    <input
                      required
                      value={brevoForm.smtpHost}
                      onChange={(e) => setBrevoForm({ ...brevoForm, smtpHost: e.target.value })}
                      placeholder="smtp-relay.brevo.com"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Port *</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={65535}
                      value={brevoForm.smtpPort}
                      onChange={(e) => setBrevoForm({ ...brevoForm, smtpPort: e.target.value })}
                      placeholder="587"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Brevo SMTP Login *</label>
                    <input
                      required
                      value={brevoForm.smtpUser}
                      onChange={(e) => setBrevoForm({ ...brevoForm, smtpUser: e.target.value })}
                      placeholder="88xxxx001@smtp-brevo.com"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Brevo SMTP Key *</label>
                    <input
                      type="password"
                      required
                      value={brevoForm.smtpPass}
                      onChange={(e) => setBrevoForm({ ...brevoForm, smtpPass: e.target.value })}
                      placeholder="xsmtpsib-xxxxxxxxxxxxxxxx"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                    />
                  </div>
                </div>
              </div>
            )}
            {canAssignProvider(activeProvider) && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
                <label className="block font-semibold text-slate-700 dark:text-slate-200">
                  Key Assignment Scope
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentTarget({ assignmentScope: 'free_trial', assignedFirmId: '' })}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'free_trial'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Common Free Trial Pool
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignmentTarget({
                        assignmentScope: 'firm',
                        assignedFirmId: assignmentTarget.assignedFirmId || paidFirms[0]?.id || '',
                      })
                    }
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'firm'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Specific Paid Firm
                  </button>
                </div>
                {assignmentTarget.assignmentScope === 'firm' && (
                  <select
                    required
                    value={assignmentTarget.assignedFirmId}
                    onChange={(e) =>
                      setAssignmentTarget({ assignmentScope: 'firm', assignedFirmId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">Select paid firm...</option>
                    {paidFirms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.plan_code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brevoForm.verifyLive}
                  onChange={(e) => setBrevoForm({ ...brevoForm, verifyLive: e.target.checked })}
                />
                <span>Verify Brevo API / SMTP connection live before saving</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brevoForm.setActive}
                  onChange={(e) => setBrevoForm({ ...brevoForm, setActive: e.target.checked })}
                />
                <span>Activate this Brevo credential immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && brevoForm.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitBrevoKey(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold whitespace-nowrap shrink-0"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
              >
                {testing ? 'Verifying Brevo...' : 'Save Brevo Credentials'}
              </button>
            </div>
          </form>
        ) : activeProvider === 'RichAutomate' ? (
          <form onSubmit={addRichAutomateKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Primary WhatsApp bulk messaging engine used for the first 90 free messages once per paid firm before automatically shifting to WhatsApp Cloud API.
            </p>
            <div>
              <label className="block font-medium mb-1">Key Label *</label>
              <input
                required
                value={richForm.label}
                onChange={(e) => setRichForm({ ...richForm, label: e.target.value })}
                placeholder="e.g. Primary RichAutomate Key"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">RichAutomate API Key *</label>
              <input
                required
                type="password"
                value={richForm.apiKey}
                onChange={(e) => setRichForm({ ...richForm, apiKey: e.target.value })}
                placeholder="ra_live_..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Sender / Instance ID</label>
              <input
                value={richForm.senderId}
                onChange={(e) => setRichForm({ ...richForm, senderId: e.target.value })}
                placeholder="e.g. inst_easyfirms_01"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Base Endpoint URL (HTTPS) *</label>
              <input
                required
                type="url"
                value={richForm.baseUrl}
                onChange={(e) => setRichForm({ ...richForm, baseUrl: e.target.value })}
                placeholder="https://richautomate.in/api/v1"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            {canAssignProvider(activeProvider) && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
                <label className="block font-semibold text-slate-700 dark:text-slate-200">
                  Key Assignment Scope
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentTarget({ assignmentScope: 'free_trial', assignedFirmId: '' })}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'free_trial'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Common Free Trial Pool
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignmentTarget({
                        assignmentScope: 'firm',
                        assignedFirmId: assignmentTarget.assignedFirmId || paidFirms[0]?.id || '',
                      })
                    }
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'firm'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Specific Paid Firm
                  </button>
                </div>
                {assignmentTarget.assignmentScope === 'firm' && (
                  <select
                    required
                    value={assignmentTarget.assignedFirmId}
                    onChange={(e) =>
                      setAssignmentTarget({ assignmentScope: 'firm', assignedFirmId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">Select paid firm...</option>
                    {paidFirms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.plan_code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={richForm.setActive}
                onChange={(e) => setRichForm({ ...richForm, setActive: e.target.checked })}
              />
              <span>Activate this RichAutomate key immediately</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setActiveProvider(null)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button disabled={testing} className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                {testing ? 'Saving...' : 'Save RichAutomate Key'}
              </button>
            </div>
          </form>
        ) : activeProvider === 'FamGateway' ? (
          <form onSubmit={addFamGatewayKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Configure your live FamGateway API credentials (<span className="font-mono">X-Api-Key</span> + optional <span className="font-mono">FAM_ID</span>) or enter your real Merchant UPI VPA for direct scannable QR generation. Saved encrypted in Cloud DB and unified with Railway Variables.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Key Label *</label>
                <input
                  required
                  value={famForm.label}
                  onChange={(e) => setFamForm({ ...famForm, label: e.target.value })}
                  placeholder="e.g. Primary FamGateway UPI"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Merchant FAM ID (Optional)</label>
                <input
                  value={famForm.famId}
                  onChange={(e) => setFamForm({ ...famForm, famId: e.target.value })}
                  placeholder="Optional for X-Api-Key accounts"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">
                FamGateway API Key {famForm.merchantVpa.trim() ? '(Optional if using Direct VPA)' : '*'}
              </label>
              <input
                required={!famForm.merchantVpa.trim()}
                type="password"
                value={famForm.apiKey}
                onChange={(e) => setFamForm({ ...famForm, apiKey: e.target.value })}
                placeholder="fg_live_... or FamGateway X-Api-Key"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  Merchant UPI VPA {famForm.apiKey.trim() ? '(Optional Fallback)' : '*'}
                </label>
                <input
                  value={famForm.merchantVpa}
                  onChange={(e) => setFamForm({ ...famForm, merchantVpa: e.target.value })}
                  placeholder="yourname@okaxis or yourname@fam"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Base URL (HTTPS) *</label>
                <input
                  required
                  type="url"
                  value={famForm.baseUrl}
                  onChange={(e) => setFamForm({ ...famForm, baseUrl: e.target.value })}
                  placeholder="https://famgateway.in"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Webhook HMAC Secret (Optional)</label>
              <input
                type="password"
                value={famForm.webhookSecret}
                onChange={(e) => setFamForm({ ...famForm, webhookSecret: e.target.value })}
                placeholder="whsec_... (defaults to API Key if blank)"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={famForm.verifyLive}
                  onChange={(e) => setFamForm({ ...famForm, verifyLive: e.target.checked })}
                />
                <span>Verify live FamGateway API credentials before saving (when API Key is entered)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={famForm.setActive}
                  onChange={(e) => setFamForm({ ...famForm, setActive: e.target.checked })}
                />
                <span>Activate this FamGateway credential immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && famForm.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitFamGatewayKey(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {testing ? 'Verifying FamGateway...' : 'Save FamGateway UPI'}
              </button>
            </div>
          </form>
        ) : activeProvider === 'Railway' ? (
          <form onSubmit={addRailwayKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Link your Railway Project &amp; Environment so Super Admin can push unified secrets directly to live Railway Variables via GraphQL API v2.
            </p>
            <div>
              <label className="block font-medium mb-1">Key Label *</label>
              <input
                required
                value={railwayForm.label}
                onChange={(e) => setRailwayForm({ ...railwayForm, label: e.target.value })}
                placeholder="e.g. Production Railway Service"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Railway Project / Account API Token *</label>
              <input
                required
                type="password"
                value={railwayForm.apiToken}
                onChange={(e) => setRailwayForm({ ...railwayForm, apiToken: e.target.value })}
                placeholder="Railway Bearer API Token"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Project ID *</label>
                <input
                  required
                  value={railwayForm.projectId}
                  onChange={(e) => setRailwayForm({ ...railwayForm, projectId: e.target.value })}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Environment ID *</label>
                <input
                  required
                  value={railwayForm.environmentId}
                  onChange={(e) => setRailwayForm({ ...railwayForm, environmentId: e.target.value })}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Service ID (Recommended)</label>
              <input
                value={railwayForm.serviceId}
                onChange={(e) => setRailwayForm({ ...railwayForm, serviceId: e.target.value })}
                placeholder="Leave blank for shared environment variables"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={railwayForm.verifyLive}
                  onChange={(e) => setRailwayForm({ ...railwayForm, verifyLive: e.target.checked })}
                />
                <span>Verify Railway GraphQL project &amp; environment access before saving</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={railwayForm.setActive}
                  onChange={(e) => setRailwayForm({ ...railwayForm, setActive: e.target.checked })}
                />
                <span>Activate this Railway target immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && railwayForm.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitRailwayKey(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {testing ? 'Verifying Railway...' : 'Save Railway Sync'}
              </button>
            </div>
          </form>
        ) : activeProvider === 'Netlify' ? (
          <form onSubmit={addNetlifyKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              Link your Netlify site so Super Admin can push storage bootstrap &amp; encryption variables directly into Netlify Environment Variables via the Netlify REST API.
            </p>
            <div>
              <label className="block font-medium mb-1">Key Label *</label>
              <input
                required
                value={netlifyForm.label}
                onChange={(e) => setNetlifyForm({ ...netlifyForm, label: e.target.value })}
                placeholder="e.g. Production Netlify Site"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Netlify Personal Access Token *</label>
              <input
                required
                type="password"
                value={netlifyForm.authToken}
                onChange={(e) => setNetlifyForm({ ...netlifyForm, authToken: e.target.value })}
                placeholder="nfp_..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Netlify Site ID (API ID) *</label>
              <input
                required
                value={netlifyForm.siteId}
                onChange={(e) => setNetlifyForm({ ...netlifyForm, siteId: e.target.value })}
                placeholder="a1b2c3d4-e5f6-7890-abcd-ef1234567890"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Found in Netlify under Site configuration → General → Site details → Site ID.
              </p>
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={netlifyForm.verifyLive}
                  onChange={(e) => setNetlifyForm({ ...netlifyForm, verifyLive: e.target.checked })}
                />
                <span>Verify Netlify site access before saving</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={netlifyForm.setActive}
                  onChange={(e) => setNetlifyForm({ ...netlifyForm, setActive: e.target.checked })}
                />
                <span>Activate this Netlify target immediately</span>
              </label>
            </div>
            {keyModalError && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1.5">
                <div className="flex items-start gap-2 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Live verification could not complete</span>
                </div>
                <p className="text-[11px] leading-relaxed">{keyModalError}</p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={testing}
                onClick={() => setActiveProvider(null)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              {keyModalError && keyModalCanSaveUnverified && netlifyForm.verifyLive && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => submitNetlifyKey(true)}
                  className="px-4 py-2 border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg font-semibold"
                >
                  Save Key Anyway (Unverified)
                </button>
              )}
              <button
                type="submit"
                disabled={testing}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
              >
                {testing ? 'Verifying Netlify...' : 'Save Netlify Sync'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={addGenericKey} className="space-y-3 text-xs">
            <p className="text-slate-500">
              {`Store multiple named API keys for ${activeProvider} and switch the active key anytime without losing prior keys.`}
            </p>
            <div>
              <label className="block font-medium mb-1">Key Label *</label>
              <input
                required
                value={genericForm.label}
                onChange={(e) => setGenericForm({ ...genericForm, label: e.target.value })}
                placeholder="e.g. Primary Production Key"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">API Key / Token / Client ID *</label>
              <input
                required
                type="password"
                value={genericForm.apiKey}
                onChange={(e) => setGenericForm({ ...genericForm, apiKey: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Sender / Endpoint / Phone ID
              </label>
              <input
                value={genericForm.endpointOrSender}
                onChange={(e) => setGenericForm({ ...genericForm, endpointOrSender: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            {canAssignProvider(activeProvider) && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
                <label className="block font-semibold text-slate-700 dark:text-slate-200">
                  Key Assignment Scope
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignmentTarget({ assignmentScope: 'free_trial', assignedFirmId: '' })}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'free_trial'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Common Free Trial Pool
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAssignmentTarget({
                        assignmentScope: 'firm',
                        assignedFirmId: assignmentTarget.assignedFirmId || paidFirms[0]?.id || '',
                      })
                    }
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      assignmentTarget.assignmentScope === 'firm'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Specific Paid Firm
                  </button>
                </div>
                {assignmentTarget.assignmentScope === 'firm' && (
                  <select
                    required
                    value={assignmentTarget.assignedFirmId}
                    onChange={(e) =>
                      setAssignmentTarget({ assignmentScope: 'firm', assignedFirmId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="">Select paid firm...</option>
                    {paidFirms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.plan_code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={genericForm.setActive}
                onChange={(e) => setGenericForm({ ...genericForm, setActive: e.target.checked })}
              />
              <span>Activate this API key immediately</span>
            </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setActiveProvider(null)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
                  Cancel
                </button>
                <button disabled={testing} className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
                  {testing ? 'Verifying & Saving...' : 'Save API Key'}
                </button>
              </div>
            </form>
          )}
      </Modal>

      <Modal
        open={saPassModalOpen}
        onClose={() => setSaPassModalOpen(false)}
        title="Update Super Admin Password (Cloud DB + Railway)"
      >
        <form onSubmit={handleUpdateSaPassword} className="space-y-3 text-xs">
          <p className="text-slate-500">
            Updates the Super Admin (`admin@easyfirms.in`) password hash immediately in Cloud DB and pushes `SUPERADMIN_PASSWORD` to Railway Variables when Railway Sync is connected.
          </p>
          <div>
            <label className="block font-medium mb-1">Current Super Admin Password *</label>
            <input
              required
              type="password"
              value={saPassForm.currentPassword}
              onChange={(e) => setSaPassForm({ ...saPassForm, currentPassword: e.target.value })}
              placeholder="Enter current password"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">New Super Admin Password *</label>
            <input
              required
              minLength={8}
              type="password"
              value={saPassForm.newPassword}
              onChange={(e) => setSaPassForm({ ...saPassForm, newPassword: e.target.value })}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={saPassForm.syncToRailway}
              onChange={(e) => setSaPassForm({ ...saPassForm, syncToRailway: e.target.checked })}
            />
            <span>Push new `SUPERADMIN_PASSWORD` to live Railway variables immediately</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingSaPass}
              onClick={() => setSaPassModalOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSaPass}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold"
            >
              {savingSaPass ? 'Updating & Syncing...' : 'Update Super Admin Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AccountBillingPage() {
  const { notify } = useToast();
  const { isSuperAdmin, role } = useAuth();
  const navigate = useNavigate();
  const canManageBilling = Boolean(isSuperAdmin || role === 'Admin');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .get('/billing')
      .then(setData)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [canManageBilling]);

  if (!canManageBilling) {
    return (
      <div className="max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <ShieldCheck className="w-4 h-4" /> Firm Admin Access Required
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">Billing Restricted to Practice Owners</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Only a Firm Admin or Super Admin can manage subscription plans, FamGateway UPI checkout, or cloud vault storage packs.
        </p>
        <button
          onClick={() => navigate('/pms/dashboard')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          Back to PMS Dashboard
        </button>
      </div>
    );
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Subscription &amp; Cloud Storage Billing</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Current Plan: <strong>{data?.firm?.plan_code === 'free_trial' ? '7-Day Free Trial (2 GB)' : data?.firm?.plan_code}</strong> · Storage Quota:{' '}
            <strong className="font-mono-tabular">{((data?.firm?.storage_quota_mb || 0) / 1024).toFixed(1)} GB</strong> · Trial/Valid Until:{' '}
            <strong className="font-mono-tabular">{formatDateDisplay(data?.firm?.trial_ends_at)}</strong>
          </p>
        </div>
        <button
          onClick={() => navigate('/checkout')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
        >
          <CreditCard className="w-3.5 h-3.5" /> Open FamGateway Checkout
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(data?.plans || []).map((p: any) => {
          const active = data?.firm?.plan_code === p.code;
          return (
            <div
              key={p.code}
              className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                active ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</div>
                <div className="text-2xl font-extrabold font-mono-tabular text-blue-700 dark:text-blue-400 mt-2">
                  {formatINR(p.priceInr)}{' '}
                  <span className="text-xs font-normal text-slate-500">/ year (No GST)</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-2 font-medium">
                  {p.subtitle || `${p.maxUsers || 'Unlimited'} Users · ${p.maxClients} Clients · ${(p.storageMb / 1024).toFixed(0)} GB Storage`}
                </div>
                <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {(p.storageMb / 1024).toFixed(0)} GB Encrypted Cloud Storage
                </div>
              </div>
              <button
                disabled={active}
                onClick={() => navigate(`/checkout?plan=${encodeURIComponent(p.code)}`)}
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {active ? 'Current Plan' : data?.famGatewayConfigured ? 'Buy Now via FamGateway' : 'Buy Now (FamGateway UPI)'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">Need Extra Cloud Vault Capacity?</div>
          <p className="text-xs text-slate-500 mt-0.5">Add +2 GB encrypted storage pack at ₹118 (₹59/GB) instantly via FamGateway UPI.</p>
        </div>
        <button
          onClick={() => navigate('/checkout?extraStorageGb=2')}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <CreditCard className="w-3.5 h-3.5" /> Add +2 GB Storage (₹118)
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
          <span>FamGateway Payment Transactions</span>
          <span className="text-[11px] font-normal text-slate-500">Zero-fee P2P UPI Checkout</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Order ID</th>
                <th className="px-4 py-2.5">Plan / Pack</th>
                <th className="px-4 py-2.5">Gateway</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.transactions || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No FamGateway payments recorded yet.
                  </td>
                </tr>
              ) : (
                (data?.transactions || []).map((tx: any) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-2.5 font-mono-tabular whitespace-nowrap">{formatDateDisplay(tx.created_at)}</td>
                    <td className="px-4 py-2.5 font-mono-tabular">{tx.gateway_order_id || tx.order_id}</td>
                    <td className="px-4 py-2.5">{tx.plan_code}</td>
                    <td className="px-4 py-2.5 uppercase text-[11px] font-medium text-slate-500">{tx.gateway || 'famgateway'}</td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">{formatINR(tx.amount_inr)}</td>
                    <td className="px-4 py-2.5 text-right"><StatusText status={tx.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
