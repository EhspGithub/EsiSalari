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
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Scale,
  Users,
  CalendarDays,
  Info,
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

type GuideSectionFilter = 'all' | 'definitions' | 'software' | 'faq_examples';

interface FaqItem {
  id: number;
  question: string;
  answer: string[];
  formula?: string;
  highlightNote?: string;
}

const PAYROLL_FAQS: FaqItem[] = [
  {
    id: 1,
    question: 'ساعت موظفی ماهانه کارمند پاره‌وقت چگونه محاسبه می‌شود؟',
    answer: [
      'ساعت موظفی ماهانه بر اساس ساعات کار روزانه و روزهای کاری مشخص‌شده در قرارداد فعال پرسنل و تقاطع آن با تقویم واقعی ماه محاسبه می‌شود.',
      'برای مثال، اگر فرد روزانه ۴ ساعت و ۵ روز در هفته (شنبه تا چهارشنبه) کار کند، در آبان ۱۴۰۵ (۳۰ روز، ۵ جمعه، ۴ پنجشنبه غیرکاری) تعداد ۲۱ روز کاری دارد و ساعت موظفی او برابر ۸۴ ساعت است.',
      'پنجشنبه و جمعه در این قرارداد روز کاری نیستند و نباید ساعت حضور برای آن‌ها محاسبه شود.',
    ],
    formula: '۳۰ − ۵ جمعه − ۴ پنجشنبه غیرکاری = ۲۱ روز کاری ← ۲۱ × ۴ = ۸۴ ساعت',
  },
  {
    id: 2,
    question: 'آیا جمعه و پنجشنبه هر دو از ساعت موظفی کم می‌شوند؟',
    answer: [
      'اگر طبق قرارداد، پنجشنبه و جمعه روز کاری فرد نباشند، هیچ‌کدام در ساعات حضور موظفی او محاسبه نمی‌شوند.',
      'اما از نظر حقوق و دستمزد، جمعه تعطیل هفتگی با مزد (ماده ۶۲ قانون کار) است و نباید مانند یک روز غیبت یا تعطیلی بدون مزد با آن رفتار شود.',
      'پنجشنبه نیز در این مثال روز غیرکاری قراردادی است. نرم‌افزار تفاوت بین «روز غیرکاری قراردادی» و «تعطیل هفتگی با مزد» را به‌طور کامل رعایت می‌کند.',
    ],
  },
  {
    id: 3,
    question: 'اگر تعطیل رسمی در روز کاری کارمند قرار بگیرد، چه اتفاقی می‌افتد؟',
    answer: [
      'اگر تعطیل رسمی با یکی از روزهای کاری قرارداد فرد مصادف شود، آن روز نباید به‌عنوان غیبت یا کسری کار کارمند ثبت شود.',
      'ساعات حضور مورد انتظار آن روز مطابق مقررات از ساعت موظفی حضور کسر می‌شود و وضعیت مزد تعطیل رسمی نیز مطابق قانون حفظ می‌گردد.',
    ],
    formula: 'روزهای کاری قابل احتساب = روزهای تقاطع قرارداد و تقویم − تعطیلات رسمی واقع‌شده در روز کاری',
  },
  {
    id: 4,
    question: 'ضریب پاره‌وقت فقط روی حقوق پایه اعمال می‌شود؟',
    answer: [
      'خیر. طبق ماده ۳۹ قانون کار، اصل بر این است که مزد و مزایای کارگر نیمه‌وقت به نسبت ساعات کار انجام‌شده محاسبه شود. بنابراین در محاسبه معمول، مواردی مانند حقوق پایه، بن کارگری، حق مسکن و حق تأهل نیز می‌توانند متناسب با ضریب پاره‌وقت محاسبه شوند.',
      'کارفرما می‌تواند در چارچوب قانون، مزایای بیشتری از حداقل استحقاق قانونی پرداخت کند؛ بنابراین پرداخت کامل بعضی مزایا به کارمند پاره‌وقت یک امتیاز بیشتر از سوی کارفرما محسوب می‌شود.',
      'در سامانه نسیم، در منوی «تنظیم حقوق و ساعت کار» امکان تعریف مستقل نحوه اعمال ضریب برای هر قلم حقوقی وجود دارد و روش انتخاب‌شده به‌صورت شفاف در فیش حقوقی نمایش داده می‌شود. حق اولاد نیز با رعایت شرایط قانونی خاص خود محاسبه می‌گردد.',
    ],
  },
  {
    id: 5,
    question: 'ضریب پاره‌وقت چگونه محاسبه می‌شود؟',
    answer: [
      'ضریب پاره‌وقت از تقسیم ساعات کار هفتگی قرارداد بر ۴۴ ساعت (سقف قانونی کار هفتگی) به دست می‌آید.',
      'مثال اول (۲۰ ساعت هفتگی): ۲۰ ÷ ۴۴ = ۴۵٫۴۵ درصد.',
      'مثال دوم (۳۵ ساعت هفتگی): ۳۵ ÷ ۴۴ = ۷۹٫۵۵ درصد.',
      'این ضریب برای محاسبه اقلام حقوقی متناسب با ساعات کار قرارداد استفاده می‌شود.',
    ],
    formula: 'ضریب پاره‌وقت = ساعات کار هفتگی قرارداد ÷ ۴۴ ساعت',
  },
  {
    id: 6,
    question: 'ساعت برنامه‌ریزی‌شده کارفرما چیست؟',
    answer: [
      'این فیلد نشان می‌دهد کارفرما برای فرد در ماه موردنظر چند ساعت کار برنامه‌ریزی کرده است و مقدار پیش‌فرض آن برابر ساعت موظفی ماهانه قرارداد است.',
      'اگر ساعت موظفی قراردادی فرد ۸۴ ساعت باشد و کارفرما فقط ۷۶ ساعت برای او برنامه‌ریزی کند، ۸ ساعت اختلاف «کسری ناشی از برنامه‌ریزی کارفرما» است و هرگز نباید به‌عنوان غیبت کارمند از حقوق او کسر شود.',
      'همچنین تغییر دستی ساعت برنامه‌ریزی‌شده کارفرما هیچ تغییری در ساعت موظفی قراردادی ایجاد نمی‌کند.',
    ],
    formula: 'کسری ناشی از برنامه‌ریزی کارفرما = حداکثر(۰ ، ساعت موظفی ماهانه − ساعت برنامه‌ریزی‌شده کارفرما)',
  },
  {
    id: 7,
    question: 'اگر کارمند در همان ساعات قرارداد، وظیفه دیگری انجام دهد، آیا اضافه‌کاری محسوب می‌شود؟',
    answer: [
      'خیر. اضافه‌کاری به انجام وظیفه متفاوت گفته نمی‌شود؛ بلکه به کار کردن بیش از ساعات عادی و قراردادی مربوط است.',
      'مثلاً کارمندی که از ساعت ۹ تا ۱۳ کار می‌کند، اگر ۳ ساعت وظیفه اصلی و ۱ ساعت وظیفه دیگری را انجام دهد، همچنان ۴ ساعت کار کرده است و آن ۱ ساعت اضافه‌کاری نیست.',
      'اما اگر فرد ۴ ساعت کار اصلی خود را انجام دهد و ۱ ساعت دیگر خارج از ساعات قرارداد کار کند، آن ۱ ساعت می‌تواند با رعایت شرایط قانونی به‌عنوان اضافه‌کاری محسوب شود.',
    ],
  },
  {
    id: 8,
    question: 'اگر کارکرد واقعی کمتر از ساعت موظفی باشد، آیا حتماً باید از حقوق او کسر شود؟',
    answer: [
      'خیر. ابتدا باید علت اختلاف مشخص شود. ممکن است ساعات کمتر ناشی از مرخصی استعلاجی، مرخصی استحقاقی مجاز، برنامه‌ریزی کمتر کارفرما، ثبت ناقص یا غیبت غیرمجاز باشد.',
      'در سامانه نسیم، اختلاف ساعات ابتدا به‌صورت خودکار در بخش «کسری کار تعیین‌تکلیف‌نشده» نمایش داده می‌شود و تا پیش از تعیین علت توسط مسئول ثبت کارکرد، به‌طور خودکار به‌عنوان غیبت غیرمجاز از حقوق کسر نمی‌شود.',
    ],
  },
  {
    id: 9,
    question: 'اگر کارکرد واقعی بیشتر از ساعت موظفی باشد، آیا تمام ساعات مازاد اضافه‌کاری است؟',
    answer: [
      'هر ساعت کار بیش از ساعات عادی و برنامه کاری معتبر می‌تواند ساعت مازاد باشد، اما برای ثبت و پرداخت اضافه‌کاری باید شرایط قانونی آن از جمله موافقت کارگر و ضوابط فوق‌العاده اضافه‌کاری رعایت شود.',
      'نرم‌افزار اختلاف ساعات را به‌صورت خودکار به‌عنوان «اضافه‌کاری پیشنهادی» شناسایی و نمایش می‌دهد تا پس از بررسی و تأیید مسئول مربوطه در فیلد اضافه‌کاری و محاسبات فیش لحاظ شود.',
    ],
    formula: 'اضافه‌کاری پیشنهادی = حداکثر(۰ ، کارکرد واقعی − ساعت برنامه‌ریزی‌شده کارفرما)',
  },
];

