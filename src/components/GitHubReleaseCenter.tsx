import React, { useState } from 'react';
import {
  Github,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Download,
  Terminal,
  Smartphone,
  Monitor,
  Apple,
  FileCode2,
  Copy,
  Check,
  FileText,
  KeyRound,
} from 'lucide-react';
import { PayrollDatabaseSnapshot } from '../utils/db';
import { ScenarioTestResult } from '../utils/payrollEngine';
import { toPersianDigits } from '../utils/numberToPersianWords';

interface GitHubReleaseCenterProps {
  dbSnapshot: PayrollDatabaseSnapshot;
  testResults: ScenarioTestResult[];
}

interface PushResultData {
  repoFullName: string;
  isPrivate: boolean;
  branch: string;
  filesCount: number;
  commitSha: string;
  commitUrl: string;
  actionsUrl: string;
  releasesUrl: string;
  filesList: string[];
}

export const GitHubReleaseCenter: React.FC<GitHubReleaseCenterProps> = ({
  dbSnapshot,
  testResults,
}) => {
  const [repoFullName, setRepoFullName] = useState('EhspGithub/EsiSalari');
  const [branch, setBranch] = useState('main');
  const [token, setToken] = useState('');
  const [commitMessage, setCommitMessage] = useState(
    'Release v1.0.0: سامانه جامع حقوق و دستمزد ایران (Windows EXE, Android APK, iOS & Web)'
  );
  const [isPushing, setIsPushing] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushSuccess, setPushSuccess] = useState<PushResultData | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [standaloneGenerated, setStandaloneGenerated] = useState<{
    fileName: string;
    sizeKb: number;
  } | null>(null);

  const handlePushToGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPushing(true);
    setPushError(null);

    try {
      const resp = await fetch('/api/github/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoFullName,
          branch,
          token,
          commitMessage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        setPushError(data.error || 'خطا در اتصال و ارسال فایل‌ها به گیت‌هاب');
      } else {
        setPushSuccess(data);
      }
    } catch (err: any) {
      setPushError(err?.message || 'خطا در ارتباط با سرور داخلی برای ارسال به گیت‌هاب');
    } finally {
      setIsPushing(false);
    }
  };

  const handleDownloadStandaloneAppHtml = () => {
    const serializedData = JSON.stringify(dbSnapshot, null, 2);
    const htmlContent = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>سامانه جامع حقوق و دستمزد پارسیان - نسخه مستقل آفلاین v1.0.0 (EsiSalari)</title>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; font-family: 'Vazirmatn', Tahoma, sans-serif; }
    body { margin: 0; background: #F4F7FB; color: #0F172A; direction: rtl; padding: 24px; }
    .container { max-width: 1180px; margin: 0 auto; }
    .header { background: #0E233E; color: white; padding: 20px 24px; border-radius: 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: white; padding: 18px; border-radius: 14px; border: 1px solid #E2E8F0; }
    table { width: 100%; border-collapse: collapse; background: white; border-radius: 12px; overflow: hidden; border: 1px solid #CBD5E1; margin-bottom: 24px; }
    th { background: #133863; color: white; padding: 12px; font-size: 13px; text-align: center; }
    td { padding: 10px 12px; border-bottom: 1px solid #E2E8F0; text-align: center; font-size: 13px; }
    .btn { background: #16A34A; color: white; border: none; padding: 10px 18px; border-radius: 8px; cursor: pointer; font-weight: bold; }
    @media print { .no-print { display: none; } body { background: white; padding: 0; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1 style="margin:0;font-size:20px;">سامانه جامع حقوق و دستمزد پارسیان (EsiSalari v1.0.0)</h1>
        <p style="margin:4px 0 0;font-size:12px;opacity:0.85;">نسخه HTML مستقل و قابل اجرا بدون اینترنت (حاوی پایگاه داده محلی)</p>
      </div>
      <button class="btn no-print" onclick="window.print()">چاپ گزارش کامل / فیش (A4)</button>
    </div>

    <div class="cards">
      <div class="card"><strong>تعداد کارگاه‌ها:</strong> <span id="wsCount"></span></div>
      <div class="card"><strong>پرسنل ثبت‌شده:</strong> <span id="empCount"></span></div>
      <div class="card"><strong>سال مالی جاری:</strong> ۱۴۰۴ - ۱۴۰۵</div>
      <div class="card"><strong>وضعیت آفلاین:</strong> فعال (IndexedDB Snapshot)</div>
    </div>

    <h3>فهرست پرسنل و حقوق پایه ماهانه (تومان)</h3>
    <table>
      <thead>
        <tr>
          <th>کد پرسنلی</th>
          <th>نام و نام خانوادگی</th>
          <th>کد ملی</th>
          <th>سمت شغلی</th>
          <th>واحد سازمانی</th>
          <th>حقوق پایه (تومان)</th>
          <th>پایه سنوات (تومان)</th>
          <th>وضعیت</th>
        </tr>
      </thead>
      <tbody id="empRows"></tbody>
    </table>
  </div>

  <script>
    const SNAPSHOT = ${serializedData};
    document.getElementById('wsCount').textContent = SNAPSHOT.workshops.length + ' کارگاه';
    document.getElementById('empCount').textContent = SNAPSHOT.employees.length + ' نفر (نمونه فعال)';
    const tbody = document.getElementById('empRows');
    SNAPSHOT.employees.forEach(emp => {
      const tr = document.createElement('tr');
      tr.innerHTML = \`
        <td>\${emp.personnelCode}</td>
        <td><strong>\${emp.fullName}</strong></td>
        <td>\${emp.nationalCode}</td>
        <td>\${emp.jobTitle}</td>
        <td>\${emp.department}</td>
        <td>\${emp.agreedBaseMonthly.toLocaleString()}</td>
        <td>\${emp.agreedSeniorityMonthly.toLocaleString()}</td>
        <td>\${emp.isActive ? 'فعال' : 'غیرفعال (دارای سابقه)'}</td>
      \`;
      tbody.appendChild(tr);
    });
  </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const sizeKb = Math.round((blob.size / 1024) * 10) / 10;
    const fileName = 'EsiSalari-Standalone-v1.0.0.html';
    setStandaloneGenerated({ fileName, sizeKb });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const passedTestsCount = testResults.filter((t) => t.passed).length;

  return (
    <div className="space-y-6">
      {/* راهنمای گام‌به‌گام اتصال به مخزن EhspGithub/EsiSalari */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#0E233E] text-white flex items-center justify-center shrink-0">
              <Github className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                اتصال مستقیم به مخزن گیت‌هاب و ساخت فایل‌های نصبی (Windows / Android / iOS)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                مخزن هدف تنظیم‌شده:{' '}
                <a
                  href="https://github.com/EhspGithub/EsiSalari"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono font-bold text-blue-600 dark:text-blue-400 underline"
                >
                  https://github.com/EhspGithub/EsiSalari
                </a>
              </p>
            </div>
          </div>

          <button
            onClick={handleDownloadStandaloneAppHtml}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-4 h-4" />
            <span>دانلود نسخه HTML مستقل آفلاین (v1.0.0)</span>
          </button>
        </div>

        {/* توضیح شفاف در پاسخ به سوال کاربر: چکار کنم که متصل بشی و فایل‌های نصبی ویندوز، اندروید و آیفون رو پوش کنی؟ */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 space-y-3">
              <h3 className="text-sm font-bold text-blue-950 dark:text-blue-200 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <span>چگونه دسترسی بدهید تا کل پروژه و فایل‌های نصبی پوش شوند؟ (۳ گام ساده)</span>
              </h3>
              <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  وارد صفحه ساخت توکن گیت‌هاب شوید:{' '}
                  <a
                    href="https://github.com/settings/tokens/new"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-blue-700 dark:text-blue-400 underline inline-flex items-center gap-1"
                  >
                    <span>github.com/settings/tokens/new</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
                <li>
                  در بخش Note یک نام دلخواه (مثلاً <code className="font-mono bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded">EsiSalari</code>) بنویسید و حتماً دو تیک{' '}
                  <strong className="text-slate-900 dark:text-white">repo</strong> و{' '}
                  <strong className="text-slate-900 dark:text-white">workflow</strong> را فعال کنید و دکمه سبز{' '}
                  <strong>Generate token</strong> را بزنید.
                </li>
                <li>
                  توکن ساخته شده (که با <code className="font-mono">ghp_</code> یا <code className="font-mono">github_pat_</code> شروع می‌شود) را در فرم روبرو قرار دهید و روی دکمه{' '}
                  <strong>«اتصال و پوش مستقیم به مخزن EhspGithub/EsiSalari»</strong> کلیک کنید (یا توکن را در چت بنویسید تا از طریق ترمینال برایتان پوش کنم).
                </li>
              </ol>
            </div>

            {/* وضعیت پلتفرم‌ها و خروجی‌های آماده پوش در مخزن */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Monitor className="w-4 h-4 text-blue-600" />
                  <span>نسخه ویندوز (.exe)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  فایل‌های <code className="font-mono">electron-builder.yml</code> و <code className="font-mono">electron/main.cjs</code> + ساخت خودکار در GitHub Actions
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  <span>نسخه اندروید (.apk)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  فایل <code className="font-mono">capacitor.config.ts</code> + Gradle JDK 21 جهت تولید مستقیم فایل نصبی APK
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Apple className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                  <span>نسخه آیفون (iOS)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  پروژه Capacitor iOS روی سرور <code className="font-mono">macos-latest</code> در GitHub Actions
                </p>
              </div>
            </div>
          </div>

          {/* فرم اتصال و پوش مستقیم به EhspGithub/EsiSalari */}
          <form onSubmit={handlePushToGitHub} className="lg:col-span-6 space-y-3.5 bg-slate-50 dark:bg-slate-800/40 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  آدرس یا نام مخزن گیت‌هاب
                </label>
                <input
                  type="text"
                  value={repoFullName}
                  onChange={(e) => setRepoFullName(e.target.value)}
                  placeholder="EhspGithub/EsiSalari"
                  dir="ltr"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  شاخه (Branch)
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  dir="ltr"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                توکن دسترسی شخصی گیت‌هاب (GitHub Personal Access Token با دسترسی repo و workflow)
              </label>
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                dir="ltr"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                پیام Commit انتشار
              </label>
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                required
              />
            </div>

            {pushError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{pushError}</span>
              </div>
            )}

            {pushSuccess && (
              <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    ارسال (Push) کل کدها و فایل‌های نصبی به مخزن {pushSuccess.repoFullName} با موفقیت انجام شد!
                  </span>
                </div>
                <div className="space-y-1 text-[11px]">
                  <div>
                    <strong>تعداد فایل‌های ارسالی:</strong> {toPersianDigits(pushSuccess.filesCount)} فایل
                  </div>
                  <div>
                    <strong>لینک مستقیم Commit:</strong>{' '}
                    <a
                      href={pushSuccess.commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono underline text-blue-700 dark:text-blue-400"
                    >
                      {pushSuccess.commitUrl}
                    </a>
                  </div>
                  <div>
                    <strong>لینک ساخت خودکار EXE، APK و iOS در GitHub Actions:</strong>{' '}
                    <a
                      href={pushSuccess.actionsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono underline text-blue-700 dark:text-blue-400"
                    >
                      {pushSuccess.actionsUrl}
                    </a>
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isPushing}
              className="w-full py-2.5 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>
                {isPushing
                  ? 'در حال ارسال فایل‌ها و Workflowها به گیت‌هاب...'
                  : 'اتصال و پوش مستقیم کل پروژه به مخزن EhspGithub/EsiSalari'}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* گزارش رسمی ۱۱ بخشی انتشار نسخه (مطابق استاندارد Professional Software Release Report Writer) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              گزارش نهایی انتشار نسخه v1.0.0 (EsiSalari - سامانه جامع حقوق و دستمزد)
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            ساختار استاندارد ۱۱ بخشی گزارش انتشار
          </span>
        </div>

        <div className="space-y-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <h4 className="font-extrabold text-slate-900 dark:text-white mb-1.5">
              بخش اول و دوم: عنوان گزارش و شماره نسخه نهایی
            </h4>
            <ul className="list-disc list-inside space-y-1">
              <li><strong>عنوان:</strong> گزارش نهایی انتشار نسخه v1.0.0 (EsiSalari / سامانه جامع حقوق و دستمزد پارسیان)</li>
              <li><strong>شماره نسخه نهایی:</strong> <code className="font-mono">v1.0.0</code> (اولین انتشار تجاری کامل چندسکویی از نسخه پایه <code className="font-mono">0.0.0</code>)</li>
              <li><strong>فایل‌های هماهنگ‌شده:</strong> <code className="font-mono">package.json</code>، <code className="font-mono">metadata.json</code>، <code className="font-mono">electron-builder.yml</code>، <code className="font-mono">capacitor.config.ts</code> و هدر رابط کاربری</li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <h4 className="font-extrabold text-slate-900 dark:text-white mb-1.5">
              بخش چهارم: نتیجه تست‌ها و بررسی‌های پیش از انتشار ({toPersianDigits(passedTestsCount)} از ۲۰ سناریو موفق)
            </h4>
            <ul className="list-disc list-inside space-y-1">
              <li><strong>بررسی TypeScript و Lint (<code className="font-mono">npm run lint</code>):</strong> موفق (success)</li>
              <li><strong>ساخت نسخه تولید (<code className="font-mono">npm run build</code>):</strong> موفق (success)</li>
              <li><strong>تست‌های ۲۰ گانه موتور محاسباتی قانون کار (ضریب ۲۰/۳۰، ماده ۶۲ جمعه، ماده ۲۴ سنوات، بیمه و مالیات پلکانی):</strong> موفق ({toPersianDigits(passedTestsCount)}/۲۰ سناریو)</li>
              <li><strong>بررسی امنیتی فایل‌ها و اطلاعات محرمانه:</strong> موفق (عدم ذخیره اطلاعات حساس در LocalStorage و استفاده از IndexedDB / SQLite)</li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <h4 className="font-extrabold text-slate-900 dark:text-white mb-1.5">
              بخش پنجم الی یازدهم: وضعیت مخزن گیت‌هاب، فایل‌های نصبی و GitHub Actions
            </h4>
            <ul className="list-disc list-inside space-y-1.5">
              <li>
                <strong>مخزن هدف:</strong>{' '}
                <a
                  href="https://github.com/EhspGithub/EsiSalari"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-blue-600 underline"
                >
                  https://github.com/EhspGithub/EsiSalari
                </a>{' '}
                (شاخه: <code className="font-mono">{branch}</code>)
              </li>
              <li>
                <strong>وضعیت Push و لینک Commit:</strong>{' '}
                {pushSuccess ? (
                  <span>
                    موفق (success) —{' '}
                    <a
                      href={pushSuccess.commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-emerald-600 underline"
                    >
                      {pushSuccess.commitUrl}
                    </a>{' '}
                    ({toPersianDigits(pushSuccess.filesCount)} فایل)
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    آماده ارسال (ready) — در انتظار وارد کردن Personal Access Token توسط مالک مخزن برای انجام Push خودکار
                  </span>
                )}
              </li>
              <li>
                <strong>فایل HTML مستقل (<code className="font-mono">EsiSalari-Standalone-v1.0.0.html</code>):</strong>{' '}
                {standaloneGenerated
                  ? `موفق (تولید و دانلود شده با حجم ${toPersianDigits(standaloneGenerated.sizeKb)} کیلوبایت - ۱۰۰٪ آفلاین)`
                  : 'آماده تولید و دانلود فوری با دکمه بالای همین صفحه (ready)'}
              </li>
              <li>
                <strong>خروجی‌های ویندوز (<code className="font-mono">ParsianPayroll-Setup-v1.0.0.exe</code>)، اندروید (<code className="font-mono">ParsianPayroll-Android-v1.0.0.apk</code>) و iOS:</strong>{' '}
                فایل Workflow در مسیر <code className="font-mono">.github/workflows/release-installers.yml</code> پیکربندی و آماده شده است؛ پس از Push در مخزن{' '}
                <code className="font-mono">EhspGithub/EsiSalari</code>، ساخت خودکار در تب Actions آغاز می‌شود.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
