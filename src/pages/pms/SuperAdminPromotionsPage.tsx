import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Mail,
  Megaphone,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { api, formatDateDisplay } from '../../lib/api';
import { EmptyState, LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';

type PromoTab = 'broadcast' | 'templates' | 'rules' | 'logs';
type SegmentKey = 'all' | 'free_trial' | 'paid' | 'expiring_trial';
type ChannelKey = 'Email' | 'WhatsApp' | 'Both';
type TriggerKey = 'on_signup' | 'recurring' | 'manual';

interface PromoEngineStatus {
  superAdminFirmId: string;
  planCode: string;
  planName: string;
  isPaid: boolean;
  freeUsed: number;
  freeLimit: number;
  freeRemaining: number;
  brevoReady: boolean;
  richAutomateReady: boolean;
  whatsappApiReady: boolean;
}

interface PromoTargetRow {
  firm_id: string;
  firm_name: string;
  firm_type: string;
  city: string;
  plan_code: string;
  plan_name: string;
  is_paid: boolean;
  is_expiring_trial: boolean;
  days_remaining: number | null;
  trial_ends_at: string;
  registered_at: string;
  owner_user_id: string;
  owner_name: string;
  owner_email: string;
  owner_mobile: string;
}

const TOKEN_HINTS = [
  '{{OwnerName}}',
  '{{FirmName}}',
  '{{PlanName}}',
  '{{TrialEndsAt}}',
  '{{UpgradeLink}}',
];

const SEGMENT_LABELS: Record<SegmentKey, string> = {
  all: 'All Signups',
  free_trial: 'Free Trial',
  paid: 'Paid Subscribers',
  expiring_trial: 'Expiring Trial',
};

const TRIGGER_LABELS: Record<TriggerKey, string> = {
  on_signup: 'Auto on New Signup',
  recurring: 'Recurring Schedule',
  manual: 'Manual Run Only',
};

export default function SuperAdminPromotionsPage() {
  const { notify } = useToast();
  const [activeTab, setActiveTab] = useState<PromoTab>('broadcast');
  const [loading, setLoading] = useState(true);

  const [engine, setEngine] = useState<PromoEngineStatus | null>(null);
  const [summary, setSummary] = useState({ all: 0, free_trial: 0, paid: 0, expiring_trial: 0 });
  const [targets, setTargets] = useState<PromoTargetRow[]>([]);
  const [segment, setSegment] = useState<SegmentKey>('all');
  const [search, setSearch] = useState('');
  const [selectedFirmIds, setSelectedFirmIds] = useState<Record<string, boolean>>({});

  const [templates, setTemplates] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [logChannelFilter, setLogChannelFilter] = useState<'all' | 'Email' | 'WhatsApp'>('all');

  // Manual Broadcast Form
  const [broadcast, setBroadcast] = useState({
    campaignName: 'Trial & Paid Outreach Campaign',
    channel: 'Both' as ChannelKey,
    templateId: '',
    subject: 'Grow {{FirmName}} Faster with EASYFIRMS Automated Reminders',
    headline: 'Unlock Automated GST, ITR & WhatsApp Client Workflows',
    ctaLabel: 'Explore Plans & Upgrade',
    ctaUrl: '/checkout',
    emailBody:
      'Hello {{OwnerName}},\n\nYour practice {{FirmName}} is currently on {{PlanName}}.\n\nUpgrade or expand your workspace with encrypted cloud vault storage, portal verification sync, and 90 free RichAutomate WhatsApp reminders once on any paid plan.',
    whatsappBody:
      'Hi {{OwnerName}}, quick update from EASYFIRMS for {{FirmName}} ({{PlanName}}): automate GST & ITR client follow-ups and unlock 90 free WhatsApp reminders. Visit {{UpgradeLink}}',
  });
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Template Modal State
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState({
    name: '',
    channel: 'Both' as ChannelKey,
    subject: '',
    headline: '',
    ctaLabel: 'Upgrade to Starter Practice',
    ctaUrl: '/checkout?plan=starter_annual',
    emailBody: '',
    whatsappBody: '',
  });

  // Rule Modal State
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleForm, setRuleForm] = useState({
    name: '',
    description: '',
    targetSegment: 'free_trial' as SegmentKey,
    triggerType: 'on_signup' as TriggerKey,
    channel: 'Both' as ChannelKey,
    templateId: '',
    intervalHours: 24,
    expiringWithinDays: 3,
    cooldownHours: 72,
  });
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);

  const loadAudience = async (seg = segment, q = search) => {
    const res = await api.get(
      `/superadmin/promo/audience?segment=${encodeURIComponent(seg)}&search=${encodeURIComponent(q)}`
    );
    setEngine(res.engine || null);
    setSummary(res.summary || { all: 0, free_trial: 0, paid: 0, expiring_trial: 0 });
    const rows: PromoTargetRow[] = res.targets || [];
    setTargets(rows);
    setSelectedFirmIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const r of rows) {
        next[r.firm_id] = prev[r.firm_id] !== undefined ? prev[r.firm_id] : true;
      }
      return next;
    });
  };

  const loadMeta = async (chFilter = logChannelFilter) => {
    const [tplRows, ruleRows, logRows] = await Promise.all([
      api.get('/superadmin/promo/templates'),
      api.get('/superadmin/promo/rules'),
      api.get(`/superadmin/promo/logs?channel=${encodeURIComponent(chFilter)}`),
    ]);
    setTemplates(tplRows || []);
    setRules(ruleRows || []);
    setLogs(logRows || []);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      await Promise.all([loadAudience(segment, search), loadMeta(logChannelFilter)]);
    } catch (err: any) {
      notify(err?.message || 'Unable to load Promotional Automation console.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    loadAudience(segment, search).catch((err) => notify(err?.message || 'Filter failed', 'error'));
  }, [segment, search]);

  useEffect(() => {
    api
      .get(`/superadmin/promo/logs?channel=${encodeURIComponent(logChannelFilter)}`)
      .then((rows) => setLogs(rows || []))
      .catch(() => {});
  }, [logChannelFilter]);

  const selectedTargets = useMemo(
    () => targets.filter((t) => Boolean(selectedFirmIds[t.firm_id])),
    [targets, selectedFirmIds]
  );

  const applyTemplateToBroadcast = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) {
      setBroadcast((prev) => ({ ...prev, templateId: '' }));
      return;
    }
    setBroadcast((prev) => ({
      ...prev,
      templateId: tpl.id,
      channel: (tpl.channel || prev.channel) as ChannelKey,
      subject: tpl.subject || prev.subject,
      headline: tpl.headline || tpl.name || prev.headline,
      ctaLabel: tpl.cta_label || prev.ctaLabel,
      ctaUrl: tpl.cta_url || prev.ctaUrl,
      emailBody: tpl.email_body || prev.emailBody,
      whatsappBody: tpl.whatsapp_body || prev.whatsappBody,
    }));
  };

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTargets.length === 0) {
      return notify('Select at least one signup firm recipient.', 'error');
    }
    setSendingBroadcast(true);
    try {
      const res = await api.post('/superadmin/promo/send', {
        ...broadcast,
        segment,
        targetFirmIds: selectedTargets.map((t) => t.firm_id),
      });
      notify(
        `Promotional dispatch completed across ${res.matchedTargets} firm(s): ${res.sentCount} sent, ${res.failedCount} failed.`
      );
      await Promise.all([loadAudience(segment, search), loadMeta(logChannelFilter)]);
    } catch (err: any) {
      notify(err?.message || 'Promotional broadcast failed.', 'error');
    } finally {
      setSendingBroadcast(false);
    }
  };

  // Template Handlers
  const openCreateTemplate = () => {
    setEditingTplId(null);
    setTplForm({
      name: '',
      channel: 'Both',
      subject: '',
      headline: '',
      ctaLabel: 'Upgrade to Starter Practice',
      ctaUrl: '/checkout?plan=starter_annual',
      emailBody: '',
      whatsappBody: '',
    });
    setTplModalOpen(true);
  };

  const openEditTemplate = (t: any) => {
    setEditingTplId(t.id);
    setTplForm({
      name: t.name || '',
      channel: (t.channel || 'Both') as ChannelKey,
      subject: t.subject || '',
      headline: t.headline || '',
      ctaLabel: t.cta_label || 'Upgrade to Starter Practice',
      ctaUrl: t.cta_url || '/checkout',
      emailBody: t.email_body || '',
      whatsappBody: t.whatsapp_body || '',
    });
    setTplModalOpen(true);
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTplId) {
        await api.put(`/superadmin/promo/templates/${editingTplId}`, tplForm);
        notify('Promotional template updated.');
      } else {
        await api.post('/superadmin/promo/templates', tplForm);
        notify('Promotional template created.');
      }
      setTplModalOpen(false);
      await loadMeta(logChannelFilter);
    } catch (err: any) {
      notify(err?.message || 'Unable to save template.', 'error');
    }
  };

  const deleteTemplate = async (id: string) => {
    try {
      await api.del(`/superadmin/promo/templates/${id}`);
      notify('Promotional template deleted.');
      await loadMeta(logChannelFilter);
    } catch (err: any) {
      notify(err?.message || 'Unable to delete template.', 'error');
    }
  };

  // Rule Handlers
  const openCreateRule = () => {
    setEditingRuleId(null);
    setRuleForm({
      name: '',
      description: '',
      targetSegment: 'free_trial',
      triggerType: 'on_signup',
      channel: 'Both',
      templateId: templates[0]?.id || '',
      intervalHours: 24,
      expiringWithinDays: 3,
      cooldownHours: 72,
    });
    setRuleModalOpen(true);
  };

  const openEditRule = (r: any) => {
    setEditingRuleId(r.id);
    setRuleForm({
      name: r.name || '',
      description: r.description || '',
      targetSegment: (r.target_segment || 'free_trial') as SegmentKey,
      triggerType: (r.trigger_type || 'recurring') as TriggerKey,
      channel: (r.channel || 'Both') as ChannelKey,
      templateId: r.template_id || '',
      intervalHours: Number(r.interval_hours || 24),
      expiringWithinDays: Number(r.expiring_within_days || 3),
      cooldownHours: Number(r.cooldown_hours || 72),
    });
    setRuleModalOpen(true);
  };

  const saveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRuleId) {
        await api.put(`/superadmin/promo/rules/${editingRuleId}`, ruleForm);
        notify('Automation rule updated.');
      } else {
        await api.post('/superadmin/promo/rules', ruleForm);
        notify('Promotional automation rule created.');
      }
      setRuleModalOpen(false);
      await loadMeta(logChannelFilter);
    } catch (err: any) {
      notify(err?.message || 'Unable to save automation rule.', 'error');
    }
  };

  const toggleRuleActive = async (r: any) => {
    try {
      await api.put(`/superadmin/promo/rules/${r.id}`, { is_active: !r.is_active });
      notify(r.is_active ? 'Automation rule paused.' : 'Automation rule activated.');
      await loadMeta(logChannelFilter);
    } catch (err: any) {
      notify(err?.message || 'Failed to update rule status.', 'error');
    }
  };

  const deleteRule = async (id: string) => {
    try {
      await api.del(`/superadmin/promo/rules/${id}`);
      notify('Automation rule deleted.');
      await loadMeta(logChannelFilter);
    } catch (err: any) {
      notify(err?.message || 'Failed to delete rule.', 'error');
    }
  };

  const runRuleNow = async (rule: any) => {
    setRunningRuleId(rule.id);
    try {
      const res = await api.post(`/superadmin/promo/rules/${rule.id}/run`, { respectCooldown: false });
      notify(
        `Executed "${rule.name}" across ${res.matchedTargets} firm(s): ${res.sentCount} sent, ${res.failedCount} failed.`
      );
      await Promise.all([loadAudience(segment, search), loadMeta(logChannelFilter)]);
    } catch (err: any) {
      notify(err?.message || 'Rule execution failed.', 'error');
    } finally {
      setRunningRuleId(null);
    }
  };

  if (loading && !engine) return <LoadingSpinner label="Loading Promotional Automation console..." />;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Promotional Automation</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Target website Trial &amp; Paid signups with automated Email (Brevo API + SMTP) and WhatsApp (RichAutomate + Cloud API) campaigns
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/account/integrations"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Manage API &amp; SMTP Keys
          </Link>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 dark:bg-blue-600 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Data
          </button>
        </div>
      </div>

      {/* Platform Plan & Delivery Engines Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-slate-500">SuperAdmin Plan &amp; Quota</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>{engine?.planName || 'Starter Practice'}</span>
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {engine?.isPaid ? 'Paid Active' : 'Free Trial'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            RichAutomate Free Quota: {engine?.freeUsed ?? 0} / {engine?.freeLimit ?? 90} used ({engine?.freeRemaining ?? 90} left)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-slate-500">Email &amp; WhatsApp API Readiness</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            {engine?.brevoReady ? 'Brevo API / SMTP Ready' : 'Email Sandbox Mode'}
            <span aria-hidden="true" className="mx-1.5 text-slate-400">·</span>
            {engine?.richAutomateReady || engine?.whatsappApiReady ? 'WhatsApp Live' : 'WA Sandbox'}
          </div>
          <div className="text-[11px] text-slate-500">
            Resolves encrypted keys from SuperAdmin Integrations Hub automatically
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-slate-500">Website Signup Audience</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white font-mono-tabular">
            {summary.all} Signups
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {summary.free_trial} Trial · {summary.paid} Paid · {summary.expiring_trial} Expiring Soon
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-fit text-xs">
        {[
          { id: 'broadcast', label: 'Broadcast & Segments', icon: Megaphone },
          { id: 'templates', label: `Templates (${templates.length})`, icon: FileText },
          { id: 'rules', label: `Automation Rules (${rules.length})`, icon: Bot },
          { id: 'logs', label: `Delivery Logs (${logs.length})`, icon: Clock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as PromoTab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BROADCAST & AUDIENCE SEGMENTS */}
      {activeTab === 'broadcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Audience Selection Table */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  Website Signups Target List
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-500">
                  {selectedTargets.length} of {targets.length} selected
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'free_trial', 'paid', 'expiring_trial'] as SegmentKey[]).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegment(seg)}
                    className={`px-2.5 py-1.5 rounded-lg font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      segment === seg
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {SEGMENT_LABELS[seg]} ({summary[seg]})
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search firm, owner, email, mobile or city..."
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = targets.length > 0 && selectedTargets.length === targets.length;
                    const next: Record<string, boolean> = {};
                    for (const t of targets) next[t.firm_id] = !allSelected;
                    setSelectedFirmIds(next);
                  }}
                  className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium whitespace-nowrap shrink-0"
                >
                  {targets.length > 0 && selectedTargets.length === targets.length ? 'Clear All' : 'Select All'}
                </button>
              </div>
            </div>

            {targets.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="No signups match this filter"
                description="Switch audience segment tabs or clear your search filter to target trial or paid signups."
              />
            ) : (
              <div className="overflow-x-auto max-h-[470px]">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 sticky top-0">
                    <tr>
                      <th className="px-3 py-2.5 w-8">Sel</th>
                      <th className="px-3 py-2.5">Practice &amp; Owner</th>
                      <th className="px-3 py-2.5">Contacts</th>
                      <th className="px-3 py-2.5">Plan Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {targets.map((t) => (
                      <tr key={t.firm_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedFirmIds[t.firm_id])}
                            onChange={(e) =>
                              setSelectedFirmIds({ ...selectedFirmIds, [t.firm_id]: e.target.checked })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-white">{t.firm_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.owner_name}
                            {t.city ? ` · ${t.city}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono-tabular text-[11px]">
                          <div className="text-slate-700 dark:text-slate-200">{t.owner_email || 'No email'}</div>
                          <div className="text-slate-500">{t.owner_mobile || 'No mobile'}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div
                            className={`font-semibold ${
                              t.is_paid
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t.is_expiring_trial
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {t.plan_name}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-500">
                            {t.is_paid ? 'Paid' : `Ends ${t.trial_ends_at || 'Soon'}`}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Campaign Composer */}
          <form
            onSubmit={sendBroadcast}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Compose Promotional Dispatch</h2>
              <span className="text-[11px] font-mono-tabular text-slate-500">{selectedTargets.length} selected</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Delivery Channel</label>
                <select
                  value={broadcast.channel}
                  onChange={(e) => setBroadcast({ ...broadcast, channel: e.target.value as ChannelKey })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                >
                  <option value="Both" className="text-slate-900">Email + WhatsApp</option>
                  <option value="Email" className="text-slate-900">Email Only (Brevo API / SMTP)</option>
                  <option value="WhatsApp" className="text-slate-900">WhatsApp Only (RichAutomate / WA)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Apply Saved Template</label>
                <select
                  value={broadcast.templateId}
                  onChange={(e) => applyTemplateToBroadcast(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                >
                  <option value="" className="text-slate-900">Custom Promotional Copy</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id} className="text-slate-900">
                      [{tpl.channel}] {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 items-center text-[11px] text-slate-500">
              <span>Tokens:</span>
              {TOKEN_HINTS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(tok).catch(() => {});
                    notify(`Copied placeholder ${tok}`);
                  }}
                  className="font-mono text-blue-700 dark:text-blue-400 hover:underline"
                >
                  {tok}
                </button>
              ))}
            </div>

            {(broadcast.channel === 'Email' || broadcast.channel === 'Both') && (
              <>
                <div>
                  <label className="block font-medium mb-1">Email Subject *</label>
                  <input
                    required
                    value={broadcast.subject}
                    onChange={(e) => setBroadcast({ ...broadcast, subject: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Email Headline</label>
                    <input
                      value={broadcast.headline}
                      onChange={(e) => setBroadcast({ ...broadcast, headline: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">CTA Button Text &amp; Link</label>
                    <div className="flex gap-1.5">
                      <input
                        value={broadcast.ctaLabel}
                        onChange={(e) => setBroadcast({ ...broadcast, ctaLabel: e.target.value })}
                        placeholder="Upgrade Now"
                        className="w-1/2 px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                      />
                      <input
                        value={broadcast.ctaUrl}
                        onChange={(e) => setBroadcast({ ...broadcast, ctaUrl: e.target.value })}
                        placeholder="/checkout"
                        className="w-1/2 px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">Email Message Body *</label>
                  <textarea
                    required
                    rows={4}
                    value={broadcast.emailBody}
                    onChange={(e) => setBroadcast({ ...broadcast, emailBody: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  />
                </div>
              </>
            )}

            {(broadcast.channel === 'WhatsApp' || broadcast.channel === 'Both') && (
              <div>
                <label className="block font-medium mb-1">WhatsApp Message Text *</label>
                <textarea
                  required
                  rows={3}
                  value={broadcast.whatsappBody}
                  onChange={(e) => setBroadcast({ ...broadcast, whatsappBody: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={sendingBroadcast || selectedTargets.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingBroadcast
                ? 'Dispatching Promotional Campaign...'
                : `Send ${broadcast.channel} to ${selectedTargets.length} Firm(s)`}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: PROMOTIONAL TEMPLATES (EMAIL & WHATSAPP) */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Create reusable WhatsApp &amp; Email promotional templates for manual broadcasts and lifecycle automation rules.
            </div>
            <button
              type="button"
              onClick={openCreateTemplate}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Create Promo Template
            </button>
          </div>

          {templates.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No promotional templates yet"
              description="Create your first Email or WhatsApp template to power promotional campaigns."
              actionLabel="Create Promo Template"
              onAction={openCreateTemplate}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((t) => (
                <div
                  key={t.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 text-xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900 dark:text-white">{t.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Channel: {t.channel} · CTA: {t.cta_label || 'Explore Plans'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTemplate(t)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
                          title="Edit template"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTemplate(t.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          title="Delete template"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(t.channel === 'Email' || t.channel === 'Both') && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                        <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-blue-600" /> Email: {t.subject}
                        </div>
                        <p className="text-slate-500 line-clamp-3 whitespace-pre-wrap">{t.email_body}</p>
                      </div>
                    )}

                    {(t.channel === 'WhatsApp' || t.channel === 'Both') && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                        <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp Message
                        </div>
                        <p className="text-slate-500 line-clamp-3 whitespace-pre-wrap">{t.whatsapp_body}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      Updated {formatDateDisplay(t.updated_at || t.created_at)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        applyTemplateToBroadcast(t.id);
                        setActiveTab('broadcast');
                      }}
                      className="px-3 py-1.5 border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-400 rounded-lg font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap shrink-0"
                    >
                      Use in Broadcast
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUTOMATION RULES */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Configure automatic signup welcome workflows, recurring trial-expiry nudges, and paid subscriber engagement rules.
            </div>
            <button
              type="button"
              onClick={openCreateRule}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Automation Rule
            </button>
          </div>

          {rules.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No promotional automation rules configured"
              description="Add a rule to automatically message Free Trial signups or expiring trial users."
              actionLabel="Add Automation Rule"
              onAction={openCreateRule}
            />
          ) : (
            <div className="space-y-3">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{r.name}</span>
                      <span className={r.is_active ? 'text-emerald-600 font-semibold' : 'text-slate-400 font-medium'}>
                        {r.is_active ? '· Active' : '· Paused'}
                      </span>
                    </div>
                    {r.description && <div className="text-slate-500">{r.description}</div>}
                    <div className="text-[11px] text-slate-500 font-mono-tabular flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>Trigger: {TRIGGER_LABELS[(r.trigger_type || 'recurring') as TriggerKey]}</span>
                      <span aria-hidden="true">·</span>
                      <span>Segment: {SEGMENT_LABELS[(r.target_segment || 'all') as SegmentKey]}</span>
                      <span aria-hidden="true">·</span>
                      <span>Channel: {r.channel}</span>
                      <span aria-hidden="true">·</span>
                      <span>Template: {r.template_name || 'Default'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {r.trigger_type === 'recurring' ? `Every ${r.interval_hours}h · ` : ''}Cooldown {r.cooldown_hours}h
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Last run: {r.last_run_at ? formatDateDisplay(r.last_run_at) : 'Never'}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleRuleActive(r)}
                      className={`px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0 ${
                        r.is_active
                          ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {r.is_active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      disabled={runningRuleId === r.id}
                      onClick={() => runRuleNow(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3 h-3" /> {runningRuleId === r.id ? 'Running...' : 'Run Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRule(r)}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
                      title="Edit rule"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRule(r.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                      title="Delete rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DELIVERY LOGS */}
      {activeTab === 'logs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">Promotional Dispatch History</div>
              <div className="text-[11px] text-slate-500">
                Auditable log across Email (Brevo API / SMTP) and WhatsApp (RichAutomate / Cloud API)
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'Email', 'WhatsApp'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setLogChannelFilter(ch)}
                  className={`px-3 py-1.5 rounded-lg font-medium border whitespace-nowrap shrink-0 ${
                    logChannelFilter === ch
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {ch === 'all' ? 'All Channels' : ch}
                </button>
              ))}
            </div>
          </div>

          {logs.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No promotional deliveries recorded yet"
              description="Send a manual broadcast or click Run Now on an automation rule to see per-recipient delivery logs."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Rule / Campaign</th>
                    <th className="px-4 py-3">Target Firm &amp; User</th>
                    <th className="px-4 py-3">Channel</th>
                    <th className="px-4 py-3">Provider &amp; Message ID</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono-tabular whitespace-nowrap">{formatDateDisplay(l.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{l.rule_name}</div>
                        <div className="text-[11px] text-slate-400">{l.dispatch_source}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-white">{l.target_firm_name}</div>
                        <div className="text-[11px] font-mono-tabular text-slate-500">
                          {l.recipient_name} · {l.channel === 'Email' ? l.recipient_email : l.recipient_mobile}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-medium">{l.channel}</td>
                      <td className="px-4 py-2.5">
                        <div className="text-slate-700 dark:text-slate-300">{l.delivery_provider}</div>
                        {l.provider_message_id && (
                          <div className="text-[10px] font-mono-tabular text-slate-400 truncate max-w-[180px]">
                            {l.provider_message_id}
                          </div>
                        )}
                        {l.error_message && <div className="text-[10px] text-red-600">{l.error_message}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusText status={l.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT PROMO TEMPLATE MODAL */}
      <Modal
        open={tplModalOpen}
        onClose={() => setTplModalOpen(false)}
        title={editingTplId ? 'Edit Promotional Template' : 'Create Promotional Template'}
      >
        <form onSubmit={saveTemplate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Template Name *</label>
              <input
                required
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="e.g. Starter Upgrade Offer"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Channel *</label>
              <select
                value={tplForm.channel}
                onChange={(e) => setTplForm({ ...tplForm, channel: e.target.value as ChannelKey })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Both" className="text-slate-900">Email + WhatsApp</option>
                <option value="Email" className="text-slate-900">Email Only</option>
                <option value="WhatsApp" className="text-slate-900">WhatsApp Only</option>
              </select>
            </div>
          </div>

          {(tplForm.channel === 'Email' || tplForm.channel === 'Both') && (
            <>
              <div>
                <label className="block font-medium mb-1">Email Subject *</label>
                <input
                  required
                  value={tplForm.subject}
                  onChange={(e) => setTplForm({ ...tplForm, subject: e.target.value })}
                  placeholder="e.g. {{FirmName}}: Save Time This GST Season"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Email Headline</label>
                  <input
                    value={tplForm.headline}
                    onChange={(e) => setTplForm({ ...tplForm, headline: e.target.value })}
                    placeholder="Upgrade to Starter Practice"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">CTA Button &amp; URL</label>
                  <div className="flex gap-1.5">
                    <input
                      value={tplForm.ctaLabel}
                      onChange={(e) => setTplForm({ ...tplForm, ctaLabel: e.target.value })}
                      className="w-1/2 px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                    <input
                      value={tplForm.ctaUrl}
                      onChange={(e) => setTplForm({ ...tplForm, ctaUrl: e.target.value })}
                      className="w-1/2 px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Email Body *</label>
                <textarea
                  required
                  rows={4}
                  value={tplForm.emailBody}
                  onChange={(e) => setTplForm({ ...tplForm, emailBody: e.target.value })}
                  placeholder="Hello {{OwnerName}}, ..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
            </>
          )}

          {(tplForm.channel === 'WhatsApp' || tplForm.channel === 'Both') && (
            <div>
              <label className="block font-medium mb-1">WhatsApp Message Body *</label>
              <textarea
                required
                rows={3}
                value={tplForm.whatsappBody}
                onChange={(e) => setTplForm({ ...tplForm, whatsappBody: e.target.value })}
                placeholder="Hi {{OwnerName}}, your firm {{FirmName}} ({{PlanName}}) ..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTplModalOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              {editingTplId ? 'Save Changes' : 'Create Template'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CREATE / EDIT PROMO AUTOMATION RULE MODAL */}
      <Modal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title={editingRuleId ? 'Edit Automation Rule' : 'Add Promotional Automation Rule'}
      >
        <form onSubmit={saveRule} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Rule Name *</label>
            <input
              required
              value={ruleForm.name}
              onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
              placeholder="e.g. Free Trial Day-5 Conversion Nudge"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Description</label>
            <input
              value={ruleForm.description}
              onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })}
              placeholder="Optional internal summary of goal and audience"
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Target Signup Segment *</label>
              <select
                value={ruleForm.targetSegment}
                onChange={(e) => setRuleForm({ ...ruleForm, targetSegment: e.target.value as SegmentKey })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="free_trial" className="text-slate-900">Free Trial Signups</option>
                <option value="expiring_trial" className="text-slate-900">Expiring Trial Signups</option>
                <option value="paid" className="text-slate-900">Paid Subscribers</option>
                <option value="all" className="text-slate-900">All Website Signups</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Trigger Mode *</label>
              <select
                value={ruleForm.triggerType}
                onChange={(e) => setRuleForm({ ...ruleForm, triggerType: e.target.value as TriggerKey })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="on_signup" className="text-slate-900">Auto on New Signup</option>
                <option value="recurring" className="text-slate-900">Recurring Background Schedule</option>
                <option value="manual" className="text-slate-900">Manual Run Now Only</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Channel *</label>
              <select
                value={ruleForm.channel}
                onChange={(e) => setRuleForm({ ...ruleForm, channel: e.target.value as ChannelKey })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Both" className="text-slate-900">Email + WhatsApp</option>
                <option value="Email" className="text-slate-900">Email (Brevo API / SMTP)</option>
                <option value="WhatsApp" className="text-slate-900">WhatsApp (RichAutomate / WA)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Promotional Template *</label>
              <select
                required
                value={ruleForm.templateId}
                onChange={(e) => setRuleForm({ ...ruleForm, templateId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id} className="text-slate-900">
                    [{t.channel}] {t.name}
                  </option>
                ))}
              </select>
            </div>
            {ruleForm.triggerType === 'recurring' && (
              <div>
                <label className="block font-medium mb-1">Run Every (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={ruleForm.intervalHours}
                  onChange={(e) => setRuleForm({ ...ruleForm, intervalHours: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                />
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">Deduplication Cooldown (Hours)</label>
              <input
                type="number"
                min={1}
                max={8760}
                value={ruleForm.cooldownHours}
                onChange={(e) => setRuleForm({ ...ruleForm, cooldownHours: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRuleModalOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              {editingRuleId ? 'Save Rule' : 'Create Rule'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
