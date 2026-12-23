import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { splitPersianFullName } from '../utils/payrollEngine';

type Key = 'surname' | 'year' | 'month';
type Row = {employee: {fullName: string; firstName?: string; lastName?: string}} &
  ({year: number; month: number} | {attendance: {year: number; month: number}});
const fa = new Intl.Collator('fa', {sensitivity: 'base', numeric: true});
const surname = (e: Row['employee']) => e.lastName?.trim() || splitPersianFullName(e).lastName;
const period = (r: Row) => 'attendance' in r ? r.attendance : r;

export function usePeriodSort<T extends Row>(rows: T[]) {
  const [sort, setSort] = useState<{key: Key; desc: boolean}>();
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const {key, desc} = sort;
    return [...rows].sort((a,b) => {
      const diff = key === 'surname'
        ? fa.compare(surname(a.employee), surname(b.employee)) || fa.compare(a.employee.fullName, b.employee.fullName)
        : period(a)[key] - period(b)[key];
      return desc ? -diff : diff;
    });
  }, [rows, sort]);

  function button(key: Key, label: string) {
    const active = sort?.key === key;
    const Icon = !active ? ArrowUpDown : sort.desc ? ArrowDown : ArrowUp;
    return <button type="button" className="inline-flex items-center justify-center gap-1 whitespace-nowrap py-1 cursor-pointer hover:underline"
      aria-label={'مرتب‌سازی ' + (key === 'surname' ? 'نام خانوادگی' : label) + (active && !sort.desc ? ' نزولی' : ' صعودی')}
      onClick={() => setSort(prev => ({key, desc: prev?.key === key && !prev.desc}))}>
      {label}<Icon aria-hidden size={14} className={active ? 'text-sky-600 dark:text-sky-300' : 'opacity-60'} />
    </button>;
  }
  function header(key: Key, label: string) {
    return <th scope="col" className={'py-1.5 px-3 ' + (key === 'surname' ? 'text-right' : 'text-center')}
      aria-sort={sort?.key === key ? sort.desc ? 'descending' : 'ascending' : undefined}>{button(key,label)}</th>;
  }
  const mobile = <div className="flex flex-wrap gap-3 text-xs font-bold items-center">
    {button('surname','نام خانوادگی')}{button('year','سال')}{button('month','ماه')}
  </div>;
  return {sorted, header, mobile};
}
