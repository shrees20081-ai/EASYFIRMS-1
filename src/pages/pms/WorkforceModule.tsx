import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, Clock, Download, Play, Plus, Square, Trash2 } from 'lucide-react';
import { api, exportToExcel, formatDateDisplay } from '../../lib/api';
import { EmptyState, LoadingSpinner, StatusText, useToast } from '../../components/ui/SharedUI';

export function AttendanceTrackingPage() {
  const { notify } = useToast();
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .get(`/attendance?date=${attDate}`)
      .then(setRows)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [attDate]);

  const markRow = async (r: any, status: string) => {
    try {
      await api.post('/attendance', {
        userId: r.userId,
        attDate,
        status,
        checkIn: r.checkIn || '09:30',
        checkOut: r.checkOut || '18:30',
        notes: r.notes || '',
      });
      notify(`Marked ${r.fullName} as ${status}.`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const markEveryonePresent = async () => {
    try {
      await api.post('/attendance/mark-all', { attDate });
      notify('All active team members marked Present.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Daily Attendance Tracking</h1>
          <p className="text-xs text-slate-500 mt-0.5">Record staff & article check-in, leaves, and half-days</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={attDate}
            onChange={(e) => setAttDate(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <button
            onClick={markEveryonePresent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Mark Everyone Present
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Team Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Check In / Out</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Quick Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.userId}>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{r.fullName}</td>
                    <td className="px-4 py-3 text-slate-500">{r.role}</td>
                    <td className="px-4 py-3 font-mono-tabular">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          value={r.checkIn || '09:30'}
                          onChange={(e) =>
                            setRows((prev) => prev.map((x) => (x.userId === r.userId ? { ...x, checkIn: e.target.value } : x)))
                          }
                          className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                        />
                        <span>–</span>
                        <input
                          type="time"
                          value={r.checkOut || '18:30'}
                          onChange={(e) =>
                            setRows((prev) => prev.map((x) => (x.userId === r.userId ? { ...x, checkOut: e.target.value } : x)))
                          }
                          className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3">{r.status ? <StatusText status={r.status} /> : <span className="text-slate-400">Not marked</span>}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {['Present', 'Half-day', 'Leave', 'Absent'].map((st) => (
                          <button
                            key={st}
                            onClick={() => markRow(r, st)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                              r.status === st
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AttendanceSettingsPage() {
  const { notify } = useToast();
  const [weeklyHolidays, setWeeklyHolidays] = useState<string[]>(['Sunday']);
  const [defaultPresent, setDefaultPresent] = useState(false);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [newDate, setNewDate] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const load = () => {
    Promise.all([api.get('/settings'), api.get('/attendance/holidays')])
      .then(([s, h]) => {
        if (s.settings?.weekly_holidays_json) {
          try {
            setWeeklyHolidays(JSON.parse(s.settings.weekly_holidays_json));
          } catch {
            setWeeklyHolidays(['Sunday']);
          }
        }
        setDefaultPresent(Boolean(s.settings?.default_present));
        setHolidays(h);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
  }, []);

  const toggleDay = async (day: string) => {
    const next = weeklyHolidays.includes(day) ? weeklyHolidays.filter((d) => d !== day) : [...weeklyHolidays, day];
    setWeeklyHolidays(next);
    try {
      await api.put('/settings', { weekly_holidays: next });
      notify('Weekly holiday settings saved.');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleDefaultPresent = async () => {
    const next = !defaultPresent;
    setDefaultPresent(next);
    try {
      await api.put('/settings', { default_present: next });
      notify('Attendance default updated.');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/attendance/holidays', { holidayDate: newDate, description: newDesc });
      notify('Holiday added.');
      setNewDate('');
      setNewDesc('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const removeHoliday = async (id: string) => {
    try {
      await api.del(`/attendance/holidays/${id}`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Attendance Settings & Holidays</h1>
        <p className="text-xs text-slate-500 mt-0.5">Configure weekly off days and statutory firm holidays</p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div>
          <div className="font-semibold text-sm mb-2">Weekly Off Days</div>
          <div className="flex flex-wrap gap-2">
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => (
              <button
                key={d}
                onClick={() => toggleDay(d)}
                className={`px-3 py-1.5 rounded-lg border font-medium ${
                  weeklyHolidays.includes(d) ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2.5 pt-2 cursor-pointer">
          <input type="checkbox" checked={defaultPresent} onChange={toggleDefaultPresent} />
          <span>Assume working staff are Present by default unless marked Leave/Absent</span>
        </label>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="font-semibold text-sm">Firm Public Holidays</div>
        <form onSubmit={addHoliday} className="flex flex-wrap gap-2">
          <input
            type="date"
            required
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
          <input
            required
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Holiday occasion (e.g. Diwali, Republic Day)"
            className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
          <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Holiday</button>
        </form>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {holidays.map((h) => (
            <div key={h.id} className="py-2.5 flex items-center justify-between">
              <div>
                <span className="font-mono-tabular font-semibold mr-3">{formatDateDisplay(h.holiday_date)}</span>
                <span>{h.description}</span>
              </div>
              <button onClick={() => removeHoliday(h.id)} className="text-slate-400 hover:text-red-600 p-1">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AttendanceReportPage() {
  const { notify } = useToast();
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 8) + '01');
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [tab, setTab] = useState<'daily' | 'summary'>('summary');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .get(`/attendance/report?from=${from}&to=${to}`)
      .then(setRows)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [from, to]);

  const summary = useMemo(() => {
    const map = new Map<string, { name: string; present: number; halfDay: number; leave: number; absent: number }>();
    for (const r of rows) {
      const cur = map.get(r.user_id) || { name: r.user_name, present: 0, halfDay: 0, leave: 0, absent: 0 };
      if (r.status === 'Present') cur.present++;
      else if (r.status === 'Half-day') cur.halfDay++;
      else if (r.status === 'Leave') cur.leave++;
      else if (r.status === 'Absent') cur.absent++;
      map.set(r.user_id, cur);
    }
    return Array.from(map.values());
  }, [rows]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Attendance Report</h1>
          <p className="text-xs text-slate-500 mt-0.5">Monthly & date-range staff attendance summaries</p>
        </div>
        <button
          onClick={() => exportToExcel(rows, 'easyfirms-attendance-report')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
        >
          <Download className="w-3.5 h-3.5" /> Export XLSX
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('summary')}
            className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'summary' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
          >
            Staff Summary
          </button>
          <button
            onClick={() => setTab('daily')}
            className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'daily' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
          >
            Daily Logs
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
          <span>to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={CalendarCheck} title="No attendance records in range" description="Mark daily attendance in Attendance → Tracking." />
        ) : tab === 'summary' ? (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3 text-right">Present</th>
                <th className="px-4 py-3 text-right">Half-day</th>
                <th className="px-4 py-3 text-right">Leave</th>
                <th className="px-4 py-3 text-right">Absent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
              {summary.map((s, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-3 font-sans font-medium">{s.name}</td>
                  <td className="px-4 py-3 text-right text-emerald-600">{s.present}</td>
                  <td className="px-4 py-3 text-right text-amber-600">{s.halfDay}</td>
                  <td className="px-4 py-3 text-right">{s.leave}</td>
                  <td className="px-4 py-3 text-right text-red-600">{s.absent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">In – Out</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono-tabular">{formatDateDisplay(r.att_date)}</td>
                  <td className="px-4 py-2.5 font-medium">{r.user_name}</td>
                  <td className="px-4 py-2.5 font-mono-tabular">{r.check_in} – {r.check_out}</td>
                  <td className="px-4 py-2.5"><StatusText status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function TimeAddPage() {
  const { notify } = useToast();
  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [mode, setMode] = useState<'timer' | 'manual'>('timer');
  const [form, setForm] = useState({
    clientId: '',
    taskId: '',
    entryType: 'Task',
    entryDate: new Date().toISOString().slice(0, 10),
    startTime: '10:00',
    endTime: '11:30',
    minutes: 90,
    comment: '',
  });

  const load = () => {
    Promise.all([api.get('/clients?active=1'), api.get('/tasks'), api.get('/time-tracking')])
      .then(([c, t, e]) => {
        setClients(c);
        setTasks(t);
        setEntries(e);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener('easyfirms:timer', h);
    return () => window.removeEventListener('easyfirms:timer', h);
  }, []);

  const runningTimer = entries.find((e) => e.is_running);

  const startTimer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/time-tracking/start', form);
      notify('Live timer started.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const stopTimer = async (id: string) => {
    try {
      const res = await api.post(`/time-tracking/stop/${id}`);
      notify(`Timer stopped (${res.minutes} min logged).`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const addManual = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/time-tracking', form);
      notify('Time entry logged.');
      setForm({ ...form, comment: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const recalcMinutes = (start: string, end: string) => {
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    if (!Number.isNaN(sh) && !Number.isNaN(eh)) {
      const diff = eh * 60 + em - (sh * 60 + sm);
      if (diff > 0) setForm((prev) => ({ ...prev, startTime: start, endTime: end, minutes: diff }));
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Time Tracking</h1>
        <p className="text-xs text-slate-500 mt-0.5">Start a live stopwatch or log billable staff hours per client task</p>
      </div>

      {runningTimer && (
        <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-blue-800 dark:text-blue-200">
              Active Timer Running · Started at {runningTimer.start_time}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {runningTimer.client_name || 'Internal'} · {runningTimer.task_title || runningTimer.comment || 'Work in progress'}
            </div>
          </div>
          <button
            onClick={() => stopTimer(runningTimer.id)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold"
          >
            <Square className="w-3.5 h-3.5 fill-current" /> Stop Timer
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="flex gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <button
            onClick={() => setMode('timer')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold ${mode === 'timer' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
          >
            Live Stopwatch
          </button>
          <button
            onClick={() => setMode('manual')}
            className={`px-3.5 py-1.5 rounded-lg font-semibold ${mode === 'manual' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
          >
            Manual Entry
          </button>
        </div>

        <form onSubmit={mode === 'timer' ? startTimer : addManual} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Client</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Internal / Practice Admin</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.file_no} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Linked Task</label>
              <select
                value={form.taskId}
                onChange={(e) => setForm({ ...form, taskId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">General / No Task</option>
                {tasks
                  .filter((t) => !form.clientId || t.client_id === form.clientId)
                  .map((t) => (
                    <option key={t.id} value={t.id} className="text-slate-900">
                      {t.title} ({t.period})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Entry Type</label>
              <select
                value={form.entryType}
                onChange={(e) => setForm({ ...form, entryType: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Task" className="text-slate-900">Task</option>
                <option value="Client" className="text-slate-900">Client Advisory</option>
                <option value="Other" className="text-slate-900">Other / Admin</option>
              </select>
            </div>
          </div>

          {mode === 'manual' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-medium mb-1">Date</label>
                <input
                  type="date"
                  value={form.entryDate}
                  onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Start Time</label>
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => recalcMinutes(e.target.value, form.endTime)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">End Time</label>
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => recalcMinutes(form.startTime, e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Duration (Minutes)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.minutes}
                  onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-medium mb-1">Work Description / Comment {mode === 'manual' ? '*' : ''}</label>
            <input
              required={mode === 'manual'}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
              placeholder="e.g. GSTR-2B reconciliation & ITC verification"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>

          <div className="flex justify-end">
            {mode === 'timer' ? (
              <button
                disabled={Boolean(runningTimer)}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Start Live Timer
              </button>
            ) : (
              <button className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">
                <Plus className="w-3.5 h-3.5" /> Log Time Entry
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function TimeActiveReportPage() {
  const { notify } = useToast();
  const [entries, setEntries] = useState<any[]>([]);
  const load = () =>
    api
      .get('/time-tracking')
      .then((rows) => setEntries(rows.filter((r: any) => r.is_running)))
      .catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const stop = async (id: string) => {
    try {
      const res = await api.post(`/time-tracking/stop/${id}`);
      notify(`Stopped timer (${res.minutes} min logged).`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Active Tracking Report</h1>
        <p className="text-xs text-slate-500 mt-0.5">See which team members currently have running timers</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {entries.length === 0 ? (
          <EmptyState icon={Clock} title="No active timers running" description="Start a stopwatch from Time Tracking → Add Time." />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Client & Task</th>
                <th className="px-4 py-3">Started At</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-semibold">{e.user_name}</td>
                  <td className="px-4 py-3">
                    {e.client_name || 'Internal'} · {e.task_title || e.comment}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular">{e.start_time}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => stop(e.id)} className="px-3 py-1 bg-red-600 text-white rounded text-[11px] font-medium">
                      Stop
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function TimeYourReportPage() {
  const { notify } = useToast();
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .get('/time-tracking')
      .then((rows) => setEntries(rows.filter((r: any) => !r.is_running)))
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, []);

  const totalMinutes = entries.reduce((s, r) => s + Number(r.minutes || 0), 0);

  const remove = async (id: string) => {
    try {
      await api.del(`/time-tracking/${id}`);
      notify('Time entry deleted.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Time Tracking Timesheet</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Total logged: <strong className="font-mono-tabular">{(totalMinutes / 60).toFixed(2)} hrs</strong> ({totalMinutes} mins)
          </p>
        </div>
        <button
          onClick={() => exportToExcel(entries, 'easyfirms-time-report')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
        >
          <Download className="w-3.5 h-3.5" /> Export XLSX
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : entries.length === 0 ? (
          <EmptyState icon={Clock} title="No logged time entries" description="Log billable hours via Time Tracking → Add Time." />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Client / Task</th>
                <th className="px-4 py-3">Comment</th>
                <th className="px-4 py-3 text-right">Duration</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono-tabular">{formatDateDisplay(r.entry_date)}</td>
                  <td className="px-4 py-2.5">{r.user_name}</td>
                  <td className="px-4 py-2.5 font-medium">
                    {r.client_name || 'Internal'} {r.task_title ? `· ${r.task_title}` : ''}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{r.comment}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">{r.minutes} min</td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => remove(r.id)} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
