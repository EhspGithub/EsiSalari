const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  appName: 'NasimPayroll',
  isOfflineDesktop: true,
  getDefaultBackupDir: () => ipcRenderer.invoke('nasim:get-default-backup-dir'),
  selectBackupDir: (currentPath) => ipcRenderer.invoke('nasim:select-backup-dir', currentPath),
  writeAutoBackupFile: (payload) => ipcRenderer.invoke('nasim:write-auto-backup-file', payload),
  smsSaveSecret: (apiKey) => ipcRenderer.invoke('nasim:sms-save-secret', apiKey),
  smsHasSecret: () => ipcRenderer.invoke('nasim:sms-has-secret'),
  smsClearSecret: () => ipcRenderer.invoke('nasim:sms-clear-secret'),
  smsHttpRequest: (payload) => ipcRenderer.invoke('nasim:sms-http-request', payload),
});
