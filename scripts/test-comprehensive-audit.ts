import {
  AttendanceRecord,
  Employee,
  EmployeeLoan,
  EmploymentContractTemplate,
  FinalizedPayslipRecord,
  Workshop,
} from '../src/types/payroll';
import {
  calculateEndOfServiceSettlement,
  calculateMonthlyPayroll,
  computeSuggestedRenewalDates,
  getDefaultEndOfMonthJalaliDate,
  runAllTwentyTestScenarios,
} from '../src/utils/payrollEngine';
import {
  applyEarlySettlementToLoan,
  applyForgivenessToLoan,
  applyPayrollFinalizationToLoans,
  createLoanFacility,
  formatJalaliDateString,
} from '../src/utils/loanEngine';
import { getJalaliMonthLength, isJalaliLeapYear } from '../src/utils/jalaliCalendar';
import { computePeriodReportRows } from '../src/utils/payslipHelpers';
import {
  cleanupDemoDataSnapshot,
  getDefaultSnapshot,
  migrateDatabaseSnapshot,
  PayrollDatabaseSnapshot,
} from '../src/utils/db';
import { formatToman, numberToPersianWords } from '../src/utils/numberToPersianWords';

interface AuditTestCase {
  category: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: AuditTestCase[] = [];

function check(category: string, name: string, condition: boolean, detail: string) {
  results.push({ category, name, passed: Boolean(condition), detail });
}

function makeBaseAttendance(
  employeeId: string,
  year: number,
  month: number,
  overrides: Partial<AttendanceRecord> = {}
): AttendanceRecord {
  const days = getJalaliMonthLength(year, month);
  return {
    id: `att-${employeeId}-${year}-${month}`,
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
    description: 'تست ممیزی مهندسی',
    status: 'final',
    isSubmitted: true,
    ...overrides,
  };
}

function runAuditSuite() {
  const baseDb = getDefaultSnapshot();
  const law1405 = baseDb.annualLaws[1405];
  const configs1405 = baseDb.salaryItemConfigsByYear?.[1405] || baseDb.salaryItemConfigs;
  const wsA: Workshop = baseDb.workshops[0];
  const wsB: Workshop = baseDb.workshops[1] || {
    ...wsA,
    id: 'ws-audit-b',
    name: 'کارگاه ممیزی دوم',
    isSeedData: false,
  };

  // =========================================================================
  // 1. Built-in 54 Payroll Engine Regression Scenarios
  // =========================================================================
  const engineScenarios = runAllTwentyTestScenarios(
    law1405,
    wsA,
    configs1405,
    baseDb.employees[0],
    baseDb.contracts
  );
  const failedEngine = engineScenarios.filter((s) => !s.passed);
  check(
    'موتور محاسبات حقوق',
    `اجرای کامل ${engineScenarios.length} سناریوی رسمی موتور محاسبات`,
    failedEngine.length === 0,
    failedEngine.length === 0
      ? `تمامی ${engineScenarios.length}/${engineScenarios.length} سناریو با موفقیت کامل پاس شد.`
      : `تعداد ${failedEngine.length} سناریو شکست خورد: ${failedEngine.map((f) => f.id).join(', ')}`
  );

  // =========================================================================
  // 2. Independent Mathematical Verification (Full-Time, Part-Time, Hourly, Mid-Month, Caps)
  // =========================================================================
  const ftContract: EmploymentContractTemplate = {
    ...baseDb.contracts[0],
    id: 'cnt-audit-ft',
    title: 'قرارداد تمام‌وقت قانون کار ممیزی',
    method: 'labor_law',
    contractType: 'full_time',
    payBasis: 'monthly',
    weeklyWorkHours: 44,
    dailyWorkHours: 7.3333,
    workingDaysPerWeek: 6,
    partTimeCoefficient: 1,
    shiftRotationType: 'fixed',
    shiftPattern: 'fixed_morning',
    baseMonthlySalary: law1405.minMonthlyWage,
    seniorityMonthlySalary: 0,
    isSeedData: false,
  };

  const empAudit: Employee = {
    ...baseDb.employees[0],
    id: 'emp-audit-1',
    personnelCode: 'AUD-01',
    fullName: 'رضا ممیزی',
    firstName: 'رضا',
    lastName: 'ممیزی',
    workshopId: wsA.id,
    currentContractId: ftContract.id,
    maritalStatus: 'married',
    childrenCount: 2,
    previousYearsExperience: 0,
    taxExemptionStatus: 'normal',
    isActive: true,
    isSeedData: false,
    contractHistory: [],
  };

  const att30 = makeBaseAttendance(empAudit.id, 1405, 7, {
    standardMonthDays: 30,
    actualWorkDays: 30,
    actualWorkHours: 220,
    overtimeHours: 10,
    nightWorkHours: 5,
    fridayWorkHours: 4,
    missionDays: 2,
  });

  const allActiveConfigs1405 = configs1405.map((cfg) =>
    ['overtime', 'night_work', 'friday_work', 'mission'].includes(cfg.code)
      ? { ...cfg, isActive: true, showInPayslip: true }
      : cfg
  );

  const ftRes = calculateMonthlyPayroll({
    employee: empAudit,
    workshop: wsA,
    contract: ftContract,
    attendance: att30,
    law: law1405,
    itemConfigs: allActiveConfigs1405,
    salaryItemOverrides: [],
    loans: [],
  });

  const expectedBase30 = Math.round(law1405.minDailyWage * 30);
  const expectedWorkerIns = Math.round(ftRes.insurableSalary * (law1405.workerInsuranceRate / 100));
  const expectedEmployerIns = Math.round(ftRes.insurableSalary * (law1405.employerInsuranceRate / 100));
  const expectedUnempIns = Math.round(ftRes.insurableSalary * (law1405.unemploymentInsuranceRate / 100));
  const expectedNet = Math.max(0, ftRes.grossSalary - ftRes.totalDeductions);
  const otItem = ftRes.earnings.find((e) => e.code === 'overtime')?.amount || 0;
  const nightItem = ftRes.earnings.find((e) => e.code === 'night_work')?.amount || 0;
  const fridayItem = ftRes.earnings.find((e) => e.code === 'friday_work')?.amount || 0;
  const missionItem = ftRes.earnings.find((e) => e.code === 'mission')?.amount || 0;

  check(
    'محاسبات مستقل مالی',
    'تطابق کامل مزد پایه، بیمه ۷٪/۲۰٪/۳٪ و خالص پرداختی تمام‌وقت با اضافه‌کاری، شب‌کاری، جمعه‌کاری و مأموریت',
    Math.abs((ftRes.earnings.find((e) => e.code === 'base_salary')?.amount || 0) - expectedBase30) <= 5 &&
      ftRes.workerInsurance === expectedWorkerIns &&
      ftRes.employerInsurance === expectedEmployerIns &&
      ftRes.unemploymentInsurance === expectedUnempIns &&
      ftRes.netPayable === expectedNet &&
      otItem > 0 &&
      nightItem > 0 &&
      fridayItem > 0 &&
      missionItem > 0,
    `خالص=${ftRes.netPayable}، اضافه‌کاری=${otItem}، شب‌کاری=${nightItem}، جمعه‌کاری=${fridayItem}، مأموریت=${missionItem}، بیمه کارگر=${ftRes.workerInsurance}`
  );

  // Mid-month entry (22/30 days) — ensure proportional scaling and zero double deduction
  const attMid = makeBaseAttendance(empAudit.id, 1405, 7, {
    standardMonthDays: 30,
    actualWorkDays: 22,
    actualWorkHours: 161,
  });
  const midRes = calculateMonthlyPayroll({
    employee: empAudit,
    workshop: wsA,
    contract: ftContract,
    attendance: attMid,
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [],
  });
  const midBase = midRes.earnings.find((e) => e.code === 'base_salary')?.amount || 0;
  const expectedMidBase = Math.round((expectedBase30 * 22) / 30);
  check(
    'محاسبات مستقل مالی',
    'تناسب دقیق کارکرد میان‌ماه (۲۲ روز از ۳۰ روز) بدون کسر مضاعف',
    Math.abs(midBase - expectedMidBase) <= 50 && midRes.workDeficitDeduction === 0,
    `پایه ۲۲ روز=${midBase} (انتظار ~${expectedMidBase})، کسر کسری کار=${midRes.workDeficitDeduction}`
  );

  // High-salary employee: verify 7x Social Security cap & progressive tax & employer-discretion tax exemption
  const highSalaryContract: EmploymentContractTemplate = {
    ...ftContract,
    id: 'cnt-audit-high',
    method: 'custom_employer',
    baseMonthlySalary: 180_000_000,
  };
  const highResNormal = calculateMonthlyPayroll({
    employee: { ...empAudit, taxExemptionStatus: 'normal', currentContractId: highSalaryContract.id },
    workshop: wsA,
    contract: highSalaryContract,
    attendance: makeBaseAttendance(empAudit.id, 1405, 7),
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [],
  });
  const maxCap30 = Math.round(law1405.minDailyWage * 7 * 30);
  const highResExempt = calculateMonthlyPayroll({
    employee: {
      ...empAudit,
      taxExemptionStatus: 'employer_discretion',
      currentContractId: highSalaryContract.id,
    },
    workshop: wsA,
    contract: highSalaryContract,
    attendance: makeBaseAttendance(empAudit.id, 1405, 7),
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [],
  });

  check(
    'محاسبات مستقل مالی',
    'اعمال دقیق سقف ۷ برابر حداقل دستمزد برای بیمه تأمین اجتماعی و معافیت مالیاتی با تشخیص کارفرما',
    highResNormal.insurableSalary === maxCap30 &&
      highResNormal.incomeTax > 0 &&
      highResExempt.incomeTax === 0 &&
      highResExempt.workerInsurance === highResNormal.workerInsurance,
    `مشمول بیمه=${highResNormal.insurableSalary} (سقف ۳۰ روزه=${maxCap30})، مالیات عادی=${highResNormal.incomeTax}، مالیات معاف=${highResExempt.incomeTax}`
  );

  // =========================================================================
  // 3. Bug Fix Verification — Jalali Leap Years (Esfand 30 in 1403 & 1408)
  // =========================================================================
  const esfand1403 = getDefaultEndOfMonthJalaliDate(1403, 12);
  const esfand1408 = getDefaultEndOfMonthJalaliDate(1408, 12);
  const esfand1405 = getDefaultEndOfMonthJalaliDate(1405, 12);
  const loanDate1403 = formatJalaliDateString(1403, 12, 30);
  const loanDate1405 = formatJalaliDateString(1405, 12, 30);
  const renewal1408 = computeSuggestedRenewalDates('1407/12/29', 1408);

  check(
    'تقویم شمسی و سال کبیسه',
    'محاسبه دقیق ۳۰ اسفند در سال‌های کبیسه ۱۴۰۳ و ۱۴۰۸ در تاریخ صدور، سررسید اقساط و تمدید قرارداد',
    isJalaliLeapYear(1403) &&
      isJalaliLeapYear(1408) &&
      !isJalaliLeapYear(1405) &&
      esfand1403 === '1403/12/30' &&
      esfand1408 === '1408/12/30' &&
      esfand1405 === '1405/12/29' &&
      loanDate1403 === '1403/12/30' &&
      loanDate1405 === '1405/12/29' &&
      renewal1408.startDate === '1408/01/01' &&
      renewal1408.endDate === '1408/12/30',
    `1403=${esfand1403}, 1408=${esfand1408}, 1405=${esfand1405}, renewal1408=${renewal1408.startDate}..${renewal1408.endDate}`
  );

  // =========================================================================
  // 4. Bug Fix Verification — Multi-Installment Same-Loan Remaining Balance & Loan Lifecycle
  // =========================================================================
  let auditLoan: EmployeeLoan = createLoanFacility({
    employee: empAudit,
    type: 'loan',
    title: 'وام ضروری ممیزی',
    totalAmount: 10_000_000,
    paymentDate: '1405/01/01',
    installmentsCount: 5,
    startYear: 1405,
    startMonth: 1,
    intervalMonths: 1,
  });

  const attMultiLoan = makeBaseAttendance(empAudit.id, 1405, 2, {
    loanInstallmentDeductions: [
      {
        loanId: auditLoan.id,
        installmentId: auditLoan.installments![0].id,
        installmentNumber: 1,
        facilityType: 'loan',
        loanTitle: auditLoan.title,
        dueDate: auditLoan.installments![0].dueDate,
        scheduledAmount: 2_000_000,
        availableBalanceBeforeDeduction: 2_000_000,
        enabled: true,
        deductionAmount: 2_000_000,
      },
      {
        loanId: auditLoan.id,
        installmentId: auditLoan.installments![1].id,
        installmentNumber: 2,
        facilityType: 'loan',
        loanTitle: auditLoan.title,
        dueDate: auditLoan.installments![1].dueDate,
        scheduledAmount: 2_000_000,
        availableBalanceBeforeDeduction: 2_000_000,
        enabled: true,
        deductionAmount: 2_000_000,
      },
    ],
  });

  const multiLoanRes = calculateMonthlyPayroll({
    employee: empAudit,
    workshop: wsA,
    contract: ftContract,
    attendance: attMultiLoan,
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [auditLoan],
  });

  const remAfterInst1 = multiLoanRes.facilityDeductions?.[0]?.remainingBalanceAfterDeduction;
  const remAfterInst2 = multiLoanRes.facilityDeductions?.[1]?.remainingBalanceAfterDeduction;

  // Apply finalization → revision → reversal → forgiveness → early settlement
  let loansAfterFinal = applyPayrollFinalizationToLoans([auditLoan], {
    employeeId: empAudit.id,
    year: 1405,
    month: 2,
    payslipId: `${empAudit.id}-1405-2`,
    approvedDeductions: [
      { loanId: auditLoan.id, installmentId: auditLoan.installments![0].id, amount: 2_000_000 },
      { loanId: auditLoan.id, installmentId: auditLoan.installments![1].id, amount: 2_000_000 },
    ],
  });
  // Idempotency check: repeating same finalization must NOT double-deduct
  loansAfterFinal = applyPayrollFinalizationToLoans(loansAfterFinal, {
    employeeId: empAudit.id,
    year: 1405,
    month: 2,
    payslipId: `${empAudit.id}-1405-2`,
    approvedDeductions: [
      { loanId: auditLoan.id, installmentId: auditLoan.installments![0].id, amount: 2_000_000 },
      { loanId: auditLoan.id, installmentId: auditLoan.installments![1].id, amount: 2_000_000 },
    ],
  });
  const remAfterIdempotent = loansAfterFinal[0].remainingAmount;

  // Revision: reduce inst2 from 2M to 1M
  const loansAfterRevision = applyPayrollFinalizationToLoans(loansAfterFinal, {
    employeeId: empAudit.id,
    year: 1405,
    month: 2,
    payslipId: `${empAudit.id}-1405-2`,
    approvedDeductions: [
      { loanId: auditLoan.id, installmentId: auditLoan.installments![0].id, amount: 2_000_000 },
      { loanId: auditLoan.id, installmentId: auditLoan.installments![1].id, amount: 1_000_000 },
    ],
    isRevision: true,
    revisionReason: 'کاهش مبلغ قسط دوم در اصلاح فیش',
  });
  const remAfterRevision = loansAfterRevision[0].remainingAmount;

  const loanAfterForgiveness = applyForgivenessToLoan(loansAfterRevision[0], {
    date: '1405/03/01',
    amount: 1_000_000,
    reason: 'بخشودگی بخشی از بدهی',
  });
  const loanAfterEarlySettle = applyEarlySettlementToLoan(loanAfterForgiveness, {
    date: '1405/03/15',
    reason: 'تسویه نقدی کامل',
  });

  check(
    'وام و مساعده',
    'مانده تجمعی چند قسط همزمان یک وام در یک فیش + چرخه ثبت، تکرار ضدکسر مضاعف، اصلاح، بخشودگی و تسویه زودهنگام',
    remAfterInst1 === 8_000_000 &&
      remAfterInst2 === 6_000_000 &&
      remAfterIdempotent === 6_000_000 &&
      remAfterRevision === 7_000_000 &&
      loanAfterForgiveness.remainingAmount === 6_000_000 &&
      loanAfterEarlySettle.remainingAmount === 0 &&
      loanAfterEarlySettle.status === 'early_settled',
    `مانده قسط۱=${remAfterInst1}، مانده قسط۲=${remAfterInst2}، پس از تکرار=${remAfterIdempotent}، پس از اصلاح=${remAfterRevision}، پس از بخشودگی=${loanAfterForgiveness.remainingAmount}، پس از تسویه=${loanAfterEarlySettle.remainingAmount}`
  );

  // =========================================================================
  // 5. Bug Fix Verification — Infinity/NaN Guards & Negative Severance Clamping
  // =========================================================================
  const infWords = numberToPersianWords(Infinity);
  const nanWords = numberToPersianWords(NaN);
  const nanToman = formatToman(NaN);
  const infToman = formatToman(-Infinity);
  const negSettle = calculateEndOfServiceSettlement({
    employee: empAudit,
    contract: ftContract,
    law: law1405,
    totalServiceDays: -120,
    currentYearWorkDays: -50,
    unusedLeaveDays: -10,
    delayedSalary: -5000,
    otherClaims: NaN,
    finalDeductions: -1000,
    endDate: '1405/12/29',
  });

  check(
    'ایمنی مقادیر مرزی و تسویه‌حساب',
    'محافظت در برابر Infinity/NaN در تبدیل حروف و فرمت عدد + جلوگیری از مقادیر منفی در تسویه‌حساب',
    infWords === 'صفر تومان' &&
      nanWords === 'صفر تومان' &&
      nanToman === '۰' &&
      infToman === '۰' &&
      negSettle.severancePayTotal === 0 &&
      negSettle.eidiPayTotal === 0 &&
      negSettle.unusedLeavePay === 0 &&
      negSettle.netSettlementPayable === 0,
    `Infinity="${infWords}", NaN="${nanToman}", netSettlement=${negSettle.netSettlementPayable}`
  );

  // =========================================================================
  // 6. Bug Fix Verification — Historical Workshop Transfer Separation in Period Reports
  // =========================================================================
  const empTransferredBefore: Employee = { ...empAudit, id: 'emp-transfer-1', workshopId: wsA.id };
  const attMonth1 = makeBaseAttendance(empTransferredBefore.id, 1405, 1);
  const snapMonth1 = calculateMonthlyPayroll({
    employee: empTransferredBefore,
    workshop: wsA,
    contract: ftContract,
    attendance: attMonth1,
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [],
  });
  const finalizedMonth1: FinalizedPayslipRecord = {
    id: `${empTransferredBefore.id}-1405-1`,
    employeeId: empTransferredBefore.id,
    workshopId: wsA.id,
    year: 1405,
    month: 1,
    finalizedAt: '1405/01/31',
    snapshot: snapMonth1,
  };

  // Now employee transfers to Workshop B in Month 2
  const empTransferredAfter: Employee = { ...empTransferredBefore, workshopId: wsB.id };
  const attMonth2 = makeBaseAttendance(empTransferredAfter.id, 1405, 2);
  const snapMonth2 = calculateMonthlyPayroll({
    employee: empTransferredAfter,
    workshop: wsB,
    contract: ftContract,
    attendance: attMonth2,
    law: law1405,
    itemConfigs: configs1405,
    salaryItemOverrides: [],
    loans: [],
  });
  const finalizedMonth2: FinalizedPayslipRecord = {
    id: `${empTransferredAfter.id}-1405-2`,
    employeeId: empTransferredAfter.id,
    workshopId: wsB.id,
    year: 1405,
    month: 2,
    finalizedAt: '1405/02/31',
    snapshot: snapMonth2,
  };

  const transferDb: PayrollDatabaseSnapshot = {
    ...baseDb,
    workshops: [wsA, wsB],
    contracts: [ftContract],
    employees: [empTransferredAfter],
    attendanceRecords: [attMonth1, attMonth2],
    finalizedPayslips: [finalizedMonth1, finalizedMonth2],
    loans: [],
    settlements: [],
  };

  const reportWsA = computePeriodReportRows({
    dbSnapshot: transferDb,
    reportYear: 1405,
    fromMonth: 1,
    toMonth: 2,
    workshopFilter: wsA.id,
    fallbackLaw: law1405,
  });
  const reportWsB = computePeriodReportRows({
    dbSnapshot: transferDb,
    reportYear: 1405,
    fromMonth: 1,
    toMonth: 2,
    workshopFilter: wsB.id,
    fallbackLaw: law1405,
  });
  const reportAll = computePeriodReportRows({
    dbSnapshot: transferDb,
    reportYear: 1405,
    fromMonth: 1,
    toMonth: 2,
    workshopFilter: 'all',
    fallbackLaw: law1405,
  });

  check(
    'یکپارچگی گزارش‌ها و تفکیک کارگاه',
    'حفظ تفکیک تاریخی کارگاه در گزارش دوره‌ای پس از انتقال کارمند از کارگاه الف به کارگاه ب',
    reportWsA.rows.length === 1 &&
      reportWsA.rows[0].monthsCount === 1 &&
      reportWsA.rows[0].monthlyDetails[0].attendance.month === 1 &&
      reportWsA.rows[0].workshop.id === wsA.id &&
      reportWsB.rows.length === 1 &&
      reportWsB.rows[0].monthsCount === 1 &&
      reportWsB.rows[0].monthlyDetails[0].attendance.month === 2 &&
      reportWsB.rows[0].workshop.id === wsB.id &&
      reportAll.rows.length === 1 &&
      reportAll.rows[0].monthsCount === 2,
    `کارگاه الف=${reportWsA.rows[0]?.monthsCount} ماه (ماه ${reportWsA.rows[0]?.monthlyDetails[0]?.attendance.month})، کارگاه ب=${reportWsB.rows[0]?.monthsCount} ماه (ماه ${reportWsB.rows[0]?.monthlyDetails[0]?.attendance.month})، کل=${reportAll.rows[0]?.monthsCount} ماه`
  );

  // =========================================================================
  // 7. Bug Fix Verification — Backup Corruption Resilience, Orphan groupId Cleanup & Demo Cleanup
  // =========================================================================
  const corruptedRaw: any = {
    version: '1.20.0',
    demoDataCleared: true,
    workshops: [wsA, null, { bad: true }],
    contracts: [ftContract, undefined],
    employeeGroups: [{ id: 'grp-valid', name: 'تیم مالی', createdAt: '2026-01-01T00:00:00Z' }, null],
    employees: [
      { ...empAudit, id: 'emp-valid-grp', groupId: 'grp-valid' },
      { ...empAudit, id: 'emp-orphan-grp', groupId: 'grp-deleted-999' },
      null,
      'invalid-entry',
    ],
    attendanceRecords: [attMonth1, null],
    loans: [auditLoan, null],
    settlements: [null],
    finalizedPayslips: [finalizedMonth1, null],
  };
  const migratedCorrupted = migrateDatabaseSnapshot(corruptedRaw);
  const empValidGrp = migratedCorrupted.employees.find((e) => e.id === 'emp-valid-grp');
  const empOrphanGrp = migratedCorrupted.employees.find((e) => e.id === 'emp-orphan-grp');

  check(
    'پایگاه داده و پشتیبان‌گیری',
    'پایداری migrateDatabaseSnapshot در برابر داده‌های خراب/null و پاک‌سازی ارجاعات گروه پرسنلی یتیم',
    migratedCorrupted.workshops.length === 1 &&
      migratedCorrupted.employees.length === 2 &&
      empValidGrp?.groupId === 'grp-valid' &&
      empOrphanGrp?.groupId === undefined &&
      migratedCorrupted.finalizedPayslips.length === 1 &&
      migratedCorrupted.loans.length === 1,
    `پرسنل معتبر=${migratedCorrupted.employees.length}، گروه معتبر=${empValidGrp?.groupId}، گروه یتیم پاک‌شده=${String(empOrphanGrp?.groupId)}`
  );

  // Demo cleanup preserves real user data
  const mixedDb: PayrollDatabaseSnapshot = {
    ...baseDb,
    employees: [...baseDb.employees, empAudit],
  };
  const { nextSnapshot: cleanedDb, report: cleanupRep } = cleanupDemoDataSnapshot(mixedDb, {
    clearWorkshops: true,
    clearEmployees: true,
    clearContracts: true,
    clearAttendance: true,
    clearLoans: true,
    clearSettlements: true,
    clearPayslips: true,
  });
  check(
    'پایگاه داده و پشتیبان‌گیری',
    'حذف داده‌های پیش‌فرض با حفظ کامل پرسنل واقعی و وابستگی‌های آن',
    cleanedDb.employees.some((e) => e.id === empAudit.id) &&
      cleanedDb.workshops.some((w) => w.id === empAudit.workshopId) &&
      cleanupRep.removedEmployees > 0,
    `پرسنل نمونه حذف‌شده=${cleanupRep.removedEmployees}، پرسنل واقعی حفظ‌شده=${cleanedDb.employees.length}`
  );

  // =========================================================================
  // 8. Performance & Scale Stress Benchmark (200 Employees × 12 Months = 2,400 Payslips)
  // =========================================================================
  const perfWorkshops: Workshop[] = Array.from({ length: 4 }, (_, i) => ({
    ...wsA,
    id: `ws-perf-${i + 1}`,
    name: `کارگاه تست عملکرد ${i + 1}`,
    isSeedData: false,
  }));
  const perfEmployees: Employee[] = Array.from({ length: 200 }, (_, i) => ({
    ...empAudit,
    id: `emp-perf-${i + 1}`,
    personnelCode: `P-${1000 + i}`,
    fullName: `کارمند شماره ${i + 1}`,
    workshopId: perfWorkshops[i % 4].id,
    childrenCount: i % 3,
    isSeedData: false,
  }));
  const perfAttendance: AttendanceRecord[] = [];
  for (const emp of perfEmployees) {
    for (let m = 1; m <= 12; m++) {
      perfAttendance.push(
        makeBaseAttendance(emp.id, 1405, m, {
          overtimeHours: (m % 5) * 3,
          nightWorkHours: m % 2 === 0 ? 4 : 0,
        })
      );
    }
  }

  const perfDb: PayrollDatabaseSnapshot = {
    ...baseDb,
    workshops: perfWorkshops,
    contracts: [ftContract],
    employees: perfEmployees,
    attendanceRecords: perfAttendance,
    finalizedPayslips: [],
    loans: [],
    settlements: [],
  };

  const t0 = performance.now();
  const perfReport = computePeriodReportRows({
    dbSnapshot: perfDb,
    reportYear: 1405,
    fromMonth: 1,
    toMonth: 12,
    workshopFilter: 'all',
    fallbackLaw: law1405,
  });
  const elapsedMs = Math.round(performance.now() - t0);

  check(
    'کارایی و مقیاس‌پذیری',
    'محاسبه و تجمیع سالانه ۲۰۰ پرسنل × ۱۲ ماه (۲٬۴۰۰ فیش حقوقی) زیر ۵ ثانیه',
    perfReport.rows.length === 200 &&
      perfReport.rows.every((r) => r.monthsCount === 12 && r.netPayable > 0) &&
      elapsedMs < 5000,
    `۲٬۴۰۰ محاسبه فیش و تجمیع گزارش ۱۲ ماهه در ${elapsedMs} میلی‌ثانیه (${(elapsedMs / 2400).toFixed(2)}ms به ازای هر فیش)`
  );

  // Print summary
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;

  console.log('\n=== COMPREHENSIVE ENGINEERING AUDIT SUITE RESULTS ===');
  for (const r of results) {
    console.log(`[${r.passed ? 'PASS' : 'FAIL'}] (${r.category}) ${r.name} -> ${r.detail}`);
  }
  console.log(`\nTOTAL: ${passedCount}/${results.length} PASSED, ${failedCount} FAILED\n`);

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAuditSuite();
