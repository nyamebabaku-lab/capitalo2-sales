// Copied from src/lib/customers.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Customers: profiles, key accounts, top customers, debtors (credit control) and loyalty points.
// Nothing is stored as a running total — debts and points are worked out from sales and repayments,
// so phones that were offline can never get a customer's balance wrong.
import { round2 } from './format.js';
import { daysBetween } from './dates.js';

export const HEALTH = ['Blood pressure', 'Diabetes / sugar', 'Weight', 'Digestion / colon', 'Immunity', 'Joints & pain', 'Skin & hair', 'Women’s health', 'Men’s health / fertility', 'Sleep & stress', 'Cholesterol & heart', 'Other'];
export const HEARD = ['Walk-in / saw the shop', 'Friend or family', 'Radio', 'TV', 'Facebook', 'Instagram / TikTok', 'WhatsApp', 'Health talk / outreach', 'Doctor / pharmacy', 'Other'];
export const KEY_GROUPS = { pharmacy: 'Pharmacy / chemical shop', clinic: 'Clinic / hospital', reseller: 'Reseller / distributor', corporate: 'Company / institution', vip: 'VIP customer' };
export const GENDERS = { female: 'Female', male: 'Male' };

export const DEFAULT_LOYALTY = { on: true, per: 10, value: 0.1, min_redeem: 50 }; // 1 point per GH₵10 spent; 1 point = GH₵0.10
export const DEFAULT_CREDIT = { terms_days: 30, limit: 1000 };
export const AGE_BUCKETS = [
  { id: 'b30', label: '0–30 days', max: 30 },
  { id: 'b60', label: '31–60 days', max: 60 },
  { id: 'b90', label: '61–90 days', max: 90 },
  { id: 'old', label: 'Over 90 days', max: Infinity },
];

const live = (s) => !s.voided;

/** Points: earned on what the customer paid (not on credit until it is repaid is too fiddly — paid + credit both earn). */
export function pointsFor(sales, customerId, loyalty = DEFAULT_LOYALTY) {
  let earned = 0;
  let used = 0;
  for (const s of sales) {
    if (s.customer_id !== customerId || !live(s)) continue;
    if (loyalty.on) earned += Math.floor((Number(s.total) || 0) / loyalty.per);
    used += Number(s.points_used) || 0;
  }
  return { earned, used, balance: Math.max(0, earned - used), worth: round2(Math.max(0, earned - used) * loyalty.value) };
}

/**
 * What a customer owes, oldest credit first. Repayments clear the oldest credit sales first.
 * Returns { owed, open: [{ sale_id, day, shop_id, amount, left, age }], buckets: {b30,b60,b90,old}, overdue, oldestAge }.
 */
export function debtFor({ sales, payments, customerId, today, termsDays = DEFAULT_CREDIT.terms_days }) {
  const credit = sales.filter((s) => s.customer_id === customerId && live(s) && Number(s.pay?.credit) > 0)
    .sort((a, b) => (a.day + (a.at || '')).localeCompare(b.day + (b.at || '')))
    .map((s) => ({ sale_id: s.id, day: s.day, shop_id: s.shop_id, amount: Number(s.pay.credit), left: Number(s.pay.credit) }));
  let paid = payments.filter((p) => p.customer_id === customerId && !p.voided).reduce((a, p) => a + Number(p.amount || 0), 0);
  for (const c of credit) { const take = Math.min(c.left, paid); c.left = round2(c.left - take); paid = round2(paid - take); }
  const open = credit.filter((c) => c.left > 0).map((c) => ({ ...c, age: daysBetween(c.day, today) }));
  const buckets = Object.fromEntries(AGE_BUCKETS.map((b) => [b.id, 0]));
  for (const c of open) { const b = AGE_BUCKETS.find((x) => c.age <= x.max); buckets[b.id] = round2(buckets[b.id] + c.left); }
  const owed = round2(open.reduce((a, c) => a + c.left, 0));
  const overdue = round2(open.filter((c) => c.age > termsDays).reduce((a, c) => a + c.left, 0));
  return { owed, open, buckets, overdue, oldestAge: open.length ? open[0].age : 0, credit_left: round2(paid) };
}

