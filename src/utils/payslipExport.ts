import { contractPeriod, earningCoefficient, insuranceDaysText, insuranceDaysTitle } from './payrollDisplay';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { CalculatedPayrollResult, PayslipStampAlignment } from '../types/payroll';
import { formatToman, getMonthName, toPersianDigits } from './numberToPersianWords';
import { getShiftRotationLabel, splitPersianFullName } from './payrollEngine';
import { payrollFooterNotes, PeriodReportSummary } from './payslipHelpers';

export type PayslipSaveStatus = 'saved' | 'cancelled';
export type PayslipPageOrientation = 'portrait' | 'landscape';

export interface PayslipExportResult {
  fileName: string;
  format: 'pdf' | 'html' | 'png';
  mimeType: string;
  blob: Blob;
  blobUrl: string;
  dataUrl?: string;
  status: PayslipSaveStatus;
  savedPath?: string;
}

function escapeHtml(raw: string | number | undefined | null): string {
  const s = String(raw ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * تولید نام فایل معنادار و استاندارد شامل نام پرسنل، کد پرسنلی، ماه و سال
 */
export function getPayslipBaseFileName(payroll: CalculatedPayrollResult): string {
  const safeName = (payroll.employee.fullName || 'پرسنل')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-');
  const code = (payroll.employee.personnelCode || payroll.employee.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const monthName = getMonthName(payroll.attendance.month).replace(/\s+/g, '-');
  return `فیش-حقوقی-${safeName}-${code}-${monthName}-${payroll.attendance.year}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1] || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function triggerBrowserDownload(blobUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('خطا در آماده‌سازی داده فایل خروجی.'));
      reader.readAsDataURL(blob);
    });
  }
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(ab).toString('base64');
}

function isMobileOrCapacitorEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const win = window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  if (win.Capacitor && typeof win.Capacitor.isNativePlatform === 'function' && win.Capacitor.isNativePlatform()) {
    return true;
  }
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

interface NativeSaveDialogResponse {
  status: 'saved' | 'cancelled' | 'error';
  savedPath?: string;
  fileName?: string;
  error?: string;
}

interface NasimAndroidBridgeInterface {
  getInstalledPackageInfoJson?: () => string;
  saveBase64FileToDownloads?: (
    base64Data: string,
    fileName: string,
    mimeType: string,
    openOrShareAfterSave: boolean
  ) => string;
  printHtmlDocument?: (htmlContent: string, jobTitle: string) => boolean;
}

/**
 * ذخیره مستقیم و متناسب با معماری محیط اجرا:
 * ۰. اپلیکیشن بومی اندروید (APK): ذخیره مستقیم در پوشه عمومی دانلودهای گوشی (`Download/NasimPayroll`) از طریق پل بومی `NasimAndroidBridge.saveBase64FileToDownloads` + نمایش مسیر دقیق و باز کردن پنجره اشتراک‌گذاری/مشاهده فایل
 * ۱. دسکتاپ ویندوز Tauri 2: باز کردن پنجره استاندارد Save File ویندوز از طریق فرمان امن Rust (`save_payslip_file`)
 * ۲. دسکتاپ ویندوز Electron: باز کردن پنجره استاندارد Save File ویندوز از طریق IPC (`nasimElectronAPI.savePayslipFile`)
 * ۳. مرورگر موبایل (Android / iOS Web): اشتراک‌گذاری یا دانلود مستقیم با Share Sheet استاندارد سیستم‌عامل
 * ۴. نسخه HTML مستقل و مرورگر دسکتاپ: استفاده از `window.showSaveFilePicker` در صورت پشتیبانی مرورگر، و در غیر این صورت دانلود مستقیم مرورگر
 */
export async function saveExportedFileCrossPlatform(params: {
  blob: Blob;
  blobUrl: string;
  defaultFileName: string;
  format: 'pdf' | 'html' | 'png' | 'csv' | 'json';
  mimeType: string;
}): Promise<{ status: PayslipSaveStatus; fileName: string; savedPath?: string }> {
  const { blob, blobUrl, defaultFileName, format, mimeType } = params;
  const win = (typeof window !== 'undefined' ? window : {}) as Window & {
    NasimAndroidBridge?: NasimAndroidBridgeInterface;
    electronAPI?: {
      savePayslipFile?: (payload: {
        defaultFileName: string;
        format: string;
        base64Data: string;
      }) => Promise<NativeSaveDialogResponse>;
    };
    nasimElectronAPI?: {
      isElectron?: boolean;
      savePayslipFile?: (payload: {
        defaultFileName: string;
        format: string;
        base64Data: string;
      }) => Promise<NativeSaveDialogResponse>;
    };
    __TAURI__?: {
      core?: {
        invoke?: <T = NativeSaveDialogResponse>(
          cmd: string,
          args?: Record<string, unknown>
        ) => Promise<T>;
      };
    };
    __TAURI_INTERNALS__?: {
      invoke?: <T = NativeSaveDialogResponse>(
        cmd: string,
        args?: Record<string, unknown>
      ) => Promise<T>;
    };
    showSaveFilePicker?: (options?: unknown) => Promise<{
      name?: string;
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  // ۰. بررسی پل بومی اندروید (APK نصب‌شده روی گوشی) — ذخیره واقعی در پوشه Download/NasimPayroll + نمایش مسیر و Share Sheet
  if (
    win.NasimAndroidBridge &&
    typeof win.NasimAndroidBridge.saveBase64FileToDownloads === 'function'
  ) {
    const base64Data = await blobToBase64(blob);
    const rawRes = win.NasimAndroidBridge.saveBase64FileToDownloads(
      base64Data,
      defaultFileName,
      mimeType,
      true
    );
    let parsed: NativeSaveDialogResponse = { status: 'saved' };
    try {
      parsed = JSON.parse(rawRes || '{}') as NativeSaveDialogResponse;
    } catch {
      parsed = { status: 'saved' };
    }
    if (parsed.status === 'error') {
      throw new Error(parsed.error || 'خطا در ذخیره فایل در پوشه دانلودهای گوشی.');
    }
    return {
      status: 'saved',
      fileName: parsed.fileName || defaultFileName,
      savedPath:
        parsed.savedPath || `پوشه دانلودهای گوشی (Download/NasimPayroll/${defaultFileName})`,
    };
  }

  // ۱. بررسی محیط دسکتاپ Tauri 2 (پشتیبانی از فرمان جدید save_payslip_file و سازگاری عقب‌رو با save_export_file)
  const tauriInvoke = win.__TAURI__?.core?.invoke || win.__TAURI_INTERNALS__?.invoke;
  if (typeof tauriInvoke === 'function') {
    const base64Data = await blobToBase64(blob);
    try {
      const res = await tauriInvoke<NativeSaveDialogResponse>('save_payslip_file', {
        defaultFileName,
        format,
        base64Data,
      });
      if (res?.status === 'cancelled') {
        return { status: 'cancelled', fileName: defaultFileName };
      }
      if (res?.status === 'error') {
        throw new Error(res.error || 'خطا در ذخیره فایل در مسیر انتخاب‌شده.');
      }
      return {
        status: 'saved',
        fileName: res?.fileName || defaultFileName,
        savedPath: res?.savedPath,
      };
    } catch (primaryErr) {
      const errText =
        typeof primaryErr === 'string'
          ? primaryErr
          : primaryErr instanceof Error
          ? primaryErr.message
          : String(primaryErr || '');
      const isMissingCommand = /not found|unknown command|command .* not found/i.test(errText);
      if (!isMissingCommand) {
        throw new Error(errText || 'خطا در ذخیره فایل در مسیر انتخاب‌شده.');
      }
      // سازگاری عقب‌رو با بیلدهای قدیمی‌تر Tauri که فرمان save_export_file دارند
      const legacySaved = await tauriInvoke<boolean>('save_export_file', {
        defaultFilename: defaultFileName,
        base64Data,
        extension: format,
      });
      if (!legacySaved) {
        return { status: 'cancelled', fileName: defaultFileName };
      }
      return {
        status: 'saved',
        fileName: defaultFileName,
      };
    }
  }

  // ۲. بررسی محیط دسکتاپ Electron (هر دو نام bridge: electronAPI و nasimElectronAPI)
  const electronBridge = win.electronAPI || win.nasimElectronAPI;
  if (electronBridge && typeof electronBridge.savePayslipFile === 'function') {
    const base64Data = await blobToBase64(blob);
    const res = await electronBridge.savePayslipFile({
      defaultFileName,
      format,
      base64Data,
    });
    if (res?.status === 'cancelled') {
      return { status: 'cancelled', fileName: defaultFileName };
    }
    if (res?.status === 'error') {
      throw new Error(res.error || 'خطا در ذخیره فایل در مسیر انتخاب‌شده.');
    }
    return {
      status: 'saved',
      fileName: res?.fileName || defaultFileName,
      savedPath: res?.savedPath,
    };
  }

  // ۳. بررسی محیط مرورگر موبایل (Android و iOS) — اشتراک‌گذاری یا ذخیره مستقیم با Share Sheet استاندارد سیستم‌عامل
  if (isMobileOrCapacitorEnvironment()) {
    try {
      const file = new File([blob], defaultFileName, { type: mimeType });
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: defaultFileName,
          text: `حقوق و دستمزد نسیم — ${defaultFileName}`,
          files: [file],
        });
        return {
          status: 'saved',
          fileName: defaultFileName,
          savedPath: 'اشتراک‌گذاری / ذخیره از طریق منوی گوشی',
        };
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { status: 'cancelled', fileName: defaultFileName };
      }
    }
    triggerBrowserDownload(blobUrl, defaultFileName);
    return {
      status: 'saved',
      fileName: defaultFileName,
      savedPath: 'پوشه دانلودها (Downloads)',
    };
  }

  // ۴. محیط مرورگر دسکتاپ و نسخه HTML مستقل: استفاده از File System Access API (Save As Dialog) در صورت پشتیبانی
  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const acceptMap: Record<'pdf' | 'html' | 'png' | 'csv' | 'json', Record<string, string[]>> = {
        pdf: { 'application/pdf': ['.pdf'] },
        html: { 'text/html': ['.html', '.htm'] },
        png: { 'image/png': ['.png'] },
        csv: { 'text/csv': ['.csv'] },
        json: { 'application/json': ['.json'] },
      };
      const descriptionMap: Record<'pdf' | 'html' | 'png' | 'csv' | 'json', string> = {
        pdf: 'فایل PDF فیش حقوقی',
        html: 'فایل HTML فیش حقوقی',
        png: 'تصویر PNG فیش حقوقی',
        csv: 'فایل اکسل / CSV گزارش',
        json: 'فایل پشتیبان پایگاه داده (JSON)',
      };
      const handle = await win.showSaveFilePicker({
        suggestedName: defaultFileName,
        types: [
          {
            description: descriptionMap[format],
            accept: acceptMap[format],
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        status: 'saved',
        fileName: handle.name || defaultFileName,
        savedPath: handle.name || defaultFileName,
      };
    } catch (err) {
      const errName = (err as Error)?.name;
      if (errName === 'AbortError') {
        return { status: 'cancelled', fileName: defaultFileName };
      }
      // اگر مرورگر داخل iframe یا پروتکل file:// اجازه showSaveFilePicker نداد، به دانلود استاندارد مرورگر برگرد
    }
  }

  // ۵. دانلود استاندارد مرورگر (Fallback مطمئن)
  triggerBrowserDownload(blobUrl, defaultFileName);
  return { status: 'saved', fileName: defaultFileName, savedPath: 'پوشه دانلودها (Downloads)' };
}

/**
 * ذخیره چندسکویی فایل‌های متنی/داده (مانند فایل پشتیبان JSON و خروجی اکسل CSV گزارش‌ها)
 * در اندروید فایل را واقعاً در پوشه Download/NasimPayroll ذخیره کرده و مسیر دقیق آن را برمی‌گرداند.
 */
export async function downloadDataFileCrossPlatform(params: {
  content: string;
  defaultFileName: string;
  format: 'csv' | 'json';
  mimeType: string;
}): Promise<{ status: PayslipSaveStatus; fileName: string; savedPath?: string }> {
  const blob = new Blob([params.content], { type: params.mimeType });
  const blobUrl = URL.createObjectURL(blob);
  try {
    return await saveExportedFileCrossPlatform({
      blob,
      blobUrl,
      defaultFileName: params.defaultFileName,
      format: params.format,
      mimeType: params.mimeType.split(';')[0] || params.mimeType,
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
  }
}

/**
 * اشتراک‌گذاری یا ذخیره مستقیم فایل در دستگاه (به‌ویژه در موبایل از طریق Web Share API)
 */
export async function shareOrOpenExportedPayslip(result: PayslipExportResult): Promise<boolean> {
  try {
    const file = new File([result.blob], result.fileName, { type: result.mimeType });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
      await nav.share({
        title: result.fileName,
        text: `فیش حقوقی — ${result.fileName}`,
        files: [file],
      });
      return true;
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return true;
    }
  }
  triggerBrowserDownload(result.blobUrl, result.fileName);
  return false;
}

export const DESKTOP_PAYSLIP_CSS = `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #f1f5f9;
    color: #0f172a;
    font-family: 'Vazirmatn', Tahoma, 'Segoe UI', system-ui, sans-serif;
    direction: rtl;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .standalone-toolbar {
    max-width: 1120px;
    margin: 14px auto 0;
    padding: 10px 16px;
    background: #163B6D;
    color: #fff;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 700;
    direction: rtl;
  }
  .standalone-toolbar button {
    background: #fff;
    color: #163B6D;
    border: none;
    border-radius: 8px;
    padding: 6px 14px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
  }
  .payslip-page-wrap {
    max-width: 1120px;
    margin: 14px auto 24px;
    padding: 0 8px;
    direction: rtl;
  }
  .payslip-sheet {
    width: 100%;
    background: #ffffff;
    color: #0f172a;
    border: 2px solid #cbd5e1;
    border-radius: 14px;
    overflow: hidden;
    direction: rtl;
    text-align: right;
    font-family: 'Vazirmatn', Tahoma, 'Segoe UI', system-ui, sans-serif;
  }
  .sheet-inner {
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    direction: rtl;
  }
  .c-num { font-variant-numeric: tabular-nums; }
  .c-center { text-align: center; }
  .c-right { text-align: right; }
  .c-bold { font-weight: 700; }
  .c-navy { color: #163B6D; }
  .c-rose { color: #be123c; }
  .c-green { color: #047857; }
  .c-muted { color: #64748b; }

  .header-grid {
    display: grid;
    grid-template-columns: 1fr 1.2fr 1fr;
    align-items: center;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 2px solid #cbd5e1;
    direction: rtl;
  }
  .header-meta {
    font-size: 11px;
    display: flex;
    flex-direction: column;
    gap: 5px;
    text-align: right;
  }
  .header-meta .lbl { color: #64748b; font-weight: 600; }
  .badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 5px;
    font-size: 10px;
    font-weight: 800;
  }
  .badge-final { background: #d1fae5; color: #065f46; }
  .badge-draft { background: #fef3c7; color: #92400e; }
  .header-center { text-align: center; }
  .header-kicker { font-size: 10.5px; font-weight: 700; color: #163B6D; }
  .header-title { margin: 2px 0; font-size: 18px; font-weight: 800; color: #102C54; }
  .header-sub { font-size: 11px; color: #475569; }
  .header-code { font-size: 10.5px; color: #64748b; margin-top: 2px; }
  .header-logo { display: flex; justify-content: flex-end; }
  .logo-box {
    height: 78px;
    max-width: 185px;
    padding: 5px 10px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
  }
  .logo-box img { max-height: 68px; max-width: 170px; object-fit: contain; }
  .logo-fallback {
    height: 54px;
    padding: 0 14px;
    border: 1px dashed #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    display: flex;
    align-items: center;
    font-size: 11px;
    font-weight: 700;
    color: #475569;
  }

  .info-box {
    border-radius: 10px;
    padding: 10px 12px;
    font-size: 11px;
    direction: rtl;
  }
  .box-neutral { border: 1px solid #cbd5e1; background: #f8fafc; }
  .box-blue { border: 1px solid #c6daf2; background: #eff5fc; }
  .box-title, .box-title-row {
    font-size: 11.5px;
    font-weight: 800;
    color: #102C54;
    padding-bottom: 6px;
    margin-bottom: 8px;
    border-bottom: 1px solid #dbe4f0;
  }
  .box-title-row { display: flex; align-items: center; justify-content: space-between; }
  .f-lbl { display: block; font-size: 10px; color: #64748b; margin-bottom: 1px; }
  .grid-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; direction: rtl; }
  .contract-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; direction: rtl; }
  .span-2 { grid-column: span 2; }
  .span-3 { grid-column: span 3; }

  /* چیدمان متقارن دو ستونی (۷ واحد سمت راست + ۵ واحد سمت چپ) برای هر دو ردیف جداول */
  .tables-row, .bottom-row {
    display: flex;
    flex-direction: row;
    direction: rtl;
    gap: 12px;
    align-items: flex-start;
    width: 100%;
  }
  .col-7 {
    width: calc(58.3333% - 6px);
    flex: 0 0 calc(58.3333% - 6px);
    min-width: 0;
  }
  .col-5 {
    width: calc(41.6667% - 6px);
    flex: 0 0 calc(41.6667% - 6px);
    min-width: 0;
  }
  .table-card {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    overflow: hidden;
    direction: rtl;
  }
  .table-head-bar {
    background: #133863;
    color: #ffffff;
    text-align: center;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 700;
  }
  .bar-flex {
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-align: right;
  }
  .bar-sub { font-size: 10.5px; font-weight: 500; color: #bae6fd; }
  .data-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    table-layout: fixed;
    direction: rtl;
  }
  .data-table th {
    background: #e6eef8;
    color: #1e293b;
    font-weight: 700;
    padding: 6px 6px;
    border-bottom: 1px solid #cbd5e1;
    border-left: 1px solid #cbd5e1;
    text-align: center;
  }
  .data-table th:last-child, .data-table td:last-child { border-left: none; }
  .data-table td {
    padding: 5.5px 6px;
    border-bottom: 1px solid #e2e8f0;
    border-left: 1px solid #cbd5e1;
    vertical-align: middle;
    word-break: break-word;
  }
  .data-table tr:last-child td { border-bottom: none; }
  .c-calc {
    line-height: 1.45;
  }
  .calc-base-line {
    display: block;
    font-size: 10.8px;
    font-weight: 700;
    color: #0f172a;
  }
  .calc-coeff-line {
    display: block;
    font-size: 9.8px;
    font-weight: 600;
    color: #4338ca;
    margin-top: 1px;
  }
  .total-row td {
    background: #d5e3f5;
    font-weight: 800;
    color: #0f172a;
    border-top: 1px solid #cbd5e1;
    padding: 7px;
  }

  .work-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 1px;
    background: #e2e8f0;
    font-size: 10.8px;
    direction: rtl;
  }
  .work-grid > div {
    background: #ffffff;
    padding: 7px 8px;
  }

  .summary-table .s-lbl {
    background: #f8fafc;
    text-align: right;
    font-weight: 600;
    width: 62%;
  }
  .summary-table .net-row td { background: #ecfdf5; padding: 8px 7px; }
  .summary-table .net-val { font-size: 13px; font-weight: 800; color: #102C54; }
  .words-box {
    background: #d5e3f5;
    padding: 7px 10px;
    text-align: center;
    border-top: 1px solid #cbd5e1;
  }
  .words-lbl { font-size: 9.5px; color: #334155; font-weight: 600; }
  .words-val { font-size: 11px; font-weight: 800; color: #102C54; margin-top: 2px; }

  .footer-section {
    padding-top: 10px;
    border-top: 2px solid #cbd5e1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    direction: rtl;
  }
  .notes-box {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 9px 12px;
  }
  .notes-title { font-size: 11.5px; font-weight: 800; color: #102C54; margin-bottom: 5px; }
  .notes-list {
    margin: 0;
    padding-right: 18px;
    font-size: 10.5px;
    line-height: 1.75;
    color: #334155;
  }
  .notes-list .note-manual { font-weight: 700; color: #0f172a; }

  .sig-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    align-items: end;
    padding-top: 6px;
    direction: rtl;
  }
  .sig-slot { display: flex; flex-direction: column; justify-content: flex-end; }
  .sig-slot-right { align-items: flex-start; }
  .sig-slot-center { align-items: center; }
  .sig-slot-left { align-items: flex-end; }
  .sig-block {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    min-height: 70px;
    padding: 4px 8px;
  }
  .sig-imgs { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 4px; }
  .sig-title { font-size: 11px; font-weight: 800; color: #0f172a; }
  .sig-sub { font-size: 9.5px; color: #64748b; }

  .bottom-accent {
    height: 10px;
    width: 100%;
    background: linear-gradient(to left, #102C54, #1D4ED8, #38BDF8);
  }

  .table-card, .info-box, .notes-box, .sig-grid, .header-grid {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  /* بهینه‌سازی اختصاصی چیدمان A4 عمودی (Portrait — عرض ۲۱۰ میلی‌متر / ۷۹۴ پیکسل) */
  .payslip-page-wrap.orientation-portrait {
    max-width: 794px;
  }
  .standalone-toolbar.orientation-portrait {
    max-width: 794px;
  }
  .payslip-sheet.orientation-portrait {
    width: 794px !important;
    max-width: 100%;
  }
  .payslip-sheet.orientation-portrait .sheet-inner {
    padding: 14px 16px;
    gap: 9px;
  }
  .payslip-sheet.orientation-portrait .header-grid {
    grid-template-columns: 1fr 1.35fr 0.9fr;
    gap: 8px;
    padding-bottom: 9px;
  }
  .payslip-sheet.orientation-portrait .header-title {
    font-size: 15.5px;
  }
  .payslip-sheet.orientation-portrait .header-meta {
    font-size: 10.2px;
    gap: 3px;
  }
  .payslip-sheet.orientation-portrait .info-box {
    padding: 8px 10px;
    font-size: 10.2px;
  }
  .payslip-sheet.orientation-portrait .box-title,
  .payslip-sheet.orientation-portrait .box-title-row {
    font-size: 10.8px;
    padding-bottom: 4px;
    margin-bottom: 6px;
  }
  .payslip-sheet.orientation-portrait .grid-5 {
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .payslip-sheet.orientation-portrait .contract-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
  }
  .payslip-sheet.orientation-portrait .tables-row,
  .payslip-sheet.orientation-portrait .bottom-row {
    flex-direction: column !important;
    gap: 9px !important;
  }
  .payslip-sheet.orientation-portrait .col-7,
  .payslip-sheet.orientation-portrait .col-5 {
    width: 100% !important;
    flex: 1 1 100% !important;
  }
  .payslip-sheet.orientation-portrait .table-head-bar {
    padding: 5px 10px;
    font-size: 11px;
  }
  .payslip-sheet.orientation-portrait .data-table {
    font-size: 10.2px;
  }
  .payslip-sheet.orientation-portrait .data-table th {
    padding: 5px 5px;
    font-size: 10px;
  }
  .payslip-sheet.orientation-portrait .data-table td {
    padding: 4.5px 5px;
    overflow-wrap: anywhere;
  }
  .payslip-sheet.orientation-portrait .calc-base-line {
    font-size: 10px;
  }
  .payslip-sheet.orientation-portrait .calc-coeff-line {
    font-size: 9.2px;
  }
  .payslip-sheet.orientation-portrait .total-row td {
    padding: 6px;
  }
  .payslip-sheet.orientation-portrait .work-grid {
    grid-template-columns: repeat(4, 1fr);
    font-size: 10px;
  }
  .payslip-sheet.orientation-portrait .work-grid > div {
    padding: 5.5px 6px;
  }
  .payslip-sheet.orientation-portrait .summary-table .net-val {
    font-size: 12px;
  }
  .payslip-sheet.orientation-portrait .notes-box {
    padding: 7px 10px;
  }
  .payslip-sheet.orientation-portrait .notes-list {
    font-size: 9.8px;
    line-height: 1.65;
  }
  .payslip-sheet.orientation-portrait .sig-block {
    min-height: 60px;
    padding: 3px 6px;
  }
  .payslip-sheet.orientation-portrait .sig-title {
    font-size: 10.2px;
  }

  @media print {
    html, body { background: #ffffff !important; }
    .standalone-toolbar { display: none !important; }
    .payslip-page-wrap,
    .payslip-page-wrap.orientation-portrait { max-width: none !important; width: 100% !important; margin: 0 !important; padding: 0 !important; }
    .payslip-sheet,
    .payslip-sheet.orientation-portrait { width: 100% !important; max-width: 100% !important; border: 1px solid #cbd5e1; border-radius: 6px; }
  }
`;

export function buildOrientationPageCss(orientation: PayslipPageOrientation): string {
  return orientation === 'portrait'
    ? `@media print { @page { size: A4 portrait; margin: 7mm; } }`
    : `@media print { @page { size: A4 landscape; margin: 7mm; } }`;
}

/**
 * تولید HTML کامل و مستقل فیش حقوقی با پشتیبانی خودکار از A4 عمودی (Portrait) و A4 افقی (Landscape)
 * کاملاً مستقل از اندازه صفحه نمایش (حتی در موبایل خروجی دقیقاً متناسب با صفحه A4 انتخاب‌شده تنظیم می‌شود)
 */
export function buildStandalonePayslipBodyHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): string {
  const { employee, workshop, attendance, contract } = payroll;
  const splitName = splitPersianFullName(employee);

  const resolvedLogoDataUrl = payroll.isFinalized
    ? payroll.workshopLogoSnapshot
    : payroll.workshopLogoSnapshot ?? workshop.logoDataUrl;

  const resolvedStampConfig = payroll.isFinalized
    ? payroll.stampAndSignatureSnapshot
    : payroll.stampAndSignatureSnapshot ?? workshop.stampAndSignature;

  const hasStampVisual = Boolean(
    resolvedStampConfig?.showStampAndSignature &&
      (resolvedStampConfig.combinedImageDataUrl ||
        resolvedStampConfig.stampImageDataUrl ||
        resolvedStampConfig.signatureImageDataUrl)
  );

  const employerAlignment: PayslipStampAlignment =
    resolvedStampConfig?.employerAlignment ?? 'right';
  const workerAlignment: PayslipStampAlignment =
    resolvedStampConfig?.workerAlignment ?? 'left';

  const employmentLabel =
    employee.employmentType === 'official'
      ? 'رسمی'
      : employee.employmentType === 'contractual'
      ? 'قراردادی'
      : employee.employmentType === 'project'
      ? 'پیمانی'
      : 'ساعتی';

  const contractTypeLabel =
    contract?.contractType === 'hourly' || contract?.payBasis === 'hourly'
      ? 'ساعتی'
      : contract?.contractType === 'part_time'
      ? 'پاره‌وقت'
      : contract?.contractType === 'daily'
      ? 'روزمزد'
      : 'تمام‌وقت';

  const contractMethodLabel =
    contract?.method === 'custom_employer' ? 'اختصاصی کارفرما' : 'مطابق قانون کار';

  const statusBadgeText = payroll.isFinalized
    ? 'قطعی و نهایی‌شده'
    : hasExplicitAttendance
    ? 'ثبت موقت (قابل ویرایش)'
    : 'پیش‌نویس محاسباتی';

  const statusBadgeClass = payroll.isFinalized ? 'badge-final' : 'badge-draft';

  const insuranceTotal = payroll.workerInsurance + (payroll.insuranceCompletion?.deduction || 0);
  const insuranceAndTax = insuranceTotal + payroll.incomeTax;
  const otherDeductionsTotal =
    payroll.undertimeAndAbsenceDeduction + (attendance.otherDeductions || 0);
  const facilityAndAdvanceDeductionsTotal = payroll.loanDeduction + payroll.advanceDeduction;

  const facilityRows = [
    ...(payroll.facilityDeductions || []).map((fd) => ({
      typeLabel: fd.facilityType === 'advance' ? 'مساعده' : 'قسط وام',
      title: fd.loanTitle,
      scheduledAmount: fd.scheduledAmount ?? fd.amount,
      deductedAmount: fd.amount,
      remainingBalance: fd.remainingBalanceAfterDeduction ?? 0,
    })),
    ...(attendance.advancePayment > 0
      ? [
          {
            typeLabel: 'مساعده موردی',
            title: 'مساعده ثبت‌شده در فرم کارکرد دوره',
            scheduledAmount: attendance.advancePayment,
            deductedAmount: attendance.advancePayment,
            remainingBalance: 0,
          },
        ]
      : []),
  ];

  const totalDeficitHours = Number(
    (
      payroll.employerCausedDeficitHours +
      payroll.approvedDeficitHours +
      payroll.deductibleDeficitHours +
      payroll.unapprovedDeficitHours
    ).toFixed(2)
  );

  const period = contractPeriod(payroll);
  const unifiedNotes = payrollFooterNotes(payroll);

  const earningsRowsHtml = payroll.earnings
    .map((item, idx) => {
      const coeffText = earningCoefficient(item.coefficientLabel);
      return `
        <tr>
          <td class="c-center c-num">${escapeHtml(toPersianDigits(idx + 1))}</td>
          <td class="c-right c-bold">${escapeHtml(item.title)}</td>
          <td class="c-right c-calc">
            <div class="calc-base-line">مبلغ مبنا: <span class="c-num">${escapeHtml(formatToman(item.baseAmount))}</span></div>
            <div class="calc-coeff-line">(${escapeHtml(coeffText)})</div>
          </td>
          <td class="c-center c-num c-bold">${escapeHtml(formatToman(item.amount))}</td>
        </tr>`;
    })
    .join('');

  const deductionsRowsHtml =
    payroll.deductions.length > 0
      ? payroll.deductions
          .map(
            (ded, idx) => `
          <tr>
            <td class="c-center c-num">${escapeHtml(toPersianDigits(idx + 1))}</td>
            <td class="c-right">${escapeHtml(ded.title)}</td>
            <td class="c-center c-num c-rose">${escapeHtml(formatToman(ded.amount))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" class="c-center c-muted" style="padding:12px;">کسوری برای این دوره ثبت نشده است</td></tr>`;

  const facilityRowsHtml =
    facilityRows.length > 0
      ? facilityRows
          .map(
            (row, idx) => `
          <tr>
            <td class="c-center c-num">${escapeHtml(toPersianDigits(idx + 1))}</td>
            <td class="c-center c-navy c-bold">${escapeHtml(row.typeLabel)}</td>
            <td class="c-right">${escapeHtml(row.title)}</td>
            <td class="c-center c-num">${escapeHtml(formatToman(row.scheduledAmount))}</td>
            <td class="c-center c-num c-rose c-bold">${escapeHtml(formatToman(row.deductedAmount))}</td>
            <td class="c-center c-num c-bold">${escapeHtml(formatToman(row.remainingBalance))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="6" class="c-center c-muted" style="padding:10px;">موردی برای این دوره ثبت نشده است</td></tr>`;

  const notesItemsHtml = [
    ...unifiedNotes.autoAndSyncedLines.map((line) => `<li>${escapeHtml(line)}</li>`),
    ...unifiedNotes.manualExtraLines.map(
      (line) => `<li class="note-manual">${escapeHtml(line)}</li>`
    ),
  ].join('');

  const renderEmployerSig = () => {
    let imgHtml = '';
    if (hasStampVisual && resolvedStampConfig) {
      if (resolvedStampConfig.combinedImageDataUrl) {
        imgHtml = `<div class="sig-imgs"><img src="${resolvedStampConfig.combinedImageDataUrl}" alt="مهر و امضا" style="max-height:72px;max-width:170px;object-fit:contain;" /></div>`;
      } else {
        const parts: string[] = [];
        if (resolvedStampConfig.stampImageDataUrl) {
          parts.push(
            `<img src="${resolvedStampConfig.stampImageDataUrl}" alt="مهر کارگاه" style="max-height:60px;max-width:95px;object-fit:contain;" />`
          );
        }
        if (resolvedStampConfig.signatureImageDataUrl) {
          parts.push(
            `<img src="${resolvedStampConfig.signatureImageDataUrl}" alt="امضای کارفرما" style="max-height:60px;max-width:105px;object-fit:contain;" />`
          );
        }
        if (parts.length > 0) {
          imgHtml = `<div class="sig-imgs">${parts.join('')}</div>`;
        }
      }
    }
    return `
      <div class="sig-block">
        ${imgHtml}
        <div class="sig-title">مهر و امضای کارفرما (${escapeHtml(workshop.name)})</div>
        <div class="sig-sub">تأیید واحد مالی و منابع انسانی</div>
      </div>`;
  };

  const renderWorkerSig = () => `
    <div class="sig-block">
      <div style="height:36px;"></div>
      <div class="sig-title">امضا و تأیید کارگر (${escapeHtml(employee.fullName)})</div>
      <div class="sig-sub">گواهی رؤیت و دریافت فیش حقوقی</div>
    </div>`;

  const sigSlotsHtml = (['right', 'center', 'left'] as PayslipStampAlignment[])
    .map((slot) => {
      const alignClass =
        slot === 'right' ? 'sig-slot-right' : slot === 'left' ? 'sig-slot-left' : 'sig-slot-center';
      return `<div class="sig-slot ${alignClass}">
        ${employerAlignment === slot ? renderEmployerSig() : ''}
        ${workerAlignment === slot ? renderWorkerSig() : ''}
      </div>`;
    })
    .join('');

  const logoAlignment: PayslipStampAlignment =
    resolvedStampConfig?.logoAlignment ?? 'left';

  const logoScalePercent = Math.min(
    180,
    Math.max(60, Math.round(resolvedStampConfig?.logoScalePercent ?? 100))
  );
  const scaleFactor = logoScalePercent / 100;
  const boxH = Math.round(78 * scaleFactor);
  const boxMaxW = Math.round(185 * scaleFactor);
  const imgMaxH = Math.round(68 * scaleFactor);
  const imgMaxW = Math.round(170 * scaleFactor);

  const logoBoxHtml = resolvedLogoDataUrl
    ? `<div class="logo-box" style="height:${boxH}px;max-width:${boxMaxW}px;"><img src="${resolvedLogoDataUrl}" alt="${escapeHtml(workshop.name)}" style="max-height:${imgMaxH}px;max-width:${imgMaxW}px;width:auto;height:auto;object-fit:contain;" /></div>`
    : '';

  const metaBlockHtml = `
    <div class="header-meta">
      <div><span class="lbl">شماره فیش:</span> <strong class="c-num">${escapeHtml(toPersianDigits(payroll.payslipNumber))}</strong></div>
      <div><span class="lbl">تاریخ صدور فیش:</span> <strong class="c-num c-navy">${escapeHtml(toPersianDigits(payroll.issueDate))}</strong></div>
      <div><span class="lbl">وضعیت فیش:</span> <span class="badge ${statusBadgeClass}">${escapeHtml(statusBadgeText)}</span></div>
    </div>`;

  const centerTitleBlockHtml = `
    <div class="header-center">
      ${logoAlignment === 'center' && logoBoxHtml ? `<div style="display:flex;justify-content:center;margin-bottom:6px;">${logoBoxHtml}</div>` : ''}
      <div class="header-kicker">صورت‌حساب و فیش حقوق و دستمزد ماهانه</div>
      <h1 class="header-title">${escapeHtml(workshop.name)}</h1>
      <div class="header-sub">${escapeHtml(workshop.departmentSubtitle || 'مدیریت منابع انسانی و امور کارکنان')}</div>
      <div class="header-code c-num">کد کارگاهی بیمه: ${escapeHtml(toPersianDigits(workshop.socialSecurityCode))}</div>
    </div>`;

  let rightSlotHtml = metaBlockHtml;
  let leftSlotHtml = '';

  if (logoAlignment === 'right') {
    if (logoBoxHtml) {
      rightSlotHtml = `<div style="display:flex;justify-content:flex-start;">${logoBoxHtml}</div>`;
      leftSlotHtml = `<div style="display:flex;justify-content:flex-end;">${metaBlockHtml}</div>`;
    } else {
      rightSlotHtml = metaBlockHtml;
      leftSlotHtml = '<div></div>';
    }
  } else if (logoAlignment === 'center') {
    rightSlotHtml = metaBlockHtml;
    leftSlotHtml = '<div></div>';
  } else {
    // پیش‌فرض: بالا، سمت چپ
    rightSlotHtml = metaBlockHtml;
    leftSlotHtml = logoBoxHtml ? `<div class="header-logo">${logoBoxHtml}</div>` : '<div></div>';
  }

  const sheetWidthPx = orientation === 'portrait' ? 794 : 1120;
  const orientationClass = orientation === 'portrait' ? 'orientation-portrait' : 'orientation-landscape';

  return `
    <div class="payslip-sheet ${orientationClass}" dir="rtl" style="direction:rtl;width:${sheetWidthPx}px;max-width:100%;background:#ffffff;color:#0f172a;">
      <style>${DESKTOP_PAYSLIP_CSS}\n${buildOrientationPageCss(orientation)}</style>
      <div class="sheet-inner">
        <!-- سربرگ با پشتیبانی از محل لوگو (بالا، وسط | بالا، سمت راست | بالا، سمت چپ) -->
        <div class="header-grid">
          ${rightSlotHtml}
          ${centerTitleBlockHtml}
          ${leftSlotHtml}
        </div>

        <!-- ۱. مشخصات فردی و سازمانی پرسنل -->
        <div class="info-box box-neutral">
          <div class="box-title">مشخصات فردی و سازمانی پرسنل</div>
          <div class="grid-5">
            <div><span class="f-lbl">نام:</span><strong>${escapeHtml(splitName.firstName)}</strong></div>
            <div><span class="f-lbl">نام خانوادگی:</span><strong>${escapeHtml(splitName.lastName)}</strong></div>
            <div><span class="f-lbl">سمت شغلی:</span><strong>${escapeHtml(employee.jobTitle)}</strong></div>
            <div><span class="f-lbl">کد ملی:</span><strong class="c-num">${escapeHtml(toPersianDigits(employee.nationalCode))}</strong></div>
            <div><span class="f-lbl">واحد سازمانی:</span><strong>${escapeHtml(employee.department)}</strong></div>
            <div><span class="f-lbl">شماره پرسنلی:</span><strong class="c-num">${escapeHtml(toPersianDigits(employee.personnelCode))}</strong></div>
            <div><span class="f-lbl">تاریخ استخدام:</span><strong class="c-num">${escapeHtml(toPersianDigits(employee.hireDate))}</strong></div>
            <div><span class="f-lbl">نوع استخدام:</span><strong>${escapeHtml(employmentLabel)}</strong></div>
            <div class="span-2"><span class="f-lbl">ماه و سال مربوط به فیش:</span><strong class="c-navy">${escapeHtml(getMonthName(attendance.month))} ${escapeHtml(toPersianDigits(attendance.year))}</strong></div>
          </div>
        </div>

        <!-- ۲. اطلاعات قرارداد معتبر در دوره محاسبه -->
        <div class="info-box box-blue">
          <div class="box-title-row">
            <span>اطلاعات قرارداد معتبر در دوره محاسبه</span>
            <span class="c-num c-navy" style="font-size:10.5px;">نرخ ساعت عادی مبنا: ${escapeHtml(formatToman(payroll.normalHourlyRate))} تومان</span>
          </div>
          <div class="contract-grid">
            <div class="span-2"><span class="f-lbl">عنوان و کد قرارداد:</span><strong class="c-navy">${escapeHtml(contract ? `${contract.title} (${contract.code})` : 'قرارداد استاندارد قانون کار')}</strong></div>
            <div><span class="f-lbl">نوع و روش قرارداد:</span><strong>${escapeHtml(contractTypeLabel)} (${escapeHtml(contractMethodLabel)})</strong></div>
            <div><span class="f-lbl">ساعات هفتگی قرارداد:</span><strong class="c-num">${escapeHtml(toPersianDigits(payroll.weeklyWorkHours))} ساعت</strong></div>
            <div><span class="f-lbl">ساعات روزانه مبنا:</span><strong class="c-num">${escapeHtml(toPersianDigits(payroll.contractDailyWorkHours.toFixed(2)))} ساعت</strong></div>
            <div><span class="f-lbl">ضریب پاره‌وقت / ماهانه:</span><strong class="c-num c-navy">${escapeHtml(toPersianDigits((payroll.partTimeCoefficient * 100).toFixed(2)))}٪ / ${escapeHtml(toPersianDigits((payroll.monthlyWorkCoefficient * 100).toFixed(0)))}٪</strong></div>
            <div><span class="f-lbl">وضعیت نوبت‌کاری:</span><strong>${escapeHtml(getShiftRotationLabel(contract?.shiftRotationType || 'fixed'))}</strong></div>
            <div><span class="f-lbl">شروع قرارداد:</span><strong dir="ltr">${escapeHtml(period.start)}</strong></div>
            <div><span class="f-lbl">پایان قرارداد:</span><strong dir="ltr">${escapeHtml(period.end)}</strong></div>
            <div style="grid-column:span 3"><span class="f-lbl">${insuranceDaysTitle}:</span><strong class="c-navy">${escapeHtml(insuranceDaysText(payroll))}</strong></div>
          </div>
        </div>

        <!-- ۳ و ۴. جدول حقوق و مزایا و جدول کسورات (تنظیم خودکار برای A4 عمودی و افقی) -->
        <div class="tables-row" dir="rtl">
          <div class="table-card col-7">
            <div class="table-head-bar">جدول حقوق و مزایا (مبنا، ضرایب اعمال‌شده و مبلغ نهایی)</div>
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:32px;">ردیف</th>
                  <th class="c-right" style="width:22%;">شرح آیتم حقوقی</th>
                  <th class="c-right" style="width:52%;">مبلغ مبنا و نحوه محاسبه</th>
                  <th style="width:20%;">مبلغ نهایی (تومان)</th>
                </tr>
              </thead>
              <tbody>
                ${earningsRowsHtml}
                <tr class="total-row">
                  <td></td>
                  <td colspan="2" class="c-center">جمع کل حقوق و مزایا (ناخالص)</td>
                  <td class="c-center c-num">${escapeHtml(formatToman(payroll.grossSalary))}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="table-card col-5">
            <div class="table-head-bar">جدول کسورات قانونی و قراردادی</div>
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:32px;">ردیف</th>
                  <th class="c-right">شرح کسور</th>
                  <th style="width:30%;">مبلغ (تومان)</th>
                </tr>
              </thead>
              <tbody>
                ${deductionsRowsHtml}
                <tr class="total-row">
                  <td></td>
                  <td class="c-center">جمع کل کسورات</td>
                  <td class="c-center c-num c-rose">${escapeHtml(formatToman(payroll.totalDeductions))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- ۵. جدول مساعده‌ها و وام‌ها -->
        <div class="table-card">
          <div class="table-head-bar bar-flex">
            <span>جدول مستقل مساعده‌ها و وام‌ها</span>
            <span class="bar-sub c-num">جمع کسرشده در این دوره: ${escapeHtml(formatToman(facilityAndAdvanceDeductionsTotal))} تومان</span>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:38px;">ردیف</th>
                <th style="width:18%;">نوع کسر (مساعده یا قسط وام)</th>
                <th class="c-right">شرح</th>
                <th style="width:18%;">مبلغ بدهی یا قسط (تومان)</th>
                <th style="width:19%;">مبلغ کسرشده از حقوق (تومان)</th>
                <th style="width:18%;">مانده بدهی پس از کسر (تومان)</th>
              </tr>
            </thead>
            <tbody>
              ${facilityRowsHtml}
            </tbody>
          </table>
        </div>

        <!-- ۶ و ۷. جدول مستقل گزارش کارکرد ماهانه و جدول خلاصه پرداخت (تنظیم خودکار برای A4 عمودی و افقی) -->
        <div class="bottom-row" dir="rtl">
          <div class="table-card col-7">
            <div class="table-head-bar">جدول مستقل گزارش کارکرد ماهانه</div>
            <div class="work-grid">
              <div><span class="f-lbl">۱. روزهای دوره محاسبه:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.standardMonthDays))} روز</strong></div>
              <div><span class="f-lbl">۲. تعداد روزهای کارکرد:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.actualWorkDays))} روز (مؤثر: ${escapeHtml(toPersianDigits(payroll.effectivePaidDays))})</strong></div>
              <div><span class="f-lbl">۳. ساعات موظفی ماه:</span><strong class="c-num">${escapeHtml(toPersianDigits(payroll.monthlyDutyHours))} ساعت</strong></div>
              <div><span class="f-lbl">۴. ساعات حضور واقعی:</span><strong class="c-num c-navy">${escapeHtml(toPersianDigits(attendance.actualWorkHours))} ساعت</strong></div>
              <div><span class="f-lbl">۵. ساعات اضافه‌کاری:</span><strong class="c-num c-green">${escapeHtml(toPersianDigits(attendance.overtimeHours))} ساعت</strong></div>
              <div><span class="f-lbl">۶. ساعات کسری کار:</span><strong class="c-num c-rose">${escapeHtml(toPersianDigits(totalDeficitHours))} س (کسر: ${escapeHtml(toPersianDigits(payroll.deductibleDeficitHours))})</strong></div>
              <div><span class="f-lbl">۷. غیبت:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.absenceDays))} روز / ${escapeHtml(toPersianDigits(attendance.absenceHours ?? Number((attendance.absenceDays * payroll.contractDailyWorkHours).toFixed(2))))} س</strong></div>
              <div><span class="f-lbl">۸. مرخصی با حقوق:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.paidLeaveDays))} روز / ${escapeHtml(toPersianDigits(attendance.paidLeaveHours ?? Number((attendance.paidLeaveDays * payroll.contractDailyWorkHours).toFixed(2))))} س</strong></div>
              <div><span class="f-lbl">۹. مرخصی استعلاجی:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.sickLeaveDays))} روز / ${escapeHtml(toPersianDigits(attendance.sickLeaveHours ?? Number((attendance.sickLeaveDays * payroll.contractDailyWorkHours).toFixed(2))))} س</strong></div>
              <div><span class="f-lbl">۱۰. مرخصی بدون حقوق:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.unpaidLeaveDays))} روز / ${escapeHtml(toPersianDigits(attendance.unpaidLeaveHours ?? Number((attendance.unpaidLeaveDays * payroll.contractDailyWorkHours).toFixed(2))))} س</strong></div>
              <div><span class="f-lbl">۱۱. جمعه‌های دوره:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.weeklyPaidFridays ?? 4))} روز</strong></div>
              <div><span class="f-lbl">۱۲. جمعه‌کاری:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.fridayWorkHours))} ساعت</strong></div>
              <div><span class="f-lbl">۱۳. شب‌کاری:</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.nightWorkHours))} ساعت</strong></div>
              <div class="span-3"><span class="f-lbl">۱۴. مأموریت (روز و ساعت):</span><strong class="c-num">${escapeHtml(toPersianDigits(attendance.missionDays))} روز / ${escapeHtml(toPersianDigits(attendance.missionHours))} ساعت</strong></div>
            </div>
          </div>

          <div class="table-card col-5">
            <div class="table-head-bar">خلاصه پرداخت</div>
            <table class="data-table summary-table">
              <tbody>
                <tr><td class="s-lbl">جمع حقوق و مزایا</td><td class="c-center c-num c-bold">${escapeHtml(formatToman(payroll.grossSalary))}</td></tr>
                <tr><td class="s-lbl">${payroll.insuranceCompletion?.deduction ? 'جمع بیمه و مالیات' : 'جمع کسورات قانونی (بیمه و مالیات)'}${payroll.insuranceCompletion?.deduction ? `<br><small>مجموع کسورات بیمه با تکمیل سابقه ${escapeHtml(formatToman(insuranceTotal))} تومان</small>` : ''}</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(insuranceAndTax))}</td></tr>
                <tr><td class="s-lbl">جمع سایر کسورات (کسر کار و غیره)</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(otherDeductionsTotal))}</td></tr>
                <tr><td class="s-lbl">مبلغ مساعده و اقساط کسرشده</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(facilityAndAdvanceDeductionsTotal))}</td></tr>
                <tr class="net-row"><td class="s-lbl c-bold">خالص پرداختی</td><td class="c-center c-num net-val">${escapeHtml(formatToman(payroll.netPayable))}</td></tr>
              </tbody>
            </table>
            <div class="words-box">
              <div class="words-lbl">خالص پرداختی به حروف:</div>
              <div class="words-val">${escapeHtml(payroll.netPayableInWords)}</div>
            </div>
          </div>
        </div>

        <!-- ۸. کادر توضیحات فیش و امضاها -->
        <div class="footer-section">
          <div class="notes-box">
            <div class="notes-title">توضیحات فیش و شرح رویدادهای محاسباتی دوره:</div>
            <ul class="notes-list">${notesItemsHtml || '<li>محاسبات مطابق قوانین جاری و قرارداد معتبر انجام شده است.</li>'}</ul>
          </div>
          <div class="sig-grid">${sigSlotsHtml}</div>
        </div>
      </div>
      <div class="bottom-accent"></div>
    </div>`;
}

export function buildStandalonePayslipHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  includeToolbar = true,
  orientation: PayslipPageOrientation = 'portrait'
): string {
  const orientationLabel = orientation === 'portrait' ? 'A4 عمودی' : 'A4 افقی';
  const orientationClass = orientation === 'portrait' ? 'orientation-portrait' : 'orientation-landscape';
  const viewportWidth = orientation === 'portrait' ? 840 : 1160;
  const title = `فیش حقوقی ${payroll.employee.fullName} - ${getMonthName(payroll.attendance.month)} ${toPersianDigits(payroll.attendance.year)}`;
  const bodyMarkup = buildStandalonePayslipBodyHtml(payroll, hasExplicitAttendance, orientation);
  const toolbarHtml = includeToolbar
    ? `<div class="standalone-toolbar ${orientationClass}">
        <span>${escapeHtml(title)} (${orientationLabel}) — حقوق و دستمزد نسیم</span>
        <button type="button" onclick="window.print()">چاپ / ذخیره PDF (${orientationLabel})</button>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${viewportWidth}" />
  <title>${escapeHtml(title)}</title>
  <style>${DESKTOP_PAYSLIP_CSS}\n${buildOrientationPageCss(orientation)}</style>
</head>
<body>
  ${toolbarHtml}
  <div class="payslip-page-wrap ${orientationClass}">
    ${bodyMarkup}
  </div>
</body>
</html>`;
}

/**
 * ذخیره فایل HTML مستقل و آفلاین فیش حقوقی (با انتخاب A4 عمودی یا افقی)
 */
export async function downloadPayslipHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): Promise<PayslipExportResult> {
  const html = buildStandalonePayslipHtml(payroll, hasExplicitAttendance, true, orientation);
  const mimeType = 'text/html;charset=utf-8';
  const blob = new Blob(['\uFEFF' + html], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const defaultFileName = `${getPayslipBaseFileName(payroll)}.html`;

  const saveRes = await saveExportedFileCrossPlatform({
    blob,
    blobUrl,
    defaultFileName,
    format: 'html',
    mimeType: 'text/html',
  });

  return {
    fileName: saveRes.fileName,
    format: 'html',
    mimeType: 'text/html',
    blob,
    blobUrl,
    status: saveRes.status,
    savedPath: saveRes.savedPath,
  };
}

/**
 * چاپ مستقیم فیش حقوقی با پشتیبانی کامل از A4 عمودی و A4 افقی (سازگار با Electron، Tauri 2 WebView2، اندروید و مرورگرها)
 */
export function printPayslipDesktopLayout(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): Promise<void> {
  return new Promise((resolve) => {
    const html = buildStandalonePayslipHtml(payroll, hasExplicitAttendance, false, orientation);

    // در اپلیکیشن بومی اندروید (APK)، استفاده از PrintManager سیستم‌عامل اندروید
    const win = (typeof window !== 'undefined' ? window : {}) as Window & {
      NasimAndroidBridge?: NasimAndroidBridgeInterface;
    };
    if (
      win.NasimAndroidBridge &&
      typeof win.NasimAndroidBridge.printHtmlDocument === 'function'
    ) {
      const jobTitle = getPayslipBaseFileName(payroll);
      const printed = win.NasimAndroidBridge.printHtmlDocument(html, jobTitle);
      if (printed) {
        setTimeout(resolve, 400);
        return;
      }
    }

    // حذف iframe چاپ قبلی در صورت وجود
    const prevIframe = document.getElementById('nasim-payslip-print-iframe');
    if (prevIframe && prevIframe.parentNode) {
      prevIframe.parentNode.removeChild(prevIframe);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'nasim-payslip-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = orientation === 'portrait' ? '820px' : '1160px';
    iframe.style.height = orientation === 'portrait' ? '1140px' : '820px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    let resolved = false;
    const finishResolve = () => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    };

    const removeIframeSafely = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
      finishResolve();
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      removeIframeSafely();
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      const win = iframe.contentWindow;
      if (!win) {
        removeIframeSafely();
        window.print();
        return;
      }

      // در WebView2 (Tauri 2) پنجره پیش‌نمایش چاپ به‌صورت غیرهمگام باز می‌شود؛
      // بنابراین iframe نباید بلافاصله حذف شود بلکه پس از رویداد afterprint یا با تأخیر ایمن پاک‌سازی می‌گردد.
      win.addEventListener(
        'afterprint',
        () => {
          setTimeout(removeIframeSafely, 1200);
        },
        { once: true }
      );

      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      } finally {
        // آزاد کردن دکمه چاپ در رابط کاربری پس از باز شدن دیالوگ چاپ
        setTimeout(finishResolve, 500);
        // پاک‌سازی تضمینی پس از ۶۰ ثانیه در صورتی که رویداد afterprint در برخی محیط‌ها صادر نشود
        setTimeout(removeIframeSafely, 60000);
      }
    };

    setTimeout(triggerPrint, 300);
  });
}

const TRANSPARENT_PNG_PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

async function waitForNodeImagesDecoded(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            if (typeof img.decode === 'function') {
              img.decode().then(() => resolve()).catch(() => resolve());
            } else {
              resolve();
            }
            return;
          }
          const timer = window.setTimeout(resolve, 1500);
          const done = () => {
            window.clearTimeout(timer);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        })
    )
  );
}

async function renderNodeToPngResilient(
  targetNode: HTMLElement,
  width: number,
  height: number
): Promise<string> {
  const baseOptions = {
    width,
    height,
    canvasWidth: width * 2,
    canvasHeight: height * 2,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    cacheBust: false,
    style: {
      direction: 'rtl',
      margin: '0',
      width: `${width}px`,
      height: `${height}px`,
      opacity: '1',
    },
  };

  try {
    return await toPng(targetNode, baseOptions);
  } catch {
    try {
      return await toPng(targetNode, {
        ...baseOptions,
        skipFonts: true,
        fontEmbedCSS: '',
      });
    } catch {
      return await toPng(targetNode, {
        ...baseOptions,
        skipFonts: true,
        fontEmbedCSS: '',
        imagePlaceholder: TRANSPARENT_PNG_PLACEHOLDER,
      });
    }
  }
}

/**
 * رندر دقیق فیش حقوقی متناسب با جهت صفحه انتخابی (۷۹۴ پیکسل برای A4 عمودی یا ۱۱۲۰ پیکسل برای A4 افقی) به تصویر PNG باکیفیت
 */
async function renderDesktopPayslipToPngDataUrl(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): Promise<{ dataUrl: string; width: number; height: number }> {
  const renderWidth = orientation === 'portrait' ? 794 : 1120;
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = `${renderWidth}px`;
  host.style.background = '#ffffff';
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.opacity = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.setAttribute('dir', 'rtl');

  host.innerHTML = buildStandalonePayslipBodyHtml(payroll, hasExplicitAttendance, orientation);
  document.body.appendChild(host);

  try {
    await waitForNodeImagesDecoded(host);
    await new Promise((r) => setTimeout(r, 120));
    const targetNode = host.firstElementChild as HTMLElement;
    const width = renderWidth;
    const height = Math.max(620, Math.ceil(targetNode.offsetHeight || targetNode.scrollHeight));
    const dataUrl = await renderNodeToPngResilient(targetNode, width, height);

    return { dataUrl, width, height };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

/**
 * ذخیره تصویر باکیفیت PNG از فیش حقوقی (متناسب با A4 عمودی یا افقی)
 */
export async function downloadPayslipPng(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): Promise<PayslipExportResult> {
  const { dataUrl } = await renderDesktopPayslipToPngDataUrl(
    payroll,
    hasExplicitAttendance,
    orientation
  );
  const defaultFileName = `${getPayslipBaseFileName(payroll)}.png`;
  const mimeType = 'image/png';
  const blob = dataUrlToBlob(dataUrl);
  const blobUrl = URL.createObjectURL(blob);

  const saveRes = await saveExportedFileCrossPlatform({
    blob,
    blobUrl,
    defaultFileName,
    format: 'png',
    mimeType,
  });

  return {
    fileName: saveRes.fileName,
    format: 'png',
    mimeType,
    blob,
    blobUrl,
    dataUrl,
    status: saveRes.status,
    savedPath: saveRes.savedPath,
  };
}

/**
 * تولید و ذخیره فایل PDF واقعی A4 (عمودی یا افقی) از فیش حقوقی با تنظیم خودکار ابعاد و حاشیه
 */
export async function downloadPayslipPdf(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  orientation: PayslipPageOrientation = 'portrait'
): Promise<PayslipExportResult> {
  const { dataUrl, width, height } = await renderDesktopPayslipToPngDataUrl(
    payroll,
    hasExplicitAttendance,
    orientation
  );

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm (portrait) or 297mm (landscape)
  const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm (portrait) or 210mm (landscape)
  const margin = orientation === 'portrait' ? 8 : 7;
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;

  const aspectRatio = width / height;
  let renderW = maxW;
  let renderH = renderW / aspectRatio;

  if (renderH > maxH) {
    renderH = maxH;
    renderW = renderH * aspectRatio;
  }

  const x = (pageWidth - renderW) / 2;
  const y = margin;

  pdf.addImage(dataUrl, 'PNG', x, y, renderW, renderH, undefined, 'FAST');
  const defaultFileName = `${getPayslipBaseFileName(payroll)}.pdf`;
  const mimeType = 'application/pdf';
  const arrayBuffer = pdf.output('arraybuffer');
  const blob = new Blob([arrayBuffer], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);

  const saveRes = await saveExportedFileCrossPlatform({
    blob,
    blobUrl,
    defaultFileName,
    format: 'pdf',
    mimeType,
  });

  return {
    fileName: saveRes.fileName,
    format: 'pdf',
    mimeType,
    blob,
    blobUrl,
    dataUrl,
    status: saveRes.status,
    savedPath: saveRes.savedPath,
  };
}

/**
 * تولید HTML رسمی و مستقل برای چاپ A4 گزارش حقوق و دستمزد (تک‌ماهه یا چندماهه)
 * با استفاده از همان منبع داده جدول گزارش و خروجی Excel (periodReport)
 */
export function buildPayrollPeriodReportHtml(params: {
  periodReport: PeriodReportSummary;
  workshopLabel: string;
  preparationDate?: string;
}): string {
  const { periodReport, workshopLabel } = params;
  const isMultiMonth = periodReport.months.length > 1;

  let prepDate = params.preparationDate;
  if (!prepDate) {
    try {
      prepDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      prepDate = toPersianDigits(`${periodReport.year}/01/01`);
    }
  }

  const {
    grossSalary: totalGross,
    workerInsurance: totalWorkerIns,
    employerAndUnemploymentIns: totalEmployerIns,
    incomeTax: totalTax,
    loansAndAdvances: totalLoansAndAdvances,
    totalDeductions: totalDeductionsSum,
    netPayable: totalNet,
  } = periodReport.totals;

  const rowsHtml = periodReport.rows
    .map((r, index) => {
      const facilityTotal = r.loanDeduction + r.advanceDeduction;
      const statusText = isMultiMonth
        ? `${toPersianDigits(r.finalizedMonthsCount)} از ${toPersianDigits(r.monthsCount)} نهایی`
        : r.finalizedMonthsCount === 1
        ? 'نهایی'
        : r.draftMonthsCount === 1
        ? 'ثبت موقت'
        : 'پیش‌نویس';

      const statusBadgeClass =
        (isMultiMonth && r.finalizedMonthsCount === r.monthsCount) ||
        (!isMultiMonth && r.finalizedMonthsCount === 1)
          ? 'st-final'
          : r.finalizedMonthsCount > 0 || r.draftMonthsCount > 0
          ? 'st-draft'
          : 'st-calc';

      const workColMain = isMultiMonth
        ? `${toPersianDigits(r.totalEffectivePaidDays)} روز (${toPersianDigits(r.monthsCount)} ماه)`
        : `${toPersianDigits(r.totalEffectivePaidDays)} روز (${toPersianDigits(r.weeklyWorkHours)} ساعت)`;

      const workColSub = `${isMultiMonth ? 'میانگین ضریب:' : 'ضریب نهایی:'} ${toPersianDigits(
        (r.averageFinalCoefficient * 100).toFixed(1)
      )}٪`;

      const facilitySub =
        r.loanDeduction > 0 && r.advanceDeduction > 0
          ? `<div class="cell-sub">وام: ${escapeHtml(formatToman(r.loanDeduction))} · مساعده: ${escapeHtml(formatToman(r.advanceDeduction))}</div>`
          : '';

      return `
        <tr>
          <td class="c-center c-num">${escapeHtml(toPersianDigits(index + 1))}</td>
          <td class="c-right">
            <div class="emp-name">${escapeHtml(r.employee.fullName)}</div>
            <div class="cell-sub">${escapeHtml(r.workshop.name)} · کد: ${escapeHtml(toPersianDigits(r.employee.personnelCode))} · ${escapeHtml(r.contractCode)}</div>
          </td>
          <td class="c-center c-num">
            <div class="c-bold">${escapeHtml(workColMain)}</div>
            <div class="cell-sub">${escapeHtml(workColSub)}</div>
          </td>
          <td class="c-center c-num c-bold">${escapeHtml(formatToman(r.grossSalary))}</td>
          <td class="c-center c-num c-rose">${escapeHtml(formatToman(r.workerInsurance))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(r.employerInsurance + r.unemploymentInsurance))}</td>
          <td class="c-center c-num c-rose">${escapeHtml(formatToman(r.incomeTax))}</td>
          <td class="c-center c-num c-rose">
            <div>${escapeHtml(facilityTotal > 0 ? formatToman(facilityTotal) : '۰')}</div>
            ${facilitySub}
          </td>
          <td class="c-center c-num c-rose c-bold">${escapeHtml(formatToman(r.totalDeductions))}</td>
          <td class="c-center c-num c-green c-bold">${escapeHtml(formatToman(r.netPayable))}</td>
          <td class="c-center"><span class="st-badge ${statusBadgeClass}">${escapeHtml(statusText)}</span></td>
        </tr>`;
    })
    .join('');

  const reportTitle = `گزارش حقوق و دستمزد — ${periodReport.periodLabel}`;

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(reportTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    @page {
      size: A4 landscape;
      margin: 8mm;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Vazirmatn', Tahoma, 'Segoe UI', system-ui, sans-serif;
      direction: rtl;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .report-sheet {
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      padding: 4px 2px;
      direction: rtl;
    }
    .report-header {
      border: 2px solid #163B6D;
      border-radius: 12px;
      padding: 12px 18px;
      background: #f8fafc;
      display: grid;
      grid-template-columns: 1fr 1.4fr 1fr;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }
    .hdr-right, .hdr-left {
      font-size: 11px;
      line-height: 1.8;
      color: #334155;
    }
    .hdr-left {
      text-align: left;
    }
    .hdr-center {
      text-align: center;
    }
    .hdr-kicker {
      font-size: 10.5px;
      font-weight: 700;
      color: #163B6D;
    }
    .hdr-title {
      margin: 2px 0 4px;
      font-size: 18px;
      font-weight: 900;
      color: #102C54;
    }
    .hdr-sub {
      font-size: 11.5px;
      font-weight: 700;
      color: #1e293b;
    }
    .summary-cards {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 12px;
      direction: rtl;
    }
    .sum-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 8px 10px;
      background: #ffffff;
    }
    .sum-card-net {
      border-color: #6ee7b7;
      background: #ecfdf5;
    }
    .sum-lbl {
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
    }
    .sum-card-net .sum-lbl {
      color: #065f46;
    }
    .sum-val {
      font-size: 13px;
      font-weight: 900;
      margin-top: 3px;
      font-variant-numeric: tabular-nums;
      color: #0f172a;
    }
    .report-table-wrap {
      border: 1px solid #94a3b8;
      border-radius: 10px;
      overflow: hidden;
    }
    table.report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      direction: rtl;
    }
    table.report-table thead {
      display: table-header-group;
    }
    table.report-table tfoot {
      display: table-row-group;
    }
    table.report-table tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    table.report-table th {
      background: #133863;
      color: #ffffff;
      font-weight: 800;
      padding: 8px 6px;
      border-bottom: 1px solid #0f172a;
      border-left: 1px solid #335c8d;
      text-align: center;
    }
    table.report-table th:last-child,
    table.report-table td:last-child {
      border-left: none;
    }
    table.report-table td {
      padding: 7px 6px;
      border-bottom: 1px solid #cbd5e1;
      border-left: 1px solid #cbd5e1;
      vertical-align: middle;
    }
    table.report-table tbody tr:nth-child(even) td {
      background: #f8fafc;
    }
    table.report-table tr.totals-row td {
      background: #dbeafe !important;
      font-weight: 900;
      font-size: 11px;
      color: #0f172a;
      border-top: 2px solid #163B6D;
      border-bottom: none;
      padding: 8px 6px;
    }
    .c-center { text-align: center; }
    .c-right { text-align: right; }
    .c-num { font-variant-numeric: tabular-nums; }
    .c-bold { font-weight: 800; }
    .c-rose { color: #be123c; font-weight: 700; }
    .c-green { color: #047857; }
    .emp-name { font-weight: 800; color: #0f172a; font-size: 11px; }
    .cell-sub { font-size: 9.5px; color: #64748b; margin-top: 1px; }
    .st-badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 5px;
      font-size: 9.5px;
      font-weight: 800;
      white-space: nowrap;
    }
    .st-final { background: #d1fae5; color: #065f46; }
    .st-draft { background: #e0f2fe; color: #0369a1; }
    .st-calc { background: #f1f5f9; color: #475569; }
    .report-footer {
      margin-top: 14px;
      padding-top: 10px;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="report-sheet" dir="rtl">
    <div class="report-header">
      <div class="hdr-right">
        <div><strong>کارگاه:</strong> ${escapeHtml(workshopLabel)}</div>
        <div><strong>سال مالی و دوره:</strong> ${escapeHtml(periodReport.periodLabel)}</div>
      </div>
      <div class="hdr-center">
        <div class="hdr-kicker">حقوق و دستمزد نسیم</div>
        <h1 class="hdr-title">گزارش حقوق و دستمزد</h1>
        <div class="hdr-sub">لیست تجمیعی حقوق، بیمه، مالیات و خالص پرداختی کارکنان</div>
      </div>
      <div class="hdr-left">
        <div><strong>تاریخ تهیه گزارش:</strong> <span class="c-num">${escapeHtml(toPersianDigits(prepDate))}</span></div>
        <div><strong>تعداد پرسنل در گزارش:</strong> <span class="c-num">${escapeHtml(toPersianDigits(periodReport.rows.length))} نفر</span></div>
      </div>
    </div>

    <div class="summary-cards">
      <div class="sum-card">
        <div class="sum-lbl">جمع ناخالص حقوق</div>
        <div class="sum-val">${escapeHtml(formatToman(totalGross))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">بیمه سهم کارگر (۷٪)</div>
        <div class="sum-val c-rose">${escapeHtml(formatToman(totalWorkerIns))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">بیمه کارفرما + بیکاری</div>
        <div class="sum-val" style="color:#163B6D;">${escapeHtml(formatToman(totalEmployerIns))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">جمع مالیات حقوق</div>
        <div class="sum-val c-rose">${escapeHtml(formatToman(totalTax))} ت</div>
      </div>
      <div class="sum-card sum-card-net">
        <div class="sum-lbl">جمع خالص پرداختی</div>
        <div class="sum-val c-green">${escapeHtml(formatToman(totalNet))} ت</div>
      </div>
    </div>

    <div class="report-table-wrap">
      <table class="report-table">
        <thead>
          <tr>
            <th style="width:32px;">ردیف</th>
            <th class="c-right" style="width:18%;">نام پرسنل و کارگاه</th>
            <th style="width:12%;">${isMultiMonth ? 'جمع کارکرد دوره' : 'ضرایب (پاره‌وقت / ماهانه)'}</th>
            <th style="width:10%;">حقوق ناخالص</th>
            <th style="width:9%;">بیمه کارگر (۷٪)</th>
            <th style="width:9%;">بیمه کارفرما + بیکاری</th>
            <th style="width:8%;">مالیات</th>
            <th style="width:9%;">وام و مساعده</th>
            <th style="width:9%;">جمع کسورات</th>
            <th style="width:10%;">خالص پرداختی</th>
            <th style="width:7%;">وضعیت</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="totals-row">
            <td class="c-center">—</td>
            <td class="c-right">جمع کل (${escapeHtml(periodReport.periodLabel)})</td>
            <td class="c-center c-num">${escapeHtml(toPersianDigits(periodReport.rows.length))} نفر</td>
            <td class="c-center c-num">${escapeHtml(formatToman(totalGross))}</td>
            <td class="c-center c-num c-rose">${escapeHtml(formatToman(totalWorkerIns))}</td>
            <td class="c-center c-num">${escapeHtml(formatToman(totalEmployerIns))}</td>
            <td class="c-center c-num c-rose">${escapeHtml(formatToman(totalTax))}</td>
            <td class="c-center c-num c-rose">${escapeHtml(formatToman(totalLoansAndAdvances))}</td>
            <td class="c-center c-num c-rose">${escapeHtml(formatToman(totalDeductionsSum))}</td>
            <td class="c-center c-num c-green">${escapeHtml(formatToman(totalNet))}</td>
            <td class="c-center">—</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="report-footer">
      <span>کلیه مبالغ به تومان می‌باشد.</span>
      <span>امضا و تأیید مسئول امور مالی / کارفرما</span>
    </div>
  </div>
</body>
</html>`;
}

/**
 * چاپ مستقیم گزارش حقوق و دستمزد با قالب A4 افقی (سازگار با Electron، Tauri 2 WebView2 و مرورگرها)
 */
export function printPayrollPeriodReport(params: {
  periodReport: PeriodReportSummary;
  workshopLabel: string;
}): Promise<void> {
  return new Promise((resolve) => {
    const html = buildPayrollPeriodReportHtml(params);

    // در اپلیکیشن بومی اندروید (APK)، استفاده از PrintManager سیستم‌عامل اندروید
    const win = (typeof window !== 'undefined' ? window : {}) as Window & {
      NasimAndroidBridge?: NasimAndroidBridgeInterface;
    };
    if (
      win.NasimAndroidBridge &&
      typeof win.NasimAndroidBridge.printHtmlDocument === 'function'
    ) {
      const jobTitle = `گزارش-حقوق-و-دستمزد-${params.periodReport.year}`;
      const printed = win.NasimAndroidBridge.printHtmlDocument(html, jobTitle);
      if (printed) {
        setTimeout(resolve, 400);
        return;
      }
    }

    const prevIframe = document.getElementById('nasim-report-print-iframe');
    if (prevIframe && prevIframe.parentNode) {
      prevIframe.parentNode.removeChild(prevIframe);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'nasim-report-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1160px';
    iframe.style.height = '820px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    let resolved = false;
    const finishResolve = () => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    };

    const removeIframeSafely = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
      finishResolve();
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      removeIframeSafely();
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      const win = iframe.contentWindow;
      if (!win) {
        removeIframeSafely();
        window.print();
        return;
      }

      win.addEventListener(
        'afterprint',
        () => {
          setTimeout(removeIframeSafely, 1200);
        },
        { once: true }
      );

      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      } finally {
        setTimeout(finishResolve, 500);
        setTimeout(removeIframeSafely, 60000);
      }
    };

    setTimeout(triggerPrint, 300);
  });
}

export interface IndividualMonthlyRowData {
  year: number;
  month: number;
  monthName: string;
  effectivePaidDays: number;
  basePay: number;
  allowances: number;
  overtimeAndOther: number;
  grossSalary: number;
  workerInsurance: number;
  incomeTax: number;
  loanAndAdvance: number;
  totalDeductions: number;
  netPayable: number;
  isFinalized: boolean;
  hasDraftAttendance: boolean;
  statusLabel: string;
  payrollResult: CalculatedPayrollResult;
}

export interface IndividualPersonnelReportPrintData {
  employeeCode: string;
  employeeName: string;
  jobTitle: string;
  nationalCode: string;
  workshopName: string;
  contractTitle: string;
  year: number;
  periodLabel: string;
  totals: {
    basePay: number;
    allowances: number;
    overtimeAndOther: number;
    grossSalary: number;
    totalDeductions: number;
    loanAndAdvance: number;
    netPayable: number;
    actualPaidAmount: number;
    finalizedMonthsCount: number;
  };
  monthlyRows: IndividualMonthlyRowData[];
}

export function buildIndividualPersonnelReportHtml(
  data: IndividualPersonnelReportPrintData
): string {
  let prepDate = '';
  try {
    prepDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    prepDate = toPersianDigits(`${data.year}/01/01`);
  }

  const reportHeaderTitle = `گزارش فردی حقوق و دستمزد — ${data.employeeName} (${data.periodLabel})`;
  const actualPaidDisplay =
    data.totals.finalizedMonthsCount > 0
      ? `${formatToman(data.totals.actualPaidAmount)} ت (${toPersianDigits(data.totals.finalizedMonthsCount)} ماه نهایی‌شده)`
      : 'ثبت نشده (فاقد فیش نهایی)';

  const rowsHtml = data.monthlyRows
    .map((row) => {
      const badgeClass = row.isFinalized
        ? 'st-final'
        : row.hasDraftAttendance
        ? 'st-draft'
        : 'st-calc';
      return `
        <tr>
          <td class="c-center c-num c-bold">${escapeHtml(toPersianDigits(row.year || data.year))}</td>
          <td class="c-center c-bold">${escapeHtml(row.monthName)}</td>
          <td class="c-center c-num">${escapeHtml(toPersianDigits(row.effectivePaidDays))} روز</td>
          <td class="c-center c-num">${escapeHtml(formatToman(row.basePay))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(row.allowances))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(row.overtimeAndOther))}</td>
          <td class="c-center c-num c-bold">${escapeHtml(formatToman(row.grossSalary))}</td>
          <td class="c-center c-num c-rose">${escapeHtml(formatToman(row.totalDeductions))}</td>
          <td class="c-center c-num c-green c-bold">${escapeHtml(formatToman(row.netPayable))}</td>
          <td class="c-center"><span class="st-badge ${badgeClass}">${escapeHtml(row.statusLabel)}</span></td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(reportHeaderTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    @page {
      size: A4 landscape;
      margin: 8mm;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Vazirmatn', 'Tahoma', 'Arial', sans-serif;
      direction: rtl;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .report-sheet {
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      padding: 12px 14px;
      background: #ffffff;
    }
    .report-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border: 1.5px solid #163B6D;
      border-radius: 10px;
      padding: 10px 14px;
      background: #f8fafc;
      margin-bottom: 10px;
    }
    .hdr-right, .hdr-left {
      font-size: 11px;
      line-height: 1.75;
      color: #334155;
    }
    .hdr-center {
      text-align: center;
    }
    .hdr-kicker {
      font-size: 10px;
      font-weight: 700;
      color: #1D4E89;
    }
    .hdr-title {
      font-size: 15px;
      font-weight: 900;
      color: #0F294A;
      margin: 2px 0;
    }
    .hdr-sub {
      font-size: 11px;
      font-weight: 700;
      color: #475569;
    }
    .summary-cards {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 7px;
      margin-bottom: 10px;
    }
    .sum-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 7px 8px;
      background: #ffffff;
    }
    .sum-card-net {
      border-color: #86efac;
      background: #f0fdf4;
    }
    .sum-card-paid {
      border-color: #93c5fd;
      background: #eff6ff;
    }
    .sum-lbl {
      font-size: 9.5px;
      color: #64748b;
      font-weight: 700;
    }
    .sum-val {
      font-size: 11.5px;
      font-weight: 900;
      color: #0f172a;
      margin-top: 3px;
      font-variant-numeric: tabular-nums;
    }
    .report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
    }
    .report-table th, .report-table td {
      border: 1px solid #cbd5e1;
      padding: 6px 6px;
      vertical-align: middle;
    }
    .report-table thead th {
      background: #163B6D;
      color: #ffffff;
      font-weight: 800;
      text-align: center;
    }
    .c-right { text-align: right; }
    .c-center { text-align: center; }
    .c-num { font-variant-numeric: tabular-nums; }
    .c-bold { font-weight: 800; }
    .c-rose { color: #e11d48; font-weight: 700; }
    .c-green { color: #047857; font-weight: 800; }
    .st-badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 800;
    }
    .st-final { background: #dcfce7; color: #166534; }
    .st-draft { background: #e0f2fe; color: #075985; }
    .st-calc { background: #f1f5f9; color: #475569; }
    .totals-row td {
      background: #f1f5f9;
      font-weight: 900;
      border-top: 2px solid #64748b;
    }
    .report-footer {
      margin-top: 10px;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #475569;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="report-sheet" id="individual-report-render-root">
    <div class="report-header">
      <div class="hdr-right">
        <div><strong>کد پرسنلی و نام:</strong> <span class="c-num">${escapeHtml(toPersianDigits(data.employeeCode))}</span> — ${escapeHtml(data.employeeName)}</div>
        <div><strong>کارگاه و سمت:</strong> ${escapeHtml(data.workshopName)} · ${escapeHtml(data.jobTitle)}</div>
      </div>
      <div class="hdr-center">
        <div class="hdr-kicker">سامانه جامع حقوق و دستمزد نسیم</div>
        <h1 class="hdr-title">گزارش فردی پرسنل — ${escapeHtml(data.employeeName)}</h1>
        <div class="hdr-sub">سال مالی ${escapeHtml(toPersianDigits(data.year))} · بازه انتخابی: ${escapeHtml(data.periodLabel)}</div>
      </div>
      <div class="hdr-left">
        <div><strong>کد ملی:</strong> <span class="c-num">${escapeHtml(toPersianDigits(data.nationalCode))}</span></div>
        <div><strong>تاریخ تهیه گزارش:</strong> <span class="c-num">${escapeHtml(toPersianDigits(prepDate))}</span></div>
      </div>
    </div>

    <div class="summary-cards">
      <div class="sum-card">
        <div class="sum-lbl">حقوق پایه</div>
        <div class="sum-val">${escapeHtml(formatToman(data.totals.basePay))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">مزایا</div>
        <div class="sum-val">${escapeHtml(formatToman(data.totals.allowances))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">اضافه‌کاری و سایر</div>
        <div class="sum-val">${escapeHtml(formatToman(data.totals.overtimeAndOther))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">جمع کسورات</div>
        <div class="sum-val c-rose">${escapeHtml(formatToman(data.totals.totalDeductions))} ت</div>
      </div>
      <div class="sum-card">
        <div class="sum-lbl">مساعده و وام</div>
        <div class="sum-val c-rose">${escapeHtml(formatToman(data.totals.loanAndAdvance))} ت</div>
      </div>
      <div class="sum-card sum-card-net">
        <div class="sum-lbl">خالص قابل پرداخت</div>
        <div class="sum-val c-green">${escapeHtml(formatToman(data.totals.netPayable))} ت</div>
      </div>
      <div class="sum-card sum-card-paid">
        <div class="sum-lbl">مبلغ واقعاً پرداخت‌شده</div>
        <div class="sum-val" style="color:#163B6D;">${escapeHtml(actualPaidDisplay)}</div>
      </div>
    </div>

    <table class="report-table">
      <thead>
        <tr>
          <th>سال</th>
          <th>ماه</th>
          <th>کارکرد ماه</th>
          <th>حقوق پایه</th>
          <th>مزایا</th>
          <th>اضافه‌کاری و سایر</th>
          <th>حقوق و مزایا (ناخالص)</th>
          <th>کسورات</th>
          <th>خالص پرداختی</th>
          <th>وضعیت</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="totals-row">
          <td class="c-right" colspan="2">جمع کل در بازه انتخاب‌شده</td>
          <td class="c-center c-num">${escapeHtml(toPersianDigits(data.monthlyRows.length))} ماه</td>
          <td class="c-center c-num">${escapeHtml(formatToman(data.totals.basePay))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(data.totals.allowances))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(data.totals.overtimeAndOther))}</td>
          <td class="c-center c-num">${escapeHtml(formatToman(data.totals.grossSalary))}</td>
          <td class="c-center c-num c-rose">${escapeHtml(formatToman(data.totals.totalDeductions))}</td>
          <td class="c-center c-num c-green">${escapeHtml(formatToman(data.totals.netPayable))}</td>
          <td class="c-center">${escapeHtml(toPersianDigits(data.totals.finalizedMonthsCount))} ماه نهایی</td>
        </tr>
      </tbody>
    </table>

    <div class="report-footer">
      <span>کلیه مبالغ به تومان می‌باشد · مبلغ واقعاً پرداخت‌شده صرفاً از فیش‌های ثبت نهایی‌شده واقعی استخراج شده است.</span>
      <span>امضا و تأیید امور مالی / پرسنل</span>
    </div>
  </div>
</body>
</html>`;
}

export function printIndividualPersonnelReport(
  data: IndividualPersonnelReportPrintData
): Promise<void> {
  return new Promise((resolve) => {
    const html = buildIndividualPersonnelReportHtml(data);
    const win = (typeof window !== 'undefined' ? window : {}) as Window & {
      NasimAndroidBridge?: NasimAndroidBridgeInterface;
    };
    if (
      win.NasimAndroidBridge &&
      typeof win.NasimAndroidBridge.printHtmlDocument === 'function'
    ) {
      const printed = win.NasimAndroidBridge.printHtmlDocument(
        html,
        `گزارش-فردی-${data.employeeName}-${data.year}`
      );
      if (printed) {
        setTimeout(resolve, 400);
        return;
      }
    }

    const prevIframe = document.getElementById('nasim-indiv-report-print-iframe');
    if (prevIframe && prevIframe.parentNode) {
      prevIframe.parentNode.removeChild(prevIframe);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'nasim-indiv-report-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1160px';
    iframe.style.height = '820px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      window.print();
      resolve();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 45000);
        resolve();
      }
    }, 300);
  });
}

export async function downloadIndividualPersonnelReportPdf(
  data: IndividualPersonnelReportPrintData
): Promise<{ status: PayslipSaveStatus; savedPath?: string; fileName: string }> {
  const html = buildIndividualPersonnelReportHtml(data);
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '1120px';
  host.style.background = '#ffffff';
  host.style.opacity = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.setAttribute('dir', 'rtl');
  host.innerHTML = html;
  document.body.appendChild(host);

  try {
    await waitForNodeImagesDecoded(host);
    await new Promise((r) => setTimeout(r, 120));
    const targetNode =
      (host.querySelector('#individual-report-render-root') as HTMLElement) ||
      (host.firstElementChild as HTMLElement) ||
      host;
    const width = 1120;
    const height = Math.max(540, Math.ceil(targetNode.offsetHeight || targetNode.scrollHeight));
    const dataUrl = await renderNodeToPngResilient(targetNode, width, height);

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const aspect = width / height;
    let renderW = maxW;
    let renderH = renderW / aspect;
    if (renderH > maxH) {
      renderH = maxH;
      renderW = renderH * aspect;
    }
    pdf.addImage(dataUrl, 'PNG', (pageW - renderW) / 2, margin, renderW, renderH, undefined, 'FAST');

    const safeName = data.employeeName.replace(/\s+/g, '-');
    const defaultFileName = `Individual-Report-${data.employeeCode}-${safeName}-${data.year}.pdf`;
    const arrayBuffer = pdf.output('arraybuffer');
    const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);

    try {
      return await saveExportedFileCrossPlatform({
        blob,
        blobUrl,
        defaultFileName,
        format: 'pdf',
        mimeType: 'application/pdf',
      });
    } finally {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }, 15000);
    }
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}


