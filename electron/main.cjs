const { app, BrowserWindow, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_TITLE = 'نرم‌افزار جامع حقوق و دستمزد نسیم - نسخه ۱.۲۲.۰';
const DEFAULT_BACKUP_FOLDER_NAME = 'Nasim Backups';

function resolveDefaultBackupDir() {
  // First try creating "Nasim Backups" next to the executable if writable (portable/user-dir install)
  try {
    const exeDir = path.dirname(app.getPath('exe'));
    const candidate = path.join(exeDir, DEFAULT_BACKUP_FOLDER_NAME);
    fs.mkdirSync(candidate, { recursive: true });
    const testFile = path.join(candidate, `.nasim_write_test_${Date.now()}.tmp`);
    fs.writeFileSync(testFile, 'ok', 'utf8');
    fs.unlinkSync(testFile);
    return candidate;
  } catch {
    // Fallback to userData/Nasim Backups if Program Files is read-only
    const fallback = path.join(app.getPath('userData'), DEFAULT_BACKUP_FOLDER_NAME);
    try {
      fs.mkdirSync(fallback, { recursive: true });
    } catch {
      // ignore
    }
    return fallback;
  }
}

function verifyDirectoryWritable(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.nasim_probe_${Date.now()}.tmp`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function registerAutoBackupIpcHandlers() {
  ipcMain.handle('nasim:get-default-backup-dir', async () => {
    return resolveDefaultBackupDir();
  });

  ipcMain.handle('nasim:select-backup-dir', async (_event, currentPath) => {
    const win = BrowserWindow.getFocusedWindow();
    const defaultPath =
      typeof currentPath === 'string' && fs.existsSync(currentPath)
        ? currentPath
        : resolveDefaultBackupDir();

    const result = await dialog.showOpenDialog(win || undefined, {
      title: 'انتخاب پوشه ذخیره فایل‌های پشتیبان خودکار نسیم',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const chosenDir = result.filePaths[0];
    if (!verifyDirectoryWritable(chosenDir)) {
      return {
        ok: false,
        error: 'پوشه انتخاب‌شده مجوز نوشتن (Write Permission) ندارد. لطفاً پوشه دیگری انتخاب کنید.',
      };
    }

    return {
      ok: true,
      path: chosenDir,
    };
  });

  ipcMain.handle('nasim:write-auto-backup-file', async (_event, payload) => {
    try {
      const requestedDir =
        payload &&
        typeof payload.directoryPath === 'string' &&
        payload.directoryPath.trim().length > 0 &&
        !payload.directoryPath.includes('پوشه برنامه') &&
        !payload.directoryPath.includes('پوشه پیش‌فرض')
          ? payload.directoryPath.trim()
          : resolveDefaultBackupDir();

      const safeFileName = path.basename(String(payload?.fileName || `NasimPayroll-AutoBackup-${Date.now()}.json`));
      const content = String(payload?.content || '');
      if (!content || content.length < 10) {
        return { ok: false, error: 'محتوای فایل پشتیبان معتبر نیست.' };
      }

      fs.mkdirSync(requestedDir, { recursive: true });
      const finalFilePath = path.join(requestedDir, safeFileName);
      const tempFilePath = `${finalFilePath}.tmp`;

      // Atomic write: write to .tmp first, flush, then rename to final .json
      fs.writeFileSync(tempFilePath, content, { encoding: 'utf8', flag: 'w' });
      fs.renameSync(tempFilePath, finalFilePath);

      return {
        ok: true,
        savedDir: requestedDir,
        savedFilePath: finalFilePath,
      };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : 'خطا در ذخیره‌سازی فایل پشتیبان روی دیسک',
      };
    }
  });
}

function createMainWindow() {
  const iconPngPath = path.join(__dirname, '..', 'build', 'icon.png');
  const iconIcoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  const resolvedIcon = fs.existsSync(iconIcoPath) ? iconIcoPath : iconPngPath;

  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: APP_TITLE,
    backgroundColor: '#0f172a',
    icon: resolvedIcon,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Load bundled offline production build from dist/index.html
  const indexHtmlPath = path.join(__dirname, '..', 'dist', 'index.html');
  mainWindow.loadFile(indexHtmlPath);

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // Handle print requests natively
  mainWindow.webContents.on('did-Finish-Load', () => {
    mainWindow.setTitle(APP_TITLE);
  });
}

// Ensure single instance lock for desktop reliability
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const allWindows = BrowserWindow.getAllWindows();
    if (allWindows.length > 0) {
      const win = allWindows[0];
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    registerAutoBackupIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