/** Can this customer take `amount` more on credit? */
export function creditCheck(customer, owed, amount, defaults = DEFAULT_CREDIT) {
  const limit = Number(customer?.credit_limit ?? defaults.limit) || 0;
  const after = round2(owed + amount);
  return { limit, after, ok: limit <= 0 ? false : after <= limit, room: round2(Math.max(0, limit - owed)) };
}

/** Spend, visits and favourite items per customer in a date range: [{ id, total, count, last, avg, items: {variant_id: units} }]. */
export function customerStats(sales, from = '0000-00-00', to = '9999-12-31') {
  const m = {};
  for (const s of sales) {
    if (!s.customer_id || !live(s) || s.day < from || s.day > to) continue;
    const r = (m[s.customer_id] ||= { id: s.customer_id, total: 0, count: 0, last: '', first: s.day, items: {} });
    r.total = round2(r.total + Number(s.total || 0));
    r.count += 1;
    if (s.day > r.last) r.last = s.day;
    if (s.day < r.first) r.first = s.day;
    for (const l of s.lines || []) r.items[l.variant_id] = (r.items[l.variant_id] || 0) + Number(l.units || 0);
  }
  return Object.values(m).map((r) => ({ ...r, avg: round2(r.total / r.count) })).sort((a, b) => b.total - a.total);
}

/** Everyone who owes money, biggest first, with ageing. */
export function debtors({ customers, sales, payments, today, defaults = DEFAULT_CREDIT }) {
  return customers.map((c) => ({ customer: c, ...debtFor({ sales, payments, customerId: c.id, today, termsDays: Number(c.terms_days ?? defaults.terms_days) }) }))
    .filter((d) => d.owed > 0).sort((a, b) => b.overdue - a.overdue || b.owed - a.owed);
}

/** Birthday today (birthday stored as YYYY-MM-DD or MM-DD). */
export const birthdayOn = (c, day) => !!c.birthday && c.birthday.slice(-5) === day.slice(5);

/** Customer groups for marketing texts. Only customers who agreed to receive messages are ever included. */
export const SEGMENTS = {
  all: { label: 'Everyone who agreed', f: () => true },
  key: { label: 'Key accounts', f: (c) => c.type === 'key' },
  top: { label: 'Top 50 customers (last 90 days)', f: (c, x) => x.top?.has(c.id) },
  lapsed: { label: 'Haven’t bought in 60+ days', f: (c, x) => x.last[c.id] && daysBetween(x.last[c.id], x.today) > 60 },
  birthday_month: { label: 'Birthday this month', f: (c, x) => !!c.birthday && c.birthday.slice(-5, -3) === x.today.slice(5, 7) },
  health: { label: 'Health interest…', f: (c, x) => (c.health || []).includes(x.health) },
  area: { label: 'Area / town…', f: (c, x) => (c.area || '').trim().toLowerCase() === (x.area || '').trim().toLowerCase() },
};
export function segment({ customers, sales, today, id, health, area }) {
  const stats = customerStats(sales);
  const last = Object.fromEntries(stats.map((s) => [s.id, s.last]));
  const recent = customerStats(sales, addDaysStr(today, -90), today).slice(0, 50).map((s) => s.id);
  const x = { today, last, top: new Set(recent), health, area };
  return customers.filter((c) => c.active !== false && c.marketing_ok && c.phone && SEGMENTS[id].f(c, x));
}
function addDaysStr(d, n) { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }

/** Counts of a field across customers, biggest first (for "where they come from" / "how they heard"). */
export function breakdown(customers, field) {
  const m = {};
  for (const c of customers) {
    const vals = Array.isArray(c[field]) ? c[field] : [c[field]];
    for (const v of vals) { const k = (v || '').trim() || 'Not given'; m[k] = (m[k] || 0) + 1; }
  }
  return Object.entries(m).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
}
