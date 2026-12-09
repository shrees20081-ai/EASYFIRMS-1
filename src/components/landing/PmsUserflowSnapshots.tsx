import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Chrome,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderLock,
  GitBranch,
  IndianRupee,
  KeyRound,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  FileText,
  Mail,
  ArrowRight,
  Image as ImageIcon,
} from 'lucide-react';
import { formatINR } from '../../lib/api';
import pmsDashboardImg from '../../assets/images/pms_dashboard_desktop_1796363985900.jpg';
import caTeamWorkflowImg from '../../assets/images/ca_team_workflow_1796363986329.jpg';
import complianceDeskImg from '../../assets/images/feature_compliance_desk_1796222484507.jpg';
import clientVaultImg from '../../assets/images/feature_client_vault_1796305081664.jpg';
import billingLedgerImg from '../../assets/images/feature_billing_ledger_1796305081514.jpg';

/* -------------------------------------------------------------------------- */
/* Shared Motion & Window Chrome Primitives                                   */
/* -------------------------------------------------------------------------- */

export function FlowConnector({
  active = true,
  direction = 'horizontal',
  label,
}: {
  active?: boolean;
  direction?: 'horizontal' | 'vertical';
  label?: string;
}) {
  const reduced = useReducedMotion();

  if (direction === 'vertical') {
    return (
      <div className="flex flex-col items-center justify-center py-1 select-none" aria-hidden="true">
        <svg width="24" height="28" viewBox="0 0 24 28" className="overflow-visible">
          <line
            x1="12"
            y1="2"
            x2="12"
            y2="22"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="3 3"
            className="text-slate-300 dark:text-slate-700"
          />
          {active && !reduced && (
            <motion.line
              x1="12"
              y1="2"
              x2="12"
              y2="22"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="5 7"
              strokeLinecap="round"
              className="text-blue-600 dark:text-blue-400"
              initial={{ strokeDashoffset: 24 }}
              animate={{ strokeDashoffset: 0 }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
            />
          )}
          <path
            d="M8.5 18.5L12 22.5L15.5 18.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-700'}
          />
        </svg>
        {label && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {label}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="hidden sm:flex items-center justify-center px-1 select-none shrink-0" aria-hidden="true">
      <svg width="34" height="16" viewBox="0 0 34 16" className="overflow-visible">
        <line
          x1="2"
          y1="8"
          x2="28"
          y2="8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          className="text-slate-300 dark:text-slate-700"
        />
        {active && !reduced && (
          <motion.line
            x1="2"
            y1="8"
            x2="28"
            y2="8"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 8"
            strokeLinecap="round"
            className="text-blue-600 dark:text-blue-400"
            initial={{ strokeDashoffset: 28 }}
            animate={{ strokeDashoffset: 0 }}
            transition={{ duration: 1.15, repeat: Infinity, ease: 'linear' }}
          />
        )}
        <path
          d="M24.5 4.5L28.5 8L24.5 11.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-700'}
        />
      </svg>
    </div>
  );
}

export function PmsWindowFrame({
  routePath,
  moduleTitle,
  metaLine,
  headerAction,
  children,
}: {
  routePath: string;
  moduleTitle: string;
  metaLine?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      {/* App Window Chrome */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
          </div>
          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 truncate">
            app.easyfirms.in/{routePath}
          </span>
        </div>
        {metaLine && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {metaLine}
          </span>
        )}
      </div>

      {/* Module Header Bar */}
      <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900">
        <div className="text-sm font-semibold text-slate-900 dark:text-white">{moduleTitle}</div>
        {headerAction}
      </div>

      {/* Viewport */}
      <div className="p-4 sm:p-5 bg-[#F8FAFC] dark:bg-slate-950/40">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Flow 01: GST & QRMP Task Lifecycle (Intake -> Portal Sync -> Successor)    */
/* -------------------------------------------------------------------------- */

type GstStepId = 'eligibility' | 'schedule' | 'sync' | 'successor';
type SyncStage = 'Idle' | 'Queued' | 'OpeningPortal' | 'WaitingForCaptcha' | 'ReadingEFile' | 'Verified';

export function GstQrmpLifecycleSnapshot() {
  const [step, setStep] = useState<GstStepId>('eligibility');
  const [qrmpMode, setQrmpMode] = useState<'Regular' | 'QRMP'>('QRMP');
  const [scheduled, setScheduled] = useState(false);
  const [syncStage, setSyncStage] = useState<SyncStage>('Verified');
  const [successorOpened, setSuccessorOpened] = useState(true);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (step !== 'sync') return;
    if (!['Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(syncStage)) return;

    const order: SyncStage[] = ['Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile', 'Verified'];
    const idx = order.indexOf(syncStage);
    const timer = window.setTimeout(() => {
      if (idx >= 0 && idx < order.length - 1) {
        setSyncStage(order[idx + 1]);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [step, syncStage]);

  const stages: Array<{ id: GstStepId; idx: string; label: string }> = [
    { id: 'eligibility', idx: '01', label: 'Eligibility' },
    { id: 'schedule', idx: '02', label: 'Bulk Schedule' },
    { id: 'sync', idx: '03', label: 'Portal Sync' },
    { id: 'successor', idx: '04', label: 'Successor ITR' },
  ];

  const syncProgressMap: Record<SyncStage, number> = {
    Idle: 0,
    Queued: 20,
    OpeningPortal: 42,
    WaitingForCaptcha: 64,
    ReadingEFile: 86,
    Verified: 100,
  };

  return (
    <PmsWindowFrame
      routePath="pms/tasks/add"
      moduleTitle="GST & Statutory Task Automation"
      metaLine="FY 2026-27 · Period: Nov 2026"
      headerAction={
        <button
          type="button"
          onClick={() => {
            const ids: GstStepId[] = ['eligibility', 'schedule', 'sync', 'successor'];
            const next = ids[(ids.indexOf(step) + 1) % ids.length];
            setStep(next);
          }}
          className="px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0"
        >
          Next Stage →
        </button>
      }
    >
      {/* Interactive Stage Flow Rail with Animated Connectors */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-200 dark:border-slate-800">
        {stages.map((s, idx) => {
          const isActive = step === s.id;
          return (
            <React.Fragment key={s.id}>
              <button
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex-1 min-w-[110px] px-2.5 py-2 rounded-xl border text-left transition-all duration-150 ${
                  isActive
                    ? 'bg-blue-700 border-blue-700 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                <div
                  className={`font-mono-tabular text-[10px] font-semibold ${
                    isActive ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  Step {s.idx}
                </div>
                <div className="text-xs font-semibold truncate mt-0.5">{s.label}</div>
              </button>
              {idx < stages.length - 1 && <FlowConnector active={step === s.id || step === stages[idx + 1].id} />}
            </React.Fragment>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {step === 'eligibility' && (
          <motion.div
            key="eligibility"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Filter client eligibility by GST preference
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                {(['QRMP', 'Regular'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setQrmpMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      qrmpMode === mode
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mode === 'QRMP' ? 'QRMP (Quarterly)' : 'Regular (Monthly)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {(qrmpMode === 'QRMP'
                ? [
                    { name: 'Deshmukh Agro Traders', gstin: '27AABCD3012G1Z2', returnType: 'IFF + PMT-06', state: 'Eligible · Due 13th' },
                    { name: 'Horizon Infra Ventures', gstin: '27AABCH8910M1Z9', returnType: 'IFF + PMT-06', state: 'Eligible · Due 13th' },
                    { name: 'Kaveri Packaging LLP', gstin: '27AAKFK4190P1Z5', returnType: 'GSTR-3B Qtr', state: 'Already Created (Skipped)' },
                  ]
                : [
                    { name: 'Apex Textiles Pvt Ltd', gstin: '27AABCA4912F1Z8', returnType: 'GSTR-1 + 3B', state: 'Eligible · Due 11th' },
                    { name: 'Navrang Pharma Exports', gstin: '27AABCN6182L1Z4', returnType: 'GSTR-1 + 3B', state: 'Eligible · Due 11th' },
                    { name: 'Sterling Logistics LLP', gstin: '27AAFFS1820Q1Z1', returnType: 'GSTR-1 + 3B', state: 'Already Created (Skipped)' },
                  ]
              ).map((c) => (
                <div key={c.gstin} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.name}</div>
                    <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {c.gstin} · {c.returnType}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      c.state.includes('Skipped')
                        ? 'text-slate-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {c.state}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {step === 'schedule' && (
          <motion.div
            key="schedule"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Bulk Task Assignment · GSTR-1 / IFF (Nov 2026)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-assigns default Working User &amp; enforces duplicate period check
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScheduled(!scheduled)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  scheduled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-700 hover:bg-blue-800 text-white'
                }`}
              >
                {scheduled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                {scheduled ? '2 Created · 1 Duplicate Skipped' : 'Auto-Generate Eligible'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Task Period</div>
                <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">Nov 2026</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Default Assignee</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">Priya Sharma</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Due Date</div>
                <div className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-400 mt-0.5">11 Dec 2026</div>
              </div>
            </div>
          </motion.div>
        )}

        {step === 'sync' && (
          <motion.div
            key="sync"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Chrome className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Portal Sync Chrome Extension · GST Common Portal
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    CAPTCHA-aware e-File verification for Apex Textiles Pvt Ltd
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSyncStage('Queued')}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    ['Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile'].includes(syncStage)
                      ? 'animate-spin'
                      : ''
                  }`}
                />
                {syncStage === 'Verified' ? 'Replay Live Sync' : 'Syncing Portal...'}
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  State: <strong className="text-blue-700 dark:text-blue-400">{syncStage}</strong>
                </span>
                <span className="font-mono-tabular text-slate-500">{syncProgressMap[syncStage]}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${syncStage === 'Verified' ? 'bg-emerald-600' : 'bg-blue-600'}`}
                  initial={false}
                  animate={{ width: `${syncProgressMap[syncStage]}%` }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5 text-[11px]">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">ARN / Ack No.:</span>{' '}
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {syncStage === 'Verified' ? 'AA271126492018K' : 'Reading from portal...'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">Verification:</span>{' '}
                <span
                  className={`font-semibold ${
                    syncStage === 'Verified' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {syncStage === 'Verified' ? 'Verified · Auto-Completed' : 'In Progress'}
                </span>
              </div>
            </div>
          </motion.div>
        )}

        {step === 'successor' && (
          <motion.div
            key="successor"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <GitBranch className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Successor Rule Engine</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessorOpened(!successorOpened)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:border-blue-500 transition-colors"
              >
                {successorOpened ? 'Reset Trigger Demo' : 'Simulate Audit Sign-Off'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30">
                <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Parent Task Completed
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                  Form 3CA / 3CB Tax Audit (Sec 44AB)
                </div>
              </div>
              <FlowConnector active={successorOpened} />
              <div
                className={`flex-1 p-3 rounded-lg border transition-colors ${
                  successorOpened
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 opacity-60'
                }`}
              >
                <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  {successorOpened ? 'Auto-Generated Successor' : 'Waiting for Parent Sign-off'}
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                  ITR-6 Audited Return · Due 31 Oct
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PmsWindowFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* Flow 02: Encrypted Client Vault & Document Preview                         */
/* -------------------------------------------------------------------------- */

export function ClientVaultPortalSnapshot() {
  const [vaultTab, setVaultTab] = useState<'logins' | 'documents'>('logins');
  const [unmasked, setUnmasked] = useState(false);
  const [selectedDocIdx, setSelectedDocIdx] = useState(0);
  const [auditCount, setAuditCount] = useState(1);
  const reduced = useReducedMotion();

  const docs = [
    {
      name: 'GSTR3B_Nov2026_Ack.pdf',
      category: 'GST',
      size: '412 KB',
      client: 'Apex Textiles Pvt Ltd',
      summary: 'ARN AA271126492018K · Total Tax Discharged ₹4,82,910 · Filed 18 Dec 2026',
    },
    {
      name: 'Form_3CD_AY26_27_Signed.pdf',
      category: 'Audit',
      size: '1.84 MB',
      client: 'Sterling Logistics LLP',
      summary: 'UDIN 26109482AAAAAB1920 · Signed via Class-3 DSC Token #04',
    },
    {
      name: 'AOC4_Board_Resolution.pdf',
      category: 'MCA',
      size: '620 KB',
      client: 'Horizon Infra Ventures',
      summary: 'SRN F91820412 · AGM Adopted 28 Sep 2026 · Verified',
    },
  ];

  const handleToggleReveal = () => {
    if (!unmasked) setAuditCount((c) => c + 1);
    setUnmasked(!unmasked);
  };

  return (
    <PmsWindowFrame
      routePath={vaultTab === 'logins' ? 'pms/clients/vault' : 'pms/documents'}
      moduleTitle="Encrypted Client Vault & Documents"
      metaLine="AES-256-GCM · Firm Isolated"
      headerAction={
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              { id: 'logins', label: 'Portal Logins & DSC' },
              { id: 'documents', label: 'Client Documents' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setVaultTab(t.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                vaultTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      <AnimatePresence mode="wait">
        {vaultTab === 'logins' ? (
          <motion.div
            key="logins"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>Apex Textiles Pvt Ltd · Encrypted Credentials</span>
              </div>
              <button
                type="button"
                onClick={handleToggleReveal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:border-blue-500 transition-colors whitespace-nowrap shrink-0"
              >
                {unmasked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {unmasked ? 'Mask Passwords' : 'Reveal & Audit Log'}
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {[
                { portal: 'GST Common Portal', user: 'apex_gst_27', pass: 'Apex#2026!Gst', tag: '27AABCA4912F1Z8' },
                { portal: 'Income Tax e-Filing', user: 'AABCA4912F', pass: 'TaxVault@994', tag: 'PAN Verified' },
                { portal: 'TRACES Deductor', user: 'MUMS29481D', pass: 'Traces#TDS45', tag: 'TAN Active' },
                { portal: 'Class-3 DSC Token #04', user: 'CA Partner Token', pass: 'PIN: 482910', tag: 'Expiring in 14 days' },
              ].map((row) => (
                <div key={row.portal} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{row.portal}</div>
                    <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {row.user} ·{' '}
                      <span className={row.tag.includes('Expiring') ? 'text-amber-700 dark:text-amber-400 font-medium' : ''}>
                        {row.tag}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                    {unmasked ? row.pass : '••••••••••••'}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Reveal access audit log count: <strong className="font-mono-tabular text-slate-800 dark:text-slate-200">{auditCount}</strong>
              </span>
              <span>Logged to firm audit trail</span>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="documents"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="grid sm:grid-cols-12 gap-3 items-stretch"
          >
            <div className="sm:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {docs.map((d, idx) => (
                <button
                  key={d.name}
                  type="button"
                  onClick={() => setSelectedDocIdx(idx)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                    selectedDocIdx === idx
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{d.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {d.category} · {d.size}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">View</span>
                </button>
              ))}
            </div>

            <div className="sm:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <FolderLock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{docs[selectedDocIdx].name}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {docs[selectedDocIdx].client} · {docs[selectedDocIdx].category} Vault
                </div>
                <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {docs[selectedDocIdx].summary}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                <span>In-app encrypted blob stream</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">Permission Checked</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PmsWindowFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* Flow 03: Billable Timers, Fee Ledger & Register In/Out                     */
/* -------------------------------------------------------------------------- */

export function TimersFeesRegisterSnapshot() {
  const [view, setView] = useState<'fees' | 'register'>('fees');
  const [timerRunning, setTimerRunning] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(4942); // 01:22:22
  const [settled, setSettled] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const formatTimer = (total: number) => {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const receivedTotal = settled ? 510000 : 485000;
  const receivableTotal = settled ? 99500 : 124500;

  return (
    <PmsWindowFrame
      routePath={view === 'fees' ? 'pms/receipts-payments/list' : 'pms/register/entries'}
      moduleTitle="Timers, Fee Ledger & Physical Custody"
      metaLine="Single-Active Timer · Cupboard Logs"
      headerAction={
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              { id: 'fees', label: 'Timer & Fee Ledger' },
              { id: 'register', label: 'Register In / Out' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setView(t.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                view === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      {/* Live Single-Active Timer Bar */}
      <div className="mb-3.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Clock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              Active Task Timer · Sterling Logistics LLP (Sec 44AB Audit)
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {timerRunning ? 'Recording billable partner hours' : 'Timer paused'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white px-2">
            {formatTimer(elapsedSec)}
          </span>
          <button
            type="button"
            onClick={() => setTimerRunning(!timerRunning)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg text-white transition-colors ${
              timerRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-700 hover:bg-blue-800'
            }`}
          >
            {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {timerRunning ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={() => setElapsedSec(4942)}
            aria-label="Reset sample timer"
            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {view === 'fees' ? (
          <motion.div
            key="fees"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Received</div>
                <div className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatINR(receivedTotal)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Receivable</div>
                <div className="font-mono-tabular text-sm font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                  {formatINR(receivableTotal)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Paid</div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  ₹38,400
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Payable</div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  ₹12,000
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Apex Textiles Pvt Ltd · Quarterly GST &amp; Audit Retainer
                </div>
                <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  INV-26/084 · ₹25,000 · {settled ? 'Verified Receipt · NEFT' : 'Pending Settlement'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettled(!settled)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  settled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                    : 'bg-blue-700 hover:bg-blue-800 text-white'
                }`}
              >
                <IndianRupee className="w-3.5 h-3.5" />
                {settled ? 'Settled (Undo)' : 'Mark Settled'}
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="register"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800"
          >
            {[
              {
                doc: 'Original Sales & Purchase Ledger FY 25-26',
                client: 'Deshmukh Agro Traders',
                loc: 'Steel Cupboard #2 · Shelf B4',
                state: 'In Office Custody',
              },
              {
                doc: 'Signed Share Certificates & MOA Binder',
                client: 'Horizon Infra Ventures',
                loc: 'Partner Cabin Rack #1 · Slot 08',
                state: 'Checked Out · Article Rohan',
              },
              {
                doc: 'Bank Statements & Fixed Asset Register',
                client: 'Apex Textiles Pvt Ltd',
                loc: 'Audit Room Locker · Tray 03',
                state: 'Returned · 01 Dec 2026',
              },
            ].map((item) => (
              <div key={item.doc} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{item.doc}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.client} · {item.loc}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
                  {item.state}
                </span>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </PmsWindowFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* Flow 04: Staff Attendance & Bulk WhatsApp Client Reminders                 */
/* -------------------------------------------------------------------------- */

type AttendanceState = 'Present' | 'Half-day' | 'Leave';

export function AttendanceMessagingSnapshot() {
  const [staffStatus, setStaffStatus] = useState<Record<string, AttendanceState>>({
    'CA Shree J': 'Present',
    'Priya Sharma': 'Present',
    'Rohan Kulkarni': 'Present',
    'Sneha Patel': 'Half-day',
  });
  const [campaignSent, setCampaignSent] = useState(false);

  const presentCount = Object.values(staffStatus).filter((s) => s === 'Present').length;

  return (
    <PmsWindowFrame
      routePath="pms/attendance"
      moduleTitle="Team Attendance & Automated Client Alerts"
      metaLine={`${presentCount}/4 Present Today · WhatsApp + Email`}
    >
      <div className="space-y-3">
        {/* Daily Attendance Matrix */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {Object.entries(staffStatus).map(([name, status]) => (
            <div key={name} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{name}</span>
              </div>
              <div className="flex items-center gap-1">
                {(['Present', 'Half-day', 'Leave'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStaffStatus((prev) => ({ ...prev, [name]: opt }))}
                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                      status === opt
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <FlowConnector direction="vertical" active={campaignSent} label="Automated Compliance Reminder Trigger" />

        {/* Bulk WhatsApp Reminder Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <MessageSquare className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Bulk GSTR-1 Document Request · 42 Pending Clients</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {campaignSent
                ? 'Dispatched via WhatsApp Business Cloud API & SMTP · 42/42 Queued'
                : 'Ready to send automated Tally/purchase register reminders'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCampaignSent(!campaignSent)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              campaignSent
                ? 'bg-emerald-600 text-white'
                : 'bg-blue-700 hover:bg-blue-800 text-white'
            }`}
          >
            {campaignSent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
            {campaignSent ? 'Reminders Sent' : 'Send WhatsApp Alert'}
          </button>
        </div>
      </div>
    </PmsWindowFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* Flow 05: Excel Client Import -> 8-Tab Client Master -> Onboarding          */
/* -------------------------------------------------------------------------- */

export function ExcelImportOnboardingSnapshot() {
  const [stage, setStage] = useState<'import' | 'master' | 'checklist'>('import');
  const [imported, setImported] = useState(false);
  const [masterTab, setMasterTab] = useState<'Basic' | 'Tasks' | 'Users' | 'Contacts' | 'Groups' | 'Custom' | 'Logins' | 'Files'>('Basic');
  const [stepsDone, setStepsDone] = useState<boolean[]>([true, true, true, false]);
  const reduced = useReducedMotion();

  const masterFields: Record<typeof masterTab, { title: string; items: string[] }> = {
    Basic: { title: 'Entity Identity & Tax Registration', items: ['PAN: AABCA4912F', 'GSTIN: 27AABCA4912F1Z8', 'Reg Type: Regular · Monthly'] },
    Tasks: { title: 'Applicable Compliance Rules', items: ['GSTR-1 Monthly (11th)', 'GSTR-3B Monthly (20th)', 'Sec 44AB Tax Audit'] },
    Users: { title: 'Assigned Firm Team', items: ['Working User: Priya Sharma', 'Reviewer: CA Shree J', 'Branch: Mumbai HQ'] },
    Contacts: { title: 'Directors & DSC Signatories', items: ['Rajesh Mehta (DIN 07128491)', 'Class-3 DSC Valid till Aug 2027', 'WhatsApp Opt-in Active'] },
    Groups: { title: 'Client Groupings', items: ['Manufacturing Sector', 'Audit Retainer Tier A', 'Mumbai South Cluster'] },
    Custom: { title: 'Firm Custom Fields', items: ['Tally Serial: 781920411', 'Fiscal Year End: 31 March', 'Fee Cycle: Quarterly'] },
    Logins: { title: 'AES-256 Encrypted Portal Logins', items: ['GST Portal: ••••••••', 'IT e-Filing: ••••••••', 'MCA V3: ••••••••'] },
    Files: { title: 'Client Vault Documents', items: ['COI_ApexTextiles.pdf', 'GSTR3B_Nov26_Ack.pdf', 'Signed_BalanceSheet_26.pdf'] },
  };

  const doneCount = stepsDone.filter(Boolean).length;

  return (
    <PmsWindowFrame
      routePath="pms/clients/import"
      moduleTitle="Excel Client Import & 8-Tab Master Setup"
      metaLine={`${doneCount}/4 Setup Steps Complete`}
      headerAction={
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              { id: 'import', label: '1. XLSX Import' },
              { id: 'master', label: '2. 8-Tab Master' },
              { id: 'checklist', label: '3. Checklist' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStage(s.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                stage === s.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      }
    >
      <AnimatePresence mode="wait">
        {stage === 'import' && (
          <motion.div
            key="import"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>client_master_mumbai.xlsx · 3 Rows Validated</span>
              </div>
              <button
                type="button"
                onClick={() => setImported(!imported)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  imported ? 'bg-emerald-600 text-white' : 'bg-blue-700 hover:bg-blue-800 text-white'
                }`}
              >
                {imported ? '3 Clients Imported' : 'Confirm Bulk Import'}
              </button>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {[
                { name: 'Apex Textiles Pvt Ltd', pan: 'AABCA4912F', gstin: '27AABCA4912F1Z8', status: 'PAN & GSTIN Valid' },
                { name: 'Deshmukh Agro Traders', pan: 'AABCD3012G', gstin: '27AABCD3012G1Z2', status: 'QRMP Tagged' },
                { name: 'Sterling Logistics LLP', pan: 'AAFFS1820Q', gstin: '27AAFFS1820Q1Z1', status: 'TAN Matched' },
              ].map((row) => (
                <div key={row.pan} className="px-3.5 py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{row.name}</div>
                    <div className="font-mono-tabular text-[11px] text-slate-500">
                      {row.pan} · {row.gstin}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                    {imported ? 'Active in PMS' : row.status}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {stage === 'master' && (
          <motion.div
            key="master"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3"
          >
            <div className="flex flex-wrap gap-1 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              {(['Basic', 'Tasks', 'Users', 'Contacts', 'Groups', 'Custom', 'Logins', 'Files'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMasterTab(t)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    masterTab === t
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">{masterFields[masterTab].title}</div>
              <div className="mt-2 grid sm:grid-cols-3 gap-2">
                {masterFields[masterTab].items.map((item) => (
                  <div
                    key={item}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono-tabular text-slate-700 dark:text-slate-200"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {stage === 'checklist' && (
          <motion.div
            key="checklist"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">New Practice Setup Progress</span>
              <span className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-400">{doneCount}/4 Done</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <motion.div
                className="h-full bg-blue-700 rounded-full"
                initial={false}
                animate={{ width: `${(doneCount / 4) * 100}%` }}
                transition={{ duration: 0.2 }}
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {[
                '1. Add Staff & Article Roles',
                '2. Import Client Master XLSX',
                '3. Tag GST QRMP Preferences',
                '4. Generate First Filing Cycle',
              ].map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStepsDone((prev) => prev.map((v, i) => (i === idx ? !v : v)))}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                    stepsDone[idx]
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <CheckCircle2 className={`w-4 h-4 shrink-0 ${stepsDone[idx] ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span className="font-medium truncate">{label}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </PmsWindowFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* Guided Interactive PMS Workflow Walkthrough & Visual Photo Gallery          */
/* -------------------------------------------------------------------------- */

type GuidedStageId = 'intake' | 'portal' | 'invoice' | 'dispatch';

export function GuidedPmsWorkflowShowcase({
  onTryFlow,
}: {
  onTryFlow?: () => void;
}) {
  const [activeStage, setActiveStage] = useState<GuidedStageId>('intake');
  const [previewFirmName, setPreviewFirmName] = useState('Shree AMS & Associates');
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const order: GuidedStageId[] = ['intake', 'portal', 'invoice', 'dispatch'];
    const timer = window.setTimeout(() => {
      setActiveStage((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [activeStage]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActivePhotoIdx((prev) => (prev + 1) % 5);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [activePhotoIdx]);

  const stages: Array<{
    id: GuidedStageId;
    num: string;
    title: string;
    subtitle: string;
    route: string;
  }> = [
    {
      id: 'intake',
      num: '01',
      title: 'Client Master & QRMP',
      subtitle: 'Auto-tag GST regular vs quarterly IFF applicability across every entity',
      route: 'pms/clients/qrmp',
    },
    {
      id: 'portal',
      num: '02',
      title: 'Portal Sync & Timers',
      subtitle: 'One-click GST/ITR ARN verification and live billable partner hours',
      route: 'pms/tasks/list',
    },
    {
      id: 'invoice',
      num: '03',
      title: 'Boxed CA Tax Invoice',
      subtitle: 'Standard CA monogrammed PDF layout with balance summary (no bank box)',
      route: 'pms/fees/invoices',
    },
    {
      id: 'dispatch',
      num: '04',
      title: 'Email / WhatsApp Dispatch',
      subtitle: 'Send signed Tax Invoices & Fee Receipts instantly via Brevo or WhatsApp',
      route: 'pms/receipts-payments/list',
    },
  ];

  const galleryItems = [
    {
      src: pmsDashboardImg,
      title: 'Executive Compliance Command',
      caption: 'Live KPI desk showing filings due, portal sync queue, and firm collection metrics.',
      tag: 'Dashboard Flow',
    },
    {
      src: caTeamWorkflowImg,
      title: 'Partner & Article Review',
      caption: 'Collaborative review of statutory deadlines, boxed Tax Invoices, and DSC alerts.',
      tag: 'Team Sign-Off',
    },
    {
      src: complianceDeskImg,
      title: 'QRMP & Statutory Calendar',
      caption: 'Automated 11th, 13th, 20th, and 31st statutory cycle tracking across Indian acts.',
      tag: 'GST · ITR · MCA',
    },
    {
      src: clientVaultImg,
      title: 'AES-256 Encrypted Client Vault',
      caption: 'Masked portal credentials with partner-level reveal logging and file storage.',
      tag: 'Security Vault',
    },
    {
      src: billingLedgerImg,
      title: 'Receipts, Payments & Ledger',
      caption: 'Client-wise Prev Balance, Bill Amount, and Net Balance fee reconciliation.',
      tag: 'Fee Accounting',
    },
  ];

  const currentStage = stages.find((s) => s.id === activeStage) || stages[0];

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        {/* Top Guided Bar */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
              app.easyfirms.in/{currentStage.route}
            </span>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
              Interactive PMS End-to-End Flow
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onTryFlow && (
              <button
                type="button"
                onClick={onTryFlow}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white transition-colors"
              >
                Try This Flow Live <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Clickable Flow Pills */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 dark:border-slate-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          {stages.map((s) => {
            const active = s.id === activeStage;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveStage(s.id)}
                className={`p-4 text-left transition-colors ${
                  active
                    ? 'bg-blue-50/70 dark:bg-blue-950/40'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono-tabular text-[11px] font-bold ${
                      active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400'
                    }`}
                  >
                    STEP {s.num}
                  </span>
                  {active && <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-400">Active</span>}
                </div>
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-1">{s.title}</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{s.subtitle}</p>
              </button>
            );
          })}
        </div>

        {/* Interactive Walkthrough Stage Canvas + Editorial Photography Sidecar */}
        <div className="grid lg:grid-cols-12 gap-6 p-5 sm:p-6 bg-[#F8FAFC] dark:bg-slate-950/40 items-start">
          {/* Interactive Snapshot Viewport (7 cols) */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              {activeStage === 'intake' && (
                <motion.div
                  key="wf-intake"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Step 01 · Client Master, PAN &amp; QRMP Engine
                    </div>
                    <span className="text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-400 font-semibold">
                      30+ Auto Rules Mapped
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { name: 'Apex Textiles Pvt Ltd', pan: 'AABCA4912F', gstin: '27AABCA4912F1Z8', tag: 'Monthly Regular' },
                      { name: 'Deshmukh Agro Traders', pan: 'AABCD3012G', gstin: '27AABCD3012G1Z2', tag: 'QRMP Quarterly' },
                      { name: 'Alpha Automation Pvt. Ltd.', pan: 'AGVPP8793F', gstin: '24AGVPP8793F1Z1', tag: 'Audit + ITR-6' },
                      { name: 'Sterling Logistics LLP', pan: 'AAFFS1820Q', gstin: '27AAFFS1820Q1Z1', tag: 'TDS 26Q + MCA' },
                    ].map((row) => (
                      <div key={row.pan} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">{row.name}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">{row.gstin}</div>
                        <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium mt-1">{row.tag}</div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {activeStage === 'portal' && (
                <motion.div
                  key="wf-portal"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Step 02 · Chrome Extension Portal Sync &amp; Billable Hours
                    </div>
                    <span className="text-[11px] font-mono-tabular text-blue-700 dark:text-blue-400 font-semibold">
                      100% Verified ARN
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    {[
                      { task: 'GSTR-3B · Nov 2026', client: 'Apex Textiles Pvt Ltd', arn: 'AA271126492018K', hrs: '02:15 hrs' },
                      { task: 'Form 3CA / 3CB Audit', client: 'Alpha Automation Pvt. Ltd.', arn: 'UDIN 26109482AB', hrs: '06:40 hrs' },
                      { task: 'TDS Form 26Q Q3', client: 'Sterling Logistics LLP', arn: 'RRR 884019281', hrs: '01:50 hrs' },
                    ].map((t) => (
                      <div key={t.arn} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">{t.task}</div>
                          <div className="text-[11px] text-slate-500">{t.client} · {t.arn}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">Verified</div>
                          <div className="font-mono-tabular text-[11px] text-slate-500">{t.hrs}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {activeStage === 'invoice' && (
                <motion.div
                  key="wf-invoice"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="bg-white text-slate-900 border-2 border-slate-800 rounded-md shadow-sm overflow-hidden text-[11px]"
                >
                  {/* Custom Firm Name Tester */}
                  <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                      <FileText className="w-3 h-3 text-blue-700" /> Boxed CA Tax Invoice Format Preview (Bank Details Removed)
                    </span>
                    <input
                      type="text"
                      value={previewFirmName}
                      onChange={(e) => setPreviewFirmName(e.target.value || 'Shree AMS & Associates')}
                      aria-label="Preview login firm name on Tax Invoice"
                      className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-900 text-[10px] w-44"
                    />
                  </div>

                  {/* Boxed Header matching attached CA Tax Invoice */}
                  <div className="p-3">
                    <div className="border border-slate-900">
                      <div className="p-2.5 border-b border-slate-900 flex items-center gap-3">
                        <div className="w-11 h-9 flex items-center justify-center font-serif font-extrabold text-xl tracking-tighter text-slate-900 border border-slate-900 shrink-0">
                          CA
                        </div>
                        <div className="flex-1 text-center leading-tight">
                          <div className="font-bold text-sm text-slate-900">{previewFirmName}</div>
                          <div className="italic font-semibold text-[10px] tracking-wide">CHARTERED ACCOUNTANT</div>
                          <div className="text-[9px] text-slate-600">Nariman Point, Mumbai · E-Mail : office@firmportal.in</div>
                        </div>
                      </div>

                      <div className="py-1 text-center font-bold border-b border-slate-900 bg-slate-50 tracking-wide">
                        TAX INVOICE
                      </div>

                      <div className="grid grid-cols-12 border-b border-slate-900 text-[10px]">
                        <div className="col-span-6 p-2 border-r border-slate-900 leading-snug">
                          <div>To,</div>
                          <div className="font-bold">Alpha Automation Pvt. Ltd.</div>
                          <div className="text-slate-600">336, Madhav Plaza, Jamnagar - 361001</div>
                          <div className="font-mono-tabular">PAN No. : AGVPP8793F</div>
                        </div>
                        <div className="col-span-6 p-2 space-y-0.5">
                          <div className="flex justify-between">
                            <span>Invoice No.</span>
                            <span className="font-bold font-mono-tabular">: INV-26/084</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Invoice Date</span>
                            <span className="font-bold font-mono-tabular">: 03-Dec-2026</span>
                          </div>
                        </div>
                      </div>

                      <div className="px-2 py-1 font-bold border-b border-slate-900 text-[10px]">
                        Fees for Professional Services rendered as under :-
                      </div>

                      <div className="grid grid-cols-12 border-b border-slate-900 font-bold text-[10px] bg-slate-50">
                        <div className="col-span-1 py-1 text-center border-r border-slate-900">No.</div>
                        <div className="col-span-8 py-1 text-center border-r border-slate-900">Particulars</div>
                        <div className="col-span-3 py-1 text-center">Amount (Rs.)</div>
                      </div>

                      <div className="grid grid-cols-12 border-b border-slate-900 text-[10px] min-h-[78px]">
                        <div className="col-span-1 py-1.5 text-center border-r border-slate-900 font-mono-tabular space-y-1">
                          <div>1</div>
                          <div>2</div>
                          <div>3</div>
                        </div>
                        <div className="col-span-8 px-2 py-1.5 border-r border-slate-900 space-y-1">
                          <div><strong>Income Tax Fees</strong> · Statutory Return &amp; Audit FY 25-26</div>
                          <div><strong>GST Compliance Retainer</strong> · GSTR-1 &amp; 3B Verification</div>
                          <div><strong>CGST / SGST (18%)</strong></div>
                        </div>
                        <div className="col-span-3 px-2 py-1.5 text-right font-mono-tabular space-y-1">
                          <div>15,000.00</div>
                          <div>8,000.00</div>
                          <div>4,140.00</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-12 border-b border-slate-900 font-bold text-[10px]">
                        <div className="col-span-9 px-2 py-1 text-right border-r border-slate-900">Total</div>
                        <div className="col-span-3 px-2 py-1 text-right font-mono-tabular">₹ 27,140.00</div>
                      </div>

                      <div className="grid grid-cols-12 border-b border-slate-900 text-[10px]">
                        <div className="col-span-7 p-2 border-r border-slate-900">
                          <div>Amount in Words (INR)</div>
                          <div className="font-bold">INR Twenty Seven Thousand One Hundred Forty Only</div>
                        </div>
                        <div className="col-span-5 p-2 font-mono-tabular space-y-0.5 text-[9.5px]">
                          <div className="flex justify-between"><span>Prev Balance</span><span>17,175.00 Dr</span></div>
                          <div className="flex justify-between"><span>Bill Amount</span><span>27,140.00 Dr</span></div>
                          <div className="flex justify-between font-bold border-t border-slate-300 pt-0.5"><span>Net Balance</span><span>44,315.00 Dr</span></div>
                        </div>
                      </div>

                      <div className="p-2 border-b border-slate-900 text-[9.5px] font-mono-tabular">
                        <div>PAN No. : AGSDF5432F &nbsp;·&nbsp; GSTIN No. : 27AGSDF5432F1Z9</div>
                      </div>

                      <div className="p-2 flex items-end justify-between text-[9.5px] min-h-[42px]">
                        <span>(1) Subject to Firm Jurisdiction.</span>
                        <div className="text-right">
                          <div className="font-bold">For {previewFirmName}</div>
                          <div className="text-slate-600 mt-3">Authorised Signatory</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeStage === 'dispatch' && (
                <motion.div
                  key="wf-dispatch"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Step 04 · Dual-Channel Dispatch (Email PDF &amp; WhatsApp)
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Receipts &amp; Invoices
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 space-y-2">
                      <div className="font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                        <Mail className="w-4 h-4" /> Send via Email (PDF Attached)
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Attaches the clean boxed Tax Invoice / Receipt PDF branded with your login firm name.
                      </p>
                      <div className="text-[11px] font-mono-tabular text-slate-700 dark:text-slate-200">
                        To: accounts@alphaautomation.in
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-2">
                      <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <MessageSquare className="w-4 h-4" /> Send via WhatsApp API / Web
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Delivers via configured WhatsApp Business Cloud API or opens prefilled WhatsApp Web.
                      </p>
                      <div className="text-[11px] font-mono-tabular text-slate-700 dark:text-slate-200">
                        To: +91 98201 44510 · Delivered
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Interactive Practice Photo Gallery (5 cols) */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                Live PMS Workspace Previews
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500">
                {activePhotoIdx + 1} / {galleryItems.length}
              </span>
            </div>

            <div className="relative aspect-[16/10] bg-slate-950 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.img
                  key={galleryItems[activePhotoIdx].title}
                  src={galleryItems[activePhotoIdx].src}
                  alt={galleryItems[activePhotoIdx].title}
                  initial={reduced ? { opacity: 1 } : { opacity: 0.4, scale: 1.02 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduced ? { opacity: 1 } : { opacity: 0.4 }}
                  transition={{ duration: 0.28 }}
                  className="w-full h-full object-cover"
                />
              </AnimatePresence>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-3.5 text-white">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-300">
                  {galleryItems[activePhotoIdx].tag}
                </div>
                <div className="text-xs sm:text-sm font-bold mt-0.5">{galleryItems[activePhotoIdx].title}</div>
                <p className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                  {galleryItems[activePhotoIdx].caption}
                </p>
              </div>
            </div>

            <div className="p-2.5 grid grid-cols-5 gap-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
              {galleryItems.map((item, idx) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  aria-label={`View ${item.title}`}
                  className={`relative aspect-[16/10] rounded-md overflow-hidden border-2 transition-all ${
                    activePhotoIdx === idx
                      ? 'border-blue-600 ring-1 ring-blue-600'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={item.src} alt={item.title} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

