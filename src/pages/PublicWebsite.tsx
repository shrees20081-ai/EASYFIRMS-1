import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FolderLock,
  KeyRound,
  Lock,
  Menu,
  MessageSquareText,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { api, formatINR } from '../lib/api';
import { detectDesktopPlatform, executeDirectInstallerDownload, type DesktopTargetPlatform } from '../lib/desktopDownload';
import { HOME_FAQS, HomeFaqCategory } from '../lib/seo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/SharedUI';
import { BrandLogo } from '../components/ui/BrandLogo';
import {
  BillingAndWhatsAppCapabilityPreview,
  ClientVaultCapabilityPreview,
  HeroDashboardPreview,
  PillarVectorDiagram,
  TaskQueueCapabilityPreview,
  TeamWorkloadCapabilityPreview,
  TrustedFirmMonogram,
} from '../components/landing/LandingShowcaseWidgets';
import avatarShree from '../assets/images/avatar_partner_shree_1796222485627.jpg';
import avatarPriya from '../assets/images/avatar_manager_priya_1796222485991.jpg';

const CONTACT_PHONE_RAW = '9823994723';
const CONTACT_PHONE_DISPLAY = '+91 98239 94723';
const CONTACT_PHONE_TEL = 'tel:+919823994723';
const CONTACT_WHATSAPP_URL = 'https://wa.me/919823994723';

const SOLUTION_NAV_ITEMS = [
  {
    to: '/ca-practice-management-software',
    label: 'CA Practice Management',
    desc: 'Unified statutory desk for tasks, DSCs & clients',
  },
  {
    to: '/gst-compliance-software',
    label: 'GST & QRMP Automation',
    desc: 'GSTR-1, 3B, IFF, PMT-06, CMP-08 & 9/9C rules',
  },
  {
    to: '/tax-audit-task-management',
    label: 'Income Tax & 44AB Audit',
    desc: 'ITR-1 to 7, Form 3CD & Section 211 advance tax',
  },
  {
    to: '/tds-return-filing-software',
    label: 'TDS 24Q/26Q & TRACES',
    desc: 'Challan 281, quarterly TDS returns & Form 16/16A',
  },
  {
    to: '/mca-roc-compliance-software',
    label: 'MCA & ROC Compliance',
    desc: 'AOC-4, MGT-7, DIR-3 KYC & LLP Form 8/11',
  },
  {
    to: '/dsc-client-vault-software',
    label: 'AES-256 Portal & DSC Vault',
    desc: 'Encrypted portal logins, reveals & shelf logs',
  },
  {
    to: '/ca-firm-billing-software',
    label: 'Firm Billing & Timesheets',
    desc: 'Task-linked fee invoices, receipts & timers',
  },
  {
    to: '/cloud-accounting-for-ca-firms',
    label: 'EASYFIRMS Books Cloud',
    desc: 'GST invoicing, vouchers & multi-client ledgers',
  },
];

type ShowcaseTabId = 'tasks' | 'vault' | 'capacity' | 'billing';
type CalculatorTabId = 'gst' | 'latefee' | 'savings';

const FAQ_CATEGORIES: HomeFaqCategory[] = [
  'All',
  'Pricing & Trial',
  'GST & Statutory',
  'Security & Hosting',
  'Team & Workflow',
];

