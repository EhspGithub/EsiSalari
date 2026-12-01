import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { CalculatedPayrollResult, PayslipStampAlignment } from '../types/payroll';
import { formatToman, getMonthName, toPersianDigits } from './numberToPersianWords';
import { getShiftRotationLabel, splitPersianFullName } from './payrollEngine';
import { buildUnifiedPayslipNotes } from './payslipHelpers';

function escapeHtml(raw: string | number | undefined | null): string {
  const s = String(raw ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPayslipBaseFileName(payroll: CalculatedPayrollResult): string {
  const code = (payroll.employee.personnelCode || payroll.employee.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const monthStr = String(payroll.attendance.month).padStart(2, '0');
  return `Payslip-${code}-${payroll.attendance.year}-${monthStr}`;
}

/**
 * تولید HTML کامل و مستقل فیش حقوقی با ساختار استاندارد دسکتاپ A4
 * کاملاً مستقل از اندازه صفحه نمایش (حتی در موبایل خروجی دقیقاً قالب کامل دسکتاپ است)
 */
export function buildStandalonePayslipBodyHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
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

  const statutoryDeductionsTotal = payroll.workerInsurance + payroll.incomeTax;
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

  const unifiedNotes = buildUnifiedPayslipNotes(
    payroll.dynamicExplanations,
    attendance.description,
    attendance.syncedAutoNotes
  );

  const earningsRowsHtml = payroll.earnings
    .map((item, idx) => {
      const coeffText = item.coefficientLabel || 'ضریب: ۱۰۰٪';
      return `
        <tr>
          <td class="c-center c-num">${escapeHtml(toPersianDigits(idx + 1))}</td>
          <td class="c-right c-bold">${escapeHtml(item.title)}</td>
          <td class="c-right c-calc">
            <span class="calc-inline">مبنا: <strong>${escapeHtml(formatToman(item.baseAmount))}</strong> ت · ${escapeHtml(coeffText)}</span>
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

  const logoHtml = resolvedLogoDataUrl
    ? `<div class="logo-box"><img src="${resolvedLogoDataUrl}" alt="${escapeHtml(workshop.name)}" /></div>`
    : `<div class="logo-fallback">${escapeHtml(workshop.name)}</div>`;

  return `
    <div class="payslip-sheet" dir="rtl">
      <div class="sheet-inner">
        <!-- سربرگ -->
        <div class="header-grid">
          <div class="header-meta">
            <div><span class="lbl">شماره فیش:</span> <strong class="c-num">${escapeHtml(toPersianDigits(payroll.payslipNumber))}</strong></div>
            <div><span class="lbl">تاریخ صدور فیش:</span> <strong class="c-num c-navy">${escapeHtml(toPersianDigits(payroll.issueDate))}</strong></div>
            <div><span class="lbl">وضعیت فیش:</span> <span class="badge ${statusBadgeClass}">${escapeHtml(statusBadgeText)}</span></div>
          </div>
          <div class="header-center">
            <div class="header-kicker">صورت‌حساب و فیش حقوق و دستمزد ماهانه</div>
            <h1 class="header-title">${escapeHtml(workshop.name)}</h1>
            <div class="header-sub">${escapeHtml(workshop.departmentSubtitle || 'مدیریت منابع انسانی و امور کارکنان')}</div>
            <div class="header-code c-num">کد کارگاهی بیمه: ${escapeHtml(toPersianDigits(workshop.socialSecurityCode))}</div>
          </div>
          <div class="header-logo">${logoHtml}</div>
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
          <div class="grid-7">
            <div class="span-2"><span class="f-lbl">عنوان و کد قرارداد:</span><strong class="c-navy">${escapeHtml(contract ? `${contract.title} (${contract.code})` : 'قرارداد استاندارد قانون کار')}</strong></div>
            <div><span class="f-lbl">نوع و روش قرارداد:</span><strong>${escapeHtml(contractTypeLabel)} (${escapeHtml(contractMethodLabel)})</strong></div>
            <div><span class="f-lbl">ساعات هفتگی قرارداد:</span><strong class="c-num">${escapeHtml(toPersianDigits(payroll.weeklyWorkHours))} ساعت</strong></div>
            <div><span class="f-lbl">ساعات روزانه مبنا:</span><strong class="c-num">${escapeHtml(toPersianDigits(payroll.contractDailyWorkHours.toFixed(2)))} ساعت</strong></div>
            <div><span class="f-lbl">ضریب پاره‌وقت / ماهانه:</span><strong class="c-num c-navy">${escapeHtml(toPersianDigits((payroll.partTimeCoefficient * 100).toFixed(2)))}٪ / ${escapeHtml(toPersianDigits((payroll.monthlyWorkCoefficient * 100).toFixed(2)))}٪</strong></div>
            <div><span class="f-lbl">وضعیت نوبت‌کاری:</span><strong>${escapeHtml(getShiftRotationLabel(contract?.shiftRotationType || 'fixed'))}</strong></div>
          </div>
        </div>

        <!-- ۳ و ۴. جدول حقوق و مزایا و جدول کسورات -->
        <div class="tables-row">
          <div class="table-card col-7">
            <div class="table-head-bar">جدول حقوق و مزایا (مبنا، ضرایب اعمال‌شده و مبلغ نهایی)</div>
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:36px;">ردیف</th>
                  <th class="c-right" style="width:25%;">شرح آیتم حقوقی</th>
                  <th class="c-right" style="width:48%;">مبلغ مبنا و ضریب / نحوه محاسبه</th>
                  <th style="width:18%;">مبلغ نهایی (تومان)</th>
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
                  <th style="width:36px;">ردیف</th>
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
                <th>نوع کسر (مساعده یا قسط وام)</th>
                <th class="c-right">شرح</th>
                <th>مبلغ بدهی یا قسط (تومان)</th>
                <th>مبلغ کسرشده از حقوق (تومان)</th>
                <th>مانده بدهی پس از کسر (تومان)</th>
              </tr>
            </thead>
            <tbody>
              ${facilityRowsHtml}
            </tbody>
          </table>
        </div>

        <!-- ۶ و ۷. جدول مستقل گزارش کارکرد ماهانه و جدول خلاصه پرداخت -->
        <div class="bottom-row">
          <div class="table-card col-8">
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

          <div class="table-card col-4">
            <div class="table-head-bar">خلاصه پرداخت</div>
            <table class="data-table summary-table">
              <tbody>
                <tr><td class="s-lbl">جمع حقوق و مزایا</td><td class="c-center c-num c-bold">${escapeHtml(formatToman(payroll.grossSalary))}</td></tr>
                <tr><td class="s-lbl">کسورات قانونی (بیمه و مالیات)</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(statutoryDeductionsTotal))}</td></tr>
                <tr><td class="s-lbl">سایر کسورات (کسر کار و غیره)</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(otherDeductionsTotal))}</td></tr>
                <tr><td class="s-lbl">مساعده و اقساط کسرشده</td><td class="c-center c-num c-rose">${escapeHtml(formatToman(facilityAndAdvanceDeductionsTotal))}</td></tr>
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
  }
  .payslip-sheet {
    width: 100%;
    background: #ffffff;
    color: #0f172a;
    border: 2px solid #cbd5e1;
    border-radius: 14px;
    overflow: hidden;
  }
  .sheet-inner {
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 12px;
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
  }
  .header-meta {
    font-size: 11px;
    display: flex;
    flex-direction: column;
    gap: 5px;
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
    height: 60px;
    max-width: 145px;
    padding: 4px 8px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
  }
  .logo-box img { max-height: 50px; max-width: 130px; object-fit: contain; }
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
  .grid-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
  .grid-7 { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; }
  .span-2 { grid-column: span 2; }
  .span-3 { grid-column: span 3; }

  .tables-row {
    display: grid;
    grid-template-columns: 7fr 5fr;
    gap: 12px;
    align-items: start;
  }
  .bottom-row {
    display: grid;
    grid-template-columns: 8fr 4fr;
    gap: 12px;
    align-items: start;
  }
  .table-card {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    overflow: hidden;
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
  }
  .data-table th {
    background: #e6eef8;
    color: #1e293b;
    font-weight: 700;
    padding: 6px 7px;
    border-bottom: 1px solid #cbd5e1;
    border-left: 1px solid #cbd5e1;
    text-align: center;
  }
  .data-table th:last-child, .data-table td:last-child { border-left: none; }
  .data-table td {
    padding: 5.5px 7px;
    border-bottom: 1px solid #e2e8f0;
    border-left: 1px solid #cbd5e1;
    vertical-align: middle;
  }
  .data-table tr:last-child td { border-bottom: none; }
  .c-calc { font-size: 10.2px; }
  .calc-inline {
    color: #4338ca;
    font-weight: 600;
    white-space: nowrap;
    display: inline-block;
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

  @media print {
    @page {
      size: A4 landscape;
      margin: 7mm;
    }
    html, body { background: #ffffff !important; }
    .standalone-toolbar { display: none !important; }
    .payslip-page-wrap { max-width: none; width: 100%; margin: 0; padding: 0; }
    .payslip-sheet { border: 1px solid #cbd5e1; border-radius: 6px; }
  }
`;

export function buildStandalonePayslipHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean,
  includeToolbar = true
): string {
  const title = `فیش حقوقی ${payroll.employee.fullName} - ${getMonthName(payroll.attendance.month)} ${toPersianDigits(payroll.attendance.year)}`;
  const bodyMarkup = buildStandalonePayslipBodyHtml(payroll, hasExplicitAttendance);
  const toolbarHtml = includeToolbar
    ? `<div class="standalone-toolbar">
        <span>${escapeHtml(title)} — سامانه حقوق و دستمزد نسیم</span>
        <button type="button" onclick="window.print()">چاپ / ذخیره PDF</button>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1160" />
  <title>${escapeHtml(title)}</title>
  <style>${DESKTOP_PAYSLIP_CSS}</style>
</head>
<body>
  ${toolbarHtml}
  <div class="payslip-page-wrap">
    ${bodyMarkup}
  </div>
</body>
</html>`;
}

/**
 * دانلود فایل HTML مستقل و آفلاین فیش حقوقی (با ساختار کامل دسکتاپ)
 */
export function downloadPayslipHtml(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
): void {
  const html = buildStandalonePayslipHtml(payroll, hasExplicitAttendance, true);
  const blob = new Blob(['\uFEFF' + html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${getPayslipBaseFileName(payroll)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * چاپ مستقیم فیش حقوقی با ساختار کامل دسکتاپ A4 (حتی هنگام اجرا روی گوشی موبایل)
 */
export function printPayslipDesktopLayout(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
): Promise<void> {
  return new Promise((resolve) => {
    const html = buildStandalonePayslipHtml(payroll, hasExplicitAttendance, false);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1160px';
    iframe.style.height = '820px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        resolve();
      }, 600);
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      } finally {
        cleanup();
      }
    };

    // اطمینان از بارگذاری تصاویر (لوگو و مهر) پیش از چاپ
    setTimeout(triggerPrint, 250);
  });
}

/**
 * رندر غیرمرئی فیش حقوقی با عرض ثابت دسکتاپ (۱۱۶۰ پیکسل) به تصویر PNG باکیفیت
 * حتی روی موبایل، خروجی دقیقاً قالب استاندارد و کامل دسکتاپ خواهد بود.
 */
async function renderDesktopPayslipToPngDataUrl(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '1160px';
  host.style.background = '#ffffff';
  host.style.padding = '16px';
  host.style.zIndex = '-1';
  host.setAttribute('dir', 'rtl');

  const styleEl = document.createElement('style');
  styleEl.textContent = DESKTOP_PAYSLIP_CSS;
  host.appendChild(styleEl);

  const contentWrap = document.createElement('div');
  contentWrap.innerHTML = buildStandalonePayslipBodyHtml(payroll, hasExplicitAttendance);
  host.appendChild(contentWrap);

  document.body.appendChild(host);

  try {
    // انتظار کوتاه برای اعمال استایل‌ها و فونت
    await new Promise((r) => setTimeout(r, 120));
    const targetNode = contentWrap.firstElementChild as HTMLElement;
    const rect = targetNode.getBoundingClientRect();
    const width = Math.max(1120, Math.ceil(rect.width));
    const height = Math.max(600, Math.ceil(rect.height));

    let dataUrl: string;
    try {
      dataUrl = await toPng(targetNode, {
        width,
        height,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: false,
      });
    } catch {
      // پشتیبان ایمن برای محیط‌های آفلاین یا خطای CORS فونت
      dataUrl = await toPng(targetNode, {
        width,
        height,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        skipFonts: true,
      });
    }

    return { dataUrl, width, height };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

/**
 * دانلود تصویر باکیفیت PNG از فیش حقوقی (قالب کامل دسکتاپ)
 */
export async function downloadPayslipPng(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
): Promise<void> {
  const { dataUrl } = await renderDesktopPayslipToPngDataUrl(payroll, hasExplicitAttendance);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${getPayslipBaseFileName(payroll)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * تولید و دانلود فایل PDF واقعی A4 افقی از فیش حقوقی (با قالب کامل دسکتاپ در موبایل و دسکتاپ)
 */
export async function downloadPayslipPdf(
  payroll: CalculatedPayrollResult,
  hasExplicitAttendance: boolean
): Promise<void> {
  const { dataUrl, width, height } = await renderDesktopPayslipToPngDataUrl(
    payroll,
    hasExplicitAttendance
  );

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 297mm
  const pageHeight = pdf.internal.pageSize.getHeight(); // 210mm
  const margin = 7;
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
  pdf.save(`${getPayslipBaseFileName(payroll)}.pdf`);
}
