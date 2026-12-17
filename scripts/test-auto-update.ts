/**
 * تست خودکار ۹ سناریوی کامل سیستم بروزرسانی هوشمند برنامه (Auto Update)
 * ۱. بررسی زمانی که نسخه جدیدی وجود ندارد
 * ۲. تشخیص نسخه جدیدتر و انتخاب دقیق فایل متناسب با هر پلتفرم
 * ۳. دریافت و اعتبارسنجی فایل معتبر (SHA-256 + ساختار فایل)
 * ۴. حفظ کامل اطلاعات مالی، پرسنلی، قراردادها، کارکردها، وام‌ها و فیش‌ها پس از ارتقا
 * ۵. ارتقا از چند نسخه قدیمی‌تر (v1.10.0 → v1.33.0) با مهاجرت ایمن دیتابیس
 * ۶. خطای شبکه / قطعی اینترنت در زمان بررسی یا دانلود بدون آسیب به نسخه فعلی
 * ۷. مسدودسازی فایل ناقص، دستکاری‌شده، هش SHA-256 نامنطبق یا آدرس غیررسمی
 * ۸. خطای مهاجرت دیتابیس و بازیابی ایمن بدون از دست رفتن اطلاعات
 * ۹. کنترل صعودی versionCode و اجرای صحیح نسخه جدید
 */

import {
  BUILD_APP_VERSION,
  computeVersionCode,
  AppRuntimeVersionInfo,
  PERMANENT_ANDROID_SIGNING_SHA256,
} from '../src/utils/appVersion';
import {
  checkForAppUpdate,
  compareSemverVersions,
  computeBufferSha256Hex,
  downloadAndInstallAppUpdate,
  isNewerVersion,
  OFFICIAL_RELEASE_DOWNLOAD_PREFIX,
  parseOfficialReleasePayload,
  validateOfficialUpdateUrl,
  verifyDownloadedBufferIntegrity,
} from '../src/utils/autoUpdate';
import {
  getDefaultSnapshot,
  PayrollDatabaseSnapshot,
  runSafeDatabaseMigration,
} from '../src/utils/db';

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function record(name: string, passed: boolean, details: string) {
  results.push({ name, passed, details });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name}: ${details}`);
}

function makeRuntime(
  platform: AppRuntimeVersionInfo['platform'],
  versionName: string
): AppRuntimeVersionInfo {
  return {
    packageName:
      platform === 'android_apk'
        ? 'ir.nasim.payroll'
        : platform === 'tauri_windows'
        ? 'ir.nasim.payroll.tauri'
        : 'ir.nasim.payroll.desktop',
    versionName,
    versionCode: computeVersionCode(versionName),
    platform,
    platformLabel: platform,
    source: 'package_manifest',
    sourceLabel: 'test',
    signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
    inPlaceUpdateSupported: true,
  };
}

function buildMockReleaseJson(version: string, digests: Record<string, string>, sizes: Record<string, number>) {
  return {
    tag_name: `v${version}`,
    name: `NasimPayroll-v${version}`,
    body: `## تغییرات نسخه v${version}\n- سیستم بروزرسانی هوشمند\n- حفظ کامل پایگاه داده`,
    published_at: '2026-12-17T10:00:00Z',
    html_url: `https://github.com/EhspGithub/EsiSalari/releases/tag/v${version}`,
    assets: [
      {
        name: `NasimPayroll-Android-v${version}.apk`,
        browser_download_url: `${OFFICIAL_RELEASE_DOWNLOAD_PREFIX}v${version}/NasimPayroll-Android-v${version}.apk`,
        size: sizes.apk || 128,
        digest: digests.apk ? `sha256:${digests.apk}` : undefined,
        content_type: 'application/vnd.android.package-archive',
      },
      {
        name: `NasimPayroll-Windows-Electron-v${version}.exe`,
        browser_download_url: `${OFFICIAL_RELEASE_DOWNLOAD_PREFIX}v${version}/NasimPayroll-Windows-Electron-v${version}.exe`,
        size: sizes.electron || 256,
        digest: digests.electron ? `sha256:${digests.electron}` : undefined,
        content_type: 'application/octet-stream',
      },
      {
        name: `NasimPayroll-Windows-Tauri-v${version}.exe`,
        browser_download_url: `${OFFICIAL_RELEASE_DOWNLOAD_PREFIX}v${version}/NasimPayroll-Windows-Tauri-v${version}.exe`,
        size: sizes.tauri || 256,
        digest: digests.tauri ? `sha256:${digests.tauri}` : undefined,
        content_type: 'application/octet-stream',
      },
      {
        name: `NasimPayroll-Web-HTML-v${version}.html`,
        browser_download_url: `${OFFICIAL_RELEASE_DOWNLOAD_PREFIX}v${version}/NasimPayroll-Web-HTML-v${version}.html`,
        size: sizes.html || 128,
        digest: digests.html ? `sha256:${digests.html}` : undefined,
        content_type: 'text/html',
      },
      {
        name: `NasimPayroll-iPhone-iOS-v${version}.zip`,
        browser_download_url: `${OFFICIAL_RELEASE_DOWNLOAD_PREFIX}v${version}/NasimPayroll-iPhone-iOS-v${version}.zip`,
        size: 128,
        content_type: 'application/zip',
      },
    ],
  };
}

