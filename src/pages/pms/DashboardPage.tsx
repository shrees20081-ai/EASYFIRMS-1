import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  SquareCheckBig,
  Users,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, formatDateDisplay } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner } from '../../components/ui/SharedUI';

export default function DashboardPage() {
  const { firm } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'tasks' | 'todo' | 'timers'>('tasks');
  const [category, setCategory] = useState('All');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [selectedTaskType, setSelectedTaskType] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('Nov 2026');
  const [summaryTasks, setSummaryTasks] = useState<any[] | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');

  const loadDashboard = async (cat = category) => {
    setLoading(true);
    setLoadError('');
    try {
      const [dash, types] = await Promise.all([
        api.get(`/dashboard?category=${encodeURIComponent(cat)}`),
        api.get('/tasks/types'),
      ]);
      setData(dash && typeof dash === 'object' ? dash : null);
      setTaskTypes(Array.isArray(types) ? types : []);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load dashboard metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(category);
  }, [category]);

  const loadTaskSummary = async (ttId: string, period: string) => {
    setSelectedTaskType(ttId);
    setSelectedPeriod(period);
    if (!ttId) {
      setSummaryTasks(null);
      return;
    }
    const tt = (Array.isArray(taskTypes) ? taskTypes : []).find((t) => t.id === ttId);
    if (!tt) return;
    try {
      const all = await api.get(`/tasks?search=${encodeURIComponent(tt.name)}`);
      const rows = Array.isArray(all) ? all : [];
      setSummaryTasks(rows.filter((t: any) => !period || t.period.toLowerCase().includes(period.toLowerCase())));
    } catch {
      setSummaryTasks([]);
    }
  };

  const b = data?.buckets || {};
  const onboarding = firm?.onboarding || {};
  const onboardingDone =
    onboarding.staffAdded && onboarding.clientAdded && onboarding.gstConfigured && onboarding.taskCreated;

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Dashboard</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tasks by due date, status and user for {firm?.name}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {lastUpdated && <span className="text-xs text-slate-500">Updated {lastUpdated}</span>}
          <button
            onClick={() => loadDashboard(category)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* New Firm Onboarding Checklist */}
      {!onboardingDone && (
        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Complete Your Firm Setup</h2>
              <p className="text-xs text-slate-500">Finish these steps to unlock automated GST & ITR compliance tracking.</p>
            </div>
            <span className="text-xs font-mono-tabular font-semibold text-blue-700 dark:text-blue-400">
              {[onboarding.staffAdded, onboarding.clientAdded, onboarding.gstConfigured, onboarding.taskCreated].filter(Boolean).length}/4 Done
            </span>
          </div>
          <div className="grid sm:grid-cols-4 gap-2.5 text-xs">
            {[
              { done: onboarding.staffAdded, label: '1. Add Staff Member', to: '/pms/settings/users' },
              { done: onboarding.clientAdded, label: '2. Add First Client', to: '/pms/clients/add' },
              { done: onboarding.gstConfigured, label: '3. Set QRMP Preference', to: '/pms/clients/qrmp' },
              { done: onboarding.taskCreated, label: '4. Create First Task', to: '/pms/tasks/add' },
            ].map((step) => (
              <Link
                key={step.label}
                to={step.to}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors ${
                  step.done
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-blue-500'
                }`}
              >
                <CheckCircle2 className={`w-4 h-4 shrink-0 ${step.done ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span className="font-medium truncate">{step.label}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Primary Dashboard Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 text-sm">
        {[
          { id: 'tasks', label: 'Tasks' },
          { id: 'todo', label: 'Todo' },
          { id: 'timers', label: 'Live Time Tracking' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`pb-2.5 font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === t.id
                ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <LoadingSpinner label="Loading workspace metrics..." />
      ) : loadError && !data ? (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 text-center space-y-3">
          <div className="text-sm font-semibold text-red-600 dark:text-red-400">{loadError}</div>
          <button
            onClick={() => loadDashboard(category)}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
          >
            Retry
          </button>
        </div>
      ) : activeTab === 'tasks' ? (
        <>
          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center gap-2">
            {['All', 'GST', 'Income Tax', 'MCA', 'Other'].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  category === cat
                    ? 'bg-blue-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* 4 Summary Bucket Cards matching Finexo PMS recording */}
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Due this week */}
            <div className="bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/60 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Due this week</div>
              <div className="font-mono-tabular text-3xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                {b.dueThisWeek ?? 0}
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                {[
                  { label: 'Today', val: b.dueToday ?? 0, bucket: 'today' },
                  { label: 'Tomorrow', val: b.dueTomorrow ?? 0, bucket: 'tomorrow' },
                  { label: 'In 2–7 days', val: b.due2to7 ?? 0, bucket: '2-7' },
                ].map((row) => (
                  <button
                    key={row.label}
                    onClick={() => navigate(`/pms/tasks/list?dueBucket=${row.bucket}`)}
                    className="w-full flex items-center justify-between text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
                  >
                    <span className="underline decoration-dotted">{row.label}</span>
                    <span className="font-mono-tabular font-semibold">{row.val}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Due after 7 days */}
            <div className="bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Due after 7 days</div>
              <div className="font-mono-tabular text-3xl font-bold text-blue-700 dark:text-blue-400 mt-1">
                {b.dueAfter7 ?? 0}
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                {[
                  { label: 'In 8–30 days', val: b.due8to30 ?? 0, bucket: '8-30' },
                  { label: 'After 30 days', val: b.dueAfter30 ?? 0, bucket: 'after30' },
                ].map((row) => (
                  <button
                    key={row.label}
                    onClick={() => navigate(`/pms/tasks/list?dueBucket=${row.bucket}`)}
                    className="w-full flex items-center justify-between text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
                  >
                    <span className="underline decoration-dotted">{row.label}</span>
                    <span className="font-mono-tabular font-semibold">{row.val}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Overdue */}
            <div className="bg-red-50/50 dark:bg-red-950/20 border border-red-200/80 dark:border-red-900/60 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Overdue</div>
              <div className="font-mono-tabular text-3xl font-bold text-red-600 dark:text-red-400 mt-1">
                {b.overdue ?? 0}
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                {[
                  { label: 'Up to 7 days', val: b.overdueUpTo7 ?? 0, bucket: 'overdue7' },
                  { label: 'More than 7 days', val: b.overdueMoreThan7 ?? 0, bucket: 'overdueMore' },
                ].map((row) => (
                  <button
                    key={row.label}
                    onClick={() => navigate(`/pms/tasks/list?dueBucket=${row.bucket}`)}
                    className="w-full flex items-center justify-between text-slate-700 dark:text-slate-300 hover:text-red-700"
                  >
                    <span className="underline decoration-dotted">{row.label}</span>
                    <span className="font-mono-tabular font-semibold">{row.val}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Open total */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Open total</div>
                <div className="font-mono-tabular text-3xl font-bold text-slate-900 dark:text-white mt-1">
                  {b.openTotal ?? 0}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-xs">
                <button onClick={() => navigate('/pms/tasks/list?dueBucket=overdue')} className="text-red-600 font-medium hover:underline">
                  {b.overdue ?? 0} overdue
                </button>
                <span className="text-slate-300">·</span>
                <button onClick={() => navigate('/pms/tasks/list')} className="text-blue-600 font-medium hover:underline">
                  {(b.openTotal ?? 0) - (b.overdue ?? 0)} upcoming
                </button>
              </div>
            </div>
          </div>

          {/* Middle Grid: All Task Summary + All Tasks by Status */}
          <div className="grid lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold">All Task Summary</h3>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTaskType}
                    onChange={(e) => loadTaskSummary(e.target.value, selectedPeriod)}
                    className="text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent max-w-[170px]"
                  >
                    <option value="">Choose task type</option>
                    {(Array.isArray(taskTypes) ? taskTypes : []).map((tt) => (
                      <option key={tt.id} value={tt.id} className="text-slate-900">
                        {tt.name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={selectedPeriod}
                    onChange={(e) => loadTaskSummary(selectedTaskType, e.target.value)}
                    placeholder="Period"
                    className="text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent w-24"
                  />
                </div>
              </div>

              {!summaryTasks ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
                  <SquareCheckBig className="w-8 h-8 text-blue-600 mb-2" />
                  <div className="text-sm font-semibold">Select task and period to see data</div>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Use the selector above to inspect completion progress across all clients for a return type.
                  </p>
                </div>
              ) : (
                <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {summaryTasks.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">No tasks found for that selection.</div>
                  ) : (
                    summaryTasks.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium">{t.client_name}</div>
                          <div className="text-slate-500 font-mono-tabular">{t.period} · Due {formatDateDisplay(t.due_date)}</div>
                        </div>
                        <span className="font-medium text-blue-700 dark:text-blue-400">{t.status}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold">All tasks by status</h3>
                <span className="text-xs text-slate-500">All periods</span>
              </div>
              {data?.byStatus?.length ? (
                <div className="h-56 mt-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.byStatus}>
                      <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center py-10 text-xs text-slate-500">
                  No tasks found for this category.
                </div>
              )}
            </div>
          </div>

          {/* Bottom Grid: Tasks by User + Quick Reports */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="font-display text-sm font-bold">All tasks by user</h3>
                <span className="text-xs text-slate-500">Working User</span>
              </div>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <button
                  onClick={() => navigate('/pms/tasks/list?workingUser=unassigned')}
                  className="w-full py-2.5 flex items-center justify-between hover:text-blue-700"
                >
                  <span>Unassigned</span>
                  <span className="font-mono-tabular font-semibold">{b.unassignedTasks ?? 0}</span>
                </button>
                <button
                  onClick={() => navigate('/pms/tasks/list')}
                  className="w-full py-2.5 flex items-center justify-between hover:text-blue-700"
                >
                  <span>Open</span>
                  <span className="font-mono-tabular font-semibold">{b.openTotal ?? 0}</span>
                </button>
                {(data?.byUser || []).map((u: any) => (
                  <button
                    key={u.userId}
                    onClick={() => navigate(`/pms/tasks/list?workingUser=${u.userId}`)}
                    className="w-full py-2.5 flex items-center justify-between hover:text-blue-700"
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {u.userName}
                    </span>
                    <span className="font-mono-tabular font-semibold">{u.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-[11px] text-slate-500">Unassigned Tasks</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{b.unassignedTasks ?? 0}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-[11px] text-slate-500">Assigned Tasks</div>
                  <div className="font-mono-tabular text-xl font-bold mt-1">{b.assignedTasks ?? 0}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-[11px] text-slate-500">Completed</div>
                  <div className="font-mono-tabular text-xl font-bold text-emerald-600 mt-1">{b.completedTotal ?? 0}</div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold">Tasks by period</div>
                  <div className="text-xs text-slate-500">Count of tasks per return period across all clients.</div>
                </div>
                <Link
                  to="/pms/reports"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  Get Report
                </Link>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold">User Wise Due Date Report</div>
                  <div className="text-xs text-slate-500">Each user&apos;s tasks grouped by due date.</div>
                </div>
                <Link
                  to="/pms/reports"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  Get Report
                </Link>
              </div>
            </div>
          </div>
        </>
      ) : activeTab === 'todo' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold">Open To-Dos</h3>
            <Link to="/pms/todos" className="text-xs text-blue-700 font-semibold hover:underline">
              Open To-Do Workspace →
            </Link>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
            {(data?.todos || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">No open to-dos.</div>
            ) : (
              data.todos.map((td: any) => (
                <div key={td.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{td.title}</div>
                    <div className="text-slate-500 mt-0.5">
                      {td.client_name ? `${td.file_no} - ${td.client_name}` : 'General'} · Due {formatDateDisplay(td.due_date)}
                    </div>
                  </div>
                  <span className="text-blue-600 font-medium">{td.category}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold">Live Running Timers</h3>
            <Link to="/pms/time-tracking/active" className="text-xs text-blue-700 font-semibold hover:underline">
              Manage Timers →
            </Link>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
            {(data?.activeTimers || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">No timers running right now.</div>
            ) : (
              data.activeTimers.map((tm: any) => (
                <div key={tm.id} className="py-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <div>
                      <div className="font-semibold">{tm.user_name}</div>
                      <div className="text-slate-500">{tm.client_name || 'Other'} · {tm.task_title || tm.comment}</div>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-emerald-700 font-semibold">Running since {tm.start_time}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
