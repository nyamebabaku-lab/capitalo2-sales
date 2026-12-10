// Copied from src/lib/periods.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Report periods: day, week (Mon–Sun), month, quarter, year — and custom ranges.
import { ymd, parse, addDays } from './dates.js';

export const PERIODS = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The period of `kind` that contains `anchor` → { from, to } (both inclusive, 'YYYY-MM-DD'), plus a label. */
export function periodRange(kind, anchor) {
  const d = parse(anchor);
  const y = d.getFullYear();
  const m = d.getMonth();
  let from;
  let to;
  if (kind === 'day') { from = anchor; to = anchor; }
  else if (kind === 'week') { const back = (d.getDay() + 6) % 7; from = addDays(anchor, -back); to = addDays(from, 6); }
  else if (kind === 'month') { from = ymd(new Date(y, m, 1)); to = ymd(new Date(y, m + 1, 0)); }
  else if (kind === 'quarter') { const q = Math.floor(m / 3); from = ymd(new Date(y, q * 3, 1)); to = ymd(new Date(y, q * 3 + 3, 0)); }
  else if (kind === 'year') { from = `${y}-01-01`; to = `${y}-12-31`; }
  else throw new Error(`Unknown period ${kind}`);
  return { kind, from, to, label: periodLabel(kind, from, to) };
}

export function periodLabel(kind, from, to) {
  const f = parse(from);
  const t = parse(to);
  if (kind === 'day') return `${f.getDate()} ${MON[f.getMonth()]} ${f.getFullYear()}`;
  if (kind === 'month') return `${MON[f.getMonth()]} ${f.getFullYear()}`;
  if (kind === 'quarter') return `Q${Math.floor(f.getMonth() / 3) + 1} ${f.getFullYear()}`;
  if (kind === 'year') return String(f.getFullYear());
  const same = f.getFullYear() === t.getFullYear();
  return `${f.getDate()} ${MON[f.getMonth()]}${same ? '' : ` ${f.getFullYear()}`} – ${t.getDate()} ${MON[t.getMonth()]} ${t.getFullYear()}`;
}

/** Moves the period `n` steps back (-1) or forward (+1). */
export function shiftPeriod(kind, anchor, n) {
  const d = parse(anchor);
  if (kind === 'day') return addDays(anchor, n);
  if (kind === 'week') return addDays(anchor, 7 * n);
  // Months/quarters/years: go via the 1st so 31 Jan + 1 month isn't 3 March.
  const step = kind === 'month' ? 1 : kind === 'quarter' ? 3 : 12;
  return ymd(new Date(d.getFullYear(), d.getMonth() + step * n, 1));
}

/** The chart buckets inside a period: hours→ no; day→ one bucket; week/month → days; quarter → weeks; year → months. */
export function buckets(kind, from, to) {
  const out = [];
  if (kind === 'year') {
    const y = parse(from).getFullYear();
    for (let i = 0; i < 12; i++) out.push({ key: `${y}-${String(i + 1).padStart(2, '0')}`, label: MON[i], from: ymd(new Date(y, i, 1)), to: ymd(new Date(y, i + 1, 0)) });
    return out;
  }
  if (kind === 'quarter') {
    for (let s = from; s <= to; s = addDays(s, 7)) {
      const e = addDays(s, 6) > to ? to : addDays(s, 6);
      const p = parse(s);
      out.push({ key: s, label: `${p.getDate()} ${MON[p.getMonth()]}`, from: s, to: e });
    }
    return out;
  }
  for (let s = from; s <= to; s = addDays(s, 1)) {
    const p = parse(s);
    out.push({ key: s, label: kind === 'week' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.getDay()] : String(p.getDate()), from: s, to: s });
  }
  return out;
}

export const inRange = (day, from, to) => day >= from && day <= to;
