import type { SeniorityTable } from '../types/payroll';
import { validSeniorityTable } from './seniorityBase';

export const senioritySource = 'https://bidbarg.net/blog/base-annuities/';

// Parse table text only. Never insert downloaded markup into the page.
export function parseSeniorityTable(html: string, year: number): SeniorityTable {
  if (typeof html !== 'string' || html.length > 3_000_000) throw new Error('Invalid source');
  const clean = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ')
    .replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) % 16)).trim();
  const number = (s: string) => /^(?:\d+|\d{1,3}(?:[,٬]\d{3})+)$/.test(s)
    ? Number(s.replace(/[,٬]/g, '')) : NaN;
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(row => [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(cell => clean(cell[1])));
    const header = rows.shift();
    if (!header?.[0]?.includes('سابقه')) continue;
    const col = header.findIndex(label => label.includes('تجمیعی') && label.includes('ریال') &&
      label.match(/\d{4}/)?.[0] === String(year));
    if (col < 1 || rows.length !== 31 || rows.some((row,i) => number(row[0]) !== i)) continue;
    const result = { year, dailyRials:rows.map(row => number(row[col])), fetchedAt:new Date().toISOString() };
    if (validSeniorityTable(result, year)) return result;
  }
  throw new Error('Missing or incomplete seniority table');
}

export async function fetchSeniorityTable(year: number): Promise<SeniorityTable> {
  const native = window as Window & {
    electronAPI?: { senioritySource?: () => Promise<string> };
    __TAURI_INTERNALS__?: { invoke: (command: string) => Promise<string> };
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { CapacitorHttp?: {
      get: (args: object) => Promise<{status:number;data:string}>;
    }}};
  };
  if (native.electronAPI?.senioritySource)
    return parseSeniorityTable(await native.electronAPI.senioritySource(), year);
  if (native.__TAURI_INTERNALS__?.invoke)
    return parseSeniorityTable(await native.__TAURI_INTERNALS__.invoke('seniority_source'), year);
  const cap = native.Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.CapacitorHttp) {
    const res = await cap.Plugins.CapacitorHttp.get({url:senioritySource, responseType:'text',
      connectTimeout:10000, readTimeout:15000});
    if (res.status !== 200) throw new Error('Source unavailable');
    return parseSeniorityTable(res.data,year);
  }
  const standalone = location.protocol === 'file:';
  const res = await fetch(standalone ? senioritySource : '/api/seniority/' + year, {
    signal: AbortSignal.timeout(20000), cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
  });
  if (!res.ok) throw new Error('Source unavailable');
  if (standalone) return parseSeniorityTable(await res.text(), year);
  const table = await res.json();
  if (!validSeniorityTable(table,year)) throw new Error('Invalid table');
  return table;
}
