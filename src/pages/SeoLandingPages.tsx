import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Database,
  FileSpreadsheet,
  FolderLock,
  IndianRupee,
  Phone,
  Receipt,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from './PublicWebsite';
import {
  ClientVaultCapabilityPreview,
  TaskQueueCapabilityPreview,
  TeamWorkloadCapabilityPreview,
} from '../components/landing/LandingShowcaseWidgets';

const CONTACT_PHONE_RAW = '9823994723';
const CONTACT_PHONE_DISPLAY = '+91 98239 94723';
const CONTACT_PHONE_TEL = 'tel:+919823994723';
const CONTACT_WHATSAPP_URL = 'https://wa.me/919823994723';

interface TopicPageSpec {
  eyebrow: string;
  h1: string;
  lead: string;
  primaryCtaLabel: string;
  highlights: Array<{ metric: string; label: string }>;
  workflowsTitle: string;
  workflowsSubtitle: string;
  workflows: Array<{ title: string; desc: string }>;
  faqs: Array<{ q: string; a: string }>;
  previewWidget: 'tasks' | 'vault' | 'team';
}

function TopicLandingTemplate({ spec, activePath }: { spec: TopicPageSpec; activePath: string }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const topicLinks = [
    { path: '/ca-practice-management-software', label: 'CA Practice Management Software' },
    { path: '/gst-compliance-software', label: 'GST & QRMP Automation' },
    { path: '/tax-audit-task-management', label: 'Income Tax & 44AB Audit Tracker' },
    { path: '/ca-firm-billing-software', label: 'CA Firm Billing & Timesheets' },
    { path: '/tds-return-filing-software', label: 'TDS 24Q/26Q & TRACES Software' },
    { path: '/mca-roc-compliance-software', label: 'MCA & ROC Annual Compliance' },
    { path: '/dsc-client-vault-software', label: 'Encrypted DSC & Portal Vault' },
    { path: '/cloud-accounting-for-ca-firms', label: 'EASYFIRMS Books Cloud Accounting' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800 bg-gradient-to-b from-[#F4F7FF] via-white to-white dark:from-slate-900 dark:via-slate-950 dark:to-slate-950">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold tracking-wider text-indigo-800 dark:text-indigo-300">
                {spec.eyebrow}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.15] tracking-tight text-slate-900 dark:text-white">
                {spec.h1}
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                {spec.lead}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{spec.primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
                <a
                  href={CONTACT_PHONE_TEL}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-sm font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Phone className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>Call {CONTACT_PHONE_DISPLAY}</span>
                </a>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
                {spec.highlights.map((h) => (
                  <div key={h.label}>
                    <div className="font-mono-tabular text-xl font-bold text-indigo-900 dark:text-indigo-200">
                      {h.metric}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{h.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              {spec.previewWidget === 'tasks' && <TaskQueueCapabilityPreview />}
              {spec.previewWidget === 'vault' && <ClientVaultCapabilityPreview />}
              {spec.previewWidget === 'team' && <TeamWorkloadCapabilityPreview />}
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section className="max-w-7xl mx-auto px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              {spec.workflowsTitle}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-2">
              {spec.workflowsSubtitle}
            </p>
          </div>

          <div className="mt-8 grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {spec.workflows.map((wf) => (
              <div
                key={wf.title}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 flex flex-col gap-2"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-1" />
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {wf.title}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {wf.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Cloud Persistence & Multi-Tenant Architecture */}
        <section className="bg-[#0F172A] text-white py-14 border-y border-slate-800">
          <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-3">
              <p className="text-xs font-semibold tracking-wider text-teal-400">
                ALWAYS-ON CLOUD INFRASTRUCTURE
              </p>
              <h2 className="font-display text-2xl font-bold">
                Zero local cache dependency — built for custom domains &amp; multi-branch CAs
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                Every firm ledger, AES-256 client portal vault, GST/ITR task, and uploaded audit working replicates
                automatically across cloud buckets (TrigisAPI with automated Cloudflare R2 &amp; Cloudflare D1 failover)
                so practice records remain durable across custom domain deployments and office machines.
              </p>
            </div>
            <div className="lg:col-span-5 grid sm:grid-cols-2 gap-3 text-xs">
              {[
                { icon: ShieldCheck, title: 'AES-256 Portal Vault', sub: 'Encrypted & audit logged' },
                { icon: Database, title: 'Cloud DB Continuity', sub: 'TrigisAPI + Cloudflare D1/R2' },
                { icon: Users, title: 'Staff & Article RBAC', sub: 'Zero per-user price penalties' },
                { icon: IndianRupee, title: '₹4,999/Year Flat', sub: 'Zero GST added at checkout' },
              ].map((card) => (
                <div key={card.title} className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 flex items-start gap-2.5">
                  <card.icon className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">{card.title}</div>
                    <div className="text-slate-400 mt-0.5">{card.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section className="max-w-4xl mx-auto px-6 py-16">
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white text-center">
            Common questions from Chartered Accountants
          </h2>
          <div className="mt-8 space-y-3">
            {spec.faqs.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Cross-Links Hub + Direct Contact */}
        <section className="bg-[#F8FAFC] dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 py-14">
          <div className="max-w-7xl mx-auto px-6 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Explore all EASYFIRMS CA practice workflows
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Start your 7-day free trial or speak with onboarding at {CONTACT_PHONE_DISPLAY} ({CONTACT_PHONE_RAW}).
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/pricing"
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:border-indigo-400 transition-colors whitespace-nowrap shrink-0"
                >
                  View Pricing (From ₹4,999/yr)
                </Link>
                <a
                  href={CONTACT_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  WhatsApp {CONTACT_PHONE_RAW}
                </a>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {topicLinks.map((t) => {
                const current = t.path === activePath;
                return (
                  <Link
                    key={t.path}
                    to={t.path}
                    className={`rounded-xl border p-4 text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                      current
                        ? 'border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <span>{t.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

export function CaPracticeManagementPage() {
  return (
    <TopicLandingTemplate
      activePath="/ca-practice-management-software"
      spec={{
        eyebrow: 'PRACTICE MANAGEMENT SOFTWARE FOR INDIAN CAS',
        h1: 'Run every GST, ITR, TDS, and MCA deadline from one Chartered Accountancy workspace',
        lead: 'Replace disconnected compliance spreadsheets with automatic recurring tasks, an 8-tab client master, AES-256 portal credential vaults, staff attendance tracking, and flat ₹4,999/year firm pricing.',
        primaryCtaLabel: 'Start 7-Day Free Trial',
        previewWidget: 'tasks',
        highlights: [
          { metric: '₹4,999/yr', label: 'Flat firm annual plan · Zero GST' },
          { metric: 'AES-256', label: 'Encrypted GST/ITR/TRACES vault' },
          { metric: '1,500+', label: 'Indian CA, CS & tax practices' },
        ],
        workflowsTitle: 'Everything a modern CA office expects in one practice software',
        workflowsSubtitle:
          'Built around Indian statutory calendars so partners always know which return is pending, who holds the working papers, and what remains unbilled.',
        workflows: [
          {
            title: 'Auto-Generated Statutory Tasks',
            desc: 'Bulk-create Monthly, Quarterly QRMP, Yearly ITR, 24Q/26Q TDS, and ROC tasks with automatic duplicate-period protection.',
          },
          {
            title: 'Client Master & Excel Migration',
            desc: 'Import PAN, GSTIN, File No, QRMP status, and director contacts from spreadsheets in under five minutes.',
          },
          {
            title: 'AES-256 Encrypted Portal Logins',
            desc: 'Store Income Tax, GST, TRACES, MCA, and DSC credentials encrypted at rest with audited team reveal permissions.',
          },
          {
            title: 'DSC Expiry & Contact Tracker',
            desc: 'Track partner and director Digital Signature expiry dates with advance reminders before filing week.',
          },
          {
            title: 'Register In/Out & Fee Receipts',
            desc: 'Maintain physical document inward/outward registers alongside client retainer invoices and receipts.',
          },
          {
            title: 'No Per-User Pricing Penalties',
            desc: 'Add partners, articles, and audit clerks without worrying about escalating monthly per-seat bills.',
          },
        ],
        faqs: [
          {
            q: 'Is EASYFIRMS built specifically for Indian CA and CS firms?',
            a: 'Yes. Pre-configured task categories cover GST (GSTR-1, 3B, IFF, PMT-06, CMP-08, 9/9C), Income Tax (44AB Audits, ITR-1 to 7, Advance Tax, SFT), TDS/TCS (24Q, 26Q, 27Q, 27EQ), and MCA/ROC filings.',
          },
          {
            q: 'Can our partners switch between multiple CA firms from one login?',
            a: 'Yes. Multi-firm partners can manage distinct practices under one account with strict firm-level tenant isolation across all tasks and client vaults.',
          },
          {
            q: 'How do we migrate our existing client list from Excel?',
            a: 'Upload your existing Excel master directly in Clients -> Import Excel or call our migration desk on +91 98239 94723 for guided assistance.',
          },
        ],
      }}
    />
  );
}

export function GstComplianceSoftwarePage() {
  return (
    <TopicLandingTemplate
      activePath="/gst-compliance-software"
      spec={{
        eyebrow: 'GST COMPLIANCE & QRMP SOFTWARE FOR CAS',
        h1: 'Automate GSTR-1, GSTR-3B, QRMP IFF, PMT-06 & CMP-08 across all GST clients',
        lead: 'Separate Monthly, QRMP Quarterly, and Composition taxpayers cleanly so staff never miss an IFF cutoff, challan due date, or annual GSTR-9/9C reconciliation.',
        primaryCtaLabel: 'Automate GST Deadlines',
        previewWidget: 'vault',
        highlights: [
          { metric: '100%', label: 'Duplicate-period protection' },
          { metric: 'QRMP', label: 'Monthly vs Quarterly auto-split' },
          { metric: 'Chrome', label: 'Direct GST portal filing sync' },
        ],
        workflowsTitle: 'Structured GST practice tracking for high-volume compliance teams',
        workflowsSubtitle:
          'Every GSTIN stays tagged by registration type and filing preference so monthly compliance runs smoothly even with 500+ clients.',
        workflows: [
          {
            title: 'QRMP vs Monthly Auto-Tagging',
            desc: 'Generate GSTR-1/3B Monthly only for Regular Monthly GSTINs and IFF, PMT-06, and Quarterly 3B exclusively for QRMP clients.',
          },
          {
            title: 'Composition CMP-08 & GSTR-4',
            desc: 'Dedicated quarterly CMP-08 and yearly GSTR-4 schedules tracked separately from regular taxpayers.',
          },
          {
            title: 'WhatsApp Document Collection Alerts',
            desc: 'Send automatic sales/purchase register reminders to clients 5 days before the 11th and 20th cutoffs.',
          },
          {
            title: 'Filing Verification & Proof Archive',
            desc: 'Verify GST return filings directly via the EASYFIRMS Portal Sync Chrome Extension or ARN acknowledgement PDFs.',
          },
          {
            title: 'GSTR-9 & 9C Checklists',
            desc: 'Assign standardized annual GST audit and reconciliation checklists to junior articles with manager sign-off.',
          },
          {
            title: 'Masked GST Portal Credentials',
            desc: 'Articles verify filings cleanly while raw GST portal passwords stay encrypted and masked per RBAC policy.',
          },
        ],
        faqs: [
          {
            q: 'Does EASYFIRMS avoid creating duplicate GSTR-1 tasks for the same period?',
            a: 'Yes. Database-level period uniqueness ensures the same client, GST task, and period can never be duplicated even if bulk generation runs twice.',
          },
          {
            q: 'Can we verify GST portal filings directly?',
            a: 'Yes. Teams can either upload the GST ARN acknowledgement receipt for proof checks or enable EASYFIRMS Portal Sync for direct portal status confirmation.',
          },
        ],
      }}
    />
  );
}

export function TaxAuditTaskManagementPage() {
  return (
    <TopicLandingTemplate
      activePath="/tax-audit-task-management"
      spec={{
        eyebrow: 'INCOME TAX, TDS & 44AB AUDIT MANAGEMENT',
        h1: 'Track Section 44AB Tax Audits, ITR filings, 24Q/26Q TDS & DSC expiries in real time',
        lead: 'Give partners live visibility into every Form 3CA/3CB/3CD audit checklist, ITR-V verification status, quarterly Advance Tax instalment, and ROC AOC-4/MGT-7 deadline.',
        primaryCtaLabel: 'Start Audit Season Free Trial',
        previewWidget: 'team',
        highlights: [
          { metric: '44AB', label: 'Structured audit checklists' },
          { metric: 'TDS/TCS', label: '24Q · 26Q · 27Q · 27EQ rules' },
          { metric: 'DSC', label: 'Proactive token expiry radar' },
        ],
        workflowsTitle: 'Eliminate peak-season bottlenecks across Income Tax and ROC teams',
        workflowsSubtitle:
          'Standardize checklists across partners and articles so audit sign-offs and ITR uploads never slip on technicalities.',
        workflows: [
          {
            title: 'Tax Audit & Statutory Audit Flows',
            desc: 'Break Form 3CD, tax audit, and statutory audit milestones into clear article-level subtasks with completion timestamps.',
          },
          {
            title: 'Successor Compliance Triggers',
            desc: 'Automatically queue client billing or ITR filing immediately after Tax Audit Form 3CD or financial statements are marked Completed.',
          },
          {
            title: 'Advance Tax & SFT Reminders',
            desc: 'Never overlook June, September, December, or March Section 211 advance tax instalments across corporate and HNI clients.',
          },
          {
            title: 'PAN, DIN & DSC Token Vault',
            desc: 'Track director DINs and Class-3 DSC token expiry dates with encrypted DSC passwords inside Contact Persons.',
          },
          {
            title: 'Article Attendance & Work Timers',
            desc: 'Monitor active billable hours spent on complex tax scrutiny, appeals, and statutory audits across every team member.',
          },
          {
            title: 'MCA & LLP Annual Filings',
            desc: 'Keep AOC-4, MGT-7, DPT-3, Form 8, and Form 11 on schedule with firm-wide deadline views.',
          },
        ],
        faqs: [
          {
            q: 'Can we create successor tasks automatically when an audit finishes?',
            a: 'Yes. Configure Successor Task Rules so completing ITR Tax Audit or Statutory Audit automatically queues follow-up filings or billing tasks.',
          },
          {
            q: 'Does EASYFIRMS support ITR-V acknowledgement verification?',
            a: 'Yes. Upload ITR-V receipts to validate PAN, Assessment Year, and acknowledgement number automatically and archive the proof in cloud storage.',
          },
        ],
      }}
    />
  );
}

export function CaFirmBillingSoftwarePage() {
  return (
    <TopicLandingTemplate
      activePath="/ca-firm-billing-software"
      spec={{
        eyebrow: 'CA FIRM BILLING, INVOICES & TIME TRACKING',
        h1: 'Turn every completed return and audit hour into clean CA firm billing',
        lead: 'Track retainer fee packages, auto-bill completed tasks, log client out-of-pocket challan expenses, track staff time entries, and email PDF receipts with one click.',
        primaryCtaLabel: 'Streamline Firm Billing',
        previewWidget: 'team',
        highlights: [
          { metric: 'PDF', label: 'Branded receipts & invoices' },
          { metric: 'Retainer', label: 'Client fee package tracking' },
          { metric: 'Zero GST', label: 'On EASYFIRMS software plans' },
        ],
        workflowsTitle: 'Complete revenue & workload control built for CA partners',
        workflowsSubtitle:
          'Stop losing billable advisory hours and unbilled ROC/GST disbursements across notebooks and scattered spreadsheets.',
        workflows: [
          {
            title: 'Completed Tasks Billing Queue',
            desc: 'Filter tasks marked Completed with Fees Status = Not Billed so no completed filing ever goes uninvoiced.',
          },
          {
            title: 'Retainer Packages & Quotations',
            desc: 'Define yearly or monthly client retainer packages and convert approved fee quotations straight into invoices.',
          },
          {
            title: 'Receipts, Payments & Sources',
            desc: 'Track firm Cash, HDFC/ICICI Bank inflows, professional fees, and government challan reimbursements cleanly.',
          },
          {
            title: 'Out-of-Pocket Expense Ledger',
            desc: 'Tag stamp duty, MCA fees, and travel expenses directly to a client so they roll cleanly into the next invoice.',
          },
          {
            title: 'Live Staff Timers & Profitability',
            desc: 'Compare hours logged by senior managers and articles against client retainer fees to identify under-priced accounts.',
          },
          {
            title: 'One-Click Brevo Email Receipts',
            desc: 'Send professional fee receipt confirmations and downloadable PDF statements directly to client contacts.',
          },
        ],
        faqs: [
          {
            q: 'Can we track whether a task has been billed or paid?',
            a: 'Yes. Every task shows real-time fee status (Not Billed, Billed, Paid) and fee amount directly inside the Task List.',
          },
          {
            q: 'Does EASYFIRMS charge per user for billing & timesheets?',
            a: 'No. Starter Practice starts at ₹4,999/year flat (no GST) with up to 5 users, scaling smoothly to Growth and Scale tiers.',
          },
        ],
      }}
    />
  );
}

export function TdsComplianceSoftwarePage() {
  return (
    <TopicLandingTemplate
      activePath="/tds-return-filing-software"
      spec={{
        eyebrow: 'TDS RETURN & TRACES COMPLIANCE SOFTWARE',
        h1: 'Manage Form 24Q, 26Q, 27Q, Challan 281 & Form 16/16A across all TAN clients',
        lead: 'Track monthly 7th challan reminders, quarterly TRACES return preparation checklists, Form 16/16A distribution status, and encrypted TAN/TRACES credentials from one CA workspace.',
        primaryCtaLabel: 'Automate TDS Workflows',
        previewWidget: 'tasks',
        highlights: [
          { metric: '24Q/26Q', label: 'All quarterly TDS & TCS forms' },
          { metric: '7th Alert', label: 'Automated challan follow-ups' },
          { metric: 'TRACES', label: 'AES-256 encrypted login vault' },
        ],
        workflowsTitle: 'Zero Section 234E late-filing fees across your deductor roster',
        workflowsSubtitle:
          'Separate monthly challan collection from quarterly return preparation and post-filing Form 16/16A issuance.',
        workflows: [
          {
            title: 'Monthly Challan 281 Due Tracking',
            desc: 'Schedule recurring 7th-of-month deduction and deposit follow-ups for corporate, partnership, and hospital deductors.',
          },
          {
            title: 'Quarterly 24Q, 26Q, 27Q & 27EQ Queue',
            desc: 'Generate quarterly return tasks cleanly with duplicate-period protection and staff assignment by TAN group.',
          },
          {
            title: 'Section 26QB / 26QC Property & Rent TDS',
            desc: 'Track ad-hoc property buyer Form 26QB and individual tenant Form 26QC compliance inside one unified register.',
          },
          {
            title: 'TRACES Portal Credentials Vault',
            desc: 'Encrypt Deductor User ID, Password, and TAN details using server-side AES-256-GCM with team reveal logging.',
          },
          {
            title: 'Form 16 / 16A Issuance Checklists',
            desc: 'Verify CSI downloads, Conso files, and signed Form 16/16A client handoffs before the 15-day statutory cutoff.',
          },
          {
            title: 'Challan Reimbursement Billing',
            desc: 'Tag TDS late-fee reconciliations or additional correction return charges straight into client invoices.',
          },
        ],
        faqs: [
          {
            q: 'Can articles track pending TRACES corrections separately from fresh quarterly returns?',
            a: 'Yes. Create custom Task Categories or tags for TDS Corrections and Conso Downloads alongside standard Q1-Q4 24Q/26Q tasks.',
          },
          {
            q: 'Are client TRACES passwords visible to every employee?',
            a: 'No. Portal passwords stay masked at rest and can be revealed only by roles authorized inside Settings -> Client Portal.',
          },
        ],
      }}
    />
  );
}

export function McaRocCompliancePage() {
  return (
    <TopicLandingTemplate
      activePath="/mca-roc-compliance-software"
      spec={{
        eyebrow: 'MCA, ROC & LLP ANNUAL COMPLIANCE SOFTWARE',
        h1: 'Track AOC-4, MGT-7, ADT-1, DPT-3, DIR-3 KYC & LLP Form 8/11 on one radar',
        lead: 'Purpose-built for Company Secretaries and CA corporate law desks managing CIN/LLPIN masters, director DINs, Class-3 DSC token expiry dates, and annual ROC filing checklists.',
        primaryCtaLabel: 'Manage Corporate Filings',
        previewWidget: 'vault',
        highlights: [
          { metric: 'ROC + LLP', label: 'AOC-4, MGT-7, Form 8 & Form 11' },
          { metric: 'DIN/KYC', label: 'Director DIN & DIR-3 KYC tracker' },
          { metric: 'DSC Radar', label: 'Advance token expiry alerts' },
        ],
        workflowsTitle: 'Keep every Private Limited company and LLP in active compliance',
        workflowsSubtitle:
          'Avoid Rs. 100/day MCA additional fees by connecting director contact masters directly to company filing tasks.',
        workflows: [
          {
            title: 'CIN & LLPIN Master Records',
            desc: 'Maintain incorporation date, authorized capital, AGM cutoff dates, and signatory contacts per corporate entity.',
          },
          {
            title: 'Director DIN & DSC Expiry Tracking',
            desc: 'Monitor every director and designated partner Class-3 DSC expiry date inside Contact Persons with encrypted DSC PINs.',
          },
          {
            title: 'AOC-4, MGT-7, DPT-3 & ADT-1 Flows',
            desc: 'Standardize statutory checklists from Board Meeting Notice and Balance Sheet signing to SRN challan archival.',
          },
          {
            title: 'LLP Form 11 (May) & Form 8 (Oct)',
            desc: 'Bulk-schedule annual LLP compliance tasks across all LLP entities without manual calendar copying.',
          },
          {
            title: 'Physical Register & Minutes Control',
            desc: 'Track inward/outward movement of Share Certificates, Statutory Registers, and signed Minutes Books in Register In/Out.',
          },
          {
            title: 'MCA V3 Portal Password Security',
            desc: 'Store Business/Registered MCA logins and signatory token details safely behind AES-256 encryption.',
          },
        ],
        faqs: [
          {
            q: 'Can we track SRN receipts and MCA challans per company?',
            a: 'Yes. Attach SRN acknowledgement PDFs directly to each MCA task or client document folder inside encrypted cloud storage.',
          },
          {
            q: 'Does EASYFIRMS alert us before director DSC tokens expire?',
            a: 'Yes. The Contact Person -> DSC Status view highlights expired and expiring tokens in advance so renewals happen before AGM season.',
          },
        ],
      }}
    />
  );
}

export function DscVaultSoftwarePage() {
  return (
    <TopicLandingTemplate
      activePath="/dsc-client-vault-software"
      spec={{
        eyebrow: 'AES-256 CLIENT VAULT & DSC TOKEN MANAGER',
        h1: 'Encrypt every client GST, ITR, TRACES & MCA login plus Class-3 DSC expiry date',
        lead: 'Replace plain-text spreadsheet password sheets with server-side AES-256-GCM credential vaults, masked article access, reveal audit logs, and Class-3 Digital Signature expiry tracking.',
        primaryCtaLabel: 'Secure Client Credentials',
        previewWidget: 'vault',
        highlights: [
          { metric: 'AES-256', label: 'GCM server-side encryption' },
          { metric: 'Audit Log', label: 'Every password reveal logged' },
          { metric: 'DSC Pins', label: 'Encrypted signatory token pins' },
        ],
        workflowsTitle: 'Bank-grade taxpayer confidentiality across partners and articles',
        workflowsSubtitle:
          'Give teams speed during filing week while ensuring sensitive government portal logins are never leaked in Excel files.',
        workflows: [
          {
            title: 'Multi-Portal Credential Store',
            desc: 'Store Income Tax, GST, TRACES, MCA V3, DGFT, PF/ESIC, and custom portal usernames/passwords on every client card.',
          },
          {
            title: 'Masked by Default for Junior Staff',
            desc: 'Control credential reveal permissions per role in Settings so interns file tasks cleanly without exporting raw passwords.',
          },
          {
            title: 'Mandatory Reveal Audit Trail',
            desc: 'Every click to view a client portal password writes user identity, timestamp, and client ID to Portal Log.',
          },
          {
            title: 'Chrome Extension Direct Sync',
            desc: 'Connect the EASYFIRMS Portal Sync Chrome Extension to verify GST & Income Tax filing status smoothly.',
          },
          {
            title: 'Director & Partner DSC Vault',
            desc: 'Store DSC serial, holder name, expiry date, USB token custodian, and encrypted PIN inside Contact Persons.',
          },
          {
            title: 'Firm-Isolated Document Buckets',
            desc: 'Archive client PAN, COI, GST Certificate, and signed financials in isolated cloud buckets with instant search.',
          },
        ],
        faqs: [
          {
            q: 'How are passwords stored on EASYFIRMS servers?',
            a: 'All portal credentials and DSC PINs are encrypted server-side with AES-256-GCM before persisting to cloud storage—plain-text passwords are never stored in browser cache or client state.',
          },
          {
            q: 'Can partners inspect who viewed a client Income Tax login?',
            a: 'Yes. Open Clients -> Portal Log anytime to view a filterable audit trail of every credential reveal.',
          },
        ],
      }}
    />
  );
}

export function CloudAccountingCaPage() {
  return (
    <TopicLandingTemplate
      activePath="/cloud-accounting-for-ca-firms"
      spec={{
        eyebrow: 'EASYFIRMS BOOKS · CLOUD GST ACCOUNTING',
        h1: 'Multi-client GST accounting, vouchers & financial reports inside your CA suite',
        lead: 'Switch seamlessly from EASYFIRMS PMS deadlines into EASYFIRMS Books to create GST sales invoices, record purchase bills, monitor cash/bank ledgers, and export Balance Sheets & P&L statements.',
        primaryCtaLabel: 'Explore EASYFIRMS Books',
        previewWidget: 'team',
        highlights: [
          { metric: 'Multi-Org', label: 'Separate client books & FYs' },
          { metric: 'P&L + BS', label: 'Real-time financial statements' },
          { metric: 'PDF Print', label: 'GST tax invoice & ledger PDFs' },
        ],
        workflowsTitle: 'Built for CA offices managing write-up and retainer bookkeeping clients',
        workflowsSubtitle:
          'Manage multiple client organisations and financial years from the same browser workspace as your tax & audit tasks.',
        workflows: [
          {
            title: 'Multi-Organisation & Multi-FY Books',
            desc: 'Create unlimited client accounting organisations segmented by Financial Year cleanly inside the Books suite.',
          },
          {
            title: 'Sales, Purchase, Debit/Credit & Journal Vouchers',
            desc: 'Record full GST-ready tax invoices, receipts, payments, contra transfers, and year-end adjustment journals.',
          },
          {
            title: 'Instant Trial Balance, P&L & Balance Sheet',
            desc: 'Drill from summary schedules straight to ledger transactions without waiting for client Tally backup transfers.',
          },
          {
            title: 'Item Stock & HSN Valuation',
            desc: 'Track inventory SKUs, opening balances, and closing stock valuation alongside GST rate slabs.',
          },
          {
            title: 'Downloadable Voucher & Report PDFs',
            desc: 'Export clean client invoices and financial statement PDFs generated natively by the cloud backend.',
          },
          {
            title: 'Unified Login with Practice Management',
            desc: 'Partners and accounting staff toggle between PMS tasks and Books vouchers from the left product rail.',
          },
        ],
        faqs: [
          {
            q: 'Is EASYFIRMS Books included inside our firm workspace?',
            a: 'Yes. Authenticated firm members can switch between PMS Practice Management and EASYFIRMS Books directly from the workspace rail.',
          },
          {
            q: 'Where are Books vouchers and ledgers saved?',
            a: 'All Books organisations, vouchers, and reports replicate in real time to your firm cloud persistence vault with zero local file corruption risk.',
          },
        ],
      }}
    />
  );
}

