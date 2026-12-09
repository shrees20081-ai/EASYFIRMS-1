import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  GitBranch,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, exportToExcel, formatDateDisplay, formatINR } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, LoadingSpinner, Modal, StatusText, TableSkeleton, useToast } from '../../components/ui/SharedUI';
import { PortalVerificationModal } from '../../components/pms/PortalVerificationModal';
import { BackgroundVerifyPopup, type BackgroundVerifyPopupTarget } from '../../components/pms/BackgroundVerifyPopup';
import { DocumentPreviewModal } from './DocumentsModule';

export function TaskAddPage() {
  const { notify } = useToast();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<any[]>([]);
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [statuses, setStatuses] = useState<any[]>([]);

  const [catFilter, setCatFilter] = useState('All');
  const [mode, setMode] = useState<'list' | 'custom'>('list');
  const [taskTypeId, setTaskTypeId] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCatId, setCustomCatId] = useState('');
  const [period, setPeriod] = useState('Dec 26');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [workingUserId, setWorkingUserId] = useState('');
  const [status, setStatus] = useState('Pending');
  const [feesStatus, setFeesStatus] = useState('Not Billed');
  const [feeAmount, setFeeAmount] = useState('0');
  const [showAllClients, setShowAllClients] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [eligibleClients, setEligibleClients] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [newTypeOpen, setNewTypeOpen] = useState(false);
  const [newTypeForm, setNewTypeForm] = useState({ categoryId: '', name: '', frequency: 'Monthly', dueDay: 20, dueMonthOffset: 1, description: '' });

  const loadMeta = async () => {
    try {
      const [cats, tts, usrs, sts] = await Promise.all([
        api.get('/tasks/categories'),
        api.get('/tasks/types'),
        api.get('/users'),
        api.get('/settings'),
      ]);
      setCategories(cats);
      setTaskTypes(tts);
      setUsers(usrs);
      setStatuses(sts.statuses || []);
      if (cats[0]?.id) {
        setCustomCatId(cats[0].id);
        setNewTypeForm((f) => ({ ...f, categoryId: cats[0].id }));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load task setup metadata', 'error');
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    api
      .post('/tasks/preview-eligibility', {
        taskTypeId: mode === 'list' ? taskTypeId : '',
        period,
        showAll: mode === 'custom' ? true : showAllClients,
      })
      .then((res) => {
        if (mode === 'list' && taskTypeId && res.suggestedDueDate) {
          setDueDate(res.suggestedDueDate);
        }
        setEligibleClients(res.clients || []);
        setSelectedIds((prev) => prev.filter((id) => (res.clients || []).some((c: any) => c.id === id && !c.alreadyExists)));
      })
      .catch(() => {});
  }, [taskTypeId, period, showAllClients, mode]);

  const filteredTaskTypes = taskTypes.filter((tt) => catFilter === 'All' || tt.category_name === catFilter);
  const selectedTypeObj = taskTypes.find((tt) => tt.id === taskTypeId);
  const visibleClients = eligibleClients.filter(
    (c) =>
      !clientSearch ||
      c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
      (c.trade_name || '').toLowerCase().includes(clientSearch.toLowerCase()) ||
      c.file_no.toLowerCase().includes(clientSearch.toLowerCase())
  );
  const selectableVisible = visibleClients.filter((c) => !c.alreadyExists);

  const toggleAll = (checked: boolean) => {
    if (checked) setSelectedIds(selectableVisible.map((c) => c.id));
    else setSelectedIds([]);
  };

  const handleSubmit = async () => {
    const categoryId = mode === 'list' ? selectedTypeObj?.category_id : customCatId;
    if (!categoryId) return notify('Select a task type or category', 'error');
    if (selectedIds.length === 0) return notify('Select at least one client', 'error');
    setSubmitting(true);
    try {
      const res = await api.post('/tasks', {
        categoryId,
        taskTypeId: mode === 'list' ? taskTypeId : undefined,
        customTitle: mode === 'custom' ? customTitle : undefined,
        period,
        dueDate,
        clientIds: selectedIds,
        workingUserId,
        status,
        description,
        feesStatus,
        feeAmount: Number(feeAmount) || 0,
      });
      notify(`Created ${res.createdCount} task(s)${res.skippedCount ? ` (${res.skippedCount} duplicate skipped)` : ''}`);
      navigate('/pms/tasks/list');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create tasks', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTaskType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.post('/tasks/types', newTypeForm);
      await loadMeta();
      setTaskTypeId(created.id);
      setNewTypeOpen(false);
      notify('Task type added');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-20">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Add Task</h1>
          <p className="text-xs text-slate-500">Pick a category and task type, choose period, due date and applicable clients.</p>
        </div>
        <button
          onClick={async () => {
            if (!taskTypeId) return notify('Select a Task Type first to auto-generate', 'error');
            try {
              const res = await api.post('/tasks/generate-compliance', { taskTypeId, period });
              notify(`Auto-generated ${res.created} tasks (${res.skippedDuplicates} duplicates skipped)`);
              navigate('/pms/tasks/list');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Auto-generation failed', 'error');
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 rounded-lg hover:bg-blue-100"
        >
          <Sparkles className="w-3.5 h-3.5" /> Auto-Generate Eligible
        </button>
      </div>

      {/* Section 1: Task Details */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="text-xs font-semibold text-slate-500 tracking-wide">1 - TASK</div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 w-24">Category *</span>
          {['All', 'GST', 'Income Tax', 'MCA', 'Other'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                catFilter === cat
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 w-24">Task *</span>
          <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setMode('list')}
              className={`px-3 py-1.5 rounded-md font-medium ${mode === 'list' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-600'}`}
            >
              Pick from list
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`px-3 py-1.5 rounded-md font-medium ${mode === 'custom' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-600'}`}
            >
              Type task name
            </button>
          </div>
        </div>

        {mode === 'list' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300 w-24">Task Type *</span>
            <select
              value={taskTypeId}
              onChange={(e) => setTaskTypeId(e.target.value)}
              className="flex-1 min-w-[240px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            >
              <option value="">Select Task Type</option>
              {filteredTaskTypes.map((tt) => (
                <option key={tt.id} value={tt.id} className="text-slate-900">
                  {tt.name} ({tt.category_name})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewTypeOpen(true)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              + New task type
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Custom Task Name *</label>
              <input value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="e.g., Bank Loan CMA Data" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <select value={customCatId} onChange={(e) => setCustomCatId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                {categories.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-4 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium mb-1">Period *</label>
            <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Nov 2026 / 2025-26" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Due Date *</label>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Working User</label>
            <select value={workingUserId} onChange={(e) => setWorkingUserId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id} className="text-slate-900">
                  {u.full_name} ({u.role})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Initial Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
              {statuses.map((s) => (
                <option key={s.id} value={s.name} className="text-slate-900">
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add instructions or notes for the team..." className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Fees Status</label>
              <select value={feesStatus} onChange={(e) => setFeesStatus(e.target.value)} className="w-full px-2.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                <option className="text-slate-900">Not Billed</option>
                <option className="text-slate-900">Billed</option>
                <option className="text-slate-900">Not Billable</option>
                <option className="text-slate-900">Amount Received</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fee (₹)</label>
              <input type="number" value={feeAmount} onChange={(e) => setFeeAmount(e.target.value)} className="w-full px-2.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Clients Selection */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-500">2 - CLIENTS ({selectedIds.length} selected)</div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={showAllClients} onChange={(e) => setShowAllClients(e.target.checked)} />
              Show All Clients
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search File No, Name..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={selectableVisible.length > 0 && selectedIds.length === selectableVisible.length}
            onChange={(e) => toggleAll(e.target.checked)}
          />
          Create task for all eligible clients ({selectableVisible.length} available)
        </label>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
              <tr>
                <th className="w-10 px-3 py-2.5 text-left"></th>
                <th className="px-3 py-2.5 text-left">CLIENT DETAILS</th>
                <th className="px-3 py-2.5 text-left">GST / QRMP</th>
                <th className="px-3 py-2.5 text-left">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleClients.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No clients match this task applicability filter. Toggle &quot;Show All Clients&quot; to override.
                  </td>
                </tr>
              ) : (
                visibleClients.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        disabled={c.alreadyExists}
                        checked={selectedIds.includes(c.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)))
                        }
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                      <div className="text-slate-500 font-mono-tabular">
                        {c.file_no} · {c.client_type}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{c.gst_applicable ? `${c.gst_reg_type} (${c.qrmp_preference})` : 'No GST'}</td>
                    <td className="px-3 py-2.5">
                      {c.alreadyExists ? (
                        <span className="text-amber-600 font-medium">Already exists for {period}</span>
                      ) : (
                        <span className="text-emerald-600 font-medium">Eligible</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Sticky Summary Bar */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl rounded-xl px-5 py-3 flex items-center gap-6 max-w-2xl w-[92%]">
        <div className="flex-1 min-w-0">
          <div className="text-xs font-bold truncate">
            {mode === 'list' ? selectedTypeObj?.name || 'Select Task Type' : customTitle || 'Custom Task'} · {period} · due {dueDate}
          </div>
          <div className="text-[11px] text-slate-500">
            {selectedIds.length} client(s) selected · Duplicates for the same period are skipped automatically
          </div>
        </div>
        <button onClick={() => navigate('/pms/tasks/list')} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
          Cancel
        </button>
        <button
          disabled={submitting || selectedIds.length === 0}
          onClick={handleSubmit}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
        >
          {submitting ? 'Creating...' : `Create ${selectedIds.length} Task${selectedIds.length === 1 ? '' : 's'}`}
        </button>
      </div>

      <Modal open={newTypeOpen} onClose={() => setNewTypeOpen(false)} title="Create Task Type">
        <form onSubmit={handleCreateTaskType} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Category</label>
            <select value={newTypeForm.categoryId} onChange={(e) => setNewTypeForm({ ...newTypeForm, categoryId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
              {categories.map((c) => (
                <option key={c.id} value={c.id} className="text-slate-900">
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Task Type Name *</label>
            <input required value={newTypeForm.name} onChange={(e) => setNewTypeForm({ ...newTypeForm, name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium mb-1">Frequency</label>
              <select value={newTypeForm.frequency} onChange={(e) => setNewTypeForm({ ...newTypeForm, frequency: e.target.value })} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                <option className="text-slate-900">Monthly</option>
                <option className="text-slate-900">Quarterly</option>
                <option className="text-slate-900">Yearly</option>
                <option className="text-slate-900">One-Time</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Due Day</label>
              <input type="number" min={1} max={31} value={newTypeForm.dueDay} onChange={(e) => setNewTypeForm({ ...newTypeForm, dueDay: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
            </div>
            <div>
              <label className="block font-medium mb-1">Month Offset</label>
              <input type="number" min={0} max={12} value={newTypeForm.dueMonthOffset} onChange={(e) => setNewTypeForm({ ...newTypeForm, dueMonthOffset: Number(e.target.value) })} className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
            </div>
          </div>
          <button className="w-full py-2 bg-blue-700 text-white font-semibold rounded-lg">Save Task Type</button>
        </form>
      </Modal>
    </div>
  );
}

export function TaskListPage() {
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tasks, setTasks] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState('Open');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailTask, setDetailTask] = useState<any | null>(null);
  const [verifyTask, setVerifyTask] = useState<any | null>(null);
  const [bgVerifyPopup, setBgVerifyPopup] = useState<BackgroundVerifyPopupTarget | null>(null);
  const bgVerifyPopupRef = useRef<BackgroundVerifyPopupTarget | null>(null);
  bgVerifyPopupRef.current = bgVerifyPopup;
  const [newCheckItem, setNewCheckItem] = useState('');
  const [bulkStatus, setBulkStatus] = useState('');

  // Bulk Portal Sync Queue State
  const [syncingBulk, setSyncingBulk] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string>('');
  const [queueJobs, setQueueJobs] = useState<any[]>([]);
  const [queueSkipped, setQueueSkipped] = useState<any[]>([]);
  const [extConnected, setExtConnected] = useState(false);

  const dueBucket = searchParams.get('dueBucket') || '';
  const workingUser = searchParams.get('workingUser') || '';

  const loadTasks = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: statusTab, search, dueBucket, workingUser });
      const [rows, usrs] = await Promise.all([api.get(`/tasks?${qs.toString()}`), api.get('/users')]);
      setTasks(rows);
      setUsers(usrs);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load tasks', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadQueueStatus = async (batchIdOverride?: string) => {
    try {
      const targetBatch = batchIdOverride ?? activeBatchId;
      const [tokRes, jobsRes] = await Promise.all([
        api.get('/extension/status'),
        api.get(`/extension/jobs?limit=25${targetBatch ? `&batchId=${encodeURIComponent(targetBatch)}` : ''}`),
      ]);
      setExtConnected(Boolean(tokRes?.connected));
      if (Array.isArray(jobsRes)) setQueueJobs(jobsRes);
    } catch {
      // ignore background poll errors
    }
  };

  useEffect(() => {
    loadTasks();
  }, [statusTab, dueBucket, workingUser]);

  useEffect(() => {
    loadQueueStatus('');
    const onJobEvent = (evt: Event) => {
      const payload = (evt as CustomEvent).detail;
      if (!payload) return;
      setQueueJobs((prev) => {
        const idx = prev.findIndex((j) => j.id === payload.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = payload;
          return next;
        }
        return [payload, ...prev].slice(0, 30);
      });
      if (payload.status === 'Completed' || payload.status === 'VerificationFalse' || payload.status === 'MissingCredentials') {
        loadTasks();
      }
    };
    const onTaskUpdated = (evt: Event) => {
      const updated = (evt as CustomEvent).detail;
      if (!updated?.id) return;
      const popupOpenForTask = bgVerifyPopupRef.current?.task?.id === updated.id;
      if (!popupOpenForTask) {
        if (updated.portal_verification_state === 'MissingCredentials') {
          notify(`${updated.client_name} · ${updated.title}: Missing portal credentials — reverted to Pending.`, 'error');
        } else if (updated.portal_verification_state === 'False') {
          notify(`${updated.client_name} · ${updated.title}: Portal verification failed — reverted to Pending.`, 'error');
        } else if (updated.portal_verification_state === 'Verified' && updated.portal_verification_method) {
          notify(`${updated.client_name} · ${updated.title}: Portal verified.`);
        }
      }
      loadTasks();
      setDetailTask((prev: any) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
    };
    const onHeartbeat = (evt: Event) => {
      const payload = (evt as CustomEvent).detail;
      if (typeof payload?.connected === 'boolean') setExtConnected(payload.connected);
    };
    window.addEventListener('easyfirms:portal-job', onJobEvent);
    window.addEventListener('easyfirms:task-updated', onTaskUpdated);
    window.addEventListener('easyfirms:extension-heartbeat', onHeartbeat);
    return () => {
      window.removeEventListener('easyfirms:portal-job', onJobEvent);
      window.removeEventListener('easyfirms:task-updated', onTaskUpdated);
      window.removeEventListener('easyfirms:extension-heartbeat', onHeartbeat);
    };
  }, []);

  const hasActiveQueueJobs = queueJobs.some((j) =>
    ['Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(j.status)
  );

  useEffect(() => {
    if (!hasActiveQueueJobs) return;
    const timer = setInterval(() => {
      loadQueueStatus();
      loadTasks();
    }, 4500);
    return () => clearInterval(timer);
  }, [hasActiveQueueJobs, activeBatchId]);

  const startBulkPortalSync = async () => {
    if (selectedIds.length === 0) return;
    setSyncingBulk(true);
    try {
      const res = await api.post('/extension/jobs', {
        taskIds: selectedIds,
        mode: 'hybrid',
      });
      setActiveBatchId(res.batchId || '');
      setQueueJobs(res.queuedJobs || []);
      setQueueSkipped(res.skipped || []);
      setQueueOpen(true);
      setSelectedIds([]);
      loadQueueStatus(res.batchId || '');
      const queuedCount = res.queuedJobs?.length || 0;
      notify(
        `Portal Sync: ${queuedCount} queued for Chrome Extension${
          res.skipped?.length ? `, ${res.skipped.length} missing logins` : ''
        }`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start bulk portal sync', 'error');
    } finally {
      setSyncingBulk(false);
    }
  };

  const cancelBatchJobs = async () => {
    if (!activeBatchId) return;
    try {
      await api.post(`/extension/batches/${activeBatchId}/cancel`);
      notify('Remaining queued jobs cancelled');
      loadQueueStatus(activeBatchId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to cancel batch', 'error');
    }
  };

  const openDetail = async (id: string) => {
    try {
      const full = await api.get(`/tasks/${id}`);
      setDetailTask(full);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load task details', 'error');
    }
  };

  const triggerBackgroundVerify = async (task: any) => {
    try {
      const res = await api.post(`/tasks/${task.id}/verify-background`, {});
      setBgVerifyPopup({
        task: {
          ...task,
          portal_kind: res?.portalKind || task.portal_kind,
          portal_label: res?.portalLabel || task.portal_label,
        },
        jobId: res?.jobId,
      });
      loadTasks();
    } catch (err: any) {
      notify(err?.message || 'Unable to start background verification', 'error');
    }
  };

  const updateTaskStatus = async (task: any, nextStatus: string) => {
    if (nextStatus === 'Completed' && task.requires_portal_verification && !task.portal_verified && !task.auto_verify_background) {
      setVerifyTask(task);
      return;
    }
    try {
      const res = await api.put(`/tasks/${task.id}`, { status: nextStatus });
      if (res?.backgroundVerificationQueued) {
        setBgVerifyPopup({
          task: {
            ...task,
            portal_kind: res.portalKind || task.portal_kind,
          },
          jobId: res.jobId,
        });
      } else {
        notify(`Task marked ${nextStatus}`);
      }
      loadTasks();
      if (detailTask?.id === task.id) openDetail(task.id);
    } catch (err: any) {
      if (err?.message?.toLowerCase().includes('portal')) {
        setVerifyTask(task);
      } else {
        notify(err?.message || 'Unable to update status', 'error');
      }
    }
  };

  const applyBulkStatus = async () => {
    if (!bulkStatus || selectedIds.length === 0) return;
    try {
      const idsSnapshot = [...selectedIds];
      const res = await api.post('/tasks/bulk-update', { taskIds: selectedIds, status: bulkStatus });
      if (res.blockedTaskIds?.length) {
        notify(`Updated ${res.updated} task(s); ${res.blockedTaskIds.length} require individual portal verification.`, 'info');
      } else if (res.backgroundQueuedCount === 1) {
        const singleTask = tasks.find((t) => idsSnapshot.includes(t.id) && t.requires_portal_verification && !t.portal_verified);
        if (singleTask) {
          setBgVerifyPopup({ task: singleTask });
        } else {
          notify(`Updated ${res.updated} task(s); verifying in background.`);
        }
      } else if (res.backgroundQueuedCount > 1) {
        if (res.batchId) {
          setActiveBatchId(res.batchId);
          loadQueueStatus(res.batchId);
        }
        setQueueOpen(true);
        notify(`Updated ${res.updated} task(s); ${res.backgroundQueuedCount} verifying in background.`);
      } else {
        notify(`Updated ${selectedIds.length} task(s)`);
      }
      setSelectedIds([]);
      setBulkStatus('');
      loadTasks();
    } catch (err: any) {
      notify(err?.message || 'Bulk update blocked by portal verification rules', 'error');
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Tasks</h1>
          <p className="text-xs text-slate-500">
            {tasks.length} task(s) shown · Due date: <span className="text-red-600 font-medium">Red overdue</span> ·{' '}
            <span className="text-emerald-600 font-medium">Green not overdue</span> ·{' '}
            <Link to="/pms/settings/tasks" className="text-blue-600 hover:underline">
              Portal Verification Rules
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setQueueOpen((prev) => !prev);
              loadQueueStatus('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border whitespace-nowrap ${
              hasActiveQueueJobs
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            {hasActiveQueueJobs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            Sync Queue{queueJobs.length > 0 ? ` (${queueJobs.length})` : ''}
          </button>
          <button
            onClick={() =>
              exportToExcel(
                tasks.map((t) => ({
                  FileNo: t.file_no,
                  Client: t.client_name,
                  Task: t.title,
                  Category: t.category_name,
                  Period: t.period,
                  DueDate: t.due_date,
                  WorkingUser: t.working_user_name || 'Unassigned',
                  Status: t.status,
                  FeesStatus: t.fees_status,
                })),
                'easyfirms-tasks.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <Link
            to="/pms/tasks/add"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" /> Add Task
          </Link>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {['All', 'Open', 'Completed', 'Ignore Tracking', 'Not Required'].map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                statusTab === tab
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={syncingBulk}
                onClick={startBulkPortalSync}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                {syncingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                Sync Portal ({selectedIds.length})
              </button>
              <select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                <option value="">Bulk Status...</option>
                <option value="Completed" className="text-slate-900">Completed</option>
                <option value="Pending" className="text-slate-900">Pending</option>
                <option value="Ignore Tracking" className="text-slate-900">Ignore Tracking</option>
                <option value="Not Required" className="text-slate-900">Not Required</option>
              </select>
              <button onClick={applyBulkStatus} className="px-2.5 py-1.5 bg-blue-700 text-white text-xs rounded-lg">
                Apply ({selectedIds.length})
              </button>
            </div>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadTasks()}
              placeholder="Search task or client..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <button onClick={loadTasks} className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
            Filter
          </button>
        </div>
      </div>

      {/* Live Background Portal Sync Queue Monitor */}
      {queueOpen && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-blue-600" />
                Background Portal Verification Queue
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className={`inline-flex items-center gap-1 font-medium ${extConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
                {extConnected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                {extConnected ? 'Extension Connected' : 'Extension Offline'}
              </span>
              {!extConnected &&
                (isSuperAdmin ? (
                  <Link to="/account/integrations" className="text-blue-600 hover:underline font-medium">
                    Setup Sync Token
                  </Link>
                ) : (
                  <span className="text-slate-500">Ask Super Admin to pair Sync Token</span>
                ))}
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                {queueJobs.filter((j) => j.status === 'Completed').length} Verified ·{' '}
                {queueJobs.filter((j) => j.status === 'WaitingForCaptcha').length} Waiting CAPTCHA ·{' '}
                {queueJobs.filter((j) => ['Queued', 'Verifying', 'OpeningPortal', 'ReadingEFile'].includes(j.status)).length} In Queue
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activeBatchId && hasActiveQueueJobs && (
                <button
                  type="button"
                  onClick={cancelBatchJobs}
                  className="px-2.5 py-1 border border-red-200 dark:border-red-900 text-red-600 rounded-lg font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  Cancel Remaining
                </button>
              )}
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close Queue
              </button>
            </div>
          </div>

          {queueSkipped.length > 0 && (
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 text-amber-800 dark:text-amber-200 space-y-1">
              <div className="font-semibold inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                {queueSkipped.length} task(s) skipped due to missing saved portal credentials:
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                {queueSkipped.map((s) => (
                  <span key={s.taskId}>
                    {s.clientName} ({s.taskTitle}) — {s.reason}
                  </span>
                ))}
              </div>
            </div>
          )}

          {queueJobs.length === 0 ? (
            <div className="px-4 py-5 text-center text-slate-500">
              No Chrome Extension sync jobs in this queue yet. Select pending tasks and click <strong>Sync Portal</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Client · Task</th>
                    <th className="px-4 py-2">Period</th>
                    <th className="px-4 py-2">Sync State</th>
                    <th className="px-4 py-2">Progress Detail</th>
                    <th className="px-4 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {queueJobs.map((job) => {
                    const active = ['Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(job.status);
                    return (
                      <tr key={job.id}>
                        <td className="px-4 py-2 font-medium text-slate-900 dark:text-white">
                          {job.client_name} · {job.task_title}
                        </td>
                        <td className="px-4 py-2 font-mono-tabular">{job.period}</td>
                        <td className="px-4 py-2">
                          {job.status === 'Completed' && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                            </span>
                          )}
                          {job.status === 'MissingCredentials' && (
                            <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                              <KeyRound className="w-3.5 h-3.5" /> Missing Credentials
                            </span>
                          )}
                          {job.status === 'VerificationFalse' && (
                            <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                              <ShieldAlert className="w-3.5 h-3.5" /> Verification False
                            </span>
                          )}
                          {job.status === 'WaitingForCaptcha' && (
                            <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" /> Waiting CAPTCHA / OTP
                            </span>
                          )}
                          {['Queued', 'Verifying', 'OpeningPortal', 'ReadingEFile'].includes(job.status) && (
                            <span className="inline-flex items-center gap-1 text-blue-600 font-semibold">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> {job.status}
                            </span>
                          )}
                          {(job.status === 'Failed' || job.status === 'Cancelled') && (
                            <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                              <XCircle className="w-3.5 h-3.5" /> {job.status}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-slate-600 dark:text-slate-300 max-w-md truncate" title={job.step_message || job.error_message}>
                          {job.step_message || job.error_message || '—'}
                        </td>
                        <td className="px-4 py-2 text-right">
                          {active && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.post(`/extension/jobs/${job.id}/cancel`).catch(() => {});
                                loadQueueStatus();
                              }}
                              className="text-red-600 hover:underline font-medium"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="No tasks found"
            description="Get started by creating a statutory compliance or custom task for your clients."
            actionLabel="+ Add Task"
            onAction={() => navigate('/pms/tasks/add')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="w-9 px-3 py-3 text-left">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === tasks.length && tasks.length > 0}
                      onChange={(e) => setSelectedIds(e.target.checked ? tasks.map((t) => t.id) : [])}
                    />
                  </th>
                  <th className="px-3 py-3 text-left">FILE NO · CLIENT</th>
                  <th className="px-3 py-3 text-left">TASK</th>
                  <th className="px-3 py-3 text-left">PERIOD</th>
                  <th className="px-3 py-3 text-left">STATUS</th>
                  <th className="px-3 py-3 text-left">DUE DATE</th>
                  <th className="px-3 py-3 text-left">WORKING USER</th>
                  <th className="px-3 py-3 text-left">FEES</th>
                  <th className="px-3 py-3 text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tasks.map((t) => {
                  const overdue = t.status !== 'Completed' && t.due_date < today;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(t.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)))
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <button onClick={() => openDetail(t.id)} className="text-left hover:text-blue-700 font-semibold">
                          {t.file_no} · {t.client_name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => updateTaskStatus(t, t.status === 'Completed' ? 'Pending' : 'Completed')}
                            title={
                              t.status === 'Completed'
                                ? 'Reopen task'
                                : t.requires_portal_verification && t.auto_verify_background
                                  ? `Tick to mark Completed & verify automatically in background on ${t.portal_label || 'Portal'}`
                                  : t.requires_portal_verification
                                    ? `Tick to verify on ${t.portal_label || 'Portal'} and complete`
                                    : 'Tick to mark Completed'
                            }
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              t.status === 'Completed'
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : t.portal_verification_state === 'False' || t.portal_verification_state === 'MissingCredentials'
                                  ? 'border-red-500 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                                  : 'border-slate-300 dark:border-slate-600 hover:border-blue-600 text-transparent hover:text-blue-600'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white">{t.title}</div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{t.category_name}</span>
                              {t.portal_verification_state === 'Verifying' && (
                                <button
                                  type="button"
                                  onClick={() => setBgVerifyPopup({ task: t })}
                                  className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium hover:underline"
                                >
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Verifying on portal...
                                </button>
                              )}
                              {t.portal_verification_state === 'MissingCredentials' && (
                                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-semibold">
                                  <KeyRound className="w-3 h-3" />
                                  <button
                                    type="button"
                                    onClick={() => openDetail(t.id)}
                                    title={t.portal_verification_note || 'Missing GST / PAN portal login credentials in Client Details'}
                                    className="hover:underline"
                                  >
                                    Missing Credentials
                                  </button>
                                  <span aria-hidden="true">·</span>
                                  <button type="button" onClick={() => triggerBackgroundVerify(t)} className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
                                    Re-Check
                                  </button>
                                </span>
                              )}
                              {t.portal_verification_state === 'False' && (
                                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-semibold">
                                  <ShieldAlert className="w-3 h-3" />
                                  <button
                                    type="button"
                                    onClick={() => setVerifyTask(t)}
                                    title={t.portal_verification_note || 'Return not verified as filed on portal'}
                                    className="hover:underline"
                                  >
                                    Verification False
                                  </button>
                                  <span aria-hidden="true">·</span>
                                  <button type="button" onClick={() => triggerBackgroundVerify(t)} className="text-blue-600 dark:text-blue-400 hover:underline font-medium">
                                    Re-Verify
                                  </button>
                                </span>
                              )}
                              {t.portal_verification_state === 'Verified' && (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                                  <ShieldCheck className="w-3 h-3" />
                                  Portal Verified
                                  {t.portal_verification_method ? ` · ${t.portal_verification_method}` : ''}
                                  {Number(t.portal_confidence) > 0 ? ` (${t.portal_confidence}%)` : ''}
                                  {t.portal_filed_date ? ` · Filed ${formatDateDisplay(t.portal_filed_date)}` : ''}
                                  {t.portal_ack_no ? ` · ${t.portal_ack_no}` : ''}
                                </span>
                              )}
                              {Boolean(t.requires_portal_verification) && t.portal_verification_state === 'Unchecked' && t.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => setVerifyTask(t)}
                                  className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
                                >
                                  Verify Portal
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular">{t.period}</td>
                      <td className="px-3 py-2.5">
                        <select
                          value={t.status}
                          onChange={(e) => updateTaskStatus(t, e.target.value)}
                          className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                        >
                          <option className="text-slate-900">Pending</option>
                          <option className="text-slate-900">Completed</option>
                          <option className="text-slate-900">Ignore Tracking</option>
                          <option className="text-slate-900">Not Required</option>
                        </select>
                      </td>
                      <td className={`px-3 py-2.5 font-mono-tabular font-medium ${overdue ? 'text-red-600' : 'text-emerald-600'}`}>
                        {formatDateDisplay(t.due_date)}
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          value={t.working_user_id || ''}
                          onChange={async (e) => {
                            await api.put(`/tasks/${t.id}`, { workingUserId: e.target.value });
                            loadTasks();
                          }}
                          className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded bg-transparent max-w-[130px]"
                        >
                          <option value="">Unassigned</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id} className="text-slate-900">
                              {u.full_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular">
                        {t.fees_status} {t.fee_amount > 0 ? `(${formatINR(t.fee_amount)})` : ''}
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-2">
                        <button onClick={() => openDetail(t.id)} className="text-blue-600 hover:underline font-medium">
                          Details
                        </button>
                        <button
                          onClick={async () => {
                            await api.del(`/tasks/${t.id}`);
                            notify('Task deleted');
                            loadTasks();
                          }}
                          className="text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Task Detail Modal */}
      <Modal
        open={Boolean(detailTask)}
        onClose={() => setDetailTask(null)}
        title={detailTask ? `${detailTask.title} · ${detailTask.period}` : ''}
        subtitle={detailTask ? `${detailTask.file_no} - ${detailTask.client_name} · Due ${detailTask.due_date}` : ''}
        maxWidth="max-w-2xl"
      >
        {detailTask && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                <span>Rule: {detailTask.generated_by_rule}</span>
                {detailTask.portal_verification_state === 'Verifying' && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Verifying in Background
                  </span>
                )}
                {detailTask.portal_verification_state === 'MissingCredentials' && (
                  <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                    <KeyRound className="w-3.5 h-3.5" /> Missing Portal Credentials
                  </span>
                )}
                {detailTask.portal_verification_state === 'False' && (
                  <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                    <ShieldAlert className="w-3.5 h-3.5" /> Verification False
                  </span>
                )}
                {detailTask.portal_verification_state === 'Verified' && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" /> Portal Verified
                    {detailTask.portal_verification_method ? ` · ${detailTask.portal_verification_method}` : ''}
                    {Number(detailTask.portal_confidence) > 0 ? ` (${detailTask.portal_confidence}%)` : ''}
                    {detailTask.portal_filed_date ? ` · Filed ${formatDateDisplay(detailTask.portal_filed_date)}` : ''}{' '}
                    {detailTask.portal_ack_no ? `(${detailTask.portal_ack_no})` : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {Boolean(detailTask.requires_portal_verification) && detailTask.portal_verification_state !== 'Verified' && (
                  <button
                    type="button"
                    onClick={() => triggerBackgroundVerify(detailTask)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto-Verify
                  </button>
                )}
                {Boolean(detailTask.requires_portal_verification) && detailTask.status !== 'Completed' && (
                  <button
                    type="button"
                    onClick={() => setVerifyTask(detailTask)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-700 text-white rounded font-medium hover:bg-blue-800"
                  >
                    Manual Proof <ExternalLink className="w-3 h-3" />
                  </button>
                )}
                <StatusText status={detailTask.status} />
              </div>
            </div>

            {detailTask.portal_verification_note && (
              <div
                className={`p-3 rounded-lg border ${
                  detailTask.portal_verification_state === 'False' || detailTask.portal_verification_state === 'MissingCredentials'
                    ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    : detailTask.portal_verification_state === 'Verifying'
                      ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {detailTask.portal_verification_note}
                {detailTask.portal_verification_state === 'MissingCredentials' && detailTask.client_id && (
                  <div className="mt-1.5">
                    <Link to={`/pms/clients/${detailTask.client_id}`} className="underline font-semibold">
                      Open Client Details → Portal Logins to add credentials
                    </Link>
                  </div>
                )}
              </div>
            )}

            {detailTask.description && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300">
                {detailTask.description}
              </div>
            )}

            {/* Checklists */}
            <div>
              <h4 className="font-semibold text-sm mb-2">Checklist Items</h4>
              <div className="space-y-1.5">
                {(detailTask.checklists || []).map((item: any) => (
                  <label key={item.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.is_done)}
                      onChange={async (e) => {
                        await api.put(`/tasks/checklists/${item.id}`, { isDone: e.target.checked });
                        openDetail(detailTask.id);
                      }}
                    />
                    <span className={item.is_done ? 'line-through text-slate-400' : ''}>{item.title}</span>
                  </label>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newCheckItem.trim()) return;
                  await api.post(`/tasks/${detailTask.id}/checklists`, { title: newCheckItem.trim() });
                  setNewCheckItem('');
                  openDetail(detailTask.id);
                }}
                className="mt-2 flex gap-2"
              >
                <input
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  placeholder="Add checklist step..."
                  className="flex-1 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
                <button className="px-3 py-1.5 bg-blue-700 text-white rounded-lg font-medium">Add</button>
              </form>
            </div>

            {/* Attach file to task */}
            <div>
              <h4 className="font-semibold text-sm mb-2">Task Attachments (Practice Vault)</h4>
              <input
                type="file"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const fd = new FormData();
                    fd.append('file', f);
                    fd.append('taskId', detailTask.id);
                    fd.append('clientId', detailTask.client_id);
                    await api.upload('/files/upload', fd);
                    notify('File uploaded to document vault');
                    openDetail(detailTask.id);
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Upload failed', 'error');
                  }
                }}
                className="text-xs"
              />
              <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {(detailTask.files || []).map((f: any) => (
                  <div key={f.id} className="py-2 flex items-center justify-between">
                    <span>{f.file_name} · {f.storage_provider}</span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) =>
                          notify(err instanceof Error ? err.message : 'Download failed', 'error')
                        )
                      }
                      className="text-blue-600 hover:underline"
                    >
                      Download
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Status history */}
            <div>
              <h4 className="font-semibold text-sm mb-2">Audit History</h4>
              <div className="space-y-1 text-slate-500">
                {(detailTask.history || []).map((h: any) => (
                  <div key={h.id}>
                    {h.created_at} · <strong>{h.changed_by}</strong>: {h.old_status ? `${h.old_status} → ` : ''}
                    {h.new_status}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <PortalVerificationModal
        task={verifyTask}
        onClose={() => setVerifyTask(null)}
        onCompletedOrUpdated={() => {
          loadTasks();
          if (detailTask?.id && verifyTask?.id === detailTask.id) {
            openDetail(detailTask.id);
          }
        }}
      />

      <BackgroundVerifyPopup
        target={bgVerifyPopup}
        onClose={() => setBgVerifyPopup(null)}
        onTaskUpdated={() => {
          loadTasks();
          if (detailTask?.id && bgVerifyPopup?.task?.id === detailTask.id) {
            openDetail(detailTask.id);
          }
        }}
      />
    </div>
  );
}

export function TaskChecklistPage() {
  const { notify } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .get('/tasks/checklists/all')
      .then(setItems)
      .catch((err) => notify(err instanceof Error ? err.message : 'Failed to load checklist items', 'error'))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <h1 className="font-display text-2xl font-bold">Checklist Report</h1>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} cols={4} />
        ) : items.length === 0 ? (
          <EmptyState icon={CheckSquare} title="No checklist items yet" description="Add checklist items inside any task's Detail view." />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">DONE</th>
                <th className="px-4 py-3 text-left">CHECKLIST ITEM</th>
                <th className="px-4 py-3 text-left">TASK</th>
                <th className="px-4 py-3 text-left">CLIENT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(it.is_done)}
                      onChange={async (e) => {
                        await api.put(`/tasks/checklists/${it.id}`, { isDone: e.target.checked });
                        load();
                      }}
                    />
                  </td>
                  <td className="px-4 py-2.5 font-medium">{it.title}</td>
                  <td className="px-4 py-2.5">{it.task_title} ({it.period})</td>
                  <td className="px-4 py-2.5">{it.client_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function TaskFilesPage({ mode = 'all' }: { mode?: 'all' | 'clients' }) {
  const { notify } = useToast();
  const [files, setFiles] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [clientId, setClientId] = useState('');
  const [loading, setLoading] = useState(true);
  const [previewFile, setPreviewFile] = useState<any | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [f, c] = await Promise.all([api.get('/files'), api.get('/clients')]);
      setFiles(f);
      setClients(c);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load files', 'error');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (clientId) fd.append('clientId', clientId);
      await api.upload('/files/upload', fd);
      notify('Uploaded to private document vault');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed', 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Attachments</h1>
          <p className="text-xs text-slate-500">
            {mode === 'clients' ? 'Files uploaded to client profiles and tasks' : `${files.length} files across all tasks`} · Stored in private document vault
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={clientId} onChange={(e) => setClientId(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
            <option value="">Link to Client (Optional)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id} className="text-slate-900">
                {c.file_no} - {c.name}
              </option>
            ))}
          </select>
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg">
            <Upload className="w-3.5 h-3.5" /> Upload File
            <input type="file" onChange={handleUpload} className="hidden" />
          </label>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : files.length === 0 ? (
          <EmptyState icon={FileText} title="No attachments found" description="Upload client or task documents directly to your private practice vault." />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">FILE</th>
                <th className="px-4 py-3 text-left">CLIENT / TASK</th>
                <th className="px-4 py-3 text-left">STORAGE</th>
                <th className="px-4 py-3 text-left">HIDE FROM CLIENT</th>
                <th className="px-4 py-3 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {files.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-2.5 font-medium">{f.file_name}</td>
                  <td className="px-4 py-2.5">{f.client_name || '-'} {f.task_title ? `· ${f.task_title}` : ''}</td>
                  <td className="px-4 py-2.5 text-blue-600">{f.storage_provider}</td>
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(f.hide_from_client)}
                      onChange={async (e) => {
                        await api.put(`/files/${f.id}`, { hideFromClient: e.target.checked });
                        load();
                      }}
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setPreviewFile(f)}
                      className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-blue-600 hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" /> View
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) =>
                          notify(err instanceof Error ? err.message : 'Download failed', 'error')
                        )
                      }
                      className="text-blue-600 hover:underline"
                    >
                      Download
                    </button>
                    <button
                      onClick={async () => {
                        await api.del(`/files/${f.id}`);
                        notify('File deleted');
                        load();
                      }}
                      className="text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <DocumentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

export function TaskCategoryPage() {
  const { notify } = useToast();
  const [cats, setCats] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);

  const load = () =>
    api
      .get('/tasks/categories')
      .then(setCats)
      .catch((err) => notify(err instanceof Error ? err.message : 'Unable to load categories', 'error'));
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Task Categories</h1>
        <button onClick={() => setOpen(true)} className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg">
          + Add Category
        </button>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">CATEGORY NAME</th>
              <th className="px-4 py-3 text-left">TYPE</th>
              <th className="px-4 py-3 text-left">TASK TYPES</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {cats.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 text-slate-500">{c.is_predefined ? 'Pre-defined' : 'Custom'}</td>
                <td className="px-4 py-3 font-mono-tabular">{c.task_types_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Task Category">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.post('/tasks/categories', { name });
            setName('');
            setOpen(false);
            notify('Category created');
            load();
          }}
          className="space-y-4 text-xs"
        >
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Category name (e.g., FEMA / Advisory)" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          <button className="w-full py-2 bg-blue-700 text-white font-semibold rounded-lg">Save Category</button>
        </form>
      </Modal>
    </div>
  );
}

export function TaskTypesPage() {
  const { notify } = useToast();
  const [types, setTypes] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ categoryId: '', name: '', frequency: 'Monthly', dueDay: 20, dueMonthOffset: 1, description: '' });

  const load = async () => {
    try {
      const [t, c] = await Promise.all([api.get('/tasks/types'), api.get('/tasks/categories')]);
      setTypes(t);
      setCats(c);
      if (c[0]?.id && !form.categoryId) setForm((f) => ({ ...f, categoryId: c[0].id }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load task types', 'error');
    }
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">Task Types</h1>
        <button onClick={() => setOpen(true)} className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg">
          + New Task Type
        </button>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">NAME</th>
              <th className="px-4 py-3 text-left">CATEGORY</th>
              <th className="px-4 py-3 text-left">FREQUENCY</th>
              <th className="px-4 py-3 text-left">STATUTORY DUE RULE</th>
              <th className="px-4 py-3 text-right">ACTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {types.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 font-semibold">{t.name}</td>
                <td className="px-4 py-2.5">{t.category_name}</td>
                <td className="px-4 py-2.5">{t.frequency}</td>
                <td className="px-4 py-2.5 font-mono-tabular">Day {t.due_day} (+{t.due_month_offset} mo)</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    onClick={async () => {
                      await api.del(`/tasks/types/${t.id}`);
                      notify('Task type deleted');
                      load();
                    }}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="New Task Type">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.post('/tasks/types', form);
            setOpen(false);
            notify('Task type created');
            load();
          }}
          className="space-y-3 text-xs"
        >
          <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
            {cats.map((c) => (
              <option key={c.id} value={c.id} className="text-slate-900">{c.name}</option>
            ))}
          </select>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Task type name" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          <div className="grid grid-cols-3 gap-2">
            <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="px-2 py-2 border border-slate-200 rounded-lg bg-transparent">
              <option className="text-slate-900">Monthly</option>
              <option className="text-slate-900">Quarterly</option>
              <option className="text-slate-900">Yearly</option>
            </select>
            <input type="number" value={form.dueDay} onChange={(e) => setForm({ ...form, dueDay: Number(e.target.value) })} placeholder="Day" className="px-2 py-2 border border-slate-200 rounded-lg bg-transparent" />
            <input type="number" value={form.dueMonthOffset} onChange={(e) => setForm({ ...form, dueMonthOffset: Number(e.target.value) })} placeholder="Offset" className="px-2 py-2 border border-slate-200 rounded-lg bg-transparent" />
          </div>
          <button className="w-full py-2 bg-blue-700 text-white font-semibold rounded-lg">Save</button>
        </form>
      </Modal>
    </div>
  );
}

export function SuccessorTasksPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{ rules: any[]; queue: any[] }>({ rules: [], queue: [] });
  const [types, setTypes] = useState<any[]>([]);
  const [tab, setTab] = useState<'Pending' | 'Created' | 'Cancelled'>('Pending');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ sourceTaskTypeId: '', targetTaskTypeId: '', delayDays: 0 });

  const load = async () => {
    try {
      const [d, tt] = await Promise.all([api.get('/tasks/successor/list'), api.get('/tasks/types')]);
      setData(d);
      setTypes(tt);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load successor rules', 'error');
    }
  };
  useEffect(() => {
    load();
  }, []);

  const filteredQueue = data.queue.filter((q) => q.status === tab);

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Successor Tasks</h1>
          <p className="text-xs text-slate-500">Tasks scheduled automatically when a prerequisite workflow task is completed.</p>
        </div>
        <button onClick={() => setOpen(true)} className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg">
          + Add Successor Rule
        </button>
      </div>

      {/* Rules summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="text-xs font-semibold text-slate-500 mb-2">Configured Rules ({data.rules.length})</div>
        <div className="flex flex-wrap gap-2">
          {data.rules.map((r) => (
            <div key={r.id} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <strong>{r.source_name}</strong> → <strong>{r.target_name}</strong> ({r.delay_days}d delay)
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        {(['Pending', 'Created', 'Cancelled'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${tab === t ? 'bg-blue-700 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredQueue.length === 0 ? (
          <EmptyState icon={GitBranch} title={`No ${tab.toLowerCase()} successor tasks`} description="Complete a task matching a successor rule to queue follow-up tasks." />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">CLIENT</th>
                <th className="px-4 py-3 text-left">COMPLETED TASK</th>
                <th className="px-4 py-3 text-left">PERIOD</th>
                <th className="px-4 py-3 text-left">SUCCESSOR TASK</th>
                <th className="px-4 py-3 text-left">SCHEDULED ON</th>
                <th className="px-4 py-3 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredQueue.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-2.5 font-semibold">{q.file_no} · {q.client_name}</td>
                  <td className="px-4 py-2.5">{q.completed_task_name}</td>
                  <td className="px-4 py-2.5 font-mono-tabular">{q.period}</td>
                  <td className="px-4 py-2.5 font-medium text-blue-700">{q.successor_task_name}</td>
                  <td className="px-4 py-2.5 font-mono-tabular">{q.scheduled_on}</td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    {q.status === 'Pending' && (
                      <>
                        <button
                          onClick={async () => {
                            await api.put(`/tasks/successor/queue/${q.id}`, { status: 'Created' });
                            notify('Successor task created');
                            load();
                          }}
                          className="text-blue-600 hover:underline font-medium"
                        >
                          Create Now
                        </button>
                        <button
                          onClick={async () => {
                            await api.put(`/tasks/successor/queue/${q.id}`, { status: 'Cancelled' });
                            load();
                          }}
                          className="text-red-600 hover:underline"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Successor Task Rule">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.post('/tasks/successor/rules', form);
            setOpen(false);
            notify('Successor rule added');
            load();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">When this task completes *</label>
            <select required value={form.sourceTaskTypeId} onChange={(e) => setForm({ ...form, sourceTaskTypeId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
              <option value="">Select source task</option>
              {types.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900">{t.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Create / schedule this task *</label>
            <select required value={form.targetTaskTypeId} onChange={(e) => setForm({ ...form, targetTaskTypeId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
              <option value="">Select successor task</option>
              {types.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900">{t.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Delay (days; 0 = immediate)</label>
            <input type="number" min={0} value={form.delayDays} onChange={(e) => setForm({ ...form, delayDays: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          </div>
          <button className="w-full py-2 bg-blue-700 text-white font-semibold rounded-lg">Save Rule</button>
        </form>
      </Modal>
    </div>
  );
}
