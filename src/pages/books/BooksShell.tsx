import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileMinus2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Keyboard,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  Scale,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Trash2,
  TrendingUp,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { ProductRail } from '../../components/layout/ProductRail';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { BooksProvider, useBooks } from './BooksContext';
import {
  ALL_VOUCHER_LIST,
  ORDERED_OTHER_VOUCHERS,
  ORDERED_PRIMARY_VOUCHERS,
  VOUCHER_CONFIGS,
  fmtAmt,
  type VoucherTypeKey,
} from './booksTypes';

const SETTINGS_NAV_ITEMS = [
  { key: 'accounts', label: 'Accounts' },
  { key: 'sales', label: 'Sales' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'credit-note', label: 'Credit Note' },
  { key: 'debit-note', label: 'Debit Note' },
  { key: 'quotation', label: 'Quotation' },
  { key: 'sales-order', label: 'Sales Order' },
  { key: 'delivery-challan', label: 'Delivery Challan' },
  { key: 'purchase-order', label: 'Purchase Order' },
  { key: 'templates', label: 'Templates' },
  { key: 'organisation', label: 'Organisation' },
  { key: 'api-keys', label: 'API Keys' },
  { key: 'lock-period', label: 'Lock Period' },
  { key: 'custom-fields', label: 'Custom Fields' },
  { key: 'users', label: 'Users' },
  { key: 'email-template', label: 'Email Template' },
];

function getVoucherIcon(type: VoucherTypeKey) {
  switch (type) {
    case 'sales_invoice':
      return FileText;
    case 'purchases':
      return ShoppingCart;
    case 'receipts':
      return Receipt;
    case 'payments':
      return Landmark;
    case 'fund_transfer':
      return ArrowLeftRight;
    case 'journal_entry':
      return FileSpreadsheet;
    case 'credit_note':
      return FileMinus2;
    case 'debit_note':
      return FilePlus2;
    default:
      return FileText;
  }
}

