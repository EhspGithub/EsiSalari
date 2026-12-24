import {
  AttendanceRecord,
  Employee,
  EmployeeSalaryChangeHistoryEntry,
  EmployeeSalaryItemOverride,
  EmployeeWorkHoursConfig,
  SalaryItemConfig,
} from '../src/types/payroll';
import {
  buildCompactNumericChangeDescriptions,
  buildNumericOverrideChangeLines,
  calculateMonthlyPayroll,
  computeEmployeeWorkHourRates,
  createEmployeeSalaryChangeHistoryEntries,
  resetEmployeeWorkHoursSharedRates,
  resetSalaryOverrides,
  resolveSalaryItemConfigsForYear,
  runAllTwentyTestScenarios,
  syncPersonOverridesFromWorkHoursConfig,
  syncWorkHoursConfigFromPersonOverride,
} from '../src/utils/payrollEngine';
import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db';
import { getJalaliMonthLength } from '../src/utils/jalaliCalendar';

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

function assertCheck(id: string, name: string, condition: boolean, detail: string) {
  results.push({ id, name, passed: Boolean(condition), detail });
}

function makeAttendance(
  employeeId: string,
  year: number,
  month: number,
  overrides: Partial<AttendanceRecord> = {}
): AttendanceRecord {
  const days = getJalaliMonthLength(year, month);
  return {
    id: `att-unify-${employeeId}-${year}-${month}`,
    employeeId,
    year,
    month,
    standardMonthDays: days,
    weeklyWorkHours: 44,
    actualWorkDays: days,
    actualWorkHours: 220,
    overtimeHours: 0,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    officialHolidayDays: 0,
    weeklyPaidFridays: 4,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 0,
    agreedBonus: 0,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: 'تست یکپارچه‌سازی تنظیمات',
    status: 'final',
    isSubmitted: true,
    ...overrides,
  };
}

function applyOverrideSync(
  current: EmployeeSalaryItemOverride[],
  sync: { upsertedOverrides: EmployeeSalaryItemOverride[]; removedOverrideIds: string[] }
): EmployeeSalaryItemOverride[] {
  const removed = new Set(sync.removedOverrideIds);
  let next = current.filter((ov) => !removed.has(ov.id));
  for (const up of sync.upsertedOverrides) {
    const idx = next.findIndex((x) => x.id === up.id);
    if (idx >= 0) {
      next[idx] = up;
    } else {
      next = [up, ...next];
    }
  }
  return next;
}

function getEarning(slip: ReturnType<typeof calculateMonthlyPayroll>, code: string): number {
  return slip.earnings.find((e) => e.code === code)?.amount ?? 0;
}

