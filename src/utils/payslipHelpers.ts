import { displayCalculationNote } from './payrollDisplay';
import { archivedPeriods, periodId } from './archive';
import {
  AnnualLaw,
  AttendanceRecord,
  CalculatedPayrollResult,
  Employee,
  Workshop,
} from '../types/payroll';
import { PayrollDatabaseSnapshot } from './db';
import {
  calculateMonthlyPayroll,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  resolveAnnualLawForPeriod,
  resolveContractAssignmentForPeriod,
  resolveContractForPeriod,
  resolveSalaryItemConfigsForYear,
} from './payrollEngine';
import { getMonthName, toPersianDigits } from './numberToPersianWords';
import { getJalaliMonthLength } from './jalaliCalendar';

const BASE_SALARY_CODES = new Set(['base_salary', 'BASE_WAGE']);
const STATUTORY_ALLOWANCE_CODES = new Set([
  'seniority_base',
  'grocery',
  'housing',
  'children',
  'marriage',
  'SENIORITY',
  'GROCERY',
  'HOUSING',
  'CHILDREN',
  'MARRIAGE',
]);

/**
 * تفکیک دقیق و یکپارچه اقلام مزایای فیش حقوقی برای گزارش فردی پرسنل
 * با پشتیبانی هم‌زمان از کدهای استاندارد موتور محاسباتی و کدهای قدیمی
 * تضمین: basePay + allowances + overtimeAndOther === sum(earnings)
 */
export function classifyIndividualReportEarnings(
  earnings: Array<{ code: string; amount: number }> = [],
  fallbackBaseSalary = 0
): { basePay: number; allowances: number; overtimeAndOther: number } {
  let hasBaseEntry = false;
  let basePay = 0;
  let allowances = 0;
  let overtimeAndOther = 0;

  for (const item of earnings) {
    const amount = Number(item.amount) || 0;
    if (BASE_SALARY_CODES.has(item.code)) {
      hasBaseEntry = true;
      basePay += amount;
    } else if (STATUTORY_ALLOWANCE_CODES.has(item.code)) {
      allowances += amount;
    } else {
      overtimeAndOther += amount;
    }
  }

  if (!hasBaseEntry && earnings.length === 0) {
    basePay = Number(fallbackBaseSalary) || 0;
  }

  return { basePay, allowances, overtimeAndOther };
}

/**
 * نرمال‌سازی هر خط توضیح جهت تشخیص دقیق خطوط تکراری و مقایسه ایمن
 */
