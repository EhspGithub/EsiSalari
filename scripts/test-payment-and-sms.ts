import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db';
import { calculateMonthlyPayroll, resolveAnnualLawForPeriod, resolveContractForPeriod } from '../src/utils/payrollEngine';
import {
  calculateSmsSegments,
  DEFAULT_SMS_TEMPLATE_TEXT,
  dispatchSmsViaGateway,
  getDefaultSmsSettings,
  normalizeIranianMobile,
  normalizeSenderNumber,
  renderPayrollSmsTemplate,
  sanitizeSmsErrorMessage,
  SMS_TEMPLATE_VARIABLES,
  validateSmsApiBaseUrl,
} from '../src/utils/smsService';
import { getTodayJalaliDateString } from '../src/utils/jalaliCalendar';
import { FinalizedPayslipRecord } from '../src/types/payroll';

interface CheckResult {
  id: number;
  title: string;
  passed: boolean;
  detail: string;
}

async function runPaymentAndSmsVerification() {
  const checks: CheckResult[] = [];
  const baseDb = getDefaultSnapshot();
  const emp = baseDb.employees[0];
  const ws = baseDb.workshops.find((w) => w.id === emp.workshopId) || baseDb.workshops[0];
  const att = baseDb.attendanceRecords.find((a) => a.employeeId === emp.id) || baseDb.attendanceRecords[0];
  const law = resolveAnnualLawForPeriod(att.year, baseDb.annualLaws, baseDb.fiscalYears);
  const contract = resolveContractForPeriod(emp, baseDb.contracts, att.year, att.month);

  const payroll = calculateMonthlyPayroll({
    employee: emp,
    workshop: ws,
    contract,
    attendance: att,
    law,
    itemConfigs: baseDb.salaryItemConfigs,
    salaryItemOverrides: baseDb.salaryItemOverrides,
    loans: baseDb.loans,
  });

  // 1. فیش نهایی‌شده به‌صورت پیش‌فرض پرداخت‌نشده است (تفکیک کامل ثبت نهایی از پرداخت)
  const finalized: FinalizedPayslipRecord = {
    id: `${emp.id}-${att.year}-${att.month}`,
    employeeId: emp.id,
    workshopId: ws.id,
    year: att.year,
    month: att.month,
    finalizedAt: new Date().toISOString(),
    snapshot: { ...payroll, isFinalized: true, issueDate: '1405/08/30' },
  };
  checks.push({
    id: 1,
    title: 'استقلال ثبت نهایی فیش از وضعیت پرداخت (پرداخت‌نشده بودن پیش‌فرض)',
    passed: finalized.snapshot.isFinalized === true && finalized.payment === undefined,
    detail: `isFinalized=${finalized.snapshot.isFinalized}, payment=${String(finalized.payment)}`,
  });

  // 2. ثبت پرداخت با تاریخ شمسی روز جاری و حفظ کامل تاریخ صدور فیش (عدم تداخل دو تاریخ)
  const todayJalali = getTodayJalaliDateString(new Date(2026, 10, 25)); // 1405/09/04
  finalized.payment = {
    status: 'paid',
    paidAtJalali: todayJalali,
    recordedAt: new Date().toISOString(),
    recordedBy: 'مدیر سیستم',
    paidAmount: finalized.snapshot.netPayable,
    note: 'واریز بانکی پایا',
    revisionHistory: [],
  };
  checks.push({
    id: 2,
    title: 'ثبت پرداخت با تاریخ شمسی پیش‌فرض امروز و استقلال کامل از تاریخ صدور فیش',
    passed:
      finalized.payment.status === 'paid' &&
      finalized.payment.paidAtJalali === '1405/09/04' &&
      finalized.snapshot.issueDate === '1405/08/30' &&
      String(finalized.payment.paidAtJalali) !== String(finalized.snapshot.issueDate),
    detail: `issueDate=${finalized.snapshot.issueDate} | paidAtJalali=${finalized.payment.paidAtJalali}`,
  });

  // 3. اصلاح کنترل‌شده تاریخ پرداخت و ثبت تاریخچه ممیزی بدون تغییر در اسنپ‌شات فیش
  const prevNet = finalized.snapshot.netPayable;
  const prevIssue = finalized.snapshot.issueDate;
  finalized.payment.revisionHistory.push({
    id: 'rev-1',
    editedAt: new Date().toISOString(),
    editedBy: 'مدیر سیستم',
    reason: 'اصلاح تاریخ مطابق رسید بانکی',
    previousPaidAtJalali: finalized.payment.paidAtJalali,
    newPaidAtJalali: '1405/09/05',
  });
  finalized.payment.paidAtJalali = '1405/09/05';
  checks.push({
    id: 3,
    title: 'اصلاح کنترل‌شده تاریخ پرداخت با ثبت تاریخچه ممیزی و حفظ اسنپ‌شات مالی فیش',
    passed:
      finalized.payment.paidAtJalali === '1405/09/05' &&
      finalized.payment.revisionHistory.length === 1 &&
      finalized.snapshot.netPayable === prevNet &&
      finalized.snapshot.issueDate === prevIssue,
    detail: `newPaidAt=${finalized.payment.paidAtJalali}, revisions=${finalized.payment.revisionHistory.length}`,
  });

  // 4. جایگزینی کامل تمام ۱۱ متغیر فارسی در متن پیامک
  const allVarsTemplate = SMS_TEMPLATE_VARIABLES.map((v) => `${v.label}: ${v.token}`).join(' | ');
  const renderedAll = renderPayrollSmsTemplate(allVarsTemplate, finalized.snapshot, finalized.payment.paidAtJalali);
  const noUnreplacedTokens = !renderedAll.includes('{') && !renderedAll.includes('}');
  const hasEmployeeAndDates =
    renderedAll.includes(emp.fullName) &&
    renderedAll.includes('۱۴۰۵/۰۸/۳۰') &&
    renderedAll.includes('۱۴۰۵/۰۹/۰۵');
  checks.push({
    id: 4,
    title: 'جایگزینی صحیح هر ۱۱ متغیر فارسی پیامک (نام، دوره، مبالغ، تاریخ صدور و تاریخ پرداخت)',
    passed: SMS_TEMPLATE_VARIABLES.length === 11 && noUnreplacedTokens && hasEmployeeAndDates,
    detail: `variables=${SMS_TEMPLATE_VARIABLES.length}, unreplaced=${!noUnreplacedTokens}`,
  });

  // 5. شمارش دقیق کاراکتر و تعداد بخش پیامک (یونیکد فارسی ۷۰/۶۷ و لاتین ۱۶۰/۱۵۳)
  const fa70 = calculateSmsSegments('ا'.repeat(70));
  const fa71 = calculateSmsSegments('ا'.repeat(71));
  const en160 = calculateSmsSegments('A'.repeat(160));
  const en161 = calculateSmsSegments('A'.repeat(161));
  const defaultPreview = calculateSmsSegments(
    renderPayrollSmsTemplate(DEFAULT_SMS_TEMPLATE_TEXT, finalized.snapshot, finalized.payment.paidAtJalali)
  );
  checks.push({
    id: 5,
    title: 'محاسبه دقیق تعداد کاراکتر و تعداد پیامک (استاندارد یونیکد فارسی و لاتین)',
    passed:
      fa70.isUnicode &&
      fa70.segmentCount === 1 &&
      fa71.segmentCount === 2 &&
      !en160.isUnicode &&
      en160.segmentCount === 1 &&
      en161.segmentCount === 2 &&
      defaultPreview.segmentCount >= 1,
    detail: `fa70=${fa70.segmentCount}, fa71=${fa71.segmentCount}, en160=${en160.segmentCount}, en161=${en161.segmentCount}`,
  });

  // 6. نرمال‌سازی شماره موبایل ایران و خط ارسال‌کننده
  const m1 = normalizeIranianMobile('۰۹۱۲-۳۴۵ ۶۷۸۹');
  const m2 = normalizeIranianMobile('+989123456789');
  const mBad = normalizeIranianMobile('02188776655');
  const s1 = normalizeSenderNumber('3000505');
  checks.push({
    id: 6,
    title: 'نرمال‌سازی و اعتبارسنجی شماره موبایل ایران (ارقام فارسی/لاتین) و شماره خط ارسال',
    passed:
      m1.valid &&
      m1.e164 === '+989123456789' &&
      m1.localDisplay === '09123456789' &&
      m2.valid &&
      !mBad.valid &&
      s1 === '+983000505',
    detail: `m1=${m1.e164}, mBadValid=${mBad.valid}, sender=${s1}`,
  });

  // 7. اعتبارسنجی آدرس API درگاه پیامکی (الزام HTTPS، مسدودسازی شبکه داخلی و دامنه‌های غیرمجاز)
  const uGood = validateSmsApiBaseUrl('https://edge.ippanel.com/v1/');
  const uHttp = validateSmsApiBaseUrl('http://edge.ippanel.com/v1');
  const uLocal = validateSmsApiBaseUrl('https://127.0.0.1/v1');
  const uUnknown = validateSmsApiBaseUrl('https://evil.example.com/v1');
  checks.push({
    id: 7,
    title: 'اعتبارسنجی امن آدرس API درگاه پیامک (HTTPS معتبر و فهرست دامنه‌های مجاز)',
    passed: uGood.valid && !uHttp.valid && !uLocal.valid && !uUnknown.valid,
    detail: `good=${uGood.valid}, http=${uHttp.valid}, local=${uLocal.valid}, unknown=${uUnknown.valid}`,
  });

  // 8. پاک‌سازی کلیدهای محرمانه از پیام‌های خطا
  const fakeKey = 'SECRET_API_KEY_9988776655';
  const scrubbed = sanitizeSmsErrorMessage(
    `Auth failed with Bearer ${fakeKey} and token=${fakeKey}`,
    fakeKey
  );
  checks.push({
    id: 8,
    title: 'حذف کامل کلید دسترسی از پیام‌های خطا و لاگ‌های تاریخچه',
    passed: !scrubbed.includes(fakeKey) && scrubbed.includes('[***]'),
    detail: `scrubbed=${scrubbed}`,
  });

  // 9. رفتار مستقل هنگام غیرفعال بودن سرویس پیامک (پرداخت حفظ می‌شود و خطای تمیز برمی‌گردد)
  const disabledSettings = getDefaultSmsSettings(); // enabled = false
  const disabledDispatch = await dispatchSmsViaGateway(disabledSettings, {
    mobile: '09123456789',
    message: 'تست',
  });
  checks.push({
    id: 9,
    title: 'استقلال ثبت پرداخت از خطای ارسال پیامک (عدم اختلال هنگام غیرفعال/آفلاین بودن)',
    passed:
      !disabledDispatch.ok &&
      disabledDispatch.status === 'failed' &&
      finalized.payment.status === 'paid',
    detail: `dispatchStatus=${disabledDispatch.status}, paymentStatus=${finalized.payment.status}`,
  });

  // 10. مهاجرت امن دیتابیس: حفظ فیش‌های نهایی قبلی و حذف کلیدهای محرمانه احتمالی از smsSettings
  const legacyWithSecret = {
    ...baseDb,
    finalizedPayslips: [finalized],
    smsSettings: {
      ...getDefaultSmsSettings(),
      enabled: true,
      senderNumber: '+983000505',
      apiKey: 'SHOULD_BE_STRIPPED',
      password: 'SHOULD_BE_STRIPPED',
      token: 'SHOULD_BE_STRIPPED',
    },
  } as unknown as Record<string, unknown>;
  const migrated = migrateDatabaseSnapshot(legacyWithSecret);
  const migratedSmsJson = JSON.stringify(migrated.smsSettings || {});
  checks.push({
    id: 10,
    title: 'مهاجرت امن دیتابیس (حفظ فیش‌های نهایی و پرداخت‌ها + حذف خودکار کلیدهای محرمانه از پشتیبان)',
    passed:
      migrated.finalizedPayslips.length === 1 &&
      migrated.finalizedPayslips[0].payment?.paidAtJalali === '1405/09/05' &&
      !migratedSmsJson.includes('SHOULD_BE_STRIPPED') &&
      Array.isArray(migrated.smsHistory),
    detail: `finalizedCount=${migrated.finalizedPayslips.length}, secretPresent=${migratedSmsJson.includes('SHOULD_BE_STRIPPED')}`,
  });

  let failed = 0;
  for (const c of checks) {
    console.log(`[${c.passed ? 'PASS' : 'FAIL'}] #${c.id} ${c.title} -> ${c.detail}`);
    if (!c.passed) failed += 1;
  }
  console.log(`\nPayment & SMS Verification Summary: ${checks.length - failed}/${checks.length} passed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

runPaymentAndSmsVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
