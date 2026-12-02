import React, { useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Copy,
  ExternalLink,
  AlertTriangle,
  Save,
  X,
  ArrowLeft,
} from 'lucide-react';
import { AnnualLaw, FiscalYearRecord } from '../types/payroll';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';

interface LawsCenterViewProps {
  selectedYear: number;
  onSelectYear: (year: number) => void;
  annualLaws: Record<number, AnnualLaw>;
  onSaveLaw: (year: number, updatedLaw: AnnualLaw) => void;
  fiscalYears?: FiscalYearRecord[];
}

export const LawsCenterView: React.FC<LawsCenterViewProps> = ({
  selectedYear,
  onSelectYear,
  annualLaws,
  onSaveLaw,
  fiscalYears = [],
}) => {
  const buildLawForYear = (yr: number): AnnualLaw => {
    if (annualLaws[yr]) return annualLaws[yr];
    const existingYears = Object.keys(annualLaws)
      .map(Number)
      .sort((a, b) => a - b);
    const nearestPrev =
      [...existingYears].reverse().find((y) => y < yr) ?? existingYears[existingYears.length - 1] ?? 1404;
    const base = annualLaws[nearestPrev] || annualLaws[1404];
    return {
      ...base,
      year: yr,
      circularNumber: `پیش‌نویس بخشنامه سال ${toPersianDigits(yr)} (آماده ویرایش و ذخیره)`,
      effectiveDate: `${yr}/01/01`,
      updatedAt: `${yr}/01/01`,
    };
  };

  const currentLaw = buildLawForYear(selectedYear);
  const isNewUnsavedYearLaw = !annualLaws[selectedYear];
  const [formLaw, setFormLaw] = useState<AnnualLaw>(currentLaw);
  const [isCheckingOnline, setIsCheckingOnline] = useState(false);
  const [previewProposal, setPreviewProposal] = useState<AnnualLaw | null>(null);
  const [officialLinks, setOfficialLinks] = useState<Array<{ title: string; url: string }>>([]);
  const [proposalSummary, setProposalSummary] = useState<string>('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const availableYears = React.useMemo(() => {
    const s = new Set<number>([
      ...Object.keys(annualLaws).map(Number),
      ...fiscalYears.map((f) => f.year),
      selectedYear,
    ]);
    return Array.from(s).sort((a, b) => a - b);
  }, [annualLaws, fiscalYears, selectedYear]);

  React.useEffect(() => {
    setFormLaw(buildLawForYear(selectedYear));
  }, [selectedYear, annualLaws]);

  const handleFieldChange = (field: keyof AnnualLaw, value: number | string) => {
    setFormLaw((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleManualSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: AnnualLaw = {
      ...formLaw,
      year: selectedYear,
      updatedAt: `${selectedYear}/02/25`,
    };
    onSaveLaw(selectedYear, updated);
    setSaveMessage(`قوانین و بخشنامه‌های سال ${toPersianDigits(selectedYear)} با موفقیت ذخیره شد (فیش‌های سال‌های قبل بدون تغییر حفظ شدند).`);
    setTimeout(() => setSaveMessage(null), 5000);
  };

  const handleCopyFromPreviousYear = () => {
    const prevYear = selectedYear - 1;
    const prevLaw = annualLaws[prevYear];
    if (!prevLaw) return;

    const copied: AnnualLaw = {
      ...prevLaw,
      year: selectedYear,
      circularNumber: `کپی‌شده از سال ${toPersianDigits(prevYear)} (آماده ویرایش)`,
      effectiveDate: `${selectedYear}/01/01`,
      updatedAt: `${selectedYear}/01/01`,
    };
    setFormLaw(copied);
    setSaveMessage(`مقادیر سال ${toPersianDigits(prevYear)} در فرم سال ${toPersianDigits(selectedYear)} کپی شد؛ اکنون می‌توانید مقادیر جدید را اصلاح و ذخیره کنید.`);
    setTimeout(() => setSaveMessage(null), 5000);
  };

  const handleCheckOnlineUpdates = async () => {
    setIsCheckingOnline(true);
    try {
      const resp = await fetch('/api/laws/check-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: selectedYear }),
      });
      const data = await resp.json();
      if (data.proposedLaw) {
        const proposed: AnnualLaw = {
          ...currentLaw,
          ...data.proposedLaw,
          year: selectedYear,
          updatedAt: `${selectedYear}/02/25`,
        };
        setPreviewProposal(proposed);
        setOfficialLinks(data.officialLinks || []);
        setProposalSummary(data.proposedLaw.summaryText || 'استخراج‌شده از بخشنامه رسمی شورای عالی کار و سازمان تأمین اجتماعی');
      }
    } catch {
      // Fallback
    } finally {
      setIsCheckingOnline(false);
    }
  };

  const handleConfirmProposal = () => {
    if (!previewProposal) return;
    setFormLaw(previewProposal);
    onSaveLaw(selectedYear, previewProposal);
    setPreviewProposal(null);
    setSaveMessage(`بخشنامه پیشنهادی سال ${toPersianDigits(selectedYear)} پس از تأیید کارفرما با موفقیت در موتور محاسباتی اعمال شد.`);
    setTimeout(() => setSaveMessage(null), 5000);
  };

  const comparisonFields: Array<{
    key: keyof AnnualLaw;
    label: string;
    unit: string;
  }> = [
    { key: 'minDailyWage', label: 'حداقل دستمزد روزانه', unit: 'تومان' },
    { key: 'minMonthlyWage', label: 'حقوق پایه ماهانه (۳۰ روز)', unit: 'تومان' },
    { key: 'hourlyWage', label: 'مزد پایه ساعتی', unit: 'تومان' },
    { key: 'housingAllowance', label: 'حق مسکن ماهانه', unit: 'تومان' },
    { key: 'groceryAllowance', label: 'بن خواروبار و اقلام مصرفی', unit: 'تومان' },
    { key: 'marriageAllowance', label: 'حق تأهل ماهانه', unit: 'تومان' },
    { key: 'childAllowancePerChild', label: 'حق اولاد (به ازای هر فرزند)', unit: 'تومان' },
    { key: 'dailySeveranceBase', label: 'پایه سنوات روزانه', unit: 'تومان' },
    { key: 'monthlySeveranceBase', label: 'پایه سنوات ماهانه (۳۰ روز)', unit: 'تومان' },
    { key: 'taxExemptionMonthlyCeiling', label: 'سقف معافیت مالیاتی ماهانه', unit: 'تومان' },
  ];

  return (
    <div className="space-y-4">
      {/* کارت عنوان متمایز و کم‌ارتفاع بیمه، مالیات و قوانین (هماهنگ با کارت عنوان صفحه اصلی) */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
              بیمه، مالیات و قوانین سالانه حقوق و دستمزد
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* انتخاب پویا سال مالی به‌صورت Dropdown */}
            <div className="inline-flex items-center gap-2 px-2.5 h-9 bg-white dark:bg-slate-900 rounded-xl border border-white/25 w-full sm:w-auto">
              <label
                htmlFor="laws-fiscal-year-select"
                className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                سال مالی:
              </label>
              <select
                id="laws-fiscal-year-select"
                value={selectedYear}
                onChange={(e) => onSelectYear(Number(e.target.value))}
                className="flex-1 sm:flex-none bg-transparent text-xs font-extrabold text-[#163B6D] dark:text-sky-300 focus:outline-none cursor-pointer pr-1"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    سال مالی {toPersianDigits(yr)}
                  </option>
                ))}
              </select>
            </div>

            {annualLaws[selectedYear - 1] && (
              <button
                type="button"
                onClick={handleCopyFromPreviousYear}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-white/25 bg-white/15 hover:bg-white/25 text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap flex-1 sm:flex-none"
              >
                <Copy className="w-3.5 h-3.5 text-sky-200 shrink-0" />
                <span>کپی از سال {toPersianDigits(selectedYear - 1)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCheckOnlineUpdates}
              disabled={isCheckingOnline}
              className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap w-full sm:w-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isCheckingOnline ? 'animate-spin' : ''}`} />
              <span>
                {isCheckingOnline
                  ? 'در حال استخراج بخشنامه از منابع رسمی...'
                  : 'بررسی و به‌روزرسانی قوانین سال جدید'}
              </span>
            </button>
          </div>
        </div>

        {isNewUnsavedYearLaw && (
          <div className="mt-4 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              قوانین اختصاصی سال {toPersianDigits(selectedYear)} هنوز به‌صورت مستقل ذخیره نشده است و مقادیر پیش‌فرض از نزدیک‌ترین سال قبل بارگذاری شده‌اند. پس از بررسی یا ویرایش، دکمه «ذخیره قوانین سال {toPersianDigits(selectedYear)}» را بزنید.
            </span>
          </div>
        )}

        {saveMessage && (
          <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}
      </div>

      {/* پنجره پیش‌نمایش و تأیید کارفرما قبل از اعمال قوانین دریافتی از اینترنت */}
      {previewProposal && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-emerald-500 shadow-lg p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-extrabold text-base">
                <AlertTriangle className="w-5 h-5" />
                <span>
                  پیش‌نمایش بخشنامه استخراج‌شده سال {toPersianDigits(selectedYear)} (نیازمند بررسی و تأیید کارفرما)
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {proposalSummary}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>
                  <strong>منبع:</strong> {previewProposal.sourceReference}
                </span>
                <span>·</span>
                <span>
                  <strong>شماره بخشنامه:</strong> {previewProposal.circularNumber}
                </span>
                <span>·</span>
                <span>
                  <strong>تاریخ اعتبار:</strong> {previewProposal.effectiveDate}
                </span>
              </div>
            </div>

            <button
              onClick={() => setPreviewProposal(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-right">عنوان آیتم قانونی</th>
                  <th className="py-2.5 px-3 text-center">مقدار فعلی (تومان)</th>
                  <th className="py-2.5 px-3 text-center">مقدار پیشنهادی بخشنامه (قابل ویرایش)</th>
                  <th className="py-2.5 px-3 text-center">میزان تغییر</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {comparisonFields.map((f) => {
                  const currVal = Number(currentLaw[f.key]) || 0;
                  const propVal = Number(previewProposal[f.key]) || 0;
                  const diff = propVal - currVal;
                  const diffPercent = currVal > 0 ? Math.round((diff / currVal) * 100) : 0;

                  return (
                    <tr key={String(f.key)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200">
                        {f.label}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                        {formatToman(currVal)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="number"
                          value={propVal}
                          onChange={(e) =>
                            setPreviewProposal((prev) =>
                              prev ? { ...prev, [f.key]: Number(e.target.value) } : null
                            )
                          }
                          className="w-36 px-2.5 py-1 rounded border border-emerald-400 bg-emerald-50/40 dark:bg-slate-800 text-center font-bold tabular-nums text-slate-900 dark:text-white"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-semibold">
                        {diff === 0 ? (
                          <span className="text-slate-400">بدون تغییر</span>
                        ) : (
                          <span className={diff > 0 ? 'text-emerald-600' : 'text-amber-600'}>
                            {diff > 0 ? '+' : ''}
                            {formatToman(diff)} ({toPersianDigits(diffPercent)}٪)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center text-emerald-700 dark:text-emerald-400 font-semibold">
                        در انتظار تأیید کارفرما
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {officialLinks.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-400">منابع رسمی استعلام:</span>
              {officialLinks.map((lnk, i) => (
                <a
                  key={i}
                  href={lnk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  <span>{lnk.title}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPreviewProposal(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              رد تغییرات و انصراف
            </button>
            <button
              type="button"
              onClick={handleConfirmProposal}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>تأیید و اعمال قوانین سال {toPersianDigits(selectedYear)}</span>
            </button>
          </div>
        </div>
      )}

      {/* فرم کامل ویرایش دستی اطلاعات قانونی سال انتخاب‌شده */}
      <form
        onSubmit={handleManualSave}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              مقادیر قانونی و بخشنامه سال {toPersianDigits(selectedYear)} (ورود و ویرایش دستی)
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
              منبع ثبت‌شده: {formLaw.sourceReference} | شماره بخشنامه: {formLaw.circularNumber} | آخرین به‌روزرسانی: {formLaw.updatedAt}
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer w-full sm:w-auto"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>ذخیره قوانین سال {toPersianDigits(selectedYear)}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              حداقل دستمزد روزانه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.minDailyWage}
              onChange={(e) => handleFieldChange('minDailyWage', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              حقوق پایه ماهانه ۳۰ روزه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.minMonthlyWage}
              onChange={(e) => handleFieldChange('minMonthlyWage', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              حق مسکن ماهانه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.housingAllowance}
              onChange={(e) => handleFieldChange('housingAllowance', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              بن خواروبار ماهانه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.groceryAllowance}
              onChange={(e) => handleFieldChange('groceryAllowance', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              حق تأهل ماهانه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.marriageAllowance}
              onChange={(e) => handleFieldChange('marriageAllowance', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              حق اولاد هر فرزند (تومان)
            </label>
            <input
              type="number"
              value={formLaw.childAllowancePerChild}
              onChange={(e) => handleFieldChange('childAllowancePerChild', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              پایه سنوات ماهانه (تومان)
            </label>
            <input
              type="number"
              value={formLaw.monthlySeveranceBase}
              onChange={(e) => handleFieldChange('monthlySeveranceBase', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              سقف معافیت مالیاتی (تومان)
            </label>
            <input
              type="number"
              value={formLaw.taxExemptionMonthlyCeiling}
              onChange={(e) => handleFieldChange('taxExemptionMonthlyCeiling', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              فوق‌العاده اضافه‌کاری (٪)
            </label>
            <input
              type="number"
              step="0.1"
              value={formLaw.overtimeRatePercent}
              onChange={(e) => handleFieldChange('overtimeRatePercent', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              فوق‌العاده جمعه‌کاری (٪)
            </label>
            <input
              type="number"
              step="0.1"
              value={formLaw.fridayWorkRatePercent}
              onChange={(e) => handleFieldChange('fridayWorkRatePercent', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              بیمه کارگر / کارفرما / بیکاری (٪)
            </label>
            <div className="grid grid-cols-3 gap-1">
              <input
                type="number"
                value={formLaw.workerInsuranceRate}
                onChange={(e) => handleFieldChange('workerInsuranceRate', Number(e.target.value))}
                title="سهم کارگر (۷٪)"
                className="w-full min-w-0 px-1.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-center tabular-nums"
              />
              <input
                type="number"
                value={formLaw.employerInsuranceRate}
                onChange={(e) => handleFieldChange('employerInsuranceRate', Number(e.target.value))}
                title="سهم کارفرما (۲۰٪)"
                className="w-full min-w-0 px-1.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-center tabular-nums"
              />
              <input
                type="number"
                value={formLaw.unemploymentInsuranceRate}
                onChange={(e) => handleFieldChange('unemploymentInsuranceRate', Number(e.target.value))}
                title="بیمه بیکاری (۳٪)"
                className="w-full min-w-0 px-1.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-center tabular-nums"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 leading-snug">
              ساعت کار استاندارد روزانه
            </label>
            <input
              type="number"
              step="0.01"
              value={formLaw.standardDailyHours}
              onChange={(e) => handleFieldChange('standardDailyHours', Number(e.target.value))}
              className="w-full px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold tabular-nums"
            />
          </div>
        </div>
      </form>
    </div>
  );
};
