const toDate = (s: string) => new Date(`${s}T12:00:00Z`);
const toStr = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(s: string, n: number): string {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toStr(d);
}

export const weekday = (s: string) => toDate(s).getUTCDay();
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000);
export const maxDate = (a: string, b: string) => (a > b ? a : b);

/** Escolhe `n` datas distribuídas na janela, preferindo os dias da semana permitidos. */
export function spreadDates(n: number, start: string, end: string, days: number[]): string[] {
  if (n <= 0) return [];
  if (end < start) end = addDays(start, n * 4);
  let candidates: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) if (!days.length || days.includes(weekday(d))) candidates.push(d);
  if (candidates.length < n) {
    candidates = [];
    for (let d = start; candidates.length < n || d <= end; d = addDays(d, 1)) candidates.push(d);
  }
  if (candidates.length === n) return candidates;
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(candidates[Math.round((i * (candidates.length - 1)) / Math.max(1, n - 1))]);
  return out;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export function fmtDate(s: string, withWeekday = true): string {
  const d = toDate(s);
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return withWeekday ? `${DAYS[d.getUTCDay()]}, ${base}` : base;
}

export function shiftYear(s: string, years: number): string {
  const d = toDate(s);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return toStr(d);
}
