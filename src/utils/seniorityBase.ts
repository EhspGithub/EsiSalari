import type { AnnualLaw, Employee, EmploymentContractTemplate, SeniorityBase, SeniorityTable } from '../types/payroll';

// کارتابان، جدول پایه سنوات تجمیعی، ردیف‌های ۱۴۰۴ و ۱۴۰۵. کل نرخ روزانه به ریال
// برای کارگاه‌های فاقد طبقه‌بندی و گروه یک، به تفکیک سال شروع در همان کارگاه.
// Index = completed years. Values already include the annual increment.
const builtIn: Record<number, readonly number[]> = {
  1404: [
    0, 94000, 186401, 299129, 435530, 561017, 673956, 764871, 839720, 922353,
    976792, 1038855, 1075162, 1099560, 1121926, 1141068, 1161362, 1174933, 1189183,
    1204145, 1204145, 1204145, 1204145, 1204145, 1204145, 1204145, 1208860, 1212718, 1216026,
  ],
  1405: [
    0, 166667, 302967, 436949, 600404, 798186, 980142, 1143903, 1275730, 1384261,
    1504079, 1583016, 1673007, 1725652, 1761029, 1793460, 1821216, 1850642, 1870320, 1890983,
    1912677, 1912677, 1912677, 1912677, 1912677, 1912677, 1912677, 1919514, 1925108, 1929905,
  ],
};

export function validSeniorityTable(table: SeniorityTable | undefined, year: number): table is SeniorityTable {
  const rows = table?.dailyRials;
  return !!table && table.year === year && Number.isFinite(Date.parse(table.fetchedAt)) &&
    Array.isArray(rows) && rows.length === 31 && rows[0] === 0 &&
    rows[1] === builtIn[year]?.[1] && rows[2] > rows[1] &&
    rows.every((amount, i) => Number.isSafeInteger(amount) && amount >= 0 &&
      amount <= 10_000_000 && (!i || amount >= rows[i - 1]));
}

export const seniorityYears = Object.keys(builtIn).map(Number).sort((a,b) => b-a);

export function seniorityRates(year: number, saved?: SeniorityTable): readonly number[] | undefined {
  return validSeniorityTable(saved, year) ? saved.dailyRials : builtIn[year];
}

export function monthlySeniorityToman(dailyRial: number) {
  return dailyRial * 30 / 10;
}

export function resolveSeniorityBase(
  employee: Pick<Employee, 'previousYearsExperience' | 'agreedSeniorityMonthly'>,
  law: AnnualLaw,
  contract?: Pick<EmploymentContractTemplate, 'method' | 'seniorityMonthlySalary'>,
  override?: number | null,
  periodYear = law.year,
): SeniorityBase {
  const years = Math.max(0, Math.floor(employee.previousYearsExperience || 0));
  const rates = seniorityRates(periodYear, law.seniorityTable);
  const dailyRial = rates?.[years];
  if (dailyRial !== undefined) {
    return { years, tableYear: periodYear, dailyRial, monthlyToman: monthlySeniorityToman(dailyRial) };
  }
  const agreed = contract?.method === 'labor_law' ? null :
    contract?.seniorityMonthlySalary ?? (employee.agreedSeniorityMonthly || null);
  const fixed = override ?? agreed;
  if (fixed != null) return { years, monthlyToman: fixed };
  if (!years) return { years, monthlyToman: 0 };

  return {
    years, monthlyToman: law.monthlySeveranceBase,
    warning: rates ? 'این سابقه خارج از جدول است. نرخ عمومی اعمال شده است. مبلغ اختصاصی را بررسی کنید.' : undefined,
  };
}
