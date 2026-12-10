const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  appName: 'NasimPayroll',
  isOfflineDesktop: true,
  getDefaultBackupDir: () => ipcRenderer.invoke('nasim:get-default-backup-dir'),
  selectBackupDir: (currentPath) => ipcRenderer.invoke('nasim:select-backup-dir', currentPath),
  writeAutoBackupFile: (payload) => ipcRenderer.invoke('nasim:write-auto-backup-file', payload),
  smsSaveSecret: (apiKey, providerId) => ipcRenderer.invoke('nasim:sms-save-secret', apiKey, providerId),
  smsHasSecret: (providerId) => ipcRenderer.invoke('nasim:sms-has-secret', providerId),
  smsClearSecret: (providerId) => ipcRenderer.invoke('nasim:sms-clear-secret', providerId),
  smsHttpRequest: (payload) => ipcRenderer.invoke('nasim:sms-http-request', payload),
});
