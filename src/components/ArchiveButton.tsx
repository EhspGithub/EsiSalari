import React, { createContext, useContext } from 'react';
import { Archive } from 'lucide-react';
import type { Collection } from '../utils/archive';

export const ArchiveControl = createContext<React.ReactNode>(null);
export function ArchiveTrigger() {
  return <ArchiveControl.Consumer>{control => control}</ArchiveControl.Consumer>;
}

type Change = (collection: Collection, key: string, restore: boolean) => void;
export const ArchiveContext = createContext<Change | null>(null);
export const archiveButtonStyle = 'inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-[11px] font-bold bg-sky-50 text-sky-800 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-200 cursor-pointer whitespace-nowrap';

export function ArchiveButton({ collection, id, label, after, iconOnly }: {
  collection: Collection; id: string; label: string; after?: () => void; iconOnly?: boolean;
}) {
  const change = useContext(ArchiveContext);
  if (!change) return null;
  const note = {
    workshops: 'کارگاه از فهرست جاری خارج می‌شود. پرونده پرسنل و فیش‌های قبلی حفظ می‌شوند.',
    employees: 'پرونده از فهرست جاری خارج می‌شود. سوابق مالی باقی می‌ماند.',
    contracts: 'تخصیص جدید متوقف می‌شود. قراردادهای قبلی همچنان معتبرند.',
    attendanceRecords: 'این دوره از محاسبات و گزارش جاری خارج می‌شود. فیش، پرداخت و اقساط حفظ می‌شوند.',
    finalizedPayslips: 'فیش فقط از فهرست جاری فیش‌ها خارج می‌شود. پرداخت و گزارش مالی تغییر نمی‌کند.',
  }[collection];
  return <button type="button" title="انتقال به آرشیو" aria-label={iconOnly ? 'انتقال به آرشیو ' + label : undefined}
    className={archiveButtonStyle + (iconOnly ? ' size-11 lg:size-10' : '')} onClick={event => {
    event.stopPropagation();
    if (!window.confirm('انتقال به آرشیو «' + label + '»؟\n' + note)) return;
    change(collection, id, false);
    after?.();
  }}><Archive size={iconOnly ? 17 : 14}/>{!iconOnly && 'انتقال به آرشیو'}</button>;
}