function BooksShellInner() {
  const { user, logout, theme, setTheme } = useAuth();
  const darkMode = theme === 'dark';
  const toggleDarkMode = () => setTheme(darkMode ? 'light' : 'dark');
  const { pathname } = useLocation();
  const {
    organisations,
    activeOrg,
    activeOrgId,
    fy,
    accounts,
    recentTransactions,
    navigateGuarded,
    openAccountModal,
    openItemModal,
  } = useBooks();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [openOtherEntries, setOpenOtherEntries] = useState(false);
  const [openReports, setOpenReports] = useState(false);
  const [openSettings, setOpenSettings] = useState(false);
  const [openTools, setOpenTools] = useState(false);
  const [openDeleted, setOpenDeleted] = useState(false);

  const [orgDropOpen, setOrgDropOpen] = useState(false);
  const [fyDropOpen, setFyDropOpen] = useState(false);
  const [accSearch, setAccSearch] = useState('');
  const [accSearchOpen, setAccSearchOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [newDropOpen, setNewDropOpen] = useState(false);
  const [kbdOpen, setKbdOpen] = useState(false);
  const [userDropOpen, setUserDropOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const effectiveOrgId = activeOrgId || activeOrg?.id || organisations[0]?.id || '';
  const basePrefix = effectiveOrgId ? `/pms/books/${effectiveOrgId}/${fy}` : '/pms/books';

  // Expand collapsible sections when inside their child route
  useEffect(() => {
    if (
      pathname.includes('/quotation/') ||
      pathname.includes('/sales-order/') ||
      pathname.includes('/delivery-challan/') ||
      pathname.includes('/purchase-order/')
    ) {
      setOpenOtherEntries(true);
    }
    if (pathname.includes('/reports')) setOpenReports(true);
    if (pathname.includes('/settings/')) setOpenSettings(true);
    if (pathname.includes('/tools/')) setOpenTools(true);
    if (pathname.includes('/deleted/')) setOpenDeleted(true);
  }, [pathname]);

  // Global Alt+A / Esc quick account focus or close popovers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOrgDropOpen(false);
        setFyDropOpen(false);
        setAccSearchOpen(false);
        setRecentOpen(false);
        setNewDropOpen(false);
        setKbdOpen(false);
        setUserDropOpen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setAccSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredSearchAccounts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    const list = q
      ? accounts.filter((a) => `${a.name} ${a.nature}`.toLowerCase().includes(q))
      : accounts;
    return list.slice(0, 12);
  }, [accounts, accSearch]);

  const fyOptions = useMemo(() => {
    const set = new Set<string>(['2025-26', '2026-27']);
    if (activeOrg?.firstFinancialYear) set.add(activeOrg.firstFinancialYear);
    if (activeOrg?.financialYears) activeOrg.financialYears.forEach((f) => set.add(f));
    return Array.from(set).sort().reverse();
  }, [activeOrg]);

  const go = (to: string) => {
    setMobileMenuOpen(false);
    setNewDropOpen(false);
    setOrgDropOpen(false);
    setFyDropOpen(false);
    setRecentOpen(false);
    navigateGuarded(to);
  };

  const renderSidebarContent = () => {
    if (!effectiveOrgId) {
      return (
        <div className="p-3 space-y-2 text-xs">
          <button
            type="button"
            onClick={() => go('/pms/books/add-organisation')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold"
          >
            <Building2 className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">Create Organisation</span>}
          </button>
          <button
            type="button"
            onClick={() => go('/pms/dashboard')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">Back to PMS</span>}
          </button>
        </div>
      );
    }

    const isActive = (segment: string) => pathname.includes(segment);

    return (
      <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-0.5 text-[13px]">
        <button
          type="button"
          onClick={() => go(`${basePrefix}/dashboard`)}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${
            isActive('/dashboard')
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">Dashboard</span>}
        </button>

        {ORDERED_PRIMARY_VOUCHERS.map((cfg) => {
          const Icon = getVoucherIcon(cfg.type);
          const active = pathname.includes(`/${cfg.slug}/`);
          return (
            <div
              key={cfg.type}
              className={`group flex items-center rounded-lg transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <button
                type="button"
                onClick={() => go(`${basePrefix}/${cfg.slug}/list`)}
                className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 text-left font-medium"
                title={cfg.label}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{cfg.label}</span>}
              </button>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => go(`${basePrefix}/${cfg.slug}/add`)}
                  title={cfg.addLabel}
                  className={`p-1.5 mr-1 rounded transition-colors ${
                    active
                      ? 'hover:bg-blue-500 text-white'
                      : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}

        {/* Other Entries */}
        <div>
          <button
            type="button"
            onClick={() => setOpenOtherEntries((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Other Entries</span>}
            </span>
            {!collapsed && (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openOtherEntries ? 'rotate-180' : ''}`} />
            )}
          </button>
          {openOtherEntries && !collapsed && (
            <div className="pl-5 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              {ORDERED_OTHER_VOUCHERS.map((cfg) => {
                const active = pathname.includes(`/${cfg.slug}/`);
                return (
                  <div
                    key={cfg.type}
                    className={`flex items-center rounded-lg ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => go(`${basePrefix}/${cfg.slug}/list`)}
                      className="flex-1 min-w-0 text-left px-2.5 py-1.5 text-xs font-medium truncate"
                    >
                      {cfg.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => go(`${basePrefix}/${cfg.slug}/add`)}
                      title={cfg.addLabel}
                      className={`p-1 mr-1 rounded ${
                        active ? 'hover:bg-blue-500 text-white' : 'text-slate-400 hover:text-blue-600'
                      }`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />

        <button
          type="button"
          onClick={() => go(`${basePrefix}/account/list`)}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${
            isActive('/account/list')
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Scale className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">Accounts Balances</span>}
        </button>

        <button
          type="button"
          onClick={() => go(`${basePrefix}/items/list`)}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${
            isActive('/items/list')
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">Item List</span>}
        </button>

        <button
          type="button"
          onClick={() => go(`${basePrefix}/items/closing-stock`)}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${
            isActive('/items/closing-stock')
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Warehouse className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">Closing Stock</span>}
        </button>

        {/* Reports */}
        <div>
          <button
            type="button"
            onClick={() => setOpenReports((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <BarChart3 className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Reports</span>}
            </span>
            {!collapsed && (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openReports ? 'rotate-180' : ''}`} />
            )}
          </button>
          {openReports && !collapsed && (
            <div className="pl-5 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              {[
                { label: 'Balance Sheet', to: `${basePrefix}/reports/balance-sheet`, active: isActive('/reports/balance-sheet') },
                { label: 'Profit or Loss', to: `${basePrefix}/reports/profit-or-loss`, active: isActive('/reports/profit-or-loss') },
                {
                  label: 'Other Reports',
                  to: `${basePrefix}/reports`,
                  active: pathname === `${basePrefix}/reports` || (pathname.includes('/reports/') && !isActive('balance-sheet') && !isActive('profit-or-loss')),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => go(item.to)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate ${
                    item.active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Settings */}
        <div>
          <button
            type="button"
            onClick={() => setOpenSettings((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Settings</span>}
            </span>
            {!collapsed && (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openSettings ? 'rotate-180' : ''}`} />
            )}
          </button>
          {openSettings && !collapsed && (
            <div className="pl-5 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              {SETTINGS_NAV_ITEMS.map((item) => {
                const active = pathname.endsWith(`/settings/${item.key}`);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => go(`${basePrefix}/settings/${item.key}`)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Tools */}
        <div>
          <button
            type="button"
            onClick={() => setOpenTools((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Wrench className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Tools</span>}
            </span>
            {!collapsed && (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openTools ? 'rotate-180' : ''}`} />
            )}
          </button>
          {openTools && !collapsed && (
            <div className="pl-5 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              <button
                type="button"
                onClick={() => go(`${basePrefix}/tools/multiple-docs`)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate ${
                  isActive('/tools/multiple-docs')
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Send Multiple Docs
              </button>
            </div>
          )}
        </div>

        {/* Deleted Entries */}
        <div>
          <button
            type="button"
            onClick={() => setOpenDeleted((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Trash2 className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Deleted Entries</span>}
            </span>
            {!collapsed && (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openDeleted ? 'rotate-180' : ''}`} />
            )}
          </button>
          {openDeleted && !collapsed && (
            <div className="pl-5 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              {ALL_VOUCHER_LIST.map((cfg) => {
                const active = pathname.endsWith(`/deleted/${cfg.slug}`);
                return (
                  <button
                    key={cfg.slug}
                    type="button"
                    onClick={() => go(`${basePrefix}/deleted/${cfg.slug}`)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* Level 1 Dark Product Rail (PMS & Books only) */}
      <ProductRail onNavigateGuard={navigateGuarded} />

      {/* Level 2 Collapsible Books Navigation */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="h-14 px-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          {!collapsed ? (
            <button
              type="button"
              onClick={() => go(effectiveOrgId ? `${basePrefix}/start` : '/pms/books/add-organisation')}
              className="flex items-center gap-2 min-w-0"
            >
              <BrandLogo variant="sidebar" badge="Books" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(effectiveOrgId ? `${basePrefix}/start` : '/pms/books/add-organisation')}
              title="EASYFIRMS Books"
              className="mx-auto text-blue-600"
            >
              <BookOpen className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="h-14 px-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrandLogo variant="sidebar" badge="Books" />
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex gap-2">
              <button
                type="button"
                onClick={() => go('/pms/dashboard')}
                className="flex-1 py-1.5 px-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700"
              >
                PMS Suite
              </button>
              <button
                type="button"
                onClick={() => go('/pms/books')}
                className="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold bg-blue-600 text-white"
              >
                Books
              </button>
            </div>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Level 3 Global Top Bar */}
        <header className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-2.5 sticky top-0 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open Books menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Organisation Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setOrgDropOpen((v) => !v);
                  setFyDropOpen(false);
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-semibold max-w-[200px] whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">{activeOrg?.name || organisations[0]?.name || 'Organisations'}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {orgDropOpen && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 z-40">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Organisations
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {organisations.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => go(`/pms/books/${o.id}/${o.firstFinancialYear || '2025-26'}/start`)}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 ${
                          o.id === effectiveOrgId ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold' : ''
                        }`}
                      >
                        <span className="truncate">{o.name}</span>
                        {o.gstin && <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">{o.gstin.slice(0, 6)}..</span>}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800 px-2">
                    <button
                      type="button"
                      onClick={() => go('/pms/books/add-organisation')}
                      className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Organisation
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Financial Year Switcher */}
            {effectiveOrgId && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setFyDropOpen((v) => !v);
                    setOrgDropOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-mono-tabular font-semibold whitespace-nowrap shrink-0"
                >
                  <span>{fy}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>
                {fyDropOpen && (
                  <div className="absolute left-0 mt-1.5 w-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 z-40">
                    {fyOptions.map((fOpt) => (
                      <button
                        key={fOpt}
                        type="button"
                        onClick={() => {
                          setFyDropOpen(false);
                          const nextPath = pathname.includes(`/${fy}/`)
                            ? pathname.replace(`/${fy}/`, `/${fOpt}/`)
                            : `/pms/books/${effectiveOrgId}/${fOpt}/dashboard`;
                          navigateGuarded(nextPath);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs font-mono-tabular hover:bg-slate-50 dark:hover:bg-slate-800 ${
                          fOpt === fy ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold' : ''
                        }`}
                      >
                        {fOpt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Search Accounts */}
          {effectiveOrgId && (
            <div className="relative hidden sm:block flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                value={accSearch}
                onFocus={() => setAccSearchOpen(true)}
                onBlur={() => setTimeout(() => setAccSearchOpen(false), 180)}
                onChange={(e) => {
                  setAccSearch(e.target.value);
                  setAccSearchOpen(true);
                }}
                placeholder="Search Accounts"
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900"
              />
              {accSearchOpen && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1 z-40 max-h-72 overflow-y-auto">
                  {filteredSearchAccounts.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-400 text-center">No matching account</div>
                  ) : (
                    filteredSearchAccounts.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setAccSearchOpen(false);
                          openAccountModal({ editing: a });
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">{a.name}</div>
                          <div className="text-[11px] text-slate-400">{a.nature}</div>
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                          {Number(a.debit || 0) > 0
                            ? `${fmtAmt(Number(a.debit))} Dr`
                            : Number(a.credit || 0) > 0
                              ? `${fmtAmt(Number(a.credit))} Cr`
                              : '0.00'}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Right Quick Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {effectiveOrgId && (
              <>
                {/* Last 10 Transactions */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setRecentOpen((v) => !v);
                      setNewDropOpen(false);
                      setKbdOpen(false);
                    }}
                    className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Last 10 Transactions</span>
                  </button>
                  {recentOpen && (
                    <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 z-40">
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Last 10 Transactions
                      </div>
                      {recentTransactions.length === 0 ? (
                        <div className="px-3 py-4 text-xs text-slate-400 text-center">No entries recorded yet.</div>
                      ) : (
                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                          {recentTransactions.map((tx) => {
                            const cfg = VOUCHER_CONFIGS[tx.voucher_type as VoucherTypeKey];
                            return (
                              <button
                                key={tx.id}
                                type="button"
                                onClick={() => {
                                  if (cfg) go(`${basePrefix}/${cfg.slug}/edit/${tx.id}`);
                                }}
                                className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                    {cfg?.label || tx.voucher_type} #{tx.voucher_number || '-'}
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {tx.voucher_date} · {tx.party_name || 'Self'}
                                  </div>
                                </div>
                                <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white shrink-0">
                                  {fmtAmt(Number(tx.total_amount || 0))}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* + New Quick Menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setNewDropOpen((v) => !v);
                      setRecentOpen(false);
                      setKbdOpen(false);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New</span>
                  </button>
                  {newDropOpen && (
                    <div className="absolute right-0 mt-1.5 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 z-40 max-h-[75vh] overflow-y-auto">
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Vouchers
                      </div>
                      {ALL_VOUCHER_LIST.map((cfg) => (
                        <button
                          key={cfg.type}
                          type="button"
                          onClick={() => go(`${basePrefix}/${cfg.slug}/add`)}
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Plus className="w-3 h-3 text-blue-600" />
                          <span>{cfg.label}</span>
                        </button>
                      ))}
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Masters
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setNewDropOpen(false);
                          openAccountModal();
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Scale className="w-3 h-3 text-blue-600" />
                        <span>Add Account</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewDropOpen(false);
                          openItemModal();
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Package className="w-3 h-3 text-blue-600" />
                        <span>Add Item</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => go('/pms/books/add-organisation')}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Building2 className="w-3 h-3 text-blue-600" />
                        <span>Add Organisation</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Keyboard Shortcuts */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setKbdOpen((v) => !v);
                      setRecentOpen(false);
                      setNewDropOpen(false);
                    }}
                    title="Keyboard Shortcuts"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Keyboard className="w-4 h-4" />
                  </button>
                  {kbdOpen && (
                    <div className="absolute right-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 z-40 text-xs space-y-2">
                      <div className="font-semibold text-slate-900 dark:text-white">Books Keyboard Shortcuts</div>
                      <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <div className="flex justify-between">
                          <span>Search Accounts</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + K</kbd>
                        </div>
                        <div className="flex justify-between">
                          <span>Add New Voucher</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + A</kbd>
                        </div>
                        <div className="flex justify-between">
                          <span>Save &amp; New / Save</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + S</kbd>
                        </div>
                        <div className="flex justify-between">
                          <span>Save &amp; Close</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Ctrl + Enter</kbd>
                        </div>
                        <div className="flex justify-between">
                          <span>Save &amp; Duplicate</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Alt + 2</kbd>
                        </div>
                        <div className="flex justify-between">
                          <span>Go Back / Cancel</span>
                          <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono">Esc x 2</kbd>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={toggleDarkMode}
              title="Toggle theme"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setUserDropOpen((v) => !v)}
                className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0"
                title={user?.full_name || 'Account'}
              >
                {(user?.full_name || 'CA').slice(0, 2).toUpperCase()}
              </button>
              {userDropOpen && (
                <div className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 z-40 text-xs">
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{user?.full_name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => go('/pms/dashboard')}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                    <span>Switch to PMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full text-left px-3 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Books Page */}
        <main className="flex-1 p-4 sm:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function BooksShell() {
  const { orgId, fy } = useParams<{ orgId?: string; fy?: string }>();
  return (
    <BooksProvider orgId={orgId} fyFromUrl={fy}>
      <BooksShellInner />
    </BooksProvider>
  );
}
