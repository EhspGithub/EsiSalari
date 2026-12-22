import React, {useState} from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import type { AnnualLaw, SeniorityTable } from '../types/payroll';
import { monthlySeniorityToman, seniorityRates, seniorityYears, validSeniorityTable } from '../utils/seniorityBase';
import { fetchSeniorityTable, parseSeniorityTable, senioritySource } from '../utils/seniorityOnline';
import {formatToman, toPersianDigits} from '../utils/numberToPersianWords';

interface Props {
  laws: Record<number, AnnualLaw>;
  initialYear: number;
  onSave: (year:number, table?: SeniorityTable) => void;
}

export function SeniorityTableView({laws, initialYear, onSave}: Props) {
  const [year,setYear] = useState(seniorityYears.includes(initialYear) ? initialYear : 1405);
  const [pending,setPending] = useState<SeniorityTable>();
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState('');
  const saved = laws[year]?.seniorityTable;
  const online = validSeniorityTable(saved,year);
  const rates = seniorityRates(year,saved)!;
  const changes = pending?.dailyRials.filter((amount,i) => amount !== rates[i]).length ?? 0;

  async function update(file?:File) {
    setLoading(true);
    setPending(undefined);
    setMessage('');
    try {
      if (file && file.size > 3000000) throw new Error();
      const next = file ? parseSeniorityTable(await file.text(),year) : await fetchSeniorityTable(year);
      if (file) next.imported = true;
      if (next.dailyRials.length === rates.length && next.dailyRials.every((amount,i) => rates[i] === amount))
        setMessage('جدول بررسی شد. همه نرخ‌ها با جدول فعلی برابرند.');
      else setPending(next);
    } catch {
      setMessage('جدول کامل و معتبر دریافت نشد. نرخ‌های قبلی حفظ شدند. اتصال را بررسی کنید یا صفحهٔ جدول را به صورت HTML ذخیره و وارد کنید.');
    } finally {
      setLoading(false);
    }
  }

  const button = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-50';
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900 text-xs leading-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-black text-sm text-[#163B6D] dark:text-sky-200">جدول پایه سنوات تجمیعی {toPersianDigits(year)}</h3>
        <p className="text-slate-500 dark:text-slate-400">کارگاه‌های فاقد طبقه‌بندی مشاغل و گروه یک · سابقه کامل در همین کارگاه</p>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-2 font-bold">سال محاسبه
          <select disabled={loading} className="rounded-lg border px-3 py-2 bg-slate-50 dark:bg-slate-800" value={year}
            onChange={e=>{setYear(Number(e.target.value));setPending(undefined);setMessage('')}}>
            {seniorityYears.map(y=><option key={y} value={y}>{toPersianDigits(y)}</option>)}
          </select>
        </label>
        <button type="button" disabled={loading} onClick={()=>update()} className={button+' bg-blue-700 text-white'}>
          <RefreshCw size={15} className={loading?'animate-spin':''}/>{loading?'در حال دریافت…':'بروزرسانی از اینترنت'}
        </button>
      </div>
    </div>
    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <strong>منبع فعال · {online ? (saved.imported ? 'فایل واردشده' : 'بیدبرگ') + ' · ' + new Date(saved.fetchedAt).toLocaleDateString('fa-IR') : 'جدول کارتابان (نسخه داخلی)'}</strong>
        <div className="flex flex-wrap items-center gap-x-3">
          <a href={senioritySource} target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-sky-300 underline">جدول آنلاین بیدبرگ</a>
          <label className="cursor-pointer underline focus-within:ring-2">ورود فایل HTML
            <input className="sr-only" type="file" disabled={loading} accept=".html,.htm" onChange={e=>{
              const file=e.target.files?.[0];e.target.value='';if(file)void update(file);
            }}/>
          </label>
          {online && <button disabled={loading} className={button+' text-amber-800 dark:text-amber-300'} onClick={()=>{
            if (!window.confirm('نرخ‌های داخلی این سال برای محاسبات جاری همه اشخاص بازگردانده شود؟')) return;
            onSave(year);setPending(undefined);setMessage('جدول داخلی بازگردانده شد.');
          }}><RotateCcw size={14}/>بازگشت به جدول داخلی</button>}
        </div>
      </div>
      <p>مبلغ روزانه به نزدیک‌ترین تومان نمایش داده می‌شود. مبنای ماهانه از نرخ دقیق ریالی × ۳۰ ÷ ۱۰ به دست می‌آید. ضرایب فرد در کارکرد اعمال می‌شوند. برای سابقه خارج از جدول، مبلغ اختصاصی یا نرخ عمومی را بررسی کنید.</p>
    </div>
    <div role="status">{message}</div>
    {pending && <div className="rounded-xl bg-amber-50 text-amber-950 p-3 dark:bg-amber-950 dark:text-amber-100">
      <p>{toPersianDigits(changes)} ردیف متفاوت یا جدید از {pending.imported?'فایل':'بیدبرگ'} دریافت شد. مبلغ پیشنهادی زیر نرخ فعلی به ریال آمده است. تأیید، جدول سال {toPersianDigits(year)} را برای محاسبات جاری همه افراد تغییر می‌دهد. فیش‌های قطعی محفوظ می‌مانند.</p>
      <div className="flex flex-wrap gap-2 mt-2">
        <button className={button+' bg-emerald-700 text-white'} onClick={()=>{
          onSave(year,pending);setPending(undefined);setMessage('جدول جدید برای این سال اعمال شد.');
        }}>تأیید و اعمال جدول</button>
        <button className={button+' border'} onClick={()=>setPending(undefined)}>انصراف</button>
      </div>
    </div>}
    <div className="overflow-auto max-h-[58dvh] rounded-xl border dark:border-slate-700">
      <table className="w-full tabular-nums text-center text-[11px] sm:text-xs">
        <thead className="sticky top-0 bg-[#163B6D] text-white"><tr>
          <th className="py-3 px-1">سابقه (سال)</th>
          <th className="hidden sm:table-cell">سال شروع معادل</th>
          <th className="px-1">روزانه (ریال)</th><th className="px-1">روزانه (تومان)</th>
          <th className="px-1">۳۰ روز (تومان)</th>
        </tr></thead>
        <tbody>{Array.from({length:Math.max(rates.length,pending?.dailyRials.length??0)},(_,i)=>{
          const daily=rates[i], next=pending?.dailyRials[i];
          return <tr key={i} className="border-b dark:border-slate-800 even:bg-slate-50 dark:even:bg-slate-800/50">
            <th className="py-2">{toPersianDigits(i)}</th>
            <td className="hidden sm:table-cell">{toPersianDigits(year-i)}</td>
            <td className="whitespace-nowrap px-1">{daily==null?'—':formatToman(daily)}
              {next!=null && next!==daily && <strong className="block text-amber-700 dark:text-amber-300">جدید {formatToman(next)}</strong>}
            </td>
            <td className="whitespace-nowrap px-1">{daily==null?'—':formatToman(daily/10)}</td>
            <td className="whitespace-nowrap px-1 font-bold text-[#163B6D] dark:text-sky-200">{daily==null?'—':formatToman(monthlySeniorityToman(daily))}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>;
}