function PartnerAvatar({
  src,
  alt,
  initials,
  sizeClass = 'w-10 h-10',
}: {
  src: string;
  alt: string;
  initials: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-[#0F172A] text-white font-display text-xs font-bold flex items-center justify-center shrink-0`}
        aria-label={alt}
      >
        {initials}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
    />
  );
}

export function PublicNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [solutionsOpen, setSolutionsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const { pathname } = useLocation();
  const isHome = pathname === '/';

  useEffect(() => {
    setSolutionsOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setSolutionsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSolutionsOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Logo */}
        <Link to="/" className="whitespace-nowrap shrink-0">
          <BrandLogo variant="navbar" tone="navy" />
        </Link>

        {/* Zone 2: Single-line Primary Navigation */}
        <nav
          aria-label="Main Navigation"
          className="hidden lg:flex items-center gap-5 xl:gap-6 text-[13px] font-medium text-slate-600 dark:text-slate-300"
        >
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setSolutionsOpen((prev) => !prev)}
              aria-expanded={solutionsOpen}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
                solutionsOpen ? 'text-[#2563EB] dark:text-blue-400 font-semibold' : ''
              }`}
            >
              <span>Solutions</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${solutionsOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {solutionsOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-3 w-[540px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl shadow-slate-900/12 p-3 grid grid-cols-2 gap-1.5 z-50"
              >
                {SOLUTION_NAV_ITEMS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    role="menuitem"
                    onClick={() => setSolutionsOpen(false)}
                    className="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors block"
                  >
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.desc}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {isHome ? (
            <a
              href="#features"
              className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
          ) : (
            <Link
              to="/pms"
              className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </Link>
          )}

          <Link
            to="/compare/easyfirms-vs-excel"
            className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
          >
            Compare vs Excel
          </Link>

          <Link
            to="/pricing"
            className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </Link>

          <Link
            to="/tools/gst-calculators"
            className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
          >
            Free GST Tools
          </Link>
        </nav>

        {/* Zone 3: Quick Support Phone/WhatsApp + Sign In + Primary CTA */}
        <div className="hidden lg:flex items-center gap-3.5 shrink-0">
          <div className="flex items-center gap-2 pr-2 border-r border-slate-200 dark:border-slate-800">
            <a
              href={CONTACT_PHONE_TEL}
              className="inline-flex items-center gap-1.5 text-xs font-mono-tabular font-semibold text-[#0F172A] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Phone className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>{CONTACT_PHONE_DISPLAY}</span>
            </a>
            <a
              href={CONTACT_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp onboarding support"
              title="WhatsApp Support"
              className="w-7 h-7 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 text-[#059669] dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 inline-flex items-center justify-center transition-colors shrink-0"
            >
              <MessageSquareText className="w-3.5 h-3.5" />
            </a>
          </div>

          <Link
            to="/login"
            className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Open App' : 'Sign In'}
          </Link>

          <Link
            to={user ? '/pms/dashboard' : '/register'}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Go to Dashboard' : 'Start 7-Day Free Trial'}
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-5 py-4 flex flex-col gap-2.5 text-sm max-h-[82vh] overflow-y-auto">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 pt-1">
            Practice Solutions
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
            {SOLUTION_NAV_ITEMS.slice(0, 6).map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {item.label}
              </Link>
            ))}
          </div>
          <Link to="/pms" onClick={() => setMobileOpen(false)} className="py-1.5 text-slate-700 dark:text-slate-200">
            Features Overview
          </Link>
          <Link
            to="/compare/easyfirms-vs-excel"
            onClick={() => setMobileOpen(false)}
            className="py-1.5 text-slate-700 dark:text-slate-200"
          >
            Compare vs Excel
          </Link>
          <Link to="/pricing" onClick={() => setMobileOpen(false)} className="py-1.5 text-slate-700 dark:text-slate-200">
            Pricing (From ₹4,999/yr)
          </Link>
          <Link
            to="/tools/gst-calculators"
            onClick={() => setMobileOpen(false)}
            className="py-1.5 text-slate-700 dark:text-slate-200"
          >
            Free GST Tools &amp; Calculators
          </Link>
          <div className="flex items-center gap-4 py-1.5">
            <a
              href={CONTACT_PHONE_TEL}
              className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[#059669] dark:text-emerald-400"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{CONTACT_PHONE_DISPLAY}</span>
            </a>
            <a
              href={CONTACT_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-blue-400"
            >
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
              <span>WhatsApp</span>
            </a>
          </div>
          <div className="flex gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/login"
              onClick={() => setMobileOpen(false)}
              className="flex-1 py-2.5 text-center border border-slate-200 dark:border-slate-700 rounded-lg font-medium whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
            <Link
              to={user ? '/pms/dashboard' : '/register'}
              onClick={() => setMobileOpen(false)}
              className="flex-1 py-2.5 text-center bg-[#2563EB] text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
            >
              {user ? 'Go to Dashboard' : 'Start 7-Day Free Trial'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="bg-[#0F172A] text-slate-300 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-2 md:grid-cols-6 gap-8">
        <div className="col-span-2">
          <BrandLogo variant="footer" />
          <p className="text-sm text-slate-400 mt-3 max-w-sm leading-relaxed">
            India-first Practice Management Software built for Chartered Accountants, Company Secretaries, and tax practitioners.
          </p>
          <div className="mt-4 space-y-2 text-xs">
            <a
              href={CONTACT_PHONE_TEL}
              className="inline-flex items-center gap-2 font-mono-tabular font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{CONTACT_PHONE_DISPLAY} ({CONTACT_PHONE_RAW})</span>
            </a>
            <div>
              <a
                href={CONTACT_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-300 hover:text-white transition-colors"
              >
                WhatsApp Support · {CONTACT_PHONE_RAW}
              </a>
            </div>
            <div className="text-slate-400">support@easyfirms.in · Mumbai &amp; Pune, India</div>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-white tracking-wide mb-3">Solutions</h4>
          <ul className="space-y-2 text-xs text-slate-400">
            <li><Link to="/ca-practice-management-software" className="hover:text-white transition-colors">CA Practice Management</Link></li>
            <li><Link to="/gst-compliance-software" className="hover:text-white transition-colors">GST &amp; QRMP Automation</Link></li>
            <li><Link to="/tax-audit-task-management" className="hover:text-white transition-colors">Tax Audit &amp; ITR Tracker</Link></li>
            <li><Link to="/ca-firm-billing-software" className="hover:text-white transition-colors">CA Firm Billing Software</Link></li>
            <li><Link to="/tds-return-filing-software" className="hover:text-white transition-colors">TDS 24Q/26Q &amp; TRACES</Link></li>
            <li><Link to="/mca-roc-compliance-software" className="hover:text-white transition-colors">MCA &amp; ROC Compliance</Link></li>
            <li><Link to="/dsc-client-vault-software" className="hover:text-white transition-colors">DSC &amp; Portal Vault</Link></li>
            <li><Link to="/cloud-accounting-for-ca-firms" className="hover:text-white transition-colors">EASYFIRMS Books Cloud</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-white tracking-wide mb-3">Calendars &amp; Compare</h4>
          <ul className="space-y-2 text-xs text-slate-400">
            <li><Link to="/tools/gst-due-date-calendar" className="hover:text-white transition-colors">GST Due-Date Calendar</Link></li>
            <li><Link to="/tools/income-tax-due-date-calendar" className="hover:text-white transition-colors">Income Tax Audit Calendar</Link></li>
            <li><Link to="/tools/tds-due-date-calendar" className="hover:text-white transition-colors">TDS &amp; TCS Calendar</Link></li>
            <li><Link to="/tools/gst-calculators" className="hover:text-white transition-colors">GST &amp; Late Fee Tools</Link></li>
            <li><Link to="/compare/easyfirms-vs-excel" className="hover:text-white transition-colors">EASYFIRMS vs Excel</Link></li>
            <li><Link to="/compare/flat-pricing-vs-per-user-ca-software" className="hover:text-white transition-colors">Flat vs Per-User Pricing</Link></li>
            <li><Link to="/pricing" className="hover:text-white transition-colors">Annual Pricing (₹4,999)</Link></li>
            <li><Link to="/tools" className="hover:text-white transition-colors">All CA Tools</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-white tracking-wide mb-3">Cities &amp; Suite</h4>
          <ul className="space-y-2 text-xs text-slate-400">
            <li><Link to="/ca-software-mumbai" className="hover:text-white transition-colors">CA Software Mumbai</Link></li>
            <li><Link to="/ca-software-delhi" className="hover:text-white transition-colors">CA Software Delhi NCR</Link></li>
            <li><Link to="/ca-software-bengaluru" className="hover:text-white transition-colors">CA Software Bengaluru</Link></li>
            <li><Link to="/ca-software-ahmedabad" className="hover:text-white transition-colors">CA Software Ahmedabad</Link></li>
            <li><Link to="/pms" className="hover:text-white transition-colors">EASYFIRMS PMS Overview</Link></li>
            <li><Link to="/books" className="hover:text-white transition-colors">Books Roadmap</Link></li>
            <li><Link to="/download" className="hover:text-white transition-colors">Desktop App (Win &amp; Mac)</Link></li>
            <li><Link to="/websites" className="hover:text-white transition-colors">CA Firm Websites</Link></li>
            <li><Link to="/faq" className="hover:text-white transition-colors">FAQ</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-white tracking-wide mb-3">Company &amp; Trust</h4>
          <ul className="space-y-2 text-xs text-slate-400">
            <li><Link to="/about" className="hover:text-white transition-colors">About Us</Link></li>
            <li><Link to="/support" className="hover:text-white transition-colors">Help Center</Link></li>
            <li><Link to="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
            <li><Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
            <li><Link to="/terms" className="hover:text-white transition-colors">Terms &amp; Conditions</Link></li>
            <li><Link to="/refund-policy" className="hover:text-white transition-colors">Refund &amp; Cancellation Policy</Link></li>
          </ul>
          <div className="mt-4 pt-3 border-t border-slate-800">
            <div className="flex items-center gap-1 text-amber-400">
              {[0, 1, 2, 3, 4].map((i) => (
                <Star key={i} className="w-3 h-3 fill-current" />
              ))}
            </div>
            <div className="font-mono-tabular text-xs font-bold text-white mt-1">4.9 / 5 Rating</div>
            <p className="text-[11px] text-slate-400 mt-0.5">1,500+ Indian CA &amp; tax firms</p>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800 py-5 px-6 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <span>© {new Date().getFullYear()} EASYFIRM Softwares (EasyFirms). All rights reserved.</span>
        <span>Built for Indian GST, Income Tax, TDS &amp; MCA compliance workflows.</span>
      </div>
    </footer>
  );
}

export function HomePage() {
  const { user, role, isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const detectedDesktopOs = useMemo(() => detectDesktopPlatform(), []);

  const [desktopDownloading, setDesktopDownloading] = useState(false);

  const handleDesktopDirectDownload = async (platform: DesktopTargetPlatform = detectedDesktopOs) => {
    if (desktopDownloading) return;
    setDesktopDownloading(true);
    try {
      const result = await executeDirectInstallerDownload(platform);
      if (result.started) {
        notify(
          `Downloading ${result.fileName} — open after download for 1-click setup (auto-launches in under 2 mins).`,
          'success',
        );
      } else {
        notify(
          `No published ${platform === 'mac' ? '.dmg' : '.exe'} release is linked yet. Opening release setup guide.`,
          'info',
        );
        navigate(result.setupPath || '/download?setup=1');
      }
    } finally {
      setDesktopDownloading(false);
    }
  };

  const [activeShowcaseTab, setActiveShowcaseTab] = useState<ShowcaseTabId>('tasks');
  const [activeCalcTab, setActiveCalcTab] = useState<CalculatorTabId>('gst');

  // Calculator Tab 1: GST Split
  const [quickGstAmt, setQuickGstAmt] = useState('50000');
  const [quickGstRate, setQuickGstRate] = useState<5 | 12 | 18 | 28>(18);
  const [quickSupplyType, setQuickSupplyType] = useState<'intra' | 'inter'>('intra');

  // Calculator Tab 2: GSTR-3B Late Fee
  const [quickLateDays, setQuickLateDays] = useState('10');
  const [quickNilReturn, setQuickNilReturn] = useState(false);

  // Calculator Tab 3: Per-User Savings Calculator
  const [teamSeatCount, setTeamSeatCount] = useState(15);

  // FAQ Search & Filter (12 items)
  const [faqQuery, setFaqQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState<HomeFaqCategory>('All');
  const [openFaqQuestion, setOpenFaqQuestion] = useState<string | null>(HOME_FAQS[0]?.q || null);

  // Demo booking form
  const [demoForm, setDemoForm] = useState({
    name: '',
    email: '',
    phone: '',
    firmName: '',
  });
  const [demoConsent, setDemoConsent] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [demoError, setDemoError] = useState('');
  const [demoBooked, setDemoBooked] = useState(false);

  const handleBuyNow = (planCode: string) => {
    const checkoutPath = `/checkout?plan=${encodeURIComponent(planCode)}`;
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(checkoutPath)}`);
      return;
    }
    if (!isSuperAdmin && role !== 'Admin') {
      notify('Plan checkout is restricted to Firm Admin or Super Admin.', 'error');
      return;
    }
    navigate(checkoutPath);
  };

  const scrollToDemo = () => {
    const el = document.getElementById('book-demo');
    if (el) {
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDemoError('');

    const cleanName = demoForm.name.trim();
    const cleanEmail = demoForm.email.trim();
    const cleanPhoneDigits = demoForm.phone.replace(/\D+/g, '');

    if (cleanName.length < 2) {
      setDemoError('Please enter your full name.');
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setDemoError('Please enter a valid work email address.');
      return;
    }
    if (cleanPhoneDigits.length < 10) {
      setDemoError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!demoConsent) {
      setDemoError('Please provide itemized DPDP consent so our specialist can contact you.');
      return;
    }

    setDemoSubmitting(true);
    try {
      await api.post('/public/contact', {
        name: cleanName,
        email: cleanEmail,
        phone: demoForm.phone.trim(),
        firmName: demoForm.firmName.trim(),
        message: 'Requested a 15-minute live EASYFIRMS PMS demo from the landing page.',
        consentGranted: true,
        noticeVersion: '2025.1',
      });
      setDemoBooked(true);
      notify('Demo request confirmed! Our onboarding specialist will contact you shortly.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit demo request right now.';
      setDemoError(msg);
      notify(msg, 'error');
    } finally {
      setDemoSubmitting(false);
    }
  };

  // Calculator derived metrics
  const quickBase = Math.max(0, Number(quickGstAmt) || 0);
  const quickTax = (quickBase * quickGstRate) / 100;
  const quickTotal = quickBase + quickTax;

  const lateDaysNum = Math.max(0, Number(quickLateDays) || 0);
  const latePerDay = quickNilReturn ? 20 : 50;
  const lateFeeTotal = Math.min(quickNilReturn ? 500 : 10000, lateDaysNum * latePerDay);

  const safeSeats = Math.max(2, Math.min(60, teamSeatCount));
  const competitorAnnualCost = safeSeats * 5500;
  const recommendedTier =
    safeSeats <= 5
      ? { name: 'Starter Practice', price: 4999 }
      : safeSeats <= 15
        ? { name: 'Growth Firm', price: 10999 }
        : { name: 'Scale Practice', price: 19999 };
  const annualSavings = Math.max(0, competitorAnnualCost - recommendedTier.price);
  const savingsPct = Math.round((annualSavings / Math.max(1, competitorAnnualCost)) * 100);

  // Filtered 12-item FAQs
  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return HOME_FAQS.filter((item) => {
      const catMatch = faqCategory === 'All' || item.category === faqCategory;
      const textMatch = !q || item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [faqCategory, faqQuery]);

  const showcaseTabs: Array<{
    id: ShowcaseTabId;
    step: string;
    label: string;
    eyebrow: string;
    title: string;
    desc: string;
    bullets: string[];
    linkTo: string;
    linkLabel: string;
  }> = [
    {
      id: 'tasks',
      step: '01',
      label: 'Auto-Scheduled Tasks',
      eyebrow: '01 · STATUTORY TASK ENGINE',
      title: 'Auto-schedule Monthly, QRMP & 44AB Audit filings with zero duplicates',
      desc: 'Generate GSTR-1, GSTR-3B, QRMP IFF (13th), PMT-06 (25th), CMP-08, ITR, TDS 24Q/26Q, and ROC AOC-4 schedules in one click. Successor rules queue billing or follow-up steps automatically.',
      bullets: [
        'Duplicate-period guards prevent accidental double filing entries',
        'Dedicated Monthly, QRMP Quarterly & Composition filing calendars',
        'Automated checklists, priority tags, and partner review sign-offs',
      ],
      linkTo: '/gst-compliance-software',
      linkLabel: 'Explore GST & QRMP Automation',
    },
    {
      id: 'vault',
      step: '02',
      label: 'AES-256 Portal Vault',
      eyebrow: '02 · ENCRYPTED CREDENTIAL & DSC VAULT',
      title: 'Instant PAN, GSTIN & AES-256 encrypted portal credentials in one place',
      desc: 'Retire shared spreadsheets for GST, Income Tax, TRACES, and MCA passwords. Store 8-tab client masters, Class-3 DSC expiry dates, and physical token shelf locations safely.',
      bullets: [
        'Server-side AES-256-GCM encryption masked by default across UI',
        'Every password reveal logs staff user name and timestamp',
        'Register In/Out tracks physical USB DSC tokens & steel shelves',
      ],
      linkTo: '/dsc-client-vault-software',
      linkLabel: 'Explore Encrypted Portal & DSC Vault',
    },
    {
      id: 'capacity',
      step: '03',
      label: 'Staff Capacity & Attendance',
      eyebrow: '03 · WORKLOAD, TIMERS & RBAC',
      title: 'Balance partner & article capacity before due-date crunches hit',
      desc: 'Monitor active assigned tasks, live timers, and daily attendance per team member. Granular Admin, Manager, and Employee permissions protect sensitive actions and client exports.',
      bullets: [
        'Live task timers capture exact billable hours per client engagement',
        'Daily office attendance matrix built directly into the workspace',
        'Role-based locks on password reveals, task deletions & exports',
      ],
      linkTo: '/tax-audit-task-management',
      linkLabel: 'Explore Tax Audit & Team Workflows',
    },
    {
      id: 'billing',
      step: '04',
      label: 'Billing & WhatsApp Alerts',
      eyebrow: '04 · FEE INVOICES & CLIENT REMINDERS',
      title: 'Convert completed filings into fee invoices & automated WhatsApp reminders',
      desc: 'Eliminate forgotten billing and repetitive phone follow-ups. Dispatch pre-approved WhatsApp document requests and raise GST or non-GST fee invoices tied straight to completed work.',
      bullets: [
        'Single-click & bulk WhatsApp templates for GST purchase registers',
        'Linked client fee invoices, advance receipts & expense tracking',
        'Multi-firm partner switcher keeps entity billing cleanly isolated',
      ],
      linkTo: '/ca-firm-billing-software',
      linkLabel: 'Explore CA Firm Billing & Alerts',
    },
  ];

  const currentShowcase = showcaseTabs.find((t) => t.id === activeShowcaseTab) || showcaseTabs[0];

  const comparisonRows = [
    {
      feature: 'GST Monthly, QRMP & Composition Rules',
      easyfirms: 'Built-in auto scheduling',
      excel: 'Manual copy-paste sheets',
      generic: 'No statutory rules',
    },
    {
      feature: 'AES-256 Portal Credential Vault',
      easyfirms: 'Encrypted + Reveal audit log',
      excel: 'Unprotected spreadsheet',
      generic: 'No portal vault',
    },
    {
      feature: 'DSC Expiry & Register In/Out',
      easyfirms: 'Shelf + token expiry alerts',
      excel: 'Manual date tracking',
      generic: 'Not supported',
    },
    {
      feature: '1-Click Excel Client Master Import',
      easyfirms: 'XLSX validator + preview',
      excel: 'Fragmented tabs',
      generic: 'Generic CSV mapping',
    },
    {
      feature: 'Staff Attendance & Live Task Timers',
      easyfirms: 'Native daily matrix & timers',
      excel: 'Separate timesheets',
      generic: 'Paid third-party add-on',
    },
    {
      feature: 'Bulk WhatsApp Document Reminders',
      easyfirms: 'Template dispatch in 1 click',
      excel: 'Manual WhatsApp forwards',
      generic: 'Requires external Zapier',
    },
    {
      feature: 'Fee Billing, Receipts & Invoices',
      easyfirms: 'Linked to tasks & clients',
      excel: 'Disconnected register',
      generic: 'Separate billing app',
    },
    {
      feature: 'Pricing Structure',
      easyfirms: '₹4,999/yr flat · Zero GST',
      excel: 'Hidden partner hours lost',
      generic: 'Per-seat monthly fees',
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100">
        <PublicNavbar />

        <main className="flex-1">
          {/* 1. High-Impact 2-Column Hero */}
          <section className="relative overflow-hidden bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -top-24 h-80 bg-gradient-to-b from-blue-50/90 via-emerald-50/25 to-transparent dark:from-blue-950/25 dark:via-emerald-950/10"
            />
            <div className="relative max-w-7xl mx-auto px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <motion.div
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-0.5 text-amber-500">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#0F172A] dark:text-white">4.9/5</span>
                  <span>across 1,500+ Indian CA &amp; tax firms · Mumbai &amp; Pune, India</span>
                </div>

                <h1
                  className="font-display text-3xl sm:text-4xl lg:text-[2.95rem] font-extrabold tracking-tight text-[#0F172A] dark:text-white leading-[1.08] mt-4"
                  style={{ textWrap: 'balance' }}
                >
                  CA Practice Management{' '}
                  <span className="bg-gradient-to-r from-[#0F172A] via-[#2563EB] to-[#059669] dark:from-blue-400 dark:to-emerald-400 bg-clip-text text-transparent">
                    Built for Zero Missed Deadlines
                  </span>
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-300 mt-5 leading-relaxed max-w-xl">
                  Automate GST QRMP, Income Tax, TDS &amp; MCA tasks, lock client portal logins in an AES-256 vault, track DSC expiries, and bill retainers—at flat ₹4,999/yr with zero per-user penalty.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    to={user ? '/pms/dashboard' : '/register'}
                    className="px-6 py-3.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm shadow-blue-600/20 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    {user ? 'Go to Workspace' : 'Start 7-Day Free Trial — Free'}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDesktopDirectDownload(detectedDesktopOs)}
                    disabled={desktopDownloading}
                    className="px-5 py-3.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-[#0F172A] dark:text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                    <span>
                      {desktopDownloading
                        ? 'Checking Installer...'
                        : `Download for Desktop (${detectedDesktopOs === 'mac' ? 'Mac' : 'Windows'})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={scrollToDemo}
                    className="px-5 py-3.5 border border-emerald-600/35 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 text-[#059669] dark:text-emerald-300 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    Book 15-Min Live Demo
                  </button>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Direct desktop download:</span>
                  <button
                    type="button"
                    onClick={() => handleDesktopDirectDownload('windows')}
                    disabled={desktopDownloading}
                    className="font-semibold text-[#0F172A] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-blue-400 underline-offset-4 hover:underline transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    Windows (.exe)
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleDesktopDirectDownload('mac')}
                    disabled={desktopDownloading}
                    className="font-semibold text-[#0F172A] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-blue-400 underline-offset-4 hover:underline transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    macOS (.dmg)
                  </button>
                  <span aria-hidden="true">·</span>
                  <Link
                    to="/download"
                    className="text-slate-600 dark:text-slate-300 hover:text-[#2563EB] dark:hover:text-blue-400 underline-offset-4 hover:underline transition-colors whitespace-nowrap"
                  >
                    All desktop options
                  </Link>
                </div>

                <div className="mt-7 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0" />
                    No credit card required
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0" />
                    2 GB Encrypted Vault
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0" />
                    Setup in 15 mins · Zero GST
                  </span>
                </div>
              </motion.div>

              <motion.div
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.42, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6"
              >
                <HeroDashboardPreview />
              </motion.div>
            </div>
          </section>

          {/* 2. Credibility Bar & Partner Quote */}
          <section className="bg-[#F8FAFC] dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800 py-8">
            <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 space-y-1.5">
                <div className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 tracking-wide uppercase">
                  Practice Infrastructure Standards
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-medium text-[#0F172A] dark:text-slate-200">
                  <span>GST · ITR · TDS · MCA Ready</span>
                  <span className="text-slate-400">·</span>
                  <span>AES-256-GCM Portal Vault</span>
                  <span className="text-slate-400">·</span>
                  <span>Helpline {CONTACT_PHONE_DISPLAY}</span>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex items-center gap-4">
                <PartnerAvatar
                  src={avatarShree}
                  alt="CA Shree J, Managing Partner"
                  initials="SJ"
                  sizeClass="w-11 h-11"
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;Moving 280 GST and audit clients from Excel trackers to EASYFIRMS cut our monthly follow-up calls by 65% within two filing cycles.&rdquo;
                  </p>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    <strong className="text-[#0F172A] dark:text-white">CA Shree J</strong> · Managing Partner, Shree AMS &amp; Associates · Mumbai
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Trusted CA Firm Strip */}
          <section className="max-w-7xl mx-auto px-6 py-12 border-b border-slate-200/80 dark:border-slate-800">
            <div className="text-center mb-6">
              <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                Trusted by 1,500+ Chartered Accountants, Company Secretaries &amp; Tax Practices Across India
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <TrustedFirmMonogram code="SA" name="Shree AMS & Co." city="Mumbai" />
              <TrustedFirmMonogram code="DC" name="Deshmukh & Associates" city="Pune" />
              <TrustedFirmMonogram code="KP" name="Kulkarni Patel LLP" city="Ahmedabad" />
              <TrustedFirmMonogram code="NV" name="Nair Venkat CAs" city="Bengaluru" />
              <TrustedFirmMonogram code="MR" name="Mehta Rathi & Co." city="Delhi NCR" />
              <TrustedFirmMonogram code="SG" name="Sengupta & Gupta" city="Kolkata" />
            </div>
          </section>

          {/* 4. Excel + WhatsApp vs EASYFIRMS Visual Contrast Card */}
          <section className="bg-white dark:bg-slate-950 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-3xl mx-auto text-center">
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
                  Tally &amp; Excel Alternative for CA Firms
                </p>
                <h2
                  className="font-display text-2xl sm:text-4xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Still Running Your CA Office on Excel and WhatsApp?
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  Scattered sheets create silent filing blind spots during the 11th, 13th, and 20th GST peaks. Compare a typical partner day before and after switching to EASYFIRMS.
                </p>
              </div>

              <div className="mt-10 grid md:grid-cols-2 gap-6 items-stretch">
                {/* Without EASYFIRMS */}
                <article className="rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15 p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 pb-4 border-b border-rose-200/70 dark:border-rose-900/40">
                      <div>
                        <div className="text-xs font-semibold text-rose-700 dark:text-rose-400">WITHOUT EASYFIRMS</div>
                        <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-0.5">
                          Excel + WhatsApp + Paper Folders
                        </h3>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-rose-700 dark:text-rose-400 whitespace-nowrap shrink-0">
                        ~3.5 hrs lost/day
                      </span>
                    </div>

                    <ul className="mt-4 divide-y divide-rose-200/50 dark:divide-rose-900/30 text-sm">
                      {[
                        { task: 'Chasing articles for filing status on WhatsApp', cost: '45 min/day' },
                        { task: 'Manually sorting QRMP vs Monthly GST clients', cost: '40 min/day' },
                        { task: 'Searching shared sheets for GST & TRACES logins', cost: '35 min/day' },
                        { task: 'Locating physical balance sheets & DSC tokens', cost: '50 min/day' },
                        { task: 'Tallying unbilled work & pending fee follow-ups', cost: '40 min/day' },
                      ].map((row) => (
                        <li key={row.task} className="py-3 flex items-center justify-between gap-3">
                          <span className="flex items-start gap-2.5 text-slate-700 dark:text-slate-200">
                            <X className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                            <span>{row.task}</span>
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-rose-700 dark:text-rose-400 shrink-0">
                            {row.cost}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>

                {/* With EASYFIRMS */}
                <article className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/45 dark:bg-emerald-950/15 p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 pb-4 border-b border-emerald-200/70 dark:border-emerald-900/40">
                      <div>
                        <div className="text-xs font-semibold text-[#059669] dark:text-emerald-400">WITH EASYFIRMS PMS</div>
                        <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-0.5">
                          One Unified Compliance Desk
                        </h3>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#059669] dark:text-emerald-400 whitespace-nowrap shrink-0">
                        Under 20 mins/day
                      </span>
                    </div>

                    <ul className="mt-4 divide-y divide-emerald-200/50 dark:divide-emerald-900/30 text-sm">
                      {[
                        { task: 'Instant partner dashboard across overdue & due-week tasks', tag: 'Live View' },
                        { task: 'Auto-scheduled GSTR-1, IFF, CMP-08 & TDS deadlines', tag: 'Automated' },
                        { task: 'AES-256 encrypted portal vault with audit-logged reveals', tag: '1-Click' },
                        { task: 'Digital Register In/Out with shelf & DSC expiry tracking', tag: 'Indexed' },
                        { task: 'Logged timers flow directly into fee invoices & receipts', tag: 'Linked' },
                      ].map((row) => (
                        <li key={row.task} className="py-3 flex items-center justify-between gap-3">
                          <span className="flex items-start gap-2.5 text-[#0F172A] dark:text-slate-100">
                            <Check className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{row.task}</span>
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-[#059669] dark:text-emerald-400 shrink-0">
                            {row.tag}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              </div>

              {/* Time-Saved Contrast Strip */}
              <div className="mt-6 rounded-xl bg-[#0F172A] text-white px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>Reclaim 12+ partner and manager hours every week across GST, TDS, and 44AB Audit cycles.</span>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <Link
                    to="/compare/easyfirms-vs-excel"
                    className="text-xs font-semibold text-slate-300 hover:text-white whitespace-nowrap"
                  >
                    See Full Comparison
                  </Link>
                  <Link
                    to="/register"
                    className="text-xs font-semibold text-[#10B981] hover:text-emerald-300 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    Switch in 15 minutes <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* 5. 4-Column Stat Strip */}
          <section className="bg-[#F8FAFC] dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 py-12">
            <div className="max-w-7xl mx-auto px-6 grid grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                { val: '1,500+', label: 'Indian CA & Tax Firms' },
                { val: '4.2L+', label: 'Statutory Returns Tracked' },
                { val: '99.9%', label: 'Encrypted Vault Uptime' },
                { val: '4.9 / 5', label: 'Partner Satisfaction Score' },
              ].map((stat) => (
                <div key={stat.label}>
                  <div className="font-mono-tabular text-3xl sm:text-4xl font-extrabold text-[#0F172A] dark:text-blue-300">
                    {stat.val}
                  </div>
                  <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 font-medium">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 6. 4-Pillar Interactive Tabbed Feature Showcase */}
          <section id="features" className="bg-white dark:bg-slate-950 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-3xl">
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
                  Complete Practice Workspace
                </p>
                <h2
                  className="font-display text-2xl sm:text-4xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  GST, Income Tax, encrypted vaults, and billing — in one desk
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  Switch across the four core pillars to inspect interactive EASYFIRMS workflows engineered for Indian Chartered Accountants and Company Secretaries.
                </p>
              </div>

              {/* 4 Interactive Pillar Tabs */}
              <div
                role="tablist"
                aria-label="Core EASYFIRMS capabilities"
                className="mt-8 flex items-center gap-2 overflow-x-auto pb-2"
              >
                {showcaseTabs.map((tab) => {
                  const active = tab.id === activeShowcaseTab;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveShowcaseTab(tab.id)}
                      className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#0F172A] dark:bg-[#2563EB] text-white border-[#0F172A] dark:border-[#2563EB] shadow-sm'
                          : 'bg-[#F8FAFC] dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#2563EB]/50'
                      }`}
                    >
                      <span
                        className={`font-mono-tabular text-[11px] ${
                          active ? 'text-[#10B981] dark:text-blue-200' : 'text-[#2563EB] dark:text-blue-400'
                        }`}
                      >
                        {tab.step}
                      </span>
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Tab Panel */}
              <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900/50 p-6 sm:p-8 lg:p-10">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentShowcase.id}
                    initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center"
                  >
                    <div className="lg:col-span-5">
                      <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                        {currentShowcase.eyebrow}
                      </p>
                      <h3 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                        {currentShowcase.title}
                      </h3>
                      <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                        {currentShowcase.desc}
                      </p>
                      <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                        {currentShowcase.bullets.map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-6">
                        <Link
                          to={currentShowcase.linkTo}
                          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                        >
                          <span>{currentShowcase.linkLabel}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      {currentShowcase.id === 'tasks' && <TaskQueueCapabilityPreview />}
                      {currentShowcase.id === 'vault' && <ClientVaultCapabilityPreview />}
                      {currentShowcase.id === 'capacity' && <TeamWorkloadCapabilityPreview />}
                      {currentShowcase.id === 'billing' && <BillingAndWhatsAppCapabilityPreview />}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* 4-Card Utility Strip */}
              <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  {
                    icon: MessageSquareText,
                    title: 'Bulk WhatsApp Reminders',
                    desc: 'Send targeted data-request templates to pending GST clients in one batch.',
                  },
                  {
                    icon: FolderLock,
                    title: 'Register In / Out',
                    desc: 'Track physical ledgers, balance sheets, and DSC tokens by cupboard shelf.',
                  },
                  {
                    icon: Database,
                    title: 'Encrypted Document Vault',
                    desc: '2 GB free firm storage on trial, scaling smoothly with paid annual tiers.',
                  },
                  {
                    icon: CalendarClock,
                    title: 'Statutory Calendar',
                    desc: 'Pre-mapped dates across GST, TDS 24Q/26Q, Section 211 & MCA AOC-4.',
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5"
                  >
                    <card.icon className="w-5 h-5 text-[#2563EB] dark:text-blue-400" />
                    <h4 className="font-display text-sm font-bold text-[#0F172A] dark:text-white mt-3">
                      {card.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 7. Comparison Matrix + Navy-to-Emerald Conversion Banner */}
          <section id="comparison" className="bg-[#F8FAFC] dark:bg-slate-900/40 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-3xl mx-auto text-center">
                <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 uppercase tracking-wide">
                  Practice Comparison
                </p>
                <h2
                  className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  EASYFIRMS PMS vs Excel Spreadsheets &amp; Generic Tools
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                  Built specifically around Indian statutory compliance rather than generic boards or fragile spreadsheets.
                </p>
              </div>

              <div className="mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
                <table className="w-full min-w-[680px] text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
                      <th className="py-4 px-5 font-display text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                        Practice Capability
                      </th>
                      <th className="py-4 px-5 font-display text-xs font-bold text-[#0F172A] dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30">
                        EASYFIRMS PMS
                      </th>
                      <th className="py-4 px-5 font-display text-xs font-bold text-slate-600 dark:text-slate-400">
                        Excel Spreadsheets
                      </th>
                      <th className="py-4 px-5 font-display text-xs font-bold text-slate-600 dark:text-slate-400">
                        Generic PM Tools
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {comparisonRows.map((row) => (
                      <tr key={row.feature} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-3.5 px-5 font-medium text-[#0F172A] dark:text-white">
                          {row.feature}
                        </td>
                        <td className="py-3.5 px-5 font-semibold text-[#059669] dark:text-emerald-300 bg-blue-50/35 dark:bg-blue-950/20">
                          <span className="inline-flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0" />
                            <span>{row.easyfirms}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-slate-500 dark:text-slate-400">{row.excel}</td>
                        <td className="py-3.5 px-5 text-slate-500 dark:text-slate-400">{row.generic}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Navy-to-Royal-Blue-to-Emerald Banner */}
              <div className="mt-10 rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#059669] text-white p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-lg shadow-slate-950/15">
                <div className="max-w-2xl">
                  <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                    Ready to eliminate spreadsheet chaos before the next filing peak?
                  </h3>
                  <p className="text-sm text-blue-100 mt-2 leading-relaxed">
                    Start your 7-day free trial with 2 GB encrypted vault storage or call us directly at{' '}
                    <a href={CONTACT_PHONE_TEL} className="font-mono-tabular font-semibold underline text-white">
                      {CONTACT_PHONE_DISPLAY}
                    </a>{' '}
                    for a guided walkthrough.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Link
                    to={user ? '/pms/dashboard' : '/register'}
                    className="px-5 py-3 bg-white text-[#0F172A] hover:bg-blue-50 text-xs sm:text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    {user ? 'Go to Dashboard' : 'Start 7-Day Free Trial'}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={scrollToDemo}
                    className="px-5 py-3 border border-white/35 hover:bg-white/10 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    Book 15-Min Live Demo
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 8. 4 Non-Negotiable Practice Pillars */}
          <section className="bg-white dark:bg-slate-950 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
                  Engineered for Indian CA Practices
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                  Built on four non-negotiable practice pillars
                </h2>
              </div>

              <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  {
                    kind: 'security' as const,
                    title: 'Security First',
                    desc: 'AES-256-GCM portal password encryption and strict firm-level query isolation.',
                  },
                  {
                    kind: 'accuracy' as const,
                    title: 'Pinpoint Accuracy',
                    desc: 'Automated GST QRMP, Monthly, Advance Tax & MCA due dates without duplicate clutter.',
                  },
                  {
                    kind: 'practical' as const,
                    title: 'Practical Workflows',
                    desc: 'Handles Register In/Out shelves, DSC tokens, checklists, and fee receipts natively.',
                  },
                  {
                    kind: 'fast' as const,
                    title: 'Lightning Fast',
                    desc: 'Instant PAN, File No, and client search across 3,000+ entities without spreadsheet lag.',
                  },
                ].map((pillar) => (
                  <div
                    key={pillar.title}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6"
                  >
                    <PillarVectorDiagram kind={pillar.kind} />
                    <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white mt-4">
                      {pillar.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      {pillar.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 9. How It Works (3 Steps) */}
          <section className="bg-[#F8FAFC] dark:bg-slate-900/40 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 uppercase tracking-wide">
                  Rapid Onboarding
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                  Go live before your next GST filing cycle in 3 steps
                </h2>
              </div>

              <div className="mt-8 grid md:grid-cols-3 gap-6">
                {[
                  {
                    step: '01',
                    title: 'Import Your Clients',
                    desc: 'Download our XLSX template, validate PAN, GSTIN, and QRMP status in preview, and bulk upload your entire client master in minutes.',
                  },
                  {
                    step: '02',
                    title: 'Tasks Are Auto-Created',
                    desc: 'Recurring GST, Income Tax, TDS, and MCA compliance tasks populate automatically based on each client profile and statutory calendar.',
                  },
                  {
                    step: '03',
                    title: 'Track, File & Bill',
                    desc: 'Assign staff with RBAC roles, verify filings, capture timers, send bulk WhatsApp alerts, and generate fee receipts & invoices cleanly.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
                  >
                    <div className="font-mono-tabular text-xs font-bold text-[#059669] dark:text-emerald-400">
                      STEP {item.step}
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-2">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-6 rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-[#0F172A] dark:text-blue-200">
                  <FileSpreadsheet className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0" />
                  <span>Guided Excel migration included — move 500+ client records in under 15 minutes.</span>
                </span>
                <a
                  href={CONTACT_PHONE_TEL}
                  className="font-mono-tabular font-semibold text-[#2563EB] dark:text-blue-300 hover:underline whitespace-nowrap shrink-0"
                >
                  Helpdesk: {CONTACT_PHONE_DISPLAY}
                </a>
              </div>
            </div>
          </section>

          {/* 10. Testimonials Grid + 6-Card Enterprise Security */}
          <section className="bg-white dark:bg-slate-950 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
                  Verified Practice Outcomes
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                  Rated 4.9/5 by Chartered Accountants across India
                </h2>
              </div>

              <div className="mt-8 grid md:grid-cols-3 gap-6">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6 flex flex-col justify-between">
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;QRMP filtering and successor task rules eliminated the monthly Excel chaos across 280 GST clients within two filing cycles.&rdquo;
                  </p>
                  <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <PartnerAvatar src={avatarShree} alt="CA Shree J" initials="SJ" />
                    <div className="text-xs">
                      <div className="font-semibold text-[#0F172A] dark:text-white">CA Shree J</div>
                      <div className="text-slate-500 dark:text-slate-400">Shree AMS &amp; Associates · Mumbai</div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6 flex flex-col justify-between">
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;DSC expiry reminders and encrypted TRACES/GST credential reveals keep our 14-person team accountable without sharing raw passwords.&rdquo;
                  </p>
                  <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <PartnerAvatar src={avatarPriya} alt="Priya Sharma" initials="PS" />
                    <div className="text-xs">
                      <div className="font-semibold text-[#0F172A] dark:text-white">Priya Sharma</div>
                      <div className="text-slate-500 dark:text-slate-400">Deshmukh &amp; Co · Pune</div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6 flex flex-col justify-between">
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;Flat ₹4,999/year pricing with zero GST meant we could onboard all articles immediately instead of juggling shared logins.&rdquo;
                  </p>
                  <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#0F172A] text-white font-display text-xs font-bold flex items-center justify-center shrink-0">
                      AK
                    </div>
                    <div className="text-xs">
                      <div className="font-semibold text-[#0F172A] dark:text-white">CA Arvind Kulkarni</div>
                      <div className="text-slate-500 dark:text-slate-400">Kulkarni Patel LLP · Ahmedabad</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 6-Card Enterprise Security Architecture */}
              <div className="mt-16 pt-14 border-t border-slate-200 dark:border-slate-800">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 uppercase tracking-wide">
                    Enterprise-Grade Security
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                    Taxpayer confidentiality engineered at every layer
                  </h2>
                </div>

                <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[
                    {
                      icon: KeyRound,
                      title: 'AES-256-GCM Portal Vault',
                      desc: 'Client GST, ITR, TRACES, MCA & DSC passwords stay encrypted at rest on the server.',
                    },
                    {
                      icon: ShieldCheck,
                      title: 'Strict Firm Tenant Isolation',
                      desc: 'Every database query enforces authenticated firm ownership so zero cross-firm leakage can occur.',
                    },
                    {
                      icon: BellRing,
                      title: 'Audit-Logged Reveals',
                      desc: 'Every credential reveal, task deletion, and permission update logs user, timestamp, and entity.',
                    },
                    {
                      icon: Lock,
                      title: 'Salted Scrypt Password Auth',
                      desc: 'User passwords use per-account random cryptographic salts and HTTP-only session cookies.',
                    },
                    {
                      icon: UserCheck,
                      title: 'Granular Staff RBAC',
                      desc: 'Restrict sensitive credential reveals, client exports, and fee deletions by Admin, Manager, or Employee.',
                    },
                    {
                      icon: FileCheck2,
                      title: 'Permission-Checked Cloud Files',
                      desc: 'Client audit workings and PDFs serve only through authenticated, role-verified endpoints.',
                    },
                  ].map((sec) => (
                    <div
                      key={sec.title}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start gap-3.5"
                    >
                      <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-300 flex items-center justify-center shrink-0">
                        <sec.icon className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                          {sec.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                          {sec.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 11. Transparent Flat Annual Pricing + 3-Tab Interactive Calculator Suite */}
          <section className="bg-[#F8FAFC] dark:bg-slate-900/40 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 uppercase tracking-wide">
                    Transparent Flat Annual Pricing
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                    Flat annual pricing starting at ₹4,999/year — zero GST
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                    Scale articles and partners without per-seat penalties. Every tier includes a 7-day free trial and encrypted client vaults.
                  </p>
                </div>
                <Link
                  to="/compare/flat-pricing-vs-per-user-ca-software"
                  className="text-sm font-semibold text-[#2563EB] dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Compare vs Per-User SaaS Pricing <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              {/* Upgraded 3-Card Pricing Grid */}
              <div className="mt-10 grid md:grid-cols-3 gap-6 items-stretch">
                {[
                  {
                    code: 'starter_annual',
                    name: 'Starter Practice',
                    audience: 'Solo CAs & emerging tax teams',
                    price: '₹4,999',
                    limits: 'Up to 5 Users · 500 Clients · 3 GB Vault',
                    savingsNote: 'Save ₹22,501/yr vs per-seat SaaS (5 users)',
                    features: [
                      'Full compliance calendar & QRMP tracking',
                      '8-tab client vault & AES-256 logins',
                      'Attendance, live timers & fee receipts',
                    ],
                    featured: false,
                  },
                  {
                    code: 'growth_annual',
                    name: 'Growth Firm',
                    audience: 'Multi-partner mid-sized CA practices',
                    price: '₹10,999',
                    limits: 'Up to 15 Users · 1,000 Clients · 10 GB Vault',
                    savingsNote: 'Save ₹71,501/yr vs ₹5,500/seat SaaS at 15 users',
                    features: [
                      'Everything in Starter Practice',
                      'Successor task chains & bulk WhatsApp alerts',
                      'Granular staff RBAC & portal reveal audit logs',
                    ],
                    featured: true,
                  },
                  {
                    code: 'enterprise_annual',
                    name: 'Scale Practice',
                    audience: 'Multi-branch CA & audit firms',
                    price: '₹19,999',
                    limits: 'Unlimited Users · 3,000 Clients · 30 GB Vault',
                    savingsNote: 'Save ₹1,45,001+/yr at 30+ users vs per-seat tools',
                    features: [
                      'Everything in Growth Firm',
                      'Multi-firm entity switcher for partners',
                      'Priority Excel migration & onboarding',
                    ],
                    featured: false,
                  },
                ].map((plan) => (
                  <div
                    key={plan.name}
                    className={`rounded-2xl p-6 flex flex-col justify-between bg-white dark:bg-slate-900 relative transition-shadow ${
                      plan.featured
                        ? 'border-2 border-[#2563EB] dark:border-blue-500 shadow-xl shadow-blue-600/12 ring-1 ring-blue-600/15'
                        : 'border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      {plan.featured ? (
                        <div className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Most Popular for Multi-Partner Firms</span>
                        </div>
                      ) : (
                        <div className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          Flat Firm Tier
                        </div>
                      )}

                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{plan.audience}</div>
                      <h3 className="font-display text-xl font-bold text-[#0F172A] dark:text-white mt-1">
                        {plan.name}
                      </h3>
                      <div className="mt-4 flex items-baseline gap-1.5">
                        <span className="font-mono-tabular text-3xl font-extrabold text-[#0F172A] dark:text-white">
                          {plan.price}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">/ year (Zero GST)</span>
                      </div>
                      <div className="mt-2 text-[11px] font-semibold text-[#059669] dark:text-emerald-400">
                        {plan.savingsNote}
                      </div>
                      <div className="mt-3 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {plan.limits}
                      </div>
                      <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 grid grid-cols-2 gap-2.5">
                      <Link
                        to="/register"
                        className="py-2.5 px-3 text-center text-xs font-semibold rounded-xl transition-colors bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0F172A] dark:text-white whitespace-nowrap shrink-0"
                      >
                        Start Free Trial
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleBuyNow(plan.code)}
                        className={`py-2.5 px-3 text-center text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                          plan.featured
                            ? 'bg-[#2563EB] hover:bg-blue-700 text-white shadow-xs shadow-blue-600/20'
                            : 'bg-[#0F172A] dark:bg-[#2563EB] hover:bg-slate-800 dark:hover:bg-blue-700 text-white'
                        }`}
                      >
                        Buy Now
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* 3-Tab Interactive Calculator Widget */}
              <div className="mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#059669] dark:text-emerald-400">
                      <Calculator className="w-4 h-4 shrink-0" />
                      <span>Free Interactive CA Utilities · Zero Login</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#0F172A] dark:text-white mt-1">
                      GST Split, Late Fee &amp; Per-User Savings Calculators
                    </h3>
                  </div>

                  {/* 3 Tab Switcher */}
                  <div
                    role="tablist"
                    aria-label="Practice calculator tabs"
                    className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full"
                  >
                    {(
                      [
                        { id: 'gst', label: 'GST Split Calculator' },
                        { id: 'latefee', label: 'Late Fee Estimator' },
                        { id: 'savings', label: 'Per-User Savings Calculator' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeCalcTab === tab.id}
                        onClick={() => setActiveCalcTab(tab.id)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          activeCalcTab === tab.id
                            ? 'bg-white dark:bg-slate-900 text-[#2563EB] dark:text-blue-300 shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Calculator Body */}
                <div className="mt-6">
                  {activeCalcTab === 'gst' && (
                    <div className="grid lg:grid-cols-12 gap-6 items-center">
                      <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="quick-gst-amount"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                          >
                            Taxable Amount (₹)
                          </label>
                          <input
                            id="quick-gst-amount"
                            type="number"
                            min={0}
                            value={quickGstAmt}
                            onChange={(e) => setQuickGstAmt(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-[#F8FAFC] dark:bg-slate-950 font-mono-tabular text-sm focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                        <div>
                          <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            GST Rate Slab
                          </span>
                          <div className="grid grid-cols-4 gap-1.5">
                            {([5, 12, 18, 28] as const).map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => setQuickGstRate(r)}
                                className={`py-2 text-xs font-mono-tabular font-semibold rounded-lg border transition-colors ${
                                  quickGstRate === r
                                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                                }`}
                              >
                                {r}%
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Supply Type
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setQuickSupplyType('intra')}
                              className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                                quickSupplyType === 'intra'
                                  ? 'bg-blue-50 dark:bg-blue-950/40 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Intra-State (CGST + SGST)
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuickSupplyType('inter')}
                              className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                                quickSupplyType === 'inter'
                                  ? 'bg-blue-50 dark:bg-blue-950/40 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Inter-State (IGST)
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-6 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5">
                        <div className="grid grid-cols-3 gap-4">
                          {quickSupplyType === 'intra' ? (
                            <>
                              <div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">CGST ({quickGstRate / 2}%)</div>
                                <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                                  {formatINR(quickTax / 2)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">SGST ({quickGstRate / 2}%)</div>
                                <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                                  {formatINR(quickTax / 2)}
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="col-span-2">
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">IGST ({quickGstRate}%)</div>
                              <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#2563EB] dark:text-blue-400 mt-1">
                                {formatINR(quickTax)}
                              </div>
                            </div>
                          )}
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Invoice</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#059669] dark:text-emerald-400 mt-1">
                              {formatINR(quickTotal)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Need inclusive mode or Section 211?</span>
                          <Link to="/tools/gst-calculators" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
                            Open Full Suite →
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeCalcTab === 'latefee' && (
                    <div className="grid lg:grid-cols-12 gap-6 items-center">
                      <div className="lg:col-span-6 space-y-4">
                        <div>
                          <label
                            htmlFor="quick-late-days"
                            className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                          >
                            Days Delayed Past Due Date (GSTR-1 / GSTR-3B)
                          </label>
                          <input
                            id="quick-late-days"
                            type="number"
                            min={0}
                            value={quickLateDays}
                            onChange={(e) => setQuickLateDays(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-[#F8FAFC] dark:bg-slate-950 font-mono-tabular text-sm focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setQuickNilReturn(false)}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                              !quickNilReturn
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Taxable Return (₹50/day)
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickNilReturn(true)}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                              quickNilReturn
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Nil Return (₹20/day)
                          </button>
                        </div>
                      </div>

                      <div className="lg:col-span-6 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5">
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">CGST Fee</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                              {formatINR(lateFeeTotal / 2)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">SGST Fee</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                              {formatINR(lateFeeTotal / 2)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Late Fee</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-rose-600 dark:text-rose-400 mt-1">
                              {formatINR(lateFeeTotal)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            Avoid late fees automatically with EASYFIRMS deadline alerts.
                          </span>
                          <Link to="/tools/gst-due-date-calendar" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
                            Due-Date Calendar →
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeCalcTab === 'savings' && (
                    <div className="grid lg:grid-cols-12 gap-6 items-center">
                      <div className="lg:col-span-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="firm-seat-slider"
                            className="text-xs font-semibold text-[#0F172A] dark:text-slate-200"
                          >
                            Firm Team Size (Partners + Managers + Articles)
                          </label>
                          <span className="font-mono-tabular text-sm font-bold text-[#2563EB] dark:text-blue-400">
                            {safeSeats} Users
                          </span>
                        </div>
                        <input
                          id="firm-seat-slider"
                          type="range"
                          min={2}
                          max={60}
                          value={safeSeats}
                          onChange={(e) => setTeamSeatCount(Number(e.target.value))}
                          className="w-full accent-[#2563EB] cursor-pointer"
                        />
                        <div className="flex justify-between text-[11px] font-mono-tabular text-slate-400">
                          <span>2 users</span>
                          <span>15 users</span>
                          <span>30 users</span>
                          <span>60 users</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Benchmarked against typical Indian CA SaaS pricing at ₹5,500/user/year vs EASYFIRMS flat tier ({recommendedTier.name}).
                        </p>
                      </div>

                      <div className="lg:col-span-6 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5">
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">Per-User SaaS</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-slate-500 line-through mt-1">
                              {formatINR(competitorAnnualCost)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{recommendedTier.name}</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#2563EB] dark:text-blue-400 mt-1">
                              {formatINR(recommendedTier.price)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">Annual Savings</div>
                            <div className="font-mono-tabular text-base sm:text-lg font-bold text-[#059669] dark:text-emerald-400 mt-1">
                              {formatINR(annualSavings)} ({savingsPct}%)
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Zero GST surcharge on every annual plan.</span>
                          <Link
                            to="/register"
                            className="font-semibold text-[#059669] dark:text-emerald-400 hover:underline"
                          >
                            Lock Flat Rate Free Trial →
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 12. Overview + Live "Book a free 15-min demo" Split Card */}
          <section id="book-demo" className="bg-white dark:bg-slate-950 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
                  Guided Walkthrough &amp; Migration
                </p>
                <h2
                  className="font-display text-2xl sm:text-4xl font-bold text-[#0F172A] dark:text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  See how EASYFIRMS organizes GST, ITR, Audit &amp; Billing in 15 minutes
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  Walk through real CA workflows with our Mumbai &amp; Pune onboarding team—no sales pressure. Bring a sample client spreadsheet and see how fast your firm goes live.
                </p>

                <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Live Excel client master import &amp; QRMP applicability tagging</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>AES-256 client portal vault, DSC expiry alerts &amp; RBAC configuration</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Fee billing, Register In/Out &amp; bulk WhatsApp client reminders</span>
                  </li>
                </ul>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-4">
                  <a
                    href={CONTACT_PHONE_TEL}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#2563EB] text-xs font-mono-tabular font-semibold text-[#0F172A] dark:text-slate-200 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
                    <span>Call {CONTACT_PHONE_DISPLAY}</span>
                  </a>
                  <a
                    href={CONTACT_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 text-xs font-semibold text-[#059669] dark:text-emerald-300 transition-colors"
                  >
                    WhatsApp {CONTACT_PHONE_RAW}
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
                  <h3 className="font-display text-xl font-bold text-[#0F172A] dark:text-white">
                    Book a 15-Min Live Demo
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Leave your details and our specialist will reach out via call or WhatsApp ({CONTACT_PHONE_DISPLAY}).
                  </p>

                  {demoBooked ? (
                    <div className="mt-6 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-5 space-y-3">
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="w-5 h-5 text-[#059669] dark:text-emerald-400 shrink-0" />
                        <span>Demo request received!</span>
                      </div>
                      <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed">
                        Thank you, {demoForm.name}. Our onboarding specialist will contact you shortly on {demoForm.phone}. Need immediate assistance? Call{' '}
                        <a href={CONTACT_PHONE_TEL} className="font-mono-tabular font-semibold underline">
                          {CONTACT_PHONE_DISPLAY}
                        </a>
                        .
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setDemoBooked(false);
                          setDemoForm({ name: '', email: '', phone: '', firmName: '' });
                          setDemoConsent(false);
                        }}
                        className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline"
                      >
                        Submit another request
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleDemoSubmit} className="mt-5 space-y-4">
                      <div>
                        <label htmlFor="demo-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Full Name *
                        </label>
                        <input
                          id="demo-name"
                          type="text"
                          required
                          value={demoForm.name}
                          onChange={(e) => setDemoForm({ ...demoForm, name: e.target.value })}
                          placeholder="CA Shree J"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>

                      <div>
                        <label htmlFor="demo-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Work Email Address *
                        </label>
                        <input
                          id="demo-email"
                          type="email"
                          required
                          value={demoForm.email}
                          onChange={(e) => setDemoForm({ ...demoForm, email: e.target.value })}
                          placeholder="partner@yourfirm.in"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3.5">
                        <div>
                          <label htmlFor="demo-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Mobile Number *
                          </label>
                          <div className="flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden focus-within:border-[#2563EB]">
                            <span className="px-3 py-2.5 text-xs font-mono-tabular font-semibold text-slate-500 bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0">
                              +91
                            </span>
                            <input
                              id="demo-phone"
                              type="tel"
                              required
                              value={demoForm.phone}
                              onChange={(e) => setDemoForm({ ...demoForm, phone: e.target.value })}
                              placeholder="98239 94723"
                              className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-transparent text-[#0F172A] dark:text-white focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="demo-firm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Firm Name (Optional)
                          </label>
                          <input
                            id="demo-firm"
                            type="text"
                            value={demoForm.firmName}
                            onChange={(e) => setDemoForm({ ...demoForm, firmName: e.target.value })}
                            placeholder="Deshmukh & Co."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                      </div>

                      <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={demoConsent}
                          onChange={(e) => setDemoConsent(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded accent-[#2563EB] shrink-0"
                        />
                        <span className="leading-snug">
                          Under the DPDP Act 2023, I consent to EASYFIRMS processing my contact details solely to schedule my live demo and onboarding call (withdrawable anytime; see{' '}
                          <Link to="/privacy" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
                            Privacy Notice
                          </Link>
                          ). *
                        </span>
                      </label>

                      {demoError && (
                        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>{demoError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={demoSubmitting}
                        className="w-full py-3 px-5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        {demoSubmitting ? 'Scheduling Demo...' : 'Request 15-Min Live Demo'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 13. Searchable 12-Question FAQ Accordion */}
          <section id="faq" className="bg-[#F8FAFC] dark:bg-slate-900/40 py-16 lg:py-20">
            <div className="max-w-4xl mx-auto px-6">
              <div className="text-center mb-8">
                <p className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 uppercase tracking-wide">
                  Practice Onboarding &amp; Technical FAQ
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2 tracking-tight">
                  12 Frequently Asked Questions
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2">
                  Search answers on QRMP automation, AES-256 vault security, Excel migration, and flat annual CA pricing.
                </p>
              </div>

              {/* Search Input + Category Filters */}
              <div className="mb-5 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={faqQuery}
                    onChange={(e) => setFaqQuery(e.target.value)}
                    placeholder="Search 12 FAQs (e.g., QRMP, AES-256, DSC, Excel, ₹4,999)..."
                    aria-label="Search frequently asked questions"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {FAQ_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFaqCategory(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                          faqCategory === cat
                            ? 'bg-[#0F172A] dark:bg-[#2563EB] text-white border-[#0F172A] dark:border-[#2563EB]'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#2563EB]/50'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    Showing {filteredFaqs.length} of {HOME_FAQS.length}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl px-6">
                {filteredFaqs.map((item) => {
                  const isOpen = openFaqQuestion === item.q;
                  return (
                    <article key={item.q} className="py-4">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqQuestion(isOpen ? null : item.q)}
                        className="w-full flex items-center justify-between text-left text-sm sm:text-base font-semibold text-[#0F172A] dark:text-slate-100 gap-4"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                            isOpen ? 'rotate-180 text-[#2563EB] dark:text-blue-400' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="mt-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          <span className="font-mono-tabular text-[11px] font-semibold text-[#059669] dark:text-emerald-400 mr-2">
                            [{item.category}]
                          </span>
                          {item.a}
                        </div>
                      )}
                    </article>
                  );
                })}
                {filteredFaqs.length === 0 && (
                  <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No matching questions found.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setFaqQuery('');
                        setFaqCategory('All');
                      }}
                      className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline ml-1"
                    >
                      Reset filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>

        <PublicFooter />
      </div>
    </MotionConfig>
  );
}

export function GstCalculatorsPage() {
  const [amount, setAmount] = useState('100000');
  const [rate, setRate] = useState(18);
  const [mode, setMode] = useState<'exclusive' | 'inclusive'>('exclusive');
  const [supplyType, setSupplyType] = useState<'intra' | 'inter'>('intra');

  const [daysLate, setDaysLate] = useState('12');
  const [nilReturn, setNilReturn] = useState(false);

  const [estTax, setEstTax] = useState('240000');

  const amtNum = Math.max(0, Number(amount) || 0);
  const baseAmt = mode === 'exclusive' ? amtNum : amtNum / (1 + rate / 100);
  const gstTotal = mode === 'exclusive' ? (amtNum * rate) / 100 : amtNum - baseAmt;
  const totalAmt = baseAmt + gstTotal;

  const lateDaysNum = Math.max(0, Number(daysLate) || 0);
  const perDayFee = nilReturn ? 20 : 50;
  const computedLateFee = Math.min(nilReturn ? 500 : 10000, lateDaysNum * perDayFee);

  const advTax = Math.max(0, Number(estTax) || 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <PublicNavbar />
      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
            Free Practice Tools
          </p>
          <h1 className="font-display text-3xl font-bold text-[#0F172A] dark:text-white mt-1">
            GST, Late Fee &amp; Advance Tax Calculators
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
            Instant statutory calculations for Indian CA practices and their clients.
          </p>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              01. GST Tax Breakdown Calculator
            </h2>
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-tabular text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">GST Slab</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 12, 18, 28].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRate(r)}
                      className={`py-2 text-xs font-mono-tabular font-semibold rounded-lg border transition-colors ${
                        rate === r
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {r}%
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tax Mode</label>
                <div className="flex gap-2">
                  {(['exclusive', 'inclusive'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`flex-1 py-2 text-xs font-medium rounded-lg border capitalize ${
                        mode === m
                          ? 'bg-blue-50 dark:bg-blue-950 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      GST {m}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Supply Type</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSupplyType('intra')}
                    className={`flex-1 py-2 text-xs font-medium rounded-lg border ${
                      supplyType === 'intra'
                        ? 'bg-blue-50 dark:bg-blue-950 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Intra-State (CGST+SGST)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupplyType('inter')}
                    className={`flex-1 py-2 text-xs font-medium rounded-lg border ${
                      supplyType === 'inter'
                        ? 'bg-blue-50 dark:bg-blue-950 border-[#2563EB] text-[#2563EB] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Inter-State (IGST)
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-slate-500">Taxable Value</div>
                <div className="font-mono-tabular text-xl font-bold mt-1">{formatINR(baseAmt)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  {supplyType === 'intra' ? `CGST (${rate / 2}%) + SGST (${rate / 2}%)` : `IGST (${rate}%)`}
                </div>
                <div className="font-mono-tabular text-xl font-bold text-[#2563EB] dark:text-blue-400 mt-1">
                  {formatINR(gstTotal)}
                </div>
                {supplyType === 'intra' && (
                  <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                    {formatINR(gstTotal / 2)} + {formatINR(gstTotal / 2)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Invoice Value</div>
                <div className="font-mono-tabular text-xl font-bold text-[#059669] dark:text-emerald-400 mt-1">
                  {formatINR(totalAmt)}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">02. GSTR-3B Late Fee</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Days Delayed Past Due Date
                </label>
                <input
                  type="number"
                  value={daysLate}
                  onChange={(e) => setDaysLate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-tabular text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={nilReturn} onChange={(e) => setNilReturn(e.target.checked)} className="rounded" />
                Nil Tax Liability Return (₹20/day vs ₹50/day)
              </label>
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs text-slate-500">Estimated Late Fee (CGST + SGST)</div>
                <div className="font-mono-tabular text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
                  {formatINR(computedLateFee)}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Equal split: {formatINR(computedLateFee / 2)} CGST + {formatINR(computedLateFee / 2)} SGST
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                  03. Advance Tax Instalment Schedule (Section 211)
                </h2>
                <p className="text-xs text-slate-500">Enter estimated annual net tax liability after TDS credits.</p>
              </div>
              <div className="w-full sm:w-64">
                <input
                  type="number"
                  value={estTax}
                  onChange={(e) => setEstTax(e.target.value)}
                  placeholder="Net Tax Liability (₹)"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-tabular text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
              {[
                { due: '15 June', pct: 15, label: '1st Instalment (Cumulative 15%)' },
                { due: '15 September', pct: 45, label: '2nd Instalment (Cumulative 45%)' },
                { due: '15 December', pct: 75, label: '3rd Instalment (Cumulative 75%)' },
                { due: '15 March', pct: 100, label: '4th Instalment (100%)' },
              ].map((q) => (
                <div key={q.due} className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-[#2563EB] dark:text-blue-400">{q.due}</div>
                  <div className="font-mono-tabular text-lg font-bold mt-1">{formatINR((advTax * q.pct) / 100)}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{q.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function PricingPage() {
  const { user, role, isSuperAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleBuyNow = (planCode: string) => {
    const checkoutPath = `/checkout?plan=${encodeURIComponent(planCode)}`;
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(checkoutPath)}`);
      return;
    }
    if (!isSuperAdmin && role !== 'Admin') {
      notify('Plan checkout is restricted to Firm Admin or Super Admin.', 'error');
      return;
    }
    navigate(checkoutPath);
  };

  const plans = [
    {
      code: 'starter_annual',
      name: 'Starter Practice',
      audience: 'For solo CAs & emerging tax teams',
      price: '₹4,999',
      limits: 'Up to 5 Users · 500 Clients · 3 GB Free Storage',
      savingsNote: 'Save ₹22,501/yr vs per-seat SaaS (5 users)',
      features: [
        'Full Compliance Calendar & Task Engine',
        '8-Tab Client Vault & Encrypted Logins',
        'Attendance & Time Tracking',
        'Receipts, Payments & Invoicing',
      ],
      highlight: false,
    },
    {
      code: 'growth_annual',
      name: 'Growth Firm',
      audience: 'For multi-partner mid-sized firms',
      price: '₹10,999',
      limits: 'Up to 15 Users · 1,000 Clients · 10 GB Cloud Storage',
      savingsNote: 'Save ₹71,501/yr vs ₹5,500/seat SaaS at 15 users',
      features: [
        'Everything in Starter',
        'QRMP & Successor Task Automation',
        'Bulk WhatsApp & Email Campaigns',
        'Granular Staff RBAC Permissions',
      ],
      highlight: true,
    },
    {
      code: 'enterprise_annual',
      name: 'Scale Practice',
      audience: 'For large multi-branch practices',
      price: '₹19,999',
      limits: 'Unlimited Users · 3,000 Clients · 30 GB Cloud Storage',
      savingsNote: 'Save ₹1,45,001+/yr at 30+ users vs per-seat tools',
      features: [
        'Everything in Growth',
        'Multi-Firm Switcher Support',
        'Dedicated Encrypted Cloud Vault',
        'Priority Onboarding & Migration',
      ],
      highlight: false,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <PublicNavbar />
      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-14">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400 uppercase tracking-wide">
            Transparent Firm Pricing
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold mt-2 text-[#0F172A] dark:text-white">
            Flat annual pricing per firm — with zero GST
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-3">
            Start with a 7-day free trial including 2 GB free storage, or pay instantly via FamGateway UPI with zero GST surcharge.
          </p>
        </div>

        <div className="mt-10 grid md:grid-cols-3 gap-6">
          {plans.map((p) => (
            <div
              key={p.name}
              className={`bg-white dark:bg-slate-900 rounded-2xl p-6 flex flex-col justify-between ${
                p.highlight
                  ? 'border-2 border-[#2563EB] dark:border-blue-500 shadow-xl shadow-blue-600/12 ring-1 ring-blue-600/15'
                  : 'border border-slate-200 dark:border-slate-800'
              }`}
            >
              <div>
                {p.highlight && (
                  <div className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#2563EB] dark:text-blue-400">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Most Popular for Multi-Partner Firms</span>
                  </div>
                )}
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{p.audience}</div>
                <h3 className="font-display text-xl font-bold text-[#0F172A] dark:text-white mt-1">{p.name}</h3>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-mono-tabular text-3xl font-extrabold text-[#0F172A] dark:text-white">{p.price}</span>
                  <span className="text-xs text-slate-500">/ year (No GST)</span>
                </div>
                <div className="mt-2 text-[11px] font-semibold text-[#059669] dark:text-emerald-400">{p.savingsNote}</div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  {p.limits}
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-2.5">
                <Link
                  to="/register"
                  className="py-2.5 px-3 text-center text-xs font-semibold rounded-lg transition-colors bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0F172A] dark:text-white whitespace-nowrap shrink-0"
                >
                  Start Free Trial
                </Link>
                <button
                  type="button"
                  onClick={() => handleBuyNow(p.code)}
                  className={`py-2.5 px-3 text-center text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    p.highlight
                      ? 'bg-[#2563EB] hover:bg-blue-700 text-white'
                      : 'bg-[#0F172A] dark:bg-[#2563EB] hover:bg-slate-800 dark:hover:bg-blue-700 text-white'
                  }`}
                >
                  Buy Now
                </button>
              </div>
            </div>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function ContactPage() {
  const { notify } = useToast();
  const [form, setForm] = useState({ name: '', email: '', phone: '', firmName: '', message: '' });
  const [consentGranted, setConsentGranted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentGranted) {
      notify('Please confirm the DPDP Act processing consent checkbox before submitting.', 'error');
      return;
    }
    setSending(true);
    try {
      await api.post('/public/contact', {
        ...form,
        consentGranted: true,
        noticeVersion: '2025.1',
      });
      setSent(true);
      notify('Message received. Our team will respond shortly.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <PublicNavbar />
      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-14">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">Contact EASYFIRMS</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                Need help migrating your client Excel master or setting up your firm workspace? Reach out directly.
              </p>
            </div>
            <a
              href={CONTACT_PHONE_TEL}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-xs font-mono-tabular font-semibold text-[#0F172A] dark:text-blue-200"
            >
              <Phone className="w-3.5 h-3.5 text-[#059669]" />
              <span>{CONTACT_PHONE_DISPLAY}</span>
            </a>
          </div>
          {sent ? (
            <div className="mt-6 p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-900 dark:text-emerald-200">
              Thank you! Your inquiry has been logged and our onboarding specialist will contact you within 1 business day.
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mobile Number</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Firm Name</label>
                <input
                  value={form.firmName}
                  onChange={(e) => setForm({ ...form, firmName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-transparent"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">How can we help? *</label>
                <textarea
                  required
                  rows={4}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-transparent"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGranted}
                    onChange={(e) => setConsentGranted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#2563EB] shrink-0"
                  />
                  <span className="leading-snug">
                    I consent under the Digital Personal Data Protection (DPDP) Act, 2023 to EASYFIRMS using my details strictly to respond to this inquiry (retained up to 12 months or until erasure request; see{' '}
                    <Link to="/privacy" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
                      DPDP Privacy Policy
                    </Link>
                    ). *
                  </span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <button disabled={sending} className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0">
                  {sending ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function StaticPublicInfoPage() {
  const { pathname } = useLocation();
  const [supportQuery, setSupportQuery] = useState('');

  const pageMap: Record<string, { kicker: string; title: string; subtitle: string; sections: Array<{ h: string; p: string }> }> = {
    '/about': {
      kicker: 'ABOUT EASYFIRMS',
      title: 'Purpose-built infrastructure for Indian tax and audit practices',
      subtitle: 'We help Chartered Accountants, Company Secretaries, and tax practitioners replace scattered spreadsheets with reliable, encrypted workflows.',
      sections: [
        {
          h: 'Designed Around Indian Statutory Cycles',
          p: 'From QRMP quarterly GSTR-1/3B schedules to Section 44AB tax audits and MCA AOC-4/MGT-7 filings, every workflow mirrors how Indian firms operate.',
        },
        {
          h: 'Strict Multi-Tenant Data Isolation',
          p: 'Every firm workspace is strictly isolated at the database query layer with encrypted client credentials and private Cloud Storage.',
        },
      ],
    },
    '/pms': {
      kicker: 'EASYFIRMS PMS',
      title: 'Practice Management Software built for zero missed due dates',
      subtitle: 'Manage tasks, clients, DSC expiries, registers, attendance, timers, internal chat, and billing from one unified workspace.',
      sections: [
        {
          h: 'Multi-Client Compliance Engine',
          p: 'Create tasks across dozens of clients in one click, enforce duplicate period checks, and trigger successor tasks automatically.',
        },
        {
          h: 'Client Vault & Register In/Out',
          p: 'Keep track of physical documents, steel-cupboard shelves, pending returns, and AES-256 encrypted GST/IT/TRACES logins.',
        },
      ],
    },
    '/books': {
      kicker: 'EASYFIRMS BOOKS (ROADMAP)',
      title: 'GST-Compliant Cloud Accounting for Practitioners & Clients',
      subtitle: 'Included in your EASYFIRMS suite roadmap—connect PMS client profiles seamlessly for sales invoicing, purchase bills, and GSTR-2B reconciliation.',
      sections: [
        {
          h: 'PMS Integration Ready',
          p: 'PMS Fees Tracking already supports Account Connections and invoice workflows ready to sync with EASYFIRMS Books in Phase 2.',
        },
      ],
    },
    '/websites': {
      kicker: 'EASYFIRMS WEBSITES (ROADMAP)',
      title: 'Professional Websites for CA, CS & Tax Firms',
      subtitle: 'Launch an ICAI-compliant digital presence with tax calculators, service pages, and client portal links starting at ₹5,000/year.',
      sections: [
        {
          h: 'Scheduled for Phase 2',
          p: 'Your PMS product rail already includes the Websites module slot as we roll out the full template builder after PMS launch.',
        },
      ],
    },
    '/tools': {
      kicker: 'FREE CA TOOLS',
      title: 'Practical utilities for daily practice calculations',
      subtitle: 'Use our GST Tax Breakdown, GSTR-3B Late Fee, and Advance Tax Instalment calculators anytime.',
      sections: [
        {
          h: 'Available Calculators',
          p: 'Visit the GST Calculators page for instant CGST/SGST/IGST splits, late fee projections, and Section 211 advance tax schedules.',
        },
      ],
    },
    '/faq': {
      kicker: 'FREQUENTLY ASKED QUESTIONS',
      title: 'Answers on pricing, security, and onboarding',
      subtitle: 'Everything firm partners ask before moving from Excel to EASYFIRMS.',
      sections: HOME_FAQS.map((item) => ({ h: item.q, p: item.a })),
    },
    '/support': {
      kicker: 'HELP CENTER & GUIDES',
      title: 'Support & Onboarding Documentation',
      subtitle: `Step-by-step help for task automation, client document vault setup, and staff permissions. Direct helpline: ${CONTACT_PHONE_DISPLAY}.`,
      sections: [
        {
          h: '1. Setting Up Client QRMP Preferences',
          p: 'Open Clients -> Add or QRMP Preference to tag Monthly vs Quarterly filers so GST task generation matches their filing frequency.',
        },
        {
          h: '2. Client Documents & Storage Vault',
          p: 'New trial firms receive 2 GB free storage automatically inside an encrypted firm vault. Paid practices upgrade into encrypted cloud vault storage with automatic quota management.',
        },
        {
          h: '3. Configuring Staff Role Rights',
          p: 'Navigate to Settings -> Users to assign Admin, Manager, or Employee roles and control access to client login reveal and deletion actions.',
        },
      ],
    },
    '/privacy': {
      kicker: 'DPDP ACT 2023 & RULES 2025 PRIVACY NOTICE (v2025.1)',
      title: 'Privacy Policy & Digital Personal Data Protection Notice',
      subtitle: 'How EASYFIRMS Software Pvt. Ltd. (Data Fiduciary) collects, encrypts, retains, and protects personal and taxpayer data in compliance with India’s DPDP Act, 2023 and DPDP Rules, 2025.',
      sections: [
        {
          h: '01. Data Fiduciary, Ownership & Multi-Tenant Isolation',
          p: 'EASYFIRMS acts as a Data Fiduciary for registered practitioners, firm administrators, and staff accounts, and processes end-client taxpayer data strictly on behalf of the subscribing CA/CS firm. Cross-tenant access is strictly enforced on the backend by firm identifier, and every request validates resource ownership and role permissions.',
        },
        {
          h: '02. Itemized Consent & Purpose Limitation (DPDP Act Sec 5 & Sec 6)',
          p: 'Personal data is processed strictly for disclosed, itemized purposes: (a) Core Practice & Compliance Workspace authentication and workflow execution, (b) Optional Portal & Extension verification checks, (c) Privacy-safe security telemetry and rate-limit protection, and (d) Optional compliance circular alerts (off by default and withdrawable any time).',
        },
        {
          h: '03. Data Principal Rights: Access, Correction, Erasure & Grievance (Sec 11–13)',
          p: 'Signed-in users can exercise their rights directly from the self-service Privacy & DPDP Rights Center (/pms/account/privacy): download a portable JSON summary of their personal data and consent ledger (Sec 11), toggle or withdraw optional consents, or submit Correction, Erasure, and Grievance requests tracked with audit timestamps.',
        },
        {
          h: '04. Right to Nominate Upon Death or Incapacity (Sec 14 & DPDP Rules 2025 Rule 14)',
          p: 'Every registered Data Principal may designate and update a verified Nominee inside the Privacy Center to exercise access, correction, or closure rights in the event of death or incapacity, recorded with timestamped verification notes.',
        },
        {
          h: '05. Mandatory 8-Year Indian Statutory Retention Override',
          p: 'Where a Data Principal requests erasure of billing, GST invoice, voucher ledger, or completed statutory filing records, EASYFIRMS automatically places the request under a Statutory Hold for at least 8 years as required under Section 44AA & Section 149 of the Income Tax Act, 1961, Section 36 of the CGST Act, 2017, and ICAI audit documentation standards.',
        },
        {
          h: '06. Reasonable Security Safeguards & 1-Year Audit Log (DPDP Rules 2025 Rule 6)',
          p: 'Passwords use per-user salted scrypt hashing, portal passwords use AES-256-GCM authenticated encryption, sessions use HttpOnly Secure cookies with CSRF origin checks, uploaded files undergo magic-byte signature verification, and Rule 6 security/access logs are retained for at least 365 days.',
        },
        {
          h: '07. 72-Hour Personal Data Breach Notification (DPDP Rules 2025 Rule 7)',
          p: 'In the event of a personal data breach, EASYFIRMS maintains an internal Breach Register with an enforced 72-hour SLA to notify the Data Protection Board of India and affected Data Principals alongside containment steps and remediation guidance.',
        },
        {
          h: '08. Data Protection & Grievance Officer (India)',
          p: 'Grievance Officer: Adv. Priya Deshmukh · Email: grievance@easyfirms.in · Phone: +91 98239 94723 · Office: EASYFIRMS Privacy Desk, Pune & Mumbai, Maharashtra, India. Grievances are acknowledged within 24 hours and resolved within 30 days.',
        },
      ],
    },
    '/terms': {
      kicker: 'LEGAL',
      title: 'Terms and Conditions',
      subtitle: 'Subscription, acceptable use, and service terms for EASYFIRMS.',
      sections: [
        {
          h: 'Subscription & Trials',
          p: 'Every new firm receives a 7-day full-feature trial. Paid annual subscriptions activate only upon verified server-side payment confirmation.',
        },
        {
          h: 'Compliance Disclaimer',
          p: 'EASYFIRMS tracks due dates and internal filing workflows. Statutory filing on government portals remains the practitioner’s responsibility.',
        },
      ],
    },
  };

  const doc = pageMap[pathname] || pageMap['/about'];
  const filteredSections =
    (pathname === '/support' || pathname === '/faq') && supportQuery
      ? doc.sections.filter((s) => (s.h + s.p).toLowerCase().includes(supportQuery.toLowerCase()))
      : doc.sections;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <PublicNavbar />
      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-14">
        <p className="text-xs font-semibold text-[#059669] dark:text-emerald-400">{doc.kicker}</p>
        <h1 className="font-display text-3xl font-bold mt-2 text-[#0F172A] dark:text-white">{doc.title}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">{doc.subtitle}</p>

        {(pathname === '/support' || pathname === '/faq') && (
          <input
            value={supportQuery}
            onChange={(e) => setSupportQuery(e.target.value)}
            placeholder={
              pathname === '/faq'
                ? 'Search FAQs (e.g., QRMP, AES-256, DSC, ₹4,999)...'
                : 'Search help guides (e.g., QRMP, documents, permissions)...'
            }
            className="mt-6 w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:border-[#2563EB]"
          />
        )}

        <div className="mt-8 space-y-4">
          {filteredSections.map((s) => (
            <div key={s.h} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <h2 className="font-display text-base font-bold text-[#0F172A] dark:text-white">{s.h}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">{s.p}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/register" className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            Start 7-Day Free Trial
          </Link>
          <Link to="/tools/gst-calculators" className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            Open GST Calculators
          </Link>
          <Link to="/tools/gst-due-date-calendar" className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            GST Due-Date Calendar
          </Link>
          <Link to="/tools/income-tax-due-date-calendar" className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            Income Tax Calendar
          </Link>
          <Link to="/tools/tds-due-date-calendar" className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
            TDS &amp; TCS Calendar
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