function runUnificationTests() {
  const snapshot = getDefaultSnapshot();
  const year = 1405;
  const month = 1; // فروردین ۱۴۰۵ (۳۱ روزه)
  const law = snapshot.annualLaws[year];
  const workshop = snapshot.workshops[0];

  // انتخاب دو پرسنل تمام‌وقت تمیز بدون تنظیم اختصاصی اولیه
  const baseContract =
    snapshot.contracts.find((c) => (c.weeklyWorkHours ?? 44) >= 44) ||
    snapshot.contracts[0];

  const empA: Employee = {
    ...snapshot.employees[0],
    id: 'emp-unify-a',
    personnelCode: '9901',
    fullName: 'پرسنل الف تست',
    currentContractId: baseContract.id,
    workHoursConfig: { mode: 'labor_law', referenceYear: year },
  };

  const empB: Employee = {
    ...snapshot.employees[0],
    id: 'emp-unify-b',
    personnelCode: '9902',
    fullName: 'پرسنل ب تست',
    currentContractId: baseContract.id,
    workHoursConfig: { mode: 'labor_law', referenceYear: year },
  };

  let configs: SalaryItemConfig[] = resolveSalaryItemConfigsForYear(
    year,
    snapshot.salaryItemConfigsByYear,
    snapshot.salaryItemConfigs,
    law
  );

  let overrides: EmployeeSalaryItemOverride[] = [];

  // =========================================================================
  // سناریو ۱: تغییر درصد اضافه‌کاری در تنظیمات عمومی (تب ۱) و اثر بر پرسنل فاقد تنظیم اختصاصی
  // =========================================================================
  const baselineRatesA = computeEmployeeWorkHourRates({
    employee: empA,
    contract: baseContract,
    law,
    itemConfigs: configs,
    salaryItemOverrides: overrides,
    year,
    month,
  });

  configs = configs.map((c) =>
    c.code === 'overtime'
      ? {
          ...c,
          ratePercent: 28,
          useCustomAmountOverride: true,
        }
      : c
  );

  // بررسی اینکه resolveSalaryItemConfigsForYear تنظیم عمومی دستی را بازنویسی نکند
  const resolvedAfterGeneralEdit = resolveSalaryItemConfigsForYear(
    year,
    { [year]: configs },
    configs,
    law
  );

  const ratesAAfterGeneral = computeEmployeeWorkHourRates({
    employee: empA,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    year,
    month,
  });

  const attA1 = makeAttendance(empA.id, year, month, { overtimeHours: 10 });
  const slipA1 = calculateMonthlyPayroll({
    employee: empA,
    contract: baseContract,
    workshop,
    law,
    attendance: attA1,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    loans: [],
  });

  const expectedOvertimePayA1 = Math.round(10 * baselineRatesA.normalHourlyRate * 1.28);
  const actualOvertimePayA1 = getEarning(slipA1, 'overtime');

  assertCheck(
    'S1',
    'تغییر درصد اضافه‌کاری در تنظیمات عمومی و اعمال خودکار برای پرسنل فاقد تنظیم اختصاصی',
    ratesAAfterGeneral.overtimeRatePercent === 28 &&
      ratesAAfterGeneral.overtimeSource === 'general' &&
      Math.abs(actualOvertimePayA1 - expectedOvertimePayA1) <= 10,
    `نرخ قبلی=${baselineRatesA.overtimeRatePercent}% -> جدید=${ratesAAfterGeneral.overtimeRatePercent}% (منبع: ${ratesAAfterGeneral.overtimeSource}) | اضافه‌کاری ۱۰ ساعت=${actualOvertimePayA1} (انتظار=${expectedOvertimePayA1})`
  );

  // =========================================================================
  // سناریو ۲: تغییر درصد اضافه‌کاری شخص الف در تب «حقوق و مزایای اشخاص» (تب ۳)
  // و مشاهده همان مقدار در تب «ساعت کار اشخاص» (تب ۲) + ثبت خلاصه تغییرات صرفاً عددی
  // =========================================================================
  const changeLinesS2 = buildNumericOverrideChangeLines({
    itemCode: 'overtime',
    itemTitle: 'اضافه‌کاری',
    prevRatePercent: ratesAAfterGeneral.overtimeRatePercent,
    nextRatePercent: 24,
    prevAmount: ratesAAfterGeneral.overtimeHourlyRate,
    nextAmount: Math.round(ratesAAfterGeneral.normalHourlyRate * 1.24),
  });

  // تغییر صرفاً تیک (بدون تغییر عددی) نباید هیچ سطری تولید کند
  const checkboxOnlyLines = buildNumericOverrideChangeLines({
    itemCode: 'overtime',
    itemTitle: 'اضافه‌کاری',
    prevRatePercent: 24,
    nextRatePercent: 24,
    prevAmount: Math.round(ratesAAfterGeneral.normalHourlyRate * 1.24),
    nextAmount: Math.round(ratesAAfterGeneral.normalHourlyRate * 1.24),
  });

  const ovAOvertime: EmployeeSalaryItemOverride = {
    id: `ov-${empA.id}-overtime-${year}`,
    employeeId: empA.id,
    itemCode: 'overtime',
    scopeType: 'year',
    year,
    ratePercent: 24,
    numericChangeSummary: changeLinesS2,
    updatedAt: '1405/01/15',
    updatedBy: 'مدیر سیستم',
  };
  overrides = [ovAOvertime];

  const syncedWorkHoursA = syncWorkHoursConfigFromPersonOverride({
    employee: empA,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    year,
    itemCode: 'overtime',
    ratePercent: 24,
    nowDate: '1405/01/15',
  });

  let empASynced: Employee = {
    ...empA,
    workHoursConfig: syncedWorkHoursA || empA.workHoursConfig,
  };

  const tab2RatesAfterTab3Edit = computeEmployeeWorkHourRates({
    employee: empASynced,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    year,
    month,
  });

  assertCheck(
    'S2',
    'تغییر درصد اضافه‌کاری در تب حقوق و مزایا و بازتاب فوری در تب ساعت کار + خلاصه صرفاً عددی',
    empASynced.workHoursConfig?.overtimeRatePercent === 24 &&
      tab2RatesAfterTab3Edit.overtimeRatePercent === 24 &&
      tab2RatesAfterTab3Edit.overtimeSource === 'personal' &&
      changeLinesS2.length === 1 &&
      changeLinesS2[0] === 'درصد اضافه‌کاری از ۲۸٪ به ۲۴٪ تغییر یافت.' &&
      checkboxOnlyLines.length === 0,
    `workHoursConfig=${empASynced.workHoursConfig?.overtimeRatePercent}% | محاسبه‌شده=${tab2RatesAfterTab3Edit.overtimeRatePercent}% | خلاصه="${changeLinesS2[0]}" | تست تیک=${checkboxOnlyLines.length}`
  );

  // =========================================================================
  // سناریو ۳: تغییر همان مقدار (و حق مأموریت و جمعه‌کاری) از تب «ساعت کار اشخاص» (تب ۲)
  // و مشاهده همان مقدار در تب «حقوق و مزایای اشخاص» (تب ۳)
  // =========================================================================
  const nextWorkHoursFromTab2: EmployeeWorkHoursConfig = {
    ...(empASynced.workHoursConfig || { mode: 'manual' }),
    mode: 'manual',
    overtimeRateEntryMode: 'percent',
    overtimeRatePercent: 32,
    overtimeMultiplier: 1.32,
    overtimeHourlyRate: Math.round(tab2RatesAfterTab3Edit.normalHourlyRate * 1.32),
    fridayWorkRatePercent: 55,
    fridayWorkMultiplier: 1.55,
    fridayWorkHourlyRate: Math.round(tab2RatesAfterTab3Edit.normalHourlyRate * 1.55),
    missionRate: 850_000,
    missionCalculationBasis: 'daily_salary',
    referenceYear: year,
    updatedAt: '1405/01/16',
  };

  const tab2SyncResult = syncPersonOverridesFromWorkHoursConfig({
    employee: empASynced,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    existingOverrides: overrides,
    nextWorkHoursConfig: nextWorkHoursFromTab2,
    year,
    nowDate: '1405/01/16',
  });

  empASynced = { ...empASynced, workHoursConfig: nextWorkHoursFromTab2 };
  overrides = applyOverrideSync(overrides, tab2SyncResult);

  const tab3OvertimeOv = overrides.find(
    (o) => o.employeeId === empASynced.id && o.itemCode === 'overtime'
  );
  const tab3FridayOv = overrides.find(
    (o) => o.employeeId === empASynced.id && o.itemCode === 'friday_work'
  );
  const tab3MissionOv = overrides.find(
    (o) => o.employeeId === empASynced.id && o.itemCode === 'mission'
  );
  const tab3RatesAfterTab2Edit = computeEmployeeWorkHourRates({
    employee: empASynced,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    year,
    month,
  });

  assertCheck(
    'S3',
    'تغییر اضافه‌کاری، جمعه‌کاری و حق مأموریت در تب ساعت کار و همگام‌سازی فوری در تب حقوق و مزایا',
    tab3OvertimeOv?.ratePercent === 32 &&
      tab3OvertimeOv?.numericChangeSummary?.[0] === 'درصد اضافه‌کاری از ۲۴٪ به ۳۲٪ تغییر یافت.' &&
      tab3FridayOv?.ratePercent === 55 &&
      tab3MissionOv?.customAmount === 850_000 &&
      tab3RatesAfterTab2Edit.overtimeRatePercent === 32 &&
      tab3RatesAfterTab2Edit.fridayWorkRatePercent === 55 &&
      tab3RatesAfterTab2Edit.missionRate === 850_000,
    `تب۳: اضافه‌کاری=${tab3OvertimeOv?.ratePercent}% ("${tab3OvertimeOv?.numericChangeSummary?.[0]}"), جمعه‌کاری=${tab3FridayOv?.ratePercent}%, مأموریت=${tab3MissionOv?.customAmount}`
  );

  // =========================================================================
  // سناریو ۴: ثبت کارکرد و اطمینان از اعمال دقیق مقادیر نهایی در محاسبه فیش
  // =========================================================================
  const attA4 = makeAttendance(empASynced.id, year, month, {
    overtimeHours: 10,
    fridayWorkHours: 5,
    missionDays: 2,
  });
  const slipA4 = calculateMonthlyPayroll({
    employee: empASynced,
    contract: baseContract,
    workshop,
    law,
    attendance: attA4,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overrides,
    loans: [],
  });

  const expectedOt4 = Math.round(10 * tab3RatesAfterTab2Edit.overtimeHourlyRate);
  const expectedFri4 = Math.round(5 * tab3RatesAfterTab2Edit.fridayWorkHourlyRate);
  const expectedMis4 = Math.round(2 * 850_000);
  const actualOt4 = getEarning(slipA4, 'overtime');
  const actualFri4 = getEarning(slipA4, 'friday_work');
  const actualMis4 = getEarning(slipA4, 'mission');

  assertCheck(
    'S4',
    'ثبت کارکرد و اعمال دقیق مقادیر نهایی هماهنگ‌شده در محاسبه فیش حقوقی',
    Math.abs(actualOt4 - expectedOt4) <= 10 &&
      Math.abs(actualFri4 - expectedFri4) <= 10 &&
      actualMis4 === expectedMis4,
    `اضافه‌کاری=${actualOt4} (انتظار=${expectedOt4}) | جمعه‌کاری=${actualFri4} (انتظار=${expectedFri4}) | مأموریت=${actualMis4} (انتظار=${expectedMis4})`
  );

  // =========================================================================
  // سناریو ۵: بازگشت شخص الف به تنظیمات کلی و بررسی هماهنگی هر دو تب و محاسبه فیش
  // =========================================================================
  const targetIds = new Set([empASynced.id]);
  const [empAReset] = resetEmployeeWorkHoursSharedRates(
    [empASynced],
    targetIds,
    undefined,
    snapshot.contracts,
    law
  );
  const overridesAfterReset = resetSalaryOverrides(overrides, year, targetIds);

  const ratesAfterReset = computeEmployeeWorkHourRates({
    employee: empAReset,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overridesAfterReset,
    year,
    month,
  });

  const slipA5 = calculateMonthlyPayroll({
    employee: empAReset,
    contract: baseContract,
    workshop,
    law,
    attendance: attA4,
    itemConfigs: resolvedAfterGeneralEdit,
    salaryItemOverrides: overridesAfterReset,
    loans: [],
  });

  const actualOt5 = getEarning(slipA5, 'overtime');

  assertCheck(
    'S5',
    'بازگشت به تنظیمات کلی و پاک‌سازی کامل overrideهای هر دو تب و اعمال آخرین تنظیمات عمومی',
    empAReset.workHoursConfig?.mode === 'labor_law' &&
      empAReset.workHoursConfig?.overtimeRatePercent === undefined &&
      empAReset.workHoursConfig?.fridayWorkRatePercent === undefined &&
      empAReset.workHoursConfig?.missionRate === undefined &&
      overridesAfterReset.filter((o) => o.employeeId === empAReset.id).length === 0 &&
      ratesAfterReset.overtimeRatePercent === 28 &&
      ratesAfterReset.overtimeSource === 'general' &&
      Math.abs(actualOt5 - Math.round(10 * ratesAfterReset.normalHourlyRate * 1.28)) <= 10,
    `mode=${empAReset.workHoursConfig?.mode} | overtime=${ratesAfterReset.overtimeRatePercent}% (منبع=${ratesAfterReset.overtimeSource}) | فیش اضافه‌کاری=${actualOt5}`
  );

  // =========================================================================
  // سناریو ۶: تغییر مجدد تنظیمات عمومی (۲۸٪ -> ۳۶٪) و اطمینان از حفظ تنظیمات اختصاصی شخص ب (۲۲٪)
  // =========================================================================
  const ovBPersonal: EmployeeSalaryItemOverride = {
    id: `ov-${empB.id}-overtime-${year}`,
    employeeId: empB.id,
    itemCode: 'overtime',
    scopeType: 'year',
    year,
    ratePercent: 22,
    numericChangeSummary: ['درصد اضافه‌کاری از ۲۸٪ به ۲۲٪ تغییر یافت.'],
    updatedAt: '1405/01/17',
    updatedBy: 'مدیر سیستم',
  };
  const empBWithPersonal: Employee = {
    ...empB,
    workHoursConfig: syncWorkHoursConfigFromPersonOverride({
      employee: empB,
      contract: baseContract,
      law,
      itemConfigs: resolvedAfterGeneralEdit,
      salaryItemOverrides: [ovBPersonal],
      year,
      itemCode: 'overtime',
      ratePercent: 22,
      nowDate: '1405/01/17',
    }),
  };

  const configsUpdatedTo36 = resolvedAfterGeneralEdit.map((c) =>
    c.code === 'overtime'
      ? { ...c, ratePercent: 36, useCustomAmountOverride: true }
      : c
  );

  const ratesAUnder36 = computeEmployeeWorkHourRates({
    employee: empAReset,
    contract: baseContract,
    law,
    itemConfigs: configsUpdatedTo36,
    salaryItemOverrides: [ovBPersonal],
    year,
    month,
  });
  const ratesBUnder36 = computeEmployeeWorkHourRates({
    employee: empBWithPersonal,
    contract: baseContract,
    law,
    itemConfigs: configsUpdatedTo36,
    salaryItemOverrides: [ovBPersonal],
    year,
    month,
  });

  assertCheck(
    'S6',
    'تغییر مجدد تنظیمات عمومی: اعمال برای شخص بدون override (الف=۳۶٪) و حفظ کامل override شخص ب (۲۲٪)',
    ratesAUnder36.overtimeRatePercent === 36 &&
      ratesAUnder36.overtimeSource === 'general' &&
      ratesBUnder36.overtimeRatePercent === 22 &&
      ratesBUnder36.overtimeSource === 'personal',
    `پرسنل الف (عمومی)=${ratesAUnder36.overtimeRatePercent}% (${ratesAUnder36.overtimeSource}) | پرسنل ب (اختصاصی)=${ratesBUnder36.overtimeRatePercent}% (${ratesBUnder36.overtimeSource})`
  );

  // =========================================================================
  // سناریو ۷: بررسی ضرایب شب‌کاری (night_work)، نوبت‌کاری (shift_work) و سایر فوق‌العاده‌ها
  // =========================================================================
  const configsWithNightAndShift = configsUpdatedTo36.map((c) => {
    if (c.code === 'night_work') {
      return { ...c, ratePercent: 30, useCustomAmountOverride: true };
    }
    if (c.code === 'shift_work') {
      return { ...c, ratePercent: 18, useCustomAmountOverride: true };
    }
    if (c.code === 'mission') {
      return { ...c, defaultAmount: 650_000, useCustomAmountOverride: true };
    }
    return c;
  });

  const shiftContract = {
    ...baseContract,
    id: 'cnt-shift-unify',
    shiftRotationType: 'morning_evening' as const,
    verifiedShiftRotation: true,
  };

  // ۷-الف: شخص الف (بدون override) از تنظیمات عمومی شب‌کاری ۳۰٪، نوبت‌کاری ۱۸٪ و مأموریت ۶۵۰,۰۰۰ پیروی کند
  const ratesA7 = computeEmployeeWorkHourRates({
    employee: empAReset,
    contract: shiftContract,
    law,
    itemConfigs: configsWithNightAndShift,
    salaryItemOverrides: [],
    year,
    month,
  });

  const attA7 = makeAttendance(empAReset.id, year, month, {
    nightWorkHours: 10,
    shiftWorkPercent: 0, // با وجود ۰ در کارکرد، چون قرارداد نوبت‌کاری تأییدشده دارد باید ۱۸٪ عمومی اعمال شود
    missionDays: 2,
  });
  const slipA7 = calculateMonthlyPayroll({
    employee: empAReset,
    contract: shiftContract,
    workshop,
    law,
    attendance: attA7,
    itemConfigs: configsWithNightAndShift,
    salaryItemOverrides: [],
    loans: [],
  });

  const actualNightA7 = getEarning(slipA7, 'night_work');
  const actualShiftA7 = getEarning(slipA7, 'shift_work');
  const actualMisA7 = getEarning(slipA7, 'mission');
  const expectedNightA7 = Math.round(10 * ratesA7.normalHourlyRate * 0.3);
  const expectedShiftA7 = Math.round(slipA7.payableBaseSalary * 0.18);

  // ۷-ب: شخص ب با override اختصاصی شب‌کاری ۲۵٪ و نوبت‌کاری ۲۲.۵٪ + خلاصه فارسی تغییرات
  const nightSummary = buildNumericOverrideChangeLines({
    itemCode: 'night_work',
    itemTitle: 'فوق‌العاده شب‌کاری',
    prevRatePercent: 30,
    nextRatePercent: 25,
  });
  const shiftSummary = buildNumericOverrideChangeLines({
    itemCode: 'shift_work',
    itemTitle: 'فوق‌العاده نوبت‌کاری',
    prevRatePercent: 18,
    nextRatePercent: 22.5,
  });

  const overridesB7: EmployeeSalaryItemOverride[] = [
    {
      id: `ov-${empB.id}-night_work-${year}`,
      employeeId: empB.id,
      itemCode: 'night_work',
      scopeType: 'year',
      year,
      ratePercent: 25,
      numericChangeSummary: nightSummary,
      updatedAt: '1405/01/18',
      updatedBy: 'مدیر سیستم',
    },
    {
      id: `ov-${empB.id}-shift_work-${year}`,
      employeeId: empB.id,
      itemCode: 'shift_work',
      scopeType: 'year',
      year,
      ratePercent: 22.5,
      numericChangeSummary: shiftSummary,
      updatedAt: '1405/01/18',
      updatedBy: 'مدیر سیستم',
    },
  ];

  const ratesB7 = computeEmployeeWorkHourRates({
    employee: empB,
    contract: shiftContract,
    law,
    itemConfigs: configsWithNightAndShift,
    salaryItemOverrides: overridesB7,
    year,
    month,
  });

  const slipB7 = calculateMonthlyPayroll({
    employee: empB,
    contract: shiftContract,
    workshop,
    law,
    attendance: makeAttendance(empB.id, year, month, {
      nightWorkHours: 10,
      shiftWorkPercent: 10,
    }),
    itemConfigs: configsWithNightAndShift,
    salaryItemOverrides: overridesB7,
    loans: [],
  });

  const actualNightB7 = getEarning(slipB7, 'night_work');
  const actualShiftB7 = getEarning(slipB7, 'shift_work');
  const expectedNightB7 = Math.round(10 * ratesB7.normalHourlyRate * 0.25);
  const expectedShiftB7 = Math.round(slipB7.payableBaseSalary * 0.225);

  assertCheck(
    'S7',
    'ضرایب شب‌کاری، نوبت‌کاری و حق مأموریت در سطوح عمومی و اختصاصی + محاسبه دقیق فیش و خلاصه عددی',
    ratesA7.nightWorkRatePercent === 30 &&
      ratesA7.nightWorkSource === 'general' &&
      ratesA7.shiftWorkRatePercent === 18 &&
      ratesA7.shiftWorkSource === 'general' &&
      ratesA7.missionRate === 650_000 &&
      Math.abs(actualNightA7 - expectedNightA7) <= 10 &&
      Math.abs(actualShiftA7 - expectedShiftA7) <= 10 &&
      actualMisA7 === 1_300_000 &&
      ratesB7.nightWorkRatePercent === 25 &&
      ratesB7.nightWorkSource === 'personal' &&
      ratesB7.shiftWorkRatePercent === 22.5 &&
      ratesB7.shiftWorkSource === 'personal' &&
      Math.abs(actualNightB7 - expectedNightB7) <= 10 &&
      Math.abs(actualShiftB7 - expectedShiftB7) <= 10 &&
      nightSummary[0] === 'درصد شب‌کاری از ۳۰٪ به ۲۵٪ تغییر یافت.' &&
      shiftSummary[0] === 'ضریب فوق‌العاده نوبت‌کاری از ۱۸٪ به ۲۲.۵٪ تغییر یافت.',
    `عمومی(الف): شب‌کاری=${ratesA7.nightWorkRatePercent}% (${actualNightA7}), نوبت‌کاری=${ratesA7.shiftWorkRatePercent}% (${actualShiftA7}), مأموریت=${actualMisA7} | اختصاصی(ب): شب‌کاری=${ratesB7.nightWorkRatePercent}% (${actualNightB7}), نوبت‌کاری=${ratesB7.shiftWorkRatePercent}% (${actualShiftB7}) | خلاصه="${nightSummary[0]}" / "${shiftSummary[0]}"`
  );

  // =========================================================================
  // سناریو ۸: ثبت تاریخچه واقعی از هر دو تب (حقوق و مزایای اشخاص + ساعت کار اشخاص)
  // با فرمت کوتاه و بدون عبارات اضافه، و عدم ثبت تغییر تیک‌ها
  // =========================================================================
  let persistedHistory: EmployeeSalaryChangeHistoryEntry[] = [];

  // تغییر ۱ از تب ۳ (حقوق و مزایای اشخاص): درصد اضافه‌کاری ۴۰٪ -> ۲۴٪
  const h1 = createEmployeeSalaryChangeHistoryEntries({
    employeeId: empA.id,
    year,
    itemCode: 'overtime',
    itemTitle: 'اضافه‌کاری',
    changeDate: '1405/01/10',
    sourceTab: 'person_items',
    createdAtIso: '2026-03-30T08:00:00.000Z',
    descriptions: buildCompactNumericChangeDescriptions({
      itemCode: 'overtime',
      itemTitle: 'اضافه‌کاری',
      prevRatePercent: 40,
      nextRatePercent: 24,
    }),
  });
  // تغییر ۲ از تب ۳: درصد حق اولاد ۱۰٪ -> ۱۵٪، شب‌کاری ۳۵٪ -> ۳۰٪، نوبت‌کاری ۱۵٪ -> ۲۲.۵٪
  const h2 = [
    ...createEmployeeSalaryChangeHistoryEntries({
      employeeId: empA.id,
      year,
      itemCode: 'children',
      itemTitle: 'حق اولاد',
      changeDate: '1405/01/11',
      sourceTab: 'person_items',
      createdAtIso: '2026-03-31T08:00:00.000Z',
      descriptions: buildCompactNumericChangeDescriptions({
        itemCode: 'children',
        itemTitle: 'حق اولاد',
        prevRatePercent: 10,
        nextRatePercent: 15,
      }),
    }),
    ...createEmployeeSalaryChangeHistoryEntries({
      employeeId: empA.id,
      year,
      itemCode: 'night_work',
      itemTitle: 'فوق‌العاده شب‌کاری',
      changeDate: '1405/01/12',
      sourceTab: 'person_items',
      createdAtIso: '2026-04-01T08:00:00.000Z',
      descriptions: buildCompactNumericChangeDescriptions({
        itemCode: 'night_work',
        itemTitle: 'فوق‌العاده شب‌کاری',
        prevRatePercent: 35,
        nextRatePercent: 30,
      }),
    }),
    ...createEmployeeSalaryChangeHistoryEntries({
      employeeId: empA.id,
      year,
      itemCode: 'shift_work',
      itemTitle: 'فوق‌العاده نوبت‌کاری',
      changeDate: '1405/01/13',
      sourceTab: 'person_items',
      createdAtIso: '2026-04-02T08:00:00.000Z',
      descriptions: buildCompactNumericChangeDescriptions({
        itemCode: 'shift_work',
        itemTitle: 'فوق‌العاده نوبت‌کاری',
        prevRatePercent: 15,
        nextRatePercent: 22.5,
      }),
    }),
  ];
  // تغییر صرفاً تیک (مقدار عددی بدون تغییر) نباید هیچ رکوردی تولید کند
  const hCheckbox = buildCompactNumericChangeDescriptions({
    itemCode: 'overtime',
    itemTitle: 'اضافه‌کاری',
    prevRatePercent: 24,
    nextRatePercent: 24,
  });

  // تغییر ۳ از تب ۲ (ساعت کار اشخاص): اضافه‌کاری ۲۴٪ -> ۳۲٪ و مأموریت -> ۹۰۰٬۰۰۰ تومان
  const empAForTab2Hist: Employee = {
    ...empA,
    workHoursConfig: {
      mode: 'manual',
      overtimeRateEntryMode: 'percent',
      overtimeRatePercent: 24,
      overtimeMultiplier: 1.24,
      referenceYear: year,
    },
  };
  const tab2HistSync = syncPersonOverridesFromWorkHoursConfig({
    employee: empAForTab2Hist,
    contract: baseContract,
    law,
    itemConfigs: resolvedAfterGeneralEdit,
    existingOverrides: [
      {
        id: `ov-${empA.id}-overtime-${year}`,
        employeeId: empA.id,
        itemCode: 'overtime',
        scopeType: 'year',
        year,
        ratePercent: 24,
        updatedAt: '1405/01/10',
        updatedBy: 'مدیر سیستم',
      },
    ],
    nextWorkHoursConfig: {
      mode: 'manual',
      overtimeRateEntryMode: 'percent',
      overtimeRatePercent: 32,
      overtimeMultiplier: 1.32,
      overtimeHourlyRate: Math.round(baselineRatesA.normalHourlyRate * 1.32),
      missionRate: 900_000,
      missionCalculationBasis: 'daily_salary',
      referenceYear: year,
      updatedAt: '1405/01/20',
    },
    year,
    nowDate: '1405/01/20',
    createdAtIso: '2026-04-09T10:00:00.000Z',
  });

  persistedHistory = [...tab2HistSync.historyEntries, ...h2, ...h1];

  assertCheck(
    'S8',
    'ثبت تاریخچه واقعی از هر دو تب (حقوق و مزایا + ساعت کار) با فرمت کوتاه و حذف تغییر تیک‌ها',
    h1[0]?.changeDescription === 'درصد اضافه‌کاری: از ۴۰٪ به ۲۴٪' &&
      h2[0]?.changeDescription === 'درصد حق اولاد: از ۱۰٪ به ۱۵٪' &&
      h2[1]?.changeDescription === 'درصد شب‌کاری: از ۳۵٪ به ۳۰٪' &&
      h2[2]?.changeDescription === 'ضریب نوبت‌کاری: از ۱۵٪ به ۲۲.۵٪' &&
      hCheckbox.length === 0 &&
      tab2HistSync.historyEntries.some(
        (e) => e.sourceTab === 'work_hours' && e.changeDescription === 'درصد اضافه‌کاری: از ۲۴٪ به ۳۲٪'
      ) &&
      tab2HistSync.historyEntries.some(
        (e) =>
          e.sourceTab === 'work_hours' &&
          e.itemCode === 'mission' &&
          e.changeDescription.includes('نرخ حق مأموریت:') &&
          e.changeDescription.includes('۹۰۰,۰۰۰')
      ) &&
      !persistedHistory.some((e) => e.changeDescription.includes('تغییر یافت')),
    `تعداد رکوردهای پرسنل الف=${persistedHistory.length} | نمونه تب۳="${h1[0]?.changeDescription}" | نمونه تب۲="${tab2HistSync.historyEntries[0]?.changeDescription}"`
  );

  // =========================================================================
  // سناریو ۹: استقلال تاریخچه هر پرسنل + ترتیب جدیدترین به قدیمی‌ترین + نگهداری چند تغییر روی یک پارامتر
  // =========================================================================
  const empAHistorySorted = persistedHistory
    .filter((e) => e.employeeId === empA.id)
    .slice()
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  const empBHistoryEmpty = persistedHistory.filter((e) => e.employeeId === empB.id);
  const overtimeHistoryForA = empAHistorySorted.filter((e) => e.itemCode === 'overtime');

  assertCheck(
    'S9',
    'استقلال تاریخچه پرسنل، ترتیب جدیدترین به قدیمی‌ترین و ثبت چند تغییر متوالی روی یک پارامتر',
    empBHistoryEmpty.length === 0 &&
      empAHistorySorted[0]?.changeDate === '1405/01/20' &&
      empAHistorySorted[empAHistorySorted.length - 1]?.changeDate === '1405/01/10' &&
      overtimeHistoryForA.length === 2 &&
      overtimeHistoryForA[0].changeDescription === 'درصد اضافه‌کاری: از ۲۴٪ به ۳۲٪' &&
      overtimeHistoryForA[1].changeDescription === 'درصد اضافه‌کاری: از ۴۰٪ به ۲۴٪',
    `تاریخچه پرسنل ب=${empBHistoryEmpty.length} (خالی) | جدیدترین الف=${empAHistorySorted[0]?.changeDate} (${empAHistorySorted[0]?.changeDescription}) | قدیمی‌ترین الف=${empAHistorySorted[empAHistorySorted.length - 1]?.changeDate}`
  );

  // =========================================================================
  // سناریو ۱۰: ماندگاری تاریخچه در دیتابیس و حفظ آن در migrateDatabaseSnapshot حتی پس از بازگشت به تنظیمات کلی
  // =========================================================================
  const migratedSnap = migrateDatabaseSnapshot({
    ...snapshot,
    employeeSalaryChangeHistory: persistedHistory,
  });

  assertCheck(
    'S10',
    'ذخیره‌سازی و بازیابی سالم تاریخچه تغییرات پرسنل در پایگاه داده و مهاجرت دیتابیس',
    Array.isArray(migratedSnap.employeeSalaryChangeHistory) &&
      migratedSnap.employeeSalaryChangeHistory.length === persistedHistory.length &&
      migratedSnap.employeeSalaryChangeHistory[0]?.changeDescription === persistedHistory[0]?.changeDescription,
    `تعداد رکورد پس از مهاجرت دیتابیس=${migratedSnap.employeeSalaryChangeHistory?.length}`
  );

  // =========================================================================
  // تست رگرسیون: اجرای کامل تمام سناریوهای رسمی موتور محاسبات (۵۴ سناریو)
  // =========================================================================
  const engineConfigs = snapshot.salaryItemConfigsByYear?.[year] || snapshot.salaryItemConfigs;
  const engineScenarios = runAllTwentyTestScenarios(
    law,
    workshop,
    engineConfigs,
    snapshot.employees[0],
    snapshot.contracts
  );
  const failedEngine = engineScenarios.filter((s) => !s.passed);
  assertCheck(
    'REG',
    `تست رگرسیون کامل موتور محاسبات (${engineScenarios.length} سناریوی رسمی)`,
    failedEngine.length === 0,
    failedEngine.length === 0
      ? `تمامی ${engineScenarios.length}/${engineScenarios.length} سناریوی موتور محاسبات پاس شد.`
      : `شکست در سناریوها: ${failedEngine.map((f) => `${f.id}: ${f.title}`).join(' | ')}`
  );

  // چاپ نتایج
  let passedCount = 0;
  for (const r of results) {
    if (r.passed) passedCount++;
    console.log(`${r.passed ? 'PASS' : 'FAIL'} [${r.id}] ${r.name}`);
    console.log(`   ↳ ${r.detail}`);
  }
  console.log(`\nSUMMARY: ${passedCount}/${results.length} passed.`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runUnificationTests();
