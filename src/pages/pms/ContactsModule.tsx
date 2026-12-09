import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { readSheet } from 'read-excel-file/browser';
import { api, exportToExcel, formatDateDisplay } from '../../lib/api';
import { EmptyState, LoadingSpinner, Modal, StatusText, useToast } from '../../components/ui/SharedUI';

function parseBoundedCsv(text: string, maxRows = 5000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= maxRows) break;
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= maxRows) break;
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

interface ContactFormState {
  id?: string;
  name: string;
  primaryEmail: string;
  primaryMobile: string;
  whatsapp: string;
  pan: string;
  din: string;
  designation: string;
  address: string;
  dob: string;
  anniversary: string;
  dscExpiry: string;
  dscPassword: string;
}

const EMPTY_CONTACT: ContactFormState = {
  name: '',
  primaryEmail: '',
  primaryMobile: '',
  whatsapp: '',
  pan: '',
  din: '',
  designation: 'Director',
  address: '',
  dob: '',
  anniversary: '',
  dscExpiry: '',
  dscPassword: '',
};

export function ContactListPage() {
  const { notify } = useToast();
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'1' | '0'>('1');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ContactFormState>(EMPTY_CONTACT);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get(`/contacts?active=${activeFilter}&search=${encodeURIComponent(search)}`)
      .then(setContacts)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [activeFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.primary_email || '').toLowerCase().includes(q) ||
        (c.primary_mobile || '').includes(q) ||
        (c.pan || '').toLowerCase().includes(q) ||
        (c.din || '').includes(q)
    );
  }, [contacts, search]);

  const openCreate = () => {
    setForm(EMPTY_CONTACT);
    setModalOpen(true);
  };

  const openEdit = (c: any) => {
    setForm({
      id: c.id,
      name: c.name || '',
      primaryEmail: c.primary_email || '',
      primaryMobile: c.primary_mobile || '',
      whatsapp: c.whatsapp || '',
      pan: c.pan || '',
      din: c.din || '',
      designation: c.designation || '',
      address: c.address || '',
      dob: c.dob || '',
      anniversary: c.anniversary || '',
      dscExpiry: c.dsc_expiry || '',
      dscPassword: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (form.id) {
        await api.put(`/contacts/${form.id}`, form);
        notify('Contact person updated.');
      } else {
        await api.post('/contacts', form);
        notify('Contact person added.');
      }
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (c: any) => {
    try {
      await api.put(`/contacts/${c.id}`, { is_active: c.is_active ? 0 : 1 });
      notify(c.is_active ? 'Contact marked inactive.' : 'Contact restored to active.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const deleteContact = async (c: any) => {
    try {
      await api.del(`/contacts/${c.id}`);
      notify('Contact deleted.');
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Contact Persons</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Directors, partners, and authorised signatories linked across client entities
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              exportToExcel(
                filtered.map((c) => ({
                  Name: c.name,
                  Designation: c.designation,
                  Email: c.primary_email,
                  Mobile: c.primary_mobile,
                  WhatsApp: c.whatsapp,
                  PAN: c.pan,
                  DIN: c.din,
                  DSCExpiry: c.dsc_expiry,
                  LinkedClients: c.clients_count,
                })),
                'easyfirms-contacts'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Contact
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveFilter('1')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeFilter === '1'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Active Contacts
          </button>
          <button
            onClick={() => setActiveFilter('0')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeFilter === '0'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Inactive
          </button>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, mobile, PAN, DIN..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Loading contacts..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={UserCheck}
            title="No contact persons found"
            description="Add authorised signatories, directors, and partners to track their DSC validity and link them to clients."
            actionLabel="Add Contact"
            onAction={openCreate}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name & Designation</th>
                  <th className="px-4 py-3 font-semibold">Email & Mobile</th>
                  <th className="px-4 py-3 font-semibold">PAN / DIN</th>
                  <th className="px-4 py-3 font-semibold">DSC Expiry</th>
                  <th className="px-4 py-3 font-semibold text-right">Linked Clients</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.designation || 'Authorised Signatory'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{c.primary_email || '-'}</div>
                      <div className="font-mono-tabular text-slate-500">{c.primary_mobile || '-'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      <div>{c.pan || '-'}</div>
                      {c.din && <div className="text-[11px] text-slate-500">DIN: {c.din}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {c.dsc_expiry ? formatDateDisplay(c.dsc_expiry) : <span className="text-slate-400">Not set</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">{c.clients_count || 0}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openEdit(c)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => toggleArchive(c)}
                          className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {c.is_active ? 'Deactivate' : 'Restore'}
                        </button>
                        <button
                          onClick={() => deleteContact(c)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 dark:hover:bg-red-950/30"
                          title="Delete"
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form.id ? 'Edit Contact Person' : 'Add Contact Person'} maxWidth="max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Full Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                placeholder="e.g. Vikram Shah"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Designation</label>
              <input
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                placeholder="Director / Managing Partner"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Primary Email</label>
              <input
                type="email"
                value={form.primaryEmail}
                onChange={(e) => setForm({ ...form, primaryEmail: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Primary Mobile</label>
              <input
                value={form.primaryMobile}
                onChange={(e) => setForm({ ...form, primaryMobile: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">WhatsApp Number</label>
              <input
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">PAN</label>
              <input
                value={form.pan}
                onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                maxLength={10}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">DIN (for Directors)</label>
              <input
                value={form.din}
                onChange={(e) => setForm({ ...form, din: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">DSC Expiry Date</label>
              <input
                type="date"
                value={form.dscExpiry}
                onChange={(e) => setForm({ ...form, dscExpiry: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">DSC Token Password (Encrypted)</label>
              <input
                type="password"
                value={form.dscPassword}
                onChange={(e) => setForm({ ...form, dscPassword: e.target.value })}
                placeholder={form.id ? 'Leave blank to keep unchanged' : 'Optional token PIN'}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Date of Birth</label>
              <input
                type="date"
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Address</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium"
            >
              Cancel
            </button>
            <button
              disabled={saving}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Contact'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ContactDscStatusPage() {
  const { notify } = useToast();
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [bucket, setBucket] = useState<'all' | 'expired' | 'expiring' | 'active'>('all');
  const [renewModal, setRenewModal] = useState<any | null>(null);
  const [newExpiry, setNewExpiry] = useState('');

  const load = () => {
    setLoading(true);
    api
      .get('/contacts?active=1')
      .then(setContacts)
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const todayMs = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();

  const annotated = useMemo(() => {
    return contacts.map((c) => {
      if (!c.dsc_expiry) return { ...c, dscState: 'Missing', daysLeft: null as number | null };
      const expMs = new Date(c.dsc_expiry + 'T00:00:00Z').getTime();
      const daysLeft = Math.round((expMs - todayMs) / 86400000);
      const dscState = daysLeft < 0 ? 'Expired' : daysLeft <= 30 ? 'Expiring Soon' : 'Active';
      return { ...c, dscState, daysLeft };
    });
  }, [contacts, todayMs]);

  const counts = {
    expired: annotated.filter((c) => c.dscState === 'Expired').length,
    expiring: annotated.filter((c) => c.dscState === 'Expiring Soon').length,
    active: annotated.filter((c) => c.dscState === 'Active').length,
  };

  const rows = annotated.filter((c) => {
    if (bucket === 'expired') return c.dscState === 'Expired';
    if (bucket === 'expiring') return c.dscState === 'Expiring Soon';
    if (bucket === 'active') return c.dscState === 'Active';
    return true;
  });

  const saveRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewModal || !newExpiry) return;
    try {
      await api.put(`/contacts/${renewModal.id}`, { dscExpiry: newExpiry });
      notify('DSC expiry date updated.');
      setRenewModal(null);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const sendReminder = async (c: any) => {
    try {
      await api.post('/bulk-messages/send', {
        channel: c.whatsapp ? 'WhatsApp' : 'Email',
        templateName: 'DSC Expiry Reminder',
        messageBody: `Dear ${c.name}, your Digital Signature Certificate (DSC) expires on ${c.dsc_expiry || 'soon'}. Please share renewal OTP to avoid MCA/GST filing interruption.`,
        recipients: [
          {
            clientId: c.id,
            clientName: c.name,
            recipient: c.whatsapp || c.primary_mobile || c.primary_email,
          },
        ],
      });
      notify(`DSC renewal reminder queued for ${c.name}.`);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">DSC Status Tracker</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Monitor Class-3 Digital Signature Certificate expiries for directors and partners
          </p>
        </div>
        <button
          onClick={() =>
            exportToExcel(
              rows.map((r) => ({
                Name: r.name,
                DIN: r.din,
                PAN: r.pan,
                DSCExpiry: r.dsc_expiry,
                Status: r.dscState,
                DaysRemaining: r.daysLeft ?? 'N/A',
              })),
              'easyfirms-dsc-status'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg"
        >
          <Download className="w-3.5 h-3.5" /> Export Report
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => setBucket(bucket === 'expired' ? 'all' : 'expired')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            bucket === 'expired' ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="text-xs text-slate-500">Expired DSCs</div>
          <div className="text-2xl font-bold font-mono-tabular text-red-600 mt-1">{counts.expired}</div>
        </button>
        <button
          onClick={() => setBucket(bucket === 'expiring' ? 'all' : 'expiring')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            bucket === 'expiring' ? 'border-amber-500 ring-1 ring-amber-500' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="text-xs text-slate-500">Expiring Within 30 Days</div>
          <div className="text-2xl font-bold font-mono-tabular text-amber-600 mt-1">{counts.expiring}</div>
        </button>
        <button
          onClick={() => setBucket(bucket === 'active' ? 'all' : 'active')}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            bucket === 'active' ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="text-xs text-slate-500">Valid & Active DSCs</div>
          <div className="text-2xl font-bold font-mono-tabular text-emerald-600 mt-1">{counts.active}</div>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Checking DSC expiries..." />
        ) : rows.length === 0 ? (
          <EmptyState icon={KeyRound} title="No DSC records match filter" description="Switch filters or set DSC expiry dates on contact persons." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Contact Person</th>
                  <th className="px-4 py-3 font-semibold">PAN / DIN</th>
                  <th className="px-4 py-3 font-semibold">DSC Expiry</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.primary_mobile || c.primary_email || 'No contact info'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {c.pan || '-'} · {c.din || 'No DIN'}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {c.dsc_expiry ? formatDateDisplay(c.dsc_expiry) : 'Not recorded'}
                      {c.daysLeft !== null && (
                        <div className="text-[11px] text-slate-500">
                          {c.daysLeft < 0 ? `${Math.abs(c.daysLeft)}d overdue` : `${c.daysLeft}d left`}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={c.dscState === 'Expiring Soon' ? 'Pending' : c.dscState} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => {
                            setRenewModal(c);
                            setNewExpiry(c.dsc_expiry || '');
                          }}
                          className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Update Expiry
                        </button>
                        <button
                          onClick={() => sendReminder(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                        >
                          <Send className="w-3 h-3" /> Remind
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

      <Modal open={Boolean(renewModal)} onClose={() => setRenewModal(null)} title={`Renew DSC · ${renewModal?.name || ''}`}>
        <form onSubmit={saveRenewal} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">New DSC Expiry Date</label>
            <input
              type="date"
              required
              value={newExpiry}
              onChange={(e) => setNewExpiry(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRenewModal(null)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">Save Expiry</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ContactBulkEditPage() {
  const { notify } = useToast();
  const [rows, setRows] = useState<any[]>([]);
  const [dirty, setDirty] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get('/contacts?active=1')
      .then((data) => {
        setRows(data);
        setDirty({});
      })
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const updateCell = (id: string, field: string, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
    setDirty((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }));
  };

  const saveAll = async () => {
    const entries = Object.entries(dirty);
    if (entries.length === 0) return notify('No changes to save.', 'info');
    setSaving(true);
    try {
      for (const [id, patch] of entries) {
        await api.put(`/contacts/${id}`, {
          primaryEmail: patch.primary_email,
          primaryMobile: patch.primary_mobile,
          whatsapp: patch.whatsapp,
          pan: patch.pan,
          din: patch.din,
          dscExpiry: patch.dsc_expiry,
        });
      }
      notify(`Updated ${entries.length} contact record(s).`);
      load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Bulk Edit Contacts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Update emails, WhatsApp numbers, PAN, DIN, and DSC expiry dates inline
          </p>
        </div>
        <button
          onClick={saveAll}
          disabled={saving}
          className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
        >
          {saving ? 'Saving...' : `Save Changes (${Object.keys(dirty).length})`}
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Mobile</th>
                <th className="px-3 py-2.5">WhatsApp</th>
                <th className="px-3 py-2.5">PAN</th>
                <th className="px-3 py-2.5">DIN</th>
                <th className="px-3 py-2.5">DSC Expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{r.name}</td>
                  <td className="px-3 py-2">
                    <input
                      value={r.primary_email || ''}
                      onChange={(e) => updateCell(r.id, 'primary_email', e.target.value)}
                      className="w-44 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={r.primary_mobile || ''}
                      onChange={(e) => updateCell(r.id, 'primary_mobile', e.target.value)}
                      className="w-32 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={r.whatsapp || ''}
                      onChange={(e) => updateCell(r.id, 'whatsapp', e.target.value)}
                      className="w-32 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={r.pan || ''}
                      onChange={(e) => updateCell(r.id, 'pan', e.target.value.toUpperCase())}
                      className="w-28 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular uppercase"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={r.din || ''}
                      onChange={(e) => updateCell(r.id, 'din', e.target.value)}
                      className="w-24 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="date"
                      value={r.dsc_expiry || ''}
                      onChange={(e) => updateCell(r.id, 'dsc_expiry', e.target.value)}
                      className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular"
                    />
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

export function ContactImportPage({ sheetsMode = false }: { sheetsMode?: boolean }) {
  const { notify } = useToast();
  const [previewRows, setPreviewRows] = useState<any[]>([]);
  const [importing, setImporting] = useState(false);

  const downloadTemplate = () => {
    exportToExcel(
      [
        {
          Name: 'Ananya Kulkarni',
          Designation: 'Director',
          Email: 'ananya@example.in',
          Mobile: '9820112233',
          WhatsApp: '9820112233',
          PAN: 'ABCPK1234F',
          DIN: '08441234',
          DSCExpiry: '2027-03-31',
        },
      ],
      'easyfirms-contacts-template',
      'Contacts'
    );
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xls') && !lower.endsWith('.xlsx')) {
        notify('Legacy .xls format is not supported for security. Please save as .xlsx or .csv.', 'error');
        return;
      }
      let matrix: unknown[][] = [];
      if (lower.endsWith('.csv')) {
        matrix = parseBoundedCsv(await file.text());
      } else {
        matrix = await readSheet(file);
      }
      if (matrix.length < 2) {
        setPreviewRows([]);
        notify('Uploaded sheet has no data rows.', 'error');
        return;
      }
      const headers = matrix[0].map((c, idx) => String(c ?? '').trim() || `Column_${idx + 1}`);
      const rows: Record<string, any>[] = [];
      for (let r = 1; r < Math.min(matrix.length, 5001); r++) {
        const vals = matrix[r];
        if (!vals || vals.every((v) => v === null || v === undefined || String(v).trim() === '')) continue;
        const obj: Record<string, any> = {};
        for (let c = 0; c < headers.length; c++) {
          const key = headers[c];
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
          obj[key] = vals[c] ?? '';
        }
        rows.push(obj);
      }
      setPreviewRows(
        rows.map((r, i) => ({
          rowIndex: i + 2,
          name: String(r.Name || r['Full Name'] || '').trim(),
          designation: String(r.Designation || 'Director').trim(),
          primaryEmail: String(r.Email || '').trim(),
          primaryMobile: String(r.Mobile || '').trim(),
          whatsapp: String(r.WhatsApp || r.Mobile || '').trim(),
          pan: String(r.PAN || '').trim().toUpperCase(),
          din: String(r.DIN || '').trim(),
          dscExpiry: String(r.DSCExpiry || '').trim(),
          valid: Boolean(String(r.Name || r['Full Name'] || '').trim()),
        }))
      );
    } catch (err: any) {
      notify(err?.message || 'Unable to parse spreadsheet file', 'error');
    }
  };

  const commit = async () => {
    const valid = previewRows.filter((r) => r.valid);
    if (valid.length === 0) return;
    setImporting(true);
    try {
      for (const r of valid) {
        await api.post('/contacts', r);
      }
      notify(`Imported ${valid.length} contact(s).`);
      setPreviewRows([]);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          {sheetsMode ? 'Import Contact Persons (Google Sheets / New Flow)' : 'Import Contact Persons'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Download the structured template, validate rows in preview, and import contacts cleanly
        </p>
      </div>

      {sheetsMode && (
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 text-xs flex items-start gap-3">
          <FileSpreadsheet className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">Google Sheets Sync Instructions</div>
            <p className="text-slate-600 dark:text-slate-300 mt-1">
              Connect Google Sheets in Account → Integrations or export your sheet as .xlsx/.csv and upload below for instant row validation.
            </p>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={downloadTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> Download Excel Template
          </button>
          <label className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Upload CSV / XLSX
            <input type="file" accept=".csv,.xlsx" onChange={handleFile} className="hidden" />
          </label>
        </div>

        {previewRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span>
                Previewing <strong>{previewRows.length}</strong> row(s) ({previewRows.filter((r) => r.valid).length} valid)
              </span>
              <button
                onClick={commit}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> {importing ? 'Importing...' : 'Commit Import'}
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Mobile</th>
                    <th className="px-3 py-2">PAN / DIN</th>
                    <th className="px-3 py-2">Valid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewRows.map((r) => (
                    <tr key={r.rowIndex}>
                      <td className="px-3 py-2 font-mono-tabular">{r.rowIndex}</td>
                      <td className="px-3 py-2 font-medium">{r.name || '(missing)'}</td>
                      <td className="px-3 py-2">{r.primaryEmail}</td>
                      <td className="px-3 py-2 font-mono-tabular">{r.primaryMobile}</td>
                      <td className="px-3 py-2 font-mono-tabular">{r.pan} {r.din}</td>
                      <td className="px-3 py-2">{r.valid ? 'Ready' : 'Invalid'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
