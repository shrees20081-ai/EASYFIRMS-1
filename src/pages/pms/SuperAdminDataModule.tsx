import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HardDrive,
  KeyRound,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  api,
  downloadAuthenticatedFile,
  exportToExcel,
  formatDateDisplay,
} from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, Modal, TableSkeleton, useToast } from '../../components/ui/SharedUI';
import { DocumentPreviewModal, formatBytes } from './DocumentsModule';

type TabKey = 'clients' | 'users' | 'documents';

export function AccountUsersDataPage() {
  const { notify } = useToast();
  const { switchFirm } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabKey>('clients');
  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingFirmId, setSyncingFirmId] = useState<string | null>(null);
  const [lastSyncInfo, setLastSyncInfo] = useState<string>('');

  // Overview + Users
  const [summary, setSummary] = useState<any>({
    totalUsers: 0,
    freeUsers: 0,
    paidUsers: 0,
    totalFirms: 0,
    totalClients: 0,
    totalFiles: 0,
    totalStorageBytes: 0,
    trigisConnected: false,
    r2Connected: false,
    d1Connected: false,
    cloudStatus: null,
  });
  const [users, setUsers] = useState<any[]>([]);
  const [userFilterOptions, setUserFilterOptions] = useState<{ firmTypes: string[]; roles: string[] }>({
    firmTypes: [],
    roles: [],
  });
  const [userSearch, setUserSearch] = useState('');
  const [userPlanFilter, setUserPlanFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [userTypeFilter, setUserTypeFilter] = useState('all');

  // Clients
  const [clients, setClients] = useState<any[]>([]);
  const [clientCounts, setClientCounts] = useState<any>({ total: 0, filtered: 0, freeTierClients: 0, paidTierClients: 0 });
  const [clientFilterOptions, setClientFilterOptions] = useState<{
    firms: any[];
    clientTypes: string[];
    userTypes: string[];
  }>({ firms: [], clientTypes: [], userTypes: [] });
  const [clientSearch, setClientSearch] = useState('');
  const [clientFirmFilter, setClientFirmFilter] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState('all');
  const [clientUserTypeFilter, setClientUserTypeFilter] = useState('all');
  const [clientPlanTierFilter, setClientPlanTierFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [groupByClientType, setGroupByClientType] = useState(false);

  // Documents
  const [documents, setDocuments] = useState<any[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [docFirmFilter, setDocFirmFilter] = useState('');

  // Modals
  const [selectedClient, setSelectedClient] = useState<any | null>(null);
  const [revealedClientLogins, setRevealedClientLogins] = useState<Record<string, string> | null>(null);
  const [revealingLogins, setRevealingLogins] = useState(false);
  const [previewFile, setPreviewFile] = useState<any | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const userParams = new URLSearchParams();
      if (userSearch.trim()) userParams.set('search', userSearch.trim());
      if (userPlanFilter !== 'all') userParams.set('plan', userPlanFilter);
      if (userTypeFilter !== 'all') userParams.set('userType', userTypeFilter);

      const clientParams = new URLSearchParams();
      if (clientSearch.trim()) clientParams.set('search', clientSearch.trim());
      if (clientFirmFilter) clientParams.set('firmId', clientFirmFilter);
      if (clientTypeFilter !== 'all') clientParams.set('clientType', clientTypeFilter);
      if (clientUserTypeFilter !== 'all') clientParams.set('userType', clientUserTypeFilter);
      if (clientPlanTierFilter !== 'all') clientParams.set('planTier', clientPlanTierFilter);

      const docParams = new URLSearchParams();
      if (docFirmFilter) docParams.set('firmId', docFirmFilter);
      if (docSearch.trim()) docParams.set('search', docSearch.trim());

      const [uRes, cRes, dRes] = await Promise.all([
        api.get(`/superadmin/users-data?${userParams.toString()}`),
        api.get(`/superadmin/clients?${clientParams.toString()}`),
        api.get(`/superadmin/documents?${docParams.toString()}`),
      ]);

      setSummary(uRes.summary || {});
      setUsers(Array.isArray(uRes.users) ? uRes.users : []);
      setUserFilterOptions(uRes.filterOptions || { firmTypes: [], roles: [] });

      setClients(Array.isArray(cRes.clients) ? cRes.clients : []);
      setClientCounts(cRes.counts || { total: 0, filtered: 0, freeTierClients: 0, paidTierClients: 0 });
      setClientFilterOptions(cRes.filterOptions || { firms: [], clientTypes: [], userTypes: [] });

      setDocuments(Array.isArray(dRes) ? dRes : []);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load platform directory', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [
    userPlanFilter,
    userTypeFilter,
    clientFirmFilter,
    clientTypeFilter,
    clientUserTypeFilter,
    clientPlanTierFilter,
    docFirmFilter,
  ]);

  const handleSyncAll = async (firmId?: string) => {
    if (firmId) setSyncingFirmId(firmId);
    else setSyncingAll(true);

    try {
      const res = await api.post('/superadmin/sync-all-storage', firmId ? { firmId } : {});
      if (res.mode === 'single') {
        const failover = [res.r2Mirrored ? 'Cloudflare R2' : '', res.d1Synced ? 'Cloudflare D1' : ''].filter(Boolean).join(' + ');
        const msg = `Synced firm snapshot to ${res.provider}${failover ? ` + ${failover}` : ''}`;
        setLastSyncInfo(msg);
        notify(msg);
      } else {
        const failover = [res.r2Mirrored ? 'Cloudflare R2' : '', res.d1Synced ? 'Cloudflare D1' : ''].filter(Boolean).join(' + ');
        const msg = `Synced ${res.firmsSynced} firms (${res.filesMigrated} files migrated) -> ${res.masterProvider}${failover ? ` + ${failover}` : ''}`;
        setLastSyncInfo(msg);
        notify(msg);
      }
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync to TrigisAPI & R2 failed', 'error');
    } finally {
      setSyncingAll(false);
      setSyncingFirmId(null);
    }
  };

  const openClientDetail = (client: any) => {
    setSelectedClient(client);
    setRevealedClientLogins(null);
  };

  const handleRevealClientLogins = async () => {
    if (!selectedClient) return;
    setRevealingLogins(true);
    try {
      const res = await api.post(`/superadmin/clients/${selectedClient.id}/reveal-logins`, {});
      setRevealedClientLogins(res || {});
      notify('Client portal credentials decrypted (audited)');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to decrypt portal logins', 'error');
    } finally {
      setRevealingLogins(false);
    }
  };

  const groupedClients = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const c of clients) {
      const key = c.client_type || 'Unspecified';
      const arr = groups.get(key) || [];
      arr.push(c);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [clients]);

  const exportClientsExcel = () => {
    exportToExcel(
      clients.map((c) => ({
        FileNo: c.file_no || '',
        ClientName: c.name || '',
        TradeName: c.trade_name || '',
        ClientType: c.client_type || '',
        ClientEmailID: c.email || '',
        ClientMobileNo: c.mobile || '',
        PAN: c.pan || '',
        TAN: c.tan || '',
        GSTApplicable: c.gst_applicable ? 'Yes' : 'No',
        GSTIN: c.gstin || '',
        GSTRegType: c.gst_reg_type || '',
        QRMPPreference: c.qrmp_preference || '',
        DOBOrIncDate: c.dob_inc || '',
        RegisteredAddress: c.registered_address || '',
        ApplicableTasks: (c.applicableTasks || []).join(', '),
        WorkingStaff: c.workingUserName || '',
        Tags: (c.tags || []).join(', '),
        Notes: c.notes || '',
        OwnerUserName: c.owner_name || '',
        OwnerUserEmail: c.owner_email || '',
        OwnerUserMobile: c.owner_mobile || '',
        OwnerUserRole: c.owner_role || '',
        FirmName: c.firm_name || '',
        FirmUserType: c.firm_type || '',
        PlanTier: c.isFreeTier ? 'Free Trial' : c.planName || c.plan_code,
        DocumentsCount: c.filesCount || 0,
        CreatedAt: c.created_at || '',
      })),
      'easyfirms-all-users-clients.xlsx',
      'Clients'
    );
  };

  const exportUsersExcel = () => {
    exportToExcel(
      users.map((u) => ({
        UserName: u.full_name,
        EmailID: u.email,
        MobileNo: u.mobile || '',
        UserRole: u.user_role,
        FirmName: u.firm_name,
        FirmType: u.firm_type,
        City: u.firm_city || '',
        PlanTier: u.isFreeTier ? 'Free Trial' : u.planName || u.plan_code,
        ClientsCount: u.clients_count,
        TasksCount: u.tasks_count,
        FilesCount: u.files_count,
        StorageUsedBytes: u.storage_used_bytes,
        JoinedAt: u.user_created_at,
      })),
      'easyfirms-all-users.xlsx',
      'Users'
    );
  };

  const inspectUserClients = (u: any) => {
    setClientFirmFilter(u.firm_id);
    setTab('clients');
  };

  const inspectUserDocs = (u: any) => {
    setDocFirmFilter(u.firm_id);
    setTab('documents');
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="w-6 h-6 text-blue-700 dark:text-blue-400" />
            All Users &amp; Client Data Vault
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 max-w-3xl">
            Super Admin cross-tenant directory across every free trial and paid user account. View every saved client record, email ID, mobile number, portal setup, and file stored strictly on TrigisAPI with Cloudflare R2 &amp; Cloudflare D1 failover.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/account/integrations"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 text-blue-600" />
            TrigisAPI, R2 &amp; D1 Keys
          </Link>
          <button
            type="button"
            disabled={syncingAll}
            onClick={() => handleSyncAll()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll ? 'Syncing All Data...' : 'Sync All Data to TrigisAPI & Cloudflare'}
          </button>
        </div>
      </div>

      {lastSyncInfo && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {lastSyncInfo}
          </span>
          <button type="button" onClick={() => setLastSyncInfo('')} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Registered Users</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {summary.totalUsers || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {summary.freeUsers || 0} Free · {summary.paidUsers || 0} Paid
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Total Firms</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {summary.totalFirms || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">All tenant workspaces</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Saved Clients</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-blue-700 dark:text-blue-400">
            {summary.totalClients || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {clientCounts.freeTierClients || 0} Free · {clientCounts.paidTierClients || 0} Paid
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Stored Documents</div>
          <div className="font-mono-tabular text-2xl font-bold mt-1 text-slate-900 dark:text-white">
            {summary.totalFiles || 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            {formatBytes(Number(summary.totalStorageBytes || 0))} total
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Cloud Routing</div>
          <div className="mt-1.5 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">TrigisAPI</span>
              <span className={`font-semibold ${summary.trigisConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
                {summary.trigisConnected ? 'Primary Active' : 'Not Configured'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Cloudflare R2</span>
              <span className={`font-semibold ${summary.r2Connected ? 'text-emerald-600' : 'text-slate-400'}`}>
                {summary.r2Connected ? 'Failover Ready' : 'Not Configured'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Cloudflare D1</span>
              <span className={`font-semibold ${summary.d1Connected ? 'text-emerald-600' : 'text-slate-400'}`}>
                {summary.d1Connected ? 'SQL Ready' : 'Not Configured'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-6 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab('clients')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'clients'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Client Form Data ({clientCounts.filtered ?? clients.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('users')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'users'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          All Users &amp; Firms ({users.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('documents')}
          className={`pb-2.5 border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'documents'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          All Stored Documents ({documents.length})
        </button>
      </div>

      {/* TAB 1: CLIENT FORM DATA ACROSS ALL USERS */}
      {tab === 'clients' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                placeholder="Search client email, mobile, name, PAN, GSTIN, or owner email..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>

            <select
              value={clientTypeFilter}
              onChange={(e) => setClientTypeFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="all">All Client Types</option>
              {clientFilterOptions.clientTypes.map((ct) => (
                <option key={ct} value={ct} className="text-slate-900">
                  {ct}
                </option>
              ))}
            </select>

            <select
              value={clientUserTypeFilter}
              onChange={(e) => setClientUserTypeFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="all">All User Types</option>
              {clientFilterOptions.userTypes.map((ut) => (
                <option key={ut} value={ut} className="text-slate-900">
                  {ut}
                </option>
              ))}
            </select>

            <select
              value={clientPlanTierFilter}
              onChange={(e) => setClientPlanTierFilter(e.target.value as any)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="all">Free &amp; Paid Users</option>
              <option value="free">Free Trial Only</option>
              <option value="paid">Paid Users Only</option>
            </select>

            <select
              value={clientFirmFilter}
              onChange={(e) => setClientFirmFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 max-w-[200px]"
            >
              <option value="">All Firms ({clientFilterOptions.firms.length})</option>
              {clientFilterOptions.firms.map((f) => (
                <option key={f.id} value={f.id} className="text-slate-900">
                  {f.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadAll}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              Apply
            </button>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={groupByClientType}
                onChange={(e) => setGroupByClientType(e.target.checked)}
              />
              <span>Group by Client Type</span>
            </label>

            <button
              type="button"
              onClick={exportClientsExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export Excel
            </button>
          </div>

          {loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <TableSkeleton rows={6} cols={6} />
            </div>
          ) : clients.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <EmptyState
                icon={Building2}
                title="No saved clients match the filters"
                description="Clear filters or check another user workspace to view saved client form records."
              />
            </div>
          ) : groupByClientType ? (
            <div className="space-y-4">
              {groupedClients.map(([cType, rows]) => (
                <div
                  key={cType}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">{cType}</span>
                    <span className="font-mono-tabular text-slate-500">{rows.length} client(s)</span>
                  </div>
                  <ClientsDirectoryTable rows={rows} onInspect={openClientDetail} />
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <ClientsDirectoryTable rows={clients} onInspect={openClientDetail} />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ALL REGISTERED USERS & FIRMS */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                placeholder="Search user name, email ID, mobile number, or firm..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>

            <select
              value={userPlanFilter}
              onChange={(e) => setUserPlanFilter(e.target.value as any)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="all">All Tiers (Free &amp; Paid)</option>
              <option value="free">Free Trial</option>
              <option value="paid">Paid Plans</option>
            </select>

            <select
              value={userTypeFilter}
              onChange={(e) => setUserTypeFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="all">All User Types &amp; Roles</option>
              {userFilterOptions.roles.map((r) => (
                <option key={`role-${r}`} value={r} className="text-slate-900">
                  Role: {r}
                </option>
              ))}
              {userFilterOptions.firmTypes.map((ft) => (
                <option key={`ft-${ft}`} value={ft} className="text-slate-900">
                  Practice: {ft}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadAll}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              Search
            </button>

            <button
              type="button"
              onClick={exportUsersExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export Users
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : users.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No users found"
                description="Registered firm owners and staff across free and paid accounts will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">USER &amp; ROLE</th>
                      <th className="px-4 py-3 font-semibold">EMAIL ID &amp; MOBILE</th>
                      <th className="px-4 py-3 font-semibold">FIRM &amp; USER TYPE</th>
                      <th className="px-4 py-3 font-semibold">PLAN TIER</th>
                      <th className="px-4 py-3 font-semibold">SAVED DATA</th>
                      <th className="px-4 py-3 font-semibold text-right">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {users.map((u) => {
                      const syncingThis = syncingFirmId === u.firm_id;
                      return (
                        <tr key={`${u.user_id}-${u.firm_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-white">{u.full_name}</div>
                            <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                              {u.user_role} · {u.membership_status}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular">
                            <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                              <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{u.email}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{u.mobile || 'Not provided'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-white">{u.firm_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {u.firm_type}
                              {u.firm_city ? ` · ${u.firm_city}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                u.isFreeTier
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {u.isFreeTier ? 'Free Trial' : u.planName || u.plan_code}
                            </span>
                            <div className="text-[11px] text-slate-500 font-mono-tabular">
                              Quota {(Number(u.storage_quota_mb || 2048) / 1024).toFixed(1)} GB
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular whitespace-nowrap">
                            <div className="text-slate-800 dark:text-slate-200">
                              {u.clients_count} Clients · {u.tasks_count} Tasks
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {u.files_count} Docs ({formatBytes(Number(u.storage_used_bytes || 0))})
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-3">
                              <button
                                type="button"
                                onClick={() => inspectUserClients(u)}
                                className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                              >
                                Clients
                              </button>
                              <button
                                type="button"
                                onClick={() => inspectUserDocs(u)}
                                className="text-slate-700 dark:text-slate-200 hover:underline font-medium"
                              >
                                Files
                              </button>
                              <button
                                type="button"
                                disabled={syncingThis}
                                onClick={() => handleSyncAll(u.firm_id)}
                                className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium disabled:opacity-50"
                              >
                                {syncingThis ? 'Syncing...' : 'Sync DB'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await switchFirm(u.firm_id);
                                  navigate('/pms/clients/list');
                                }}
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-700 hover:underline"
                                title="Switch into this user's firm workspace"
                              >
                                <ExternalLink className="w-3 h-3" /> Open
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ALL STORED DOCUMENTS ACROSS ALL USERS */}
      {tab === 'documents' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                placeholder="Search file name, client, firm, uploader email, or storage provider..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
              />
            </div>

            <select
              value={docFirmFilter}
              onChange={(e) => setDocFirmFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="">All Firms ({clientFilterOptions.firms.length})</option>
              {clientFilterOptions.firms.map((f) => (
                <option key={f.id} value={f.id} className="text-slate-900">
                  {f.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadAll}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              Search
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loading ? (
              <TableSkeleton rows={5} cols={6} />
            ) : documents.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No documents found"
                description="Uploaded client and task files across all user accounts appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">DOCUMENT</th>
                      <th className="px-4 py-3 font-semibold">CLIENT &amp; CONTACT</th>
                      <th className="px-4 py-3 font-semibold">FIRM &amp; UPLOADER</th>
                      <th className="px-4 py-3 font-semibold">STORAGE VAULT</th>
                      <th className="px-4 py-3 font-semibold">SIZE &amp; DATE</th>
                      <th className="px-4 py-3 font-semibold text-right">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {documents.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span className="truncate max-w-[230px]" title={doc.file_name}>
                              {doc.file_name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 ml-5">{doc.doc_category || 'General'}</div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {doc.client_name || 'Firm General'}
                          </div>
                          {(doc.client_email || doc.client_mobile) && (
                            <div className="text-[11px] text-slate-500 font-mono-tabular">
                              {[doc.client_email, doc.client_mobile].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {doc.firm_name}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              ({doc.isFreeTier ? 'Free' : 'Paid'})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {doc.uploaded_by_email || doc.uploaded_by_name || '-'}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-medium text-blue-700 dark:text-blue-400">
                          {doc.storage_provider}
                        </td>
                        <td className="px-4 py-2.5 font-mono-tabular whitespace-nowrap">
                          <div>{formatBytes(Number(doc.size_bytes || 0))}</div>
                          <div className="text-[11px] text-slate-500">{formatDateDisplay(doc.created_at)}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setPreviewFile(doc)}
                              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-blue-700 hover:underline font-medium"
                            >
                              <Eye className="w-3.5 h-3.5" /> View
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(`/files/${doc.id}/download`, doc.file_name).catch((err) =>
                                  notify(err instanceof Error ? err.message : 'Download failed', 'error')
                                )
                              }
                              className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-medium"
                            >
                              <Download className="w-3.5 h-3.5" /> Download
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Saved Client Form Data Modal */}
      <Modal
        open={Boolean(selectedClient)}
        onClose={() => setSelectedClient(null)}
        title={selectedClient ? `${selectedClient.file_no} · ${selectedClient.name}` : 'Client Record'}
        subtitle={
          selectedClient
            ? `${selectedClient.client_type} · Owner: ${selectedClient.owner_name} (${selectedClient.firm_name} · ${selectedClient.isFreeTier ? 'Free Trial' : selectedClient.planName})`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {selectedClient && (
          <div className="space-y-5 text-xs">
            {/* Owner Account Banner */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid sm:grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">Saved By User / Firm</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{selectedClient.owner_name}</div>
                <div className="text-[11px] text-slate-500">
                  {selectedClient.owner_role} · {selectedClient.firm_type}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">Owner Email &amp; Mobile</div>
                <div className="font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                  {selectedClient.owner_email || '-'}
                </div>
                <div className="font-mono-tabular text-slate-600 dark:text-slate-300">
                  {selectedClient.owner_mobile || '-'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 uppercase font-semibold">Subscription Tier</div>
                <div
                  className={`font-semibold mt-0.5 ${
                    selectedClient.isFreeTier ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {selectedClient.isFreeTier ? 'Free Trial (2 GB Vault)' : selectedClient.planName}
                </div>
                <div className="text-[11px] text-slate-500">{selectedClient.firm_name}</div>
              </div>
            </div>

            {/* Client Form Fields Grid */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  Basic Details &amp; Contact Info
                </div>
                <FieldRow label="File No" value={selectedClient.file_no} mono />
                <FieldRow label="Client Type" value={selectedClient.client_type} />
                <FieldRow label="Client Name" value={selectedClient.name} />
                <FieldRow label="Trade Name" value={selectedClient.trade_name || '-'} />
                <FieldRow label="Email ID" value={selectedClient.email || 'Not entered'} mono highlight />
                <FieldRow label="Mobile No" value={selectedClient.mobile || 'Not entered'} mono highlight />
                <FieldRow label="DOB / Inc Date" value={selectedClient.dob_inc || '-'} mono />
                <FieldRow label="Registered Address" value={selectedClient.registered_address || '-'} />
                <FieldRow label="Notes" value={selectedClient.notes || '-'} />
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  Tax, GST &amp; Practice Setup
                </div>
                <FieldRow label="PAN" value={selectedClient.pan || '-'} mono />
                <FieldRow label="TAN" value={selectedClient.tan || '-'} mono />
                <FieldRow label="GST Applicable" value={selectedClient.gst_applicable ? 'Yes' : 'No'} />
                <FieldRow label="GSTIN" value={selectedClient.gstin || '-'} mono />
                <FieldRow label="GST Reg Type" value={selectedClient.gst_reg_type || '-'} />
                <FieldRow label="QRMP Return Frequency" value={selectedClient.qrmp_preference || '-'} />
                <FieldRow label="Working Staff" value={selectedClient.workingUserName || '-'} />
                <FieldRow
                  label="Other Assigned Staff"
                  value={
                    (selectedClient.otherUsersResolved || []).length > 0
                      ? selectedClient.otherUsersResolved.join(', ')
                      : '-'
                  }
                />
                <FieldRow
                  label="Groups"
                  value={
                    (selectedClient.groups || []).length > 0
                      ? selectedClient.groups.map((g: any) => g.name).join(', ')
                      : '-'
                  }
                />
                <FieldRow
                  label="Tags"
                  value={(selectedClient.tags || []).length > 0 ? selectedClient.tags.join(', ') : '-'}
                />
              </div>
            </div>

            {/* Applicable Tasks & Custom Fields */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                  Applicable Compliance Tasks ({(selectedClient.applicableTasks || []).length})
                </div>
                {(selectedClient.applicableTasks || []).length === 0 ? (
                  <div className="text-slate-500">No applicable task templates selected.</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedClient.applicableTasks || []).map((t: string) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                  Custom Fields
                </div>
                {Object.keys(selectedClient.customValues || {}).length === 0 ? (
                  <div className="text-slate-500">No custom fields filled.</div>
                ) : (
                  <div className="space-y-1.5">
                    {Object.entries(selectedClient.customValues || {}).map(([k, v]) => (
                      <FieldRow key={k} label={k} value={String(v || '-')} />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Linked Contact Persons */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
              <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                Linked Contact Persons ({(selectedClient.contacts || []).length})
              </div>
              {(selectedClient.contacts || []).length === 0 ? (
                <div className="text-slate-500">No linked contact persons.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selectedClient.contacts || []).map((ct: any) => (
                    <div key={ct.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">{ct.name}</span>
                        {ct.designation && <span className="text-slate-500"> ({ct.designation})</span>}
                        {ct.is_primary && <span className="ml-2 text-blue-700 font-medium">Primary</span>}
                      </div>
                      <div className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        {[ct.primary_email, ct.primary_mobile, ct.pan ? `PAN: ${ct.pan}` : ''].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Portal Credentials + Uploaded Files */}
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-blue-600" /> Saved Portal Logins
                  </span>
                  {selectedClient.hasLogins && (
                    <button
                      type="button"
                      disabled={revealingLogins}
                      onClick={handleRevealClientLogins}
                      className="text-blue-700 dark:text-blue-400 hover:underline font-semibold"
                    >
                      {revealingLogins ? 'Decrypting...' : revealedClientLogins ? 'Decrypted' : 'Reveal Passwords'}
                    </button>
                  )}
                </div>
                {Object.keys(revealedClientLogins || selectedClient.maskedLogins || {}).length === 0 ? (
                  <div className="text-slate-500">No portal credentials saved for this client.</div>
                ) : (
                  <div className="space-y-1">
                    {Object.entries(revealedClientLogins || selectedClient.maskedLogins || {})
                      .filter(([, v]) => String(v || '').trim() !== '')
                      .map(([k, v]) => (
                        <FieldRow key={k} label={k} value={String(v)} mono />
                      ))}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1.5 mb-2">
                  Client Documents ({(selectedClient.files || []).length})
                </div>
                {(selectedClient.files || []).length === 0 ? (
                  <div className="text-slate-500">No documents uploaded for this client.</div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                    {(selectedClient.files || []).map((f: any) => (
                      <div key={f.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-white">{f.file_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {f.storage_provider} · {formatBytes(Number(f.size_bytes || 0))}
                          </div>
                        </div>
                        <div className="inline-flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            className="text-slate-700 dark:text-slate-200 hover:text-blue-700 hover:underline font-medium"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) =>
                                notify(err instanceof Error ? err.message : 'Download failed', 'error')
                              )
                            }
                            className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                          >
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <DocumentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

function ClientsDirectoryTable({ rows, onInspect }: { rows: any[]; onInspect: (client: any) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
          <tr>
            <th className="px-4 py-3 font-semibold">FILE NO &amp; CLIENT</th>
            <th className="px-4 py-3 font-semibold">CLIENT TYPE</th>
            <th className="px-4 py-3 font-semibold">CLIENT EMAIL ID &amp; MOBILE</th>
            <th className="px-4 py-3 font-semibold">PAN / GSTIN / QRMP</th>
            <th className="px-4 py-3 font-semibold">USER / FIRM OWNER</th>
            <th className="px-4 py-3 font-semibold text-right">FORM DATA</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td className="px-4 py-3">
                <div className="font-semibold text-slate-900 dark:text-white">
                  <span className="font-mono-tabular text-blue-700 dark:text-blue-400 mr-1.5">#{c.file_no}</span>
                  {c.name}
                </div>
                {c.trade_name && <div className="text-[11px] text-slate-500">{c.trade_name}</div>}
              </td>
              <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{c.client_type}</td>
              <td className="px-4 py-3 font-mono-tabular">
                <div className="flex items-center gap-1.5 text-slate-900 dark:text-white">
                  <Mail className="w-3 h-3 text-blue-600 shrink-0" />
                  <span>{c.email || '—'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>{c.mobile || '—'}</span>
                </div>
              </td>
              <td className="px-4 py-3 font-mono-tabular">
                <div className="text-slate-800 dark:text-slate-200">{c.pan || '—'}</div>
                <div className="text-[11px] text-slate-500">
                  {c.gstin ? `${c.gstin} · ${c.qrmp_preference}` : c.gst_applicable ? c.qrmp_preference : 'Non-GST'}
                </div>
              </td>
              <td className="px-4 py-3">
                <div className="font-medium text-slate-900 dark:text-white">
                  {c.owner_name}{' '}
                  <span
                    className={`text-[11px] font-semibold ${
                      c.isFreeTier ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    ({c.isFreeTier ? 'Free' : 'Paid'})
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {c.owner_role} · {c.firm_type} · {c.firm_name}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-500">
                  {c.owner_email}
                  {c.owner_mobile ? ` · ${c.owner_mobile}` : ''}
                </div>
              </td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onInspect(c)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg font-semibold"
                >
                  <Eye className="w-3.5 h-3.5" /> Full Data
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FieldRow({
  label,
  value,
  mono = false,
  highlight = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 border-b border-slate-50 dark:border-slate-800/60 last:border-b-0">
      <span className="text-slate-500 shrink-0">{label}</span>
      <span
        className={`text-right break-words ${mono ? 'font-mono-tabular' : ''} ${
          highlight ? 'font-semibold text-blue-700 dark:text-blue-400' : 'text-slate-900 dark:text-white'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
