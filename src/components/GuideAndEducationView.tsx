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
import { SmartNumberInput } from './SmartNumberInput';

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
    question: 'آیا نرخ ساعتی کارمند پاره‌وقت با تمام‌وقت متفاوت است؟',
    answer: [
      'خیر. نرخ پایه هر ساعت کار عادی برای کارکنان تمام‌وقت و پاره‌وقت، در شرایط یکسان و با مزد مبنای یکسان، کاملاً برابر است و از تقسیم حداقل مزد روزانه آن سال بر ۷٫۳۳۳ ساعت (۷ ساعت و ۲۰ دقیقه) به دست می‌آید.',
      'برای مثال در سال ۱۴۰۵ با حداقل مزد روزانه ۵۵۴٬۱۸۵ تومان، نرخ پایه هر ساعت کار حدود ۷۵٬۵۷۱ تومان است و برای کارمند تمام‌وقت (۴۴ ساعت)، پاره‌وقت ۵ روزه (۲۰ ساعت) و پاره‌وقت ۴ روزه (۱۶ ساعت) یکسان محاسبه می‌شود.',
      'نرخ ساعتی کارمند پاره‌وقت هرگز نباید از تقسیم حقوق ماهانه پاره‌وقت بر حاصل‌ضرب ۳۰ در ساعات کار روزانه به دست آید؛ ضریب پاره‌وقت فقط در حقوق ماهانه و مزایای مشمول اعمال می‌شود، نه در کاهش نرخ پایه هر ساعت کار.',
    ],
    formula: 'نرخ پایه ساعتی = حداقل مزد روزانه ÷ ۷٫۳۳۳ ← ۱۴۰۵: ۵۵۴٬۱۸۵ ÷ ۷٫۳۳۳ ≈ ۷۵٬۵۷۱ تومان',
  },
  {
    id: 2,
    question: 'مزد جمعه برای کارمندی که کمتر از شش روز در هفته کار می‌کند چگونه محاسبه می‌شود؟',
    answer: [
      'طبق تبصره ۲ ماده ۶۲ قانون کار، برای کارگری که کمتر از ۶ روز در هفته کار می‌کند، مزد تعطیل هفتگی جمعه معادل یک‌ششم (۱/۶) مجموع مزد یا حقوق دریافتی او در روزهای کاری همان هفته است.',
      'بنابراین نباید برای تمام کارکنان پاره‌وقت، مزد جمعه معادل یک روز کامل ۷ ساعت و ۲۰ دقیقه‌ای منظور شود؛ بلکه مزد جمعه دقیقاً متناسب با ساعات و مزد کارکرد هفتگی است.',
      'مثال (۵ روز کاری، روزانه ۴ ساعت = ۲۰ ساعت هفتگی با نرخ ۷۵٬۵۷۱ تومان): مزد روزهای کاری هفته برابر ۱٬۵۱۱٬۴۲۰ تومان و مزد تعطیل هفتگی جمعه معادل یک‌ششم آن یعنی ۲۵۱٬۹۰۳ تومان است (جمع هفتگی: ۱٬۷۶۳٬۳۲۳ تومان).',
    ],
    formula: 'مزد تعطیل هفتگی جمعه = مجموع مزد روزهای کاری هفته ÷ ۶',
  },
  {
    id: 3,
    question: 'اگر کارمند چهار یا پنج روز در هفته کار کند، مزد جمعه چه تفاوتی خواهد داشت؟',
    answer: [
      'در هر دو حالت فرمول قانونی یکسان است (یک‌ششم مجموع مزد روزهای کاری هفته)، اما مبلغ مزد جمعه متناسب با ساعات کارکرد هفتگی تغییر می‌کند.',
      '۵ روز در هفته × ۴ ساعت (شنبه تا چهارشنبه = ۲۰ ساعت): مزد کارکرد هفته = ۲۰ × ۷۵٬۵۷۱ = ۱٬۵۱۱٬۴۲۰ تومان ← مزد جمعه = ۲۵۱٬۹۰۳ تومان ← جمع هفتگی = ۱٬۷۶۳٬۳۲۳ تومان.',
      '۴ روز در هفته × ۴ ساعت (شنبه تا سه‌شنبه = ۱۶ ساعت): مزد کارکرد هفته = ۱۶ × ۷۵٬۵۷۱ = ۱٬۲۰۹٬۱۳۶ تومان ← مزد جمعه = ۲۰۱٬۵۲۳ تومان ← جمع هفتگی = ۱٬۴۱۰٬۶۵۹ تومان.',
    ],
    formula: '۵ روزه (۲۰ س): ۲۵۱٬۹۰۳ تومان/هفته | ۴ روزه (۱۶ س): ۲۰۱٬۵۲۳ تومان/هفته',
  },
  {
    id: 4,
    question: 'آیا پنج‌شنبه‌ای که در قرارداد روز کاری نیست، مزد یک روز کاری مستقل دارد؟',
    answer: [
      'خیر. پنج‌شنبه‌ای که طبق قرارداد روز کاری کارمند نیست، «روز غیرکاری قراردادی» محسوب می‌شود؛ بنابراین نه به‌عنوان روز کارکرد در موظفی ثبت می‌شود و نه مزد یک روز کاری مستقل به آن تعلق می‌گیرد.',
      'با این حال، تعطیلی قراردادی پنج‌شنبه هرگز موجب حذف مزد قانونی تعطیل هفتگی جمعه نمی‌شود و مزد جمعه همچنان معادل یک‌ششم مجموع مزد روزهای کاری همان هفته محاسبه می‌گردد.',
    ],
  },
  {
    id: 5,
    question: 'آیا مزد جمعه باید جداگانه به حقوق ماهانه اضافه شود یا ممکن است قبلاً در حقوق ماهانه منظور شده باشد؟',
    answer: [
      'در قراردادهای ماهانه (تمام‌وقت و پاره‌وقت) که حقوق پایه از ضرب حقوق پایه ماهانه تمام‌وقت در ضریب پاره‌وقت محاسبه می‌شود، مزد تعطیل هفتگی جمعه از قبل به‌صورت متناسب در حقوق پایه ماهانه لحاظ شده است و نباید بار دیگر به‌عنوان ردیف جداگانه اضافه شود.',
      'کنترل عددی برای کارمند ۵ روزه با ۲۰ ساعت هفتگی در سال ۱۴۰۵: حقوق پایه ماهانه برابر ۱۶٬۶۲۵٬۵۵۰ × (۲۰ ÷ ۴۴) = ۷٬۵۵۷٬۰۶۸ تومان است که مجموع حدود ۸۵٫۷۱۴ ساعت کار واقعی و ۱۴٫۲۸۶ ساعت معادل مزد جمعه (۱۰۰ ساعت پرداختی × ۷۵٬۵۷۱ ≈ ۷٬۵۵۷٬۱۰۰ تومان؛ اختلاف ۳۲ تومان ناشی از گرد کردن نرخ ساعتی) را پوشش می‌دهد.',
      'در قراردادهای ساعتی صرف، نحوه پرداخت تعطیل هفتگی تابع شرایط توافق‌شده در قرارداد و مقررات قانونی مرتبط است و سامانه از محاسبه مضاعف جلوگیری می‌کند.',
    ],
    formula: 'حقوق پایه پاره‌وقت ماهانه = حقوق پایه تمام‌وقت × (ساعات هفتگی ÷ ۴۴) ← شامل مزد جمعه بدون تکرار',
  },
  {
    id: 6,
    question: 'تفاوت ساعات کار واقعی و ساعات معادل پرداختی چیست؟',
    answer: [
      '«ساعات کار واقعی» تعداد ساعاتی است که کارمند عملاً در روزهای کاری حضور دارد. مثلاً در قرارداد ۲۰ ساعت هفتگی (۵ روز × ۴ ساعت)، متوسط کارکرد واقعی ماهانه برابر (۲۰ × ۳۰) ÷ ۷ ≈ ۸۵٫۷۱۴ ساعت است (و در تقویم واقعی آبان ۱۴۰۵ برابر ۲۱ روز کاری × ۴ ساعت = ۸۴ ساعت).',
      '«ساعات معادل پرداختی» برابر مجموع ساعات کار واقعی به‌علاوه معادل ساعتی مزد تعطیل هفتگی جمعه (یک‌ششم ساعات کار، حدود ۱۴٫۲۸۶ ساعت در ماه) است که برای کارمند ۲۰ ساعته دقیقاً حدود ۱۰۰ ساعت معادل پرداختی می‌شود.',
    ],
    formula: '۸۵٫۷۱۴ ساعت کار واقعی + ۱۴٫۲۸۶ ساعت معادل جمعه = ۱۰۰ ساعت معادل پرداختی',
  },
  {
    id: 7,
    question: 'ساعت موظفی ماهانه کارمند پاره‌وقت و اثر تعطیلات رسمی چگونه محاسبه می‌شود؟',
    answer: [
      'ساعت موظفی ماهانه از تقاطع روزهای کاری مشخص‌شده در قرارداد فعال با تقویم واقعی ماه شمسی ضربدر ساعات کار روزانه محاسبه می‌شود. برای مثال در آبان ۱۴۰۵ (۳۰ روز، ۵ جمعه، ۴ پنجشنبه غیرکاری)، کارمند ۵ روزه ۴ ساعته ۲۱ روز کاری و ۸۴ ساعت موظفی دارد.',
      'اگر تعطیل رسمی با یکی از روزهای کاری قرارداد مصادف شود، آن روز غیبت یا کسری کار نیست و ساعات آن از موظفی حضور کسر می‌شود؛ در حالی که مزد تعطیل رسمی طبق قانون محفوظ می‌ماند.',
    ],
    formula: 'ساعت موظفی = (روزهای کاری تقویمی − تعطیلات رسمی واقع در روز کاری) × ساعت کار روزانه',
  },
  {
    id: 8,
    question: 'ضریب پاره‌وقت چگونه محاسبه می‌شود و روی چه اقلامی اعمال می‌گردد؟',
    answer: [
      'ضریب پاره‌وقت از تقسیم ساعات کار هفتگی قرارداد بر ۴۴ ساعت قانونی به دست می‌آید؛ مثلاً ۲۰ ÷ ۴۴ = ۴۵٫۴۵٪ و ۳۵ ÷ ۴۴ = ۷۹٫۵۵٪.',
      'طبق ماده ۳۹ قانون کار، این ضریب در محاسبه حقوق ماهانه و مزایای مشمول تناسب ساعات کار (مانند حقوق پایه، بن کارگری، حق مسکن و حق تأهل) به کار می‌رود و هرگز نرخ پایه هر ساعت کار را کاهش نمی‌دهد. کارفرما می‌تواند در منوی «تنظیم حقوق و ساعت کار» پرداخت کامل برخی مزایا را به‌عنوان امتیاز بیشتر تنظیم کند.',
    ],
    formula: 'ضریب پاره‌وقت = ساعات کار هفتگی قرارداد ÷ ۴۴ ساعت',
  },
  {
    id: 9,
    question: 'ساعت برنامه‌ریزی‌شده کارفرما چیست و چه تفاوتی با ساعت موظفی دارد؟',
    answer: [
      'ساعت برنامه‌ریزی‌شده نشان می‌دهد کارفرما برای کارمند در ماه موردنظر چند ساعت شیفت تعریف کرده است و پیش‌فرض آن برابر ساعت موظفی قراردادی است.',
      'اگر کارفرما کمتر از موظفی شیفت بدهد (مثلاً ۷۶ ساعت به‌جای ۸۴ ساعت)، ۸ ساعت اختلاف «کسری ناشی از برنامه‌ریزی کارفرما» محسوب شده و هرگز از حقوق کارمند کسر نمی‌شود.',
    ],
    formula: 'کسری کارفرما = حداکثر(۰ ، ساعت موظفی ماهانه − ساعت برنامه‌ریزی‌شده کارفرما)',
  },
  {
    id: 10,
    question: 'اگر کارکرد واقعی کمتر از ساعت موظفی باشد، آیا خودکار از حقوق کسر می‌شود؟',
    answer: [
      'خیر. اختلاف ساعات ابتدا در بخش «کسری کار تعیین‌تکلیف‌نشده» نمایش داده می‌شود تا علت آن (مرخصی استعلاجی، استحقاقی، بدون حقوق، غیبت غیرمجاز یا کمبود شیفت کارفرما) مشخص شود.',
      'تنها کسری کار تأییدشده منتسب به کارمند (مانند غیبت غیرمجاز یا مرخصی بدون حقوق) با نرخ پایه ساعتی یکسان (در ۱۴۰۵: ۷۵٬۵۷۱ تومان) کسر می‌گردد.',
    ],
  },
  {
    id: 11,
    question: 'اضافه‌کاری چه زمانی محاسبه می‌شود و آیا انجام وظیفه متفاوت در ساعات عادی اضافه‌کاری است؟',
    answer: [
      'اضافه‌کاری مربوط به کار کردن مازاد بر ساعات عادی و برنامه کاری معتبر است، نه تغییر نوع وظیفه در همان ساعات قرارداد. کارکرد بیشتر از برنامه به‌صورت خودکار به‌عنوان «اضافه‌کاری پیشنهادی» نمایش داده می‌شود تا پس از تأیید مسئول مربوطه اعمال شود.',
      'نرخ قانونی هر ساعت اضافه‌کاری برای تمام‌وقت و پاره‌وقت با مزد مبنای یکسان برابر ۱٫۴ برابر نرخ پایه ساعتی است (در ۱۴۰۵: ۷۵٬۵۷۱ × ۱٫۴ ≈ ۱۰۵٬۷۹۹ تومان).',
    ],
    formula: 'اضافه‌کاری پیشنهادی = حداکثر(۰ ، کارکرد واقعی − ساعت برنامه‌ریزی‌شده) | نرخ = نرخ ساعتی × ۱٫۴',
  },
  {
    id: 12,
    question: 'معافیت مالیاتی «معاف با صلاحدید کارفرما»، وضعیت بیمه هر قرارداد و بروزرسانی محاسبات چگونه عمل می‌کنند؟',
    answer: [
      'اگر در پرونده پرسنل وضعیت مالیاتی «معاف با صلاحدید کارفرما» انتخاب شود، تمام اقلام مشمول مالیات همان شخص در تب «حقوق و مزایای اشخاص» به‌صورت خودکار غیرمشمول شده و مالیات دوره‌های جدید او صفر محاسبه می‌شود (بدون تغییر در تنظیمات سایر پرسنل یا فیش‌های قطعی قبلی).',
      'وضعیت بیمه تأمین اجتماعی برای هر رکورد قرارداد پرسنلی قابل تنظیم مستقل است (مشمول بیمه یا عدم اعمال بیمه با ذکر مبنا) و در فیش همان دوره و تاریخچه قراردادها ثبت می‌شود.',
      'در صورت ویرایش قوانین، قرارداد یا تنظیمات پس از ثبت کارکرد نهایی، دکمه «بروزرسانی محاسبات» با نمایش مقایسه دقیق قبل و بعد، صرفاً همان دوره انتخابی را با تأیید کاربر بازمحاسبه می‌کند و سوابق فیش‌های نهایی ماه‌های دیگر هرگز دستخوش تغییر نمی‌شوند.',
    ],
  },
  {
    id: 13,
    question: 'روزهای معادل کارکرد بیمه‌ای و هزینه تکمیل سابقه چگونه محاسبه می‌شوند؟',
    answer: [
      'روزهای معادل برابر ضریب نهایی کارکرد × روزهای تقویمی ماه است. این شاخص برآوردی است.',
      'در تب «قراردادهای پرسنلی» هنگام تمدید یا ویرایش قرارداد، «تکمیل سابقه بیمه تا پایان ماه» را فعال کنید. در کارکرد، روزهای عادی از قسمت صحیح برآورد و تکمیلی از باقی‌مانده ماه پیشنهاد می‌شوند. هر دو قابل ویرایش‌اند. صفر روز تکمیلی هزینه ندارد.',
      'سهم عادی کارگر (معمولاً ۷٪) تغییر نمی‌کند. هزینه تکمیل از تقسیم مبلغ مشمول بیمه بر روزهای عادی، ضرب در روزهای تکمیلی و مجموع نرخ‌های قابل اعمال به دست می‌آید. پس از احراز مجوز کسر کل هزینه، تیک تأیید زیر روزهای بیمه را بزنید تا هزینه در کسورات همان ماه نمایش داده شود.',
    ],
  },
];