export function normalizeNoteLine(line: string): string {
  return line
    .replace(/^[\s•●▪◦\-–—*]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * همگام‌سازی هوشمند و بدون تکرار توضیحات محاسباتی خودکار فیش حقوقی در فیلد توضیحات فرم کارکرد.
 * - خطوط خودکار قبلی که توسط کاربر تغییر نکرده‌اند با نسخه جدید محاسبه جایگزین می‌شوند.
 * - تمامی یادداشت‌های دستی کاربر و خطوطی که کاربر ویرایش کرده است، دست‌نخورده حفظ می‌شوند.
 * - هیچ خط تکراری به توضیحات اضافه نمی‌شود.
 */
export function syncAutoCalculationNotes(
  currentDescription: string,
  prevAutoNotes: string[] = [],
  nextAutoNotes: string[] = []
): { description: string; syncedAutoNotes: string[] } {
  const cleanedNext = nextAutoNotes
    .map((line) => normalizeNoteLine(line))
    .filter((line) => line.length > 0);

  // حذف تکراری‌های احتمالی درون خود لیست جدید
  const uniqueNext: string[] = [];
  const seenNext = new Set<string>();
  for (const line of cleanedNext) {
    if (!seenNext.has(line)) {
      seenNext.add(line);
      uniqueNext.push(line);
    }
  }

  const prevAutoNormalizedSet = new Set(
    prevAutoNotes.map((line) => normalizeNoteLine(line)).filter(Boolean)
  );

  const rawExistingLines = (currentDescription || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // تفکیک خطوط دستی / ویرایش‌شده کاربر از خطوط صرفاً خودکار قبلی
  const preservedManualLines: string[] = [];
  const preservedManualNormSet = new Set<string>();

  for (const rawLine of rawExistingLines) {
    const norm = normalizeNoteLine(rawLine);
    if (!norm) continue;
    // اگر خط دقیقاً یکی از خطوط خودکار دوره/محاسبه قبلی بوده، توسط نسخه جدید جایگزین می‌شود
    if (prevAutoNormalizedSet.has(norm)) {
      continue;
    }
    // اگر خط دقیقاً برابر یکی از خطوط خودکار جدید است، در بخش خودکار درج خواهد شد (بدون تکرار)
    if (seenNext.has(norm)) {
      continue;
    }
    if (!preservedManualNormSet.has(norm)) {
      preservedManualNormSet.add(norm);
      preservedManualLines.push(rawLine);
    }
  }

  const formattedAutoLines = uniqueNext
    .filter((norm) => !preservedManualNormSet.has(norm))
    .map((line) => `• ${line}`);

  const combinedLines = [...formattedAutoLines, ...preservedManualLines];

  return {
    description: combinedLines.join('\n'),
    syncedAutoNotes: uniqueNext,
  };
}

/**
 * استخراج فهرست یکپارچه و بدون تکرار توضیحات جهت نمایش در کادر «توضیحات فیش»
 * اگر کاربر متن را در فرم کارکرد ویرایش یا تکمیل کرده باشد، نسخه ویرایش‌شده بدون تکرار نمایش داده می‌شود.
 */
export function payrollFooterNotes(payroll: CalculatedPayrollResult) {
  const notes = collectFooterNotes(payroll);
  // Compare rendered lines so old and new forms of the same automatic note appear once.
  const seen = new Set<string>();
  function unique(lines: string[]) {
    return lines.map(displayCalculationNote).filter(line => {
      if (seen.has(line)) return false;
      seen.add(line);
      return true;
    });
  }
  return { autoAndSyncedLines: unique(notes.autoAndSyncedLines), manualExtraLines: unique(notes.manualExtraLines) };
}

function collectFooterNotes(payroll: CalculatedPayrollResult) {
  const { attendance, dynamicExplanations } = payroll;
  const previous = attendance.syncedAutoNotes;
  if (!payroll.isFinalized && previous?.length && dynamicExplanations &&
      previous.join('\n') !== dynamicExplanations.join('\n')) {
    const updated = syncAutoCalculationNotes(attendance.description ?? '', previous, dynamicExplanations);
    return buildUnifiedPayslipNotes(dynamicExplanations, updated.description, updated.syncedAutoNotes);
  }
  return buildUnifiedPayslipNotes(dynamicExplanations, attendance.description, previous);
}

export function buildUnifiedPayslipNotes(
  dynamicExplanations: string[] = [],
  attendanceDescription?: string,
  syncedAutoNotes?: string[]
): { autoAndSyncedLines: string[]; manualExtraLines: string[] } {
  const descLines = (attendanceDescription || '')
    .split(/\r?\n/)
    .map((l) => normalizeNoteLine(l))
    .filter((l) => l.length > 0);

  const dynamicNorms = dynamicExplanations
    .map((l) => normalizeNoteLine(l))
    .filter((l) => l.length > 0);

  // اگر قبلاً توضیحات خودکار به فرم کارکرد منتقل شده و کاربر آن را دیده/ویرایش کرده است،
  // متن داخل attendance.description مرجع اصلی است تا ویرایش‌های کاربر دقیقاً در فیش منعکس شوند.
  if (syncedAutoNotes && syncedAutoNotes.length > 0 && descLines.length > 0) {
    const syncedSet = new Set(syncedAutoNotes.map((l) => normalizeNoteLine(l)).filter(Boolean));
    const autoAndSyncedLines: string[] = [];
    const manualExtraLines: string[] = [];
    const seen = new Set<string>();

    for (const line of descLines) {
      if (seen.has(line)) continue;
      seen.add(line);
      if (syncedSet.has(line)) {
        autoAndSyncedLines.push(line);
      } else {
        manualExtraLines.push(line);
      }
    }

    return { autoAndSyncedLines, manualExtraLines };
  }

  // حالت سازگار با رکوردهای قدیمی قبل از همگام‌سازی: ادغام بدون تکرار
  const seen = new Set<string>();
  const autoAndSyncedLines: string[] = [];
  const manualExtraLines: string[] = [];

  for (const line of dynamicNorms) {
    if (!seen.has(line)) {
      seen.add(line);
      autoAndSyncedLines.push(line);
    }
  }

  for (const line of descLines) {
    if (!seen.has(line)) {
      seen.add(line);
      manualExtraLines.push(line);
    }
  }

  return { autoAndSyncedLines, manualExtraLines };
}

export interface AggregatedReportRow {
  employee: Employee;
  workshop: Workshop;
  contractCode: string;
  contractTitle: string;
  monthsCount: number;
  finalizedMonthsCount: number;
  draftMonthsCount: number;
  totalEffectivePaidDays: number;
  totalActualWorkHours: number;
  weeklyWorkHours: number;
  averageFinalCoefficient: number;
  grossSalary: number;
  insurableSalary: number;
  workerInsurance: number;
  employerInsurance: number;
  unemploymentInsurance: number;
  incomeTax: number;
  loanDeduction: number;
  advanceDeduction: number;
  totalDeductions: number;
  netPayable: number;
  monthlyDetails: CalculatedPayrollResult[];
}

export interface PeriodReportSummary {
  year: number;
  fromMonth: number;
  toMonth: number;
  months: number[];
  periodLabel: string;
  rows: AggregatedReportRow[];
  totals: {
    grossSalary: number;
    workerInsurance: number;
    employerAndUnemploymentIns: number;
    incomeTax: number;
    loansAndAdvances: number;
    totalDeductions: number;
    netPayable: number;
  };
}

/**
 * محاسبه دقیق و مستقل گزارش حقوق، بیمه و مالیات صرفاً بر اساس سوابق واقعی و معتبر ثبت‌شده
 * (کارکرد ثبت موقت، کارکرد ثبت نهایی، فیش حقوقی ثبت موقت یا فیش حقوقی ثبت نهایی)
 * بدون تولید هیچ‌گونه ردیف یا عدد فرضی برای ماه‌های فاقد سابقه و بدون محاسبه تکراری.
 */
export function computePeriodReportRows(params: {
  dbSnapshot: PayrollDatabaseSnapshot;
  reportYear: number;
  fromMonth: number;
  toMonth: number;
  workshopFilter: string;
  fallbackLaw: AnnualLaw;
  employeeIdFilter?: string;
}): PeriodReportSummary {
  const { dbSnapshot, reportYear, workshopFilter, fallbackLaw, employeeIdFilter } = params;
  const startMonth = Math.max(1, Math.min(12, Math.min(params.fromMonth, params.toMonth)));
  const endMonth = Math.max(1, Math.min(12, Math.max(params.fromMonth, params.toMonth)));

  const months: number[] = [];
  for (let m = startMonth; m <= endMonth; m++) {
    months.push(m);
  }

  const reportLaw: AnnualLaw =
    resolveAnnualLawForPeriod(reportYear, dbSnapshot.annualLaws, dbSnapshot.fiscalYears) ||
    fallbackLaw;

  const yearItemConfigs = resolveSalaryItemConfigsForYear(
    reportYear,
    dbSnapshot.salaryItemConfigsByYear,
    dbSnapshot.salaryItemConfigs,
    reportLaw
  );

  const fallbackWorkshop: Workshop = dbSnapshot.workshops[0] || {
    id: 'ws-fallback',
    name: 'کارگاه ثبت‌نشده',
    departmentSubtitle: 'مدیریت منابع انسانی',
    employerName: '—',
    nationalId: '',
    socialSecurityCode: '',
    economicCode: '',
    phone: '',
    address: '',
    description: '',
    isActive: true,
  };

  // ایندکس‌های O(1) جهت حذف پیمایش‌های تودرتو روی پرسنل و ماه‌ها
  const workshopById = new Map<string, Workshop>();
  for (const w of dbSnapshot.workshops) {
    workshopById.set(w.id, w);
  }

  const excluded = archivedPeriods(dbSnapshot);
  const finalizedByKey = new Map<string, PayrollDatabaseSnapshot['finalizedPayslips'][number]>();
  for (const fp of dbSnapshot.finalizedPayslips) {
    if (fp.year === reportYear && !excluded.has(periodId(fp))) {
      finalizedByKey.set(`${fp.employeeId}-${fp.month}`, fp);
    }
  }

  const attendanceByKey = new Map<string, AttendanceRecord>();
  for (const a of dbSnapshot.attendanceRecords) {
    if (a.year === reportYear && !excluded.has(periodId(a))) {
      attendanceByKey.set(`${a.employeeId}-${a.month}`, a);
    }
  }

  const targetEmployees = employeeIdFilter
    ? dbSnapshot.employees.filter((e) => e.id === employeeIdFilter)
    : dbSnapshot.employees;

  const rows: AggregatedReportRow[] = [];

  for (const emp of targetEmployees) {
    const empWorkshop = workshopById.get(emp.workshopId) || fallbackWorkshop;

    const monthlyDetails: CalculatedPayrollResult[] = [];
    const seenMonths = new Set<number>();

    for (const m of months) {
      if (seenMonths.has(m)) continue;

      const key = `${emp.id}-${m}`;
      const finalizedRecord = finalizedByKey.get(key);
      const existingAtt = attendanceByKey.get(key);

      // قانون اساسی بخش ۶: ماه‌هایی که هیچ سابقه واقعی (کارکرد موقت/نهایی یا فیش موقت/نهایی) ندارند،
      // اصلاً نباید در گزارش وارد شوند یا با مقادیر فرضی محاسبه گردند.
      if (!existingAtt && !finalizedRecord) {
        continue;
      }

      const effectiveWorkshopId = finalizedRecord
        ? finalizedRecord.workshopId || finalizedRecord.snapshot?.workshop?.id || emp.workshopId
        : emp.workshopId;

      if (workshopFilter !== 'all' && effectiveWorkshopId !== workshopFilter) {
        continue;
      }

      seenMonths.add(m);

      // اگر اسنپ‌شات فیش نهایی موجود است، مستقیم و بدون محاسبه مجدد بازگردانده می‌شود
      if (finalizedRecord?.snapshot) {
        monthlyDetails.push({
          ...finalizedRecord.snapshot,
          isFinalized: true,
          finalizedAt: finalizedRecord.finalizedAt,
        });
        continue;
      }

      const resolvedAssignment = resolveContractAssignmentForPeriod(emp, reportYear, m);
      const resolvedContract = resolveContractForPeriod(emp, dbSnapshot.contracts, reportYear, m);
      const contractWeeklyHours = resolvedContract?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
      const contractShiftPercent = resolvedContract
        ? getShiftRotationPercent(resolvedContract.shiftRotationType)
        : 0;
      const standardDays = getJalaliMonthLength(reportYear, m);

      const attForCalc: AttendanceRecord = existingAtt || {
        id: `att-${emp.id}-${reportYear}-${m}`,
        employeeId: emp.id,
        year: reportYear,
        month: m,
        standardMonthDays: standardDays,
        weeklyWorkHours: contractWeeklyHours,
        actualWorkDays: standardDays,
        actualWorkHours: Math.round((contractWeeklyHours / 44) * 220),
        overtimeHours: 0,
        undertimeHours: 0,
        missionDays: 0,
        missionHours: 0,
        paidLeaveDays: 0,
        sickLeaveDays: 0,
        unpaidLeaveDays: 0,
        absenceDays: 0,
        officialHolidayDays: 1,
        weeklyPaidFridays: 4,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        nightWorkHours: 0,
        shiftWorkPercent: contractShiftPercent,
        agreedBonus: 0,
        otherBenefits: 0,
        advancePayment: 0,
        otherDeductions: 0,
        description: `پرداخت حقوق ماه ${getMonthName(m)} ${toPersianDigits(reportYear)}`,
      };

      monthlyDetails.push(
        calculateMonthlyPayroll({
          employee: emp,
          workshop: empWorkshop,
          contract: resolvedContract,
          contractAssignment: resolvedAssignment,
          attendance: attForCalc,
          law: reportLaw,
          itemConfigs: yearItemConfigs,
          salaryItemOverrides: dbSnapshot.salaryItemOverrides,
          loans: dbSnapshot.loans,
          finalizedRecord,
        })
      );
    }

    // فقط پرسنلی که در بازه انتخاب‌شده حداقل یک سابقه واقعی دارند در گزارش کلی لحاظ می‌شوند
    if (monthlyDetails.length === 0) {
      continue;
    }

    const latestDetail = monthlyDetails[monthlyDetails.length - 1];
    const finalizedMonthsCount = monthlyDetails.filter((d) => Boolean(d.isFinalized)).length;
    const draftMonthsCount = monthlyDetails.length - finalizedMonthsCount;

    const avgCoeff =
      monthlyDetails.reduce((s, d) => s + d.finalCoefficient, 0) / monthlyDetails.length;

    const resolvedRowWorkshop =
      workshopFilter !== 'all'
        ? workshopById.get(workshopFilter) || latestDetail?.workshop || empWorkshop
        : latestDetail?.workshop || empWorkshop;

    rows.push({
      employee: emp,
      workshop: resolvedRowWorkshop,
      contractCode: latestDetail?.contract?.code || '—',
      contractTitle: latestDetail?.contract?.title || '—',
      monthsCount: monthlyDetails.length,
      finalizedMonthsCount,
      draftMonthsCount,
      totalEffectivePaidDays: Number(
        monthlyDetails.reduce((s, d) => s + d.effectivePaidDays, 0).toFixed(1)
      ),
      totalActualWorkHours: Number(
        monthlyDetails
          .reduce((s, d) => s + (d.attendance.actualWorkHours || 0), 0)
          .toFixed(1)
      ),
      weeklyWorkHours: latestDetail?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS,
      averageFinalCoefficient: avgCoeff,
      grossSalary: monthlyDetails.reduce((s, d) => s + d.grossSalary, 0),
      insurableSalary: monthlyDetails.reduce((s, d) => s + d.insurableSalary, 0),
      workerInsurance: monthlyDetails.reduce((s, d) => s + d.workerInsurance, 0),
      employerInsurance: monthlyDetails.reduce((s, d) => s + d.employerInsurance, 0),
      unemploymentInsurance: monthlyDetails.reduce((s, d) => s + d.unemploymentInsurance, 0),
      incomeTax: monthlyDetails.reduce((s, d) => s + d.incomeTax, 0),
      loanDeduction: monthlyDetails.reduce((s, d) => s + d.loanDeduction, 0),
      advanceDeduction: monthlyDetails.reduce((s, d) => s + d.advanceDeduction, 0),
      totalDeductions: monthlyDetails.reduce((s, d) => s + d.totalDeductions, 0),
      netPayable: monthlyDetails.reduce((s, d) => s + d.netPayable, 0),
      monthlyDetails,
    });
  }

  const totals = {
    grossSalary: rows.reduce((s, r) => s + r.grossSalary, 0),
    workerInsurance: rows.reduce((s, r) => s + r.workerInsurance, 0),
    employerAndUnemploymentIns: rows.reduce(
      (s, r) => s + r.employerInsurance + r.unemploymentInsurance,
      0
    ),
    incomeTax: rows.reduce((s, r) => s + r.incomeTax, 0),
    loansAndAdvances: rows.reduce((s, r) => s + r.loanDeduction + r.advanceDeduction, 0),
    totalDeductions: rows.reduce((s, r) => s + r.totalDeductions, 0),
    netPayable: rows.reduce((s, r) => s + r.netPayable, 0),
  };

  const periodLabel =
    startMonth === 1 && endMonth === 12
      ? `همه ماه‌ها — سال ${toPersianDigits(reportYear)}`
      : startMonth === endMonth
      ? `${getMonthName(startMonth)} ${toPersianDigits(reportYear)}`
      : `${getMonthName(startMonth)} تا ${getMonthName(endMonth)} ${toPersianDigits(reportYear)}`;

  return {
    year: reportYear,
    fromMonth: startMonth,
    toMonth: endMonth,
    months,
    periodLabel,
    rows,
    totals,
  };
}
