import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, formatDateDisplay } from '../../lib/api';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';

export default function PrivacyCenterPage() {
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [savingPurpose, setSavingPurpose] = useState('');
  const [exporting, setExporting] = useState(false);

  const [reqType, setReqType] = useState<'access_review' | 'correction' | 'erasure' | 'grievance'>('access_review');
  const [reqDetails, setReqDetails] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const [nomineeName, setNomineeName] = useState('');
  const [relationship, setRelationship] = useState('Spouse');
  const [nomineeEmail, setNomineeEmail] = useState('');
  const [nomineePhone, setNomineePhone] = useState('');
  const [identityNote, setIdentityNote] = useState('');
  const [savingNominee, setSavingNominee] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/dpdp/overview');
      setData(res);
      if (res?.nominee) {
        setNomineeName(res.nominee.nominee_name || '');
        setRelationship(res.nominee.relationship || 'Spouse');
        setNomineeEmail(res.nominee.nominee_email || '');
        setNomineePhone(res.nominee.nominee_phone || '');
        setIdentityNote(res.nominee.identity_note || '');
      }
    } catch (err: any) {
      notify(err?.message || 'Unable to load Privacy & DPDP Center', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleConsent = async (purpose: string, nextGranted: boolean) => {
    setSavingPurpose(purpose);
    try {
      await api.put('/dpdp/consents', { purpose, granted: nextGranted });
      setData((prev: any) => ({
        ...prev,
        consents: (prev?.consents || []).map((c: any) =>
          c.code === purpose
            ? {
                ...c,
                granted: nextGranted,
                updatedAt: new Date().toISOString(),
                withdrawnAt: nextGranted ? '' : new Date().toISOString(),
              }
            : c
        ),
      }));
      notify(nextGranted ? 'Consent granted and logged.' : 'Consent withdrawn cleanly.');
    } catch (err: any) {
      notify(err?.message || 'Unable to update consent preference', 'error');
    } finally {
      setSavingPurpose('');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadAuthenticatedFile('/dpdp/export', 'easyfirms-dpdp-export.json');
      notify('Portable DPDP Section 11 personal data archive downloaded.');
    } catch (err: any) {
      notify(err?.message || 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reqDetails.trim().length < 10) {
      notify('Please describe your request in at least 10 characters.', 'error');
      return;
    }
    setSubmittingReq(true);
    try {
      const res = await api.post('/dpdp/requests', {
        requestType: reqType,
        details: reqDetails.trim(),
      });
      setReqDetails('');
      if (res?.status === 'Statutory Hold') {
        notify('Erasure request logged under 8-year Indian statutory tax retention hold.');
      } else {
        notify('DPDP rights request submitted to Data Protection Officer.');
      }
      await load();
    } catch (err: any) {
      notify(err?.message || 'Unable to submit DPDP request', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleSaveNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomineeName.trim() || !relationship.trim()) {
      notify('Nominee name and relationship are required.', 'error');
      return;
    }
    setSavingNominee(true);
    try {
      await api.put('/dpdp/nominee', {
        nomineeName: nomineeName.trim(),
        relationship: relationship.trim(),
        nomineeEmail: nomineeEmail.trim(),
        nomineePhone: nomineePhone.trim(),
        identityNote: identityNote.trim(),
      });
      notify('DPDP Rules 2025 Rule 14 nominee saved.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Unable to save nominee', 'error');
    } finally {
      setSavingNominee(false);
    }
  };

  const handleDeleteNominee = async () => {
    setSavingNominee(true);
    try {
      await api.del('/dpdp/nominee');
      setNomineeName('');
      setRelationship('Spouse');
      setNomineeEmail('');
      setNomineePhone('');
      setIdentityNote('');
      notify('Nominee designation removed.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Unable to remove nominee', 'error');
    } finally {
      setSavingNominee(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading DPDP Act 2023 & Rules 2025 Privacy Center..." />;
  }

  const inv = data?.inventory || {};
  const hold = data?.statutoryHold || {};
  const officer = data?.grievanceOfficer || {};
  const consents = Array.isArray(data?.consents) ? data.consents : [];
  const requests = Array.isArray(data?.requests) ? data.requests : [];

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            DPDP Act, 2023 &amp; DPDP Rules, 2025 · Notice v{data?.noticeVersion || '2025.1'}
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
            <ShieldCheck className="w-6 h-6 text-blue-700 dark:text-blue-400 shrink-0" />
            <span>Privacy &amp; Data Principal Rights Center</span>
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl">
            Manage itemized processing consents, download your portable Section 11 data archive, nominate a legal successor under Rule 14, or file a correction, erasure, or grievance request.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Preparing JSON...' : 'Download My Data (Sec 11)'}
          </button>
        </div>
      </div>

      {/* 4-Column Data Inventory Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Firm Clients Managed</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {inv.clientsCount || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Strict firm-scoped tenant isolation</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Statutory Tasks</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {inv.tasksCount || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{inv.completedTasks || 0} completed filings</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Encrypted Vault Files</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {inv.filesCount || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Private per-firm cloud storage</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Financial &amp; Ledger Docs</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {(inv.invoices || 0) + (inv.payments || 0) + (inv.booksVouchers || 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Subject to statutory tax retention</div>
        </div>
      </div>

      {/* Statutory Retention Hold Notice */}
      {hold.active && (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900 rounded-xl p-4 flex items-start gap-3 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">
              Mandatory 8-Year Indian Statutory Retention Override Active (Until {hold.holdUntil})
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{hold.reason}</p>
          </div>
        </div>
      )}

      {/* Itemized Consent Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              01. Itemized Processing Consents (DPDP Act Sec 5 &amp; Sec 6)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grant or withdraw optional consents individually at any time. Changes take immediate effect and are audit-logged.
            </p>
          </div>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {consents.map((c: any) => (
            <div key={c.code} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1 max-w-3xl">
                <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>{c.title}</span>
                  <span className="text-[11px] font-normal text-slate-500">· {c.essential ? 'Essential Contract/Legal Use' : 'Optional Consent'}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{c.description}</p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Basis: {c.legalBasis} · Retention: {c.retentionPeriod}
                  {c.updatedAt ? ` · Last updated: ${formatDateDisplay(c.updatedAt)}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {c.essential ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold whitespace-nowrap">
                    <CheckCircle2 className="w-4 h-4" /> Always Active
                  </span>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(c.granted)}
                    disabled={savingPurpose === c.code}
                    onClick={() => toggleConsent(c.code, !c.granted)}
                    className={`px-3.5 py-2 rounded-lg font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      c.granted
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {savingPurpose === c.code ? 'Updating...' : c.granted ? 'Granted · Withdraw' : 'Withdrawn · Enable'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Two-Column Split: Rights Submission + Rule 14 Nominee & Grievance Officer */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              02. Exercise Data Principal Rights &amp; Grievance Redressal (Sec 12 &amp; Sec 13)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Request personal record correction, account erasure (subject to 8-year statutory tax hold), access review, or escalate a privacy grievance.
            </p>
          </div>

          <form onSubmit={handleSubmitRequest} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Request Category *</label>
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as any)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="access_review">Sec 11 · Access &amp; Processing Summary Review</option>
                <option value="correction">Sec 12 · Correction or Update of Personal Data</option>
                <option value="erasure">Sec 12 · Right to Erasure / Account Closure</option>
                <option value="grievance">Sec 13 · Privacy Grievance Escalation</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Request Details *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={reqDetails}
                onChange={(e) => setReqDetails(e.target.value)}
                placeholder="Describe the data fields to review, correct, or erase..."
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>
            <button
              type="submit"
              disabled={submittingReq}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold rounded-lg whitespace-nowrap"
            >
              {submittingReq ? 'Submitting...' : 'Submit DPDP Request'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Your Submitted Requests ({requests.length})
            </h3>
            {requests.length === 0 ? (
              <div className="text-xs text-slate-500 py-3">No DPDP requests filed yet.</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Type</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Summary / Statutory Note</th>
                      <th className="px-3 py-2 font-semibold text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {requests.map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-medium capitalize">{String(r.request_type).replace('_', ' ')}</td>
                        <td className="px-3 py-2 whitespace-nowrap font-semibold">
                          <span
                            className={
                              r.status === 'Fulfilled'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : r.status === 'Statutory Hold'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : r.status === 'Rejected'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-blue-700 dark:text-blue-400'
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          <div>{r.details}</div>
                          {r.statutory_hold_reason && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Hold until {r.statutory_hold_until}: {r.statutory_hold_reason}
                            </div>
                          )}
                          {r.resolution_note && (
                            <div className="text-[11px] text-slate-500 mt-0.5">Note: {r.resolution_note}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-tabular whitespace-nowrap">
                          {formatDateDisplay(r.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right: Rule 14 Nominee & Grievance Officer */}
        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                03. Rule 14 Successor Nominee (Sec 14)
              </h2>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                Designate an authorized individual to exercise your Data Principal rights in the event of death or incapacity.
              </p>
            </div>

            <form onSubmit={handleSaveNominee} className="space-y-3">
              <div>
                <label className="block font-medium mb-1">Nominee Full Name *</label>
                <input
                  required
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value)}
                  placeholder="e.g. Meera Kulkarni"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Relationship *</label>
                  <select
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                  >
                    <option value="Spouse">Spouse</option>
                    <option value="Partner / Co-CA">Managing Partner / Co-CA</option>
                    <option value="Child">Child</option>
                    <option value="Parent">Parent</option>
                    <option value="Authorized Legal Representative">Legal Representative</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Nominee Phone</label>
                  <input
                    value={nomineePhone}
                    onChange={(e) => setNomineePhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Nominee Email</label>
                <input
                  type="email"
                  value={nomineeEmail}
                  onChange={(e) => setNomineeEmail(e.target.value)}
                  placeholder="nominee@firm.in"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Verification / ICAI Note (Optional)</label>
                <input
                  value={identityNote}
                  onChange={(e) => setIdentityNote(e.target.value)}
                  placeholder="e.g. Managing Partner authorized via partnership deed"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingNominee}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold rounded-lg whitespace-nowrap"
                >
                  {savingNominee ? 'Saving...' : data?.nominee ? 'Update Nominee' : 'Save Nominee'}
                </button>
                {data?.nominee && (
                  <button
                    type="button"
                    disabled={savingNominee}
                    onClick={handleDeleteNominee}
                    className="inline-flex items-center gap-1 px-3 py-2 text-red-600 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Data Protection &amp; Grievance Officer
            </h2>
            <div className="font-semibold text-slate-900 dark:text-white">{officer.name || 'Adv. Priya Deshmukh'}</div>
            <div className="text-slate-500 dark:text-slate-400">{officer.designation}</div>
            <div className="pt-1 space-y-1 text-slate-700 dark:text-slate-300 font-mono-tabular">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-blue-600" />
                <a href={`mailto:${officer.email || 'grievance@easyfirms.in'}`} className="hover:underline">
                  {officer.email || 'grievance@easyfirms.in'}
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span>{officer.phone || '+91 98239 94723'}</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              Acknowledgement SLA: {officer.slaAcknowledgeHours || 24} hours · Statutory Grievance Resolution Window: {officer.slaResolveDays || 30} days.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
