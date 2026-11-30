import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  RotateCcw,
  CheckCircle2,
  Sliders,
  Layers,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import {
  AnnualLaw,
  AttendanceRecord,
  Employee,
  EmploymentContractTemplate,
  SalaryItemConfig,
  ShiftRotationType,
  Workshop,
} from '../types/payroll';
import {
  calculateMonthlyPayroll,
  getShiftRotationLabel,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
} from '../utils/payrollEngine';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import { PayslipA4View } from './PayslipA4View';

interface GuideAndEducationViewProps {
  currentLaw: AnnualLaw;
  workshops: Workshop[];
  globalItemConfigs: SalaryItemConfig[];
}

export const GuideAndEducationView: React.FC<GuideAndEducationViewProps> = ({
  currentLaw,
  workshops,
  globalItemConfigs,
}) => {
  // داده‌های آموزشی قابل تغییر برای شبیه‌ساز تعاملی «ادریس رحمتی» (صرفاً آموزشی و جدا از نرخ ثابت سال جاری)
  const [simWeeklyHours, setSimWeeklyHours] = useState(36);
  const [simStartDay, setSimStartDay] = useState(9); // شروع از روز ۹ آبان ← ۲۲ روز تقویمی اشتغال
  const [simMonthDays, setSimMonthDays] = useState(30);
  const [simFridaysCount, setSimFridaysCount] = useState(3);
  const [simDailyHours, setSimDailyHours] = useState(6);
  const [simShiftType, setSimShiftType] = useState<ShiftRotationType>('morning_evening');

  // مبالغ نمونه آموزشی (منطبق با جدول بخش سوم پرامپت)
  const [simBaseMonthly, setSimBaseMonthly] = useState(16625550);
  const [simGroceryMonthly, setSimGroceryMonthly] = useState(2200000);
  const [simHousingMonthly, setSimHousingMonthly] = useState(3000000);

  // سیاست ضرایب قابل تغییر در شبیه‌ساز (پیش‌فرض: سیاست نهایی کارفرما — ضرایب فقط روی حقوق پایه)
  const [simRules, setSimRules] = useState<
    Record<'base_salary' | 'grocery' | 'housing' | 'shift_work', { pt: boolean; mw: boolean }>
  >({
    base_salary: { pt: true, mw: true },
    grocery: { pt: false, mw: false },
    housing: { pt: false, mw: false },
    shift_work: { pt: false, mw: false },
  });

  const handleResetEdrisScenario = () => {
    setSimWeeklyHours(36);
    setSimStartDay(9);
    setSimMonthDays(30);
    setSimFridaysCount(3);
    setSimDailyHours(6);
    setSimShiftType('morning_evening');
    setSimBaseMonthly(16625550);
    setSimGroceryMonthly(2200000);
    setSimHousingMonthly(3000000);
    setSimRules({
      base_salary: { pt: true, mw: true },
      grocery: { pt: false, mw: false },
      housing: { pt: false, mw: false },
      shift_work: { pt: false, mw: false },
    });
  };

  const calendarEmploymentDays = Math.max(1, simMonthDays - simStartDay + 1);
  const actualWorkingDays = Math.max(0, calendarEmploymentDays - simFridaysCount);
  const totalActualWorkHours = Number((actualWorkingDays * simDailyHours).toFixed(1));

  const simulatedPayroll = useMemo(() => {
    const simWorkshop: Workshop =
      workshops[1] ||
      workshops[0] || {
        id: 'edu-ws-default',
        name: 'کارگاه آموزشی نمونه (داروخانه)',
        departmentSubtitle: 'مدیریت امور پرسنلی و شیفت‌ها',
        employerName: 'کارفرمای نمونه آموزشی',
        nationalId: '10100000000',
        socialSecurityCode: '0000000000',
        economicCode: '411000000000',
        phone: '',
        address: 'تهران',
        description: 'کارگاه پیش‌فرض شبیه‌ساز آموزشی',
        isActive: true,
      };
    const simContract: EmploymentContractTemplate = {
      id: 'sim-cnt-edris',
      code: 'EDU-PT36-SH10',
      title: 'قرارداد آموزشی پاره‌وقت نوبت‌کاری',
      method: 'custom_employer',
      contractType: simWeeklyHours < LEGAL_WEEKLY_HOURS ? 'part_time' : 'full_time',
      referenceYear: 1405,
      validFrom: `1405/08/${String(simStartDay).padStart(2, '0')}`,
      validTo: '1406/08/09',
      isActive: true,
      weeklyWorkHours: simWeeklyHours,
      shiftRotationType: simShiftType,
      baseMonthlySalary: simBaseMonthly,
      seniorityMonthlySalary: 0,
      housingOverride: simHousingMonthly,
      groceryOverride: simGroceryMonthly,
      marriageOverride: 0,
      specialConditions: '',
      contractBodyText: '',
      description: '',
      createdAt: '',
      updatedAt: '',
    };

    const simEmployee: Employee = {
      id: 'sim-edris',
      workshopId: simWorkshop.id,
      currentContractId: simContract.id,
      contractStartDate: simContract.validFrom,
      contractEndDate: simContract.validTo,
      contractHistory: [],
      personnelCode: '0129',
      fullName: 'ادریس رحمتی',
      fatherName: 'جلال',
      nationalCode: '0091122334',
      idNumber: '2209',
      birthDate: '1377/03/19',
      maritalStatus: 'single',
      childrenCount: 0,
      mobile: '09127778899',
      address: 'تهران',
      educationDegree: 'کارشناسی',
      studyField: 'علوم آزمایشگاهی',
      jobTitle: 'کارشناس شیفت و پذیرش (سناریوی آموزشی)',
      department: 'خدمات شیفتی',
      hireDate: simContract.validFrom,
      startDate: simContract.validFrom,
      employmentType: 'contractual',
      contractType: simContract.contractType,
      insuranceNumber: '0099112233',
      bankCard: '',
      bankAccount: '',
      shebaNumber: '',
      taxExemptionStatus: 'normal',
      insuranceStatus: 'insured',
      previousYearsExperience: 0,
      lastSeveranceBaseDate: simContract.validFrom,
      hasPayrollHistory: false,
      isActive: true,
      description: '',
    };

    const simAttendance: AttendanceRecord = {
      id: 'sim-att-edris',
      employeeId: simEmployee.id,
      year: 1405,
      month: 8,
      standardMonthDays: simMonthDays,
      weeklyWorkHours: simWeeklyHours,
      actualWorkDays: calendarEmploymentDays,
      actualWorkHours: totalActualWorkHours,
      overtimeHours: 0,
      undertimeHours: 0,
      missionDays: 0,
      missionHours: 0,
      paidLeaveDays: 0,
      sickLeaveDays: 0,
      unpaidLeaveDays: Math.max(0, simMonthDays - calendarEmploymentDays),
      absenceDays: 0,
      officialHolidayDays: 0,
      weeklyPaidFridays: simFridaysCount,
      fridayWorkDays: 0,
      fridayWorkHours: 0,
      nightWorkHours: 0,
      shiftWorkPercent: getShiftRotationPercent(simShiftType),
      agreedBonus: 0,
      otherBenefits: 0,
      advancePayment: 0,
      otherDeductions: 0,
      description: `سناریوی آموزشی آبان ۱۴۰۵: اشتغال از روز ${toPersianDigits(simStartDay)} (${toPersianDigits(calendarEmploymentDays)} روز تقویمی، ${toPersianDigits(simFridaysCount)} جمعه، ${toPersianDigits(actualWorkingDays)} روز کاری، ${toPersianDigits(totalActualWorkHours)} ساعت کار واقعی)`,
    };

    const simConfigs: SalaryItemConfig[] = globalItemConfigs.map((cfg) => {
      if (cfg.code === 'base_salary') {
        return {
          ...cfg,
          isActive: true,
          applyPartTimeCoefficient: simRules.base_salary.pt,
          applyMonthlyWorkCoefficient: simRules.base_salary.mw,
        };
      }
      if (cfg.code === 'grocery') {
        return {
          ...cfg,
          isActive: true,
          applyPartTimeCoefficient: simRules.grocery.pt,
          applyMonthlyWorkCoefficient: simRules.grocery.mw,
        };
      }
      if (cfg.code === 'housing') {
        return {
          ...cfg,
          isActive: true,
          applyPartTimeCoefficient: simRules.housing.pt,
          applyMonthlyWorkCoefficient: simRules.housing.mw,
        };
      }
      if (cfg.code === 'shift_work') {
        return {
          ...cfg,
          isActive: true,
          applyPartTimeCoefficient: simRules.shift_work.pt,
          applyMonthlyWorkCoefficient: simRules.shift_work.mw,
        };
      }
      return cfg;
    });

    return calculateMonthlyPayroll({
      employee: simEmployee,
      workshop: simWorkshop,
      contract: simContract,
      attendance: simAttendance,
      law: currentLaw,
      itemConfigs: simConfigs,
      loans: [],
    });
  }, [
    workshops,
    simWeeklyHours,
    simStartDay,
    simMonthDays,
    simFridaysCount,
    simDailyHours,
    simShiftType,
    simBaseMonthly,
    simHousingMonthly,
    simGroceryMonthly,
    simRules,
    calendarEmploymentDays,
    actualWorkingDays,
    totalActualWorkHours,
    globalItemConfigs,
    currentLaw,
  ]);

  return (
    <div className="space-y-6">
      {/* هدر راهنما و آموزش */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              مرکز راهنما، آموزش کار با سامانه و شبیه‌ساز تعاملی فیش حقوقی
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              راهنمای کامل و منطبق با ساختار ۹ منویی سامانه، ضرایب محاسباتی، مدیریت لوگو و مهر و امضای فیش، ثبت موقت/نهایی و آزمایشگاه عملی حقوق و دستمزد.
            </p>
          </div>
        </div>
      </div>

      {/* راهنمای گام‌به‌گام کار با تمامی بخش‌های سامانه (۱۵ محور کاربردی) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>راهنمای گام‌به‌گام کار با سامانه (منطبق با منوهای فعلی)</span>
          </h3>
          <span className="text-[11px] font-bold text-slate-500">۱۵ محور کاربردی</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            {
              n: '۱',
              t: 'ثبت کارگاه و پرسنل (پرسنل و کارگاه)',
              d: 'ابتدا در تب «کارگاه‌ها» کارگاه یا شرکت خود را ثبت کنید، سپس در تب «پرسنل» کارمندان را با اتصال به کارگاه و قرارداد فعال تعریف نمایید.',
            },
            {
              n: '۲',
              t: 'بارگذاری و مدیریت لوگوی کارگاه',
              d: 'در بخش «پرسنل و کارگاه ← کارگاه‌ها» هنگام ایجاد یا ویرایش کارگاه، لوگوی PNG/JPG/WEBP (حداکثر ۲MB) را بارگذاری کنید تا خودکار در سربرگ فیش حقوقی درج شود.',
            },
            {
              n: '۳',
              t: 'تعریف و اختصاص قرارداد کاری (مدیریت قراردادها)',
              d: 'الگوهای قرارداد تمام‌وقت، پاره‌وقت یا ساعتی را همراه با ساعات هفتگی، الگوی شیفت و نوع نوبت‌کاری تعریف کرده و در پرونده پرسنل متصل نمایید.',
            },
            {
              n: '۴',
              t: 'ثبت کارکرد ماهانه و مأموریت (کارکرد و مأموریت)',
              d: 'کارمند، سال و ماه را انتخاب کنید؛ اطلاعات قرارداد به‌صورت خودکار بارگذاری می‌شود و فقط روزهای دوره، حضور واقعی، اضافه‌کاری، مرخصی و مأموریت را وارد نمایید.',
            },
            {
              n: '۵',
              t: 'تفکیک قرارداد، دوره محاسبه و کارکرد واقعی',
              d: 'اطلاعات قرارداد فقط خواندنی است. ساعات موظفی بر اساس تقویم دوره محاسبه می‌شود و کسری ناشی از کمبود شیفت کارفرما هرگز از حقوق کارمند کسر نمی‌گردد.',
            },
            {
              n: '۶',
              t: 'تفاوت «ثبت موقت» و «ثبت نهایی»',
              d: '«ثبت موقت» کارکرد را به‌عنوان پیش‌نویس قابل تکمیل ذخیره می‌کند و فیش را قطعی نمی‌کند. «ثبت نهایی» کارکرد را قفل و فیش رسمی بایگانی‌شده تولید می‌نماید.',
            },
            {
              n: '۷',
              t: 'ویرایش کارکرد و اصلاح کنترل‌شده فیش نهایی',
              d: 'از صفحه «فیش حقوقی» یا پیش‌نمایش می‌توانید با دکمه «ویرایش» مستقیم به فرم کارکرد برگردید. برای دوره‌های نهایی‌شده، با درج علت اصلاح و ثبت تاریخچه، نسخه قبلی بدون ایجاد رکورد تکراری به‌روزرسانی می‌شود.',
            },
            {
              n: '۸',
              t: 'مشاهده و کنترل فیش حقوقی (فیش حقوقی)',
              d: 'فیش حقوقی بدون اسکرول داخلی اضافه و به‌صورت کامل نمایش داده می‌شود و شامل جزئیات ضرایب، جدول حقوق و مزایا، کسورات، خلاصه پرداخت و مبلغ به حروف است.',
            },
            {
              n: '۹',
              t: 'چاپ مستقیم و دریافت PDF، تصویر و HTML',
              d: 'در نوار ابزار بالای فیش می‌توانید فیش را مستقیماً چاپ کنید یا با کیفیت دقیق و همراه با لوگو و مهر و امضا به‌صورت PDF، تصویر PNG یا فایل HTML ذخیره نمایید.',
            },
            {
              n: '۱۰',
              t: 'تنظیم مهر و امضای فیش حقوقی',
              d: 'در منوی «تنظیمات و راهنما ← تنظیمات ظاهر فیش حقوقی»، تصویر مهر، امضا یا تصویر ترکیبی مهر و امضا را برای هر کارگاه بارگذاری و جایگاه نمایش (راست/وسط/چپ) را تعیین کنید.',
            },
            {
              n: '۱۱',
              t: 'تنظیمات حقوق و سیاست ضرایب (تنظیمات حقوق)',
              d: 'در سیاست نهایی پیش‌فرض، ضریب پاره‌وقت و ضریب کارکرد ماهانه فقط روی «حقوق پایه» اعمال می‌شوند و بن کارگری، حق مسکن، حق تأهل و نوبت‌کاری تحت تأثیر این دو ضریب قرار نمی‌گیرند؛ هر آیتم به‌صورت مستقل قابل ویرایش است.',
            },
            {
              n: '۱۲',
              t: 'بیمه، مالیات و قوانین (بیمه، مالیات و قوانین)',
              d: 'نرخ‌های سالانه قانون کار، سقف بیمه تأمین اجتماعی، معافیت و پله‌های مالیاتی هر سال به‌صورت مستقل ذخیره و مدیریت می‌شوند.',
            },
            {
              n: '۱۳',
              t: 'سنوات، وام و تسویه‌حساب (سنوات و تسویه‌حساب)',
              d: 'ثبت اقساط وام کارکنان برای کسر خودکار در فیش ماهانه و محاسبه کامل سنوات، عیدی و بازخرید مرخصی هنگام تسویه‌حساب پایان کار.',
            },
            {
              n: '۱۴',
              t: 'گزارش جامع لیست حقوق و بیمه (گزارش و آمار)',
              d: 'فیلتر بر اساس کارگاه، مشاهده جمع ناخالص، بیمه سهم کارگر و کارفرما، مالیات و خالص پرداختی همراه با خروجی Excel (CSV) و چاپ لیست.',
            },
            {
              n: '۱۵',
              t: 'پشتیبان‌گیری، پاک‌سازی نمونه و سال مالی',
              d: 'در منوی «تنظیمات و راهنما» می‌توانید فایل پشتیبان JSON بگیرید یا بازیابی کنید، داده‌های نمونه پیش‌فرض را بدون آسیب به اطلاعات واقعی پاک کنید و سال‌های مالی جدید (مانند ۱۴۰۶) اضافه نمایید.',
            },
          ].map((item) => (
            <div
              key={item.n}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-1"
            >
              <div className="font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md bg-[#163B6D] text-white text-[10px] inline-flex items-center justify-center shrink-0">
                  {item.n}
                </span>
                <span>{item.t}</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.d}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* چهار بخش آموزشی جامع (بخش دوم پرامپت) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* ۱. آموزش ضرایب */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
            <Sliders className="w-5 h-5 text-blue-600" />
            <span>۱. آموزش سه ضریب اصلی حقوق و دستمزد</span>
          </div>

          <div className="space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
              <div className="font-extrabold text-blue-900 dark:text-blue-200">
                الف) ضریب پاره‌وقت = ساعات کار هفتگی کارمند ÷ ۴۴
              </div>
              <p className="mt-1">
                نشان‌دهنده نسبت ساعات کار توافق‌شده فرد به سقف ۴۴ ساعت قانونی کار در هفته است.
                مثال: اگر کارمند هفته‌ای ۳۶ ساعت کار کند ←{' '}
                <strong className="tabular-nums">۳۶ ÷ ۴۴ = ۰٫۸۱۸۲ (۸۱٫۸۲٪)</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
              <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
                ب) ضریب کارکرد ماهانه = روزهای تقویمی اشتغال در ماه ÷ روزهای مبنای ماه
              </div>
              <p className="mt-1">
                برای استخدام از وسط ماه یا ترک کار در اواسط ماه به کار می‌رود. جمعه‌های تعطیل با مزد از روزهای تقویمی اشتغال حذف نمی‌شوند.
                مثال: اشتغال از ۹ تا ۳۰ آبان (۲۲ روز) ←{' '}
                <strong className="tabular-nums">۲۲ ÷ ۳۰ = ۰٫۷۳۳۳ (۷۳٫۳۳٪)</strong>.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="font-extrabold text-slate-900 dark:text-white">
                ج) ضریب نهایی = ضریب پاره‌وقت × ضریب کارکرد ماهانه
              </div>
              <p className="mt-1">
                برای آیتم‌هایی که هر دو ضریب روی آن‌ها فعال است (مانند حقوق پایه):{' '}
                <strong className="tabular-nums">۰٫۸۱۸۲ × ۰٫۷۳۳۳ = ۰٫۶۰۰۰ (۶۰٫۰۰٪)</strong>.
              </p>
            </div>
          </div>
        </div>

        {/* ۲. آموزش نحوه محاسبه حقوق پایه و مزایا (تفاوت اعمال ضرایب) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
            <Layers className="w-5 h-5 text-emerald-600" />
            <span>۲. نحوه اثرگذاری تنظیمات ضریب روی هر آیتم (تنظیمات حقوق)</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            در منوی «تنظیمات حقوق»، هر آیتم دو تیک مستقل دارد. در سیاست پیش‌فرض سامانه، هر دو ضریب فقط روی <strong>حقوق پایه</strong> فعال هستند و مزایایی مانند بن کارگری، حق مسکن، حق تأهل و نوبت‌کاری بدون کسر ضریب محاسبه می‌شوند. فرض کنید مبنای یک آیتم <strong>۳٬۰۰۰٬۰۰۰ تومان</strong> باشد (کارمند ۳۶ ساعت در هفته، ۲۲ روز اشتغال):
          </p>
          <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                <th className="py-2 px-2.5 text-right">حالت تنظیمات آیتم</th>
                <th className="py-2 px-2.5 text-center">ضریب مؤثر</th>
                <th className="py-2 px-2.5 text-center">مبلغ نهایی (تومان)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
              <tr>
                <td className="py-2 px-2.5 font-bold">هر دو ضریب فعال (پاره‌وقت + کارکرد)</td>
                <td className="py-2 px-2.5 text-center text-blue-600 font-bold">۶۰٫۰۰٪</td>
                <td className="py-2 px-2.5 text-center font-bold">۱٬۸۰۰٬۰۰۰</td>
              </tr>
              <tr>
                <td className="py-2 px-2.5 font-bold">فقط ضریب کارکرد ماهانه فعال (ارفاقی)</td>
                <td className="py-2 px-2.5 text-center text-emerald-600 font-bold">۷۳٫۳۳٪</td>
                <td className="py-2 px-2.5 text-center font-bold">۲٬۲۰۰٬۰۰۰</td>
              </tr>
              <tr>
                <td className="py-2 px-2.5 font-bold">فقط ضریب پاره‌وقت فعال</td>
                <td className="py-2 px-2.5 text-center text-amber-600 font-bold">۸۱٫۸۲٪</td>
                <td className="py-2 px-2.5 text-center font-bold">۲٬۴۵۴٬۵۴۵</td>
              </tr>
              <tr>
                <td className="py-2 px-2.5 font-bold">هر دو ضریب غیرفعال (پرداخت ثابت)</td>
                <td className="py-2 px-2.5 text-center font-bold">۱۰۰٫۰۰٪</td>
                <td className="py-2 px-2.5 text-center font-bold">۳٬۰۰۰٬۰۰۰</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ۳. آموزش نوبت‌کاری (مواد ۵۵ و ۵۶ قانون کار) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
            <Clock className="w-5 h-5 text-amber-600" />
            <span>۳. آموزش نوبت‌کاری و تفاوت آن با شیفت ثابت (مواد ۵۵ و ۵۶ قانون کار)</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            طبق <strong>ماده ۵۵ قانون کار</strong>، «کار نوبتی» کاری است که در طول ماه گردش دارد (مثلاً یک روز یا یک هفته صبح و روز یا هفته بعد عصر). اگر کارمند همیشه در یک شیفت ثابت (مثلاً همیشه صبح یا همیشه عصر) مشغول باشد، <strong>مشمول فوق‌العاده نوبت‌کاری (۰٪) نیست</strong>.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
              <div className="font-extrabold text-amber-900 dark:text-amber-200">گردش صبح و عصر</div>
              <div className="text-lg font-extrabold text-amber-700 dark:text-amber-400 tabular-nums mt-1">۱۰٪</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">مثال: صبح ۹-۱۵ و عصر ۱۵-۲۱</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
              <div className="font-extrabold text-amber-900 dark:text-amber-200">گردش صبح، عصر و شب</div>
              <div className="text-lg font-extrabold text-amber-700 dark:text-amber-400 tabular-nums mt-1">۱۵٪</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">سه شیفت چرخشی کامل</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
              <div className="font-extrabold text-amber-900 dark:text-amber-200">صبح و شب / عصر و شب</div>
              <div className="text-lg font-extrabold text-amber-700 dark:text-amber-400 tabular-nums mt-1">۲۲٫۵٪</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">دو شیفت دارای نوبت شب</div>
            </div>
          </div>
        </div>

        {/* ۴. آموزش بیمه و مالیات */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
            <ShieldCheck className="w-5 h-5 text-purple-600" />
            <span>۴. آموزش استقلال مشمولیت بیمه و مالیات برای هر آیتم حقوقی</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            مشمول بیمه تأمین اجتماعی بودن و مشمول مالیات حقوق بودن دو ویژگی کاملاً مستقل هستند و در منوی «تنظیمات حقوق» و قراردادهای اختصاصی به‌صورت جداگانه تنظیم می‌شوند:
          </p>
          <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-2 list-disc list-inside leading-relaxed">
            <li>
              <strong>مشمول هر دو (بیمه + مالیات):</strong> حقوق پایه، پایه سنوات، حق مسکن، بن کارگری، اضافه‌کاری و فوق‌العاده نوبت‌کاری.
            </li>
            <li>
              <strong>معاف از بیمه، مشمول مالیات (یا قابل تنظیم):</strong> حق اولاد (طبق ماده ۸۶ قانون تأمین اجتماعی از کسر حق بیمه معاف است).
            </li>
            <li>
              <strong>معاف از هر دو (نه بیمه، نه مالیات):</strong> فوق‌العاده مأموریت و هزینه‌های سفر شغلی (ماده ۴۶ قانون کار).
            </li>
            <li>
              <strong>کسر بیمه سهم کارگر پیش از مالیات:</strong> طبق ماده ۱۳۷ قانون مالیات‌های مستقیم، حق بیمه سهم کارگر (۷٪) از درآمد مشمول مالیات کسر و سپس نرخ پلکانی با سقف معافیت سال جاری اعمال می‌شود.
            </li>
          </ul>
        </div>
      </div>

      {/* بخش سوم پرامپت: سناریوی آموزشی واقعی و شبیه‌ساز تعاملی ادریس رحمتی */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-blue-600/40 p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#163B6D] text-white flex items-center justify-center shrink-0">
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                مثال عملی محاسبه حقوق کارمند پاره‌وقت با شروع اشتغال از وسط ماه و نوبت‌کاری
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                سناریوی تعاملی «ادریس رحمتی» (مجرد، سابقه کمتر از ۱ سال، شیفت یک‌روزدرمیان صبح ۹ تا ۱۵ و عصر ۱۵ تا ۲۱) — مقادیر زیر صرفاً آموزشی بوده و قابل تغییر زنده هستند.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetEdrisScenario}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>بازنشانی به مقادیر اصلی ادریس رحمتی</span>
          </button>
        </div>

        {/* پنل تعاملی تغییر پارامترها */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* ورودی‌های قابل تغییر توسط مدیر */}
          <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white">
              تغییر زنده پارامترهای سناریو (آزمایشگاه محاسبات):
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold mb-1">ساعات کار هفتگی</label>
                <input
                  type="number"
                  min={1}
                  max={44}
                  value={simWeeklyHours}
                  onChange={(e) => setSimWeeklyHours(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">روز شروع اشتغال در ماه (۱ تا ۳۰)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={simStartDay}
                  onChange={(e) => setSimStartDay(Math.min(30, Math.max(1, Number(e.target.value))))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">ساعات کار روزانه</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={simDailyHours}
                  onChange={(e) => setSimDailyHours(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">تعداد جمعه‌های بازه اشتغال</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={simFridaysCount}
                  onChange={(e) => setSimFridaysCount(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>

              <div className="col-span-2">
                <label className="block font-bold mb-1">الگوی گردش شیفت (ماده ۵۶ قانون کار)</label>
                <select
                  value={simShiftType}
                  onChange={(e) => setSimShiftType(e.target.value as ShiftRotationType)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="morning_evening">{getShiftRotationLabel('morning_evening')}</option>
                  <option value="fixed">{getShiftRotationLabel('fixed')}</option>
                  <option value="three_shifts">{getShiftRotationLabel('three_shifts')}</option>
                  <option value="night_combo">{getShiftRotationLabel('night_combo')}</option>
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1">حقوق پایه تمام‌وقت (تومان)</label>
                <input
                  type="number"
                  value={simBaseMonthly}
                  onChange={(e) => setSimBaseMonthly(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">بن کارگری مبنا (تومان)</label>
                <input
                  type="number"
                  value={simGroceryMonthly}
                  onChange={(e) => setSimGroceryMonthly(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>

              <div className="col-span-2">
                <label className="block font-bold mb-1">حق مسکن مبنا (تومان)</label>
                <input
                  type="number"
                  value={simHousingMonthly}
                  onChange={(e) => setSimHousingMonthly(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                />
              </div>
            </div>

            {/* کنترل مستقل ضرایب روی ۴ آیتم اصلی سناریو */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-2">
                سیاست اعمال ضرایب در شبیه‌ساز (تیک بزنید و تغییر زنده را ببینید):
              </div>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-1 text-right">آیتم</th>
                    <th className="py-1 text-center">ضریب پاره‌وقت</th>
                    <th className="py-1 text-center">ضریب کارکرد ماهانه</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(
                    [
                      { key: 'base_salary', label: 'حقوق پایه' },
                      { key: 'grocery', label: 'بن کارگری' },
                      { key: 'housing', label: 'حق مسکن' },
                      { key: 'shift_work', label: 'فوق‌العاده نوبت‌کاری' },
                    ] as const
                  ).map((row) => (
                    <tr key={row.key}>
                      <td className="py-1.5 font-bold">{row.label}</td>
                      <td className="py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={simRules[row.key].pt}
                          onChange={() =>
                            setSimRules((prev) => ({
                              ...prev,
                              [row.key]: { ...prev[row.key], pt: !prev[row.key].pt },
                            }))
                          }
                          className="w-4 h-4 accent-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={simRules[row.key].mw}
                          onChange={() =>
                            setSimRules((prev) => ({
                              ...prev,
                              [row.key]: { ...prev[row.key], mw: !prev[row.key].mw },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-600 cursor-pointer"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* نمایش گام‌به‌گام محاسبه ضرایب و جدول فرمول هر آیتم */}
          <div className="lg:col-span-7 space-y-4">
            {/* خلاصه تقویمی و ۳ ضریب محاسبه‌شده */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">روزهای اشتغال / کاری / ساعت</div>
                <div className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
                  {toPersianDigits(calendarEmploymentDays)} روز · {toPersianDigits(actualWorkingDays)} کاری ·{' '}
                  {toPersianDigits(totalActualWorkHours)} ساعت
                </div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900">
                <div className="text-[11px] text-blue-700 dark:text-blue-300">ضریب پاره‌وقت</div>
                <div className="text-lg font-extrabold text-blue-900 dark:text-white tabular-nums">
                  {toPersianDigits((simulatedPayroll.partTimeCoefficient * 100).toFixed(2))}٪
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums">
                  {toPersianDigits(simWeeklyHours)} ÷ ۴۴
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">ضریب کارکرد ماهانه</div>
                <div className="text-lg font-extrabold text-emerald-900 dark:text-white tabular-nums">
                  {toPersianDigits((simulatedPayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums">
                  {toPersianDigits(calendarEmploymentDays)} ÷ {toPersianDigits(simMonthDays)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#133863] text-white">
                <div className="text-[11px] text-sky-200">ضریب نهایی (ترکیبی)</div>
                <div className="text-lg font-extrabold tabular-nums">
                  {toPersianDigits((simulatedPayroll.finalCoefficient * 100).toFixed(2))}٪
                </div>
                <div className="text-[10px] text-sky-200/80">پاره‌وقت × کارکرد</div>
              </div>
            </div>

            {/* جدول شفاف توضیح مرحله‌به‌مرحله هر آیتم */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-right">آیتم حقوقی</th>
                    <th className="py-2.5 px-3 text-center">مبلغ مبنا (تومان)</th>
                    <th className="py-2.5 px-3 text-center">ضریب اعمال‌شده</th>
                    <th className="py-2.5 px-3 text-right">فرمول محاسبه</th>
                    <th className="py-2.5 px-3 text-center">مبلغ نهایی (تومان)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {simulatedPayroll.earnings.map((item) => (
                    <tr key={item.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                        {formatToman(item.baseAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-blue-700 dark:text-blue-400">
                        {item.coefficientLabel}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        {item.formulaSummary}
                      </td>
                      <td className="py-2.5 px-3 text-center font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatToman(item.amount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-800 font-extrabold">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      جمع ناخالص حقوق و مزایا (قبل از کسر بیمه ۷٪ و مالیات)
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums text-[#102C54] dark:text-white">
                      {formatToman(simulatedPayroll.grossSalary)} تومان
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                بیمه سهم کارگر (۷٪): {formatToman(simulatedPayroll.workerInsurance)} تومان · مالیات:{' '}
                {formatToman(simulatedPayroll.incomeTax)} تومان · خالص پرداختی:{' '}
                <strong>{formatToman(simulatedPayroll.netPayable)} تومان</strong>
              </span>
            </div>
          </div>
        </div>

        {/* فیش حقوقی کامل و قابل مشاهده تولیدشده در انتهای سناریو */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
            خروجی فیش حقوقی کامل تولیدشده برای سناریوی آموزشی (قابل چاپ و بررسی جزئیات ضرایب):
          </h4>
          <PayslipA4View payroll={simulatedPayroll} compactPreview={true} />
        </div>
      </div>
    </div>
  );
};
