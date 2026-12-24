const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  payroll: {
    read: () => ipcRenderer.invoke('payroll:read'),
    write: (expected, payload, original) => ipcRenderer.invoke('payroll:write', expected, payload, original),
  },
  platform: process.platform,
  appName: 'حقوق و دستمزد نسیم',
  isOfflineDesktop: true,
  senioritySource: () => ipcRenderer.invoke('nasim:seniority-source'),
  getDefaultBackupDir: () => ipcRenderer.invoke('nasim:get-default-backup-dir'),
  selectBackupDir: (currentPath) => ipcRenderer.invoke('nasim:select-backup-dir', currentPath),
  writeAutoBackupFile: (payload) => ipcRenderer.invoke('nasim:write-auto-backup-file', payload),
  savePayslipFile: (payload) => ipcRenderer.invoke('nasim:save-payslip-file', payload),
  smsSaveSecret: (apiKey, providerId) => ipcRenderer.invoke('nasim:sms-save-secret', apiKey, providerId),
  smsHasSecret: (providerId) => ipcRenderer.invoke('nasim:sms-has-secret', providerId),
  smsClearSecret: (providerId) => ipcRenderer.invoke('nasim:sms-clear-secret', providerId),
  smsHttpRequest: (payload) => ipcRenderer.invoke('nasim:sms-http-request', payload),
  getNativeAppInfo: () => ipcRenderer.invoke('nasim:get-native-app-info'),
  downloadAndVerifyUpdate: (payload) => ipcRenderer.invoke('nasim:download-and-verify-update', payload),
  installDownloadedUpdate: (filePath) => ipcRenderer.invoke('nasim:install-downloaded-update', filePath),
  onUpdateProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('nasim:update-progress', handler);
    return () => ipcRenderer.removeListener('nasim:update-progress', handler);
  },
});
