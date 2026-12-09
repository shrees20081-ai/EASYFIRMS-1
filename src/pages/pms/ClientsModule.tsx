import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Mail,
  Plus,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, exportToExcel, formatDateDisplay, formatINR } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, LoadingSpinner, Modal, StatusText, TableSkeleton, useToast } from '../../components/ui/SharedUI';
import { DocumentPreviewModal } from './DocumentsModule';

const CLIENT_TYPES = [
  'Individual',
  'HUF',
  'Proprietorship',
  'Partnership Firm',
  'Limited Liability Partnership',
  'Private Limited Company',
  'Public Limited Company',
  'Trust / Society / AOP',
];

export function ClientFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const isEdit = Boolean(id);

  const [tab, setTab] = useState<'basic' | 'tasks' | 'users' | 'contacts' | 'groups' | 'custom' | 'logins' | 'files'>('basic');
  const [taskTypes, setTaskTypes] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [customFields, setCustomFields] = useState<any[]>([]);
  const [clientFiles, setClientFiles] = useState<any[]>([]);
  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [revealedLogins, setRevealedLogins] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    gstApplicable: false,
    fileNo: '',
    clientType: 'Private Limited Company',
    name: '',
    tradeName: '',
    dobInc: '',
    pan: '',
    tan: '',
    gstin: '',
    gstRegType: 'Regular',
    qrmpPreference: 'Monthly',
    email: '',
    mobile: '',
    registeredAddress: '',
    notes: '',
    applicableTasks: [] as string[],
    workingUser: '',
    otherUsers: [] as string[],
    linkedContacts: [] as Array<{ contactId: string; designation: string; isPrimary: boolean }>,
    groupIds: [] as string[],
    customValues: {} as Record<string, string>,
    logins: {
      gstUsername: '',
      gstPassword: '',
      ewayUsername: '',
      ewayPassword: '',
      itPassword: '',
      tracesUsername: '',
      tracesPassword: '',
      mcaV2User: '',
      mcaV2Pass: '',
      mcaV3User: '',
      mcaV3Pass: '',
    },
  });

  useEffect(() => {
    Promise.all([
      api.get('/tasks/types'),
      api.get('/users'),
      api.get('/contacts'),
      api.get('/settings'),
    ])
      .then(([tts, usrs, cps, st]) => {
        setTaskTypes(tts);
        setUsers(usrs);
        setContacts(cps);
        setGroups(st.groups || []);
        setCustomFields((st.customFields || []).filter((f: any) => f.used_on === 'Clients'));
      })
      .catch((err) => notify(err?.message || 'Failed to load client options', 'error'));

    if (id) {
      api
        .get(`/clients/${id}`)
        .then((c) => {
          setClientFiles(c.files || []);
          setForm((prev) => ({
            ...prev,
            gstApplicable: Boolean(c.gst_applicable),
            fileNo: c.file_no || '',
            clientType: c.client_type || 'Private Limited Company',
            name: c.name || '',
            tradeName: c.trade_name || '',
            dobInc: c.dob_inc || '',
            pan: c.pan || '',
            tan: c.tan || '',
            gstin: c.gstin || '',
            gstRegType: c.gst_reg_type || 'Regular',
            qrmpPreference: c.qrmp_preference || 'Monthly',
            email: c.email || '',
            mobile: c.mobile || '',
            registeredAddress: c.registered_address || '',
            notes: c.notes || '',
            applicableTasks: c.applicableTasks || [],
            workingUser: c.defaultUsers?.workingUser || '',
            otherUsers: c.defaultUsers?.otherUsers || [],
            linkedContacts: (c.contacts || []).map((ct: any) => ({
              contactId: ct.id,
              designation: ct.link_designation || ct.designation || '',
              isPrimary: Boolean(ct.is_primary),
            })),
            groupIds: (c.groups || []).map((g: any) => g.id),
            customValues: c.customValues || {},
          }));
        })
        .catch((err) => notify(err?.message || 'Failed to load client details', 'error'));
    }
  }, [id]);

  const handleSave = async () => {
    if (!form.name || !form.fileNo) return notify('Client Name and File No. are required', 'error');
    setSaving(true);
    try {
      const loginsPayload: Record<string, string> = {};
      for (const [k, v] of Object.entries(form.logins)) {
        if (v.trim()) loginsPayload[k] = v.trim();
      }
      const payload = {
        ...form,
        defaultUsers: { workingUser: form.workingUser, otherUsers: form.otherUsers },
        contacts: form.linkedContacts,
        logins: Object.keys(loginsPayload).length > 0 ? loginsPayload : undefined,
      };
      if (isEdit) {
        await api.put(`/clients/${id}`, payload);
        notify('Client updated');
      } else {
        await api.post('/clients', payload);
        notify('Client created');
      }
      navigate('/pms/clients/list');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const revealCredentials = async () => {
    if (!id) return;
    try {
      const dec = await api.post(`/clients/${id}/reveal-logins`);
      setRevealedLogins(dec);
      setForm((prev) => ({ ...prev, logins: { ...prev.logins, ...dec } }));
      notify('Credentials decrypted (access audited)');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Permission denied', 'error');
    }
  };

  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: 'basic', label: 'Basic' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'users', label: 'Users' },
    { id: 'contacts', label: 'Contacts' },
    { id: 'groups', label: 'Groups' },
    { id: 'custom', label: 'Custom' },
    { id: 'logins', label: 'Logins' },
    { id: 'files', label: 'Files' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{isEdit ? `Edit Client · ${form.name}` : 'Add Client'}</h1>
          <p className="text-xs text-slate-500">Complete statutory registration, GST/QRMP profile, contacts, encrypted logins, and client documents.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/pms/clients/list" className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
            Cancel
          </Link>
          <button
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
          >
            {saving ? 'Saving...' : 'Save Client'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 px-4 gap-6 text-xs font-medium">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`py-3 border-b-2 whitespace-nowrap transition-colors ${
                tab === t.id ? 'border-blue-600 text-blue-700 dark:text-blue-400 font-semibold' : 'border-transparent text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 text-xs">
          {tab === 'basic' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-semibold text-sm">GST Applicable</div>
                  <div className="text-slate-500">Turns on GSTIN, QRMP preference, and automated GST compliance task eligibility.</div>
                </div>
                <input
                  type="checkbox"
                  checked={form.gstApplicable}
                  onChange={(e) => setForm({ ...form, gstApplicable: e.target.checked })}
                  className="w-5 h-5 accent-blue-700"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium mb-1">File No. *</label>
                  <input value={form.fileNo} onChange={(e) => setForm({ ...form, fileNo: e.target.value })} placeholder="e.g., 101" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Type of Client *</label>
                  <select value={form.clientType} onChange={(e) => setForm({ ...form, clientType: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                    {CLIENT_TYPES.map((ct) => (
                      <option key={ct} value={ct} className="text-slate-900">{ct}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Client Name *</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Legal Entity Name" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Trade Name</label>
                  <input value={form.tradeName} onChange={(e) => setForm({ ...form, tradeName: e.target.value })} placeholder="Business Trade Name" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
                </div>
                <div>
                  <label className="block font-medium mb-1">PAN (10 chars)</label>
                  <input value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="AAAAA0000A" maxLength={10} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">TAN</label>
                  <input value={form.tan} onChange={(e) => setForm({ ...form, tan: e.target.value.toUpperCase() })} placeholder="AAAA00000A" maxLength={10} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Date of Birth / Incorporation</label>
                  <input type="date" value={form.dobInc} onChange={(e) => setForm({ ...form, dobInc: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Email & Mobile</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
                    <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="Mobile" className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
                  </div>
                </div>
              </div>

              {form.gstApplicable && (
                <div className="grid sm:grid-cols-3 gap-4 p-4 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900">
                  <div>
                    <label className="block font-medium mb-1">GSTIN (15 chars)</label>
                    <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="27AABCS1234D1Z5" maxLength={15} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular" />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Registration Type</label>
                    <select value={form.gstRegType} onChange={(e) => setForm({ ...form, gstRegType: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
                      <option>Regular</option>
                      <option>Composition</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">QRMP Preference</label>
                    <select value={form.qrmpPreference} onChange={(e) => setForm({ ...form, qrmpPreference: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
                      <option>Monthly</option>
                      <option>Quarterly</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-medium mb-1">Registered Address</label>
                <textarea rows={2} value={form.registeredAddress} onChange={(e) => setForm({ ...form, registeredAddress: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
            </div>
          )}

          {tab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-slate-600 dark:text-slate-300">Tick the statutory task types applicable to this client.</p>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, applicableTasks: taskTypes.map((t) => t.name) })}
                  className="text-blue-600 font-semibold hover:underline"
                >
                  Select All
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {taskTypes.map((tt) => (
                  <label key={tt.id} className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.applicableTasks.includes(tt.name)}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          applicableTasks: e.target.checked
                            ? [...prev.applicableTasks, tt.name]
                            : prev.applicableTasks.filter((n) => n !== tt.name),
                        }))
                      }
                    />
                    <span className="truncate">{tt.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <label className="block font-medium mb-1.5">Default Working User</label>
                <select value={form.workingUser} onChange={(e) => setForm({ ...form, workingUser: e.target.value })} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
                  <option value="">Fall back to firm defaults</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id} className="text-slate-900">{u.full_name} ({u.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1.5">Other Assigned Users</label>
                <div className="space-y-1.5">
                  {users.map((u) => (
                    <label key={u.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.otherUsers.includes(u.id)}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            otherUsers: e.target.checked ? [...prev.otherUsers, u.id] : prev.otherUsers.filter((x) => x !== u.id),
                          }))
                        }
                      />
                      <span>{u.full_name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'contacts' && (
            <div className="space-y-4">
              <p className="text-slate-500">Select contact persons linked to this client.</p>
              <div className="space-y-2">
                {contacts.map((cp) => {
                  const linked = form.linkedContacts.find((lc) => lc.contactId === cp.id);
                  return (
                    <div key={cp.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(linked)}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              linkedContacts: e.target.checked
                                ? [...prev.linkedContacts, { contactId: cp.id, designation: cp.designation || 'Director', isPrimary: prev.linkedContacts.length === 0 }]
                                : prev.linkedContacts.filter((x) => x.contactId !== cp.id),
                            }))
                          }
                        />
                        <span className="font-semibold">{cp.name}</span>
                        <span className="text-slate-500">{cp.primary_email} · {cp.primary_mobile}</span>
                      </label>
                      {linked && (
                        <label className="flex items-center gap-1.5 text-blue-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={linked.isPrimary}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                linkedContacts: prev.linkedContacts.map((x) =>
                                  x.contactId === cp.id ? { ...x, isPrimary: e.target.checked } : { ...x, isPrimary: false }
                                ),
                              }))
                            }
                          />
                          Primary Contact
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'groups' && (
            <div className="space-y-3">
              <p className="text-slate-500">Assign client groups for bulk messaging and fee packages.</p>
              {groups.map((g) => (
                <label key={g.id} className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.groupIds.includes(g.id)}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        groupIds: e.target.checked ? [...prev.groupIds, g.id] : prev.groupIds.filter((x) => x !== g.id),
                      }))
                    }
                  />
                  <div>
                    <div className="font-semibold">{g.name}</div>
                    <div className="text-slate-500">{g.description}</div>
                  </div>
                </label>
              ))}
            </div>
          )}

          {tab === 'custom' && (
            <div className="space-y-3">
              {customFields.length === 0 ? (
                <p className="text-slate-500">No custom fields defined for Clients. Add custom fields in Settings → Custom Fields.</p>
              ) : (
                customFields.map((cf) => (
                  <div key={cf.id}>
                    <label className="block font-medium mb-1">{cf.name}</label>
                    <input
                      value={form.customValues[cf.name] || ''}
                      onChange={(e) => setForm({ ...form, customValues: { ...form.customValues, [cf.name]: e.target.value } })}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'logins' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-slate-500">Portal credentials are encrypted at rest with AES-256-GCM and masked by default.</p>
                {isEdit && !revealedLogins && (
                  <button type="button" onClick={revealCredentials} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold text-blue-700">
                    <Eye className="w-3.5 h-3.5" /> Reveal Saved Passwords
                  </button>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {[
                  ['gstUsername', 'GST Username'],
                  ['gstPassword', 'GST Password'],
                  ['ewayUsername', 'E-Way Bill Username'],
                  ['ewayPassword', 'E-Way Bill Password'],
                  ['itPassword', 'IT Portal Password'],
                  ['tracesUsername', 'TRACES Username'],
                  ['tracesPassword', 'TRACES Password'],
                  ['mcaV3User', 'MCA V3 Username'],
                  ['mcaV3Pass', 'MCA V3 Password'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label className="block font-medium mb-1">{label}</label>
                    <input
                      type={key.toLowerCase().includes('pass') && !revealedLogins ? 'password' : 'text'}
                      value={(form.logins as any)[key] || ''}
                      onChange={(e) => setForm({ ...form, logins: { ...form.logins, [key]: e.target.value } })}
                      placeholder={isEdit && !revealedLogins ? '•••••••• (encrypted)' : `Enter ${label}`}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'files' && (
            <div className="space-y-3">
              {!isEdit ? (
                <p className="text-slate-500">Save the client first to upload private documents to the client document vault.</p>
              ) : (
                <>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const fd = new FormData();
                        fd.append('file', f);
                        fd.append('clientId', id!);
                        await api.upload('/files/upload', fd);
                        notify('File uploaded');
                        const updated = await api.get(`/clients/${id}`);
                        setClientFiles(updated.files || []);
                      } catch (err: any) {
                        notify(err?.message || 'File upload failed', 'error');
                      }
                    }}
                  />
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {clientFiles.map((f) => (
                      <div key={f.id} className="py-2 flex items-center justify-between gap-2">
                        <span>{f.file_name} ({f.storage_provider})</span>
                        <div className="inline-flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-blue-600 hover:underline"
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) => notify(err.message, 'error'))}
                            className="text-blue-600 hover:underline"
                          >
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <DocumentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

export function ClientListPage() {
  const { notify } = useToast();
  const navigate = useNavigate();
  const [clients, setClients] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'1' | '0'>('1');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const rows = await api.get(`/clients?active=${activeTab}&search=${encodeURIComponent(search)}`);
      setClients(rows);
    } catch (err: any) {
      notify(err?.message || 'Failed to load clients', 'error');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, [activeTab]);

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Clients</h1>
          <p className="text-xs text-slate-500">{clients.length} client(s) · Registrations, GST/QRMP status & logins</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/pms/clients/bulk-edit" className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            Bulk Edit
          </Link>
          <Link to="/pms/clients/import" className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            Import
          </Link>
          <button
            onClick={() =>
              exportToExcel(
                clients.map((c) => ({
                  FileNo: c.file_no,
                  Name: c.name,
                  TradeName: c.trade_name,
                  Type: c.client_type,
                  PAN: c.pan,
                  GSTIN: c.gstin,
                  QRMP: c.qrmp_preference,
                  Email: c.email,
                  Mobile: c.mobile,
                })),
                'easyfirms-clients.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <Link to="/pms/clients/add" className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg">
            <Plus className="w-3.5 h-3.5" /> Add Client
          </Link>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          <button onClick={() => setActiveTab('1')} className={`px-3 py-1.5 text-xs font-medium rounded-lg ${activeTab === '1' ? 'bg-blue-700 text-white' : 'text-slate-600'}`}>
            Active
          </button>
          <button onClick={() => setActiveTab('0')} className={`px-3 py-1.5 text-xs font-medium rounded-lg ${activeTab === '0' ? 'bg-blue-700 text-white' : 'text-slate-600'}`}>
            Inactive
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search Name, File No, PAN, GSTIN..."
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent w-64"
          />
          <button onClick={load} className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
            Search
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : clients.length === 0 ? (
          <EmptyState icon={Users} title="No clients yet" description="Add your first client or bulk import from Excel." actionLabel="+ Add Client" onAction={() => navigate('/pms/clients/add')} />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">FILE NO</th>
                <th className="px-4 py-3 text-left">CLIENT</th>
                <th className="px-4 py-3 text-left">PAN / GSTIN</th>
                <th className="px-4 py-3 text-left">GST / QRMP</th>
                <th className="px-4 py-3 text-left">TYPE OF CLIENT</th>
                <th className="px-4 py-3 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {clients.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono-tabular font-semibold">{c.file_no}</td>
                  <td className="px-4 py-3">
                    <Link to={`/pms/clients/${c.id}`} className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                      {c.name}
                    </Link>
                    {c.trade_name && <div className="text-[11px] text-slate-500">{c.trade_name}</div>}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular">
                    <div>{c.pan || '-'}</div>
                    <div className="text-[11px] text-slate-500">{c.gstin || '-'}</div>
                  </td>
                  <td className="px-4 py-3">{c.gst_applicable ? `Yes · ${c.qrmp_preference}` : 'No'}</td>
                  <td className="px-4 py-3">{c.client_type}</td>
                  <td className="px-4 py-3 text-right space-x-2.5">
                    <Link to={`/pms/clients/${c.id}/edit`} className="text-blue-600 hover:underline">
                      Edit
                    </Link>
                    <button
                      onClick={async () => {
                        try {
                          await api.put(`/clients/${c.id}`, { is_active: activeTab === '1' ? 0 : 1 });
                          notify(activeTab === '1' ? 'Marked inactive' : 'Reactivated');
                          load();
                        } catch (err: any) {
                          notify(err?.message || 'Action failed', 'error');
                        }
                      }}
                      className="text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      {activeTab === '1' ? 'Deactivate' : 'Reactivate'}
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await api.del(`/clients/${c.id}`);
                          notify('Client deleted');
                          load();
                        } catch (err: any) {
                          notify(err?.message || 'Delete failed', 'error');
                        }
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
    </div>
  );
}

export function ClientProfilePage() {
  const { id } = useParams();
  const { notify } = useToast();
  const [client, setClient] = useState<any>(null);
  const [revealed, setRevealed] = useState<Record<string, string> | null>(null);
  const [previewFile, setPreviewFile] = useState<any | null>(null);

  useEffect(() => {
    if (id) api.get(`/clients/${id}`).then(setClient).catch((err) => notify(err.message, 'error'));
  }, [id]);

  if (!client) return <LoadingSpinner label="Loading client profile..." />;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div>
          <div className="text-xs font-mono-tabular text-blue-700 font-semibold">File #{client.file_no} · {client.client_type}</div>
          <h1 className="font-display text-2xl font-bold mt-0.5">{client.name}</h1>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            PAN: {client.pan || 'N/A'} · GSTIN: {client.gstin || 'N/A'} · QRMP: {client.qrmp_preference}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={async () => {
              try {
                const res = await api.post(`/clients/${client.id}/send-portal-notice`, {});
                if (res.sandbox) {
                  notify(`Sandbox Preview: portal notice generated for ${res.toEmail}.`);
                } else {
                  notify(`Portal readiness email sent to ${res.toEmail} via ${res.provider || 'Brevo'}.`);
                }
              } catch (err: any) {
                notify(err?.message || 'Unable to send portal notice email', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5 text-blue-600" /> Email Portal Notice
          </button>
          <Link to={`/pms/clients/${client.id}/edit`} className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            Edit Client
          </Link>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* Masked / Audited Credentials */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600" /> Encrypted Portal Logins
            </h3>
            <button
              onClick={async () => {
                try {
                  const res = await api.post(`/clients/${client.id}/reveal-logins`);
                  setRevealed(res);
                  notify('Credentials revealed (audited)');
                } catch (err: any) {
                  notify(err?.message || 'Permission denied', 'error');
                }
              }}
              className="text-xs text-blue-600 font-semibold hover:underline"
            >
              {revealed ? 'Decrypted' : 'Reveal Passwords'}
            </button>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {Object.keys(revealed || client.maskedLogins || {}).length === 0 ? (
              <div className="text-slate-500">No credentials saved.</div>
            ) : (
              Object.entries(revealed || client.maskedLogins || {}).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-slate-50 dark:border-slate-800">
                  <span className="text-slate-500">{k}</span>
                  <span className="font-mono-tabular font-medium">{String(v)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Client Tasks */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold pb-3 border-b border-slate-100 dark:border-slate-800">
            Tasks ({client.tasks?.length || 0})
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-56 overflow-y-auto">
            {(client.tasks || []).map((t: any) => (
              <div key={t.id} className="py-2 flex items-center justify-between">
                <div>
                  <div className="font-semibold">{t.title}</div>
                  <div className="text-slate-500 font-mono-tabular">{t.period} · Due {formatDateDisplay(t.due_date)}</div>
                </div>
                <StatusText status={t.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Payments */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold pb-3 border-b border-slate-100 dark:border-slate-800">
            Receipts & Payments ({client.payments?.length || 0})
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {(client.payments || []).map((p: any) => (
              <div key={p.id} className="py-2 flex items-center justify-between">
                <span>{p.tx_date} · {p.type}</span>
                <span className="font-mono-tabular font-semibold">{formatINR(p.amount)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Contacts & Files */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold pb-3 border-b border-slate-100 dark:border-slate-800">
            Contact Persons & Files
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {(client.contacts || []).map((c: any) => (
              <div key={c.id} className="flex justify-between">
                <span className="font-medium">{c.name} ({c.link_designation})</span>
                <span className="text-slate-500">{c.primary_mobile}</span>
              </div>
            ))}
            {(client.files || []).map((f: any) => (
              <div key={f.id} className="flex justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="truncate">{f.file_name}</span>
                <div className="inline-flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewFile(f)}
                    className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-blue-600 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) => notify(err.message, 'error'))}
                    className="text-blue-600 hover:underline"
                  >
                    Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <DocumentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

export function ClientImportPage({ sheetsMode = false }: { sheetsMode?: boolean }) {
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<{ total: number; validCount: number; rows: any[] } | null>(null);
  const [importing, setImporting] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.upload('/clients/import/preview', fd);
      setPreview(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid file', 'error');
    }
  };

  const commit = async () => {
    if (!preview) return;
    setImporting(true);
    try {
      const res = await api.post('/clients/import/commit', { rows: preview.rows });
      notify(`Imported ${res.imported} clients`);
      navigate('/pms/clients/list');
    } catch (err: any) {
      notify(err?.message || 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  if (sheetsMode) {
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <h1 className="font-display text-2xl font-bold">Import Clients from Google Sheets</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2 font-semibold text-center">
            <div className="py-2 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700">1. Get the sheet</div>
            <div className="py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">2. Validate</div>
            <div className="py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">3. Import</div>
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            Google Sheets API keys are managed centrally by Platform Super Admin, or you can use Excel (.xlsx) import right now.
          </p>
          <div className="flex gap-3">
            {isSuperAdmin && (
              <Link to="/account/integrations" className="px-4 py-2 bg-blue-700 text-white font-semibold rounded-lg">
                Configure Google Account
              </Link>
            )}
            <Link to="/pms/clients/import" className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium">
              Use Excel (.xlsx) Import
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Import Clients</h1>
          <p className="text-xs text-slate-500">Download the Excel template, fill client details, validate PAN/GSTIN, and import.</p>
        </div>
        <button
          type="button"
          onClick={() => downloadAuthenticatedFile('/clients/import/template', 'easyfirms-clients-template.xlsx').catch((err) => notify(err.message, 'error'))}
          className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-xs font-semibold"
        >
          <Download className="w-3.5 h-3.5" /> Download template (.xlsx)
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center">
        <Upload className="w-7 h-7 text-blue-600 mx-auto mb-2" />
        <div className="text-sm font-semibold">Upload a CSV or Excel (.xlsx) file</div>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="mt-4 text-xs" />
      </div>

      {preview && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold">
              Preview: {preview.validCount} valid of {preview.total} row(s)
            </div>
            <button
              disabled={importing || preview.validCount === 0}
              onClick={commit}
              className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
            >
              {importing ? 'Importing...' : `Import ${preview.validCount} Valid Rows`}
            </button>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">ROW</th>
                <th className="px-3 py-2 text-left">FILE NO</th>
                <th className="px-3 py-2 text-left">CLIENT NAME</th>
                <th className="px-3 py-2 text-left">PAN / GSTIN</th>
                <th className="px-3 py-2 text-left">VALIDATION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {preview.rows.map((r) => (
                <tr key={r.rowIndex}>
                  <td className="px-3 py-2 font-mono-tabular">{r.rowIndex}</td>
                  <td className="px-3 py-2 font-mono-tabular">{r.fileNo}</td>
                  <td className="px-3 py-2 font-medium">{r.name}</td>
                  <td className="px-3 py-2 font-mono-tabular">{r.pan} / {r.gstin}</td>
                  <td className="px-3 py-2">
                    {r.valid ? (
                      <span className="text-emerald-600 font-medium">Valid</span>
                    ) : (
                      <span className="text-red-600">{r.errors.join(', ')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ClientBulkEditPage() {
  const { notify } = useToast();
  const [clients, setClients] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/clients').then(setClients).catch((err) => notify(err.message, 'error'));
  }, []);

  const updateRow = (id: string, field: string, value: string) => {
    setClients((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Bulk Edit Clients</h1>
          <p className="text-xs text-slate-500">Edit File No, PAN, GSTIN, QRMP Preference, Email, and Mobile inline.</p>
        </div>
        <button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await api.post('/clients/bulk-edit', { updates: clients });
              notify('Bulk edits saved');
            } catch (err: any) {
              notify(err?.message || 'Bulk edit failed', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg"
        >
          {saving ? 'Saving...' : 'Save All Changes'}
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="px-3 py-3 text-left">CLIENT NAME</th>
              <th className="px-3 py-3 text-left">FILE NO</th>
              <th className="px-3 py-3 text-left">PAN</th>
              <th className="px-3 py-3 text-left">GSTIN</th>
              <th className="px-3 py-3 text-left">QRMP</th>
              <th className="px-3 py-3 text-left">EMAIL</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2 font-semibold">{c.name}</td>
                <td className="px-3 py-2">
                  <input value={c.file_no} onChange={(e) => updateRow(c.id, 'file_no', e.target.value)} className="w-20 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular" />
                </td>
                <td className="px-3 py-2">
                  <input value={c.pan || ''} onChange={(e) => updateRow(c.id, 'pan', e.target.value.toUpperCase())} className="w-28 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular" />
                </td>
                <td className="px-3 py-2">
                  <input value={c.gstin || ''} onChange={(e) => updateRow(c.id, 'gstin', e.target.value.toUpperCase())} className="w-36 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent font-mono-tabular" />
                </td>
                <td className="px-3 py-2">
                  <select value={c.qrmp_preference} onChange={(e) => updateRow(c.id, 'qrmp_preference', e.target.value)} className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent">
                    <option className="text-slate-900">Monthly</option>
                    <option className="text-slate-900">Quarterly</option>
                  </select>
                </td>
                <td className="px-3 py-2">
                  <input value={c.email || ''} onChange={(e) => updateRow(c.id, 'email', e.target.value)} className="w-44 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-transparent" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ClientQrmpPage() {
  const { notify } = useToast();
  const [clients, setClients] = useState<any[]>([]);
  const [quarter, setQuarter] = useState('Oct 26 to Dec 26');
  const [freqFilter, setFreqFilter] = useState('All');

  const load = () =>
    api
      .get('/clients')
      .then((rows) => setClients(rows.filter((c: any) => c.gst_applicable)))
      .catch((err) => notify(err.message, 'error'));
  useEffect(() => {
    load();
  }, []);

  const filtered = clients.filter((c) => freqFilter === 'All' || c.qrmp_preference === freqFilter);
  const monthlyCount = clients.filter((c) => c.qrmp_preference === 'Monthly').length;
  const quarterlyCount = clients.filter((c) => c.qrmp_preference === 'Quarterly').length;

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">QRMP Preference</h1>
          <p className="text-xs text-slate-500">GST return filing frequency per client for the selected quarter ({quarter}).</p>
        </div>
        <button
          onClick={() =>
            exportToExcel(
              filtered.map((c) => ({ FileNo: c.file_no, Client: c.name, GSTIN: c.gstin, Frequency: c.qrmp_preference, Quarter: quarter })),
              'qrmp-preference.xlsx'
            )
          }
          className="px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
        >
          Export {filtered.length} rows
        </button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Quarterly (QRMP)</div>
          <div className="font-mono-tabular text-2xl font-bold text-blue-700 mt-1">{quarterlyCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Monthly</div>
          <div className="font-mono-tabular text-2xl font-bold text-emerald-600 mt-1">{monthlyCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Quarter / Filter</div>
          <select value={freqFilter} onChange={(e) => setFreqFilter(e.target.value)} className="mt-1 w-full text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent">
            <option value="All" className="text-slate-900">All GST Clients</option>
            <option value="Monthly" className="text-slate-900">Monthly</option>
            <option value="Quarterly" className="text-slate-900">Quarterly</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">CLIENT DETAILS</th>
              <th className="px-4 py-3 text-left">GSTIN</th>
              <th className="px-4 py-3 text-left">FREQUENCY</th>
              <th className="px-4 py-3 text-left">QUARTER</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 font-semibold">{c.file_no} · {c.name}</td>
                <td className="px-4 py-2.5 font-mono-tabular">{c.gstin || '-'}</td>
                <td className="px-4 py-2.5">
                  <select
                    value={c.qrmp_preference}
                    onChange={async (e) => {
                      try {
                        await api.put(`/clients/${c.id}`, { qrmpPreference: e.target.value });
                        notify(`Updated ${c.name} to ${e.target.value}`);
                        load();
                      } catch (err: any) {
                        notify(err?.message || 'Update failed', 'error');
                      }
                    }}
                    className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                  >
                    <option className="text-slate-900">Monthly</option>
                    <option className="text-slate-900">Quarterly</option>
                  </select>
                </td>
                <td className="px-4 py-2.5 text-slate-500">{quarter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ClientPortalLogPage() {
  const { notify } = useToast();
  const [files, setFiles] = useState<any[]>([]);
  useEffect(() => {
    api
      .get('/files')
      .then((rows) => setFiles(rows.filter((f: any) => !f.hide_from_client)))
      .catch((err) => notify(err.message, 'error'));
  }, []);
  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div>
        <h1 className="font-display text-2xl font-bold">Client Portal Activity Log</h1>
        <p className="text-xs text-slate-500">Files shared with or uploaded through client portal workflows.</p>
      </div>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {files.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="No portal uploads yet" description="Files marked visible to clients appear here." />
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">FILE</th>
                <th className="px-4 py-3 text-left">CLIENT</th>
                <th className="px-4 py-3 text-left">UPLOADED ON</th>
                <th className="px-4 py-3 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {files.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-2.5 font-medium">{f.file_name}</td>
                  <td className="px-4 py-2.5">{f.client_name || 'Firm'}</td>
                  <td className="px-4 py-2.5 font-mono-tabular">{f.created_at}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) => notify(err.message, 'error'))}
                      className="text-blue-600 hover:underline"
                    >
                      Download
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
