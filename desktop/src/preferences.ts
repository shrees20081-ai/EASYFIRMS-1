import { app } from 'electron';
import fs from 'fs';
import path from 'path';

export type WorkspaceMode = 'cloud' | 'local';

export interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

export interface DesktopPreferences {
  workspaceMode: WorkspaceMode;
  cloudUrl: string;
  autoLaunch: boolean;
  minimizeToTray: boolean;
  notificationsEnabled: boolean;
  hasShownTrayHint: boolean;
  windowBounds: WindowBounds;
}

export const DEFAULT_CLOUD_URL = 'https://easyfirms.netlify.app';

const DEFAULT_PREFERENCES: DesktopPreferences = {
  workspaceMode: 'cloud',
  cloudUrl: DEFAULT_CLOUD_URL,
  autoLaunch: false,
  minimizeToTray: true,
  notificationsEnabled: true,
  hasShownTrayHint: false,
  windowBounds: {
    width: 1400,
    height: 880,
    isMaximized: false,
  },
};

export function sanitizeCloudUrl(raw?: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_CLOUD_URL;
  try {
    const parsed = new URL(trimmed);
    const isLocalLoopback =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol === 'https:' || isLocalLoopback) {
      return parsed.origin;
    }
  } catch {
    // invalid URL falls back to default production origin
  }
  return DEFAULT_CLOUD_URL;
}

function getPreferencesPath(): string {
  return path.join(app.getPath('userData'), 'desktop-preferences.json');
}

export function loadPreferences(): DesktopPreferences {
  const filePath = getPreferencesPath();
  try {
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_PREFERENCES, windowBounds: { ...DEFAULT_PREFERENCES.windowBounds } };
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<DesktopPreferences>;
    return {
      workspaceMode: raw.workspaceMode === 'local' ? 'local' : 'cloud',
      cloudUrl: sanitizeCloudUrl(raw.cloudUrl),
      autoLaunch: Boolean(raw.autoLaunch),
      minimizeToTray: raw.minimizeToTray !== false,
      notificationsEnabled: raw.notificationsEnabled !== false,
      hasShownTrayHint: Boolean(raw.hasShownTrayHint),
      windowBounds: {
        width: Math.max(1024, Number(raw.windowBounds?.width) || DEFAULT_PREFERENCES.windowBounds.width),
        height: Math.max(680, Number(raw.windowBounds?.height) || DEFAULT_PREFERENCES.windowBounds.height),
        x: typeof raw.windowBounds?.x === 'number' ? raw.windowBounds.x : undefined,
        y: typeof raw.windowBounds?.y === 'number' ? raw.windowBounds.y : undefined,
        isMaximized: Boolean(raw.windowBounds?.isMaximized),
      },
    };
  } catch {
    return { ...DEFAULT_PREFERENCES, windowBounds: { ...DEFAULT_PREFERENCES.windowBounds } };
  }
}

export function savePreferences(next: DesktopPreferences): DesktopPreferences {
  const filePath = getPreferencesPath();
  const normalized: DesktopPreferences = {
    workspaceMode: next.workspaceMode === 'local' ? 'local' : 'cloud',
    cloudUrl: sanitizeCloudUrl(next.cloudUrl),
    autoLaunch: Boolean(next.autoLaunch),
    minimizeToTray: Boolean(next.minimizeToTray),
    notificationsEnabled: Boolean(next.notificationsEnabled),
    hasShownTrayHint: Boolean(next.hasShownTrayHint),
    windowBounds: {
      width: Math.max(1024, Number(next.windowBounds?.width) || DEFAULT_PREFERENCES.windowBounds.width),
      height: Math.max(680, Number(next.windowBounds?.height) || DEFAULT_PREFERENCES.windowBounds.height),
      x: typeof next.windowBounds?.x === 'number' ? next.windowBounds.x : undefined,
      y: typeof next.windowBounds?.y === 'number' ? next.windowBounds.y : undefined,
      isMaximized: Boolean(next.windowBounds?.isMaximized),
    },
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(normalized, null, 2), 'utf8');
  return normalized;
}

export function applyAutoLaunchSetting(enabled: boolean): void {
  if (!app.isPackaged && process.platform === 'linux') {
    return;
  }
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      openAsHidden: false,
      args: ['--autostart'],
    });
  } catch {
    // ignore OS login item errors on unsupported dev platforms
  }
}
