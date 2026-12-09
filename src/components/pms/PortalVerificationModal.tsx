import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  Globe,
  KeyRound,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Modal, useToast } from '../ui/SharedUI';

interface PortalSessionData {
  taskId: string;
  clientId: string;
  clientName: string;
  taskTitle: string;
  period: string;
  required: boolean;
  portalKind: string;
  portalUrl: string;
  portalLabel: string;
  eFilePathHint?: string;
  savedFiledDate?: string;
  portalVerificationMethod?: string;
  portalConfidence?: number;
  todayDate?: string;
  taxIdLabel: string;
  taxId: string;
  username: string;
  hasPassword: boolean;
  passwordMasked: string;
  passwordPlain?: string;
  canRevealPassword: boolean;
}

interface VerificationCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

interface VerificationOutcome {
  verified: boolean;
  reasonCode?: string;
  status: string;
  portalVerificationState: 'Verified' | 'False';
  portalVerifiedAt?: string;
  portalFiledDate?: string;
  completionDate?: string;
  ackNo?: string;
  source?: string;
  verificationMethod?: string;
  confidenceScore?: number;
  checks?: VerificationCheckItem[];
  savedFileId?: string;
  extracted?: {
    detectedTaxIds?: string[];
    ackNo?: string;
    filedDate?: string;
    identityMatch?: string;
    formHints?: string[];
  };
  message: string;
}

