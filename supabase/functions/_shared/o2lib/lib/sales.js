// Copied from src/lib/sales.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Sale maths. Amounts are rounded to pesewas at every step.
import { round2 } from './format.js';
import { inRange } from './periods.js';

/** One line: qty packs × pack price. */
export const lineAmount = (l) => round2(Number(l.count || 0) * Number(l.price || 0));

/** { subtotal, discount, total } — discount never exceeds the subtotal and is never negative. */
export function saleTotals(lines, discount = 0) {
  const subtotal = round2(lines.reduce((s, l) => s + lineAmount(l), 0));
  const d = round2(Math.min(Math.max(Number(discount) || 0, 0), subtotal));
  return { subtotal, discount: d, total: round2(subtotal - d) };
}

/** Discount typed as "10%" or "5" → amount. */
export function parseDiscount(text, subtotal) {
  const t = String(text || '').trim();
  if (!t) return 0;
  if (t.endsWith('%')) return round2((subtotal * Math.min(Math.max(parseFloat(t) || 0, 0), 100)) / 100);
  return round2(parseFloat(t) || 0);
}

/** Checks the cash + MoMo + credit split adds up to the total. */
export function payOk(pay, total) {
  const sum = round2(Number(pay.cash || 0) + Number(pay.momo || 0) + Number(pay.credit || 0));
  return sum === round2(total) && ['cash', 'momo', 'credit'].every((k) => Number(pay[k] || 0) >= 0);
}

/**
 * Report numbers for sales + expenses between from..to (inclusive), optionally for one shop.
 * Voided sales are ignored.
 */
export function summarize({ sales, expenses = [], from, to, shopId = null }) {
  const s = sales.filter((x) => !x.voided && inRange(x.day, from, to) && (!shopId || x.shop_id === shopId));
  const e = expenses.filter((x) => !x.voided && inRange(x.day, from, to) && (!shopId || x.shop_id === shopId));
  const r = { count: s.length, gross: 0, discount: 0, total: 0, cash: 0, momo: 0, credit: 0, expenses: 0, net: 0, units: 0, byShop: {}, byVariant: {}, byDay: {} };
  for (const x of s) {
    r.gross += x.subtotal; r.discount += x.discount; r.total += x.total;
    r.cash += Number(x.pay?.cash || 0); r.momo += Number(x.pay?.momo || 0); r.credit += Number(x.pay?.credit || 0);
    r.byShop[x.shop_id] = round2((r.byShop[x.shop_id] || 0) + x.total);
    r.byDay[x.day] = round2((r.byDay[x.day] || 0) + x.total);
    for (const l of x.lines) {
      const v = (r.byVariant[l.variant_id] ||= { units: 0, amount: 0 });
      v.units += l.units; v.amount = round2(v.amount + lineAmount(l));
      r.units += l.units;
    }
  }
  for (const x of e) r.expenses += Number(x.amount || 0);
  for (const k of ['gross', 'discount', 'total', 'cash', 'momo', 'credit', 'expenses']) r[k] = round2(r[k]);
  r.net = round2(r.total - r.expenses);
  return r;
}