const INDEX_DEFINITIONS = [
  {
    title: 'روزهای مبنای محاسبه',
    badge: '۲۹ / ۳۰ / ۳۱ روز',
    desc: 'تعداد روزهای استاندارد ماه شمسی برای مخرج ضریب کارکرد ماهانه (مثلاً ۳۰ روز در آبان). این شاخص هرگز نباید با تعداد روزهای کاری قرارداد اشتباه گرفته شود.',
  },
  {
    title: 'روزهای اشتغال تقویمی',
    badge: 'با احتساب جمعه‌ها',
    desc: 'تعداد روزهایی که کارمند در ماه از نظر تقویمی در استخدام مجموعه بوده است. جمعه تعطیل هفتگی با مزد (ماده ۶۲) است و در این عدد لحاظ می‌شود.',
  },
  {
    title: 'روز غیرکاری قراردادی در برابر جمعه',
    badge: 'تفکیک قانونی',
    desc: 'در قرارداد ۵ روزه (شنبه تا چهارشنبه)، پنجشنبه «روز غیرکاری قراردادی» و جمعه «تعطیل هفتگی با مزد» است؛ هیچ‌یک در ساعات حضور موظفی شمرده نمی‌شوند.',
  },
  {
    title: 'تعطیلات رسمی در روز کاری',
    badge: 'بدون غیبت',
    desc: 'تعطیل رسمی که با روز کاری قرارداد مصادف شود از ساعات حضور موظفی کم می‌شود، بدون آنکه به‌عنوان غیبت یا کسری کار قابل کسر ثبت گردد.',
  },
  {
    title: 'ساعت موظفی ماهانه',
    badge: 'تقاطع تقویم × ساعت روزانه',
    desc: 'تعهد حضور ماهانه بر اساس تقاطع واقعی تقویم شمسی با روزهای کاری قرارداد فعال ضربدر ساعت کار روزانه قرارداد (مثلاً در آبان ۱۴۰۵: ۲۱ × ۴ = ۸۴ ساعت).',
  },
  {
    title: 'ساعت برنامه‌ریزی‌شده کارفرما',
    badge: 'قابل اصلاح دستی',
    desc: 'میزان ساعتی که کارفرما برای حضور کارمند برنامه‌ریزی کرده است. پیش‌فرض برابر ساعت موظفی است و کاهش دستی آن کسری کارفرما (غیرقابل کسر از حقوق) ایجاد می‌کند.',
  },
  {
    title: 'کارکرد واقعی و اضافه‌کاری پیشنهادی',
    badge: 'تأیید مسئول',
    desc: 'مجموع ساعات حضور واقعی ثبت‌شده در جدول ج. در صورت فزونی نسبت به برنامه کاری، اختلاف به‌عنوان «اضافه‌کاری پیشنهادی» جهت تأیید قانونی نمایش داده می‌شود.',
  },
  {
    title: 'کسری تعیین‌تکلیف‌نشده در برابر قابل کسر',
    badge: 'بدون دوباره‌کاری',
    desc: 'کمبود کارکرد نسبت به برنامه، خودکار غیبت محسوب نمی‌شود؛ ابتدا تعیین‌تکلیف‌نشده می‌ماند تا به استعلاجی، استحقاقی، بدون حقوق، غیبت یا کسری مجاز تخصیص یابد.',
  },
];

