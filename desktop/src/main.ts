import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  session,
  shell,
  Tray,
  type MenuItemConstructorOptions,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { startLocalBridgeServer, type BridgeServerHandle } from './localBridgeServer';
import {
  applyAutoLaunchSetting,
  DEFAULT_CLOUD_URL,
  loadPreferences,
  sanitizeCloudUrl,
  savePreferences,
  type DesktopPreferences,
  type WorkspaceMode,
} from './preferences';

const APP_USER_MODEL_ID = 'in.easyfirms.desktop';

let mainWindow: BrowserWindow | null = null;
let prefsWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let bridgeHandle: BridgeServerHandle | null = null;
let isQuitting = false;
let currentPrefs: DesktopPreferences;

function resolveDesktopAssetPath(...segments: string[]): string {
  const candidates = [
    path.resolve(__dirname, '..', ...segments),
    path.resolve(app.getAppPath(), ...segments),
    path.resolve(process.resourcesPath || '', ...segments),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function getAppIconImage() {
  const iconPath = resolveDesktopAssetPath('build-resources', 'icon.png');
  const img = nativeImage.createFromPath(iconPath);
  return img.isEmpty() ? undefined : img;
}

function getTrayIconImage() {
  const trayPath = resolveDesktopAssetPath('build-resources', 'tray-icon.png');
  const img = nativeImage.createFromPath(trayPath);
  if (!img.isEmpty()) {
    return process.platform === 'darwin' ? img.resize({ width: 18, height: 18 }) : img.resize({ width: 20, height: 20 });
  }
  const fallback = getAppIconImage();
  return fallback ? fallback.resize({ width: 18, height: 18 }) : nativeImage.createEmpty();
}

function showOsNotification(title: string, body: string, onClick?: () => void): void {
  if (!currentPrefs?.notificationsEnabled) return;
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title,
    body,
    icon: getAppIconImage(),
    silent: false,
  });
  notification.on('click', () => {
    if (onClick) {
      onClick();
    } else {
      focusMainWindow();
    }
  });
  notification.show();
}

function focusMainWindow(routePath?: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    void createMainWindow(routePath);
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
  if (routePath && bridgeHandle) {
    const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
    void mainWindow.loadURL(`${bridgeHandle.baseUrl}${cleanRoute}`);
  }
}

function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function isLoopbackUrl(rawUrl: string): boolean {
  if (!bridgeHandle) return false;
  return rawUrl.startsWith(bridgeHandle.baseUrl);
}

function makeUniqueDownloadPath(directory: string, rawFilename: string): string {
  const safeBase = path.basename(rawFilename || 'easyfirms-download').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const ext = path.extname(safeBase);
  const stem = ext ? safeBase.slice(0, -ext.length) : safeBase;
  let candidate = path.join(directory, safeBase);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${stem} (${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}

function attachDownloadHandler(): void {
  const targetSession = session.defaultSession;
  targetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'notifications');
  });

  targetSession.on('will-download', (_event, item) => {
    const downloadsDir = app.getPath('downloads');
    const finalPath = makeUniqueDownloadPath(downloadsDir, item.getFilename());
    item.setSavePath(finalPath);

    item.on('updated', (_e, state) => {
      if (state === 'progressing' && !item.isPaused() && mainWindow && !mainWindow.isDestroyed()) {
        const total = item.getTotalBytes();
        const received = item.getReceivedBytes();
        if (total > 0) {
          mainWindow.setProgressBar(Math.min(1, received / total));
        }
      }
    });

    item.once('done', (_e, state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setProgressBar(-1);
      }
      if (state === 'completed') {
        const fileName = path.basename(finalPath);
        showOsNotification('Download Complete', `${fileName} saved to Downloads. Click to open.`, () => {
          void shell.openPath(finalPath).then((errStr) => {
            if (errStr) {
              shell.showItemInFolder(finalPath);
            }
          });
        });
      }
    });
  });
}

function updateMenus(): void {
  buildApplicationMenu();
  buildTrayMenu();
}

