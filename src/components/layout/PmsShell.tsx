import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  Building2,
  CalendarCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  FolderLock,
  FolderOpen,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  MessageSquare,
  Monitor,
  Moon,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { api, fetchWsTicket, resolveWebSocketUrlWithTicket } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { ErrorBoundary, Modal, useToast } from '../ui/SharedUI';
import { BrandLogo } from '../ui/BrandLogo';
import { ProductRail } from './ProductRail';

interface NavGroup {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
  children?: Array<{ label: string; to: string }>;
}

const PMS_NAV: NavGroup[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, to: '/pms/dashboard' },
  {
    key: 'tasks',
    label: 'Tasks',
    icon: CheckSquare,
    children: [
      { label: 'Add', to: '/pms/tasks/add' },
      { label: 'List', to: '/pms/tasks/list' },
      { label: 'Checklist', to: '/pms/tasks/checklist' },
      { label: 'Files', to: '/pms/tasks/files' },
      { label: 'Category', to: '/pms/tasks/category' },
      { label: 'Task Types', to: '/pms/tasks/types' },
      { label: 'Successor Tasks', to: '/pms/tasks/successor' },
    ],
  },
  {
    key: 'clients',
    label: 'Clients',
    icon: Users,
    children: [
      { label: 'Add', to: '/pms/clients/add' },
      { label: 'List', to: '/pms/clients/list' },
      { label: 'Import - New', to: '/pms/clients/import-sheets' },
      { label: 'Import', to: '/pms/clients/import' },
      { label: 'Bulk Edit', to: '/pms/clients/bulk-edit' },
      { label: 'QRMP Preference', to: '/pms/clients/qrmp' },
      { label: 'Files', to: '/pms/clients/files' },
      { label: 'Client Portal Activity Log', to: '/pms/clients/portal-log' },
    ],
  },
  { key: 'documents', label: 'Documents', icon: FolderLock, to: '/pms/documents' },
  {
    key: 'contacts',
    label: 'Contact Person',
    icon: UserCheck,
    children: [
      { label: 'List', to: '/pms/contact-person/list' },
      { label: 'Import - New', to: '/pms/contact-person/import-sheets' },
      { label: 'Import', to: '/pms/contact-person/import' },
      { label: 'Bulk Edit', to: '/pms/contact-person/bulk-edit' },
      { label: 'DSC Status', to: '/pms/contact-person/dsc-status' },
    ],
  },
  { key: 'todos', label: 'To Do', icon: ListChecks, to: '/pms/todos' },
  {
    key: 'payments',
    label: 'Receipts & Payments',
    icon: IndianRupee,
    children: [
      { label: 'List', to: '/pms/receipts-payments/list' },
      { label: 'Sources', to: '/pms/receipts-payments/sources' },
      { label: 'Categories', to: '/pms/receipts-payments/categories' },
    ],
  },
  {
    key: 'register',
    label: 'Register In out',
    icon: FolderOpen,
    children: [
      { label: 'Entries', to: '/pms/register/entries' },
      { label: 'Document types', to: '/pms/register/doc-types' },
      { label: 'Kept At', to: '/pms/register/kept-at' },
    ],
  },
  { key: 'chat', label: 'Chat', icon: MessageSquare, to: '/pms/chat' },
  {
    key: 'bulk',
    label: 'Bulk Messages',
    icon: Send,
    children: [
      { label: 'Send', to: '/pms/bulk-messages/send' },
      { label: 'Logs', to: '/pms/bulk-messages/logs' },
      { label: 'Templates', to: '/pms/bulk-messages/templates' },
      { label: 'Automation', to: '/pms/bulk-messages/automation' },
      { label: 'Automation Reports', to: '/pms/bulk-messages/automation-reports' },
    ],
  },
  {
    key: 'attendance',
    label: 'Attendance',
    icon: CalendarCheck,
    children: [
      { label: 'Tracking', to: '/pms/attendance/tracking' },
      { label: 'Settings', to: '/pms/attendance/settings' },
      { label: 'Attendance report', to: '/pms/attendance/report' },
    ],
  },
  {
    key: 'time',
    label: 'Time Tracking',
    icon: Clock,
    children: [
      { label: 'Add Time', to: '/pms/time-tracking/add' },
      { label: 'Active tracking report', to: '/pms/time-tracking/active' },
      { label: 'Your time report', to: '/pms/time-tracking/report' },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: Settings,
    children: [
      { label: 'Custom fields', to: '/pms/settings/custom-fields' },
      { label: 'Groups', to: '/pms/settings/groups' },
      { label: 'Recurring tasks', to: '/pms/settings/recurring-tasks' },
      { label: 'Statuses', to: '/pms/settings/statuses' },
      { label: 'Tasks', to: '/pms/settings/tasks' },
      { label: 'Tags', to: '/pms/settings/tags' },
      { label: 'Checklists', to: '/pms/settings/checklists' },
      { label: 'Users', to: '/pms/settings/users' },
      { label: 'Notifications', to: '/pms/settings/notifications' },
      { label: 'Time tracking', to: '/pms/settings/time-tracking' },
      { label: 'Bulk messages', to: '/pms/settings/bulk-messages' },
      { label: 'Client portal', to: '/pms/settings/client-portal' },
      { label: 'Attachments', to: '/pms/settings/attachments' },
    ],
  },
  { key: 'reports', label: 'Reports', icon: BarChart3, to: '/pms/reports' },
  {
    key: 'fees',
    label: 'Fees Tracking',
    icon: FileText,
    children: [
      { label: 'Tracking & Billing', to: '/pms/fees/billing' },
      { label: 'Account Connections', to: '/pms/fees/connections' },
      { label: 'Invoices', to: '/pms/fees/invoices' },
      { label: 'Quotations', to: '/pms/fees/quotations' },
      { label: 'Expenses', to: '/pms/fees/expenses' },
      { label: 'Packages', to: '/pms/fees/packages' },
      { label: 'Client Settings', to: '/pms/fees/client-settings' },
      { label: 'Reports', to: '/pms/fees/reports' },
      { label: 'Settings', to: '/pms/fees/settings' },
    ],
  },
  { key: 'brand-studio', label: 'Brand Studio', icon: Wand2, to: '/pms/brand-studio' },
];

