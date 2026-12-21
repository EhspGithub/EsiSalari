import React from 'react';

export function InsuranceCompletionToggle({ checked, onChange }: {
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-sky-200 dark:border-sky-900 px-3 py-2 text-xs">
      <legend className="px-1 font-bold text-sky-800 dark:text-sky-300">تکمیل سابقه بیمه</legend>
      <label className="flex items-center gap-2 cursor-pointer leading-5">
        <input type="checkbox" className="accent-sky-700 shrink-0 size-4" checked={checked}
          onChange={event => onChange(event.target.checked)} />
        تکمیل سابقه بیمه تا پایان ماه
      </label>
    </fieldset>
  );
}
