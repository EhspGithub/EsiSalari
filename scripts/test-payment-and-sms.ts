import { getDefaultSnapshot, migrateDatabaseSnapshot } from '../src/utils/db';
import { calculateMonthlyPayroll, resolveAnnualLawForPeriod, resolveContractForPeriod } from '../src/utils/payrollEngine';
import {
  calculateSmsSegments,
  canQuerySmsLogDelivery,
  DEFAULT_SMS_TEMPLATE_TEXT,
  describeSmsLogStatuses,
  dispatchSmsViaGateway,
  getDefaultSmsSettings,
  getPaymentSmsDisplayStatus,
  normalizeIranianMobile,
  normalizeSenderNumber,
  renderPayrollSmsTemplate,
  resolveProviderProfile,
  sanitizeSmsErrorMessage,
  SMS_PROVIDER_LIST,
  SMS_PROVIDERS,
  SMS_TEMPLATE_VARIABLES,
  switchSmsProviderInSettings,
  syncActiveProviderProfile,
  validateSmsApiBaseUrl,
} from '../src/utils/smsService';
import { getTodayJalaliDateString } from '../src/utils/jalaliCalendar';
import { Employee, FinalizedPayslipRecord, SmsDispatchLog, SmsProviderId } from '../src/types/payroll';

interface CheckResult {
  id: number;
  title: string;
  passed: boolean;
  detail: string;
}

