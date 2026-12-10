import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Check,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FolderDown,
  Laptop,
  Monitor,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from './PublicWebsite';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/SharedUI';
import {
  deleteDesktopTigrisAdminConfig,
  detectDesktopPlatform,
  executeDirectInstallerDownload,
  fetchDesktopReleaseStatus,
  fetchDesktopTigrisAdminConfig,
  formatBytesLabel,
  MAC_INSTALLER_FILENAME,
  saveDesktopTigrisAdminConfig,
  uploadInstallerDirectToTigris,
  WIN_INSTALLER_FILENAME,
  type DesktopReleaseStatus,
  type DesktopTargetPlatform,
  type DesktopTigrisAdminSummary,
} from '../lib/desktopDownload';

type TargetPlatform = DesktopTargetPlatform;

const WIN_ARTIFACT_NAME = WIN_INSTALLER_FILENAME;
const MAC_ARTIFACT_NAME = MAC_INSTALLER_FILENAME;

const DESKTOP_CAPABILITIES = [
  {
    index: '01',
    title: 'Live Cloud Workspace Sync',
    summary:
      'Signs into your firm’s live production PMS and Books workspace automatically so partners, articles, and branches stay in real-time sync across web and desktop.',
    icon: RefreshCw,
  },
  {
    index: '02',
    title: 'System Tray & Background Minimize',
    summary:
      'Closes cleanly to the Windows system tray or macOS menu bar extra without dropping your session. Switch between PMS Dashboard and Books with one click.',
    icon: Monitor,
  },
  {
    index: '03',
    title: 'Startup Auto-Launch Option',
    summary:
      'Toggle Launch at System Startup from the tray or Preferences window so your daily compliance desk and client registers are ready the moment you log in.',
    icon: Power,
  },
  {
    index: '04',
    title: 'Native OS Notifications & PDF Saving',
    summary:
      'Invoice PDFs, Balance Sheets, P&L statements, and Excel registers save straight to your Downloads folder with click-to-open native desktop notifications.',
    icon: FolderDown,
  },
];

