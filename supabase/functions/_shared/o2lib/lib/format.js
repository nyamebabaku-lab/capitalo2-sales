// Copied from src/lib/format.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));

const two = (n) => String(n).padStart(2, '0');
export const hm = (x) => { if (x == null) return '—'; const d = new Date(x); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export const money = (n, cur = 'GH₵') => `${cur} ${(Number(n) || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (n) => (Number(n) || 0).toLocaleString('en-GH');
/** Rounds to pesewas so totals never drift (0.1 + 0.2 problems). */
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m) => MONTHS[m - 1];
/** "Fri 20 Nov" from 'YYYY-MM-DD' */
export const dayLabel = (s, withYear = false) => {
  if (!s) return '—';
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1].slice(0, 3)}${withYear ? ` ${y}` : ''}`;
};
export const ago = (x) => {
  if (!x) return 'never';
  const s = Math.round((Date.now() - new Date(x).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};
export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
/** Ghana numbers: keeps digits, turns +233 / 233 into a leading 0. */
export const cleanPhone = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('233')) d = `0${d.slice(3)}`;
  if (d.length === 9) d = `0${d}`;
  return d;
};
export const phoneOk = (p) => /^0\d{9}$/.test(cleanPhone(p));
export const pinOk = (p) => /^\d{4,6}$/.test(String(p || ''));
