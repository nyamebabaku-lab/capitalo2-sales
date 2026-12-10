// Sales report for any period and shop: totals, comparison with the period before, a trend
// by day/week/month, and breakdowns by shop, product, category and staff.
import { summarize, lineAmount } from './sales.js';
import { buckets, inRange } from './periods.js';
import { depositedFor, expectedFor, outstanding } from './deposits.js';
import { addDays, daysBetween } from './dates.js';
import { round2 } from './format.js';

/** The same length of time just before from..to (e.g. last week for this week). */
export function previousRange(from, to) {
  const len = daysBetween(from, to) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}

export const pctChange = (now, before) => (before ? Math.round(((now - before) / before) * 1000) / 10 : null);

/**
 * @param kind   'day'|'week'|'month'|'quarter'|'year'|'custom' (custom charts by day, or by month if > 92 days)
 * @param upTo   ignore days after this (today), so "this month" isn't compared with a full last month
 */
export function buildReport({ sales, expenses = [], deposits = [], payments = [], variants = [], products = [], staff = [], shops = [], from, to, kind, shopId = null, upTo = null }) {
  const end = upTo && upTo < to ? upTo : to;
  const now = summarize({ sales, expenses, from, to: end, shopId });
  const p = previousRange(from, end);
  const prev = summarize({ sales, expenses, from: p.from, to: p.to, shopId });
  const live = sales.filter((s) => !s.voided && inRange(s.day, from, end) && (!shopId || s.shop_id === shopId));

  // Trend buckets.
  const bk = kind === 'custom' ? buckets(daysBetween(from, to) > 92 ? 'year' : 'month', from, to).filter((b) => b.to >= from && b.from <= to) : buckets(kind === 'day' ? 'week' : kind, from, to);
  const trendRange = kind === 'day' ? null : bk;
  const trend = (trendRange || []).map((b) => {
    let total = 0;
    let count = 0;
    for (const s of live) if (s.day >= b.from && s.day <= b.to) { total += s.total; count += 1; }
    return { key: b.key, label: b.label, from: b.from, to: b.to, total: round2(total), count, future: b.from > end };
  });

  // Products.
  const vm = Object.fromEntries(variants.map((v) => [v.id, v]));
  const pm = Object.fromEntries(products.map((x) => [x.id, x]));
  const prodRows = variants.map((v) => {
    const r = now.byVariant[v.id] || { units: 0, amount: 0 };
    return { variant_id: v.id, name: `${pm[v.product_id]?.name || ''} · ${v.name}`, category: pm[v.product_id]?.category || 'Other', units: r.units, amount: r.amount, share: now.gross ? round2((r.amount / now.gross) * 100) : 0, active: v.active !== false };
  }).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  for (const [vid, r] of Object.entries(now.byVariant)) if (!vm[vid]) prodRows.push({ variant_id: vid, name: 'Removed item', category: 'Other', units: r.units, amount: r.amount, share: 0, active: false });

  const cats = {};
  for (const r of prodRows) { const c = (cats[r.category] ||= { category: r.category, units: 0, amount: 0 }); c.units += r.units; c.amount = round2(c.amount + r.amount); }

  // Staff.
  const st = {};
  for (const s of live) { const x = (st[s.by] ||= { id: s.by, name: staff.find((u) => u.id === s.by)?.name || 'Unknown', count: 0, total: 0, discount: 0 }); x.count += 1; x.total = round2(x.total + s.total); x.discount = round2(x.discount + s.discount); }

  // Shops, with money handed over (deposits) for days that have finished.
  const shopRows = shops.filter((s) => s.kind === 'shop' && (!shopId || s.id === shopId)).map((sh) => {
    const r = summarize({ sales, expenses, from, to: end, shopId: sh.id });
    let due = 0; let paid = 0; let owed = 0;
    for (let d = from; d <= end; d = addDays(d, 1)) {
      const e = expectedFor({ sales, expenses, shopId: sh.id, day: d, payments });
      const dp = depositedFor(deposits, sh.id, d);
      due += e.totalDue; paid += dp.total; if (!upTo || d < upTo) owed += outstanding(e, dp);
    }
    const pr = summarize({ sales, from: p.from, to: p.to, shopId: sh.id });
    return { id: sh.id, name: sh.name, count: r.count, total: r.total, cash: r.cash, momo: r.momo, credit: r.credit, discount: r.discount, expenses: r.expenses, net: r.net, due: round2(due), deposited: round2(paid), owed: round2(owed), change: pctChange(r.total, pr.total) };
  }).sort((a, b) => b.total - a.total);

  // Discounts given on sales lines (for completeness the per-sale discount is already in totals).
  const lineSum = round2(live.reduce((a, s) => a + s.lines.reduce((b, l) => b + lineAmount(l), 0), 0));

  return {
    from, to, end, kind, shopId,
    now, prev, prevRange: p, change: pctChange(now.total, prev.total),
    avgSale: now.count ? round2(now.total / now.count) : 0,
    trend,
    products: prodRows,
    top: prodRows.filter((r) => r.units > 0).slice(0, 10),
    slow: prodRows.filter((r) => r.active).sort((a, b) => a.units - b.units || a.name.localeCompare(b.name)).slice(0, 8),
    categories: Object.values(cats).sort((a, b) => b.amount - a.amount),
    staff: Object.values(st).sort((a, b) => b.total - a.total),
    shops: shopRows,
    deposited: round2(shopRows.reduce((a, r) => a + r.deposited, 0)),
    owed: round2(shopRows.reduce((a, r) => a + r.owed, 0)),
    lineSum,
  };
}
