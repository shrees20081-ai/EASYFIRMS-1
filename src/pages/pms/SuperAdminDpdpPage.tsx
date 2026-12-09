import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FileCheck2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api, formatDateDisplay } from '../../lib/api';
import { EmptyState, TableSkeleton, useToast } from '../../components/ui/SharedUI';

type TabKey = 'requests' | 'breaches' | 'logs';

export default function SuperAdminDpdpPage() {
  const { notify } = useToast();

  const [tab, setTab] = useState<TabKey>('requests');
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<any[]>([]);
  const [breaches, setBreaches] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [totalRetained, setTotalRetained] = useState(0);
  const [logSearch, setLogSearch] = useState('');

  // Log breach form
  const [breachTitle, setBreachTitle] = useState('');
  const [breachSeverity, setBreachSeverity] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');
  const [breachSummary, setBreachSummary] = useState('');
  const [breachContainment, setBreachContainment] = useState('');
  const [savingBreach, setSavingBreach] = useState(false);

  const [updatingReqId, setUpdatingReqId] = useState('');
  const [updatingBreachId, setUpdatingBreachId] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [reqRows, brRows, logRes] = await Promise.all([
        api.get('/superadmin/dpdp/requests'),
        api.get('/superadmin/dpdp/breaches'),
        api.get('/superadmin/dpdp/security-logs'),
      ]);
      setRequests(Array.isArray(reqRows) ? reqRows : []);
      setBreaches(Array.isArray(brRows) ? brRows : []);
      setLogs(Array.isArray(logRes?.logs) ? logRes.logs : []);
      setTotalRetained(Number(logRes?.totalRetainedCount || 0));
    } catch (err: any) {
      notify(err?.message || 'Unable to load DPDP compliance governance records', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const updateRequestStatus = async (id: string, status: string, resolutionNote?: string) => {
    setUpdatingReqId(id);
    try {
      await api.put(`/superadmin/dpdp/requests/${encodeURIComponent(id)}`, { status, resolutionNote });
      notify(`Request updated to ${status}`);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Update failed', 'error');
    } finally {
      setUpdatingReqId('');
    }
  };

  const handleCreateBreach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!breachTitle.trim() || !breachSummary.trim()) {
      notify('Incident title and summary are required.', 'error');
      return;
    }
    setSavingBreach(true);
    try {
      await api.post('/superadmin/dpdp/breaches', {
        title: breachTitle.trim(),
        severity: breachSeverity,
        summary: breachSummary.trim(),
        containmentActions: breachContainment.trim(),
      });
      setBreachTitle('');
      setBreachSummary('');
      setBreachContainment('');
      notify('Breach incident logged with 72-hour DPDP Board notification timer.');
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to log breach incident', 'error');
    } finally {
      setSavingBreach(false);
    }
  };

  const updateBreach = async (id: string, patch: Record<string, unknown>, msg: string) => {
    setUpdatingBreachId(id);
    try {
      await api.put(`/superadmin/dpdp/breaches/${encodeURIComponent(id)}`, patch);
      notify(msg);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Failed to update breach incident', 'error');
    } finally {
      setUpdatingBreachId('');
    }
  };

  const filteredLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.event_type} ${l.actor_email} ${l.target_resource} ${l.details} ${l.severity}`.toLowerCase().includes(q);
  });

  const openReqCount = requests.filter((r) => r.status === 'Submitted' || r.status === 'In Review').length;

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-16">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>DPDP Act 2023 &amp; Rules 2025 Governance</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Manage Data Principal correction/erasure/grievance requests, track 72-hour Data Protection Board breach SLAs (Rule 7), and inspect 365-day security event audit logs (Rule 6).
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Rights Requests</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-blue-700 dark:text-blue-400">
            {openReqCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{requests.length} total filed</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Breach Incidents Tracked</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
            {breaches.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Rule 7 · 72-hour SLA tracking</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Rule 6 Security Events</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {totalRetained}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Minimum 365-day retention</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Grievance Officer</div>
          <div className="text-sm font-bold mt-1 text-slate-900 dark:text-white">Adv. Priya Deshmukh</div>
          <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">grievance@easyfirms.in</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-6 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            tab === 'requests'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          Data Principal Requests ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('breaches')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            tab === 'breaches'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          72-Hour Breach Register ({breaches.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            tab === 'logs'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          Rule 6 Security Audit Logs ({logs.length})
        </button>
      </div>

      {tab === 'requests' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} cols={5} />
            </div>
          ) : requests.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title="No Data Principal requests yet"
              description="Correction, erasure, grievance, and access review requests submitted by firm users appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Requester &amp; Firm</th>
                    <th className="px-4 py-3 font-semibold">Type &amp; Status</th>
                    <th className="px-4 py-3 font-semibold">Details &amp; Hold Note</th>
                    <th className="px-4 py-3 font-semibold">Filed Date</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {requests.map((r) => (
                    <tr key={r.id} className="align-top">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{r.requester_name}</div>
                        <div className="text-[11px] font-mono-tabular text-slate-500">{r.requester_email}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{r.firm_name || r.firm_id}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium capitalize">{String(r.request_type).replace('_', ' ')}</div>
                        <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 mt-0.5">{r.status}</div>
                      </td>
                      <td className="px-4 py-3 max-w-md text-slate-600 dark:text-slate-300">
                        <div>{r.details}</div>
                        {r.statutory_hold_reason && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                            Hold until {r.statutory_hold_until}: {r.statutory_hold_reason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                        {formatDateDisplay(r.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={updatingReqId === r.id}
                            onClick={() => updateRequestStatus(r.id, 'In Review', 'Under DPO review')}
                            className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Review
                          </button>
                          <button
                            type="button"
                            disabled={updatingReqId === r.id}
                            onClick={() => updateRequestStatus(r.id, 'Fulfilled', 'Completed per DPDP SLA')}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold"
                          >
                            Fulfill
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'breaches' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateBreach}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              Log New Security / Breach Incident
            </h2>
            <div>
              <label className="block font-medium mb-1">Incident Title *</label>
              <input
                required
                value={breachTitle}
                onChange={(e) => setBreachTitle(e.target.value)}
                placeholder="e.g. Unauthorized credential access attempt"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Severity</label>
              <select
                value={breachSeverity}
                onChange={(e) => setBreachSeverity(e.target.value as any)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Incident Summary *</label>
              <textarea
                required
                rows={3}
                value={breachSummary}
                onChange={(e) => setBreachSummary(e.target.value)}
                placeholder="Scope, affected datasets, and initial vector..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Containment Actions</label>
              <textarea
                rows={2}
                value={breachContainment}
                onChange={(e) => setBreachContainment(e.target.value)}
                placeholder="Sessions revoked, IP blocked, keys rotated..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <button
              type="submit"
              disabled={savingBreach}
              className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold rounded-lg"
            >
              {savingBreach ? 'Recording Incident...' : 'Record Breach & Start 72h SLA Clock'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {breaches.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No security breaches recorded"
                description="All Rule 7 72-hour Data Protection Board breach notifications and containment actions are tracked here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {breaches.map((b) => (
                  <div key={b.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {b.title} · <span className="text-amber-700 dark:text-amber-400">{b.severity}</span>
                      </div>
                      <div className="font-mono-tabular text-[11px] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {b.board_notified_at ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Board Notified</span>
                        ) : (
                          <span className={b.slaBreached ? 'text-red-600 font-semibold' : 'text-amber-700 font-semibold'}>
                            {b.hoursRemaining}h left of 72h SLA
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{b.summary}</p>
                    {b.containment_actions && (
                      <div className="text-[11px] text-slate-500">Containment: {b.containment_actions}</div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <span className="text-[11px] text-slate-500">
                        Status: <strong>{b.status}</strong> · Principals notified:{' '}
                        {b.principals_notified_at ? 'Yes' : 'Pending'}
                      </span>
                      <div className="flex items-center gap-2">
                        {!b.board_notified_at && (
                          <button
                            type="button"
                            disabled={updatingBreachId === b.id}
                            onClick={() =>
                              updateBreach(b.id, { status: 'Board Notified', markBoardNotified: true }, 'Marked Data Protection Board notified.')
                            }
                            className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded font-semibold"
                          >
                            Mark Board Notified
                          </button>
                        )}
                        {!b.principals_notified_at && (
                          <button
                            type="button"
                            disabled={updatingBreachId === b.id}
                            onClick={() =>
                              updateBreach(b.id, { markPrincipalsNotified: true }, 'Marked affected Data Principals notified.')
                            }
                            className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Mark Principals Notified
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center gap-2 text-xs">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter Rule 6 audit logs by event type, actor email, severity, or target..."
              className="w-full bg-transparent focus:outline-none"
            />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-4">
                <TableSkeleton rows={6} cols={5} />
              </div>
            ) : filteredLogs.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No matching security audit logs"
                description="Authentication, OTP, RBAC, upload rejection, and DPDP audit logs appear here (retained 365 days)."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Event Type</th>
                      <th className="px-4 py-2.5 font-semibold">Severity</th>
                      <th className="px-4 py-2.5 font-semibold">Actor</th>
                      <th className="px-4 py-2.5 font-semibold">Target / Details</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredLogs.slice(0, 120).map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2 font-mono text-[11px] font-medium">{l.event_type}</td>
                        <td className="px-4 py-2 font-semibold capitalize">
                          <span
                            className={
                              l.severity === 'critical'
                                ? 'text-red-600 dark:text-red-400'
                                : l.severity === 'warning'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            {l.severity}
                          </span>
                        </td>
                        <td className="px-4 py-2 font-mono-tabular text-[11px]">{l.actor_email || l.actor_user_id || '-'}</td>
                        <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                          {l.target_resource ? `${l.target_resource} · ` : ''}
                          {l.details || '-'}
                        </td>
                        <td className="px-4 py-2 text-right font-mono-tabular text-[11px] whitespace-nowrap">
                          {formatDateDisplay(l.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
