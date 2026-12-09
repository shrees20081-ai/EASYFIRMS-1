import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { api, formatDateDisplay } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Modal, useToast } from '../ui/SharedUI';

export interface BackgroundVerifyPopupTarget {
  task: any;
  jobId?: string;
}

interface VerificationCheck {
  label: string;
  passed: boolean;
  detail: string;
}

const ACTIVE_JOB_STATUSES = new Set(['Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile']);
const MIN_LOADING_DWELL_MS = 550;

export function BackgroundVerifyPopup({
  target,
  onClose,
  onTaskUpdated,
}: {
  target: BackgroundVerifyPopupTarget | null;
  onClose: () => void;
  onTaskUpdated: () => void;
}) {
  const { isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const [phase, setPhase] = useState<'loading' | 'verified' | 'failed'>('loading');
  const [activeJobId, setActiveJobId] = useState<string>('');
  const [taskSnap, setTaskSnap] = useState<any | null>(null);
  const [jobSnap, setJobSnap] = useState<any | null>(null);
  const [resultData, setResultData] = useState<any | null>(null);
  const [extConnected, setExtConnected] = useState<boolean>(true);
  const [activeDeviceCount, setActiveDeviceCount] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);

  const startTimestampRef = useRef<number>(Date.now());
  const pendingTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTransition = () => {
    if (pendingTransitionTimerRef.current) {
      clearTimeout(pendingTransitionTimerRef.current);
      pendingTransitionTimerRef.current = null;
    }
  };

  const applyServerSnapshot = (taskRow: any, jobRow: any | null) => {
    if (taskRow) setTaskSnap(taskRow);
    if (jobRow) setJobSnap(jobRow);

    let parsedResult = jobRow?.result || null;
    if (!parsedResult && jobRow?.result_json) {
      try {
        parsedResult = typeof jobRow.result_json === 'string' ? JSON.parse(jobRow.result_json) : jobRow.result_json;
      } catch {
        parsedResult = null;
      }
    }

    const jobStatus = String(jobRow?.status || '');
    const taskVerState = String(taskRow?.portal_verification_state || '');

    // Keep loading screen active while job is actively queued or executing
    if (jobStatus && ACTIVE_JOB_STATUSES.has(jobStatus)) {
      clearPendingTransition();
      setPhase('loading');
      return;
    }
    if (!jobStatus && taskVerState === 'Verifying') {
      clearPendingTransition();
      setPhase('loading');
      return;
    }

    const isVerified =
      jobStatus === 'Completed' ||
      Boolean(parsedResult?.verified) ||
      (!jobStatus && taskVerState === 'Verified');

    const isFailed =
      jobStatus === 'VerificationFalse' ||
      jobStatus === 'MissingCredentials' ||
      jobStatus === 'Failed' ||
      jobStatus === 'Cancelled' ||
      parsedResult?.verified === false ||
      taskVerState === 'False' ||
      taskVerState === 'MissingCredentials';

    if (!isVerified && !isFailed) return;

    const finalize = () => {
      if (parsedResult) {
        setResultData(parsedResult);
      } else {
        setResultData({
          verified: isVerified,
          reasonCode:
            taskVerState === 'MissingCredentials'
              ? 'MISSING_CREDENTIALS'
              : isVerified
                ? 'VERIFIED'
                : 'UNVERIFIED_ON_PORTAL',
          ackNo: taskRow?.portal_ack_no || '',
          filedDate: taskRow?.portal_filed_date || '',
          completionDate: taskRow?.completed_at || '',
          verificationMethod: taskRow?.portal_verification_method || '',
          confidenceScore: Number(taskRow?.portal_confidence || 0),
          checks: [],
          autoReverted: taskRow?.status === 'Pending',
          message: jobRow?.step_message || jobRow?.error_message || taskRow?.portal_verification_note || '',
        });
      }
      setPhase(isVerified ? 'verified' : 'failed');
      onTaskUpdated();
    };

    const elapsedMs = Date.now() - startTimestampRef.current;
    const remainingMs = Math.max(0, MIN_LOADING_DWELL_MS - elapsedMs);
    clearPendingTransition();
    if (remainingMs > 20) {
      pendingTransitionTimerRef.current = setTimeout(finalize, remainingMs);
    } else {
      finalize();
    }
  };

  // Initialize popup when target changes
  useEffect(() => {
    clearPendingTransition();
    if (!target?.task?.id) {
      setTaskSnap(null);
      setJobSnap(null);
      setResultData(null);
      setActiveJobId('');
      return;
    }
    startTimestampRef.current = Date.now();
    setPhase('loading');
    setElapsedSec(0);
    setTaskSnap(target.task);
    setJobSnap(null);
    setResultData(null);
    setActiveJobId(target.jobId || '');
  }, [target?.task?.id, target?.jobId]);

  // Cleanup timer on unmount
  useEffect(() => () => clearPendingTransition(), []);

  // Elapsed seconds ticker while verifying / queued
  useEffect(() => {
    if (!target?.task?.id || phase !== 'loading') return;
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTimestampRef.current) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [target?.task?.id, phase]);

  // Listen to WebSocket events + poll status while loading
  useEffect(() => {
    const taskId = target?.task?.id;
    if (!taskId) return;
    let cancelled = false;

    const fetchStatus = async () => {
      try {
        const qs = activeJobId ? `?jobId=${encodeURIComponent(activeJobId)}` : '';
        const res = await api.get(`/tasks/${taskId}/verification-status${qs}`);
        if (cancelled) return;
        if (typeof res?.extensionConnected === 'boolean') {
          setExtConnected(res.extensionConnected);
        }
        if (typeof res?.activeDeviceCount === 'number') {
          setActiveDeviceCount(res.activeDeviceCount);
        }
        if (res?.job?.id && !activeJobId) {
          setActiveJobId(res.job.id);
        }
        applyServerSnapshot(res?.task, res?.job);
      } catch {
        // transient poll error ignored while modal active
      }
    };

    fetchStatus();

    const onJobEvent = (evt: Event) => {
      const payload = (evt as CustomEvent).detail;
      if (!payload) return;
      if (payload.task_id !== taskId && (!activeJobId || payload.id !== activeJobId)) return;
      applyServerSnapshot(null, payload);
    };

    const onTaskEvent = (evt: Event) => {
      const updated = (evt as CustomEvent).detail;
      if (!updated || updated.id !== taskId) return;
      fetchStatus();
    };

    const onHeartbeat = (evt: Event) => {
      const hb = (evt as CustomEvent).detail;
      if (!hb) return;
      if (typeof hb.connected === 'boolean') setExtConnected(hb.connected);
      if (typeof hb.activeDeviceCount === 'number') setActiveDeviceCount(hb.activeDeviceCount);
    };

    window.addEventListener('easyfirms:portal-job', onJobEvent);
    window.addEventListener('easyfirms:task-updated', onTaskEvent);
    window.addEventListener('easyfirms:extension-heartbeat', onHeartbeat);

    const pollTimer = phase === 'loading' ? setInterval(fetchStatus, 1100) : null;

    return () => {
      cancelled = true;
      window.removeEventListener('easyfirms:portal-job', onJobEvent);
      window.removeEventListener('easyfirms:task-updated', onTaskEvent);
      window.removeEventListener('easyfirms:extension-heartbeat', onHeartbeat);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [target?.task?.id, activeJobId, phase]);

  const handleRetry = async () => {
    const taskId = taskSnap?.id || target?.task?.id;
    if (!taskId) return;
    setRetrying(true);
    try {
      const res = await api.post(`/tasks/${taskId}/verify-background`, {});
      startTimestampRef.current = Date.now();
      setElapsedSec(0);
      setResultData(null);
      setJobSnap(null);
      setActiveJobId(res?.jobId || '');
      if (typeof res?.extensionConnected === 'boolean') setExtConnected(res.extensionConnected);
      if (typeof res?.activeDeviceCount === 'number') setActiveDeviceCount(res.activeDeviceCount);
      setPhase('loading');
      onTaskUpdated();
    } catch (err: any) {
      notify(err?.message || 'Unable to restart portal verification', 'error');
    } finally {
      setRetrying(false);
    }
  };

  const handleCancelJob = async () => {
    const jobIdToCancel = jobSnap?.id || activeJobId;
    if (!jobIdToCancel) {
      onClose();
      return;
    }
    try {
      await api.post(`/extension/jobs/${jobIdToCancel}/cancel`);
      notify('Verification job cancelled');
      onTaskUpdated();
      onClose();
    } catch {
      onClose();
    }
  };

  const handleProofUpload = async (file: File) => {
    const taskId = taskSnap?.id || target?.task?.id;
    if (!taskId) return;
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('completionDate', taskSnap?.completed_at || new Date().toISOString().slice(0, 10));
      const res = await api.upload(`/tasks/${taskId}/verify-proof`, fd);
      setResultData({
        verified: Boolean(res.verified),
        reasonCode: res.reasonCode || (res.verified ? 'VERIFIED' : 'UNVERIFIED_ON_PORTAL'),
        ackNo: res.ackNo || '',
        filedDate: res.portalFiledDate || '',
        completionDate: res.completionDate || '',
        verificationMethod: res.verificationMethod || 'Receipt Proof Upload',
        confidenceScore: Number(res.confidenceScore || 0),
        checks: Array.isArray(res.checks) ? res.checks : [],
        autoReverted: !res.verified,
        message: res.message || '',
      });
      setTaskSnap((prev: any) =>
        prev
          ? {
              ...prev,
              status: res.status || (res.verified ? 'Completed' : 'Pending'),
              portal_verified: res.verified ? 1 : 0,
              portal_verification_state: res.portalVerificationState || (res.verified ? 'Verified' : 'False'),
              portal_ack_no: res.ackNo || prev.portal_ack_no,
              portal_filed_date: res.portalFiledDate || prev.portal_filed_date,
              portal_verification_method: res.verificationMethod || prev.portal_verification_method,
              portal_confidence: res.confidenceScore ?? prev.portal_confidence,
              portal_verification_note: res.message || prev.portal_verification_note,
            }
          : prev
      );
      setPhase(res.verified ? 'verified' : 'failed');
      onTaskUpdated();
      if (res.verified) {
        notify(`Proof verified (${res.confidenceScore || 95}%) — task marked Completed.`);
      } else {
        notify(res.message || 'Uploaded receipt failed verification checks.', 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'Unable to parse or verify uploaded receipt', 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  if (!target?.task) return null;

  const task = taskSnap || target.task;
  const portalLabel = task.portal_label || resultData?.portalLabel || 'Tax Compliance Portal';
  const portalKind = task.portal_kind || resultData?.portalKind || '';
  const jobStatus = String(jobSnap?.status || '');
  const isWaitingCaptcha = jobStatus === 'WaitingForCaptcha';
  const isOfflineQueued = !extConnected && (jobStatus === 'Queued' || !jobStatus);
  const checks: VerificationCheck[] = Array.isArray(resultData?.checks) ? resultData.checks : [];
  const ackNo = resultData?.ackNo || task.portal_ack_no || '';
  const filedDate = resultData?.filedDate || task.portal_filed_date || '';
  const methodLabel = resultData?.verificationMethod || task.portal_verification_method || '';
  const confidenceScore = Number(resultData?.confidenceScore ?? task.portal_confidence ?? 0);
  const reasonCode = String(resultData?.reasonCode || '');
  const isMissingCredentials = reasonCode === 'MISSING_CREDENTIALS' || task.portal_verification_state === 'MissingCredentials';
  const outcomeMessage = resultData?.message || jobSnap?.step_message || jobSnap?.error_message || task.portal_verification_note || '';

  const formattedElapsed = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;

  const ProofUploadBox = (
    <label className="block border border-dashed border-blue-300 dark:border-blue-800 rounded-xl p-3 bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50/70 dark:hover:bg-blue-950/30 transition-colors cursor-pointer">
      <input
        type="file"
        accept=".pdf,.json,.txt,.html,.htm,.xml,.csv"
        disabled={uploadingProof || retrying}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleProofUpload(f);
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
              {uploadingProof ? 'Verifying uploaded receipt...' : 'Verify Now with Official Receipt Proof'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Upload ITR-V PDF, GST ARN receipt, or e-Filing JSON to verify PAN/GSTIN, date &amp; Ack No. immediately.
            </div>
          </div>
        </div>
        <span className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-semibold text-blue-700 dark:text-blue-400 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
          <Upload className="w-3.5 h-3.5" /> Upload Proof
        </span>
      </div>
    </label>
  );

  return (
    <Modal
      open={Boolean(target?.task)}
      onClose={onClose}
      title={
        phase === 'loading'
          ? isOfflineQueued
            ? 'Chrome Extension Offline — Verification Queued'
            : 'Portal Verification in Progress'
          : phase === 'verified'
            ? 'Portal Filing Verified'
            : isMissingCredentials
              ? 'Missing Portal Credentials'
              : 'Failed to Verify on Portal'
      }
      subtitle={`${task.file_no ? `${task.file_no} · ` : ''}${task.client_name || 'Client'} — ${task.title} (${task.period})`}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4 text-xs">
        {phase === 'loading' && (
          <>
            <div
              className={`p-5 rounded-xl border text-center space-y-3 ${
                isWaitingCaptcha || isOfflineQueued
                  ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900'
                  : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl mx-auto flex items-center justify-center border ${
                  isWaitingCaptcha || isOfflineQueued
                    ? 'bg-amber-100/80 dark:bg-amber-900/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400'
                }`}
              >
                {isOfflineQueued ? (
                  <WifiOff className="w-6 h-6" />
                ) : isWaitingCaptcha ? (
                  <AlertTriangle className="w-6 h-6" />
                ) : (
                  <Loader2 className="w-6 h-6 animate-spin" />
                )}
              </div>

              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {isOfflineQueued
                    ? 'Waiting for Chrome Extension Connection'
                    : jobStatus === 'WaitingForCaptcha'
                      ? 'Waiting for Portal CAPTCHA / OTP'
                      : jobStatus === 'OpeningPortal'
                        ? `Opening ${portalLabel}`
                        : jobStatus === 'ReadingEFile'
                          ? 'Reading e-File Return Status...'
                          : `Verifying on ${portalLabel} via Extension...`}
                </div>
                <p className="text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                  {isOfflineQueued
                    ? 'Saved client credentials validated and this task is safely queued. No Chrome Extension device is currently online — open Chrome with the shared Sync Token to start automatically, or upload an official receipt below.'
                    : jobSnap?.step_message || 'Checking saved GST / PAN credentials and handing off directly to Chrome Extension...'}
                </p>
              </div>

              <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                <span>{portalKind === 'gst' ? 'GST Portal' : portalKind === 'tds' ? 'TRACES / IT Portal' : 'Income Tax Portal'}</span>
                <span aria-hidden="true">·</span>
                <span className={extConnected ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                  {extConnected ? `${activeDeviceCount || 1} Device Online` : '0 Devices Online'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formattedElapsed} elapsed</span>
              </div>

              {isOfflineQueued && isSuperAdmin && (
                <div className="pt-1">
                  <Link
                    to="/account/integrations"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Copy Shared Sync Token or Download Chrome Extension
                  </Link>
                </div>
              )}
            </div>

            <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Saved Client Details PAN / GSTIN &amp; portal login validated</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Checked archived ITR-V / GST ARN receipts on task</span>
              </div>
              <div className="flex items-center gap-2">
                {extConnected ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                )}
                <span>
                  {extConnected
                    ? `Verifying directly via connected Chrome Extension (${activeDeviceCount || 1} device online)`
                    : 'Queued for Chrome Extension (will auto-start when any paired browser connects)'}
                </span>
              </div>
            </div>

            {ProofUploadBox}

            <div className="flex items-center justify-between gap-2 pt-1">
              {jobSnap?.id && ACTIVE_JOB_STATUSES.has(jobStatus) ? (
                <button
                  type="button"
                  onClick={handleCancelJob}
                  className="px-3.5 py-2 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg font-medium whitespace-nowrap"
                >
                  Cancel Check
                </button>
              ) : (
                <span className="text-[11px] text-slate-500">Task updates automatically once verified.</span>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg font-medium whitespace-nowrap"
              >
                Hide to Background
              </button>
            </div>
          </>
        )}

        {phase === 'verified' && (
          <>
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/25 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  Verified on Portal · Task Completed
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {outcomeMessage || 'Return filing was confirmed and the task remains Completed.'}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono-tabular">
                  {methodLabel && <span>{methodLabel}</span>}
                  {confidenceScore > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{confidenceScore}% verified</span>
                    </>
                  )}
                  {filedDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Filed {formatDateDisplay(filedDate)}</span>
                    </>
                  )}
                  {ackNo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Ack / ARN {ackNo}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {checks.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                {checks.map((chk, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-start gap-2.5">
                    {chk.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{chk.label}</div>
                      <div className="text-slate-600 dark:text-slate-400 mt-0.5">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg whitespace-nowrap"
              >
                Done
              </button>
            </div>
          </>
        )}

        {phase === 'failed' && (
          <>
            <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/25 flex items-start gap-3">
              {isMissingCredentials ? (
                <KeyRound className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-red-700 dark:text-red-300">
                    {isMissingCredentials ? 'Missing Portal Credentials' : 'Failed to Verify on Portal'}
                  </span>
                  <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {task.status === 'Pending' ? 'Reverted to Pending' : `Status: ${task.status}`}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {outcomeMessage || 'Could not confirm return filing on the portal for this period.'}
                </p>
                {methodLabel && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                    Engine: {methodLabel}
                  </div>
                )}
              </div>
            </div>

            {checks.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                {checks.map((chk, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-start gap-2.5">
                    {chk.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{chk.label}</div>
                      <div className="text-slate-600 dark:text-slate-400 mt-0.5">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {ProofUploadBox}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {task.client_id && (
                  <Link
                    to={`/pms/clients/edit/${task.client_id}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Client Logins
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg font-medium whitespace-nowrap"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={retrying || uploadingProof}
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold rounded-lg whitespace-nowrap"
                >
                  {retrying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Retry Verification
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
