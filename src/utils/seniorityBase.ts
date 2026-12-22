import type { AnnualLaw, Employee, EmploymentContractTemplate, SeniorityBase } from '../types/payroll';

// کارتابان، جدول پایه سنوات تجمیعی، ردیف ۱۴۰۵. کل نرخ روزانه به ریال
// برای کارگاه‌های فاقد طبقه‌بندی و گروه یک، به تفکیک سال شروع در همان کارگاه.
const dailyRial1405: Readonly<Record<number, number>> = {
  1405: 0, 1404: 166667, 1403: 302967, 1402: 436949, 1401: 600404,
  1400: 798186, 1399: 980142, 1398: 1143903, 1397: 1275730, 1396: 1384261,
  1395: 1504079, 1394: 1583016, 1393: 1673007, 1392: 1725652, 1391: 1761029,
  1390: 1793460, 1389: 1821216, 1388: 1850642, 1387: 1870320, 1386: 1890983,
  1385: 1912677, 1384: 1912677, 1383: 1912677, 1382: 1912677, 1381: 1912677,
  1380: 1912677, 1379: 1912677, 1378: 1919514, 1377: 1925108, 1376: 1929905,
};

export function resolveSeniorityBase(
  employee: Pick<Employee, 'previousYearsExperience' | 'agreedSeniorityMonthly'>,
  law: AnnualLaw,
  contract?: Pick<EmploymentContractTemplate, 'method' | 'seniorityMonthlySalary'>,
  override?: number | null,
): SeniorityBase {
  const years = Math.max(0, Math.floor(employee.previousYearsExperience || 0));
  const agreed = contract?.method === 'labor_law' ? null :
    contract?.seniorityMonthlySalary ?? (employee.agreedSeniorityMonthly || null);
  const fixed = override ?? agreed;
  if (fixed != null) return { years, monthlyToman: fixed };
  if (!years) return { years, monthlyToman: 0 };

  const monthlyToman = law.monthlySeveranceBase;
  if (law.year !== 1405 || law.itemMeta?.dailySeveranceBase?.status === 'manual_entry' ||
      law.itemMeta?.monthlySeveranceBase?.status === 'manual_entry' ||
      law.dailySeveranceBase !== 16667 || ![500000, 500001].includes(monthlyToman)) {
    return { years, monthlyToman };
  }
  const dailyRial = dailyRial1405[law.year - years];
  if (dailyRial === undefined) {
    return { years, monthlyToman, warning: 'سابقه بیش از ۲۹ سال خارج از جدول ۱۴۰۵ است. فعلاً نرخ عمومی اعمال شده است. مبلغ اختصاصی پایه سنوات را بررسی و ثبت کنید.' };
  }
  // تبدیل پس از ضرب در ۳۰، بدون گرد کردن نرخ روزانه به تومان.
  return { years, dailyRial, monthlyToman: dailyRial * 30 / 10 };
}
