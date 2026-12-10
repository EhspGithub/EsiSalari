const { app, BrowserWindow, shell, dialog, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');

const APP_TITLE = 'نرم‌افزار جامع حقوق و دستمزد نسیم - نسخه ۱.۳۰.۰';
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

const ALLOWED_SMS_HOSTS = [
  'edge.ippanel.com',
  'api2.ippanel.com',
  'rest.ippanel.com',
  'ippanel.com',
  'api.kavenegar.com',
  'api.sms.ir',
  'rest.payamak-panel.com',
];

function getSmsSecretFilePath() {
  return path.join(app.getPath('userData'), 'nasim-sms-cred.enc');
}

function readStoredSmsSecret() {
  try {
    const filePath = getSmsSecretFilePath();
    if (!fs.existsSync(filePath)) return '';
    const buf = fs.readFileSync(filePath);
    if (!buf || buf.length === 0) return '';
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf).trim();
    }
    return Buffer.from(buf.toString('utf8'), 'base64').toString('utf8').trim();
  } catch {
    return '';
  }
}

function validateSmsUrlElectron(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return { valid: false, error: 'فقط پروتکل امن HTTPS مجاز است.' };
    const host = parsed.hostname.toLowerCase();
    const allowed = ALLOWED_SMS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!allowed) return { valid: false, error: 'دامنه درگاه پیامک در فهرست مجاز نیست.' };
    return { valid: true, parsed };
  } catch {
    return { valid: false, error: 'آدرس درگاه پیامک معتبر نیست.' };
  }
}

function registerSmsIpcHandlers() {
  ipcMain.handle('nasim:sms-save-secret', async (_event, apiKey) => {
    try {
      const cleaned = String(apiKey || '').trim();
      if (cleaned.length < 8) {
        return { ok: false, error: 'کلید دسترسی باید حداقل ۸ کاراکتر باشد.' };
      }
      const filePath = getSmsSecretFilePath();
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const data =
        safeStorage && safeStorage.isEncryptionAvailable()
          ? safeStorage.encryptString(cleaned)
          : Buffer.from(cleaned, 'utf8').toString('base64');
      fs.writeFileSync(filePath, data, { mode: 0o600 });
      return { ok: true };
    } catch {
      return { ok: false, error: 'خطا در ذخیره رمزنگاری‌شده کلید دسترسی پیامک.' };
    }
  });

  ipcMain.handle('nasim:sms-has-secret', async () => {
    const key = readStoredSmsSecret();
    return { hasCredential: key.length >= 8, source: key.length >= 8 ? 'os_encrypted' : 'none' };
  });

  ipcMain.handle('nasim:sms-clear-secret', async () => {
    try {
      const filePath = getSmsSecretFilePath();
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore
    }
    return { ok: true };
  });

  ipcMain.handle('nasim:sms-http-request', async (_event, payload) => {
    const secret = readStoredSmsSecret();
    if (!secret) {
      return { ok: false, status: 401, error: 'کلید دسترسی (API Key) سرویس پیامکی ثبت نشده است.' };
    }
    const urlCheck = validateSmsUrlElectron(payload?.url);
    if (!urlCheck.valid) {
      return { ok: false, status: 400, error: urlCheck.error };
    }
    const method = payload?.method === 'POST' ? 'POST' : 'GET';
    const bodyStr = method === 'POST' && payload?.body ? JSON.stringify(payload.body) : '';

    return new Promise((resolve) => {
      const req = https.request(
        urlCheck.parsed,
        {
          method,
          timeout: 15000,
          headers: {
            Authorization: secret,
            Accept: 'application/json',
            ...(method === 'POST'
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(bodyStr),
                }
              : {}),
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            const rawText = Buffer.concat(chunks).toString('utf8');
            let parsedData = undefined;
            try {
              parsedData = rawText ? JSON.parse(rawText) : undefined;
            } catch {
              parsedData = { raw: rawText };
            }
            const status = res.statusCode || 0;
            resolve({
              ok: status >= 200 && status < 300,
              status,
              data: parsedData,
              error: status >= 200 && status < 300 ? undefined : `خطای HTTP ${status} از درگاه پیامک`,
            });
          });
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, status: 0, error: 'زمان انتظار پاسخ درگاه پیامک به پایان رسید.' });
      });
      req.on('error', () => {
        resolve({ ok: false, status: 0, error: 'خطا در برقراری ارتباط اینترنتی با درگاه پیامک.' });
      });
      if (bodyStr) {
        req.write(bodyStr);
      }
      req.end();
    });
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
    registerSmsIpcHandlers();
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
