import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from './PublicWebsite';
import { ClientVaultCapabilityPreview, TaskQueueCapabilityPreview } from '../components/landing/LandingShowcaseWidgets';
import { formatINR } from '../lib/api';

const CONTACT_PHONE_RAW = '9823994723';
const CONTACT_PHONE_DISPLAY = '+91 98239 94723';
const CONTACT_PHONE_TEL = 'tel:+919823994723';
const CONTACT_WHATSAPP_URL = 'https://wa.me/919823994723';

/* ============================================================================
 * 1. INTERACTIVE STATUTORY DUE-DATE CALENDARS (GST, INCOME TAX, TDS/TCS)
 * ============================================================================ */

interface StatutoryDeadline {
  id: string;
  dueDate: string;
  form: string;
  title: string;
  periodicity: 'Monthly' | 'Quarterly' | 'Annual';
  applicability: string;
  lateFeeNote: string;
}

type CalendarKind = 'gst' | 'income-tax' | 'tds';

interface CalendarSpec {
  kind: CalendarKind;
  eyebrow: string;
  h1: string;
  lead: string;
  ctaLabel: string;
  deadlines: StatutoryDeadline[];
  faqs: Array<{ q: string; a: string }>;
}

const CALENDAR_SPECS: Record<CalendarKind, CalendarSpec> = {
  gst: {
    kind: 'gst',
    eyebrow: 'GST STATUTORY CALENDAR · FY 2025-26 & 2026-27',
    h1: 'Complete GST due-date calendar for GSTR-1, GSTR-3B, QRMP & CMP-08',
    lead: 'Filter Monthly, QRMP Quarterly, Composition, and Annual GSTR-9/9C compliance dates for every client GSTIN. Generate all recurring GST tasks automatically inside EASYFIRMS with zero duplicate periods.',
    ctaLabel: 'Automate GST Tasks Free',
    deadlines: [
      {
        id: 'gstr7-8',
        dueDate: '10th of Next Month',
        form: 'GSTR-7 / GSTR-8',
        title: 'GST TDS & E-Commerce TCS Return',
        periodicity: 'Monthly',
        applicability: 'Govt deductors & e-commerce operators',
        lateFeeNote: '₹50/day (CGST + SGST) or ₹20/day Nil',
      },
      {
        id: 'gstr1-m',
        dueDate: '11th of Next Month',
        form: 'GSTR-1 (Monthly)',
        title: 'Outward Supplies Statement (Regular Monthly)',
        periodicity: 'Monthly',
        applicability: 'Turnover > ₹5 Cr or Monthly opt-ins',
        lateFeeNote: '₹50/day (₹20/day Nil) · Cap by turnover slab',
      },
      {
        id: 'iff-q',
        dueDate: '13th of M1 & M2',
        form: 'GSTR-1 IFF (QRMP)',
        title: 'Optional Invoice Furnishing Facility',
        periodicity: 'Monthly',
        applicability: 'QRMP taxpayers reporting B2B invoices (Month 1 & 2)',
        lateFeeNote: 'Optional facility (strict 13th cutoff, no extension)',
      },
      {
        id: 'gstr6',
        dueDate: '13th of Next Month',
        form: 'GSTR-6',
        title: 'Input Service Distributor (ISD) Return',
        periodicity: 'Monthly',
        applicability: 'Mandatory ISD registrations from April 2025',
        lateFeeNote: '₹50/day per return',
      },
      {
        id: 'gstr3b-m',
        dueDate: '20th of Next Month',
        form: 'GSTR-3B (Monthly)',
        title: 'Monthly Summary Return & Tax Payment',
        periodicity: 'Monthly',
        applicability: 'Regular Monthly GSTINs',
        lateFeeNote: '₹50/day (₹20/day Nil) + 18% p.a. interest',
      },
      {
        id: 'pmt06-q',
        dueDate: '25th of M1 & M2',
        form: 'PMT-06 (QRMP)',
        title: 'Monthly Tax Challan Deposit (QRMP)',
        periodicity: 'Monthly',
        applicability: 'QRMP filers paying Fixed Sum (35%) or Self-Assessment',
        lateFeeNote: '18% p.a. interest on short/late deposit',
      },
      {
        id: 'gstr1-q',
        dueDate: '13th Following Quarter',
        form: 'GSTR-1 (Quarterly)',
        title: 'Quarterly Outward Supplies (Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar)',
        periodicity: 'Quarterly',
        applicability: 'QRMP Quarterly scheme taxpayers',
        lateFeeNote: '₹50/day (₹20/day Nil) · Blocks next filing if unpaid',
      },
      {
        id: 'cmp08',
        dueDate: '18th Following Quarter',
        form: 'CMP-08',
        title: 'Composition Dealer Quarterly Statement & Challan',
        periodicity: 'Quarterly',
        applicability: 'Section 10 Composition taxpayers',
        lateFeeNote: '₹50/day + 18% p.a. interest on delayed tax',
      },
      {
        id: 'gstr3b-q',
        dueDate: '22nd or 24th Following Quarter',
        form: 'GSTR-3B (QRMP)',
        title: 'Quarterly Summary Return (State Group Category X/Y)',
        periodicity: 'Quarterly',
        applicability: '22nd (Western/Southern states incl. MH, GJ, KA) · 24th (DL, UP, North/East)',
        lateFeeNote: '₹50/day (₹20/day Nil) + 18% p.a. interest',
      },
      {
        id: 'itc04',
        dueDate: '25th Apr & 25th Oct',
        form: 'ITC-04',
        title: 'Goods Sent to / Received Back from Job Worker',
        periodicity: 'Annual',
        applicability: 'Half-yearly (Turnover > ₹5 Cr) or Annual 25 Apr (≤ ₹5 Cr)',
        lateFeeNote: 'Mandatory reconciliation for principal manufacturers',
      },
      {
        id: 'gstr4',
        dueDate: '30th April Following FY',
        form: 'GSTR-4',
        title: 'Composition Taxpayer Annual Return',
        periodicity: 'Annual',
        applicability: 'All Composition GSTINs',
        lateFeeNote: '₹50/day (₹20/day Nil) capped at ₹2,000/₹500',
      },
      {
        id: 'gstr9-9c',
        dueDate: '31st December Following FY',
        form: 'GSTR-9 & GSTR-9C',
        title: 'Annual GST Return & Self-Certified Reconciliation',
        periodicity: 'Annual',
        applicability: 'GSTR-9 mandatory > ₹2 Cr · GSTR-9C mandatory > ₹5 Cr',
        lateFeeNote: 'Slab-based ₹50–₹200/day capped at 0.04%–0.50% turnover',
      },
    ],
    faqs: [
      {
        q: 'Which states fall under the 22nd vs 24th QRMP GSTR-3B due date?',
        a: 'Category X states (Maharashtra, Gujarat, Karnataka, Tamil Nadu, Telangana, Kerala, MP, Chhattisgarh, Goa) file quarterly GSTR-3B by the 22nd. Category Y states (Delhi, Haryana, UP, Rajasthan, Punjab, West Bengal, Bihar, Odisha) file by the 24th.',
      },
      {
        q: 'How does EASYFIRMS split Monthly vs QRMP clients automatically?',
        a: 'In EASYFIRMS Clients -> QRMP Preference, each GSTIN is marked Regular Monthly, Regular QRMP Quarterly, or Composition. Bulk task generation creates Monthly 1/3B or Quarterly IFF/PMT-06/CMP-08 tasks cleanly without duplicates.',
      },
    ],
  },
  'income-tax': {
    kind: 'income-tax',
    eyebrow: 'INCOME TAX & AUDIT CALENDAR · AY 2026-27',
    h1: 'Income Tax, Advance Tax & Section 44AB audit due-date calendar',
    lead: 'Track every Section 211 advance tax instalment, Non-Audit vs Tax Audit ITR cutoff, Form 3CA/3CB/3CD upload deadline, Transfer Pricing Form 3CEB, and Belated/Updated ITR-U milestone.',
    ctaLabel: 'Track Audit & ITR Tasks',
    deadlines: [
      {
        id: 'adv-jun',
        dueDate: '15th June',
        form: 'Advance Tax Q1',
        title: '1st Advance Tax Instalment (At least 15% of Estimated Tax)',
        periodicity: 'Quarterly',
        applicability: 'Assessees with net tax liability ≥ ₹10,000 (excl. Sec 44AD/44ADA)',
        lateFeeNote: 'Section 234C interest @ 1% per month for 3 months',
      },
      {
        id: 'sft-61a',
        dueDate: '31st May',
        form: 'Form 61A (SFT)',
        title: 'Statement of Financial Transactions',
        periodicity: 'Annual',
        applicability: 'Tax audit entities accepting cash receipts > ₹2 Lakh, banks, registrars',
        lateFeeNote: '₹500–₹1,000 per day under Section 271FA',
      },
      {
        id: 'itr-non-audit',
        dueDate: '31st July',
        form: 'ITR-1 / 2 / 3 / 4',
        title: 'Income Tax Return (Non-Audit Individuals, HUFs & 44AD/44ADA)',
        periodicity: 'Annual',
        applicability: 'Salaried, capital gains & presumptive business taxpayers',
        lateFeeNote: 'Section 234F: ₹5,000 (₹1,000 if total income ≤ ₹5 Lakh) + 234A',
      },
      {
        id: 'adv-sep',
        dueDate: '15th September',
        form: 'Advance Tax Q2',
        title: '2nd Advance Tax Instalment (Cumulative 45%)',
        periodicity: 'Quarterly',
        applicability: 'All non-exempt advance tax taxpayers',
        lateFeeNote: 'Section 234C 1% p.m. on shortfall below 36%/45%',
      },
      {
        id: 'form-3cd',
        dueDate: '30th September',
        form: 'Form 3CA/3CB/3CD',
        title: 'Section 44AB Tax Audit Report Upload',
        periodicity: 'Annual',
        applicability: 'Businesses & professions liable to Income Tax Audit',
        lateFeeNote: 'Section 271B: 0.5% of turnover or ₹1,50,000 max',
      },
      {
        id: 'itr-audit',
        dueDate: '31st October',
        form: 'ITR-3 / 5 / 6 / 7',
        title: 'Income Tax Return for Companies & Tax Audit Assessees',
        periodicity: 'Annual',
        applicability: 'Corporate assessees, audited firms & Trusts (Form 10B/10BB earlier)',
        lateFeeNote: 'Section 234F fee + disallowance of loss carry-forward',
      },
      {
        id: 'tp-3ceb',
        dueDate: '31st October / 30th Nov',
        form: 'Form 3CEB & TP ITR',
        title: 'Transfer Pricing Report (31 Oct) & TP Assessee ITR (30 Nov)',
        periodicity: 'Annual',
        applicability: 'International or specified domestic transactions u/s 92E',
        lateFeeNote: '₹1,00,000 penalty under Section 271BA for delayed Form 3CEB',
      },
      {
        id: 'adv-dec',
        dueDate: '15th December',
        form: 'Advance Tax Q3',
        title: '3rd Advance Tax Instalment (Cumulative 75%)',
        periodicity: 'Quarterly',
        applicability: 'Companies, partnership firms, and individuals/HUFs',
        lateFeeNote: 'Section 234C interest for 3 months',
      },
      {
        id: 'belated-rev',
        dueDate: '31st December',
        form: 'Belated / Revised ITR',
        title: 'Last Date for Belated Sec 139(4) & Revised Sec 139(5) Return',
        periodicity: 'Annual',
        applicability: 'All taxpayers revising errors or filing belated returns for the AY',
        lateFeeNote: 'After 31 Dec only ITR-U with 25%–50% additional tax is permitted',
      },
      {
        id: 'adv-mar',
        dueDate: '15th March',
        form: 'Advance Tax Q4',
        title: '4th Advance Tax Instalment (100% incl. Sec 44AD/44ADA)',
        periodicity: 'Quarterly',
        applicability: 'All assessees including presumptive businesses',
        lateFeeNote: '1% for 1 month + Section 234B interest from 1 April if < 90% paid',
      },
    ],
    faqs: [
      {
        q: 'Can EASYFIRMS automatically create Billing or ITR tasks after Form 3CD finishes?',
        a: 'Yes. Using Successor Task Rules in EASYFIRMS, marking Tax Audit Form 3CD as Completed can automatically queue the client ITR filing task and fee invoice draft.',
      },
      {
        q: 'How are ITR-V receipts verified across hundreds of clients?',
        a: 'Staff upload the downloaded ITR-V PDF to the task record; EASYFIRMS validates PAN, Assessment Year, and acknowledgement number and archives proof directly to encrypted cloud storage.',
      },
    ],
  },
  tds: {
    kind: 'tds',
    eyebrow: 'TDS & TCS COMPLIANCE CALENDAR · TRACES',
    h1: 'TDS challan 281, Form 24Q/26Q/27Q & Form 16/16A due-date calendar',
    lead: 'Never miss monthly Section 281 TDS payment cutoffs, quarterly 24Q/26Q/27Q/27EQ statements, Form 16/16A certificate downloads, or Section 26QB/26QC property/rent filings.',
    ctaLabel: 'Automate TDS Deadlines',
    deadlines: [
      {
        id: 'tds-pay-m',
        dueDate: '7th of Next Month',
        form: 'Challan ITNS 281',
        title: 'Monthly TDS & TCS Deposit (Apr–Feb Deductions)',
        periodicity: 'Monthly',
        applicability: 'All non-government deductors & collectors',
        lateFeeNote: '1.5% per month or part of month (Section 201(1A)) from deduction date',
      },
      {
        id: 'tds-pay-mar',
        dueDate: '30th April',
        form: 'Challan ITNS 281 (Mar)',
        title: 'March Deduction TDS Deposit Cutoff',
        periodicity: 'Annual',
        applicability: 'March salary, contractor, rent, and professional deductions',
        lateFeeNote: '30% expense disallowance u/s 40(a)(ia) + 1.5% p.m. interest',
      },
      {
        id: 'tds-26qb',
        dueDate: '30 Days from Month End',
        form: 'Form 26QB / 26QC / 26QD',
        title: 'Challan-cum-Statement (Immovable Property, Rent > ₹50k, Sec 194M)',
        periodicity: 'Monthly',
        applicability: 'Property buyers ≥ ₹50 Lakh (194IA) & individual rent payers (194IB)',
        lateFeeNote: '₹200/day u/s 234E + 1%–1.5% p.m. interest',
      },
      {
        id: 'tcs-q',
        dueDate: '15th Jul / Oct / Jan & 15th May',
        form: 'Form 27EQ (TCS)',
        title: 'Quarterly Tax Collected at Source Statement',
        periodicity: 'Quarterly',
        applicability: 'TCS collectors under Sec 206C (scrap, motor vehicles, LRS, overseas tour)',
        lateFeeNote: '₹200/day u/s 234E capped at TCS amount',
      },
      {
        id: 'tds-q1',
        dueDate: '31st July',
        form: 'Form 24Q / 26Q / 27Q (Q1)',
        title: 'Quarter 1 TDS Statements (April–June)',
        periodicity: 'Quarterly',
        applicability: 'Salary (24Q), Resident Non-Salary (26Q), NRI Payments (27Q)',
        lateFeeNote: '₹200/day u/s 234E + ₹10,000–₹1,00,000 penalty u/s 271H',
      },
      {
        id: 'form16a-q1',
        dueDate: '15th Aug / Nov / Feb & 15th Jun',
        form: 'Form 16A Certificates',
        title: 'Quarterly Non-Salary TDS Certificates via TRACES',
        periodicity: 'Quarterly',
        applicability: 'Mandatory download & issuance within 15 days of return cutoff',
        lateFeeNote: '₹500/day default penalty under Section 272A(2)(g)',
      },
      {
        id: 'tds-q2',
        dueDate: '31st October',
        form: 'Form 24Q / 26Q / 27Q (Q2)',
        title: 'Quarter 2 TDS Statements (July–September)',
        periodicity: 'Quarterly',
        applicability: 'All active TAN deductors',
        lateFeeNote: '₹200/day mandatory fee under Section 234E',
      },
      {
        id: 'tds-q3',
        dueDate: '31st January',
        form: 'Form 24Q / 26Q / 27Q (Q3)',
        title: 'Quarter 3 TDS Statements (October–December)',
        periodicity: 'Quarterly',
        applicability: 'All active TAN deductors',
        lateFeeNote: '₹200/day mandatory fee under Section 234E',
      },
      {
        id: 'tds-q4',
        dueDate: '31st May',
        form: 'Form 24Q / 26Q / 27Q (Q4)',
        title: 'Quarter 4 TDS Statements (January–March)',
        periodicity: 'Quarterly',
        applicability: 'Final quarter reconciliation including annual salary annexure II',
        lateFeeNote: '₹200/day u/s 234E · Delays Form 16 issuance',
      },
      {
        id: 'form16-annual',
        dueDate: '15th June',
        form: 'Form 16 (Part A & B)',
        title: 'Annual Salary TDS Certificates to Employees',
        periodicity: 'Annual',
        applicability: 'Employers deducting tax u/s 192',
        lateFeeNote: '₹500/day default penalty under Section 272A(2)(g)',
      },
    ],
    faqs: [
      {
        q: 'Can we store TAN numbers and TRACES portal logins securely per client?',
        a: 'Yes. Every client card in EASYFIRMS stores TAN alongside AES-256 encrypted Income Tax and TRACES credentials with role-based reveal logging.',
      },
      {
        q: 'How do teams avoid forgetting monthly 7th challan follow-ups?',
        a: 'Enable monthly recurring TDS Challan tasks paired with scheduled WhatsApp reminders 3 days before the 7th so clients deposit challan amounts on time.',
      },
    ],
  },
};

