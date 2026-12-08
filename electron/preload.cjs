const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  appName: 'NasimPayroll',
  isOfflineDesktop: true,
  getDefaultBackupDir: () => ipcRenderer.invoke('nasim:get-default-backup-dir'),
  selectBackupDir: (currentPath) => ipcRenderer.invoke('nasim:select-backup-dir', currentPath),
  writeAutoBackupFile: (payload) => ipcRenderer.invoke('nasim:write-auto-backup-file', payload),
});