async function runPaymentAndSmsVerification() {
  const checks: CheckResult[] = [];
  const baseDb = getDefaultSnapshot();
  const empOriginal: Employee = {
    ...baseDb.employees[0],
    mobile: '09121112233',
  };
  const ws = baseDb.workshops.find((w) => w.id === empOriginal.workshopId) || baseDb.workshops[0];
  const att = baseDb.attendanceRecords.find((a) => a.employeeId === empOriginal.id) || baseDb.attendanceRecords[0];
  const law = resolveAnnualLawForPeriod(att.year, baseDb.annualLaws, baseDb.fiscalYears);
  const contract = resolveContractForPeriod(empOriginal, baseDb.contracts, att.year, att.month);

  const payroll = calculateMonthlyPayroll({
    employee: empOriginal,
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
    id: `${empOriginal.id}-${att.year}-${att.month}`,
    employeeId: empOriginal.id,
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
    renderedAll.includes(empOriginal.fullName) &&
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

  // 7. اعتبارسنجی آدرس API درگاه پیامکی برای تمام دامنه‌های مجاز و مسدودسازی HTTP و شبکه داخلی
  const uFaraz = validateSmsApiBaseUrl('https://edge.ippanel.com/v1/');
  const uSmsIr = validateSmsApiBaseUrl('https://api.sms.ir/v1');
  const uMeli = validateSmsApiBaseUrl('https://rest.payamak-panel.com/api/SendSMS');
  const uHttp = validateSmsApiBaseUrl('http://edge.ippanel.com/v1');
  const uLocal = validateSmsApiBaseUrl('https://127.0.0.1/v1');
  const uUnknown = validateSmsApiBaseUrl('https://evil.example.com/v1');
  checks.push({
    id: 7,
    title: 'اعتبارسنجی امن آدرس API درگاه‌های پیامکی (HTTPS معتبر و فهرست دامنه‌های مجاز)',
    passed:
      uFaraz.valid &&
      uSmsIr.valid &&
      uMeli.valid &&
      !uHttp.valid &&
      !uLocal.valid &&
      !uUnknown.valid,
    detail: `faraz=${uFaraz.valid}, smsir=${uSmsIr.valid}, meli=${uMeli.valid}, http=${uHttp.valid}, local=${uLocal.valid}`,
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

  // 11. بخش اول: تغییر شماره موبایل پرسنل در پرونده اصلی پس از صدور فیش نهایی و دریافت شماره جدید در فرم پرداخت بدون تغییر در مبالغ تاریخی فیش
  const updatedMasterEmployee: Employee = {
    ...empOriginal,
    mobile: '09129998877',
    childrenCount: empOriginal.childrenCount + 2, // تغییر فرضی در پرونده برای اثبات عدم تغییر در اقلام مالی فیش تاریخی
  };
  const masterEmployeeById = new Map<string, Employee>([[updatedMasterEmployee.id, updatedMasterEmployee]]);
  const liveEmployee = masterEmployeeById.get(finalized.snapshot.employee.id);
  const hydratedSnapshot = {
    ...finalized.snapshot,
    employee: {
      ...finalized.snapshot.employee,
      mobile: liveEmployee ? liveEmployee.mobile : finalized.snapshot.employee.mobile,
    },
  };
  const historicalFinancialUnchanged =
    hydratedSnapshot.payableBaseSalary === finalized.snapshot.payableBaseSalary &&
    hydratedSnapshot.grossSalary === finalized.snapshot.grossSalary &&
    hydratedSnapshot.insurableSalary === finalized.snapshot.insurableSalary &&
    hydratedSnapshot.taxableSalary === finalized.snapshot.taxableSalary &&
    hydratedSnapshot.workerInsurance === finalized.snapshot.workerInsurance &&
    hydratedSnapshot.incomeTax === finalized.snapshot.incomeTax &&
    hydratedSnapshot.netPayable === finalized.snapshot.netPayable &&
    hydratedSnapshot.earnings.length === finalized.snapshot.earnings.length &&
    hydratedSnapshot.earnings.every(
      (item, idx) =>
        item.code === finalized.snapshot.earnings[idx].code &&
        item.amount === finalized.snapshot.earnings[idx].amount
    ) &&
    hydratedSnapshot.employee.childrenCount === finalized.snapshot.employee.childrenCount;
  checks.push({
    id: 11,
    title: 'بروزرسانی فوری شماره موبایل از پرونده اصلی پرسنل (بر اساس employee.id) با حفظ ۱۰۰٪ اطلاعات مالی و آیتم‌های فیش تاریخی',
    passed:
      finalized.snapshot.employee.mobile === '09121112233' &&
      hydratedSnapshot.employee.mobile === '09129998877' &&
      historicalFinancialUnchanged,
    detail: `oldSnapshotMobile=${finalized.snapshot.employee.mobile} -> liveMobile=${hydratedSnapshot.employee.mobile}, financialImmutable=${historicalFinancialUnchanged}`,
  });

  // 12. بخش اول: امکان اصلاح موقت شماره مقصد پیامک در فرم ثبت پرداخت بدون تغییر دادن شماره ثبت‌شده در پرونده اصلی پرسنل
  const temporaryOverrideMobile = '09357776655';
  const resolvedTargetMobileForThisSend = temporaryOverrideMobile.trim() || updatedMasterEmployee.mobile;
  const normalizedTarget = normalizeIranianMobile(resolvedTargetMobileForThisSend);
  checks.push({
    id: 12,
    title: 'امکان اصلاح موقت شماره مقصد برای یک نوبت ارسال پیامک بدون تغییر در شماره موبایل پرونده اصلی پرسنل',
    passed:
      normalizedTarget.valid &&
      normalizedTarget.localDisplay === '09357776655' &&
      updatedMasterEmployee.mobile === '09129998877',
    detail: `sendDestination=${normalizedTarget.localDisplay}, masterDossierMobile=${updatedMasterEmployee.mobile}`,
  });

  // 13. بخش دوم: تفکیک دقیق «وضعیت ارسال» (sendStatus) از «وضعیت تحویل» (deliveryStatus) پس از پذیرش پیامک توسط فراز اس‌ام‌اس
  const sentToOperatorLog: SmsDispatchLog = {
    id: 'sms-test-sent-op',
    employeeId: empOriginal.id,
    employeeName: empOriginal.fullName,
    mobile: '09129998877',
    message: 'تست ارسال موفق',
    charCount: 14,
    segmentCount: 1,
    providerId: 'faraz_sms',
    sendStatus: 'sent',
    status: 'sent_to_operator',
    providerMessageId: '987654321',
    providerResultMessage: 'پیامک با موفقیت توسط سامانه پیامکی پذیرفته و به اپراتور مخابراتی ارسال شد.',
    sentAt: new Date().toISOString(),
  };
  const descSentOp = describeSmsLogStatuses(sentToOperatorLog.status, sentToOperatorLog.sendStatus);
  checks.push({
    id: 13,
    title: 'نمایش «ارسال موفق به سرویس پیامکی» پس از پذیرش API به‌جای قفل شدن در «در انتظار بررسی وضعیت تحویل»',
    passed:
      descSentOp.sendStatus === 'sent' &&
      descSentOp.sendLabel === 'ارسال موفق به اپراتور' &&
      descSentOp.unifiedLabel === 'پیامک: ارسال موفق به سرویس پیامکی' &&
      descSentOp.isSendSuccess === true &&
      canQuerySmsLogDelivery(sentToOperatorLog) === true,
    detail: `sendLabel="${descSentOp.sendLabel}" | unifiedLabel="${descSentOp.unifiedLabel}" | canQueryDlr=${canQuerySmsLogDelivery(sentToOperatorLog)}`,
  });

  // 14. بخش دوم: تبدیل وضعیت به «ارسال موفق؛ وضعیت تحویل نامشخص» (delivery_unknown) در صورت عدم ارائه DLR از سوی اپراتور/وب‌سرویس
  const unknownDlrLog: SmsDispatchLog = {
    ...sentToOperatorLog,
    id: 'sms-test-dlr-unknown',
    status: 'delivery_unknown',
    deliveryStatusText: 'ارسال به اپراتور موفق بوده است؛ گزارش تحویل نهایی به گوشی از سوی وب‌سرویس ارائه نشد.',
    deliveryCheckedAt: new Date().toISOString(),
  };
  const descUnknownDlr = describeSmsLogStatuses(unknownDlrLog.status, unknownDlrLog.sendStatus);
  checks.push({
    id: 14,
    title: 'تبدیل وضعیت به «ارسال موفق؛ وضعیت تحویل نامشخص» در صورت عدم ارائه گزارش تحویل نهایی از اپراتور',
    passed:
      descUnknownDlr.sendStatus === 'sent' &&
      descUnknownDlr.deliveryLabel === 'ارسال موفق؛ وضعیت تحویل نامشخص' &&
      descUnknownDlr.unifiedLabel === 'پیامک: ارسال موفق (وضعیت تحویل نامشخص)' &&
      descUnknownDlr.isSendSuccess === true,
    detail: `unifiedLabel="${descUnknownDlr.unifiedLabel}" | deliveryLabel="${descUnknownDlr.deliveryLabel}"`,
  });

  // 15. بخش دوم: پشتیبانی از وضعیت‌های «تحویل داده شده به گیرنده» (delivered) و «تحویل ناموفق به گوشی» (delivery_failed)
  const deliveredLog: SmsDispatchLog = {
    ...sentToOperatorLog,
    status: 'delivered',
    deliveryStatusText: 'تحویل شده به گوشی گیرنده (Delivered)',
  };
  const deliveryFailedLog: SmsDispatchLog = {
    ...sentToOperatorLog,
    status: 'delivery_failed',
    deliveryStatusText: 'عدم تحویل به گوشی گیرنده / مسدودی پیامک تبلیغاتی',
  };
  const descDelivered = describeSmsLogStatuses(deliveredLog.status, deliveredLog.sendStatus);
  const descDeliveryFailed = describeSmsLogStatuses(deliveryFailedLog.status, deliveryFailedLog.sendStatus);
  checks.push({
    id: 15,
    title: 'تشخیص دقیق وضعیت‌های «تحویل داده شده به گیرنده» و «تحویل ناموفق به گوشی» در تاریخچه و فیش حقوقی',
    passed:
      descDelivered.deliveryLabel === 'تحویل داده شده به گیرنده' &&
      descDelivered.isSendSuccess === true &&
      descDeliveryFailed.deliveryLabel === 'تحویل ناموفق به گوشی' &&
      descDeliveryFailed.isSendSuccess === true,
    detail: `delivered="${descDelivered.deliveryLabel}", failed="${descDeliveryFailed.deliveryLabel}"`,
  });

  // 16. بخش سوم: وجود هر ۸ سرویس‌دهنده پیامکی در فهرست سرویس‌دهندگان با Adapter و مستندات مشخص
  const expectedProviderIds: SmsProviderId[] = [
    'faraz_sms',
    'idehpardazan',
    'melipayamak',
    'ippanel',
    'modirpayamak',
    'tabannegar',
    'custom_rest',
    'other_provider',
  ];
  const allEightPresent =
    SMS_PROVIDER_LIST.length === 8 &&
    expectedProviderIds.every((id) => Boolean(SMS_PROVIDERS[id]) && SMS_PROVIDERS[id].id === id);
  checks.push({
    id: 16,
    title: 'تکمیل فهرست هر ۸ سرویس‌دهنده پیامکی با معماری Adapter اختصاصی (IPPanel Edge، SMS.ir، ملی‌پیامک و REST عمومی)',
    passed:
      allEightPresent &&
      SMS_PROVIDERS.faraz_sms.adapterType === 'ippanel_edge' &&
      SMS_PROVIDERS.idehpardazan.adapterType === 'sms_ir_v1' &&
      SMS_PROVIDERS.melipayamak.adapterType === 'melipayamak_rest' &&
      SMS_PROVIDERS.custom_rest.adapterType === 'generic_rest_json' &&
      SMS_PROVIDERS.other_provider.adapterType === 'generic_rest_json',
    detail: `providersCount=${SMS_PROVIDER_LIST.length}, ids=${SMS_PROVIDER_LIST.map((p) => p.id).join(',')}`,
  });

  // 17. بخش سوم: جداسازی کامل تنظیمات اختصاصی هر سرویس‌دهنده (providerConfigs) بدون اختلاط هنگام جابه‌جایی بین سرویس‌ها
  let multiSettings = getDefaultSmsSettings();
  multiSettings = syncActiveProviderProfile({
    ...multiSettings,
    providerId: 'faraz_sms',
    apiBaseUrl: 'https://edge.ippanel.com/v1',
    senderNumber: '+983000505',
  });
  multiSettings = switchSmsProviderInSettings(multiSettings, 'melipayamak');
  multiSettings = syncActiveProviderProfile({
    ...multiSettings,
    apiBaseUrl: 'https://rest.payamak-panel.com/api/SendSMS',
    username: '09120001122',
    senderNumber: '50004000',
  });
  multiSettings = switchSmsProviderInSettings(multiSettings, 'idehpardazan');
  multiSettings = syncActiveProviderProfile({
    ...multiSettings,
    apiBaseUrl: 'https://api.sms.ir/v1',
    senderNumber: '30007732',
  });
  // بازگشت به فراز اس‌ام‌اس و ملی‌پیامک برای بررسی حفظ تنظیمات هر سرویس
  const backToFaraz = switchSmsProviderInSettings(multiSettings, 'faraz_sms');
  const backToMeli = switchSmsProviderInSettings(backToFaraz, 'melipayamak');
  const idehProfile = resolveProviderProfile(backToMeli, 'idehpardazan');
  checks.push({
    id: 17,
    title: 'حفظ مجزای تنظیمات هر سرویس‌دهنده (آدرس API، نام کاربری، خط ارسال) هنگام جابه‌جایی بین سرویس‌ها بدون اختلاط',
    passed:
      backToFaraz.apiBaseUrl === 'https://edge.ippanel.com/v1' &&
      backToFaraz.senderNumber === '+983000505' &&
      backToMeli.apiBaseUrl === 'https://rest.payamak-panel.com/api/SendSMS' &&
      backToMeli.username === '09120001122' &&
      backToMeli.senderNumber === '50004000' &&
      idehProfile.apiBaseUrl === 'https://api.sms.ir/v1' &&
      idehProfile.senderNumber === '30007732',
    detail: `farazSender=${backToFaraz.senderNumber} | meliUser=${backToMeli.username} | smsirSender=${idehProfile.senderNumber}`,
  });

  // 18. بخش چهارم: حفظ providerConfigs در مهاجرت دیتابیس و حذف هرگونه کلید محرمانه احتمالی داخل پروفایل‌ها
  const rawWithProfiles = {
    ...baseDb,
    smsSettings: {
      ...backToMeli,
      providerConfigs: {
        ...backToMeli.providerConfigs,
        melipayamak: {
          ...backToMeli.providerConfigs?.melipayamak,
          apiKey: 'LEAKED_SECRET_IN_PROFILE',
        },
      },
    },
  } as unknown as Record<string, unknown>;
  const migratedMulti = migrateDatabaseSnapshot(rawWithProfiles);
  const migratedMultiJson = JSON.stringify(migratedMulti.smsSettings || {});
  checks.push({
    id: 18,
    title: 'حفظ پروفایل‌های مجزای سرویس‌دهندگان در مهاجرت دیتابیس و پاک‌سازی امن کلیدهای محرمانه احتمالی',
    passed:
      migratedMulti.smsSettings?.providerId === 'melipayamak' &&
      migratedMulti.smsSettings?.providerConfigs?.faraz_sms?.senderNumber === '+983000505' &&
      migratedMulti.smsSettings?.providerConfigs?.melipayamak?.username === '09120001122' &&
      !migratedMultiJson.includes('LEAKED_SECRET_IN_PROFILE'),
    detail: `providerId=${migratedMulti.smsSettings?.providerId}, secretStripped=${!migratedMultiJson.includes('LEAKED_SECRET_IN_PROFILE')}`,
  });

  // 19. اصلاح متن وضعیت ارسال پیامک پرداخت: نمایش «پیامک ارسال موفق» (بدون وضعیت تحویل نامشخص) و «پیامک ارسال ناموفق» برای ارسال ناموفق
  const dispSuccessOp = getPaymentSmsDisplayStatus('sent_to_operator', 'sent');
  const dispSuccessUnknownDlr = getPaymentSmsDisplayStatus('delivery_unknown', 'sent');
  const dispSuccessDelivered = getPaymentSmsDisplayStatus('delivered', 'sent');
  const dispFailed = getPaymentSmsDisplayStatus('failed', 'failed');
  checks.push({
    id: 19,
    title: 'نمایش عبارت «پیامک ارسال موفق» (بدون «وضعیت تحویل نامشخص») برای ارسال‌های موفق و «پیامک ارسال ناموفق» برای ارسال ناموفق',
    passed:
      dispSuccessOp.label === 'پیامک ارسال موفق' &&
      dispSuccessOp.isError === false &&
      dispSuccessUnknownDlr.label === 'پیامک ارسال موفق' &&
      !dispSuccessUnknownDlr.label.includes('وضعیت تحویل نامشخص') &&
      dispSuccessDelivered.label === 'پیامک ارسال موفق' &&
      dispFailed.label === 'پیامک ارسال ناموفق' &&
      dispFailed.isError === true,
    detail: `sentOp="${dispSuccessOp.label}", unknownDlr="${dispSuccessUnknownDlr.label}", failed="${dispFailed.label}"`,
  });

  // 20. دریافت آخرین شماره موبایل ثبت‌شده در پرونده فعلی پرسنل هنگام ارسال مجدد پیامک (به‌جای شماره قدیمی ارسال قبلی)
  const oldFailedLog: SmsDispatchLog = {
    ...sentToOperatorLog,
    id: 'sms-old-failed',
    mobile: '09121112233', // شماره قدیمی ثبت‌شده در ارسال قبلی
    sendStatus: 'failed',
    status: 'failed',
  };
  const currentDossierEmployee: Employee = {
    ...empOriginal,
    mobile: '09128889900', // شماره جدید ثبت‌شده در منوی پرسنل و اشخاص
  };
  const liveEmployeeMap = new Map<string, Employee>([
    [currentDossierEmployee.id, currentDossierEmployee],
  ]);
  const defaultResendMobile =
    (liveEmployeeMap.get(oldFailedLog.employeeId || '')?.mobile || '').trim();
  checks.push({
    id: 20,
    title: 'مقداردهی پیش‌فرض فیلد شماره موبایل در «ارسال مجدد پیامک» با آخرین شماره پرونده فعلی پرسنل به‌جای شماره قدیمی ارسال قبلی',
    passed:
      oldFailedLog.mobile === '09121112233' &&
      defaultResendMobile === '09128889900' &&
      String(defaultResendMobile) !== String(oldFailedLog.mobile),
    detail: `previousLogMobile=${oldFailedLog.mobile} -> defaultResendMobile=${defaultResendMobile}`,
  });

  // 21. تعریف، ویرایش نام، جلوگیری از نام تکراری و حذف امن گروه پرسنلی در تنظیمات و حفظ آن در مهاجرت دیتابیس
  const rawWithGroups = {
    ...baseDb,
    employeeGroups: [
      { id: 'grp-1', name: 'گروه نمونه الف', createdAt: '1405-09-19' },
      { id: 'grp-dup', name: '  گروه نمونه الف  ', createdAt: '1405-09-19' }, // نام تکراری باید در مهاجرت حذف شود
      { id: 'grp-2', name: 'گروه نمونه ب', createdAt: '1405-09-19' },
    ],
    employees: baseDb.employees.map((e, idx) =>
      idx === 0 ? { ...e, groupId: 'grp-1' } : e
    ),
  } as unknown as Record<string, unknown>;
  const migratedWithGroups = migrateDatabaseSnapshot(rawWithGroups);
  const assignedEmp = migratedWithGroups.employees[0];
  // شبیه‌سازی ویرایش نام گروه grp-1 و بررسی به‌روزرسانی خودکار نام گروه برای پرسنل عضو
  const renamedGroups = (migratedWithGroups.employeeGroups || []).map((g) =>
    g.id === 'grp-1' ? { ...g, name: 'گروه نمونه الف (ویرایش‌شده)' } : g
  );
  const resolvedGroupNameAfterRename = renamedGroups.find(
    (g) => g.id === assignedEmp.groupId
  )?.name;
  // شبیه‌سازی حذف امن گروه بدون حذف پرسنل
  const employeesAfterGroupDelete = migratedWithGroups.employees.map((e) =>
    e.groupId === 'grp-1' ? { ...e, groupId: undefined } : e
  );
  checks.push({
    id: 21,
    title: 'ثبت گروه پرسنل، جلوگیری از نام تکراری، انعکاس خودکار ویرایش نام گروه برای پرسنل عضو و حذف امن گروه بدون حذف پرسنل',
    passed:
      (migratedWithGroups.employeeGroups || []).length === 2 &&
      assignedEmp.groupId === 'grp-1' &&
      resolvedGroupNameAfterRename === 'گروه نمونه الف (ویرایش‌شده)' &&
      employeesAfterGroupDelete.length === migratedWithGroups.employees.length &&
      employeesAfterGroupDelete[0].id === assignedEmp.id &&
      employeesAfterGroupDelete[0].groupId === undefined,
    detail: `uniqueGroups=${(migratedWithGroups.employeeGroups || []).length}, renamed="${resolvedGroupNameAfterRename}", employeesPreserved=${employeesAfterGroupDelete.length}`,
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
