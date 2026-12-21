import React, { useContext, useRef, useState } from 'react';
import { Archive, ArchiveRestore } from 'lucide-react';
import type { PayrollDatabaseSnapshot as DB } from '../utils/db';
import { periodId } from '../utils/archive';
import { ArchiveContext, archiveButtonStyle as style } from './ArchiveButton';
import { PayslipA4View } from './PayslipA4View';

const sections = { workshops: 'workshops', personnel: 'employees', contracts: 'contracts', attendance: 'attendanceRecords', payslip: 'finalizedPayslips' } as const;
const titles = { workshops: 'کارگاه‌ها', employees: 'پرسنل', contracts: 'قراردادها', attendanceRecords: 'کارکردها', finalizedPayslips: 'فیش‌های حقوقی' };

export function ArchivePanel({ tab, db }: { tab: string; db: DB }) {
  const [expanded, setExpanded] = useState<string>();
  const change = useContext(ArchiveContext);
  const dialog = useRef<HTMLDialogElement>(null);
  const collection = sections[tab as keyof typeof sections];
  if (!collection || !change) return null;
  const rows = db[collection].filter(r => r.archivedAt);
  return <div className="no-print flex shrink-0 justify-end items-center h-9">
    <button className={style} onClick={() => dialog.current?.showModal()}>
      <Archive size={16}/>مشاهده آرشیو ({rows.length.toLocaleString('fa-IR')})
    </button>
    <dialog ref={dialog} aria-label={'آرشیو ' + titles[collection]}
      className="m-auto w-[95vw] max-w-4xl max-h-[85dvh] overflow-auto rounded-2xl bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100 backdrop:bg-black/50">
      <header className="sticky top-0 z-10 bg-inherit p-4 flex justify-between items-center font-bold">
        آرشیو {titles[collection]}
        <button className={style} onClick={() => dialog.current?.close()}>بستن</button>
      </header>
      <div className="px-4 pb-4 space-y-3 text-xs leading-7">
        {!rows.length && <p>آرشیو خالی است.</p>}
        {rows.map((r, index) => {
          const key = 'actualWorkDays' in r ? periodId(r) : r.id;
          const emp = 'employeeId' in r ? db.employees.find(e => e.id === r.employeeId) : undefined;
          const title = 'employerName' in r ? r.name : 'fullName' in r ? r.fullName + ' · ' + r.personnelCode :
            'title' in r ? r.title + ' · ' + r.code :
            [emp?.fullName || ('snapshot' in r && r.snapshot?.employee.fullName) || r.employeeId, r.year, r.month].join(' / ');
          const slip = 'snapshot' in r ? r : 'actualWorkDays' in r ? db.finalizedPayslips.find(p => periodId(p) === key) : undefined;
          const work = 'snapshot' in r ? db.attendanceRecords.find(a => periodId(a) === periodId(r)) : undefined;
          return <article key={key + index} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 break-words">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <strong>{title}</strong>
              <span>{new Date(r.archivedAt!).toLocaleDateString('fa-IR')}</span>
              <button className={style} onClick={() => change(collection, key, true)}>
                <ArchiveRestore size={14}/>بازگردانی از آرشیو
              </button>
            </div>
            <details open={expanded === key}>
              <summary onClick={e => { e.preventDefault(); setExpanded(expanded === key ? undefined : key); }} className="cursor-pointer font-bold text-sky-600">مشاهده جزئیات</summary>
              {'employerName' in r && <>
                <p>کارفرما {r.employerName} · شناسه ملی {r.nationalId} · کد کارگاه {r.socialSecurityCode}</p>
                <p>{r.address} · {r.phone}</p>
                <p>پرسنل وابسته {db.employees.filter(e => e.workshopId === r.id).length} · فیش‌های صادرشده {db.finalizedPayslips.filter(p => p.workshopId === r.id).length}</p>
              </>}
              {'fullName' in r && <>
                <p>{r.jobTitle} · {r.department} · کد ملی {r.nationalCode} · {r.mobile}</p>
                <p>کارگاه {db.workshops.find(w => w.id === r.workshopId)?.name} · تعداد فیش‌ها {db.finalizedPayslips.filter(p => p.employeeId === r.id).length}</p>
                {r.contractHistory?.map(h => <p key={h.id}>{h.contractTitle} · {h.startDate} تا {h.endDate}</p>)}
              </>}
              {'title' in r && <p className="whitespace-pre-wrap">{r.validFrom} تا {r.validTo} · {r.weeklyWorkHours} ساعت در هفته<br/>{r.contractBodyText}</p>}
              {'actualWorkDays' in r && <p>{r.actualWorkDays} روز · پاداش {r.agreedBonus} · مساعده {r.advancePayment} · سایر کسورات {r.otherDeductions} تومان · {r.description} · {slip ? 'فیش صادر شده' : 'بدون فیش قطعی'}</p>}
              {'snapshot' in r && <p>{!work ? 'رکورد کارکرد یافت نشد' : work.archivedAt ? 'کارکرد آرشیوشده' : 'کارکرد ثبت‌شده'}</p>}
              {slip && <p>شناسه فیش {slip.id} · {slip.payment?.status === 'paid' ? 'پرداخت شده' : 'پرداخت ثبت نشده'}</p>}
              {expanded === key && slip?.snapshot && <div className="overflow-auto"><PayslipA4View compactPreview payroll={{...slip.snapshot, isFinalized:true}} /></div>}
            </details>
          </article>;
        })}
      </div>
    </dialog>
  </div>;
}