async function run() {
  // ایجاد بافرهای معتبر برای شبیه‌سازی فایل‌های خروجی
  const validHtmlBytes = new TextEncoder().encode(
    '<!doctype html><html lang="fa"><head><title>حقوق و دستمزد نسیم</title></head><body><div id="root"></div></body></html>'
  );
  const validHtmlSha = await computeBufferSha256Hex(validHtmlBytes);

  const validExeBytes = new Uint8Array(256);
  validExeBytes[0] = 0x4d; // M
  validExeBytes[1] = 0x5a; // Z
  for (let i = 2; i < validExeBytes.length; i++) validExeBytes[i] = i % 251;
  const validExeSha = await computeBufferSha256Hex(validExeBytes);

  const validApkBytes = new Uint8Array(256);
  validApkBytes[0] = 0x50; // P
  validApkBytes[1] = 0x4b; // K
  for (let i = 2; i < validApkBytes.length; i++) validApkBytes[i] = (i * 7) % 251;
  const validApkSha = await computeBufferSha256Hex(validApkBytes);

  if (!validHtmlSha || !validExeSha || !validApkSha) {
    throw new Error('محاسبه SHA-256 در محیط تست با خطا مواجه شد.');
  }

  const mockPayloadV133 = buildMockReleaseJson(
    '1.33.0',
    {
      apk: validApkSha,
      electron: validExeSha,
      tauri: validExeSha,
      html: validHtmlSha,
    },
    {
      apk: validApkBytes.byteLength,
      electron: validExeBytes.byteLength,
      tauri: validExeBytes.byteLength,
      html: validHtmlBytes.byteLength,
    }
  );

  // ۱. سناریوی ۱: عدم وجود نسخه جدید (برنامه به‌روز است)
  {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify(mockPayloadV133), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const res = await checkForAppUpdate(makeRuntime('android_apk', '1.33.0'), mockFetch);
    const ok = res.ok && !res.hasUpdate && res.release?.version === '1.33.0';
    record(
      '1. بررسی حالت به‌روز بودن برنامه (عدم وجود نسخه جدید)',
      ok,
      ok ? 'نسخه فعلی 1.33.0 با آخرین انتشار برابر تشخیص داده شد' : JSON.stringify(res)
    );
  }

  // ۲. سناریوی ۲: تشخیص نسخه جدیدتر و انتخاب دقیق فایل هر پلتفرم
  {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify(mockPayloadV133), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const androidRes = await checkForAppUpdate(makeRuntime('android_apk', '1.32.0'), mockFetch);
    const electronRes = await checkForAppUpdate(makeRuntime('electron_windows', '1.32.0'), mockFetch);
    const tauriRes = await checkForAppUpdate(makeRuntime('tauri_windows', '1.32.0'), mockFetch);
    const webRes = await checkForAppUpdate(makeRuntime('web_or_standalone', '1.32.0'), mockFetch);

    const ok =
      androidRes.ok &&
      androidRes.hasUpdate &&
      androidRes.release?.matchedAsset?.name === 'NasimPayroll-Android-v1.33.0.apk' &&
      electronRes.release?.matchedAsset?.name === 'NasimPayroll-Windows-Electron-v1.33.0.exe' &&
      tauriRes.release?.matchedAsset?.name === 'NasimPayroll-Windows-Tauri-v1.33.0.exe' &&
      webRes.release?.matchedAsset?.name === 'NasimPayroll-Web-HTML-v1.33.0.html';
    record(
      '2. تشخیص نسخه جدید و انتخاب خودکار فایل هر پلتفرم',
      ok,
      ok
        ? 'هر ۴ پلتفرم (Android APK / Windows Electron / Windows Tauri / Web HTML) فایل دقیق خود را انتخاب کردند'
        : 'عدم تطابق انتخاب فایل پلتفرم‌ها'
    );
  }

  // ۳. سناریوی ۳: دانلود و اعتبارسنجی کامل SHA-256 و ساختار فایل (Web + Backup Callback)
  {
    let backupTriggered = false;
    let sawVerifying = false;
    const parsed = parseOfficialReleasePayload(mockPayloadV133, 'web_or_standalone');
    const mockDownloadFetch: typeof fetch = async () =>
      new Response(validHtmlBytes, {
        status: 200,
        headers: {
          'Content-Type': 'text/html;charset=utf-8',
          'Content-Length': String(validHtmlBytes.byteLength),
        },
      });
    const dl = await downloadAndInstallAppUpdate({
      runtimeInfo: makeRuntime('web_or_standalone', '1.32.0'),
      asset: parsed!.matchedAsset!,
      onPrepareSafetyBackup: async () => {
        backupTriggered = true;
      },
      onProgress: (ev) => {
        if (ev.stage === 'verifying') sawVerifying = true;
      },
      customFetch: mockDownloadFetch,
    });
    const ok =
      dl.ok &&
      backupTriggered &&
      sawVerifying &&
      dl.verifiedSha256 === validHtmlSha;
    record(
      '3. دانلود، بکاپ پیش از ارتقا و اعتبارسنجی SHA-256 فایل سالم',
      ok,
      ok ? `SHA-256 تأیید شد (${validHtmlSha.slice(0, 16)}...) و بکاپ پیش از نصب اجرا شد` : JSON.stringify(dl)
    );
  }

  // ۴. سناریوی ۴: حفظ کامل داده‌های مالی، پرسنل، قرارداد، کارکرد، وام و فیش پس از ارتقا
  {
    const base = getDefaultSnapshot();
    const customOldSnap: Partial<PayrollDatabaseSnapshot> = {
      ...base,
      version: '1.32.0',
      employees: [
        ...base.employees,
        {
          ...base.employees[0],
          id: 'emp-upgrade-preserve-1',
          firstName: 'آرش',
          lastName: 'تست ارتقا',
          fullName: 'آرش تست ارتقا',
          nationalCode: '0011223344',
          mobile: '09120001122',
        },
      ],
      finalizedPayslips: [
        {
          id: 'fp-upgrade-1',
          employeeId: 'emp-upgrade-preserve-1',
          workshopId: base.workshops[0].id,
          year: 1405,
          month: 8,
          finalizedAt: '1405/08/30',
          snapshot: {} as never,
          payment: {
            status: 'paid',
            paidAtJalali: '1405/09/01',
            recordedAt: '2026-11-22T10:00:00.000Z',
            recordedBy: 'مدیر مالی',
            paidAmount: 285000000,
            note: 'واریز بانکی TRK-998877',
            revisionHistory: [],
          },
        },
      ],
    };

    const migrated = runSafeDatabaseMigration(customOldSnap);
    const preservedEmp = migrated.snapshot.employees.find((e) => e.id === 'emp-upgrade-preserve-1');
    const preservedPayslip = migrated.snapshot.finalizedPayslips.find((p) => p.id === 'fp-upgrade-1');
    const ok =
      migrated.ok &&
      migrated.snapshot.version === BUILD_APP_VERSION &&
      Boolean(preservedEmp && preservedEmp.mobile === '09120001122') &&
      Boolean(
        preservedPayslip &&
          preservedPayslip.payment?.status === 'paid' &&
          preservedPayslip.payment?.note === 'واریز بانکی TRK-998877'
      ) &&
      migrated.snapshot.workshops.length === base.workshops.length &&
      migrated.snapshot.contracts.length === base.contracts.length;
    record(
      '4. حفظ کامل پرسنل، قراردادها، کارکرد، فیش‌ها و سوابق پرداخت پس از ارتقا',
      ok,
      ok
        ? `نسخه دیتابیس از 1.32.0 به ${migrated.snapshot.version} ارتقا یافت و کل رکوردها حفظ شدند`
        : 'بخشی از داده‌ها در مهاجرت حفظ نشد'
    );
  }

  // ۵. سناریوی ۵: ارتقا از چند نسخه قدیمی‌تر (پرش چندنسخه‌ای v1.10.0 → نسخه فعلی)
  {
    const base = getDefaultSnapshot();
    const veryOldSnap: Partial<PayrollDatabaseSnapshot> = {
      version: '1.10.0',
      workshops: base.workshops.slice(0, 1),
      employees: base.employees.slice(0, 1),
      contracts: base.contracts.slice(0, 1),
      attendanceRecords: base.attendanceRecords.slice(0, 1),
      loans: base.loans.slice(0, 1),
      // فیلدهای جدیدتر مثل fiscalYears, smsSettings, employeeGroups در نسخه 1.10.0 وجود نداشتند
    };
    const migrated = runSafeDatabaseMigration(veryOldSnap);
    const ok =
      migrated.ok &&
      migrated.migratedFromVersion === '1.10.0' &&
      migrated.snapshot.version === BUILD_APP_VERSION &&
      migrated.snapshot.fiscalYears.length >= 1 &&
      Boolean(migrated.snapshot.smsSettings) &&
      Array.isArray(migrated.snapshot.employeeGroups) &&
      migrated.snapshot.employees.length === 1;
    record(
      '5. مهاجرت چندنسخه‌ای ایمن (v1.10.0 → نسخه فعلی)',
      ok,
      ok
        ? `دیتابیس قدیمی v1.10.0 با موفقیت و بدون خطا به v${migrated.snapshot.version} ارتقا یافت`
        : JSON.stringify(migrated)
    );
  }

  // ۶. سناریوی ۶: قطعی اینترنت / خطای شبکه در حین بررسی و دانلود
  {
    const offlineFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch: Network offline');
    };
    const checkRes = await checkForAppUpdate(makeRuntime('android_apk', '1.32.0'), offlineFetch);
    const parsed = parseOfficialReleasePayload(mockPayloadV133, 'web_or_standalone');
    const dlRes = await downloadAndInstallAppUpdate({
      runtimeInfo: makeRuntime('web_or_standalone', '1.32.0'),
      asset: parsed!.matchedAsset!,
      customFetch: offlineFetch,
    });
    const ok =
      !checkRes.ok &&
      !checkRes.hasUpdate &&
      Boolean(checkRes.error && checkRes.error.length > 5) &&
      !dlRes.ok &&
      Boolean(dlRes.error && dlRes.error.includes('نسخه فعلی'));
    record(
      '6. مدیریت قطعی اینترنت و خطای شبکه بدون اختلال در نسخه فعلی',
      ok,
      ok ? 'خطای شبکه به درستی مهار شد و نسخه فعلی بدون تغییر باقی ماند' : JSON.stringify({ checkRes, dlRes })
    );
  }

  // ۷. سناریوی ۷: مسدودسازی فایل ناقص، دستکاری‌شده، هش نامنطبق و آدرس غیررسمی
  {
    const tamperedExe = new Uint8Array(validExeBytes);
    tamperedExe[100] ^= 0xff;
    const hashFail = await verifyDownloadedBufferIntegrity({
      bytes: tamperedExe,
      fileName: 'NasimPayroll-Windows-Electron-v1.33.0.exe',
      expectedSha256: validExeSha,
      expectedSizeBytes: validExeBytes.byteLength,
    });
    const truncatedApk = validApkBytes.slice(0, 64);
    const truncFail = await verifyDownloadedBufferIntegrity({
      bytes: truncatedApk,
      fileName: 'NasimPayroll-Android-v1.33.0.apk',
      expectedSha256: validApkSha,
      expectedSizeBytes: validApkBytes.byteLength,
    });
    const badHeaderExe = new Uint8Array(256).fill(0x41);
    const headerFail = await verifyDownloadedBufferIntegrity({
      bytes: badHeaderExe,
      fileName: 'NasimPayroll-Windows-Tauri-v1.33.0.exe',
      expectedSha256: null,
      expectedSizeBytes: 256,
    });
    const untrustedDomain = validateOfficialUpdateUrl('https://evil.example.com/NasimPayroll-Android-v1.33.0.apk');
    const insecureHttp = validateOfficialUpdateUrl(
      'http://github.com/EhspGithub/EsiSalari/releases/download/v1.33.0/NasimPayroll-Android-v1.33.0.apk'
    );
    const ok =
      !hashFail.valid &&
      !truncFail.valid &&
      !headerFail.valid &&
      !untrustedDomain.valid &&
      !insecureHttp.valid;
    record(
      '7. مسدودسازی فایل خراب، ناقص، هش نامنطبق و منبع غیررسمی',
      ok,
      ok
        ? 'تمامی موارد فایل دستکاری‌شده، فایل ناقص، هدر نامعتبر، دامنه غیررسمی و HTTP مسدود شدند'
        : JSON.stringify({ hashFail, truncFail, headerFail, untrustedDomain, insecureHttp })
    );
  }

  // ۸. سناریوی ۸: مهار خطای غیرمنتظره در Migration بدون کرش برنامه
  {
    // ساخت ورودی معیوب با getter خطادار برای شبیه‌سازی شکست غیرمنتظره Migration
    const brokenRaw = {} as Partial<PayrollDatabaseSnapshot>;
    Object.defineProperty(brokenRaw, 'employees', {
      get() {
        throw new Error('Simulated corrupted migration payload');
      },
      enumerable: true,
    });
    const res = runSafeDatabaseMigration(brokenRaw);
    const ok = !res.ok && Boolean(res.error) && Array.isArray(res.snapshot.workshops);
    record(
      '8. مهار خطای Migration و حفظ پایداری برنامه جهت بازگشت به بکاپ ایمن',
      ok,
      ok ? `خطای مهاجرت به شکل امن مهار شد (${res.error})` : JSON.stringify(res)
    );
  }

  // ۹. سناریوی ۹: صحت نسخه‌بندی SemVer و صعودی بودن versionCode اندروید
  {
    const vc132 = computeVersionCode('1.32.0');
    const vc133 = computeVersionCode('1.33.0');
    const cmp = compareSemverVersions('1.33.0', '1.32.0');
    const newer = isNewerVersion('1.33.0', '1.32.0') && !isNewerVersion('1.32.0', '1.33.0');
    const ok = vc132 === 13200 && vc133 === 13300 && vc133 > vc132 && cmp === 1 && newer;
    record(
      '9. بررسی نسخه‌بندی SemVer و افزایش اکیداً صعودی versionCode اندروید',
      ok,
      ok
        ? `v1.32.0 (${vc132}) < v1.33.0 (${vc133}) و نسخه فعلی بیلد: v${BUILD_APP_VERSION}`
        : JSON.stringify({ vc132, vc133, cmp, newer, BUILD_APP_VERSION })
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\nSUMMARY: ${passedCount}/${results.length} Auto Update scenarios PASSED.`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('AUTO UPDATE TEST SUITE ERROR:', err);
  process.exit(1);
});
