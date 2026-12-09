import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Globe,
  IndianRupee,
  Mail,
  MessageCircle,
  Package,
  Plus,
  Receipt,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, exportToExcel, formatDateDisplay, formatINR } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';
import {
  AuthenticatedAssetImage,
  BrandAssetItem,
  BrandVisualStudioWorkspace,
} from './BrandVisualStudioPage';

export function ReportsDashboardPage() {
  const { notify } = useToast();
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeReport, setActiveReport] = useState<'tasksByClient' | 'timeByUser' | 'timeByClient' | 'activityLogs' | null>(null);

  useEffect(() => {
    api
      .get('/reports/summary')
      .then(setSummary)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    {
      key: 'tasksByClient' as const,
      title: 'Client Compliance Task Summary',
      category: 'Tasks',
      desc: 'Total, completed, and pending statutory filings grouped by client entity.',
    },
    {
      key: 'timeByUser' as const,
      title: 'Time Tracking · Staff Utilization',
      category: 'Time Tracking',
      desc: 'Logged billable and internal minutes per partner, manager, and article.',
    },
    {
      key: 'timeByClient' as const,
      title: 'Time Tracking · Client Profitability',
      category: 'Time Tracking',
      desc: 'Cumulative hours spent across GST, TDS, ITR, and ROC mandates by client.',
    },
    {
      key: 'activityLogs' as const,
      title: 'Practice Security & Activity Audit Log',
      category: 'Activity Logs',
      desc: 'Chronological audit trail of logins, credential reveals, task status updates, and file uploads.',
    },
  ].filter((c) => !search.trim() || c.title.toLowerCase().includes(search.toLowerCase()) || c.category.toLowerCase().includes(search.toLowerCase()));

  if (loading) return <LoadingSpinner label="Preparing firm reports..." />;

  const activeRows = activeReport ? summary?.[activeReport] || [] : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Practice Reports & Audit Logs</h1>
          <p className="text-xs text-slate-500 mt-0.5">Live multi-tenant analytics across tasks, staff hours, and security audit trails</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search report..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((c) => (
          <div key={c.key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold text-blue-600">{c.category}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-1">{c.title}</div>
              <p className="text-xs text-slate-500 mt-1">{c.desc}</p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <button
                onClick={() => setActiveReport(c.key)}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium"
              >
                Open Report
              </button>
              <button
                onClick={() => exportToExcel(summary?.[c.key] || [], `easyfirms-${c.key}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" /> Export XLSX
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <Link to="/pms/attendance/report" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-blue-500">
          <div className="font-semibold flex items-center gap-2"><BarChart3 className="w-4 h-4 text-blue-600" /> Attendance Report</div>
          <p className="text-slate-500 mt-1">Monthly staff presence, leaves & half-days</p>
        </Link>
        <Link to="/pms/fees/reports" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-blue-500">
          <div className="font-semibold flex items-center gap-2"><IndianRupee className="w-4 h-4 text-blue-600" /> Fees & Billing Report</div>
          <p className="text-slate-500 mt-1">Billed vs unbilled engagements & collection status</p>
        </Link>
        <Link to="/pms/contact-person/dsc-status" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-blue-500">
          <div className="font-semibold flex items-center gap-2"><Activity className="w-4 h-4 text-blue-600" /> DSC Expiry Audit</div>
          <p className="text-slate-500 mt-1">Expired & 30-day expiring Class-3 DSCs</p>
        </Link>
      </div>

      <Modal
        open={Boolean(activeReport)}
        onClose={() => setActiveReport(null)}
        title={cards.find((c) => c.key === activeReport)?.title || 'Report'}
        maxWidth="max-w-4xl"
      >
        <div className="space-y-3 text-xs">
          <div className="flex justify-end">
            <button
              onClick={() => exportToExcel(activeRows, `easyfirms-${activeReport}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Download Excel
            </button>
          </div>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            {activeReport === 'tasksByClient' && (
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2">File No</th>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Completed</th>
                    <th className="px-3 py-2 text-right">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                  {activeRows.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2">{r.file_no}</td>
                      <td className="px-3 py-2 font-sans font-medium">{r.client_name}</td>
                      <td className="px-3 py-2 text-right">{r.total_tasks}</td>
                      <td className="px-3 py-2 text-right text-emerald-600">{r.completed_tasks || 0}</td>
                      <td className="px-3 py-2 text-right text-amber-600">{r.pending_tasks || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {activeReport === 'timeByUser' && (
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2">Team Member</th>
                    <th className="px-3 py-2 text-right">Entries</th>
                    <th className="px-3 py-2 text-right">Minutes</th>
                    <th className="px-3 py-2 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                  {activeRows.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-sans font-medium">{r.full_name}</td>
                      <td className="px-3 py-2 text-right">{r.entries_count}</td>
                      <td className="px-3 py-2 text-right">{r.total_minutes}</td>
                      <td className="px-3 py-2 text-right">{(r.total_minutes / 60).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {activeReport === 'timeByClient' && (
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2">File No</th>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2 text-right">Minutes</th>
                    <th className="px-3 py-2 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                  {activeRows.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2">{r.file_no}</td>
                      <td className="px-3 py-2 font-sans font-medium">{r.client_name}</td>
                      <td className="px-3 py-2 text-right">{r.total_minutes}</td>
                      <td className="px-3 py-2 text-right">{(r.total_minutes / 60).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {activeReport === 'activityLogs' && (
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2">Timestamp</th>
                    <th className="px-3 py-2">User</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeRows.map((r: any) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono-tabular whitespace-nowrap">{formatDateDisplay(r.created_at)}</td>
                      <td className="px-3 py-2 font-medium">{r.user_name}</td>
                      <td className="px-3 py-2">{r.action}</td>
                      <td className="px-3 py-2 text-slate-500">{r.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── FEES TRACKING MODULE ────────────────────────────────────────────────────

export function SendInvoiceModal({
  invoice,
  onClose,
}: {
  invoice: any | null;
  onClose: () => void;
}) {
  const { notify } = useToast();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState<'email' | 'whatsapp' | null>(null);
  const [waFallback, setWaFallback] = useState<{ url: string; text: string; note?: string } | null>(null);

  useEffect(() => {
    if (invoice) {
      setEmail(invoice.client_email || '');
      setPhone(invoice.client_whatsapp || '');
      setWaFallback(null);
    }
  }, [invoice?.id]);

  const sendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setSending('email');
    try {
      const res = await api.post(`/fees/invoices/${invoice.id}/send`, {
        channel: 'email',
        toEmail: email.trim() || undefined,
      });
      if (res.sandbox) {
        notify(`Sandbox Preview: invoice PDF prepared for ${res.toEmail} (add Brevo credentials for live send).`);
      } else {
        notify(`Invoice ${invoice.invoice_no} PDF emailed to ${res.toEmail} via ${res.provider || 'Brevo'}.`);
      }
      onClose();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSending(null);
    }
  };

  const sendWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setSending('whatsapp');
    setWaFallback(null);
    try {
      const res = await api.post(`/fees/invoices/${invoice.id}/send`, {
        channel: 'whatsapp',
        toPhone: phone.trim() || undefined,
      });
      if (res.sent && res.mode === 'api') {
        notify(`Invoice ${invoice.invoice_no} sent via ${res.provider} to +${res.toPhone}.`);
        onClose();
      } else {
        setWaFallback({
          url: res.whatsappUrl,
          text: res.messageText,
          note: res.apiError || 'WhatsApp Business API is not configured. Open WhatsApp Web below to send.',
        });
        notify('WhatsApp message prepared. Click Open WhatsApp Web to send.', 'info');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSending(null);
    }
  };

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`Send Invoice · ${invoice?.invoice_no || ''}`}
      subtitle={invoice ? `${invoice.client_name} · ${formatINR(invoice.total_amount)} · Due ${formatDateDisplay(invoice.due_date)}` : ''}
      maxWidth="max-w-2xl"
    >
      {invoice && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <form
              onSubmit={sendEmail}
              className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/30"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <span>Send via Email</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sends the firm-branded PDF invoice (without bank details) to the client email.
                </p>
                <div>
                  <label className="block font-medium mb-1">Client Email Address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={sending !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Mail className="w-4 h-4" />
                {sending === 'email' ? 'Sending Email...' : 'Send Email Invoice'}
              </button>
            </form>

            <form
              onSubmit={sendWhatsapp}
              className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 bg-slate-50/50 dark:bg-slate-950/30"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <span>Send via WhatsApp</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sends via configured WhatsApp Business API or prepares an instant WhatsApp Web message.
                </p>
                <div>
                  <label className="block font-medium mb-1">Client WhatsApp / Mobile *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={sending !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                {sending === 'whatsapp' ? 'Preparing WhatsApp...' : 'Send on WhatsApp'}
              </button>
            </form>
          </div>

          {waFallback && (
            <div className="border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">{waFallback.note}</div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                {waFallback.text}
              </pre>
              <div className="flex justify-end">
                <a
                  href={waFallback.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open WhatsApp Web
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function FeesBillingPage() {
  const { notify } = useToast();
  const [overview, setOverview] = useState<any>({ invoices: [], packages: [], expenses: [], clientPackages: [] });
  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [sendInvoiceTarget, setSendInvoiceTarget] = useState<any | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [invForm, setInvForm] = useState({
    clientId: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    gstRate: 18,
    description: 'Professional Retainership & Compliance Filing Fee',
    amount: 5000,
    selectedTaskIds: [] as string[],
  });

  const load = () => {
    Promise.all([api.get('/fees/overview'), api.get('/clients?active=1'), api.get('/tasks')])
      .then(([ov, cl, tk]) => {
        setOverview(ov);
        setClients(cl);
        setTasks(tk);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
  }, []);

  const unbilledTasks = useMemo(
    () => tasks.filter((t) => (!invForm.clientId || t.client_id === invForm.clientId) && t.fees_status !== 'Billed'),
    [tasks, invForm.clientId]
  );

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/fees/invoices', {
        clientId: invForm.clientId,
        issueDate: invForm.issueDate,
        dueDate: invForm.dueDate,
        gstRate: Number(invForm.gstRate),
        items: [{ description: invForm.description, amount: Number(invForm.amount) }],
        taskIds: invForm.selectedTaskIds,
      });
      notify(`Created GST Invoice ${res.invoiceNo} (${formatINR(res.totalAmount)}).`);
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const totalBilled = (overview.invoices || []).reduce((s: number, i: any) => s + Number(i.total_amount), 0);
  const totalUnpaid = (overview.invoices || []).filter((i: any) => i.status !== 'Paid').reduce((s: number, i: any) => s + Number(i.total_amount), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fees Tracking & Billing</h1>
          <p className="text-xs text-slate-500 mt-0.5">Convert completed statutory tasks into GST tax invoices and track collections</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" /> Raise Fee Invoice
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Billed (Incl. GST)</div>
          <div className="text-2xl font-bold font-mono-tabular mt-1">{formatINR(totalBilled)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Outstanding Receivables</div>
          <div className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1">{formatINR(totalUnpaid)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Unbilled Tasks Ready</div>
          <div className="text-2xl font-bold font-mono-tabular text-blue-600 mt-1">{tasks.filter((t) => t.fees_status !== 'Billed').length}</div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">Recent Invoices</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Invoice No</th>
                <th className="px-4 py-2.5">Client</th>
                <th className="px-4 py-2.5">Issue Date</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(overview.invoices || []).map((inv: any) => (
                <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold whitespace-nowrap">{inv.invoice_no}</td>
                  <td className="px-4 py-2.5">{inv.client_name}</td>
                  <td className="px-4 py-2.5 font-mono-tabular whitespace-nowrap">{formatDateDisplay(inv.issue_date)}</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">{formatINR(inv.total_amount)}</td>
                  <td className="px-4 py-2.5"><StatusText status={inv.status} /></td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSendInvoiceTarget(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0"
                      >
                        <Send className="w-3 h-3" /> Send Invoice
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === inv.id}
                        onClick={async () => {
                          setDownloadingId(inv.id);
                          try {
                            await downloadAuthenticatedFile(`/fees/invoices/${inv.id}/pdf`, `${inv.invoice_no || 'Invoice'}.pdf`);
                            notify('Invoice PDF downloaded.');
                          } catch (err: any) {
                            notify(err.message, 'error');
                          } finally {
                            setDownloadingId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Download className="w-3 h-3" /> {downloadingId === inv.id ? 'Downloading...' : 'Download'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <SendInvoiceModal invoice={sendInvoiceTarget} onClose={() => setSendInvoiceTarget(null)} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Raise Fee Invoice (18% GST)" maxWidth="max-w-3xl">
        <form onSubmit={createInvoice} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block font-medium mb-1">Client *</label>
              <select
                required
                value={invForm.clientId}
                onChange={(e) => setInvForm({ ...invForm, clientId: e.target.value, selectedTaskIds: [] })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.file_no} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Issue Date</label>
              <input
                type="date"
                value={invForm.issueDate}
                onChange={(e) => setInvForm({ ...invForm, issueDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Due Date</label>
              <input
                type="date"
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-medium mb-1">Service Line Item *</label>
              <input
                required
                value={invForm.description}
                onChange={(e) => setInvForm({ ...invForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Taxable Amount (INR) *</label>
              <input
                type="number"
                required
                min={1}
                value={invForm.amount}
                onChange={(e) => setInvForm({ ...invForm, amount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">GST Rate (%)</label>
              <input
                type="number"
                value={invForm.gstRate}
                onChange={(e) => setInvForm({ ...invForm, gstRate: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
              />
            </div>
          </div>

          {invForm.clientId && unbilledTasks.length > 0 && (
            <div>
              <label className="block font-medium mb-1">Mark Unbilled Client Tasks as Billed</label>
              <div className="max-h-28 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg p-2 space-y-1">
                {unbilledTasks.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={invForm.selectedTaskIds.includes(t.id)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setInvForm((prev) => ({
                          ...prev,
                          selectedTaskIds: checked
                            ? [...prev.selectedTaskIds, t.id]
                            : prev.selectedTaskIds.filter((x) => x !== t.id),
                        }));
                      }}
                    />
                    <span>{t.title} ({t.period})</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Generate Invoice</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function FeesInvoicesPage() {
  const { notify } = useToast();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [sendInvoiceTarget, setSendInvoiceTarget] = useState<any | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const load = () => api.get('/fees/overview').then((d) => setInvoices(d.invoices || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const togglePaid = async (inv: any) => {
    const status = inv.status === 'Paid' ? 'Unpaid' : 'Paid';
    try {
      await api.put(`/fees/invoices/${inv.id}`, { status });
      notify(`Invoice ${inv.invoice_no} marked ${status}.`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const downloadInvoicePdf = async (inv: any) => {
    setDownloadingId(inv.id);
    try {
      await downloadAuthenticatedFile(`/fees/invoices/${inv.id}/pdf`, `${inv.invoice_no || 'Invoice'}.pdf`);
      notify('Invoice PDF downloaded.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Invoices</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage issued GST fee invoices, PDF downloads, and client delivery</p>
        </div>
        <button
          onClick={() => exportToExcel(invoices, 'easyfirms-invoices')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
        >
          <Download className="w-3.5 h-3.5" /> Export XLSX
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {invoices.length === 0 ? (
          <EmptyState icon={Receipt} title="No invoices yet" description="Raise an invoice from Fees Tracking → Tracking & Billing." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Issue / Due</th>
                  <th className="px-4 py-3 text-right">Subtotal</th>
                  <th className="px-4 py-3 text-right">GST</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono-tabular font-semibold whitespace-nowrap">{inv.invoice_no}</td>
                    <td className="px-4 py-3 font-medium">{inv.client_name}</td>
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                      {formatDateDisplay(inv.issue_date)} · {formatDateDisplay(inv.due_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{formatINR(inv.subtotal)}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{formatINR(inv.gst_amount)}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold">{formatINR(inv.total_amount)}</td>
                    <td className="px-4 py-3"><StatusText status={inv.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSendInvoiceTarget(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0"
                        >
                          <Send className="w-3 h-3" /> Send Invoice
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(inv)}
                          disabled={downloadingId === inv.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <Download className="w-3 h-3" /> {downloadingId === inv.id ? 'Downloading...' : 'Download'}
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePaid(inv)}
                          className="px-2.5 py-1.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          Mark {inv.status === 'Paid' ? 'Unpaid' : 'Paid'}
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

      <SendInvoiceModal invoice={sendInvoiceTarget} onClose={() => setSendInvoiceTarget(null)} />
    </div>
  );
}

export function FeesQuotationsPage() {
  const { notify } = useToast();
  const [quotes, setQuotes] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [form, setForm] = useState({ clientId: '', description: 'Annual GST & Income Tax Retainer', amount: 24000 });

  const load = () => {
    Promise.all([api.get('/fees/overview'), api.get('/clients?active=1')])
      .then(([ov, cl]) => {
        setQuotes(ov.quotations || []);
        setClients(cl);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/fees/quotations', {
        clientId: form.clientId,
        items: [{ description: form.description, amount: Number(form.amount) }],
      });
      notify('Fee quotation issued.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fee Quotations & Engagement Proposals</h1>
        <p className="text-xs text-slate-500 mt-0.5">Prepare fee estimates for prospective audit or compliance mandates</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <select
          required
          value={form.clientId}
          onChange={(e) => setForm({ ...form, clientId: e.target.value })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        >
          <option value="" className="text-slate-900">Select client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id} className="text-slate-900">
              {c.file_no} - {c.name}
            </option>
          ))}
        </select>
        <input
          required
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          type="number"
          required
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Create Quotation</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="px-4 py-2.5">Quote No</th>
              <th className="px-4 py-2.5">Client</th>
              <th className="px-4 py-2.5">Date</th>
              <th className="px-4 py-2.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {quotes.map((q) => (
              <tr key={q.id}>
                <td className="px-4 py-2.5 font-mono-tabular font-semibold">{q.quotation_no}</td>
                <td className="px-4 py-2.5">{q.client_name}</td>
                <td className="px-4 py-2.5 font-mono-tabular">{formatDateDisplay(q.quote_date)}</td>
                <td className="px-4 py-2.5 text-right font-mono-tabular">{formatINR(q.total_amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FeesExpensesPage() {
  const { notify } = useToast();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [form, setForm] = useState({ clientId: '', category: 'ROC / Stamp Duty', amount: 1200, notes: '' });

  const load = () => {
    Promise.all([api.get('/fees/overview'), api.get('/clients?active=1')])
      .then(([ov, cl]) => {
        setExpenses(ov.expenses || []);
        setClients(cl);
      })
      .catch((err) => notify(err.message, 'error'));
  };
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/fees/expenses', form);
      notify('Reimbursable expense logged.');
      setForm({ ...form, notes: '' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reimbursable Client Expenses</h1>
        <p className="text-xs text-slate-500 mt-0.5">Track government challans, stamp paper, and out-of-pocket filings</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <select
          required
          value={form.clientId}
          onChange={(e) => setForm({ ...form, clientId: e.target.value })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        >
          <option value="" className="text-slate-900">Select client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id} className="text-slate-900">
              {c.file_no} - {c.name}
            </option>
          ))}
        </select>
        <input
          required
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          placeholder="Category"
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          type="number"
          required
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Log Expense</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="px-4 py-2.5">Date</th>
              <th className="px-4 py-2.5">Client</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5 text-right">Amount</th>
              <th className="px-4 py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {expenses.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2.5 font-mono-tabular">{formatDateDisplay(e.exp_date)}</td>
                <td className="px-4 py-2.5">{e.client_name}</td>
                <td className="px-4 py-2.5">{e.category}</td>
                <td className="px-4 py-2.5 text-right font-mono-tabular">{formatINR(e.amount)}</td>
                <td className="px-4 py-2.5 text-right"><StatusText status={e.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FeesPackagesPage() {
  const { notify } = useToast();
  const [packages, setPackages] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', amount: 18000, periodType: 'Yearly' });
  const load = () => api.get('/fees/overview').then((d) => setPackages(d.packages || [])).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/fees/packages', form);
      notify('Retainer package added.');
      setForm({ name: '', amount: 18000, periodType: 'Yearly' });
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Retainer Fee Packages</h1>
        <p className="text-xs text-slate-500 mt-0.5">Standardize annual & monthly compliance fee slabs</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <input
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Package Name (e.g. MSME GST + ITR)"
          className="sm:col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          type="number"
          required
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
        />
        <button className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">Add Package</button>
      </form>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {packages.map((p) => (
          <div key={p.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between text-xs">
            <div>
              <div className="font-semibold text-sm flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" /> {p.name}
              </div>
              <div className="text-slate-500 mt-1">{p.period_type} billing</div>
            </div>
            <div className="text-base font-bold font-mono-tabular">{formatINR(p.amount)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FeesClientSettingsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<any>({ packages: [], clientPackages: [] });
  const load = () => api.get('/fees/overview').then(setData).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const assign = async (clientId: string, packageId: string) => {
    if (!packageId) return;
    try {
      await api.post('/fees/client-packages', { clientId, packageId, startingPeriod: 'FY 2026-27' });
      notify('Client retainer package updated.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Client Retainer Mapping</h1>
        <p className="text-xs text-slate-500 mt-0.5">Link each client entity to a recurring fee package</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3">File No & Client</th>
              <th className="px-4 py-3">Assigned Package</th>
              <th className="px-4 py-3 text-right">Fee Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data.clientPackages || []).map((cp: any) => (
              <tr key={cp.client_id}>
                <td className="px-4 py-3 font-medium">
                  {cp.file_no} - {cp.client_name}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={cp.package_id || ''}
                    onChange={(e) => assign(cp.client_id, e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  >
                    <option value="" className="text-slate-900">Select package...</option>
                    {(data.packages || []).map((p: any) => (
                      <option key={p.id} value={p.id} className="text-slate-900">
                        {p.name} ({formatINR(p.amount)})
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-right font-mono-tabular">{cp.amount ? formatINR(cp.amount) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FeesSubPage({ view }: { view: 'connections' | 'reports' | 'settings' }) {
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const [settings, setSettings] = useState<any>({});
  const [overview, setOverview] = useState<any>({ invoices: [] });

  useEffect(() => {
    Promise.all([api.get('/settings'), api.get('/fees/overview')])
      .then(([s, ov]) => {
        setSettings(s.settings || {});
        setOverview(ov);
      })
      .catch((err) => notify(err.message, 'error'));
  }, []);

  if (view === 'connections') {
    return (
      <div className="space-y-4 max-w-3xl">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fees Accounting Connections</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs space-y-3">
          <div className="font-semibold text-sm">Sync Fee Invoices with Books & Tally</div>
          <p className="text-slate-500">
            Finexo Books, Tally XML export, and Razorpay payment API keys are configured centrally by the Platform Super Admin.
          </p>
          {isSuperAdmin && (
            <Link to="/account/integrations" className="inline-block px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              Open Super Admin Integrations
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (view === 'reports') {
    const paid = (overview.invoices || []).filter((i: any) => i.status === 'Paid').reduce((s: number, i: any) => s + Number(i.total_amount), 0);
    const unpaid = (overview.invoices || []).filter((i: any) => i.status !== 'Paid').reduce((s: number, i: any) => s + Number(i.total_amount), 0);
    return (
      <div className="space-y-4 max-w-4xl">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fees Collection Reports</h1>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Collected Fee Revenue</div>
            <div className="text-2xl font-bold font-mono-tabular text-emerald-600 mt-1">{formatINR(paid)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Pending Fee Invoices</div>
            <div className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1">{formatINR(unpaid)}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Fees Module Settings</h1>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs space-y-3">
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.fees_tracking_enabled)}
            onChange={async (e) => {
              const next = e.target.checked;
              setSettings({ ...settings, fees_tracking_enabled: next });
              try {
                await api.put('/settings', { fees_tracking_enabled: next });
                notify('Fees tracking setting updated.');
              } catch (err: any) {
                notify(err.message, 'error');
              }
            }}
          />
          <span className="font-semibold">Enable task-level fees status tracking (Unbilled / Billed / Settled)</span>
        </label>
      </div>
    </div>
  );
}

export function ProductPreviewPage({ product }: { product: 'books' | 'websites' }) {
  const { firm, isSuperAdmin } = useAuth();
  const isBooks = product === 'books';
  const [bannerAsset, setBannerAsset] = useState<BrandAssetItem | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);

  useEffect(() => {
    if (isBooks) return;
    api
      .get<{ assets: BrandAssetItem[]; websiteBannerAsset: BrandAssetItem | null }>('/ai-studio/assets')
      .then((res) => setBannerAsset(res.websiteBannerAsset || res.assets?.[0] || null))
      .catch(() => {});
  }, [isBooks]);

  if (isBooks) {
    return (
      <div className="max-w-3xl space-y-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600">
            <Sparkles className="w-4 h-4" /> Phase 2 Suite Extension
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-blue-600" />
            EASYFIRMS Books (Cloud Accounting)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Double-entry GST accounting, bank feeds, e-invoicing, and automated trial balance sync directly with your EASYFIRMS PMS client master and fee invoices.
          </p>
          <div className="flex flex-wrap gap-3 pt-2 text-xs">
            <Link to="/pms/fees/billing" className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold">
              Open PMS Fees &amp; Invoices
            </Link>
            {isSuperAdmin && (
              <Link to="/account/integrations" className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium">
                Configure Account Connections
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600">
              <Sparkles className="w-4 h-4" /> ICAI-Compliant CA Firm Portal Builder
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <Globe className="w-6 h-6 text-blue-600" />
              EASYFIRMS Websites — {firm?.name || 'Firm Portal'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Launch an ICAI-compliant Chartered Accountant firm website with client portal login, GST calculators, and custom hero imagery powered by Gemini Nano Banana 2.1.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => setStudioOpen((v) => !v)}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {studioOpen ? 'Hide AI Banner Studio' : 'Customize Banner with AI'}
            </button>
            <Link
              to="/pms/brand-studio"
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:border-blue-500"
            >
              Open Full Brand Studio
            </Link>
            <Link
              to="/pms/settings/client-portal"
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:border-blue-500"
            >
              Portal Settings
            </Link>
          </div>
        </div>

        {/* Live Firm Website Hero Mockup */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-950 text-white">
          <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-300">
            <span className="font-mono-tabular">
              https://{(firm?.name || 'shree-ams').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.easyfirms.in
            </span>
            <span className="font-semibold text-emerald-400">ICAI Guideline Ready</span>
          </div>
          <div className="relative min-h-[240px] flex items-center p-6 sm:p-8 overflow-hidden">
            {bannerAsset && (
              <AuthenticatedAssetImage
                assetId={bannerAsset.id}
                alt={bannerAsset.prompt}
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/80 to-slate-950/35" />
            <div className="relative z-10 max-w-xl space-y-3">
              <div className="text-xs font-semibold text-blue-300 uppercase tracking-wider">
                Chartered Accountants · {firm?.city || 'Mumbai, India'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold leading-tight">{firm?.name || 'Your Chartered Accountancy Practice'}</h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                Dedicated statutory audit, GST advisory, Income Tax representation, and encrypted client document portal for corporate &amp; SME clients.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1 text-xs">
                <span className="px-3.5 py-2 rounded-lg bg-blue-600 font-semibold">Client Vault Login</span>
                <span className="px-3.5 py-2 rounded-lg border border-slate-600 text-slate-100">Book Compliance Consultation</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {studioOpen && (
        <BrandVisualStudioWorkspace
          compactForWebsiteBuilder
          onBannerApplied={(asset) => setBannerAsset(asset)}
        />
      )}
    </div>
  );
}

