import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopBridgePreferences {
  workspaceMode: 'cloud' | 'local';
  cloudUrl: string;
  autoLaunch: boolean;
  minimizeToTray: boolean;
  notificationsEnabled: boolean;
}

contextBridge.exposeInMainWorld('easyfirmsDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getPreferences: (): Promise<DesktopBridgePreferences> => ipcRenderer.invoke('desktop:get-preferences'),
  updatePreferences: (patch: Partial<DesktopBridgePreferences>): Promise<DesktopBridgePreferences> =>
    ipcRenderer.invoke('desktop:update-preferences', patch),
  resetCloudUrl: (): Promise<DesktopBridgePreferences> => ipcRenderer.invoke('desktop:reset-cloud-url'),
  openExternalUrl: (url: string): Promise<boolean> => ipcRenderer.invoke('desktop:open-external', url),
  showNotification: (title: string, body: string): Promise<void> =>
    ipcRenderer.invoke('desktop:notify', { title, body }),
  closePreferencesWindow: (): Promise<void> => ipcRenderer.invoke('desktop:close-preferences'),
});