export function StatutoryDueDateCalendarPage({ kind }: { kind: CalendarKind }) {
  const spec = CALENDAR_SPECS[kind];
  const [periodFilter, setPeriodFilter] = useState<'All' | 'Monthly' | 'Quarterly' | 'Annual'>('All');
  const [query, setQuery] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spec.deadlines.filter((item) => {
      if (periodFilter !== 'All' && item.periodicity !== periodFilter) return false;
      if (!q) return true;
      return `${item.dueDate} ${item.form} ${item.title} ${item.applicability} ${item.lateFeeNote}`.toLowerCase().includes(q);
    });
  }, [spec.deadlines, periodFilter, query]);

  const calendarNav = [
    { path: '/tools/gst-due-date-calendar', label: 'GST Due-Date Calendar', active: kind === 'gst' },
    { path: '/tools/income-tax-due-date-calendar', label: 'Income Tax & Audit Calendar', active: kind === 'income-tax' },
    { path: '/tools/tds-due-date-calendar', label: 'TDS & TCS Calendar', active: kind === 'tds' },
    { path: '/tools/gst-calculators', label: 'GST & Late Fee Calculators', active: false },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-12 space-y-10">
        {/* Header & CTA */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/" className="hover:text-indigo-700 dark:hover:text-indigo-300">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/tools" className="hover:text-indigo-700 dark:hover:text-indigo-300">Tools</Link>
            <span aria-hidden="true">/</span>
            <span className="text-slate-700 dark:text-slate-200 font-medium">{spec.eyebrow}</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <h1
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                {spec.h1}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {spec.lead}
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>{spec.ctaLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
              <Link
                to="/tools/gst-calculators"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold hover:border-indigo-400 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Calculators</span>
              </Link>
            </div>
          </div>

          {/* Calendar Cross Navigation */}
          <div className="flex flex-wrap gap-2 pt-2">
            {calendarNav.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  item.active
                    ? 'bg-indigo-800 border-indigo-800 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </section>

        {/* Interactive Filter Bar & Statutory Table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
              {(['All', 'Monthly', 'Quarterly', 'Annual'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setPeriodFilter(period)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    periodFilter === period
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-80">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by form, section, or due date..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-950 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-slate-500 whitespace-nowrap">
                {filtered.length} rules
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-5">Due Date</th>
                  <th className="py-3.5 px-5">Form / Return</th>
                  <th className="py-3.5 px-5">Obligation &amp; Applicability</th>
                  <th className="py-3.5 px-5">Frequency</th>
                  <th className="py-3.5 px-5">Late Fee / Interest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-5 text-center text-slate-500">
                      No statutory deadlines matched "{query}". Clear the search or switch back to All.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                      <td className="py-4 px-5 font-mono-tabular font-semibold text-indigo-800 dark:text-indigo-300 whitespace-nowrap">
                        {row.dueDate}
                      </td>
                      <td className="py-4 px-5 font-display font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {row.form}
                      </td>
                      <td className="py-4 px-5">
                        <div className="font-semibold text-slate-900 dark:text-white">{row.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{row.applicability}</div>
                      </td>
                      <td className="py-4 px-5 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                        {row.periodicity}
                      </td>
                      <td className="py-4 px-5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {row.lateFeeNote}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Automation CTA Banner */}
        <section className="rounded-2xl bg-[#0F172A] text-white p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-slate-800">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-400">
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span>ZERO DUPLICATE PERIODS · AUTOMATIC RECURRING TASKS</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold">
              Turn this static checklist into automated client deadlines
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Import your client Excel master once and let EASYFIRMS assign every return, challan reminder, and audit subtask across partners and articles. Plans start at ₹4,999/year with zero GST.
            </p>
          </div>
          <Link
            to="/register"
            className="px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Start 7-Day Free Trial</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        </section>

        {/* FAQs */}
        <section className="space-y-4 max-w-4xl">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Frequently asked compliance calendar questions
          </h2>
          <div className="space-y-3">
            {spec.faqs.map((faq, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={faq.q}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

/* ============================================================================
 * 2. COMPARISON PAGES (EASYFIRMS VS EXCEL & FLAT PRICING VS PER-USER)
 * ============================================================================ */

export function CompareVsExcelPage() {
  const rows = [
    {
      area: 'Recurring Monthly / QRMP Task Creation',
      easyfirms: 'Automatic bulk period creation with database-level duplicate guards',
      excel: 'Manual copy-paste across sheets every month; skipped GSTINs stay unnoticed',
    },
    {
      area: 'GST / ITR / TRACES / MCA Passwords',
      easyfirms: 'Server-side AES-256-GCM encryption, masked by default, reveal audit log',
      excel: 'Plain-text columns inside shared Excel or desktop sticky notes',
    },
    {
      area: 'Document Proofs & Working Papers',
      easyfirms: 'Isolated firm cloud storage (TrigisAPI + Cloudflare R2/D1 failover)',
      excel: 'Scattered across staff WhatsApp chats and local office drives',
    },
    {
      area: 'Unbilled Completed Tasks Leakage',
      easyfirms: 'Completed tasks auto-surface in Billing Queue with Not Billed status',
      excel: 'Manual cross-checking between tax sheets and tally invoices at month-end',
    },
    {
      area: 'Director DSC & DIN Expiry Tracking',
      easyfirms: 'Dedicated DSC Expiry Radar with advance due alerts',
      excel: 'Discovered on filing night when token throws an expired error',
    },
    {
      area: '5-Minute Onboarding Speed',
      easyfirms: 'Direct XLSX Master Import validating PAN, GSTIN, File No & QRMP status',
      excel: 'Requires rebuilding formulas whenever new columns or staff join',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1">
        <section className="border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900/50">
          <div className="max-w-7xl mx-auto px-6 py-16 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold tracking-wider text-indigo-800 dark:text-indigo-300">
                EASYFIRMS VS EXCEL &amp; WHATSAPP
              </p>
              <h1
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                Why Indian CA firms replace spreadsheet trackers with EASYFIRMS PMS
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Spreadsheets work at 25 clients—then break when QRMP cycles, article handoffs, portal password leaks, and unbilled retainers pile up. Move your existing Excel master into EASYFIRMS in five minutes.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Import Excel Master Free (7-Day Trial)</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
                <a
                  href={CONTACT_PHONE_TEL}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono-tabular font-semibold whitespace-nowrap shrink-0"
                >
                  <Phone className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Migration Help {CONTACT_PHONE_DISPLAY}</span>
                </a>
              </div>
            </div>
            <div className="lg:col-span-6">
              <TaskQueueCapabilityPreview />
            </div>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-6 py-16 space-y-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Side-by-side workflow comparison
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
              Keep the speed of Excel bulk imports without fragile formulas, lost working papers, or exposed taxpayer passwords.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <th className="py-4 px-5 font-display font-bold text-slate-600 dark:text-slate-300">Practice Workflow</th>
                  <th className="py-4 px-5 font-display font-bold text-indigo-900 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/30">
                    EASYFIRMS PMS
                  </th>
                  <th className="py-4 px-5 font-display font-bold text-slate-500">Excel &amp; WhatsApp Groups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr key={r.area} className="align-top">
                    <td className="py-4 px-5 font-semibold text-slate-900 dark:text-white">{r.area}</td>
                    <td className="py-4 px-5 bg-indigo-50/25 dark:bg-indigo-950/15 text-teal-800 dark:text-teal-300 font-medium">
                      <span className="inline-flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>{r.easyfirms}</span>
                      </span>
                    </td>
                    <td className="py-4 px-5 text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-start gap-2">
                        <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <span>{r.excel}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

export function CompareFlatPricingPage() {
  const [teamUsers, setTeamUsers] = useState(10);
  const [clientCount, setClientCount] = useState(400);

  const easyfirmsTier =
    teamUsers <= 5 && clientCount <= 500
      ? { name: 'Starter Practice', price: 4999 }
      : teamUsers <= 15 && clientCount <= 1000
      ? { name: 'Growth Firm', price: 10999 }
      : { name: 'Scale Practice (Unlimited Users)', price: 19999 };

  // Conservative industry average: ₹1,800/user/year + 18% GST
  const perUserMarketCost = Math.round(teamUsers * 1800 * 1.18);
  const annualSavings = Math.max(0, perUserMarketCost - easyfirmsTier.price);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-14 space-y-12">
        <section className="max-w-3xl space-y-4">
          <p className="text-xs font-semibold tracking-wider text-teal-700 dark:text-teal-400">
            FLAT FIRM PRICING VS PER-USER SURCHARGES
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ textWrap: 'balance' }}
          >
            Stop paying extra SaaS fees every time a new article joins your CA firm
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Most practice management tools bill per seat plus 18% GST—penalizing growing CA offices when articles, paid assistants, and audit interns need access. EASYFIRMS charges one flat annual firm fee with zero GST.
          </p>
        </section>

        {/* Interactive Cost Comparison Calculator */}
        <section className="grid lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold">Annual Practice Cost Calculator</h2>
              <p className="text-xs text-slate-500 mt-1">Slide your firm size to compare EASYFIRMS vs ₹1,800/user + 18% GST plans.</p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-2">
                  <span>Partners, Staff &amp; Articles</span>
                  <span className="font-mono-tabular text-indigo-800 dark:text-indigo-300">{teamUsers} users</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={35}
                  value={teamUsers}
                  onChange={(e) => setTeamUsers(Number(e.target.value))}
                  className="w-full accent-indigo-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-2">
                  <span>Active GST / ITR Clients</span>
                  <span className="font-mono-tabular text-indigo-800 dark:text-indigo-300">{clientCount} clients</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={2500}
                  step={50}
                  value={clientCount}
                  onChange={(e) => setClientCount(Number(e.target.value))}
                  className="w-full accent-indigo-700"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500">Recommended EASYFIRMS Plan:</span>
              <span className="font-semibold text-teal-700 dark:text-teal-400">{easyfirmsTier.name}</span>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#0F172A] text-white p-6 flex flex-col justify-between gap-6">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
                <div className="text-xs text-teal-400 font-semibold">EASYFIRMS Flat Annual</div>
                <div className="font-mono-tabular text-2xl font-bold mt-2">{formatINR(easyfirmsTier.price)}</div>
                <div className="text-[11px] text-slate-400 mt-1">Zero GST · Flat firm tier</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="text-xs text-slate-400 font-semibold">Typical Per-Seat CA Software</div>
                <div className="font-mono-tabular text-2xl font-bold text-slate-300 line-through mt-2">
                  {formatINR(perUserMarketCost)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Incl. 18% GST on {teamUsers} logins</div>
              </div>
            </div>

            <div className="rounded-xl bg-teal-950/60 border border-teal-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-teal-300 font-semibold">Estimated Yearly Software Savings</div>
                <div className="font-mono-tabular text-2xl font-bold text-white mt-0.5">
                  {formatINR(annualSavings)} saved / yr
                </div>
              </div>
              <Link
                to="/pricing"
                className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 text-center transition-colors"
              >
                Compare All Plans
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

/* ============================================================================
 * 3. CITY-SPECIFIC CA PRACTICE LANDING PAGES (MUMBAI, DELHI, BENGALURU, AHMEDABAD)
 * ============================================================================ */

export type CitySlug = 'mumbai' | 'delhi' | 'bengaluru' | 'ahmedabad';

interface CitySpec {
  cityLabel: string;
  regionTag: string;
  h1: string;
  lead: string;
  clusters: string;
  highlights: Array<{ metric: string; label: string }>;
  workflows: Array<{ title: string; desc: string }>;
  faqs: Array<{ q: string; a: string }>;
}

const CITY_SPECS: Record<CitySlug, CitySpec> = {
  mumbai: {
    cityLabel: 'Mumbai & MMR',
    regionTag: 'MUMBAI · NAVI MUMBAI · THANE',
    h1: 'CA Practice Management Software built for Mumbai & MMR tax firms',
    lead: 'Designed for busy Fort, Nariman Point, BKC, Andheri, Thane, and Vashi CA practices managing high-volume monthly GST filings, corporate ROC returns, multi-branch teams, and client portal vaults.',
    clusters: 'BKC, Andheri, Fort, Borivali, Thane & Navi Mumbai CA practices',
    highlights: [
      { metric: '22nd QRMP', label: 'Maharashtra Group-X calendar built-in' },
      { metric: '₹4,999/yr', label: 'Flat firm plan · Zero GST' },
      { metric: 'AES-256', label: 'Encrypted multi-client GST/MCA vault' },
    ],
    workflows: [
      {
        title: 'Multi-Partner Firm Switching',
        desc: 'Run separate practicing firms and LLP advisory entities from one partner dashboard with strict firm-level client and billing isolation.',
      },
      {
        title: 'High-Volume Corporate MCA & GST',
        desc: 'Keep AOC-4, MGT-7, DPT-3, and Monthly GSTR-1/3B schedules visible by manager and article deadline week.',
      },
      {
        title: 'Local Mumbai Onboarding Support',
        desc: 'Direct spreadsheet migration and staff training desk on +91 98239 94723—get 500+ clients live in a single afternoon.',
      },
    ],
    faqs: [
      {
        q: 'Can our Mumbai head office and Thane branch share one cloud workspace?',
        a: 'Yes. EASYFIRMS persists all client documents, portal passwords, and task updates in real-time cloud storage accessible from every branch without local server maintenance.',
      },
      {
        q: 'Does EASYFIRMS follow Maharashtra QRMP GSTR-3B 22nd due dates?',
        a: 'Yes. Regular Monthly, Maharashtra Group-X QRMP (22nd), and Composition CMP-08 schedules are pre-mapped cleanly.',
      },
    ],
  },
  delhi: {
    cityLabel: 'Delhi NCR',
    regionTag: 'NEW DELHI · GURUGRAM · NOIDA',
    h1: 'CA Practice Management Software for Delhi NCR, Gurugram & Noida firms',
    lead: 'Empower Connaught Place, Nehru Place, Laxmi Nagar, Gurugram, and Noida Chartered Accountants with structured Section 44AB tax audit checklists, TRACES TDS tracking, and Group-Y QRMP GST automation.',
    clusters: 'Connaught Place, Laxmi Nagar, Pitampura, Gurugram & Noida CA firms',
    highlights: [
      { metric: '24th QRMP', label: 'NCR Group-Y calendar support' },
      { metric: '44AB', label: 'Form 3CD & ITR-6 audit flows' },
      { metric: 'No Seat Fee', label: 'Unlimited users on Scale tier' },
    ],
    workflows: [
      {
        title: 'Laxmi Nagar to Gurugram Audit Control',
        desc: 'Assign article teams across Delhi, Haryana, and UP client portfolios with daily attendance logs and live task progress timers.',
      },
      {
        title: 'Group-Y QRMP & Interstate GSTINs',
        desc: 'Cleanly segregate Delhi, Gurugram, and Noida GST registrations across Regular Monthly, QRMP, and TDS 24Q/26Q cycles.',
      },
      {
        title: 'Register In/Out Physical File Tracking',
        desc: 'Log original statutory registers, cheque books, and assessment files across office steel cupboards so nothing gets misplaced during scrutiny.',
      },
    ],
    faqs: [
      {
        q: 'How do multi-article firms in Laxmi Nagar and Gurugram control portal password access?',
        a: 'All GST, Income Tax, TRACES, and MCA passwords stay AES-256 encrypted and masked—only authorized Admin/Manager roles can reveal credentials, with full audit timestamps.',
      },
      {
        q: 'Does EASYFIRMS charge per article login for large NCR practices?',
        a: 'Starter (5 users at ₹4,999/yr), Growth (15 users at ₹10,999/yr), and Scale (Unlimited users at ₹19,999/yr) keep costs predictable with zero GST.',
      },
    ],
  },
  bengaluru: {
    cityLabel: 'Bengaluru & Karnataka',
    regionTag: 'BENGALURU · KARNATAKA STARTUP ECOSYSTEM',
    h1: 'CA Software in Bengaluru for startup audits, ROC & GST retainers',
    lead: 'Built for Indiranagar, Koramangala, MG Road, and Jayanagar CA firms serving SaaS startups, D2C brands, and IT exporters with LUT/export GST tracking, ROC compliance, and retainer billing.',
    clusters: 'Koramangala, Indiranagar, MG Road, Whitefield & Mysuru CA firms',
    highlights: [
      { metric: 'ROC + GST', label: 'Startup & SaaS compliance ready' },
      { metric: 'Timers', label: 'Billable advisory hour tracking' },
      { metric: 'Cloud DB', label: 'TrigisAPI + Cloudflare R2 durability' },
    ],
    workflows: [
      {
        title: 'Startup Advisory & Retainer Billing',
        desc: 'Log advisory hours, stamp duty disbursements, and ROC filing fees per founder entity and convert completed milestones straight into PDF invoices.',
      },
      {
        title: 'Export LUT, TDS 27Q & FEMA Checklists',
        desc: 'Standardize recurring foreign remittance 15CA/15CB, 27Q, and annual GSTR-9/9C checklists across startup retainers.',
      },
      {
        title: 'Cloud Accounting Integration (Books)',
        desc: 'Switch directly from PMS task queues into EASYFIRMS Books for client sales invoices, purchase registers, and P&L statements.',
      },
    ],
    faqs: [
      {
        q: 'Can Bengaluru startup CAs track founder DINs and Class-3 DSC expiry dates?',
        a: 'Yes. The Contact Persons DSC Radar tracks director DINs and token expiry dates across all startup companies from one unified screen.',
      },
      {
        q: 'Are retainer out-of-pocket expenses tracked separately?',
        a: 'Yes. Tag MCA challans, stamp fees, and reimbursable expenses directly to any client before generating their monthly invoice.',
      },
    ],
  },
  ahmedabad: {
    cityLabel: 'Ahmedabad & Gujarat',
    regionTag: 'AHMEDABAD · SURAT · VADODARA · RAJKOT',
    h1: 'CA & Tax Practice Software for Ahmedabad, Surat & Gujarat firms',
    lead: 'Trusted across Navrangpura, CG Road, Ring Road Surat, Vadodara, and Rajkot by CA and GST practitioner offices managing textile, diamond, chemical, and MSME QRMP compliance.',
    clusters: 'Navrangpura, SG Highway Ahmedabad, Surat, Vadodara & Rajkot practices',
    highlights: [
      { metric: 'QRMP + CMP-08', label: 'Monthly, Quarterly & Composition' },
      { metric: 'WhatsApp', label: 'Automated client document alerts' },
      { metric: '₹4,999/yr', label: 'Zero GST annual firm subscription' },
    ],
    workflows: [
      {
        title: 'High-Volume MSME & Composition Tracking',
        desc: 'Keep 500–3,000 GST traders and manufacturers cleanly separated across Monthly GSTR-1/3B, QRMP IFF/PMT-06, and Composition CMP-08.',
      },
      {
        title: 'Automated WhatsApp Register Reminders',
        desc: 'Send batch WhatsApp alerts to textile and trading clients on the 5th and 15th so purchase/sales data arrives before filing rush.',
      },
      {
        title: 'Chrome Extension Portal Verification',
        desc: 'Verify GST return filings cleanly without endless manual portal logins and retain ARN filing proofs inside isolated cloud storage.',
      },
    ],
    faqs: [
      {
        q: 'Can tax advocates and GST practitioners in Gujarat import Tally/Excel client lists?',
        a: 'Yes. Upload your Excel client master with PAN, GSTIN, File No, and QRMP status in minutes—or call +91 98239 94723 for migration assistance.',
      },
      {
        q: 'Is there any extra GST charged on top of ₹4,999/year?',
        a: 'No. EASYFIRMS subscription pricing is completely flat with zero GST surcharge.',
      },
    ],
  },
};

export function CityCaSoftwarePage({ city }: { city: CitySlug }) {
  const spec = CITY_SPECS[city];
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const cityLinks: Array<{ slug: CitySlug; path: string; name: string }> = [
    { slug: 'mumbai', path: '/ca-software-mumbai', name: 'Mumbai & MMR' },
    { slug: 'delhi', path: '/ca-software-delhi', name: 'Delhi NCR' },
    { slug: 'bengaluru', path: '/ca-software-bengaluru', name: 'Bengaluru' },
    { slug: 'ahmedabad', path: '/ca-software-ahmedabad', name: 'Ahmedabad & Gujarat' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1">
        <section className="border-b border-slate-200 dark:border-slate-800 bg-gradient-to-b from-[#F4F7FF] via-white to-white dark:from-slate-900 dark:via-slate-950 dark:to-slate-950">
          <div className="max-w-7xl mx-auto px-6 py-16 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-indigo-800 dark:text-indigo-300">
                <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>{spec.regionTag}</span>
              </div>
              <h1
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                {spec.h1}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {spec.lead}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-800 hover:bg-indigo-900 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Start 7-Day Free Trial</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
                <a
                  href={CONTACT_PHONE_TEL}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-tabular font-semibold whitespace-nowrap shrink-0"
                >
                  <Phone className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Call {CONTACT_PHONE_DISPLAY}</span>
                </a>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
                {spec.highlights.map((h) => (
                  <div key={h.label}>
                    <div className="font-mono-tabular text-lg sm:text-xl font-bold text-indigo-900 dark:text-indigo-200">
                      {h.metric}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{h.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              <ClientVaultCapabilityPreview />
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 py-16 space-y-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">REGIONAL PRACTICE FIT</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              Built for {spec.clusters}
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {spec.workflows.map((wf) => (
              <div
                key={wf.title}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6 space-y-2"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-1" />
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{wf.title}</h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{wf.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-6 pb-16 space-y-4">
          <h2 className="font-display text-2xl font-bold text-center">
            Questions from {spec.cityLabel} CA practices
          </h2>
          <div className="space-y-3 pt-4">
            {spec.faqs.map((faq, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={faq.q}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-[#F8FAFC] dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 py-12">
          <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h3 className="font-display text-lg font-bold">Explore EASYFIRMS across major Indian CA hubs</h3>
              <p className="text-xs text-slate-500 mt-1">
                Book a live migration call at {CONTACT_PHONE_DISPLAY} or WhatsApp {CONTACT_PHONE_RAW}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {cityLinks.map((c) => (
                <Link
                  key={c.path}
                  to={c.path}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    c.slug === city
                      ? 'bg-indigo-800 border-indigo-800 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  {c.name}
                </Link>
              ))}
              <a
                href={CONTACT_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                WhatsApp Support
              </a>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