export default function PmsShell() {
  const { user, isSuperAdmin, firm, firms, role, theme, setTheme, switchFirm, logout } = useAuth();
  const { notify } = useToast();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({ tasks: true });

  // Topbar popovers & modals
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ clients: any[]; tasks: any[]; contacts: any[] }>({
    clients: [],
    tasks: [],
    contacts: [],
  });
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [profileOpen, setProfileOpen] = useState(false);

  // Floating messaging widget
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [chatMsgs, setChatMsgs] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const inAccountArea = pathname.startsWith('/account');

  // Auto-expand active sidebar group
  useEffect(() => {
    for (const g of PMS_NAV) {
      if (g.children?.some((c) => pathname.startsWith(c.to))) {
        setExpandedGroups((prev) => ({ ...prev, [g.key]: true }));
      }
    }
  }, [pathname]);

  // Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Search debounce
  useEffect(() => {
    if (!searchOpen) return;
    if (!searchQuery.trim()) {
      setSearchResults({ clients: [], tasks: [], contacts: [] });
      return;
    }
    const timer = setTimeout(() => {
      api.get(`/search?q=${encodeURIComponent(searchQuery)}`).then(setSearchResults).catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  // Notifications & WebSocket connection (authenticated via single-use server ticket)
  useEffect(() => {
    if (!user || !firm) return;
    let cancelled = false;
    let activeWs: WebSocket | null = null;

    api.get('/notifications').then(setNotifications).catch(() => {});
    api.get('/messages/conversations').then((rows) => {
      setConversations(rows);
      if (rows[0]?.id) setActiveConvId(rows[0].id);
    }).catch(() => {});

    fetchWsTicket().then((ticket) => {
      if (cancelled || !ticket) return;
      const ws = new WebSocket(resolveWebSocketUrlWithTicket(ticket));
      activeWs = ws;
      wsRef.current = ws;
      ws.onerror = () => {};
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event === 'chat:message') {
            window.dispatchEvent(new CustomEvent('easyfirms:chat', { detail: msg.payload }));
            setChatMsgs((prev) => (prev.some((m) => m.id === msg.payload.id) ? prev : [...prev, msg.payload]));
          } else if (msg.event === 'timer:changed') {
            window.dispatchEvent(new CustomEvent('easyfirms:timer'));
          } else if (msg.event === 'portal_job:updated') {
            window.dispatchEvent(new CustomEvent('easyfirms:portal-job', { detail: msg.payload }));
          } else if (msg.event === 'task:updated') {
            window.dispatchEvent(new CustomEvent('easyfirms:task-updated', { detail: msg.payload }));
          } else if (msg.event === 'extension:heartbeat') {
            window.dispatchEvent(new CustomEvent('easyfirms:extension-heartbeat', { detail: msg.payload }));
          }
        } catch {
          // ignore
        }
      };
    });

    return () => {
      cancelled = true;
      activeWs?.close();
    };
  }, [user?.id, firm?.id]);

  useEffect(() => {
    if (!chatDrawerOpen || !activeConvId) return;
    api.get(`/messages/conversations/${activeConvId}/messages`).then(setChatMsgs).catch(() => {});
  }, [chatDrawerOpen, activeConvId]);

  const sendQuickChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeConvId) return;
    const content = chatInput.trim();
    setChatInput('');
    await api.post(`/messages/conversations/${activeConvId}/messages`, { content }).catch(() => {});
  };

  const unreadNotifs = notifications.filter((n) => !n.is_read).length;

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[#F4F6FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* LEVEL 1: Dark Narrow Product Rail */}
      <ProductRail />

      {/* LEVEL 2: Collapsible Product Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden lg:flex'
        } ${sidebarCollapsed ? 'w-16' : 'w-60'} shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col transition-all duration-150`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          {!sidebarCollapsed && (
            <BrandLogo variant="sidebar" badge={inAccountArea ? 'HUB' : 'PMS'} />
          )}
          <button
            onClick={() => (mobileMenuOpen ? setMobileMenuOpen(false) : setSidebarCollapsed(!sidebarCollapsed))}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle sidebar"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5 text-sm">
          {inAccountArea ? (
            <>
              {[
                { label: 'Firms', to: '/account/firms', icon: Building2 },
                { label: 'Trial & Paid Signups', to: '/account/registrations', icon: UserPlus },
                { label: 'Promotional Automation', to: '/account/promotions', icon: Megaphone },
                { label: 'Users & Client Data', to: '/account/users-data', icon: Users },
                { label: 'DPDP & Breach Logs', to: '/account/dpdp', icon: ShieldCheck },
                { label: 'User Profile', to: '/account/profile', icon: UserCheck },
                { label: 'Integrations', to: '/account/integrations', icon: Sparkles },
                { label: 'Billing & Plans', to: '/account/billing', icon: IndianRupee },
              ].map((item) => {
                const active = pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </Link>
                );
              })}
              <Link
                to="/pms/dashboard"
                className="mt-4 flex items-center gap-2 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                ← Back to PMS Dashboard
              </Link>
            </>
          ) : (
            PMS_NAV.map((group) => {
              const Icon = group.icon;
              if (group.to) {
                const active = pathname === group.to;
                return (
                  <Link
                    key={group.key}
                    to={group.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{group.label}</span>}
                  </Link>
                );
              }

              const isOpen = Boolean(expandedGroups[group.key]);
              const hasActiveChild = group.children?.some((c) => pathname.startsWith(c.to));

              return (
                <div key={group.key}>
                  <button
                    onClick={() => toggleGroup(group.key)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                      hasActiveChild
                        ? 'text-blue-700 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/40'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{group.label}</span>}
                    </span>
                    {!sidebarCollapsed &&
                      (isOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />)}
                  </button>
                  {isOpen && !sidebarCollapsed && (
                    <div className="ml-6 pl-3 border-l border-slate-200 dark:border-slate-800 mt-0.5 mb-1 space-y-0.5">
                      {group.children!.map((child) => {
                        const active = pathname === child.to;
                        return (
                          <Link
                            key={child.to}
                            to={child.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`block px-2.5 py-1.5 rounded-md text-xs transition-colors truncate ${
                              active
                                ? 'bg-blue-600 text-white font-medium'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs">
            <Link to="/pms/account/privacy" className="flex items-center gap-2 px-2 py-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600">
              <ShieldCheck className="w-3.5 h-3.5" /> Privacy &amp; DPDP Rights
            </Link>
            <Link to="/support" className="flex items-center gap-2 px-2 py-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600">
              <HelpCircle className="w-3.5 h-3.5" /> Support Guides
            </Link>
            {isSuperAdmin || role === 'Admin' ? (
              <Link
                to={isSuperAdmin ? '/account/billing' : '/pms/billing'}
                className="flex items-center gap-2 px-2 py-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600"
              >
                <Award className="w-3.5 h-3.5" /> Plan: {firm?.plan_code === 'free_trial' ? '7-Day Trial' : firm?.plan_code}
              </Link>
            ) : (
              <div className="flex items-center gap-2 px-2 py-1.5 text-slate-500 dark:text-slate-400">
                <Award className="w-3.5 h-3.5" /> Plan: {firm?.plan_code === 'free_trial' ? '7-Day Trial (2 GB)' : firm?.plan_code}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 bg-slate-950/40 z-40 lg:hidden" />
      )}

      {/* LEVEL 3: Cobalt Top Navbar + Light Grey Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 bg-[#1D4ED8] dark:bg-slate-900 border-b border-blue-800 dark:border-slate-800 text-white px-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-blue-600/60 text-white"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              onClick={() => setSearchOpen(true)}
              className="flex-1 max-w-md flex items-center justify-between gap-3 px-3.5 py-1.5 rounded-lg bg-white text-slate-500 text-xs hover:bg-blue-50 transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">Search by Name, Trade Name or File No</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-600 rounded border border-slate-200">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              onClick={() => setWhatsNewOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/80 hover:bg-blue-600 text-xs font-medium text-white whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              What&apos;s New
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg hover:bg-blue-600/70 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-[10px] font-mono font-bold flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold">Notifications</span>
                    <button
                      onClick={async () => {
                        try {
                          await api.post('/notifications/mark-read');
                          setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
                        } catch (err: any) {
                          notify(err?.message || 'Failed to mark notifications read', 'error');
                        }
                      }}
                      className="text-[11px] text-blue-600 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setNotifOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                          className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                            !n.is_read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <div className="text-xs font-semibold">{n.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{n.body}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile & Theme Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg hover:bg-blue-600/70 transition-colors"
              >
                <span className="w-7 h-7 rounded-full bg-white text-blue-700 font-bold text-xs flex items-center justify-center">
                  {user?.short_name || 'EF'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 hidden sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 p-3 space-y-3">
                  <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-sm font-semibold">{user?.full_name}</div>
                    <div className="text-xs text-slate-500">{user?.email}</div>
                    <div className="text-xs text-blue-700 dark:text-blue-400 font-medium mt-1">
                      Firm: {firm?.name} ({role})
                    </div>
                  </div>

                  {firms.length > 1 && (
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 mb-1">Switch Firm Workspace</div>
                      <select
                        value={firm?.id || ''}
                        onChange={async (e) => {
                          try {
                            await switchFirm(e.target.value);
                            setProfileOpen(false);
                          } catch (err: any) {
                            notify(err?.message || 'Failed to switch firm workspace', 'error');
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                      >
                        {firms.map((f) => (
                          <option key={f.id} value={f.id} className="text-slate-900">
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <div className="text-[11px] font-medium text-slate-500 mb-1.5">Appearance</div>
                    <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                      {[
                        { id: 'light', label: 'Light', icon: Sun },
                        { id: 'dark', label: 'Dark', icon: Moon },
                        { id: 'system', label: 'Device', icon: Monitor },
                      ].map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setTheme(t.id as any)}
                          className={`flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                            theme === t.id
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <t.icon className="w-3 h-3" />
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                    <Link
                      to="/pms/account/privacy"
                      onClick={() => setProfileOpen(false)}
                      className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Privacy &amp; DPDP Rights
                    </Link>
                    {isSuperAdmin && (
                      <>
                        <Link
                          to="/account/profile"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          User Profile &amp; 2FA
                        </Link>
                        <Link
                          to="/account/dpdp"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          DPDP &amp; 72h Breach Governance
                        </Link>
                        <Link
                          to="/account/firms"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Manage Firms
                        </Link>
                        <Link
                          to="/account/users-data"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          All Users &amp; Client Data Vault
                        </Link>
                        <Link
                          to="/account/integrations"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Super Admin Integrations &amp; Storage
                        </Link>
                        <Link
                          to="/account/promotions"
                          onClick={() => setProfileOpen(false)}
                          className="block px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Promotional Automation
                        </Link>
                      </>
                    )}
                    <button
                      onClick={async () => {
                        await logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {/* Bottom-right Floating Messaging Widget */}
      <div className="fixed bottom-4 right-5 z-40">
        {chatDrawerOpen ? (
          <div className="w-80 sm:w-96 h-[420px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-[#1D4ED8] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <MessageCircle className="w-4 h-4" />
                <span>Messaging</span>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/pms/chat"
                  onClick={() => setChatDrawerOpen(false)}
                  className="text-[11px] text-blue-100 hover:text-white underline"
                >
                  Open full chat
                </Link>
                <button onClick={() => setChatDrawerOpen(false)} className="p-1 hover:bg-blue-600 rounded">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
              <select
                value={activeConvId}
                onChange={(e) => setActiveConvId(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              >
                {conversations.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-900">
                    [{c.kind}] {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#F4F6FA] dark:bg-slate-950">
              {chatMsgs.length === 0 ? (
                <div className="text-center text-xs text-slate-500 mt-10">No messages in this conversation yet.</div>
              ) : (
                chatMsgs.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <span className="text-[10px] text-slate-500 mb-0.5">{m.sender_name}</span>
                      <div
                        className={`px-3 py-2 rounded-lg text-xs max-w-[85%] ${
                          mine
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {m.content}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={sendQuickChat} className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
              <button className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium">
                Send
              </button>
            </form>
          </div>
        ) : (
          <button
            onClick={() => setChatDrawerOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-semibold rounded-lg shadow-lg transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Messaging</span>
          </button>
        )}
      </div>

      {/* Ctrl+K Search Modal */}
      <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title="Quick Search" subtitle="Search clients, tasks, or contacts across your firm">
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type client name, trade name, file no, or task..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
            />
          </div>

          {searchResults.clients.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Clients</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {searchResults.clients.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSearchOpen(false);
                      navigate(`/pms/clients/${c.id}`);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span className="font-medium">{c.file_no} - {c.name}</span>
                    <span className="font-mono-tabular text-slate-500">{c.pan || c.gstin}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {searchResults.tasks.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Tasks</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {searchResults.tasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSearchOpen(false);
                      navigate('/pms/tasks/list');
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span>{t.title} · {t.client_name}</span>
                    <span className="font-mono-tabular text-slate-500">{t.period}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* What's New Modal */}
      <Modal open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} title="What's New in EASYFIRMS PMS">
        <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">Client Documents &amp; Tiered Vault</div>
            <p className="mt-1">Upload and organize client returns, KYC, audit files, and DSC certificates under the new Documents menu with automatic tier-based vault storage.</p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white">QRMP Statutory Task Engine</div>
            <p className="mt-1">Automatic Monthly vs Quarterly filtering for GSTR-1, GSTR-3B, IFF, and PMT-06 with duplicate period protection.</p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
