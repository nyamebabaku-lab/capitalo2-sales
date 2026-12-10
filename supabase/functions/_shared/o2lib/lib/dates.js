// Copied from src/lib/dates.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Calendar helpers on local 'YYYY-MM-DD' strings (no time-zone surprises).
const two = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())}`; };
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const today = () => ymd(new Date());
