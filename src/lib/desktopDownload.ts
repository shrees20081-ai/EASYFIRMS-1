import { api, resolveApiUrl } from './api';

export type DesktopTargetPlatform = 'windows' | 'mac';
export type DesktopReleaseSource = 'tigris' | 'explicit' | 'github' | 'r2' | 'unconfigured';

const ENV_VARS = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

const RELEASES_BASE_URL = (ENV_VARS.VITE_DESKTOP_RELEASES_URL || '').trim().replace(/\/+$/, '');
const EXPLICIT_WIN_URL = (ENV_VARS.VITE_DESKTOP_WIN_URL || '').trim();
const EXPLICIT_MAC_URL = (ENV_VARS.VITE_DESKTOP_MAC_URL || '').trim();

export const WIN_INSTALLER_FILENAME = 'EASYFIRMS-Setup.exe';
export const MAC_INSTALLER_FILENAME = 'EASYFIRMS-mac-universal.dmg';

export interface DesktopReleaseStatus {
  windowsReady: boolean;
  macReady: boolean;
  windowsSource: DesktopReleaseSource;
  macSource: DesktopReleaseSource;
  windowsUrl: string | null;
  macUrl: string | null;
  windowsFilename: string;
  macFilename: string;
  windowsSizeBytes?: number | null;
  macSizeBytes?: number | null;
  windowsUpdatedAt?: string | null;
  macUpdatedAt?: string | null;
}

export interface DesktopDownloadResult {
  started: boolean;
  fileName: string;
  url?: string;
  source: DesktopReleaseSource;
  setupPath?: string;
}

export interface DesktopTigrisAdminSummary {
  ok: boolean;
  activeSource: 'saved' | 'desktop_env' | 'platform_env' | 'platform_vault' | 'none';
  activeBucket: string;
  activeEndpoint: string;
  savedConfig: {
    configured: boolean;
    endpoint: string;
    bucket: string;
    region: string;
    publicBaseUrl: string;
    winKey: string;
    macKey: string;
    accessKeyPreview: string;
    updatedAt: string;
  };
  envConfigured: boolean;
  envBucket: string;
  platformVaultCount: number;
  platformVaultBucket: string;
}

