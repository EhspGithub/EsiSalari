const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nasimElectronAPI', {
  isElectron: true,
  savePayslipFile: (payload) => ipcRenderer.invoke('nasim:save-payslip-file', payload),
  getNativeAppInfo: () => ipcRenderer.invoke('nasim:get-app-info'),
});