const INDEX_DEFINITIONS = [
  {
    title: 'نرخ مزد ساعتی و نحوه محاسبه',
    badge: 'حداقل مزد روزانه ÷ ۷٫۳۳۳',
    desc: 'مبنای محاسبه نرخ پایه هر ساعت کار عادی، تقسیم حداقل مزد روزانه (یا مزد روزانه مبنای تمام‌وقت) بر ۷٫۳۳۳ ساعت است. در سال ۱۴۰۵: ۵۵۴٬۱۸۵ ÷ ۷٫۳۳۳ ≈ ۷۵٬۵۷۱ تومان.',
  },
  {
    title: 'یکسانی نرخ ساعتی تمام‌وقت و پاره‌وقت',
    badge: 'قانون کار واحد',
    desc: 'در مزد مبنای یکسان، نرخ پایه هر ساعت کار عادی برای تمام‌وقت و پاره‌وقت برابر است و هرگز با تقسیم حقوق ماهانه پاره‌وقت بر (۳۰ × ساعت روزانه) محاسبه نمی‌شود.',
  },
  {
    title: 'مفهوم ضریب پاره‌وقت',
    badge: 'ساعات هفتگی ÷ ۴۴',
    desc: 'نسبت ساعات کار هفتگی قرارداد به ۴۴ ساعت قانونی (مثلاً ۲۰ ÷ ۴۴ = ۴۵٫۴۵٪). این ضریب در حقوق ماهانه و مزایای مشمول اعمال می‌شود، نه در کاهش نرخ پایه هر ساعت کار.',
  },
  {
    title: 'ساعات کار واقعی در برابر معادل پرداختی',
    badge: 'مثلاً ۸۵٫۷۱۴ در برابر ۱۰۰ ساعت',
    desc: 'ساعات کار واقعی، حضور عملی کارمند در روزهای کاری است؛ اما ساعات معادل پرداختی شامل ساعات کار واقعی به‌علاوه معادل ساعتی مزد جمعه (۱/۶ کارکرد) است (۲۰ س هفتگی: ۸۵٫۷۱۴ + ۱۴٫۲۸۶ = ۱۰۰ ساعت).',
  },
  {
    title: 'مزد تعطیل هفتگی جمعه (تبصره ۲ ماده ۶۲)',
    badge: 'یک‌ششم مزد روزهای کاری هفته',
    desc: 'برای کارگری که کمتر از ۶ روز در هفته کار می‌کند، مزد جمعه معادل ۱/۶ مجموع مزد روزهای کاری هفته است (نه یک روز کامل ۷٫۳۳۳ ساعته) و در حقوق پایه ماهانه از قبل لحاظ شده است.',
  },
  {
    title: 'پنج‌شنبه قراردادی در برابر جمعه قانونی',
    badge: 'تفکیک حقوقی',
    desc: 'پنج‌شنبه‌ای که در قرارداد روز کاری نیست، مزد یک روز کاری مستقل ندارد و در موظفی شمرده نمی‌شود؛ اما تعطیلی قراردادی پنج‌شنبه موجب حذف مزد قانونی تعطیل هفتگی جمعه نمی‌گردد.',
  },
  {
    title: 'روزهای مبنا و اشتغال تقویمی',
    badge: '۲۹ / ۳۰ / ۳۱ روز',
    desc: 'تعداد روزهای استاندارد ماه شمسی مخرج ضریب کارکرد ماهانه است و روزهای اشتغال تقویمی (شامل جمعه‌های با مزد) صورت آن را می‌سازد.',
  },
  {
    title: 'تعطیلات رسمی در روز کاری',
    badge: 'بدون غیبت و کسری',
    desc: 'تعطیل رسمی مصادف با روز کاری قرارداد، از ساعات حضور موظفی کسر می‌شود بدون آنکه غیبت محسوب گردد و مزد قانونی آن حفظ می‌شود.',
  },
  {
    title: 'ساعت موظفی ماهانه',
    badge: 'تقاطع تقویم × ساعت روزانه',
    desc: 'تعهد حضور ماهانه حاصل ضرب روزهای کاری تقویمی قرارداد در ساعت روزانه است (مثلاً در آبان ۱۴۰۵ با ۵ روز کاری: ۲۱ × ۴ = ۸۴ ساعت).',
  },
  {
    title: 'ساعت برنامه‌ریزی‌شده کارفرما',
    badge: 'قابل اصلاح دستی',
    desc: 'ساعات شیفت تعریف‌شده توسط کارفرما (پیش‌فرض برابر موظفی). کاهش آن نسبت به موظفی، کسری ناشی از کارفرماست و هرگز از حقوق کارمند کسر نمی‌شود.',
  },
  {
    title: 'کارکرد واقعی و اضافه‌کاری پیشنهادی',
    badge: 'نیازمند تأیید مسئول',
    desc: 'ساعات حضور ثبت‌شده در کارکرد؛ مازاد آن بر برنامه کاری به‌عنوان «اضافه‌کاری پیشنهادی» نمایش داده می‌شود تا پس از تأیید با نرخ ۱٫۴ برابر پایه ساعتی محاسبه شود.',
  },
  {
    title: 'کسری تعیین‌تکلیف‌نشده و قابل کسر',
    badge: 'بدون کسر خودکار',
    desc: 'کمبود کارکرد نسبت به برنامه ابتدا تعیین‌تکلیف‌نشده می‌ماند تا علت آن (استعلاجی، استحقاقی، بدون حقوق یا غیبت) ثبت شود و از کسر اشتباه جلوگیری گردد.',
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
                    <strong className="tabular-nums">۳۵ ÷ ۴۴ = ۷۹٫۵۵٪</strong>. این ضریب صرفاً روی حقوق ماهانه و مزایای مشمول اعمال می‌شود و نرخ پایه هر ساعت کار را کاهش نمی‌دهد.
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
                  d: 'ابتدا در منوی «تعریف کارگاه» مشخصات کارگاه و لوگو را ثبت کنید، سپس در منوی «پرسنل» کارمندان را همراه با وضعیت معافیت مالیاتی (از جمله «معاف با صلاحدید کارفرما») و اتصال به کارگاه و قرارداد تعریف نمایید.',
                },
                {
                  n: '۲',
                  t: 'بارگذاری لوگوی کارگاه و مهر و امضا',
                  d: 'در منوی «تعریف کارگاه» لوگوی کارگاه و در منوی «تنظیمات» تصویر مهر و امضا را بارگذاری کنید تا خودکار در فیش حقوقی و خروجی PDF/PNG درج شود.',
                },
                {
                  n: '۳',
                  t: 'تعریف قراردادها، تاریخچه و وضعیت بیمه',
                  d: 'قالب‌های قرارداد (ساعات روزانه، روزهای کاری هفته و ضریب پاره‌وقت) در منوی «تعریف قراردادها» تعریف و به پرسنل متصل می‌شوند؛ تاریخ شروع/پایان، تمدید و وضعیت بیمه هر قرارداد به‌صورت مستقل در پرونده هر شخص نگهداری می‌شود.',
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
                  t: 'ذخیرهٔ خودکار و ثبت نهایی کارکرد',
                  d: 'با انتخاب نام شخص، کارکرد همان ماه باز می‌شود. تغییرات پیش از ثبت نهایی به‌صورت خودکار در پیش‌نویس ذخیره می‌شوند. «ثبت نهایی» کارکرد و فیش را قفل می‌کند. برای اصلاح دورهٔ قطعی باید علت ویرایش را وارد کنید و «ثبت نهایی اصلاحات» را بزنید.',
                },
                {
                  n: '۸',
                  t: 'ویرایش کنترل‌شده، بروزرسانی محاسبات و حذف امن',
                  d: 'برای دوره‌های نهایی‌شده امکان ویرایش با ثبت علت، «بروزرسانی محاسبات» همراه با مقایسه قبل و بعد، و حذف امن کارکرد (با ثبت در تاریخچه ممیزی و بازگردانی اقساط وام) فراهم است.',
                },
                {
                  n: '۹',
                  t: 'مدیریت مساعده و وام کارکنان',
                  d: 'در منوی «مساعده - وام» اقساط را تعریف کنید تا در فرم ثبت کارکرد هر ماه با تیک تأیید کارفرما (کامل یا جزئی) بدون اثر بر بیمه و مالیات کسر شوند.',
                },
                {
                  n: '۱۰',
                  t: 'مشاهده، چاپ و خروجی فیش حقوقی',
                  d: 'در منوی «فیش حقوقی» جدول فیش‌های ثبت‌شده همراه با ستون «مبلغ قابل پرداخت نهایی» نمایش داده می‌شود و امکان چاپ مستقیم یا ذخیره با کیفیت PDF، PNG و HTML وجود دارد.',
                },
                {
                  n: '۱۱',
                  t: 'تنظیم حقوق و ساعت کار',
                  d: 'قواعد اعمال ضریب پاره‌وقت و کارکرد، مشمولیت بیمه و مالیات (همگام با معافیت «صلاحدید کارفرما»)، و نرخ‌های ساعتی و اضافه‌کاری به‌صورت عمومی یا اختصاصی برای هر شخص قابل تنظیم است.',
                },
                {
                  n: '۱۲',
                  t: 'مرجع قوانین، نرخ‌ها و اعتبارسنجی بخشنامه‌ها',
                  d: 'نرخ‌های سالانه قانون کار، سقف بیمه و جدول مالیاتی هر سال (۱۴۰۳، ۱۴۰۴، ۱۴۰۵ و سال‌های آینده) با امکان دریافت/اعتبارسنجی بخشنامه‌های رسمی و حفظ ویرایش‌های دستی کارفرما نگهداری می‌شوند.',
                },
                {
                  n: '۱۳',
                  t: 'سنوات و تسویه‌حساب پایان کار',
                  d: 'محاسبه دقیق سنوات خدمت، عیدی و پاداش قانونی و بازخرید مرخصی استفاده نشده هنگام پایان همکاری یا تسویه سالانه.',
                },
                {
                  n: '۱۴',
                  t: 'گزارش و آمار (کلی و فردی پرسنل)',
                  d: 'گزارش جامع لیست حقوق و بیمه (برای یک ماه یا همه ماه‌ها) همراه با گزارش فردی سوابق هر پرسنل، خروجی Excel (CSV)، PDF و چاپ رسمی.',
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
                    <SmartNumberInput
                      min={1}
                      max={44}
                      allowDecimal={true}
                      value={simWeeklyHours}
                      onChange={setSimWeeklyHours}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">روز شروع اشتغال (۱ تا ۳۰)</label>
                    <SmartNumberInput
                      min={1}
                      max={30}
                      allowDecimal={false}
                      value={simStartDay}
                      onChange={(val) => setSimStartDay(Math.min(30, Math.max(1, Math.round(val))))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">ساعات کار روزانه</label>
                    <SmartNumberInput
                      min={1}
                      max={12}
                      allowDecimal={true}
                      value={simDailyHours}
                      onChange={setSimDailyHours}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">تعداد جمعه‌های بازه</label>
                    <SmartNumberInput
                      min={0}
                      max={5}
                      allowDecimal={false}
                      value={simFridaysCount}
                      onChange={(val) => setSimFridaysCount(Math.round(val))}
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
                    <SmartNumberInput
                      min={0}
                      allowDecimal={false}
                      value={simBaseMonthly}
                      onChange={(val) => setSimBaseMonthly(Math.round(val))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">بن کارگری مبنا (تومان)</label>
                    <SmartNumberInput
                      min={0}
                      allowDecimal={false}
                      value={simGroceryMonthly}
                      onChange={(val) => setSimGroceryMonthly(Math.round(val))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold tabular-nums"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block font-bold mb-1">حق مسکن مبنا (تومان)</label>
                    <SmartNumberInput
                      min={0}
                      allowDecimal={false}
                      value={simHousingMonthly}
                      onChange={(val) => setSimHousingMonthly(Math.round(val))}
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
                      {toPersianDigits((simulatedPayroll.monthlyWorkCoefficient * 100).toFixed(0))}٪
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
                {allFaqsOpen
                  ? 'بستن همه سؤالات'
                  : `باز کردن همه سؤالات (${toPersianDigits(PAYROLL_FAQS.length)} پرسش)`}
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
                            <td className="py-2 px-3 text-left font-bold">۱٬۰۰۰٬۰۰۰</td>
                          </tr>
                          <tr>
                            <td className="py-2 px-3 font-semibold">پایه سنوات کامل</td>
                            <td className="py-2 px-3 text-left font-bold">۵۰۰٬۰۰۰</td>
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
                      <strong>کنترل ساعتی و تعطیل جمعه:</strong> نرخ پایه ساعتی برابر <strong>۷۵٬۵۷۱ تومان</strong> (یکسان با تمام‌وقت) است. مزد جمعه (تبصره ۲ ماده ۶۲: <strong>۲۵۱٬۹۰۳ تومان/هفته</strong>) در حقوق پایه ماهانه (۷٬۵۵۷٬۰۶۸ تومان ≈ ۱۰۰ ساعت معادل پرداختی) لحاظ شده و مجدداً اضافه نمی‌شود.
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
                            <td className="py-2 px-3 text-left font-bold">۵۰۰٬۰۰۰</td>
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
                      <strong>کنترل ساعتی و تعطیل جمعه:</strong> نرخ پایه ساعتی برابر <strong>۷۵٬۵۷۱ تومان</strong> و مزد جمعه (<strong>۴۴۰٬۸۳۱ تومان/هفته</strong>) در حقوق پایه ماهانه (۱۷۵ ساعت معادل پرداختی) لحاظ شده است. هر دو فیش پیش از کسورات بیمه و مالیات هستند.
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
                        ['ساعات روزانه و هفتگی', '۴ ساعت/روز · ۲۰ ساعت/هفته', '۷ ساعت/روز · ۳۵ ساعت/هفته'],
                        ['ضریب پاره‌وقت', '۴۵٫۴۵٪ (۲۰ ÷ ۴۴)', '۷۹٫۵۵٪ (۳۵ ÷ ۴۴)'],
                        ['نرخ پایه هر ساعت کار عادی (۱۴۰۵)', '۷۵٬۵۷۱ تومان (برابر تمام‌وقت)', '۷۵٬۵۷۱ تومان (برابر تمام‌وقت)'],
                        ['مزد کارکرد هفته و تعطیل جمعه (۱/۶)', '۱٬۵۱۱٬۴۲۰ + ۲۵۱٬۹۰۳ = ۱٬۷۶۳٬۳۲۳ تومان', '۲٬۶۴۴٬۹۸۵ + ۴۴۰٬۸۳۱ = ۳٬۰۸۵٬۸۱۶ تومان'],
                        ['متوسط ساعات واقعی / معادل پرداختی ماهانه', '۸۵٫۷۱۴ س کار + ۱۴٫۲۸۶ س جمعه = ۱۰۰ س', '۱۵۰ س کار + ۲۵ س جمعه = ۱۷۵ س'],
                        ['تعداد روزهای کاری تقویمی (آبان ۱۴۰۵)', '۲۱ روز (۳۰ − ۵ جمعه − ۴ پنجشنبه)', '۲۱ روز (۳۰ − ۵ جمعه − ۴ پنجشنبه)'],
                        ['ساعت موظفی ماهانه و برنامه کارفرما', '۸۴ ساعت (۲۱ × ۴)', '۱۴۷ ساعت (۲۱ × ۷)'],
                        ['کارکرد واقعی، اضافه‌کاری و کسری کار', '۸۴ ساعت · اضافه‌کاری ۰ · کسری ۰', '۱۴۷ ساعت · اضافه‌کاری ۰ · کسری ۰'],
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
