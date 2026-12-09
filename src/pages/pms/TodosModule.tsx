import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Circle, ListChecks, Plus, Star, Trash2 } from 'lucide-react';
import { api, formatDateDisplay } from '../../lib/api';
import { EmptyState, LoadingSpinner, Modal, useToast } from '../../components/ui/SharedUI';

type BucketKey = 'all' | 'starred' | 'today' | 'tomorrow' | 'overdue' | 'week' | 'later' | 'nodate';

export default function TodosPage() {
  const { notify } = useToast();
  const [todos, setTodos] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [bucket, setBucket] = useState<BucketKey>('all');
  const [tab, setTab] = useState<'open' | 'completed'>('open');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [userFilter, setUserFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    dueDate: new Date().toISOString().slice(0, 10),
    isStarred: false,
    remindMe: false,
    repeatFreq: 'None',
    clientId: '',
    assignedUserId: '',
    category: 'Follow Up',
  });

  const load = () => {
    setLoading(true);
    Promise.all([api.get('/todos'), api.get('/clients?active=1'), api.get('/users')])
      .then(([td, cl, us]) => {
        setTodos(td);
        setClients(cl);
        setUsers(us);
      })
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(todayStr + 'T00:00:00Z').getTime();

  const matchesBucket = (t: any, key: BucketKey) => {
    if (key === 'all') return true;
    if (key === 'starred') return Boolean(t.is_starred);
    if (key === 'nodate') return !t.due_date;
    if (!t.due_date) return false;
    const diff = Math.round((new Date(t.due_date + 'T00:00:00Z').getTime() - todayMs) / 86400000);
    if (key === 'today') return diff === 0;
    if (key === 'tomorrow') return diff === 1;
    if (key === 'overdue') return diff < 0 && !t.is_completed;
    if (key === 'week') return diff >= 0 && diff <= 7;
    if (key === 'later') return diff > 7;
    return true;
  };

  const filtered = useMemo(() => {
    return todos.filter((t) => {
      if (tab === 'open' && t.is_completed) return false;
      if (tab === 'completed' && !t.is_completed) return false;
      if (!matchesBucket(t, bucket)) return false;
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (userFilter !== 'All' && t.assigned_user_id !== userFilter) return false;
      return true;
    });
  }, [todos, tab, bucket, categoryFilter, userFilter]);

  const bucketCounts = useMemo(() => {
    const open = todos.filter((t) => !t.is_completed);
    return {
      all: open.length,
      starred: open.filter((t) => matchesBucket(t, 'starred')).length,
      today: open.filter((t) => matchesBucket(t, 'today')).length,
      tomorrow: open.filter((t) => matchesBucket(t, 'tomorrow')).length,
      overdue: open.filter((t) => matchesBucket(t, 'overdue')).length,
      week: open.filter((t) => matchesBucket(t, 'week')).length,
      later: open.filter((t) => matchesBucket(t, 'later')).length,
      nodate: open.filter((t) => matchesBucket(t, 'nodate')).length,
    };
  }, [todos]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      await api.post('/todos', form);
      notify('To-do created.');
      setModalOpen(false);
      setForm({
        title: '',
        description: '',
        dueDate: todayStr,
        isStarred: false,
        remindMe: false,
        repeatFreq: 'None',
        clientId: '',
        assignedUserId: '',
        category: 'Follow Up',
      });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleComplete = async (t: any) => {
    try {
      await api.put(`/todos/${t.id}`, { isCompleted: !t.is_completed });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleStar = async (t: any) => {
    try {
      await api.put(`/todos/${t.id}`, { isStarred: !t.is_starred });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const removeTodo = async (id: string) => {
    try {
      await api.del(`/todos/${id}`);
      notify('To-do deleted.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const sidebarItems: Array<{ key: BucketKey; label: string; count: number }> = [
    { key: 'all', label: 'All Open', count: bucketCounts.all },
    { key: 'starred', label: 'Starred', count: bucketCounts.starred },
    { key: 'today', label: 'Today', count: bucketCounts.today },
    { key: 'tomorrow', label: 'Tomorrow', count: bucketCounts.tomorrow },
    { key: 'overdue', label: 'Overdue', count: bucketCounts.overdue },
    { key: 'week', label: 'This Week', count: bucketCounts.week },
    { key: 'later', label: 'Later', count: bucketCounts.later },
    { key: 'nodate', label: 'Without Due Date', count: bucketCounts.nodate },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">To-Do & Partner Follow-ups</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track ad-hoc client follow-ups, OTP collections, and partner reviews outside recurring compliance tasks
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" /> Add To-Do
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Filter Sidebar */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
            {sidebarItems.map((it) => (
              <button
                key={it.key}
                onClick={() => setBucket(it.key)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  bucket === it.key
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{it.label}</span>
                <span className={`font-mono-tabular ${bucket === it.key ? 'text-blue-100' : 'text-slate-400'}`}>{it.count}</span>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Category</label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="All" className="text-slate-900">All Categories</option>
                <option value="Follow Up" className="text-slate-900">Follow Up</option>
                <option value="Document Collection" className="text-slate-900">Document Collection</option>
                <option value="Billing" className="text-slate-900">Billing</option>
                <option value="Partner Review" className="text-slate-900">Partner Review</option>
                <option value="No category" className="text-slate-900">No category</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Assigned Staff</label>
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="All" className="text-slate-900">All Team Members</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id} className="text-slate-900">
                    {u.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Main To-Do List */}
        <div className="lg:col-span-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setTab('open')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'open' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Open
              </button>
              <button
                onClick={() => setTab('completed')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'completed' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Completed
              </button>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular">{filtered.length} item(s)</span>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading to-dos..." />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No to-dos in this view"
              description="Create a quick follow-up or adjust your filters."
              actionLabel="Add To-Do"
              onAction={() => setModalOpen(true)}
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((t) => {
                const isOverdue = !t.is_completed && t.due_date && t.due_date < todayStr;
                return (
                  <div key={t.id} className="px-4 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        onClick={() => toggleComplete(t)}
                        className="mt-0.5 text-slate-400 hover:text-blue-600 shrink-0"
                        title={t.is_completed ? 'Reopen' : 'Mark completed'}
                      >
                        {t.is_completed ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4" />}
                      </button>
                      <div className="min-w-0">
                        <div className={`text-sm font-medium ${t.is_completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                          {t.title}
                        </div>
                        {t.description && <div className="text-xs text-slate-500 mt-0.5">{t.description}</div>}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1.5">
                          {t.client_name && <span>Client: {t.client_name}</span>}
                          {t.client_name && <span>·</span>}
                          <span>{t.category || 'No category'}</span>
                          <span>·</span>
                          <span>{t.assigned_user_name || 'Unassigned'}</span>
                          {t.due_date && (
                            <>
                              <span>·</span>
                              <span className={`inline-flex items-center gap-1 font-mono-tabular ${isOverdue ? 'text-red-600 font-semibold' : ''}`}>
                                <Calendar className="w-3 h-3" /> {formatDateDisplay(t.due_date)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => toggleStar(t)}
                        className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 ${
                          t.is_starred ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'
                        }`}
                        title="Star"
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                      <button
                        onClick={() => removeTodo(t.id)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add To-Do Item">
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium mb-1">Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Collect GSTR-2B reconciliation approval"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Due Date</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Follow Up" className="text-slate-900">Follow Up</option>
                <option value="Document Collection" className="text-slate-900">Document Collection</option>
                <option value="Billing" className="text-slate-900">Billing</option>
                <option value="Partner Review" className="text-slate-900">Partner Review</option>
                <option value="No category" className="text-slate-900">No category</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Client (Optional)</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Internal / None</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.file_no} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Assign To</label>
              <select
                value={form.assignedUserId}
                onChange={(e) => setForm({ ...form, assignedUserId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Self</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id} className="text-slate-900">
                    {u.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isStarred}
                onChange={(e) => setForm({ ...form, isStarred: e.target.checked })}
              />
              <span>Starred priority</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.remindMe}
                onChange={(e) => setForm({ ...form, remindMe: e.target.checked })}
              />
              <span>Notify me on due date</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Save To-Do</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