export default function DesktopDownloadPage() {
  const { notify } = useToast();
  const { isSuperAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const detectedOs = useMemo(() => detectDesktopPlatform(), []);
  const setupRequested = searchParams.get('setup') === '1';

  const [selectedOs, setSelectedOs] = useState<TargetPlatform>(detectedOs);
  const [showBuildGuide, setShowBuildGuide] = useState(setupRequested);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<DesktopReleaseStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [downloadingOs, setDownloadingOs] = useState<TargetPlatform | null>(null);

  // Super Admin Tigris configuration & uploader state
  const [adminTigris, setAdminTigris] = useState<DesktopTigrisAdminSummary | null>(null);
  const [tigrisEndpoint, setTigrisEndpoint] = useState('https://t3.storage.dev');
  const [tigrisBucket, setTigrisBucket] = useState('');
  const [tigrisAccessKey, setTigrisAccessKey] = useState('');
  const [tigrisSecretKey, setTigrisSecretKey] = useState('');
  const [tigrisRegion, setTigrisRegion] = useState('auto');
  const [tigrisPublicUrl, setTigrisPublicUrl] = useState('');
  const [savingTigris, setSavingTigris] = useState(false);

  const [uploadingOs, setUploadingOs] = useState<TargetPlatform | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const winFileInputRef = useRef<HTMLInputElement>(null);
  const macFileInputRef = useRef<HTMLInputElement>(null);

  const refreshStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const status = await fetchDesktopReleaseStatus();
      setReleaseStatus(status);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  const refreshAdminTigris = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const info = await fetchDesktopTigrisAdminConfig();
      setAdminTigris(info);
      if (info.savedConfig?.configured) {
        setTigrisEndpoint(info.savedConfig.endpoint || 'https://t3.storage.dev');
        setTigrisBucket(info.savedConfig.bucket || '');
        setTigrisRegion(info.savedConfig.region || 'auto');
        setTigrisPublicUrl(info.savedConfig.publicBaseUrl || '');
      }
    } catch {
      // ignore if session expired
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (setupRequested) {
      setShowBuildGuide(true);
    }
  }, [setupRequested]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (isSuperAdmin) {
      void refreshAdminTigris();
    }
  }, [isSuperAdmin, refreshAdminTigris]);

  const activeReady =
    selectedOs === 'windows' ? Boolean(releaseStatus?.windowsReady) : Boolean(releaseStatus?.macReady);
  const activeSource =
    selectedOs === 'windows' ? releaseStatus?.windowsSource : releaseStatus?.macSource;

  const handleCopyCommand = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(id);
      notify('Command copied to clipboard', 'success');
      setTimeout(() => setCopiedCmd((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      notify('Could not access clipboard in this browser', 'error');
    }
  };

  const handleDownloadAction = async (platform: TargetPlatform) => {
    if (downloadingOs) return;
    setSelectedOs(platform);
    setDownloadingOs(platform);
    try {
      const result = await executeDirectInstallerDownload(platform);
      if (result.started) {
        notify(
          `Downloading ${result.fileName} — open to run one-click setup (auto-launches in under 2 minutes).`,
          'success',
        );
      } else {
        setShowBuildGuide(true);
        notify(
          `No published ${platform === 'mac' ? '.dmg' : '.exe'} release found yet. Follow the Release Setup steps below.`,
          'info',
        );
      }
    } finally {
      setDownloadingOs(null);
    }
  };

  const handleSaveTigrisConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTigris) return;
    setSavingTigris(true);
    try {
      const res = await saveDesktopTigrisAdminConfig({
        endpoint: tigrisEndpoint.trim() || 'https://t3.storage.dev',
        bucket: tigrisBucket.trim(),
        accessKeyId: tigrisAccessKey.trim(),
        secretAccessKey: tigrisSecretKey.trim() || undefined,
        region: tigrisRegion.trim() || 'auto',
        publicBaseUrl: tigrisPublicUrl.trim() || undefined,
      });
      notify(res.note || 'Tigris credentials verified and saved.', 'success');
      setTigrisAccessKey('');
      setTigrisSecretKey('');
      await Promise.all([refreshAdminTigris(), refreshStatus()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save Tigris credentials.', 'error');
    } finally {
      setSavingTigris(false);
    }
  };

  const handleClearSavedTigris = async () => {
    try {
      await deleteDesktopTigrisAdminConfig();
      setTigrisBucket('');
      setTigrisAccessKey('');
      setTigrisSecretKey('');
      setTigrisPublicUrl('');
      notify('Removed dedicated desktop Tigris override.', 'success');
      await Promise.all([refreshAdminTigris(), refreshStatus()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove saved config.', 'error');
    }
  };

  const handleInstallerUpload = async (platform: TargetPlatform, file: File | undefined) => {
    if (!file || uploadingOs) return;
    setUploadingOs(platform);
    setUploadProgress(0);
    try {
      const result = await uploadInstallerDirectToTigris(platform, file, (pct) => setUploadProgress(pct));
      notify(
        `${result.filename} uploaded to Tigris (${result.bucket}) and is now live for public downloads.`,
        'success',
      );
      await refreshStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Installer upload to Tigris failed.', 'error');
    } finally {
      setUploadingOs(null);
      setUploadProgress(0);
    }
  };

  const sourceLabel = (src?: string) => {
    if (src === 'tigris') return 'Tigris Ready (Public Download)';
    if (src === 'r2') return 'Cloudflare R2 Ready';
    if (src === 'github') return 'GitHub Release Ready';
    if (src === 'explicit') return 'Direct Release Ready';
    return 'Release Setup Required';
  };

  const winSizeLabel = formatBytesLabel(releaseStatus?.windowsSizeBytes);
  const macSizeLabel = formatBytesLabel(releaseStatus?.macSizeBytes);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-[#2563EB] dark:text-blue-400">EASYFIRMS Desktop</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Version 1.0.0</span>
                <span aria-hidden="true">·</span>
                <span>One-Click 2-Minute Setup</span>
              </div>

              <h1
                className="font-display font-extrabold tracking-tight text-[#0F172A] dark:text-white mt-4 leading-[1.1]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', textWrap: 'balance' }}
              >
                EASYFIRMS Desktop App for Windows and macOS
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 mt-5 max-w-2xl leading-relaxed">
                Install EASYFIRMS with a single click—our Windows <span className="font-mono-tabular text-sm">.exe</span> setup installs and launches automatically within two minutes, giving you full PMS and Books parity, system tray controls, and native PDF exports.
              </p>

              {/* OS Switcher & Primary Download CTA */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSelectedOs('windows')}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedOs === 'windows'
                        ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    Windows (.exe)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOs('mac')}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedOs === 'mac'
                        ? 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    macOS (.dmg)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadAction(selectedOs)}
                  disabled={downloadingOs !== null}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {downloadingOs === selectedOs
                      ? 'Preparing Installer...'
                      : selectedOs === 'windows'
                        ? 'Download EASYFIRMS-Setup.exe'
                        : 'Download EASYFIRMS-mac.dmg'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowBuildGuide((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-4 py-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{showBuildGuide ? 'Hide Release Manager' : 'Tigris Upload & Release Setup'}</span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {selectedOs === 'windows'
                    ? 'Windows 10 / 11 (x64) · One-Click .exe + Auto-Launch'
                    : 'macOS 12 Monterey or later · Universal (Apple Silicon + Intel)'}
                </span>
                <span aria-hidden="true">·</span>
                <span>Detected OS: {detectedOs === 'mac' ? 'macOS' : 'Windows'}</span>
                <span aria-hidden="true">·</span>
                {checkingStatus ? (
                  <span>Checking release availability...</span>
                ) : activeReady ? (
                  <span className="text-[#059669] dark:text-emerald-400 font-medium">
                    {sourceLabel(activeSource)}
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    Release Setup Required
                  </span>
                )}
              </div>
            </div>

            {/* Right Platform Cards */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-[#F8FAFC] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Windows Desktop · One-Click Setup (&lt; 2 mins)
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                      EASYFIRMS for Windows
                    </h2>
                    <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                      {WIN_ARTIFACT_NAME}
                      {winSizeLabel ? ` · ${winSizeLabel}` : ''}
                    </p>
                  </div>
                  <Monitor className="w-5 h-5 text-[#2563EB] shrink-0 mt-1" />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  Double-click to install silently per user—creates Desktop &amp; Start Menu shortcuts and launches EASYFIRMS automatically on completion.
                </p>
                <div className="mt-4 flex items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <span
                    className={`text-xs font-medium ${
                      releaseStatus?.windowsReady
                        ? 'text-[#059669] dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {checkingStatus
                      ? 'Checking .exe...'
                      : releaseStatus?.windowsReady
                        ? sourceLabel(releaseStatus.windowsSource)
                        : 'Needs .exe Release'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadAction('windows')}
                    disabled={downloadingOs !== null}
                    className="px-4 py-2 text-xs font-semibold bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] hover:opacity-90 disabled:opacity-60 rounded-lg transition-opacity whitespace-nowrap shrink-0"
                  >
                    Download .exe
                  </button>
                </div>
              </div>

              <div className="bg-[#F8FAFC] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      macOS Desktop · Apple Silicon &amp; Intel
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                      EASYFIRMS for macOS
                    </h2>
                    <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                      {MAC_ARTIFACT_NAME}
                      {macSizeLabel ? ` · ${macSizeLabel}` : ''}
                    </p>
                  </div>
                  <Laptop className="w-5 h-5 text-[#2563EB] shrink-0 mt-1" />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  Universal disk image supporting M1/M2/M3/M4 &amp; Intel Macs with menu bar extra, Cmd shortcuts, and Notification Center alerts.
                </p>
                <div className="mt-4 flex items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <span
                    className={`text-xs font-medium ${
                      releaseStatus?.macReady
                        ? 'text-[#059669] dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {checkingStatus
                      ? 'Checking .dmg...'
                      : releaseStatus?.macReady
                        ? sourceLabel(releaseStatus.macSource)
                        : 'Needs .dmg Release'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadAction('mac')}
                    disabled={downloadingOs !== null}
                    className="px-4 py-2 text-xs font-semibold bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] hover:opacity-90 disabled:opacity-60 rounded-lg transition-opacity whitespace-nowrap shrink-0"
                  >
                    Download .dmg
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tigris Upload Manager & Release Setup Drawer */}
        {showBuildGuide && (
          <section className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60">
            <div className="max-w-7xl mx-auto px-6 py-10 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
                {setupRequested && !activeReady && (
                  <div className="mb-6 p-4 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      <span className="font-semibold text-[#0F172A] dark:text-white">
                        Installer release is not published yet.
                      </span>{' '}
                      Upload <span className="font-mono-tabular">{WIN_ARTIFACT_NAME}</span> to your Tigris bucket below (or publish via GitHub Actions) to activate instant public downloads for all landing page visitors.
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                      Tigris Installer Hosting &amp; Release Setup
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Host <span className="font-mono-tabular">{WIN_ARTIFACT_NAME}</span> on Tigris (<span className="font-mono-tabular">t3.storage.dev</span>) as primary public storage, with GitHub Releases and Cloudflare R2 as fallbacks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBuildGuide(false)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Close Panel
                  </button>
                </div>

                {/* Super Admin Direct Tigris Credential Form & .exe/.dmg Uploader */}
                <div className="mt-6">
                  {isSuperAdmin ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                      {/* Credentials Form */}
                      <form
                        onSubmit={handleSaveTigrisConfig}
                        className="lg:col-span-7 p-5 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Database className="w-4 h-4 text-[#2563EB] shrink-0" />
                            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                              Tigris Storage Credentials
                            </h3>
                          </div>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {adminTigris?.activeSource === 'saved'
                              ? `Active: Dedicated (${adminTigris.activeBucket})`
                              : adminTigris?.activeSource === 'desktop_env' || adminTigris?.activeSource === 'platform_env'
                                ? `Active: Environment (${adminTigris.activeBucket})`
                                : adminTigris?.activeSource === 'platform_vault'
                                  ? `Active: Platform Vault (${adminTigris.activeBucket})`
                                  : 'Not Configured'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {adminTigris?.platformVaultCount
                            ? `EASYFIRMS already has ${adminTigris.platformVaultCount} Tigris vault key(s) configured (${adminTigris.platformVaultBucket}). You can upload directly using that bucket, or save a dedicated Tigris bucket below.`
                            : 'Enter your Tigris S3 credentials below. Keys are encrypted on the server and used to generate public installer links for landing page visitors.'}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Tigris Endpoint URL
                            </label>
                            <input
                              type="url"
                              value={tigrisEndpoint}
                              onChange={(e) => setTigrisEndpoint(e.target.value)}
                              placeholder="https://t3.storage.dev"
                              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Tigris Bucket Name
                            </label>
                            <input
                              type="text"
                              required
                              value={tigrisBucket}
                              onChange={(e) => setTigrisBucket(e.target.value)}
                              placeholder="easyfirms-downloads"
                              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Access Key ID
                            </label>
                            <input
                              type="text"
                              value={tigrisAccessKey}
                              onChange={(e) => setTigrisAccessKey(e.target.value)}
                              placeholder={
                                adminTigris?.savedConfig?.accessKeyPreview
                                  ? `Saved: ${adminTigris.savedConfig.accessKeyPreview}`
                                  : 'tid_...'
                              }
                              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Secret Access Key
                            </label>
                            <input
                              type="password"
                              value={tigrisSecretKey}
                              onChange={(e) => setTigrisSecretKey(e.target.value)}
                              placeholder={adminTigris?.savedConfig?.configured ? 'Leave blank to keep existing' : 'tsec_...'}
                              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Region
                            </label>
                            <input
                              type="text"
                              value={tigrisRegion}
                              onChange={(e) => setTigrisRegion(e.target.value)}
                              placeholder="auto"
                              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Optional Public Bucket URL
                            </label>
                            <input
                              type="url"
                              value={tigrisPublicUrl}
                              onChange={(e) => setTigrisPublicUrl(e.target.value)}
                              placeholder="https://bucket.t3.storage.dev"
                              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="submit"
                            disabled={savingTigris}
                            className="px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {savingTigris ? 'Verifying & Saving...' : 'Verify & Save Tigris Credentials'}
                          </button>
                          {adminTigris?.savedConfig?.configured && (
                            <button
                              type="button"
                              onClick={handleClearSavedTigris}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clear Override</span>
                            </button>
                          )}
                        </div>
                      </form>

                      {/* Direct .exe / .dmg Browser-to-Tigris Uploader */}
                      <div className="lg:col-span-5 p-5 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <UploadCloud className="w-4 h-4 text-[#059669] shrink-0" />
                            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                              Upload Installer to Tigris
                            </h3>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                            Uploads your compiled <span className="font-mono-tabular">.exe</span> or <span className="font-mono-tabular">.dmg</span> directly to Tigris (<span className="font-mono-tabular">desktop/{WIN_ARTIFACT_NAME}</span>) so anyone on the landing page can download it without signing in.
                          </p>

                          <div className="mt-4 space-y-3">
                            <input
                              ref={winFileInputRef}
                              type="file"
                              accept=".exe"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                void handleInstallerUpload('windows', file);
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => winFileInputRef.current?.click()}
                              disabled={uploadingOs !== null}
                              className="w-full px-4 py-2.5 text-xs font-semibold bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] hover:opacity-90 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
                            >
                              <UploadCloud className="w-4 h-4 shrink-0" />
                              <span>
                                {uploadingOs === 'windows'
                                  ? `Uploading .exe (${uploadProgress}%)`
                                  : 'Select & Upload EASYFIRMS-Setup.exe'}
                              </span>
                            </button>

                            <input
                              ref={macFileInputRef}
                              type="file"
                              accept=".dmg"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                void handleInstallerUpload('mac', file);
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => macFileInputRef.current?.click()}
                              disabled={uploadingOs !== null}
                              className="w-full px-4 py-2.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-[#0F172A] dark:text-white rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                            >
                              <UploadCloud className="w-4 h-4 shrink-0" />
                              <span>
                                {uploadingOs === 'mac'
                                  ? `Uploading .dmg (${uploadProgress}%)`
                                  : 'Select & Upload EASYFIRMS-mac.dmg'}
                              </span>
                            </button>
                          </div>

                          {uploadingOs && (
                            <div className="mt-4">
                              <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-600 dark:text-slate-300 mb-1">
                                <span>Uploading to Tigris...</span>
                                <span>{uploadProgress}%</span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-[#2563EB] transition-all duration-150"
                                  style={{ width: `${uploadProgress}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          Public visitors never see bucket keys—landing page clicks receive temporary signed download redirects automatically.
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-[#0F172A] dark:text-white">
                          Are you the EASYFIRMS Super Admin?
                        </span>{' '}
                        Sign in to enter Tigris credentials or upload <span className="font-mono-tabular">{WIN_ARTIFACT_NAME}</span> directly from this page. Public users never need to sign in to download once published.
                      </div>
                      <Link
                        to="/login?redirect=%2Fdownload%3Fsetup%3D1"
                        className="px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 text-center"
                      >
                        Sign In as Super Admin
                      </Link>
                    </div>
                  )}
                </div>

                {/* Automated CI & Fallback Guide */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                  <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-white">
                      Automated Tigris Upload via GitHub Actions
                    </div>
                    <ol className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
                      <li>Save <span className="font-mono-tabular">TRIGIS_ACCESS_KEY_ID</span>, <span className="font-mono-tabular">TRIGIS_SECRET_ACCESS_KEY</span>, <span className="font-mono-tabular">TRIGIS_BUCKET</span>, <span className="font-mono-tabular">TRIGIS_ENDPOINT</span>, and <span className="font-mono-tabular">TRIGIS_REGION</span> in Repository or <span className="font-mono-tabular">EASYFIRMS</span> Environment Secrets.</li>
                      <li>Open the repository&apos;s top <strong>Actions</strong> tab (next to <em>Pull requests</em>, not <em>Settings → Secrets</em>), pick <strong>Build EASYFIRMS Desktop Apps (Windows &amp; macOS)</strong>, and click <strong>Run workflow</strong>.</li>
                      <li>It builds <span className="font-mono-tabular">{WIN_ARTIFACT_NAME}</span> on Windows and uploads straight to Tigris key <span className="font-mono-tabular">desktop/{WIN_ARTIFACT_NAME}</span> automatically.</li>
                    </ol>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#0F172A] dark:text-white">
                      GitHub Releases &amp; Cloudflare R2 Fallbacks
                    </div>
                    <ol className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
                      <li>Public landing page downloads resolve <strong>Tigris first</strong>, then explicit URLs, GitHub Releases, and Cloudflare R2 automatically.</li>
                      <li>Set <span className="font-mono-tabular">DESKTOP_TRIGIS_*</span> or <span className="font-mono-tabular">TRIGIS_*</span> in Netlify environment variables so serverless cold starts stay connected without re-entering credentials.</li>
                    </ol>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                  {[
                    {
                      id: 'tag',
                      label: '1. Publish via Git Tag (CI)',
                      cmd: 'git tag v1.0.0 && git push origin v1.0.0',
                    },
                    {
                      id: 'win',
                      label: '2. Local Windows .exe Build',
                      cmd: 'npm run desktop:install && npm run desktop:build:win',
                    },
                    {
                      id: 'env',
                      label: '3. Netlify Tigris Env Prefix',
                      cmd: 'DESKTOP_TRIGIS_BUCKET=easyfirms-downloads',
                    },
                  ].map((step) => (
                    <div
                      key={step.id}
                      className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-white">
                        {step.label}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                        <code className="text-xs font-mono-tabular text-slate-700 dark:text-slate-200 truncate">
                          {step.cmd}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyCommand(step.id, step.cmd)}
                          className="p-1 text-slate-500 hover:text-[#2563EB] transition-colors shrink-0"
                          aria-label={`Copy ${step.label}`}
                        >
                          {copiedCmd === step.id ? (
                            <Check className="w-3.5 h-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Core Desktop Capabilities */}
        <section className="max-w-7xl mx-auto px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white tracking-tight">
              Same EASYFIRMS PMS &amp; Books, Built for Desktop Workflows
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
              Every task board, GST QRMP workflow, AES-256 client portal vault, invoice generator, and Books Cloud ledger behaves identically inside the desktop application.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-10">
            {DESKTOP_CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.index}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex items-start gap-4"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-[#2563EB] dark:text-blue-400 shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
                      {cap.index}. {cap.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {cap.summary}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Security & Feature Parity Summary */}
        <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                  Zero Embedded Firm Secrets
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Installers contain zero database passwords or API keys. All firm data authenticates over TLS against your cloud workspace with HttpOnly session isolation.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <FileSpreadsheet className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                  Complete PMS &amp; Books Parity
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Includes GSTR-1/3B/QRMP rules, DSC register, encrypted portal vault, staff timesheets, invoicing, and full Books Cloud vouchers &amp; Balance Sheet reports.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Bell className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                  Native Preferences &amp; Support
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Adjust startup launch, minimize-to-tray, notifications, or custom cloud URLs from the Tray menu anytime. Need onboarding help?{' '}
                  <Link to="/contact" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
                    Contact EASYFIRMS Support
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