function setWorkspaceMode(mode: WorkspaceMode): void {
  currentPrefs = savePreferences({ ...currentPrefs, workspaceMode: mode });
  updateMenus();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reloadIgnoringCache();
  }
  showOsNotification(
    'Workspace Mode Updated',
    mode === 'cloud'
      ? `Connected to Live Cloud (${currentPrefs.cloudUrl})`
      : 'Switched to Embedded Local Backend mode',
  );
}

function toggleAutoLaunch(enabled: boolean): void {
  currentPrefs = savePreferences({ ...currentPrefs, autoLaunch: enabled });
  applyAutoLaunchSetting(enabled);
  updateMenus();
}

function toggleMinimizeToTray(enabled: boolean): void {
  currentPrefs = savePreferences({ ...currentPrefs, minimizeToTray: enabled });
  updateMenus();
}

function toggleNotifications(enabled: boolean): void {
  currentPrefs = savePreferences({ ...currentPrefs, notificationsEnabled: enabled });
  updateMenus();
}

function openPreferencesWindow(): void {
  if (prefsWindow && !prefsWindow.isDestroyed()) {
    prefsWindow.focus();
    return;
  }

  prefsWindow = new BrowserWindow({
    width: 520,
    height: 490,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'EASYFIRMS Desktop Preferences',
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    modal: Boolean(mainWindow && !mainWindow.isDestroyed()),
    icon: getAppIconImage(),
    backgroundColor: '#F8FAFC',
    webPreferences: {
      preload: resolveDesktopAssetPath('dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  prefsWindow.setMenuBarVisibility(false);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>EASYFIRMS Desktop Preferences</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F8FAFC; color: #0F172A; padding: 22px; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  p.sub { font-size: 13px; color: #475569; margin: 0 0 18px; line-height: 1.45; }
  .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }
  label.title { display: block; font-size: 12px; font-weight: 600; color: #334155; margin-bottom: 6px; }
  input[type="url"], select { width: 100%; height: 38px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 13px; color: #0F172A; background: #FFF; }
  .row { display: flex; align-items: center; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #F1F5F9; font-size: 13px; }
  .row:last-child { border-bottom: none; padding-bottom: 0; }
  .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
  button { height: 36px; padding: 0 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid #CBD5E1; background: #FFF; color: #334155; }
  button.primary { background: #2563EB; border-color: #2563EB; color: #FFF; }
  .note { font-size: 11px; color: #64748B; margin-top: 6px; }
</style>
</head>
<body>
  <h1>EASYFIRMS Desktop Preferences</h1>
  <p class="sub">Configure your live cloud server connection, startup behavior, and desktop notifications.</p>
  <div class="card">
    <label class="title" for="mode">Workspace Mode</label>
    <select id="mode">
      <option value="cloud">Live Cloud Workspace (Synced with Production API)</option>
      <option value="local">Embedded Local Backend (Offline Sandbox)</option>
    </select>
    <div style="height: 12px;"></div>
    <label class="title" for="cloudUrl">Production Cloud Server URL</label>
    <input id="cloudUrl" type="url" placeholder="https://easyfirms.netlify.app" />
    <div class="note">Default: ${DEFAULT_CLOUD_URL}</div>
  </div>
  <div class="card">
    <label class="row">
      <span>Launch EASYFIRMS on system startup</span>
      <input id="autoLaunch" type="checkbox" />
    </label>
    <label class="row">
      <span>Minimize to system tray when window closes</span>
      <input id="minimizeToTray" type="checkbox" />
    </label>
    <label class="row">
      <span>Show native OS download &amp; workspace notifications</span>
      <input id="notificationsEnabled" type="checkbox" />
    </label>
  </div>
  <div class="actions">
    <button type="button" id="resetBtn">Reset Default URL</button>
    <button type="button" id="cancelBtn">Cancel</button>
    <button type="button" id="saveBtn" class="primary">Save &amp; Reload</button>
  </div>
  <script>
    (async () => {
      const api = window.easyfirmsDesktop;
      const prefs = await api.getPreferences();
      document.getElementById('mode').value = prefs.workspaceMode;
      document.getElementById('cloudUrl').value = prefs.cloudUrl;
      document.getElementById('autoLaunch').checked = prefs.autoLaunch;
      document.getElementById('minimizeToTray').checked = prefs.minimizeToTray;
      document.getElementById('notificationsEnabled').checked = prefs.notificationsEnabled;

      document.getElementById('resetBtn').addEventListener('click', async () => {
        const next = await api.resetCloudUrl();
        document.getElementById('cloudUrl').value = next.cloudUrl;
      });
      document.getElementById('cancelBtn').addEventListener('click', () => api.closePreferencesWindow());
      document.getElementById('saveBtn').addEventListener('click', async () => {
        await api.updatePreferences({
          workspaceMode: document.getElementById('mode').value,
          cloudUrl: document.getElementById('cloudUrl').value,
          autoLaunch: document.getElementById('autoLaunch').checked,
          minimizeToTray: document.getElementById('minimizeToTray').checked,
          notificationsEnabled: document.getElementById('notificationsEnabled').checked,
        });
        await api.closePreferencesWindow();
      });
    })();
  </script>
</body>
</html>`;

  void prefsWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  prefsWindow.on('closed', () => {
    prefsWindow = null;
  });
}

function buildApplicationMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'EASYFIRMS',
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              {
                label: 'Desktop Preferences...',
                accelerator: 'CmdOrCtrl+,',
                click: () => openPreferencesWindow(),
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              {
                label: 'Quit EASYFIRMS',
                accelerator: 'CmdOrCtrl+Q',
                click: () => {
                  isQuitting = true;
                  app.quit();
                },
              },
            ],
          },
        ]
      : []),
    {
      label: 'Workspace',
      submenu: [
        { label: 'PMS Dashboard', click: () => focusMainWindow('/pms/dashboard') },
        { label: 'Clients Master', click: () => focusMainWindow('/pms/clients/list') },
        { label: 'Task Register', click: () => focusMainWindow('/pms/tasks/list') },
        { label: 'Client Documents Vault', click: () => focusMainWindow('/pms/documents') },
        { label: 'EASYFIRMS Books', click: () => focusMainWindow('/books/start') },
        { type: 'separator' },
        {
          label: 'Workspace Mode',
          submenu: [
            {
              label: 'Live Cloud Workspace',
              type: 'radio',
              checked: currentPrefs.workspaceMode === 'cloud',
              click: () => setWorkspaceMode('cloud'),
            },
            {
              label: 'Embedded Local Backend',
              type: 'radio',
              checked: currentPrefs.workspaceMode === 'local',
              click: () => setWorkspaceMode('local'),
            },
          ],
        },
        {
          label: 'Launch at System Startup',
          type: 'checkbox',
          checked: currentPrefs.autoLaunch,
          click: (item) => toggleAutoLaunch(item.checked),
        },
        {
          label: 'Minimize to Tray on Close',
          type: 'checkbox',
          checked: currentPrefs.minimizeToTray,
          click: (item) => toggleMinimizeToTray(item.checked),
        },
        {
          label: 'Desktop Preferences...',
          accelerator: 'CmdOrCtrl+,',
          click: () => openPreferencesWindow(),
        },
        ...(!isMac
          ? [
              { type: 'separator' as const },
              {
                label: 'Quit EASYFIRMS',
                accelerator: 'Ctrl+Q',
                click: () => {
                  isQuitting = true;
                  app.quit();
                },
              },
            ]
          : []),
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open Downloads Folder',
          click: () => void shell.openPath(app.getPath('downloads')),
        },
        {
          label: 'EASYFIRMS Support Portal',
          click: () => void shell.openExternal(`${currentPrefs.cloudUrl}/support`),
        },
        {
          label: 'WhatsApp Onboarding (+91 98239 94723)',
          click: () => void shell.openExternal('https://wa.me/919823994723'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function buildTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Open EASYFIRMS', click: () => focusMainWindow() },
    { label: 'PMS Dashboard', click: () => focusMainWindow('/pms/dashboard') },
    { label: 'EASYFIRMS Books', click: () => focusMainWindow('/books/start') },
    { type: 'separator' },
    {
      label: `Mode: ${currentPrefs.workspaceMode === 'cloud' ? 'Live Cloud' : 'Local Embedded'}`,
      submenu: [
        {
          label: 'Live Cloud Workspace',
          type: 'radio',
          checked: currentPrefs.workspaceMode === 'cloud',
          click: () => setWorkspaceMode('cloud'),
        },
        {
          label: 'Embedded Local Backend',
          type: 'radio',
          checked: currentPrefs.workspaceMode === 'local',
          click: () => setWorkspaceMode('local'),
        },
      ],
    },
    {
      label: 'Launch at System Startup',
      type: 'checkbox',
      checked: currentPrefs.autoLaunch,
      click: (item) => toggleAutoLaunch(item.checked),
    },
    {
      label: 'Minimize to Tray on Close',
      type: 'checkbox',
      checked: currentPrefs.minimizeToTray,
      click: (item) => toggleMinimizeToTray(item.checked),
    },
    {
      label: 'OS Notifications',
      type: 'checkbox',
      checked: currentPrefs.notificationsEnabled,
      click: (item) => toggleNotifications(item.checked),
    },
    { label: 'Desktop Preferences...', click: () => openPreferencesWindow() },
    { type: 'separator' },
    {
      label: 'Quit EASYFIRMS',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function setupTray(): void {
  if (tray) return;
  tray = new Tray(getTrayIconImage());
  tray.setToolTip('EASYFIRMS — CA Practice Management & Books');
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
      return;
    }
    focusMainWindow();
  });
  tray.on('double-click', () => focusMainWindow());
  buildTrayMenu();
}

async function createMainWindow(initialRoute = '/login'): Promise<void> {
  if (!bridgeHandle) {
    throw new Error('Local bridge server is not started');
  }

  const bounds = currentPrefs.windowBounds;
  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 1024,
    minHeight: 680,
    title: 'EASYFIRMS — CA Practice Management & Books',
    icon: getAppIconImage(),
    backgroundColor: '#0F172A',
    show: false,
    webPreferences: {
      preload: resolveDesktopAssetPath('dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;

  if (bounds.isMaximized) {
    win.maximize();
  }

  const persistBounds = () => {
    if (win.isDestroyed()) return;
    const isMax = win.isMaximized();
    const rect = isMax ? currentPrefs.windowBounds : win.getBounds();
    currentPrefs = savePreferences({
      ...currentPrefs,
      windowBounds: {
        width: rect.width,
        height: rect.height,
        x: rect.x,
        y: rect.y,
        isMaximized: isMax,
      },
    });
  };

  win.on('resize', persistBounds);
  win.on('move', persistBounds);

  win.once('ready-to-show', () => {
    if (!process.argv.includes('--autostart')) {
      win.show();
    }
  });

  win.on('close', (event) => {
    persistBounds();
    if (!isQuitting && currentPrefs.minimizeToTray) {
      event.preventDefault();
      win.hide();
      if (!currentPrefs.hasShownTrayHint) {
        currentPrefs = savePreferences({ ...currentPrefs, hasShownTrayHint: true });
        showOsNotification(
          'EASYFIRMS is running in the tray',
          'Click the EASYFIRMS tray icon anytime to reopen your workspace or quit.',
        );
      }
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isLoopbackUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1120,
          height: 760,
          icon: getAppIconImage(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!isLoopbackUrl(url)) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        void shell.openExternal(url);
      }
    }
  });

  const cleanRoute = initialRoute.startsWith('/') ? initialRoute : `/${initialRoute}`;
  await win.loadURL(`${bridgeHandle.baseUrl}${cleanRoute}`);
}

function registerIpcHandlers(): void {
  ipcMain.handle('desktop:get-preferences', () => ({
    workspaceMode: currentPrefs.workspaceMode,
    cloudUrl: currentPrefs.cloudUrl,
    autoLaunch: currentPrefs.autoLaunch,
    minimizeToTray: currentPrefs.minimizeToTray,
    notificationsEnabled: currentPrefs.notificationsEnabled,
  }));

  ipcMain.handle('desktop:update-preferences', (_event, patch: Partial<DesktopPreferences>) => {
    const prevMode = currentPrefs.workspaceMode;
    const prevUrl = currentPrefs.cloudUrl;
    currentPrefs = savePreferences({
      ...currentPrefs,
      workspaceMode: patch.workspaceMode === 'local' ? 'local' : patch.workspaceMode === 'cloud' ? 'cloud' : currentPrefs.workspaceMode,
      cloudUrl: patch.cloudUrl !== undefined ? sanitizeCloudUrl(patch.cloudUrl) : currentPrefs.cloudUrl,
      autoLaunch: patch.autoLaunch !== undefined ? Boolean(patch.autoLaunch) : currentPrefs.autoLaunch,
      minimizeToTray: patch.minimizeToTray !== undefined ? Boolean(patch.minimizeToTray) : currentPrefs.minimizeToTray,
      notificationsEnabled:
        patch.notificationsEnabled !== undefined ? Boolean(patch.notificationsEnabled) : currentPrefs.notificationsEnabled,
    });
    applyAutoLaunchSetting(currentPrefs.autoLaunch);
    updateMenus();

    if ((prevMode !== currentPrefs.workspaceMode || prevUrl !== currentPrefs.cloudUrl) && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reloadIgnoringCache();
    }

    return {
      workspaceMode: currentPrefs.workspaceMode,
      cloudUrl: currentPrefs.cloudUrl,
      autoLaunch: currentPrefs.autoLaunch,
      minimizeToTray: currentPrefs.minimizeToTray,
      notificationsEnabled: currentPrefs.notificationsEnabled,
    };
  });

  ipcMain.handle('desktop:reset-cloud-url', () => {
    currentPrefs = savePreferences({ ...currentPrefs, cloudUrl: DEFAULT_CLOUD_URL });
    updateMenus();
    return {
      workspaceMode: currentPrefs.workspaceMode,
      cloudUrl: currentPrefs.cloudUrl,
      autoLaunch: currentPrefs.autoLaunch,
      minimizeToTray: currentPrefs.minimizeToTray,
      notificationsEnabled: currentPrefs.notificationsEnabled,
    };
  });

  ipcMain.handle('desktop:open-external', async (_event, url: string) => {
    if (typeof url === 'string' && isAllowedExternalUrl(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('desktop:notify', (_event, payload: { title?: string; body?: string }) => {
    if (payload?.title && payload?.body) {
      showOsNotification(String(payload.title), String(payload.body));
    }
  });

  ipcMain.handle('desktop:close-preferences', () => {
    if (prefsWindow && !prefsWindow.isDestroyed()) {
      prefsWindow.close();
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    focusMainWindow();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId(APP_USER_MODEL_ID);
    }

    currentPrefs = loadPreferences();
    applyAutoLaunchSetting(currentPrefs.autoLaunch);

    const staticDistDir = resolveDesktopAssetPath('app-dist');
    const embeddedServerPath = resolveDesktopAssetPath('dist-electron', 'embedded-server.cjs');

    bridgeHandle = await startLocalBridgeServer({
      staticDistDir,
      embeddedServerPath,
      getPreferences: () => currentPrefs,
    });

    attachDownloadHandler();
    registerIpcHandlers();
    setupTray();
    buildApplicationMenu();

    await createMainWindow('/login');

    app.on('activate', () => {
      focusMainWindow();
    });
  }).catch((err) => {
    console.error('EASYFIRMS Desktop startup failed:', err);
    app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    void bridgeHandle?.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !currentPrefs?.minimizeToTray) {
      app.quit();
    }
  });
}