export const GuideAndEducationView: React.FC<GuideAndEducationViewProps> = ({
  currentLaw,
  workshops,
  globalItemConfigs,
}) => {
  const [activeSection, setActiveSection] = useState<GuideSectionFilter>('all');
  const [openFaqIds, setOpenFaqIds] = useState<number[]>([1]);

  const toggleFaq = (id: number) => {
    setOpenFaqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allFaqsOpen = openFaqIds.length === PAYROLL_FAQS.length;
  const toggleAllFaqs = () => {
    setOpenFaqIds(allFaqsOpen ? [] : PAYROLL_FAQS.map((f) => f.id));
  };

  // داده‌های آموزشی قابل تغییر برای شبیه‌ساز تعاملی «ادریس رحمتی»
  const [simWeeklyHours, setSimWeeklyHours] = useState(36);
  const [simStartDay, setSimStartDay] = useState(9);
  const [simMonthDays, setSimMonthDays] = useState(30);
  const [simFridaysCount, setSimFridaysCount] = useState(3);
  const [simDailyHours, setSimDailyHours] = useState(6);
  const [simShiftType, setSimShiftType] = useState<ShiftRotationType>('morning_evening');

  const [simBaseMonthly, setSimBaseMonthly] = useState(16625550);
  const [simGroceryMonthly, setSimGroceryMonthly] = useState(2200000);
  const [simHousingMonthly, setSimHousingMonthly] = useState(3000000);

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

  const showDefinitions = activeSection === 'all' || activeSection === 'definitions';
  const showSoftwareGuide = activeSection === 'all' || activeSection === 'software';
  const showFaqExamples = activeSection === 'all' || activeSection === 'faq_examples';

  return (
    <div className="space-y-6">
      {/* کادر عنوان آبی تیره یکپارچه منوی راهنما + نوار ناوبری سه بخش اصلی */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  مرکز راهنما، تعاریف شاخص‌ها و آموزش کاربردی حقوق و دستمزد
                </h2>
                <p className="text-xs text-sky-100/90 mt-0.5 leading-relaxed">
                  مرجع کامل تعاریف تقویمی و قانونی، راهنمای گام‌به‌گام کار با نرم‌افزار، پرسش‌وپاسخ‌های کلیدی، مثال عملی آبان ۱۴۰۵ و شبیه‌ساز تعاملی فیش حقوقی.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* نوار جابه‌جایی سریع میان ۳ بخش ساختاریافته راهنما */}
        <div className="p-3 sm:px-5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'نمایش کامل (هر ۳ بخش)', icon: BookOpen },
              { id: 'definitions', label: '۱. تعاریف شاخص‌ها', icon: Scale },
              { id: 'software', label: '۲. راهنمای کار با نرم‌افزار', icon: CheckCircle2 },
              {
                id: 'faq_examples',
                label: '۳. سؤالات مهم و مثال‌های کاربردی',
                icon: HelpCircle,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#163B6D] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* بخش اول: تعاریف شاخص‌ها                                             */}
      {/* ===================================================================== */}
      {showDefinitions && (
        <section className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Scale className="w-4 h-4 text-sky-200 shrink-0" />
                <span>۱. تعاریف شاخص‌ها و مفاهیم کلیدی ثبت کارکرد و محاسبه حقوق</span>
              </h3>
              <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md">
                {toPersianDigits(INDEX_DEFINITIONS.length)} شاخص اصلی
              </span>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {INDEX_DEFINITIONS.map((item) => (
                <div
                  key={item.title}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 leading-snug">
                      {item.title}
                    </h4>
                  </div>
                  <div className="text-[10.5px] font-bold text-blue-700 dark:text-blue-300">
                    {item.badge}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed text-justify">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* چهار محور آموزشی فنی: ضرایب، اثرگذاری تنظیمات، نوبت‌کاری و بیمه/مالیات */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* الف. آموزش ضرایب */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                <Sliders className="w-5 h-5 text-blue-600 shrink-0" />
                <span>سه ضریب اصلی حقوق و دستمزد</span>
              </div>

              <div className="space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                  <div className="font-extrabold text-blue-900 dark:text-blue-200">
                    الف) ضریب پاره‌وقت = ساعات کار هفتگی قرارداد ÷ ۴۴
                  </div>
                  <p className="mt-1">
                    نسبت ساعات هفتگی توافق‌شده به سقف ۴۴ ساعت قانونی هفته. مثال:{' '}
                    <strong className="tabular-nums">۲۰ ÷ ۴۴ = ۴۵٫۴۵٪</strong> و{' '}
                    <strong className="tabular-nums">۳۵ ÷ ۴۴ = ۷۹٫۵۵٪</strong>.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                  <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
                    ب) ضریب کارکرد ماهانه = روزهای اشتغال تقویمی ÷ روزهای مبنای محاسبه
                  </div>
                  <p className="mt-1">
                    برای استخدام از وسط ماه یا ترک کار در میانه ماه استفاده می‌شود (جمعه‌های با مزد حفظ می‌شوند). مثال:{' '}
                    <strong className="tabular-nums">۲۲ ÷ ۳۰ = ۷۳٫۳۳٪</strong>.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="font-extrabold text-slate-900 dark:text-white">
                    ج) ضریب نهایی = ضریب پاره‌وقت × ضریب کارکرد ماهانه
                  </div>
                  <p className="mt-1">
                    برای اقلامی که هر دو ضریب روی آن‌ها فعال است اعمال می‌شود.
                  </p>
                </div>
              </div>
            </div>

            {/* ب. نحوه اثرگذاری تنظیمات ضریب */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                <Layers className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>نحوه اثرگذاری تنظیمات ضریب روی هر قلم حقوقی</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                در منوی «تنظیم حقوق و ساعت کار»، هر قلم دو تیک مستقل برای ضریب پاره‌وقت و ضریب کارکرد ماهانه دارد. نمونه برای یک قلم <strong>۳٬۰۰۰٬۰۰۰ تومانی</strong> (۳۶ ساعت هفتگی، ۲۲ روز از ۳۰ روز):
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                      <th className="py-2 px-2.5 text-right">حالت تنظیمات قلم</th>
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
                      <td className="py-2 px-2.5 font-bold">فقط ضریب کارکرد ماهانه فعال</td>
                      <td className="py-2 px-2.5 text-center text-emerald-600 font-bold">۷۳٫۳۳٪</td>
                      <td className="py-2 px-2.5 text-center font-bold">۲٬۲۰۰٬۰۰۰</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2.5 font-bold">فقط ضریب پاره‌وقت فعال</td>
                      <td className="py-2 px-2.5 text-center text-amber-600 font-bold">۸۱٫۸۲٪</td>
                      <td className="py-2 px-2.5 text-center font-bold">۲٬۴۵۴٬۵۴۵</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2.5 font-bold">هر دو ضریب غیرفعال (پرداخت کامل)</td>
                      <td className="py-2 px-2.5 text-center font-bold">۱۰۰٫۰۰٪</td>
                      <td className="py-2 px-2.5 text-center font-bold">۳٬۰۰۰٬۰۰۰</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* ج. نوبت‌کاری */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                <span>نوبت‌کاری و تفاوت آن با شیفت ثابت (مواد ۵۵ و ۵۶ قانون کار)</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                طبق <strong>ماده ۵۵ قانون کار</strong>، «کار نوبتی» کاری است که در طول ماه گردش دارد. اگر کارمند همیشه در یک شیفت ثابت (مثلاً همیشه صبح) مشغول باشد، <strong>مشمول فوق‌العاده نوبت‌کاری (۰٪) نیست</strong>.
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

            {/* د. بیمه و مالیات */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                <ShieldCheck className="w-5 h-5 text-purple-600 shrink-0" />
                <span>استقلال مشمولیت بیمه و مالیات برای هر قلم حقوقی</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                مشمول بیمه تأمین اجتماعی بودن و مشمول مالیات حقوق بودن دو ویژگی مستقل هستند که در «تنظیم حقوق و ساعت کار» جداگانه قابل تنظیم‌اند:
              </p>
              <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-2 list-disc list-inside leading-relaxed">
                <li>
                  <strong>مشمول هر دو (بیمه + مالیات):</strong> حقوق پایه، پایه سنوات، حق مسکن، بن کارگری، اضافه‌کاری و فوق‌العاده نوبت‌کاری.
                </li>
                <li>
                  <strong>معاف از بیمه (طبق ماده ۸۶ تأمین اجتماعی):</strong> حق اولاد (صرفاً در صورت احراز شرایط قانونی).
                </li>
                <li>
                  <strong>معاف از هر دو:</strong> فوق‌العاده مأموریت و هزینه‌های سفر شغلی (ماده ۴۶ قانون کار).
                </li>
                <li>
                  <strong>کسر بیمه سهم کارگر پیش از مالیات:</strong> طبق ماده ۱۳۷ قانون مالیات‌های مستقیم، ۷٪ حق بیمه کارگر از درآمد مشمول مالیات کسر و سپس مالیات پلکانی محاسبه می‌شود.
                </li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* بخش دوم: راهنمای کار با نرم‌افزار + شبیه‌ساز تعاملی                   */}
      {/* ===================================================================== */}
      {showSoftwareGuide && (
        <section className="space-y-5">
          {/* راهنمای گام‌به‌گام کار با منوهای سامانه */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sky-200 shrink-0" />
                <span>۲. راهنمای گام‌به‌گام کار با نرم‌افزار (منطبق با ۱۲ منوی اصلی)</span>
              </h3>
              <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md">
                ۱۵ محور کاربردی
              </span>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                {
                  n: '۱',
                  t: 'تعریف کارگاه و ثبت پرسنل',
                  d: 'ابتدا در منوی «تعریف کارگاه» مشخصات کارگاه و لوگو را ثبت کنید، سپس در منوی «پرسنل» کارمندان را با اتصال به کارگاه و قرارداد فعال تعریف نمایید.',
                },
                {
                  n: '۲',
                  t: 'بارگذاری لوگوی کارگاه و مهر و امضا',
                  d: 'در منوی «تعریف کارگاه» لوگوی کارگاه و در منوی «تنظیمات» تصویر مهر و امضا را بارگذاری کنید تا خودکار در فیش حقوقی و خروجی PDF/PNG درج شود.',
                },
                {
                  n: '۳',
                  t: 'تعریف قراردادها و روزهای کاری هفته',
                  d: 'در منوی «تعریف قراردادها»، ساعات کار روزانه و دقیقاً روزهای کاری هفته (مثلاً شنبه تا چهارشنبه) را انتخاب کنید تا ساعات هفتگی و ضریب پاره‌وقت خودکار محاسبه شوند.',
                },
                {
                  n: '۴',
                  t: 'ثبت کارکرد ماهانه و محاسبه تقویمی موظفی',
                  d: 'در منوی «ثبت کارکرد»، سیستم بر اساس تقویم واقعی ماه شمسی (۲۹، ۳۰ یا ۳۱ روز) و روزهای کاری قرارداد فعال، ساعت موظفی را دقیقاً محاسبه می‌کند.',
                },
                {
                  n: '۵',
                  t: 'تفکیک موظفی، برنامه کارفرما و کارکرد واقعی',
                  d: 'ساعت برنامه‌ریزی‌شده کارفرما به‌صورت پیش‌فرض برابر موظفی است و قابل اصلاح دستی است؛ کمبود شیفت کارفرما هرگز از حقوق کارمند کسر نمی‌شود.',
                },
                {
                  n: '۶',
                  t: 'اضافه‌کاری پیشنهادی و کسری تعیین‌تکلیف‌نشده',
                  d: 'کارکرد بیشتر از برنامه به‌عنوان «اضافه‌کاری پیشنهادی» جهت تأیید و کارکرد کمتر به‌عنوان «کسری تعیین‌تکلیف‌نشده» نمایش داده می‌شود تا علت آن دقیق ثبت شود.',
                },
                {
                  n: '۷',
                  t: 'تفاوت «ثبت موقت» و «ثبت نهایی»',
                  d: '«ثبت موقت» پیش‌نویس قابل تکمیل است. «ثبت نهایی» کارکرد و فیش را قفل و در آرشیو دائمی ذخیره می‌کند تا با تغییرات بعدی دستخوش تغییر نشود.',
                },
                {
                  n: '۸',
                  t: 'ویرایش کنترل‌شده فیش نهایی',
                  d: 'برای اصلاح دوره نهایی‌شده، با درج «علت اصلاح»، نسخه قبلی بدون ایجاد رکورد تکراری و همراه با ثبت تاریخچه بازبینی به‌روزرسانی می‌شود.',
                },
                {
                  n: '۹',
                  t: 'مدیریت مساعده و وام کارکنان',
                  d: 'در منوی «مساعده - وام» اقساط را تعریف کنید تا در فرم ثبت کارکرد هر ماه با تیک تأیید کارفرما (کامل یا جزئی) بدون اثر بر بیمه و مالیات کسر شوند.',
                },
                {
                  n: '۱۰',
                  t: 'مشاهده، چاپ و خروجی فیش حقوقی',
                  d: 'در منوی «فیش حقوقی» می‌توانید فیش کامل را مستقیم چاپ کنید یا با کیفیت دقیق به‌صورت PDF، تصویر PNG یا فایل HTML ذخیره نمایید.',
                },
                {
                  n: '۱۱',
                  t: 'تنظیم حقوق و ساعت کار',
                  d: 'قواعد اعمال ضریب پاره‌وقت، ضریب کارکرد، مشمولیت بیمه و مالیات برای هر قلم حقوقی به‌صورت عمومی یا اختصاصی برای هر پرسنل قابل تنظیم است.',
                },
                {
                  n: '۱۲',
                  t: 'بیمه، مالیات و قوانین سالانه',
                  d: 'نرخ‌های سالانه قانون کار، سقف بیمه، معافیت و پله‌های مالیاتی هر سال (۱۴۰۳، ۱۴۰۴، ۱۴۰۵ و سال‌های آینده) به‌صورت مستقل نگهداری می‌شوند.',
                },
                {
                  n: '۱۳',
                  t: 'سنوات و تسویه‌حساب پایان کار',
                  d: 'محاسبه دقیق سنوات خدمت، عیدی و پاداش قانونی و بازخرید مرخصی استفاده نشده هنگام پایان همکاری یا تسویه سالانه.',
                },
                {
                  n: '۱۴',
                  t: 'گزارش و آمار (کلی و فردی پرسنل)',
                  d: 'گزارش جامع لیست حقوق و بیمه (برای یک ماه یا همه ماه‌ها) همراه با گزارش فردی سوابق هر پرسنل، خروجی Excel (CSV) و چاپ رسمی.',
                },
                {
                  n: '۱۵',
                  t: 'تنظیمات و پشتیبان‌گیری خودکار و دستی',
                  d: 'در منوی «تنظیمات» می‌توانید فایل پشتیبان JSON بگیرید یا بازیابی کنید، پشتیبان‌گیری خودکار را مدیریت نمایید و سال مالی جدید بیفزایید.',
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

          {/* شبیه‌ساز تعاملی ادریس رحمتی */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-blue-600/40 p-5 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#163B6D] text-white flex items-center justify-center shrink-0">
                  <Calculator className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    شبیه‌ساز تعاملی محاسبه حقوق کارمند پاره‌وقت با شروع از وسط ماه و نوبت‌کاری
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    آزمایشگاه زنده «ادریس رحمتی» — پارامترها و تیک ضرایب را تغییر دهید و اثر آن را روی فیش حقوقی ببینید.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetEdrisScenario}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>بازنشانی مقادیر نمونه</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  تغییر زنده پارامترهای سناریو:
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
                    <label className="block font-bold mb-1">روز شروع اشتغال (۱ تا ۳۰)</label>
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
                    <label className="block font-bold mb-1">تعداد جمعه‌های بازه</label>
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
                    <label className="block font-bold mb-1">الگوی گردش شیفت (ماده ۵۶)</label>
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

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-2">
                    سیاست اعمال ضرایب در شبیه‌ساز:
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

              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <div className="text-[11px] text-slate-500">اشتغال / کاری / ساعت</div>
                    <div className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
                      {toPersianDigits(calendarEmploymentDays)} روز · {toPersianDigits(actualWorkingDays)} کاری ·{' '}
                      {toPersianDigits(totalActualWorkHours)} س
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
                    <div className="text-[11px] text-sky-200">ضریب نهایی</div>
                    <div className="text-lg font-extrabold tabular-nums">
                      {toPersianDigits((simulatedPayroll.finalCoefficient * 100).toFixed(2))}٪
                    </div>
                    <div className="text-[10px] text-sky-200/80">پاره‌وقت × کارکرد</div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 px-3 text-right">قلم حقوقی</th>
                        <th className="py-2.5 px-3 text-center">مبنا (تومان)</th>
                        <th className="py-2.5 px-3 text-center">ضریب</th>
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

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                خروجی فیش حقوقی کامل تولیدشده برای سناریوی آموزشی:
              </h4>
              <PayslipA4View payroll={simulatedPayroll} compactPreview={true} />
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* بخش سوم: سؤالات مهم و مثال‌های کاربردی حقوق و دستمزد                 */}
      {/* ===================================================================== */}
      {showFaqExamples && (
        <section className="space-y-6">
          {/* الف) پرسش‌های متداول به شکل آکاردئونی */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-sky-200 shrink-0" />
                <span>۳. سؤالات مهم و مثال‌های کاربردی حقوق و دستمزد</span>
              </h3>
              <button
                type="button"
                onClick={toggleAllFaqs}
                className="text-[11px] font-bold text-sky-100 bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 rounded-md cursor-pointer"
              >
                {allFaqsOpen ? 'بستن همه سؤالات' : 'باز کردن همه سؤالات (۹ پرسش)'}
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-2.5">
              {PAYROLL_FAQS.map((faq) => {
                const isOpen = openFaqIds.includes(faq.id);
                return (
                  <div
                    key={faq.id}
                    className={`rounded-xl border transition-colors overflow-hidden ${
                      isOpen
                        ? 'border-blue-300 dark:border-blue-800 bg-blue-50/35 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleFaq(faq.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-right cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-[#163B6D] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums">
                          {toPersianDigits(faq.id)}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {faq.question}
                        </span>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {faq.answer.map((paragraph, idx) => (
                          <p key={idx} className="text-justify">
                            {paragraph}
                          </p>
                        ))}
                        {faq.formula && (
                          <div className="mt-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 text-[11.5px] font-extrabold text-[#163B6D] dark:text-sky-300 tabular-nums">
                            فرمول: {faq.formula}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ب) مثال عملی محاسبه فیش حقوقی دو پرسنل پاره‌وقت در آبان ۱۴۰۵ */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-200 shrink-0" />
                <span>مثال عملی محاسبه فیش حقوقی دو پرسنل پاره‌وقت در آبان ۱۴۰۵</span>
              </h3>
              <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums">
                آبان ۱۴۰۵: ۳۰ روز · ۵ جمعه · ۴ پنجشنبه · ۲۱ روز کاری
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {/* تذکر آموزشی و حقوقی شفاف */}
              <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">
                    مبالغ زیر صرفاً به‌عنوان مثال آموزشی بر اساس مبالغ فرض‌شده سال ۱۴۰۵ نمایش داده شده‌اند و پیش از استفاده عملی باید با بخشنامه‌های مصوب و تنظیمات واقعی نرم‌افزار تطبیق داده شوند.
                  </p>
                  <p>
                    در این مثال، پرداخت کامل مزایای رفاهی یک <strong>سناریوی انتخابی کارفرما</strong> است (نه قاعده اجباری برای همه قراردادهای پاره‌وقت). همچنین هر دو فیش <strong>قبل از کسورات</strong> هستند و مبلغ خالص به وضعیت بیمه، مالیات و سایر کسورات قانونی بستگی دارد؛ حق اولاد نیز صرفاً در صورت احراز شرایط قانونی پرداخت می‌شود.
                  </p>
                </div>
              </div>

              {/* دو کارت مثال عملی کنار هم */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* پرسنل اول */}
                <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden flex flex-col">
                  <div className="px-4 py-3 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs sm:text-sm font-extrabold text-[#163B6D] dark:text-sky-300">
                        پرسنل اول — ۴ ساعت روزانه (۵ روز کاری در هفته)
                      </h4>
                      <span className="text-[11px] font-extrabold text-blue-800 dark:text-blue-200 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded-md tabular-nums">
                        موظفی آبان: ۲۱ × ۴ = ۸۴ ساعت
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>۲۰ ساعت هفتگی</span>
                      <span>· ضریب پاره‌وقت: ۴۵٫۴۵٪</span>
                      <span>· متأهل، ۱ فرزند</span>
                      <span>· بیش از ۱ سال سابقه</span>
                    </div>
                  </div>

                  <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            <th className="py-2 px-3 text-right">شرح (با فرض پرداخت کامل مزایای رفاهی)</th>
                            <th className="py-2 px-3 text-left">مبلغ (تومان)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-700 tabular-nums bg-white dark:bg-slate-900">
                          <tr>
                            <td className="py-2 px-3 font-bold">حقوق پایه متناسب با ضریب (۴۵٫۴۵٪)</td>
                            <td className="py-2 px-3 text-left font-extrabold text-[#163B6D] dark:text-sky-300">
                              ۷٬۵۵۷٬۰۶۸
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">بن کارگری کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۲٬۲۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">حق مسکن کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۳٬۰۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">حق تأهل کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۵۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">پایه سنوات کامل</td>
                            <td className="py-2 px-3 text-left font-bold">حدود ۵۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">حق اولاد</td>
                            <td className="py-2 px-3 text-left text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              مطابق استحقاق قانونی و تنظیمات
                            </td>
                          </tr>
                          <tr className="bg-blue-50/70 dark:bg-blue-950/30 font-extrabold">
                            <td className="py-2 px-3">جمع ناخالص (قبل از بیمه و مالیات)</td>
                            <td className="py-2 px-3 text-left text-[11px] text-[#163B6D] dark:text-sky-300">
                              حاصل جمع اقلام واجد شرایط
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      <strong>توجه:</strong> در صورت انتخاب کارفرما برای اعمال ضریب پاره‌وقت (۴۵٫۴۵٪) روی مزایای رفاهی، مبلغ بن کارگری، حق مسکن و حق تأهل نیز متناسب با ضریب تغییر می‌کند.
                    </p>
                  </div>
                </div>

                {/* پرسنل دوم */}
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden flex flex-col">
                  <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                        پرسنل دوم — ۷ ساعت روزانه (۵ روز کاری در هفته)
                      </h4>
                      <span className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-200 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-md tabular-nums">
                        موظفی آبان: ۲۱ × ۷ = ۱۴۷ ساعت
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>۳۵ ساعت هفتگی</span>
                      <span>· ضریب پاره‌وقت: ۷۹٫۵۵٪</span>
                      <span>· مجرد</span>
                      <span>· بیش از ۱ سال سابقه</span>
                    </div>
                  </div>

                  <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            <th className="py-2 px-3 text-right">شرح (با فرض پرداخت کامل مزایای رفاهی)</th>
                            <th className="py-2 px-3 text-left">مبلغ (تومان)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-700 tabular-nums bg-white dark:bg-slate-900">
                          <tr>
                            <td className="py-2 px-3 font-bold">حقوق پایه متناسب با ضریب (۷۹٫۵۵٪)</td>
                            <td className="py-2 px-3 text-left font-extrabold text-emerald-700 dark:text-emerald-300">
                              ۱۳٬۲۲۴٬۸۶۹
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">بن کارگری کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۲٬۲۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">حق مسکن کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۳٬۰۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">پایه سنوات کامل</td>
                            <td className="py-2 px-3 text-left font-bold">حدود ۵۰۰٬۰۰۰</td>
                          </tr>
                          <tr className="bg-emerald-50/70 dark:bg-emerald-950/30 font-extrabold">
                            <td className="py-2 px-3">جمع ناخالص (قبل از بیمه و مالیات)</td>
                            <td className="py-2 px-3 text-left text-[11px] text-emerald-800 dark:text-emerald-300">
                              حاصل جمع اقلام واجد شرایط
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      <strong>توجه:</strong> هر دو فیش پیش از کسورات (بیمه سهم کارگر ۷٪، مالیات پلکانی حقوق و سایر کسورات) محاسبه شده‌اند.
                    </p>
                  </div>
                </div>
              </div>

              {/* جدول مقایسه‌ای دو پرسنل در آبان ۱۴۰۵ */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  <CalendarDays className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                  <span>جدول مقایسه‌ای شاخص‌های کارکرد دو پرسنل در آبان ۱۴۰۵</span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs border-collapse min-w-[520px]">
                    <thead>
                      <tr className="bg-[#163B6D] text-white">
                        <th className="py-2.5 px-3 text-right">شاخص محاسباتی</th>
                        <th className="py-2.5 px-3 text-center">پرسنل اول (۴ ساعته / ۵ روزه)</th>
                        <th className="py-2.5 px-3 text-center">پرسنل دوم (۷ ساعته / ۵ روزه)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums bg-white dark:bg-slate-900">
                      {[
                        ['ساعات روزانه', '۴ ساعت', '۷ ساعت'],
                        ['ساعات هفتگی', '۲۰ ساعت (۵ × ۴)', '۳۵ ساعت (۵ × ۷)'],
                        ['ضریب پاره‌وقت', '۴۵٫۴۵٪ (۲۰ ÷ ۴۴)', '۷۹٫۵۵٪ (۳۵ ÷ ۴۴)'],
                        ['تعداد روزهای کاری ماه (آبان ۱۴۰۵)', '۲۱ روز (۳۰ − ۵ جمعه − ۴ پنجشنبه)', '۲۱ روز (۳۰ − ۵ جمعه − ۴ پنجشنبه)'],
                        ['ساعت موظفی ماهانه', '۸۴ ساعت (۲۱ × ۴)', '۱۴۷ ساعت (۲۱ × ۷)'],
                        ['ساعت برنامه‌ریزی‌شده کارفرما', '۸۴ ساعت (پیش‌فرض برابر موظفی)', '۱۴۷ ساعت (پیش‌فرض برابر موظفی)'],
                        ['کارکرد واقعی', '۸۴ ساعت', '۱۴۷ ساعت'],
                        ['اضافه‌کاری', 'صفر', 'صفر'],
                        ['کسری کار', 'صفر', 'صفر'],
                      ].map(([label, emp1Val, emp2Val], idx) => (
                        <tr
                          key={label}
                          className={
                            idx % 2 === 0
                              ? 'bg-white dark:bg-slate-900'
                              : 'bg-slate-50/70 dark:bg-slate-800/40'
                          }
                        >
                          <td className="py-2.5 px-3 font-extrabold text-slate-800 dark:text-slate-200">
                            {label}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-[#163B6D] dark:text-sky-300">
                            {emp1Val}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-700 dark:text-emerald-300">
                            {emp2Val}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