export function formatBytesLabel(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function detectDesktopPlatform(): DesktopTargetPlatform {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  return ua.includes('mac') ? 'mac' : 'windows';
}

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveExplicitDesktopUrl(platform: DesktopTargetPlatform): string | null {
  if (platform === 'windows' && isSafeHttpUrl(EXPLICIT_WIN_URL)) return EXPLICIT_WIN_URL;
  if (platform === 'mac' && isSafeHttpUrl(EXPLICIT_MAC_URL)) return EXPLICIT_MAC_URL;
  if (isSafeHttpUrl(RELEASES_BASE_URL)) {
    const fileName = platform === 'windows' ? WIN_INSTALLER_FILENAME : MAC_INSTALLER_FILENAME;
    if (/\/releases\/download\/[^/]+$/i.test(RELEASES_BASE_URL)) {
      return `${RELEASES_BASE_URL}/${fileName}`;
    }
    return `${RELEASES_BASE_URL}/download/${fileName}`;
  }
  return null;
}

function buildFallbackStatusFromEnv(): DesktopReleaseStatus {
  const winUrl = resolveExplicitDesktopUrl('windows');
  const macUrl = resolveExplicitDesktopUrl('mac');
  const winSource: DesktopReleaseSource = winUrl
    ? EXPLICIT_WIN_URL
      ? 'explicit'
      : 'github'
    : 'unconfigured';
  const macSource: DesktopReleaseSource = macUrl
    ? EXPLICIT_MAC_URL
      ? 'explicit'
      : 'github'
    : 'unconfigured';
  return {
    windowsReady: Boolean(winUrl),
    macReady: Boolean(macUrl),
    windowsSource: winSource,
    macSource: macSource,
    windowsUrl: winUrl,
    macUrl: macUrl,
    windowsFilename: WIN_INSTALLER_FILENAME,
    macFilename: MAC_INSTALLER_FILENAME,
    windowsSizeBytes: null,
    macSizeBytes: null,
    windowsUpdatedAt: null,
    macUpdatedAt: null,
  };
}

export async function fetchDesktopReleaseStatus(): Promise<DesktopReleaseStatus> {
  const fallback = buildFallbackStatusFromEnv();
  try {
    const res = await fetch(resolveApiUrl('/desktop/status'), {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as Partial<DesktopReleaseStatus>;

    // Prefer live server-resolved Tigris / R2 / explicit status when ready; use VITE_ fallback only if server isn't ready
    const winReady = Boolean(data.windowsReady || fallback.windowsReady);
    const macReady = Boolean(data.macReady || fallback.macReady);
    const winUrl = data.windowsReady ? data.windowsUrl || null : fallback.windowsUrl || null;
    const macUrl = data.macReady ? data.macUrl || null : fallback.macUrl || null;

    return {
      windowsReady: winReady,
      macReady: macReady,
      windowsSource: data.windowsReady ? data.windowsSource || 'tigris' : fallback.windowsSource,
      macSource: data.macReady ? data.macSource || 'tigris' : fallback.macSource,
      windowsUrl: winUrl,
      macUrl: macUrl,
      windowsFilename: data.windowsFilename || WIN_INSTALLER_FILENAME,
      macFilename: data.macFilename || MAC_INSTALLER_FILENAME,
      windowsSizeBytes: data.windowsSizeBytes ?? null,
      macSizeBytes: data.macSizeBytes ?? null,
      windowsUpdatedAt: data.windowsUpdatedAt ?? null,
      macUpdatedAt: data.macUpdatedAt ?? null,
    };
  } catch {
    return fallback;
  }
}

function triggerBrowserDownload(url: string, fileName: string) {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  if (/^https?:\/\//i.test(url)) {
    anchor.target = '_blank';
  }
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function executeDirectInstallerDownload(
  platform: DesktopTargetPlatform
): Promise<DesktopDownloadResult> {
  const fileName = platform === 'windows' ? WIN_INSTALLER_FILENAME : MAC_INSTALLER_FILENAME;
  const status = await fetchDesktopReleaseStatus();
  const ready = platform === 'windows' ? status.windowsReady : status.macReady;
  const source = platform === 'windows' ? status.windowsSource : status.macSource;

  if (ready) {
    const rawUrl = platform === 'windows' ? status.windowsUrl : status.macUrl;
    const downloadUrl =
      rawUrl && !rawUrl.startsWith('/api/')
        ? rawUrl
        : resolveApiUrl(`/desktop/download?os=${platform}`);

    triggerBrowserDownload(downloadUrl, fileName);
    return {
      started: true,
      fileName,
      url: downloadUrl,
      source,
    };
  }

  const explicit = resolveExplicitDesktopUrl(platform);
  if (explicit) {
    triggerBrowserDownload(explicit, fileName);
    return {
      started: true,
      fileName,
      url: explicit,
      source: EXPLICIT_WIN_URL || EXPLICIT_MAC_URL ? 'explicit' : 'github',
    };
  }

  return {
    started: false,
    fileName,
    source: 'unconfigured',
    setupPath: '/download?setup=1',
  };
}

export function fetchDesktopTigrisAdminConfig(): Promise<DesktopTigrisAdminSummary> {
  return api.get<DesktopTigrisAdminSummary>('/desktop/tigris-config');
}

export function saveDesktopTigrisAdminConfig(payload: {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey?: string;
  region?: string;
  publicBaseUrl?: string;
  winKey?: string;
  macKey?: string;
}) {
  return api.post<{
    ok: boolean;
    note?: string;
    savedConfig: DesktopTigrisAdminSummary['savedConfig'];
  }>('/desktop/tigris-config', payload);
}

export function deleteDesktopTigrisAdminConfig() {
  return api.del<{ ok: boolean }>('/desktop/tigris-config');
}

export async function uploadInstallerDirectToTigris(
  platform: DesktopTargetPlatform,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  ok: boolean;
  filename: string;
  bucket: string;
  contentLength: number | null;
}> {
  const presign = await api.post<{
    ok: boolean;
    uploadUrl: string;
    objectKey: string;
    filename: string;
    bucket: string;
  }>('/desktop/upload/presign', {
    os: platform,
    fileName: file.name,
  });

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', presign.uploadUrl, true);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Tigris rejected upload (HTTP ${xhr.status}). Check bucket CORS or write permissions.`));
      }
    };
    xhr.onerror = () => {
      reject(
        new Error(
          'Browser could not upload directly to Tigris (check Tigris bucket CORS or upload via GitHub Actions).'
        )
      );
    };
    xhr.send(file);
  });

  const verified = await api.post<{
    ok: boolean;
    ready: boolean;
    filename: string;
    contentLength: number | null;
  }>('/desktop/upload/verify', { os: platform });

  if (onProgress) onProgress(100);
  return {
    ok: verified.ok,
    filename: verified.filename || presign.filename,
    bucket: presign.bucket,
    contentLength: verified.contentLength,
  };
}
