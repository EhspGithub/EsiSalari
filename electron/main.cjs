const { app, BrowserWindow, shell, dialog, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');

const APP_TITLE = 'حقوق و دستمزد نسیم';
const DEFAULT_BACKUP_FOLDER_NAME = 'Nasim Backups';

// حفظ مسیر داده‌های ذخیره‌شده کاربران قبلی (%APPDATA%\NasimPayroll) هنگام فارسی‌سازی نام نمایشی برنامه
try {
  const stableUserDataDir = path.join(app.getPath('appData'), 'NasimPayroll');
  app.setPath('userData', stableUserDataDir);
} catch {
  // ignore if unavailable
}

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
  let payroll;
  function database(event) {
    const frame = event.senderFrame;
    const url = require('node:url').pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
    if (!frame || frame !== event.sender.mainFrame || frame.url.split('#')[0] !== url)
      throw new Error('Invalid payroll origin');
    return payroll ??= require('./payroll.cjs').openPayroll(path.join(app.getPath('userData'), 'payroll-v1.sqlite'));
  }
  ipcMain.handle('payroll:read', event => database(event).read());
  ipcMain.handle('payroll:write', (event, expected, payload, original) =>
    database(event).write(expected, payload, original));
  app.once('will-quit', () => payroll?.close());

  ipcMain.handle('nasim:seniority-source', async () => {
    const res = await fetch('https://bidbarg.net/blog/base-annuities/', {
      signal: AbortSignal.timeout(15000), redirect: 'error'
    });
    if (!res.ok) throw new Error('Seniority source unavailable');
    return res.text();
  });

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

  ipcMain.handle('nasim:save-payslip-file', async (_event, payload) => {
    try {
      const extLower = String(payload?.format || '')
        .trim()
        .replace(/^\./, '')
        .toLowerCase();
      const rawName = path.basename(String(payload?.defaultFileName || 'NasimPayroll-Export').trim());
      const cleanedName = rawName.replace(/[\\/:*?"<>|]+/g, '').trim() || 'NasimPayroll-Export';
      const safeName =
        extLower && !cleanedName.toLowerCase().endsWith(`.${extLower}`)
          ? `${cleanedName}.${extLower}`
          : cleanedName;

      const filterMap = {
        pdf: [{ name: 'فایل PDF', extensions: ['pdf'] }],
        png: [{ name: 'تصویر PNG', extensions: ['png'] }],
        html: [{ name: 'فایل وب HTML', extensions: ['html', 'htm'] }],
        htm: [{ name: 'فایل وب HTML', extensions: ['html', 'htm'] }],
        csv: [{ name: 'فایل اکسل CSV', extensions: ['csv'] }],
        json: [{ name: 'فایل پشتیبان JSON', extensions: ['json'] }],
      };

      const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
      let defaultDir = '';
      try {
        defaultDir = app.getPath('downloads');
      } catch {
        defaultDir = app.getPath('documents');
      }

      const result = await dialog.showSaveDialog(win || undefined, {
        title: 'ذخیره فایل خروجی — حقوق و دستمزد نسیم',
        defaultPath: path.join(defaultDir, safeName),
        filters: filterMap[extLower] || [{ name: 'همه فایل‌ها', extensions: ['*'] }],
      });

      if (result.canceled || !result.filePath) {
        return { status: 'cancelled', fileName: safeName };
      }

      const base64Data = String(payload?.base64Data || '').trim();
      const buffer = Buffer.from(base64Data, 'base64');
      fs.writeFileSync(result.filePath, buffer);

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
}

const ALLOWED_SMS_HOSTS = [
  'edge.ippanel.com',
  'api2.ippanel.com',
  'rest.ippanel.com',
  'ippanel.com',
  'farazsms.com',
  'api.farazsms.com',
  'modirpayamak.com',
  'api.modirpayamak.com',
  'tabansms.com',
  'api.tabansms.com',
  'api.sms.ir',
  'ws.sms.ir',
  'sms.ir',
  'rest.payamak-panel.com',
  'api.payamak-panel.com',
  'console.melipayamak.com',
  'melipayamak.com',
  'api.kavenegar.com',
];

function normalizeProviderIdElectron(raw) {
  const id = String(raw || 'faraz_sms').trim().toLowerCase();
  return /^[a-z0-9_-]{2,32}$/.test(id) ? id : 'faraz_sms';
}

function getSmsSecretFilePath() {
  return path.join(app.getPath('userData'), 'nasim-sms-cred.enc');
}

function readStoredSmsSecretsMap() {
  try {
    const filePath = getSmsSecretFilePath();
    if (!fs.existsSync(filePath)) return {};
    const buf = fs.readFileSync(filePath);
    if (!buf || buf.length === 0) return {};
    const rawStr =
      safeStorage && safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(buf).trim()
        : Buffer.from(buf.toString('utf8'), 'base64').toString('utf8').trim();
    if (!rawStr) return {};
    if (rawStr.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawStr);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        // fallback below
      }
    }
    // Legacy v1.30.0 plain string secret -> map to faraz_sms
    return { faraz_sms: rawStr };
  } catch {
    return {};
  }
}

function writeStoredSmsSecretsMap(mapObj) {
  const filePath = getSmsSecretFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const serialized = JSON.stringify(mapObj || {});
  const data =
    safeStorage && safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(serialized)
      : Buffer.from(serialized, 'utf8').toString('base64');
  fs.writeFileSync(filePath, data, { mode: 0o600 });
}

function readStoredSmsSecret(providerIdRaw) {
  const providerId = normalizeProviderIdElectron(providerIdRaw);
  const map = readStoredSmsSecretsMap();
  const specific = String(map[providerId] || '').trim();
  if (specific.length >= 6) return specific;
  if (
    (providerId === 'ippanel' || providerId === 'modirpayamak' || providerId === 'tabannegar') &&
    String(map.faraz_sms || '').trim().length >= 6
  ) {
    return String(map.faraz_sms).trim();
  }
  return '';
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
  ipcMain.handle('nasim:sms-save-secret', async (_event, apiKeyOrPayload, maybeProviderId) => {
    try {
      const isObj = apiKeyOrPayload && typeof apiKeyOrPayload === 'object';
      const cleaned = String(isObj ? apiKeyOrPayload.apiKey : apiKeyOrPayload || '').trim();
      const providerId = normalizeProviderIdElectron(isObj ? apiKeyOrPayload.providerId : maybeProviderId);
      if (cleaned.length < 6) {
        return { ok: false, error: 'کلید دسترسی / رمز وب‌سرویس باید حداقل ۶ کاراکتر باشد.' };
      }
      const map = readStoredSmsSecretsMap();
      map[providerId] = cleaned;
      writeStoredSmsSecretsMap(map);
      return { ok: true, providerId };
    } catch {
      return { ok: false, error: 'خطا در ذخیره رمزنگاری‌شده کلید دسترسی پیامک.' };
    }
  });

  ipcMain.handle('nasim:sms-has-secret', async (_event, providerIdRaw) => {
    const key = readStoredSmsSecret(providerIdRaw);
    return { hasCredential: key.length >= 6, source: key.length >= 6 ? 'os_encrypted' : 'none' };
  });

  ipcMain.handle('nasim:sms-clear-secret', async (_event, providerIdRaw) => {
    try {
      const providerId = normalizeProviderIdElectron(providerIdRaw);
      const map = readStoredSmsSecretsMap();
      delete map[providerId];
      writeStoredSmsSecretsMap(map);
    } catch {
      // ignore
    }
    return { ok: true };
  });

  ipcMain.handle('nasim:sms-http-request', async (_event, payload) => {
    const providerId = normalizeProviderIdElectron(payload?.providerId);
    const secret = readStoredSmsSecret(providerId);
    if (!secret) {
      return { ok: false, status: 401, error: 'کلید دسترسی (API Key) یا رمز وب‌سرویس ثبت نشده است.' };
    }
    const urlCheck = validateSmsUrlElectron(payload?.url);
    if (!urlCheck.valid) {
      return { ok: false, status: 400, error: urlCheck.error };
    }
    const method = payload?.method === 'POST' ? 'POST' : 'GET';
    const authMode = String(payload?.authMode || 'authorization_header');
    const customHeaderName = String(payload?.customHeaderName || '').trim();
    const username = String(payload?.username || '').trim();

    let bodyObj = payload?.body && typeof payload.body === 'object' ? { ...payload.body } : undefined;
    if (method === 'POST' && authMode === 'body_password') {
      bodyObj = bodyObj || {};
      if (username) bodyObj.username = username;
      bodyObj.password = secret;
    }
    const bodyStr = method === 'POST' && bodyObj ? JSON.stringify(bodyObj) : '';

    const headers = {
      Accept: 'application/json',
      ...(method === 'POST'
        ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr),
          }
        : {}),
    };

    if (authMode === 'x_api_key_header') {
      headers['X-API-KEY'] = secret;
    } else if (authMode === 'custom_header' && /^[A-Za-z0-9-]{2,40}$/.test(customHeaderName)) {
      headers[customHeaderName] = secret;
    } else if (authMode !== 'body_password') {
      headers.Authorization = secret;
    }

    return new Promise((resolve) => {
      const req = https.request(
        urlCheck.parsed,
        {
          method,
          timeout: 15000,
          headers,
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
  const iconIcoPath = path.join(__dirname, 'icon.ico');
  const iconPngPath = path.join(__dirname, 'icon.png');
  const resolvedIcon = fs.existsSync(iconIcoPath) ? iconIcoPath : iconPngPath;

  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: APP_TITLE,
    backgroundColor: '#0E254A',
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

const ALLOWED_UPDATE_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
];

function computeElectronVersionCode(versionStr) {
  const clean = String(versionStr || '1.43.0').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return (parts[0] || 1) * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0);
}

function getElectronUpdatesDir() {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function registerAutoUpdateIpcHandlers() {
  ipcMain.handle('nasim:get-native-app-info', async () => {
    const versionName = app.getVersion() || '1.43.0';
    return {
      packageName: 'ir.nasim.payroll.desktop',
      versionName,
      versionCode: computeElectronVersionCode(versionName),
    };
  });

  ipcMain.handle('nasim:download-and-verify-update', async (event, payload) => {
    const downloadUrl = String(payload?.downloadUrl || '').trim();
    const rawFileName = path.basename(String(payload?.fileName || '').trim());
    const expectedSha256 = String(payload?.expectedSha256 || '')
      .trim()
      .replace(/^sha256:/i, '')
      .toLowerCase();
    const expectedSizeBytes = Math.max(0, Number(payload?.expectedSizeBytes) || 0);

    if (!downloadUrl.startsWith('https://github.com/EhspGithub/EsiSalari/releases/download/')) {
      return { ok: false, error: 'آدرس دانلود متعلق به مخزن رسمی سامانه نسیم نیست.' };
    }
    if (!/^NasimPayroll-[A-Za-z0-9._-]+\.(exe|html|zip|apk)$/i.test(rawFileName)) {
      return { ok: false, error: 'نام فایل بروزرسانی معتبر نیست.' };
    }

    const updatesDir = getElectronUpdatesDir();
    const finalPath = path.resolve(updatesDir, rawFileName);
    const tmpPath = `${finalPath}.tmp`;
    if (!finalPath.startsWith(path.resolve(updatesDir) + path.sep)) {
      return { ok: false, error: 'مسیر ذخیره فایل بروزرسانی معتبر نیست.' };
    }

    const emitProgress = (ev) => {
      try {
        event.sender.send('nasim:update-progress', ev);
      } catch {
        // ignore if window closed
      }
    };

    const cleanupFiles = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    };

    return new Promise((resolve) => {
      const downloadRecursive = (targetUrl, redirectCount) => {
        if (redirectCount > 6) {
          cleanupFiles();
          resolve({ ok: false, error: 'تعداد انتقال‌های آدرس دانلود بیش از حد مجاز بود.' });
          return;
        }
        let parsed;
        try {
          parsed = new URL(targetUrl);
        } catch {
          cleanupFiles();
          resolve({ ok: false, error: 'آدرس فایل بروزرسانی معتبر نیست.' });
          return;
        }
        const host = parsed.hostname.toLowerCase();
        if (parsed.protocol !== 'https:' || !ALLOWED_UPDATE_HOSTS.includes(host)) {
          cleanupFiles();
          resolve({ ok: false, error: 'مسیر دانلود خارج از سرورهای رسمی است و مسدود شد.' });
          return;
        }

        const req = https.get(
          parsed,
          {
            timeout: 60000,
            headers: { 'User-Agent': 'NasimPayroll-Desktop-Updater' },
          },
          (res) => {
            const status = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
              res.resume();
              downloadRecursive(res.headers.location, redirectCount + 1);
              return;
            }
            if (status < 200 || status >= 300) {
              res.resume();
              cleanupFiles();
              resolve({ ok: false, error: `خطای HTTP ${status} هنگام دریافت فایل بروزرسانی.` });
              return;
            }

            const totalBytes = Number(res.headers['content-length']) || expectedSizeBytes || 0;
            const hash = crypto.createHash('sha256');
            const ws = fs.createWriteStream(tmpPath);
            let downloaded = 0;
            let lastEmit = 0;
            let settled = false;

            const fail = (errMsg) => {
              if (settled) return;
              settled = true;
              ws.destroy();
              cleanupFiles();
              resolve({ ok: false, error: errMsg });
            };

            res.on('data', (chunk) => {
              downloaded += chunk.length;
              hash.update(chunk);
              const now = Date.now();
              if (now - lastEmit > 200) {
                lastEmit = now;
                const pct = totalBytes > 0 ? Math.min(85, Math.round(12 + (downloaded / totalBytes) * 73)) : 45;
                emitProgress({
                  stage: 'downloading',
                  percent: pct,
                  downloadedBytes: downloaded,
                  totalBytes: totalBytes || undefined,
                  message: 'در حال دریافت بسته بروزرسانی دسکتاپ در پس‌زمینه...',
                });
              }
            });

            res.on('error', () => fail('قطع اتصال اینترنت هنگام دریافت فایل بروزرسانی.'));
            ws.on('error', () => fail('خطا در ذخیره فایل بروزرسانی روی دیسک.'));
            res.pipe(ws);

            ws.on('finish', () => {
              if (settled) return;
              settled = true;
              emitProgress({
                stage: 'verifying',
                percent: 90,
                downloadedBytes: downloaded,
                totalBytes: totalBytes || undefined,
                message: 'در حال بررسی صحت فایل و تطابق امضای SHA-256...',
              });

              if (downloaded < 1024) {
                cleanupFiles();
                resolve({ ok: false, error: 'فایل دریافت‌شده ناقص یا خالی است.' });
                return;
              }
              if (expectedSizeBytes > 0 && downloaded !== expectedSizeBytes) {
                cleanupFiles();
                resolve({ ok: false, error: 'حجم فایل دریافتی با حجم رسمی بسته مطابقت ندارد.' });
                return;
              }

              const computedSha = hash.digest('hex');
              if (expectedSha256 && computedSha !== expectedSha256) {
                cleanupFiles();
                resolve({
                  ok: false,
                  error: 'عدم تطابق امضای SHA-256 فایل دریافتی! نصب به دلایل امنیتی متوقف شد.',
                });
                return;
              }

              if (rawFileName.toLowerCase().endsWith('.exe')) {
                try {
                  const fd = fs.openSync(tmpPath, 'r');
                  const header = Buffer.alloc(2);
                  fs.readSync(fd, header, 0, 2, 0);
                  fs.closeSync(fd);
                  if (header[0] !== 0x4d || header[1] !== 0x5a) {
                    cleanupFiles();
                    resolve({ ok: false, error: 'ساختار فایل نصبی ویندوز (EXE) معتبر نیست.' });
                    return;
                  }
                } catch {
                  cleanupFiles();
                  resolve({ ok: false, error: 'خطا در اعتبارسنجی فایل نصبی دریافت‌شده.' });
                  return;
                }
              }

              try {
                if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
                fs.renameSync(tmpPath, finalPath);
                resolve({
                  ok: true,
                  filePath: finalPath,
                  sha256: computedSha,
                  sizeBytes: downloaded,
                });
              } catch {
                cleanupFiles();
                resolve({ ok: false, error: 'خطا در نهایی‌سازی فایل بروزرسانی.' });
              }
            });
          }
        );

        req.on('timeout', () => {
          req.destroy();
          cleanupFiles();
          resolve({ ok: false, error: 'زمان انتظار دریافت فایل بروزرسانی به پایان رسید.' });
        });
        req.on('error', () => {
          cleanupFiles();
          resolve({ ok: false, error: 'خطا در اتصال اینترنتی جهت دریافت بروزرسانی.' });
        });
      };

      downloadRecursive(downloadUrl, 0);
    });
  });

  ipcMain.handle('nasim:install-downloaded-update', async (_event, filePath) => {
    try {
      const updatesDir = path.resolve(getElectronUpdatesDir());
      const resolved = path.resolve(String(filePath || ''));
      if (!resolved.startsWith(updatesDir + path.sep) || !resolved.toLowerCase().endsWith('.exe')) {
        return { ok: false, error: 'فایل نصب انتخاب‌شده خارج از پوشه تأییدشده بروزرسانی است.' };
      }
      if (!fs.existsSync(resolved)) {
        return { ok: false, error: 'فایل بروزرسانی یافت نشد.' };
      }
      const child = spawn(resolved, [], {
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
      child.unref();
      setTimeout(() => {
        app.quit();
      }, 900);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : 'خطا در اجرای نصب‌کننده بروزرسانی.',
      };
    }
  });
}

  app.whenReady().then(() => {
    registerAutoBackupIpcHandlers();
    registerSmsIpcHandlers();
    registerAutoUpdateIpcHandlers();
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
