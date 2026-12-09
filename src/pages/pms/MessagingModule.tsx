import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, Bot, CheckCircle2, Lock, Mail, MessageSquare, Play, Plus, Send, Trash2 } from 'lucide-react';
import { api, formatDateDisplay } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';

interface WhatsAppBulkStatus {
  firmId: string;
  planCode: string;
  isPaid: boolean;
  isFreeTrial: boolean;
  freeLimit: number;
  freeUsed: number;
  freeRemaining: number;
  hasRichAutomate: boolean;
  hasWhatsAppApi: boolean;
}

export function ChatPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeId, setActiveId] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [kindTab, setKindTab] = useState('All');
  const [input, setInput] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [newForm, setNewForm] = useState({ kind: 'Group', title: '' });
  const endRef = useRef<HTMLDivElement>(null);

  const loadConvs = () => {
    api
      .get('/messages/conversations')
      .then((rows) => {
        setConversations(rows);
        if (!activeId && rows[0]?.id) setActiveId(rows[0].id);
      })
      .catch((err) => notify(err.message, 'error'));
  };

  useEffect(() => {
    loadConvs();
    const handler = (e: any) => {
      const payload = e.detail;
      if (!payload) return;
      setMessages((prev) =>
        payload.conversation_id === activeId && !prev.some((m) => m.id === payload.id) ? [...prev, payload] : prev
      );
      loadConvs();
    };
    window.addEventListener('easyfirms:chat', handler);
    return () => window.removeEventListener('easyfirms:chat', handler);
  }, [activeId]);

  useEffect(() => {
    if (!activeId) return;
    api.get(`/messages/conversations/${activeId}/messages`).then(setMessages).catch((err) => notify(err.message, 'error'));
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !activeId) return;
    const text = input.trim();
    setInput('');
    try {
      const msg = await api.post(`/messages/conversations/${activeId}/messages`, { content: text });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const createConv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.title.trim()) return;
    try {
      const res = await api.post('/messages/conversations', newForm);
      setNewOpen(false);
      setNewForm({ kind: 'Group', title: '' });
      loadConvs();
      setActiveId(res.id);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const filteredConvs = conversations.filter((c) => kindTab === 'All' || c.kind === kindTab);
  const activeConv = conversations.find((c) => c.id === activeId);

  return (
    <div className="h-[calc(100vh-8.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
      <div className="md:col-span-4 border-r border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-bold text-slate-900 dark:text-white">Team & Client Chat</h1>
            <button
              onClick={() => setNewOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 text-white rounded-lg text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {['All', 'Direct', 'Group', 'Task', 'Client'].map((k) => (
              <button
                key={k}
                onClick={() => setKindTab(k)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                  kindTab === k ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filteredConvs.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveId(c.id)}
              className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                activeId === c.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.title}</span>
                <span className="text-[10px] text-slate-400">{c.kind}</span>
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">{c.last_message || 'No messages yet'}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="md:col-span-8 flex flex-col bg-[#F4F6FA] dark:bg-slate-950">
        {!activeConv ? (
          <div className="flex-1 flex items-center justify-center">
            <EmptyState icon={MessageSquare} title="Select a conversation" description="Pick a channel or start a new task/client thread." />
          </div>
        ) : (
          <>
            <div className="px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold">{activeConv.title}</div>
                <div className="text-[11px] text-slate-500">{activeConv.kind} Channel · Live WebSocket sync</div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {messages.map((m) => {
                const mine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <span className="text-[10px] text-slate-500 mb-1">
                      {m.sender_name} · {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <div
                      className={`px-3.5 py-2 rounded-xl text-xs max-w-[75%] ${
                        mine
                          ? 'bg-blue-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>
            <form onSubmit={send} className="p-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Write an internal note or update..."
                className="flex-1 px-3.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
              <button className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold">
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            </form>
          </>
        )}
      </div>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Start New Conversation">
        <form onSubmit={createConv} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Channel Type</label>
            <select
              value={newForm.kind}
              onChange={(e) => setNewForm({ ...newForm, kind: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            >
              <option value="Group" className="text-slate-900">Group</option>
              <option value="Direct" className="text-slate-900">Direct</option>
              <option value="Task" className="text-slate-900">Task</option>
              <option value="Client" className="text-slate-900">Client</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Title *</label>
            <input
              required
              value={newForm.title}
              onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
              placeholder="e.g. Tax Audit FY 25-26 Review"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Create</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function BulkMessageSendPage() {
  const { notify } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [groups, setGroups] = useState<any[]>([]);
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);

  const [filter, setFilter] = useState({
    groupId: '',
    taskTypeId: '',
    period: '',
    channel: 'WhatsApp',
    contactScope: 'Primary',
  });
  const [recipients, setRecipients] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [templateName, setTemplateName] = useState('Custom Message');
  const [subject, setSubject] = useState('');
  const [messageBody, setMessageBody] = useState(
    'Dear Client, kindly share your pending GST purchase invoices and OTP confirmation for {{Period}}.'
  );
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [waStatus, setWaStatus] = useState<WhatsAppBulkStatus | null>(null);

  const loadWhatsAppStatus = () => {
    api
      .get('/bulk-messages/whatsapp-status')
      .then((res) => setWaStatus(res))
      .catch(() => {});
  };

  useEffect(() => {
    Promise.all([api.get('/settings'), api.get('/tasks/types'), api.get('/bulk-messages/templates')])
      .then(([s, tt, tpl]) => {
        setGroups(s.groups || []);
        setTaskTypes(tt || []);
        setTemplates(tpl || []);
      })
      .catch((err) => notify(err.message, 'error'));
    loadWhatsAppStatus();
  }, []);

  const previewRecipients = async () => {
    try {
      const rows = await api.post('/bulk-messages/preview-recipients', filter);
      setRecipients(rows);
      const nextSel: Record<string, boolean> = {};
      for (const r of rows) nextSel[r.clientId] = r.hasContact;
      setSelectedIds(nextSel);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    previewRecipients();
  }, [filter.channel, filter.groupId, filter.taskTypeId, filter.period, filter.contactScope]);

  const chosenRecipients = recipients.filter((r) => selectedIds[r.clientId]);
  const blockedFreeTrialWhatsApp = filter.channel === 'WhatsApp' && Boolean(waStatus?.isFreeTrial);

  const sendCampaign = async () => {
    if (blockedFreeTrialWhatsApp) {
      return notify('WhatsApp bulk messaging is only available for paid users. Upgrade your firm plan to send WhatsApp campaigns.', 'error');
    }
    if (chosenRecipients.length === 0) return notify('Select at least one recipient.', 'error');
    setSending(true);
    try {
      const res = await api.post('/bulk-messages/send', {
        channel: filter.channel,
        templateName,
        subject: filter.channel === 'Email' ? subject.trim() : '',
        messageBody,
        recipients: chosenRecipients,
      });
      setResult(res);
      if (res.quota) {
        setWaStatus((prev) => (prev ? { ...prev, ...res.quota } : res.quota));
      } else {
        loadWhatsAppStatus();
      }
      const via =
        res.provider && res.provider !== 'sandbox'
          ? ` via ${res.provider}`
          : res.provider === 'sandbox'
            ? ' (Sandbox Preview)'
            : '';
      notify(`Campaign completed${via}: ${res.sentCount} sent, ${res.failedCount} failed.`);
    } catch (err: any) {
      notify(err.message, 'error');
      loadWhatsAppStatus();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Send Bulk WhatsApp / Email</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          3-step client communication workflow with RichAutomate primary + WhatsApp API delivery and Brevo email logs
        </p>
      </div>

      {filter.channel === 'WhatsApp' && waStatus && (
        waStatus.isFreeTrial ? (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-amber-950 dark:text-amber-100 text-sm">
                  WhatsApp bulk messaging is only available for paid users
                </div>
                <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                  Your practice is currently on the <strong>Free Trial</strong> plan. Upgrade to any paid plan to unlock{' '}
                  <strong className="font-mono-tabular">90 free RichAutomate messages</strong> once, followed by automatic WhatsApp Cloud API delivery. Email bulk campaigns remain available on Free Trial.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setFilter({ ...filter, channel: 'Email' })}
                className="px-3 py-2 border border-amber-300 dark:border-amber-700 rounded-lg font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
              >
                Use Email Channel
              </button>
              <Link
                to="/pms/billing"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold whitespace-nowrap"
              >
                Upgrade Plan <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 font-bold">
                WA
              </div>
              <div>
                <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>
                    Primary Engine:{' '}
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {waStatus.freeRemaining > 0 ? 'RichAutomate API (90-Msg Free Quota)' : 'WhatsApp Cloud API (Overflow)'}
                    </span>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span className="text-slate-500 font-normal">
                    Fallback: WhatsApp Cloud API after 90 free messages
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {waStatus.freeRemaining > 0
                    ? `${waStatus.freeRemaining} free RichAutomate message(s) left out of ${waStatus.freeLimit} one-time paid allowance.`
                    : 'Your one-time 90 free RichAutomate messages are used. Campaigns now route automatically via WhatsApp Cloud API.'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">RichAutomate Free Quota</div>
                <div className="font-mono-tabular font-bold text-sm text-slate-900 dark:text-white">
                  {waStatus.freeUsed} / {waStatus.freeLimit}
                </div>
              </div>
              <div className="w-24 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${waStatus.freeRemaining > 0 ? 'bg-emerald-600' : 'bg-blue-600'}`}
                  style={{ width: `${Math.min(100, Math.round((waStatus.freeUsed / Math.max(1, waStatus.freeLimit)) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        )
      )}

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-3 text-xs">
        {[
          { n: 1, title: '1. Who (Audience Filter)' },
          { n: 2, title: '2. Message & Template' },
          { n: 3, title: '3. Review & Send' },
        ].map((s) => (
          <button
            key={s.n}
            onClick={() => setStep(s.n as 1 | 2 | 3)}
            className={`px-4 py-2.5 rounded-xl border text-left font-semibold ${
              step === s.n
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Channel</label>
              <select
                value={filter.channel}
                onChange={(e) => setFilter({ ...filter, channel: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="WhatsApp" className="text-slate-900">WhatsApp</option>
                <option value="Email" className="text-slate-900">Email</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Client Group</label>
              <select
                value={filter.groupId}
                onChange={(e) => setFilter({ ...filter, groupId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">All Clients</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id} className="text-slate-900">
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Filter by Task Type</label>
              <select
                value={filter.taskTypeId}
                onChange={(e) => setFilter({ ...filter, taskTypeId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Any Task</option>
                {taskTypes.map((tt) => (
                  <option key={tt.id} value={tt.id} className="text-slate-900">
                    {tt.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 w-8">Sel</th>
                  <th className="px-3 py-2">File No & Client</th>
                  <th className="px-3 py-2">Contact Person</th>
                  <th className="px-3 py-2">{filter.channel} Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recipients.map((r) => (
                  <tr key={r.clientId}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedIds[r.clientId])}
                        onChange={(e) => setSelectedIds({ ...selectedIds, [r.clientId]: e.target.checked })}
                      />
                    </td>
                    <td className="px-3 py-2 font-medium">
                      {r.fileNo} - {r.clientName}
                    </td>
                    <td className="px-3 py-2">{r.contactName}</td>
                    <td className="px-3 py-2 font-mono-tabular">{r.recipient || <span className="text-red-500">Missing</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button onClick={() => setStep(2)} className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              Next: Compose Message →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Load Saved Template</label>
            <select
              onChange={(e) => {
                const tpl = templates.find((t) => t.id === e.target.value);
                if (tpl) {
                  setTemplateName(tpl.name);
                  setSubject(tpl.subject || '');
                  setMessageBody(tpl.body);
                }
              }}
              className="w-full sm:w-80 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            >
              <option value="" className="text-slate-900">Select a template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900">
                  [{t.channel}] {t.name}
                </option>
              ))}
            </select>
          </div>
          {filter.channel === 'Email' && (
            <div>
              <label className="block font-medium mb-1">Email Subject (Brevo API / SMTP)</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Pending GST Invoices & Return Reminder"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          )}
          <div>
            <label className="block font-medium mb-1">Message Body</label>
            <textarea
              rows={5}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
            <p className="text-[11px] text-slate-500 mt-1">Available variables: {'{{ClientName}}'}, {'{{Period}}'}, {'{{DueDate}}'}</p>
          </div>
          <div className="flex justify-between">
            <button onClick={() => setStep(1)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              ← Back
            </button>
            <button onClick={() => setStep(3)} className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              Next: Review & Send →
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
            <div>
              Channel: <strong>{filter.channel === 'Email' ? 'Email (Brevo API + SMTP)' : filter.channel}</strong> · Recipients Selected:{' '}
              <strong className="font-mono-tabular">{chosenRecipients.length}</strong>
            </div>
            {filter.channel === 'Email' && subject.trim() && (
              <div className="text-slate-700 dark:text-slate-200">
                Subject: <strong>{subject.trim()}</strong>
              </div>
            )}
            <div className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap pt-1">{messageBody}</div>
          </div>

          {result && (
            <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Campaign {result.campaignId} completed
                {result.provider && result.provider !== 'sandbox'
                  ? ` via ${result.provider}`
                  : result.provider === 'sandbox'
                    ? ' in Sandbox Preview (add Brevo credentials in Account → Integrations for live email)'
                    : ''}
                : {result.sentCount} sent, {result.failedCount} failed. View full details in Logs.
              </span>
            </div>
          )}

          {blockedFreeTrialWhatsApp && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-3 text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>WhatsApp bulk messaging is only available for paid users. Upgrade your firm plan to send WhatsApp campaigns.</span>
              </div>
              <Link to="/pms/billing" className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold shrink-0">
                Upgrade Plan
              </Link>
            </div>
          )}

          <div className="flex justify-between">
            <button onClick={() => setStep(2)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              ← Back
            </button>
            <button
              onClick={sendCampaign}
              disabled={sending || blockedFreeTrialWhatsApp}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />{' '}
              {blockedFreeTrialWhatsApp ? 'Paid Plan Required for WhatsApp' : sending ? 'Dispatching...' : `Send to ${chosenRecipients.length} Client(s)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BulkMessageLogsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{ campaigns: any[]; logs: any[] }>({ campaigns: [], logs: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/bulk-messages/logs')
      .then(setData)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Bulk Message Delivery Logs</h1>
        <p className="text-xs text-slate-500 mt-0.5">Auditable WhatsApp & Email dispatch history per client</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : data.logs.length === 0 ? (
          <EmptyState icon={Mail} title="No bulk messages sent yet" description="Send a campaign from Bulk Messages → Send to view per-recipient logs." />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Provider / Ref</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono-tabular">{formatDateDisplay(l.created_at)}</td>
                  <td className="px-4 py-2.5">{l.channel}</td>
                  <td className="px-4 py-2.5 font-medium">{l.client_name}</td>
                  <td className="px-4 py-2.5 font-mono-tabular">{l.recipient}</td>
                  <td className="px-4 py-2.5 text-slate-500">
                    <div>{l.delivery_provider || l.channel}</div>
                    {l.provider_message_id && <div className="text-[10px] font-mono-tabular text-slate-400 truncate max-w-[180px]">{l.provider_message_id}</div>}
                    {l.error_message && <div className="text-[10px] text-red-500">{l.error_message}</div>}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusText status={l.status} />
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

export function MessageTemplatesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ channel: 'WhatsApp', name: '', subject: '', body: '' });

  const load = () => api.get('/bulk-messages/templates').then(setRows).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/bulk-messages/templates', form);
      notify('Template saved.');
      setForm({ channel: 'WhatsApp', name: '', subject: '', body: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await api.del(`/bulk-messages/templates/${id}`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Message Templates</h1>
        <p className="text-xs text-slate-500 mt-0.5">Reusable WhatsApp & Email reminders for GST, TDS, ITR, and Fee Collection</p>
      </div>

      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={form.channel}
            onChange={(e) => setForm({ ...form, channel: e.target.value })}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          >
            <option value="WhatsApp" className="text-slate-900">WhatsApp</option>
            <option value="Email" className="text-slate-900">Email</option>
          </select>
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Template name"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
          <input
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            placeholder="Email subject (optional)"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
        </div>
        <textarea
          required
          rows={3}
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
          placeholder="Template body with {{ClientName}} and {{DueDate}}..."
          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <div className="flex justify-end">
          <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Save Template</button>
        </div>
      </form>

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {r.name} · <span className="text-blue-600">{r.channel}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">{r.body}</p>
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

export function AutomationRulesPage() {
  const { notify } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [waStatus, setWaStatus] = useState<WhatsAppBulkStatus | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    channel: 'WhatsApp',
    taskTypeId: '',
    templateId: '',
    triggerType: 'Before Due Date',
    sendDays: 3,
    sendTime: '10:00',
  });

  const load = () => {
    Promise.all([
      api.get('/bulk-messages/automation'),
      api.get('/tasks/types'),
      api.get('/bulk-messages/templates'),
      api.get('/bulk-messages/whatsapp-status').catch(() => null),
    ])
      .then(([r, tt, tpl, ws]) => {
        setRules(r);
        setTaskTypes(tt);
        setTemplates(tpl);
        if (ws) setWaStatus(ws);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/bulk-messages/automation', form);
      notify('Automation rule created.');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const runNow = async (rule: any) => {
    if (rule.channel === 'WhatsApp' && waStatus?.isFreeTrial) {
      return notify('WhatsApp bulk messaging is only available for paid users. Upgrade your firm plan to run WhatsApp automations.', 'error');
    }
    try {
      const res = await api.post(`/bulk-messages/automation/${rule.id}/run`);
      if (res.quota) setWaStatus((prev) => (prev ? { ...prev, ...res.quota } : res.quota));
      notify(
        res.failed
          ? `Executed rule: ${res.sent} reminder(s) sent, ${res.failed} failed/missing contact.`
          : `Executed rule: ${res.sent} reminder(s) dispatched.`
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleRule = async (r: any) => {
    try {
      await api.put(`/bulk-messages/automation/${r.id}`, { is_active: !r.is_active });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reminder Automation Rules</h1>
          <p className="text-xs text-slate-500 mt-0.5">Trigger automatic WhatsApp/Email reminders X days before statutory due dates</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" /> Add Automation Rule
        </button>
      </div>

      {waStatus && (
        waStatus.isFreeTrial ? (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>WhatsApp bulk messaging is only available for paid users.</strong> Free Trial firms can run Email reminder automations; upgrade to unlock 90 free RichAutomate messages and WhatsApp API rules.
              </span>
            </div>
            <Link to="/pms/billing" className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold shrink-0">
              Upgrade Plan
            </Link>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              WhatsApp Automation Dispatch: <strong>RichAutomate Primary</strong> (<span className="font-mono-tabular">{waStatus.freeUsed} / {waStatus.freeLimit}</span> free messages used ·{' '}
              <span className="font-mono-tabular">{waStatus.freeRemaining}</span> remaining) → <strong>WhatsApp Cloud API</strong> fallback
            </span>
          </div>
        )
      )}

      <div className="space-y-3">
        {rules.length === 0 ? (
          <EmptyState
            icon={Bot}
            title="No automation rules configured"
            description="Create a rule to remind clients 3 days before GSTR-1 or GSTR-3B due dates."
            actionLabel="Add Automation Rule"
            onAction={() => setModalOpen(true)}
          />
        ) : (
          rules.map((r) => {
            const blockedWa = r.channel === 'WhatsApp' && Boolean(waStatus?.isFreeTrial);
            return (
              <div key={r.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{r.name}</span>
                    {blockedWa && (
                      <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 rounded">
                        Paid Plan Required
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {r.channel} · {r.task_name || 'All Open Tasks'} · {r.send_days} day(s) {r.trigger_type} at {r.send_time}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleRule(r)}
                    className={`px-3 py-1.5 rounded-lg border font-medium ${
                      r.is_active ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    {r.is_active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    onClick={() => runNow(r)}
                    disabled={blockedWa}
                    title={blockedWa ? 'WhatsApp bulk messaging is only available for paid users' : 'Execute automation rule now'}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-medium"
                  >
                    <Play className="w-3 h-3" /> {blockedWa ? 'Paid Plan Only' : 'Run Now'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Reminder Automation Rule">
        <form onSubmit={create} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Rule Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. GSTR-1 3 Days Before Due Date"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="WhatsApp" className="text-slate-900">WhatsApp</option>
                <option value="Email" className="text-slate-900">Email</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Task Type</label>
              <select
                value={form.taskTypeId}
                onChange={(e) => setForm({ ...form, taskTypeId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">All Open Tasks</option>
                {taskTypes.map((tt) => (
                  <option key={tt.id} value={tt.id} className="text-slate-900">
                    {tt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Days Before Due Date</label>
              <input
                type="number"
                value={form.sendDays}
                onChange={(e) => setForm({ ...form, sendDays: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Template</label>
              <select
                value={form.templateId}
                onChange={(e) => setForm({ ...form, templateId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Default Reminder</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id} className="text-slate-900">
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Save Rule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AutomationReportsPage() {
  const { notify } = useToast();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/bulk-messages/automation-logs')
      .then(setLogs)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Automation Execution Reports</h1>
        <p className="text-xs text-slate-500 mt-0.5">Summary of scheduled and manual reminder rule dispatches</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : logs.length === 0 ? (
          <EmptyState icon={Bot} title="No automation runs recorded yet" description="Run a rule in Bulk Messages → Automation to view execution stats." />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Run Date</th>
                <th className="px-4 py-3">Rule Name</th>
                <th className="px-4 py-3">Task Scope</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3 text-right">Sent / Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono-tabular">{formatDateDisplay(l.run_at)}</td>
                  <td className="px-4 py-3 font-medium">{l.rule_name}</td>
                  <td className="px-4 py-3">{l.task_name}</td>
                  <td className="px-4 py-3">{l.channel}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {l.sent} / {l.total}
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
