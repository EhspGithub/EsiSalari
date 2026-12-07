const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 720,
    title: 'اپلیکیشن حقوق و دستمزد نسیم',
    icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexPath);
}

ipcMain.handle('nasim:save-payslip-file', async (event, payload) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    const defaultFileName = String(payload?.defaultFileName || 'payslip.pdf');
    const format = String(payload?.format || 'pdf');
    const base64Data = String(payload?.base64Data || '');

    const filters =
      format === 'pdf'
        ? [{ name: 'فایل PDF (*.pdf)', extensions: ['pdf'] }]
        : format === 'html'
        ? [{ name: 'فایل HTML (*.html)', extensions: ['html', 'htm'] }]
        : format === 'csv'
        ? [{ name: 'فایل اکسل / CSV (*.csv)', extensions: ['csv'] }]
        : format === 'json'
        ? [{ name: 'فایل پشتیبان JSON (*.json)', extensions: ['json'] }]
        : [{ name: 'تصویر PNG (*.png)', extensions: ['png'] }];

    const result = await dialog.showSaveDialog(win || undefined, {
      title: 'انتخاب محل ذخیره فایل فیش حقوقی',
      defaultPath: defaultFileName,
      filters,
    });

    if (result.canceled || !result.filePath) {
      return { status: 'cancelled' };
    }

    const buffer = Buffer.from(base64Data, 'base64');
    await fs.promises.writeFile(result.filePath, buffer);
    return {
      status: 'saved',
      savedPath: result.filePath,
      fileName: path.basename(result.filePath),
    };
  } catch (err) {
    return {
      status: 'error',
      error: err && err.message ? err.message : 'خطا در ذخیره فایل در مسیر انتخاب‌شده.',
    };
  }
});

ipcMain.handle('nasim:get-app-info', () => {
  const versionName = app.getVersion();
  const parts = String(versionName || '1.15.0')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const versionCode = (parts[0] || 1) * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0);
  return {
    packageName: 'ir.nasim.payroll.desktop',
    versionName,
    versionCode,
    platform: 'electron-windows',
    source: 'electron_app_getversion',
  };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