export function PortalVerificationModal({
  task,
  onClose,
  onCompletedOrUpdated,
}: {
  task: any | null;
  onClose: () => void;
  onCompletedOrUpdated: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const [session, setSession] = useState<PortalSessionData | null>(null);
  const [revealedPass, setRevealedPass] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string>('');
  const [checking, setChecking] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [outcome, setOutcome] = useState<VerificationOutcome | null>(null);
  const [filedDate, setFiledDate] = useState('');
  const [completionDate, setCompletionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ackInput, setAckInput] = useState('');
  const [loadingSession, setLoadingSession] = useState(false);

  // Chrome Extension live sync state
  const [extConnected, setExtConnected] = useState(false);
  const [activeDeviceCount, setActiveDeviceCount] = useState(0);
  const [extJob, setExtJob] = useState<any | null>(null);
  const [queueingExt, setQueueingExt] = useState(false);

  const isJobActive = Boolean(
    extJob && ['Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(extJob.status)
  );

  const applyTerminalJobToOutcome = (job: any) => {
    if (!job || !job.result_json) return;
    try {
      const parsed = typeof job.result_json === 'string' ? JSON.parse(job.result_json) : job.result_json;
      if (parsed && typeof parsed.verified === 'boolean') {
        setOutcome({
          verified: parsed.verified,
          reasonCode: parsed.reasonCode,
          status: parsed.verified ? 'Completed' : 'Pending',
          portalVerificationState: parsed.verified ? 'Verified' : 'False',
          portalFiledDate: parsed.filedDate,
          completionDate: parsed.completionDate,
          ackNo: parsed.ackNo,
          source: parsed.source,
          verificationMethod: parsed.verificationMethod || 'Chrome Extension Sync',
          confidenceScore: parsed.confidenceScore,
          checks: parsed.checks,
          message: parsed.message,
        });
        if (parsed.filedDate) setFiledDate(parsed.filedDate);
        if (parsed.ackNo) setAckInput(parsed.ackNo);
        onCompletedOrUpdated();
      }
    } catch {
      // ignore malformed JSON
    }
  };

  const runVerification = async (opts: {
    targetTaskId: string;
    portalFiledDate?: string;
    compDate?: string;
    ackNo?: string;
    markNotFiled?: boolean;
  }) => {
    setChecking(true);
    try {
      const res = (await api.post(`/tasks/${opts.targetTaskId}/verify-portal`, {
        portalFiledDate: opts.portalFiledDate ?? filedDate,
        completionDate: opts.compDate ?? completionDate,
        ackNo: opts.ackNo ?? ackInput,
        markNotFiled: Boolean(opts.markNotFiled),
      })) as VerificationOutcome;
      setOutcome(res);
      onCompletedOrUpdated();
      if (res.verified) {
        notify(`Portal filing verified (${res.confidenceScore || 100}% confidence) — task marked Completed`);
      } else {
        notify('Verification False — task kept Pending', 'error');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Portal verification check failed', 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleProofUpload = async (file: File) => {
    if (!task?.id) return;
    setUploadingProof(true);
    setUploadedFileName(file.name);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('completionDate', completionDate || new Date().toISOString().slice(0, 10));
      if (filedDate) fd.append('portalFiledDate', filedDate);
      if (ackInput) fd.append('ackNo', ackInput);

      const res = (await api.upload(`/tasks/${task.id}/verify-proof`, fd)) as VerificationOutcome;
      setOutcome(res);
      if (res.portalFiledDate) setFiledDate(res.portalFiledDate);
      if (res.ackNo) setAckInput(res.ackNo);
      onCompletedOrUpdated();

      if (res.verified) {
        notify(`Smart Proof Verified (${res.confidenceScore || 95}% confidence) — archived & marked Completed`);
      } else {
        notify(res.message || 'Smart proof rejected — task kept Pending', 'error');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to parse portal proof', 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  useEffect(() => {
    if (!task?.id) {
      setSession(null);
      setRevealedPass('');
      setOutcome(null);
      setAckInput('');
      setFiledDate('');
      setUploadedFileName('');
      return;
    }
    let cancelled = false;
    setLoadingSession(true);
    setRevealedPass('');
    setOutcome(null);
    setUploadedFileName('');
    setAckInput(task.portal_ack_no || '');
    setFiledDate(task.portal_filed_date || '');
    setExtJob(null);

    api
      .get('/extension/status')
      .then((d) => {
        if (!cancelled) {
          setExtConnected(Boolean(d?.connected));
          setActiveDeviceCount(Number(d?.activeDeviceCount || 0));
        }
      })
      .catch(() => {});

    api
      .get(`/extension/jobs?taskId=${encodeURIComponent(task.id)}&limit=1`)
      .then((rows) => {
        if (!cancelled && Array.isArray(rows) && rows[0]) {
          const latest = rows[0];
          if (['Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(latest.status)) {
            setExtJob(latest);
          }
        }
      })
      .catch(() => {});

    api
      .post(`/tasks/${task.id}/portal-session`, { reveal: false })
      .then((s: PortalSessionData) => {
        if (cancelled) return;
        setSession(s);
        const today = s.todayDate || new Date().toISOString().slice(0, 10);
        setCompletionDate(today);
        if (s.savedFiledDate) setFiledDate(s.savedFiledDate);
        setLoadingSession(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingSession(false);
        notify(err instanceof Error ? err.message : 'Unable to load portal session', 'error');
      });

    return () => {
      cancelled = true;
    };
  }, [task?.id]);

  // Listen to WebSocket updates + fallback poll while an extension job is active
  useEffect(() => {
    if (!task?.id) return;
    const onJobEvent = (evt: Event) => {
      const payload = (evt as CustomEvent).detail;
      if (!payload || payload.task_id !== task.id) return;
      setExtJob(payload);
      if (payload.status === 'Completed' || payload.status === 'VerificationFalse') {
        applyTerminalJobToOutcome(payload);
        if (payload.status === 'Completed') {
          notify('Chrome Extension verified portal filing — task marked Completed');
        } else {
          notify('Chrome Extension marked Verification False — task kept Pending', 'error');
        }
      }
    };
    const onHeartbeat = (evt: Event) => {
      const payload = (evt as CustomEvent).detail;
      if (typeof payload?.connected === 'boolean') setExtConnected(payload.connected);
      if (typeof payload?.activeDeviceCount === 'number') setActiveDeviceCount(payload.activeDeviceCount);
    };
    window.addEventListener('easyfirms:portal-job', onJobEvent);
    window.addEventListener('easyfirms:extension-heartbeat', onHeartbeat);
    return () => {
      window.removeEventListener('easyfirms:portal-job', onJobEvent);
      window.removeEventListener('easyfirms:extension-heartbeat', onHeartbeat);
    };
  }, [task?.id]);

  useEffect(() => {
    if (!task?.id || !isJobActive) return;
    const timer = setInterval(() => {
      api
        .get(`/extension/jobs?taskId=${encodeURIComponent(task.id)}&limit=1`)
        .then((rows) => {
          if (Array.isArray(rows) && rows[0]) {
            const latest = rows[0];
            setExtJob(latest);
            if (latest.status === 'Completed' || latest.status === 'VerificationFalse') {
              applyTerminalJobToOutcome(latest);
            }
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [task?.id, isJobActive]);

  const startExtensionSync = async () => {
    if (!task?.id) return;
    setQueueingExt(true);
    try {
      const res = await api.post('/extension/jobs', {
        taskIds: [task.id],
        completionDate,
        mode: 'extension',
      });
      if (res.skipped?.length) {
        notify(res.skipped[0].reason || 'Missing client credentials for extension sync', 'error');
      } else if (res.queuedJobs?.[0]) {
        setExtJob(res.queuedJobs[0]);
        setOutcome(null);
        notify(
          extConnected
            ? 'Queued for Chrome Extension — portal tab will open automatically'
            : 'Job queued — open Chrome Extension popup to connect and run'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to queue Chrome Extension job', 'error');
    } finally {
      setQueueingExt(false);
    }
  };

  const cancelExtensionJob = async () => {
    if (!extJob?.id) return;
    try {
      const res = await api.post(`/extension/jobs/${extJob.id}/cancel`);
      setExtJob(res.job || null);
      notify('Extension verification job cancelled');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to cancel job', 'error');
    }
  };

  const copyValue = async (key: string, val: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(key);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      notify('Copy failed — select and copy manually', 'error');
    }
  };

  const handleRevealAndCopyPassword = async () => {
    if (!task?.id) return;
    try {
      const s = (await api.post(`/tasks/${task.id}/portal-session`, { reveal: true })) as PortalSessionData;
      const plain = s.passwordPlain || '';
      setRevealedPass(plain);
      if (plain) {
        await copyValue('password', plain);
        notify('Saved portal password copied (access logged)');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Permission denied', 'error');
    }
  };

  if (!task) return null;

  const isItPortal = session?.portalKind === 'income_tax';
  const dateRuleSatisfied = Boolean(filedDate && completionDate && completionDate >= filedDate);
  const dateRuleMismatch = Boolean(filedDate && completionDate && completionDate < filedDate);
  const canAttemptDateCheck = Boolean(session?.hasPassword && session?.username);
  const busy = checking || uploadingProof;

  return (
    <Modal
      open={Boolean(task)}
      onClose={onClose}
      title="Smart Portal Filing Verification"
      subtitle={`${task.file_no} · ${task.client_name} — ${task.title} (${task.period})`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4 text-xs">
        {loadingSession ? (
          <div className="flex items-center gap-2 py-6 justify-center text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>Loading client portal credentials and smart verification rules...</span>
          </div>
        ) : (
          <>
            {/* Step 1: Official Portal Redirect + Chrome Extension Background Sync */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[220px]">
                  <div className="text-[11px] font-semibold text-slate-500 tracking-wide">
                    Step 1 · Background Extension Sync or Portal Tab
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {session?.portalLabel || task.portal_label || 'Tax Compliance Portal'}
                  </div>
                  {session?.eFilePathHint && (
                    <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium mt-1">
                      {session.eFilePathHint}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || queueingExt || isJobActive || !canAttemptDateCheck}
                    onClick={startExtensionSync}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    {isJobActive || queueingExt ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    {isJobActive ? 'Extension Sync Running...' : 'Verify via Chrome Extension'}
                  </button>
                  {session?.portalUrl && (
                    <a
                      href={session.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Manual Tab
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                <span className={`inline-flex items-center gap-1.5 font-medium ${extConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                  {extConnected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {extConnected
                    ? `Chrome Extension Connected (${activeDeviceCount || 1} device${activeDeviceCount === 1 ? '' : 's'}) · Ready for live portal verification`
                    : 'Chrome Extension currently offline across all devices'}
                </span>
                {!extConnected &&
                  (isSuperAdmin ? (
                    <Link to="/account/integrations" onClick={onClose} className="text-blue-600 hover:underline font-medium">
                      Setup Sync Token &amp; Download Extension
                    </Link>
                  ) : (
                    <span className="text-slate-500">Ask Super Admin to configure Sync Token</span>
                  ))}
              </div>

              {extJob && isJobActive && (
                <div
                  className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3 ${
                    extJob.status === 'WaitingForCaptcha'
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                      : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-200'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    {extJob.status === 'WaitingForCaptcha' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold">
                        {extJob.status === 'Queued' && 'Queued for Chrome Extension'}
                        {extJob.status === 'OpeningPortal' && 'Opening Portal & Auto-Filling Saved Credentials'}
                        {extJob.status === 'WaitingForCaptcha' && 'Waiting for CAPTCHA / OTP in Chrome Portal Tab'}
                        {extJob.status === 'ReadingEFile' && 'Authenticated · Reading e-File Return Status'}
                      </div>
                      <div className="text-[11px] opacity-90 mt-0.5">
                        {extJob.step_message || 'Communicating with EASYFIRMS Portal Sync extension...'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={cancelExtensionJob}
                    className="px-2.5 py-1 border border-current/25 rounded font-semibold hover:bg-black/5 shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Step 2: Client Saved Credentials Vault */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  Step 2 · Client Saved Login ({isItPortal ? 'PAN = Username + Saved Password' : 'Saved Credentials'})
                </span>
                <Link
                  to={`/pms/clients/edit/${task.client_id}`}
                  onClick={onClose}
                  className="text-blue-600 hover:underline font-medium"
                >
                  Edit Client Logins
                </Link>
              </div>

              {!canAttemptDateCheck ? (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      {!session?.username
                        ? `${isItPortal ? 'Client PAN (Username)' : 'Portal Username'} missing in Client Information`
                        : 'Portal password not saved in Client Information'}
                    </div>
                    <p className="mt-0.5 text-[11px]">
                      Store this client&apos;s {isItPortal ? 'PAN & IT Portal Password' : 'portal username & password'} under{' '}
                      <strong>Clients → Logins</strong> for one-click portal login, or upload an official portal acknowledgement receipt below.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] text-slate-500">{session?.taxIdLabel || 'Tax ID'}</div>
                    <div className="font-mono-tabular font-semibold mt-0.5 truncate">{session?.taxId || '—'}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500">
                        {isItPortal ? 'Username (PAN)' : 'Username / Login ID'}
                      </div>
                      <div className="font-mono-tabular font-semibold mt-0.5 truncate">{session?.username || '—'}</div>
                    </div>
                    {session?.username && (
                      <button
                        type="button"
                        onClick={() => copyValue('username', session.username)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
                        title="Copy username"
                      >
                        {copiedField === 'username' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500">Saved Password</div>
                      <div className="font-mono-tabular font-semibold mt-0.5 truncate">
                        {revealedPass || session?.passwordMasked}
                      </div>
                    </div>
                    {session?.canRevealPassword && (
                      <button
                        type="button"
                        onClick={handleRevealAndCopyPassword}
                        className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
                        title="Reveal & copy password (audited)"
                      >
                        {copiedField === 'password' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : revealedPass ? (
                          <Copy className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Smart Documentary Proof Auto-Verifier + Date Check */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <CalendarCheck2 className="w-3.5 h-3.5 text-blue-600" />
                  Step 3 · Auto-Verify Proof Document or e-File Latest Date
                </span>
              </div>

              {/* Smart Proof Dropzone */}
              <label className="block border border-dashed border-blue-300 dark:border-blue-800 rounded-xl p-3.5 bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50/80 dark:hover:bg-blue-950/30 transition-colors cursor-pointer">
                <input
                  type="file"
                  accept=".pdf,.json,.txt,.html,.htm,.xml,.csv"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleProofUpload(f);
                  }}
                  className="hidden"
                />
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {uploadingProof ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0 mt-0.5" />
                    ) : (
                      <FileCheck2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {uploadingProof
                          ? `Analyzing & verifying ${uploadedFileName}...`
                          : 'Upload ITR-V PDF, GST ARN Receipt, or Portal JSON (Recommended — Highest Accuracy)'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Auto-extracts PAN/GSTIN, Acknowledgement/ARN &amp; Filing Date, verifies identity &amp; period consistency, and archives proof to Practice Document Vault.
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-medium text-blue-700 dark:text-blue-400 inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> Select Proof
                  </span>
                </div>
              </label>

              {/* Verification Outcome & Rule Checklist */}
              {checking ? (
                <div className="flex items-center gap-2.5 py-2 text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                  <span>Verifying portal filing date and updating task status...</span>
                </div>
              ) : outcome ? (
                <div
                  className={`p-3.5 rounded-lg border space-y-2.5 ${
                    outcome.verified
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                      : 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {outcome.verified ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`font-bold ${
                            outcome.verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {outcome.verified
                            ? 'Portal Verified · Task Marked Completed'
                            : 'Verification False · Task Kept Pending'}
                        </span>
                        <span className="font-mono-tabular text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {outcome.verificationMethod || outcome.source}
                          {typeof outcome.confidenceScore === 'number' ? ` · ${outcome.confidenceScore}% confidence` : ''}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300">{outcome.message}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3">
                        {outcome.portalFiledDate && (
                          <span>
                            e-File Date: <strong>{outcome.portalFiledDate}</strong>
                          </span>
                        )}
                        {outcome.completionDate && (
                          <span>
                            Completed On: <strong>{outcome.completionDate}</strong>
                          </span>
                        )}
                        {outcome.ackNo && (
                          <span>
                            Ref / Ack: <strong>{outcome.ackNo}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {outcome.checks && outcome.checks.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                      {outcome.checks.map((chk, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-[11px]">
                          {chk.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{chk.label}:</span>{' '}
                            <span className="text-slate-600 dark:text-slate-400">{chk.detail}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Manual e-File Latest Date Form */}
              {(!outcome || !outcome.verified) && (canAttemptDateCheck || filedDate) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runVerification({ targetTaskId: task.id, portalFiledDate: filedDate, compDate: completionDate, ackNo: ackInput });
                  }}
                  className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3"
                >
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Latest Date on e-File Tab *
                      </label>
                      <input
                        type="date"
                        required
                        value={filedDate}
                        onChange={(e) => setFiledDate(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        PMS Completion Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={completionDate}
                        onChange={(e) => setCompletionDate(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Ack / ARN / SRN No. (Optional)
                      </label>
                      <input
                        value={ackInput}
                        onChange={(e) => setAckInput(e.target.value.toUpperCase())}
                        placeholder="Optional reference"
                        className="w-full px-2.5 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular"
                      />
                    </div>
                  </div>

                  {dateRuleSatisfied && (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Rule Check: Completion date ({completionDate}) is on or after e-File date ({filedDate}) — task will be marked Completed.
                    </div>
                  )}
                  {dateRuleMismatch && (
                    <div className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                      Date Mismatch: PMS completion date ({completionDate}) is before e-File date ({filedDate}) — verification will fail.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runVerification({ targetTaskId: task.id, markNotFiled: true })}
                      className="px-3 py-2 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold rounded-lg inline-flex items-center gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Not Filed on Portal (Mark False)
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !filedDate || !canAttemptDateCheck}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify Date &amp; Complete
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
