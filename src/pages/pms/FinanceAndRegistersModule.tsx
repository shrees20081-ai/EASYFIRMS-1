import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  IndianRupee,
  Mail,
  MessageCircle,
  MoreVertical,
  Plus,
  Search,
  Send,
  Trash2,
  Wallet,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, exportToExcel, formatDateDisplay, formatINR } from '../../lib/api';
import { EmptyState, LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';

export function ReceiptsListPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{ totals: any; rows: any[] }>({
    totals: { received: 0, paid: 0, receivable: 0, payable: 0 },
    rows: [],
  });
  const [clients, setClients] = useState<any[]>([]);
  const [sources, setSources] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reportModal, setReportModal] = useState<'client-wise' | 'pending-balance' | null>(null);

  const [sendTarget, setSendTarget] = useState<any | null>(null);
  const [sendEmailValue, setSendEmailValue] = useState('');
  const [sendWhatsappValue, setSendWhatsappValue] = useState('');
  const [sendingChannel, setSendingChannel] = useState<'email' | 'whatsapp' | null>(null);
  const [whatsappFallback, setWhatsappFallback] = useState<{ url: string; text: string; note?: string } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<{ id: string; top: number; right: number } | null>(null);

  const emptyForm = () => ({
    type: 'Received',
    amount: '',
    txDate: new Date().toISOString().slice(0, 10),
    clientId: '',
    sourceId: '',
    categoryId: '',
    referenceNo: '',
    notes: '',
    isVerified: false,
    sendReceiptEmail: false,
  });

  const [form, setForm] = useState(emptyForm);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/payments'),
      api.get('/clients?active=1'),
      api.get('/payments/sources'),
      api.get('/payments/categories'),
    ])
      .then(([p, c, s, cat]) => {
        setData(p);
        setClients(c);
        setSources(s);
        setCategories(cat);
      })
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const closeMenu = () => setOpenMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [openMenu]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rows.filter((r) => {
      if (typeFilter !== 'All' && r.type !== typeFilter) return false;
      if (!q) return true;
      return (
        (r.client_name || '').toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q) ||
        (r.reference_no || '').toLowerCase().includes(q)
      );
    });
  }, [data.rows, typeFilter, search]);

  const clientWiseSummary = useMemo(() => {
    const map = new Map<string, { clientName: string; received: number; receivable: number; paid: number; payable: number }>();
    for (const r of data.rows) {
      const key = r.client_id || 'firm';
      const cur = map.get(key) || {
        clientName: r.client_name || 'Firm / Internal',
        received: 0,
        receivable: 0,
        paid: 0,
        payable: 0,
      };
      if (r.type === 'Received') cur.received += Number(r.amount);
      if (r.type === 'Receivable') cur.receivable += Number(r.amount);
      if (r.type === 'Paid') cur.paid += Number(r.amount);
      if (r.type === 'Payable') cur.payable += Number(r.amount);
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [data.rows]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(emptyForm());
    setAddOpen(true);
  };

  const openEditModal = (row: any) => {
    setOpenMenu(null);
    setEditingId(row.id);
    setForm({
      type: row.type || 'Received',
      amount: String(row.amount || ''),
      txDate: String(row.tx_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      clientId: row.client_id || '',
      sourceId: row.source_id || '',
      categoryId: row.category_id || '',
      referenceNo: row.reference_no || '',
      notes: row.notes || '',
      isVerified: Boolean(row.is_verified),
      sendReceiptEmail: false,
    });
    setAddOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) return;
    try {
      if (editingId) {
        await api.put(`/payments/${editingId}`, {
          type: form.type,
          amount: Number(form.amount),
          txDate: form.txDate,
          clientId: form.clientId,
          sourceId: form.sourceId,
          categoryId: form.categoryId,
          referenceNo: form.referenceNo,
          notes: form.notes,
          isVerified: form.isVerified,
        });
        notify('Receipt / payment entry updated.');
      } else {
        const res = await api.post('/payments', { ...form, amount: Number(form.amount) });
        if (form.sendReceiptEmail && res?.emailResult) {
          if (res.emailResult.ok) {
            notify(`Transaction recorded & receipt emailed to ${res.emailResult.toEmail}.`);
          } else if (res.emailResult.sandbox) {
            notify(`Transaction recorded (Receipt email in Sandbox Preview for ${res.emailResult.toEmail}).`);
          } else {
            notify(`Transaction recorded, but email skipped: ${res.emailResult.error || 'No client email'}`, 'error');
          }
        } else {
          notify('Transaction recorded.');
        }
      }
      setAddOpen(false);
      setEditingId(null);
      setForm(emptyForm());
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const openSendReceiptModal = (row: any) => {
    setOpenMenu(null);
    setSendTarget(row);
    setSendEmailValue(row.client_email || '');
    setSendWhatsappValue(row.client_whatsapp || '');
    setWhatsappFallback(null);
  };

  const sendReceiptEmail = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!sendTarget) return;
    setSendingChannel('email');
    try {
      const res = await api.post(`/payments/${sendTarget.id}/send-receipt-email`, {
        toEmail: sendEmailValue.trim() || undefined,
      });
      if (res.sandbox) {
        notify(`Sandbox Preview: fee receipt PDF prepared for ${res.toEmail} (add Brevo credentials for live send).`);
      } else {
        notify(`Fee receipt PDF emailed to ${res.toEmail} via ${res.provider || 'Brevo'}.`);
      }
      setSendTarget(null);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSendingChannel(null);
    }
  };

  const sendReceiptWhatsapp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!sendTarget) return;
    setSendingChannel('whatsapp');
    setWhatsappFallback(null);
    try {
      const res = await api.post(`/payments/${sendTarget.id}/send-receipt-whatsapp`, {
        toPhone: sendWhatsappValue.trim() || undefined,
      });
      if (res.sent && res.mode === 'api') {
        notify(`Receipt sent via ${res.provider} to +${res.toPhone}.`);
        setSendTarget(null);
      } else {
        setWhatsappFallback({
          url: res.whatsappUrl,
          text: res.messageText,
          note: res.apiError || 'WhatsApp Business API is not configured. Open WhatsApp Web below to send.',
        });
        notify('WhatsApp message prepared. Click Open WhatsApp Web to send.', 'info');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSendingChannel(null);
    }
  };

  const downloadReceiptPdf = async (row: any) => {
    setDownloadingId(row.id);
    try {
      const suffix = String(row.id || '').slice(-6).toUpperCase() || '000001';
      await downloadAuthenticatedFile(`/payments/${row.id}/receipt-pdf`, `Receipt-${suffix}.pdf`);
      notify('Receipt PDF downloaded.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const toggleVerify = async (row: any) => {
    setOpenMenu(null);
    try {
      await api.put(`/payments/${row.id}`, { isVerified: !row.is_verified });
      notify(row.is_verified ? 'Verification removed.' : 'Entry marked as verified.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const markSettled = async (row: any) => {
    setOpenMenu(null);
    const nextType = row.type === 'Receivable' ? 'Received' : 'Paid';
    try {
      await api.put(`/payments/${row.id}`, { type: nextType, isVerified: true });
      notify(`Marked as ${nextType}.`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const deleteRow = async (id: string) => {
    setOpenMenu(null);
    try {
      await api.del(`/payments/${id}`);
      notify('Entry deleted.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const activeMenuRow = useMemo(() => {
    if (!openMenu) return null;
    return filtered.find((r) => r.id === openMenu.id) || null;
  }, [openMenu, filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Receipts & Payments</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track fee receipts, statutory disbursements, receivables, and client ledger balances
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setReportModal('client-wise')}
            className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Client Wise Report
          </button>
          <button
            onClick={() => setReportModal('pending-balance')}
            className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Pending Balance
          </button>
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((r) => ({
                  Date: r.tx_date,
                  Type: r.type,
                  AmountINR: r.amount,
                  Client: r.client_name || 'Firm',
                  Source: r.source_name,
                  Category: r.category_name,
                  Reference: r.reference_no,
                  Notes: r.notes,
                })),
                'easyfirms-receipts-payments'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" /> Add Receipt / Payment
          </button>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Received', val: data.totals.received, color: 'text-emerald-600', key: 'Received' },
          { label: 'Total Paid', val: data.totals.paid, color: 'text-slate-900 dark:text-white', key: 'Paid' },
          { label: 'Receivable', val: data.totals.receivable, color: 'text-amber-600', key: 'Receivable' },
          { label: 'Payable', val: data.totals.payable, color: 'text-red-600', key: 'Payable' },
        ].map((card) => (
          <button
            key={card.key}
            onClick={() => setTypeFilter(typeFilter === card.key ? 'All' : card.key)}
            className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
              typeFilter === card.key ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="text-xs text-slate-500">{card.label}</div>
            <div className={`text-xl font-bold font-mono-tabular mt-1 ${card.color}`}>{formatINR(card.val)}</div>
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', 'Received', 'Paid', 'Receivable', 'Payable'].map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                typeFilter === t ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, ref, notes..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Loading transactions..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={IndianRupee}
            title="No receipts or payments recorded"
            description="Record professional fee receipts, client advances, or MCA/GST challan reimbursements."
            actionLabel="Add Receipt / Payment"
            onAction={openAddModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Client & Notes</th>
                  <th className="px-4 py-3 font-semibold">Source / Category</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">{formatDateDisplay(r.tx_date)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <StatusText status={r.type} />
                        {Boolean(r.is_verified) && (
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">· Verified</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.client_name || 'Firm Expense / Internal'}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.notes || 'No notes'} {r.reference_no ? `· Ref: ${r.reference_no}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {r.source_name || '-'} · {r.category_name || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold">{formatINR(r.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openSendReceiptModal(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Send className="w-3 h-3" /> Send Receipt
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadReceiptPdf(r)}
                          disabled={downloadingId === r.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                          title="Download Receipt PDF"
                        >
                          <Download className="w-3 h-3" /> {downloadingId === r.id ? 'Downloading...' : 'Download'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            setOpenMenu((prev) =>
                              prev?.id === r.id
                                ? null
                                : {
                                    id: r.id,
                                    top: rect.bottom + 6,
                                    right: Math.max(12, window.innerWidth - rect.right),
                                  }
                            );
                          }}
                          className="p-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          aria-label="More actions"
                          title="More actions"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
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

      {/* Floating Three-Dots Row Submenu */}
      {openMenu && activeMenuRow && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ top: Math.min(openMenu.top, window.innerHeight - 190), right: openMenu.right }}
          className="fixed z-50 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 text-xs"
        >
          <button
            type="button"
            onClick={() => openEditModal(activeMenuRow)}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-blue-600" />
            <span>Edit</span>
          </button>
          {(activeMenuRow.type === 'Receivable' || activeMenuRow.type === 'Payable') && (
            <button
              type="button"
              onClick={() => markSettled(activeMenuRow)}
              className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark {activeMenuRow.type === 'Receivable' ? 'Received' : 'Paid'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleVerify(activeMenuRow)}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <CheckCircle2 className={`w-3.5 h-3.5 ${activeMenuRow.is_verified ? 'text-emerald-600' : 'text-slate-400'}`} />
            <span>{activeMenuRow.is_verified ? 'Unverify Entry' : 'Verify Entry'}</span>
          </button>
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => deleteRow(activeMenuRow.id)}
            className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Send Receipt Options Modal (Email & WhatsApp) */}
      <Modal
        open={Boolean(sendTarget)}
        onClose={() => {
          setSendTarget(null);
          setWhatsappFallback(null);
        }}
        title="Send Fee Receipt"
        subtitle={
          sendTarget
            ? `${sendTarget.client_name || 'Firm / Internal'} · ${formatINR(sendTarget.amount)} · ${formatDateDisplay(sendTarget.tx_date)}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {sendTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Email */}
              <form
                onSubmit={sendReceiptEmail}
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
                    Dispatches a firm-branded email with the official PDF receipt attached (without bank details).
                  </p>
                  <div>
                    <label className="block font-medium mb-1">Client Email Address *</label>
                    <input
                      type="email"
                      required
                      value={sendEmailValue}
                      onChange={(e) => setSendEmailValue(e.target.value)}
                      placeholder="client@company.com"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={sendingChannel !== null}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" />
                  {sendingChannel === 'email' ? 'Sending Email...' : 'Send Email Receipt'}
                </button>
              </form>

              {/* Option 2: WhatsApp */}
              <form
                onSubmit={sendReceiptWhatsapp}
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
                      value={sendWhatsappValue}
                      onChange={(e) => setSendWhatsappValue(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={sendingChannel !== null}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  {sendingChannel === 'whatsapp' ? 'Preparing WhatsApp...' : 'Send on WhatsApp'}
                </button>
              </form>
            </div>

            {whatsappFallback && (
              <div className="border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                  {whatsappFallback.note}
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  {whatsappFallback.text}
                </pre>
                <div className="flex items-center justify-end gap-2">
                  <a
                    href={whatsappFallback.url}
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

      {/* Add / Edit Receipt / Payment Modal */}
      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setEditingId(null);
        }}
        title={editingId ? 'Edit Receipt or Payment' : 'Record Receipt or Payment'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Type *</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Received" className="text-slate-900">Received</option>
                <option value="Paid" className="text-slate-900">Paid</option>
                <option value="Receivable" className="text-slate-900">Receivable</option>
                <option value="Payable" className="text-slate-900">Payable</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Amount (INR) *</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Date *</label>
              <input
                type="date"
                required
                value={form.txDate}
                onChange={(e) => setForm({ ...form, txDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Client</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Firm / Internal</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.file_no} - {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Source (Cash / Bank)</label>
              <select
                value={form.sourceId}
                onChange={(e) => setForm({ ...form, sourceId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select source</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id} className="text-slate-900">
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Reference / UTR / Cheque No</label>
            <input
              value={form.referenceNo}
              onChange={(e) => setForm({ ...form, referenceNo: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isVerified}
                onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
              />
              <span>Mark as partner verified</span>
            </label>
            {!editingId && form.clientId && (
              <label className="inline-flex items-center gap-2 cursor-pointer text-blue-600 dark:text-blue-400 font-medium">
                <input
                  type="checkbox"
                  checked={form.sendReceiptEmail}
                  onChange={(e) => setForm({ ...form, sendReceiptEmail: e.target.checked })}
                />
                <span>Email receipt to client (Brevo)</span>
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setAddOpen(false);
                setEditingId(null);
              }}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">
              {editingId ? 'Update Entry' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reports Modal */}
      <Modal
        open={Boolean(reportModal)}
        onClose={() => setReportModal(null)}
        title={reportModal === 'client-wise' ? 'Client Wise Receipts & Payments' : 'Pending Receivable / Payable Balances'}
        maxWidth="max-w-2xl"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <th className="px-3 py-2">Client</th>
                <th className="px-3 py-2 text-right">Received</th>
                <th className="px-3 py-2 text-right">Receivable</th>
                <th className="px-3 py-2 text-right">Paid</th>
                <th className="px-3 py-2 text-right">Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
              {clientWiseSummary
                .filter((row) => (reportModal === 'pending-balance' ? row.receivable > 0 || row.payable > 0 : true))
                .map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-sans font-medium">{row.clientName}</td>
                    <td className="px-3 py-2 text-right text-emerald-600">{formatINR(row.received)}</td>
                    <td className="px-3 py-2 text-right text-amber-600">{formatINR(row.receivable)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.paid)}</td>
                    <td className="px-3 py-2 text-right text-red-600">{formatINR(row.payable)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}

export function ReceiptSourcesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const load = () => api.get('/payments/sources').then(setRows).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post('/payments/sources', { name, description });
      notify('Payment source added.');
      setName('');
      setDescription('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payment Sources</h1>
        <p className="text-xs text-slate-500 mt-0.5">Manage Cash, Bank Accounts, and UPI wallets used in receipts & payments</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap gap-3 text-xs">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Source name (e.g. ICICI Current A/c)"
          className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description / Last 4 digits"
          className="flex-1 min-w-[180px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Add Source</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 flex items-center justify-between text-xs">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-3.5 h-3.5 text-blue-600" /> {r.name}
              </div>
              <div className="text-slate-500 mt-0.5">{r.description || 'Active firm payment account'}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReceiptCategoriesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const load = () => api.get('/payments/categories').then(setRows).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post('/payments/categories', { name, description });
      notify('Category added.');
      setName('');
      setDescription('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payment Categories</h1>
        <p className="text-xs text-slate-500 mt-0.5">Classify firm receipts and client disbursements</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap gap-3 text-xs">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Category name (e.g. ROC Filing Fee)"
          className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Notes"
          className="flex-1 min-w-[180px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Add Category</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 text-xs">
            <div className="font-semibold text-slate-900 dark:text-white">{r.name}</div>
            <div className="text-slate-500 mt-0.5">{r.description || 'Ledger classification'}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RegisterEntriesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [docTypes, setDocTypes] = useState<any[]>([]);
  const [keptPlaces, setKeptPlaces] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [filterMode, setFilterMode] = useState<'all' | 'pending' | 'in' | 'out'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [inlineDocName, setInlineDocName] = useState('');
  const [form, setForm] = useState({
    entryDate: new Date().toISOString().slice(0, 10),
    type: 'In',
    clientId: '',
    docTypeId: '',
    keptAtId: '',
    mode: 'Hard Copy',
    manner: 'Hand Delivery',
    furtherAction: false,
    description: '',
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/registers'),
      api.get('/clients?active=1'),
      api.get('/registers/doc-types'),
      api.get('/registers/kept-at'),
    ])
      .then(([r, c, d, k]) => {
        setRows(r);
        setClients(c);
        setDocTypes(d);
        setKeptPlaces(k);
      })
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterMode === 'pending') return r.status === 'Pending Return' || Boolean(r.further_action);
      if (filterMode === 'in') return r.type === 'In';
      if (filterMode === 'out') return r.type === 'Out';
      return true;
    });
  }, [rows, filterMode]);

  const addInlineDocType = async () => {
    if (!inlineDocName.trim()) return;
    try {
      const res = await api.post('/registers/doc-types', { name: inlineDocName.trim() });
      setDocTypes((prev) => [...prev, res]);
      setForm((prev) => ({ ...prev, docTypeId: res.id }));
      setInlineDocName('');
      notify('Document type added.');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/registers', form);
      notify('Register In/Out entry saved.');
      setAddOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const markReturned = async (r: any) => {
    try {
      await api.put(`/registers/${r.id}`, { status: 'Returned', furtherAction: false });
      notify('Document marked as returned.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const deleteEntry = async (id: string) => {
    try {
      await api.del(`/registers/${id}`);
      notify('Register entry removed.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Document Register (In / Out)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track physical DSC tokens, incorporation certificates, bank statements, and client files
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((r) => ({
                  Date: r.entry_date,
                  Type: r.type,
                  Client: r.client_name,
                  Document: r.doc_name,
                  Mode: r.mode,
                  Manner: r.manner,
                  KeptAt: r.kept_at_name,
                  Status: r.status,
                })),
                'easyfirms-register'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" /> Add Register In/Out
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap gap-2">
        {[
          { key: 'all', label: `All Entries (${rows.length})` },
          {
            key: 'pending',
            label: `Pending Returns (${rows.filter((r) => r.status === 'Pending Return' || r.further_action).length})`,
          },
          { key: 'in', label: 'Inward (Received)' },
          { key: 'out', label: 'Outward (Handed Over)' },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setFilterMode(f.key as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              filterMode === f.key ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title="No register entries found"
            description="Log physical or soft-copy documents received from or returned to clients."
            actionLabel="Add Register In/Out"
            onAction={() => setAddOpen(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date & In/Out</th>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Document & Mode</th>
                  <th className="px-4 py-3 font-semibold">Kept At</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono-tabular">
                      <div>{formatDateDisplay(r.entry_date)}</div>
                      <div className="text-[11px] font-sans font-semibold text-blue-600">{r.type}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.client_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">File {r.file_no}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.doc_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.mode} {r.manner ? `· ${r.manner}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.kept_at_name || '-'}</td>
                    <td className="px-4 py-3">
                      <StatusText status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {r.status === 'Pending Return' && (
                          <button
                            onClick={() => markReturned(r)}
                            className="px-2 py-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                          >
                            Mark Returned
                          </button>
                        )}
                        <button
                          onClick={() => deleteEntry(r.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Register In / Out" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Date *</label>
              <input
                type="date"
                required
                value={form.entryDate}
                onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">In / Out *</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="In" className="text-slate-900">In (Received from Client)</option>
                <option value="Out" className="text-slate-900">Out (Delivered to Client)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Client *</label>
              <select
                required
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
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
              <label className="block font-medium mb-1">Document *</label>
              <select
                required
                value={form.docTypeId}
                onChange={(e) => setForm({ ...form, docTypeId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select document type</option>
                {docTypes.map((d) => (
                  <option key={d.id} value={d.id} className="text-slate-900">
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-2 items-center bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg">
            <input
              value={inlineDocName}
              onChange={(e) => setInlineDocName(e.target.value)}
              placeholder="Quick add new document type..."
              className="flex-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
            />
            <button type="button" onClick={addInlineDocType} className="px-3 py-1.5 bg-slate-800 text-white rounded font-medium">
              + Add Document
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Mode</label>
              <select
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="Hard Copy" className="text-slate-900">Hard Copy</option>
                <option value="Soft Copy" className="text-slate-900">Soft Copy</option>
                <option value="N/A" className="text-slate-900">N/A</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Manner</label>
              <input
                value={form.manner}
                onChange={(e) => setForm({ ...form, manner: e.target.value })}
                placeholder="Hand Delivery / Courier"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kept At</label>
              <select
                value={form.keptAtId}
                onChange={(e) => setForm({ ...form, keptAtId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                <option value="" className="text-slate-900">Select shelf / rack</option>
                {keptPlaces.map((k) => (
                  <option key={k.id} value={k.id} className="text-slate-900">
                    {k.name}
                  </option>
                ))}
              </select>
            </div>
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

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.furtherAction}
              onChange={(e) => setForm({ ...form, furtherAction: e.target.checked })}
            />
            <span>Further Action Required (Flag as Pending Return)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Save Register Entry</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function RegisterDocTypesPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [name, setName] = useState('');

  const load = () => api.get('/registers/doc-types').then(setRows).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post('/registers/doc-types', { name });
      notify('Document type created.');
      setName('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await api.del(`/registers/doc-types/${id}`);
      notify('Document type deleted.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Register Document Types</h1>
        <p className="text-xs text-slate-500 mt-0.5">Standardize physical/digital document labels used in In/Out tracking</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex gap-3 text-xs">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Document name (e.g. DSC Token, Incorporation Kit, Audit File)"
          className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Add Document</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span className="font-medium">{r.name}</span>
              <span className="text-slate-400 font-mono-tabular">({r.usage_count || 0} entries)</span>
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

export function RegisterKeptAtPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [name, setName] = useState('');

  const load = () => api.get('/registers/kept-at').then(setRows).catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post('/registers/kept-at', { name });
      notify('Storage place added.');
      setName('');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await api.del(`/registers/kept-at/${id}`);
      notify('Removed.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Physical Storage Locations (Kept At)</h1>
        <p className="text-xs text-slate-500 mt-0.5">Define cupboards, cabinets, safes, and desks where physical files reside</p>
      </div>
      <form onSubmit={add} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex gap-3 text-xs">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Place name (e.g. Partner Cabin Safe, GST Rack B)"
          className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
        />
        <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Add Location</button>
      </form>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <div key={r.id} className="px-4 py-3 flex items-center justify-between text-xs">
            <div>
              <span className="font-medium">{r.name}</span>
              <span className="ml-2 text-slate-400 font-mono-tabular">({r.usage_count || 0} entries)</span>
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
