// Copied from src/lib/depositTodo.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// What needs attention on deposits, per person. Used for the tab badge, home banner and notifications.
import { expectedFor, depositedFor, dayState, outstanding } from './deposits.js';
import { addDays } from './dates.js';
import { dayLabel } from './format.js';
import { isHQ } from '../data/tables.js';

/** Days (before today, last `back` days) where the shop still owes a deposit: [{ day, owed, state }]. */
export function dueDays({ sales, expenses, deposits, shopId, today, back = 7, payments = [] }) {
  const out = [];
  for (let i = 1; i <= back; i++) {
    const day = addDays(today, -i);
    const exp = expectedFor({ sales, expenses, shopId, day, payments });
    const dep = depositedFor(deposits, shopId, day);
    const state = dayState(exp, dep);
    if (state === 'due' || state === 'part') out.push({ day, owed: outstanding(exp, dep), state });
  }
  return out;
}

export function depositTodo({ me, sales, expenses, deposits, today, payments = [] }) {
  if (!me) return { review: [], queried: [], due: [] };
  if (isHQ(me)) return { review: deposits.filter((d) => d.status === 'submitted' && !d.voided), queried: [], due: [] };
  if (me.role === 'manager') {
    return {
      review: [],
      queried: deposits.filter((d) => d.shop_id === me.shop_id && d.status === 'queried' && !d.voided),
      due: dueDays({ sales, expenses, deposits, shopId: me.shop_id, today, payments }),
    };
  }
  return { review: [], queried: [], due: [] };
}

/** Notices for phone notifications; keys change when something new happens so each is announced once. */
export function depositNotices(t, shopName, money) {
  const out = [];
  for (const d of t.review) out.push({ key: `dep:${d.id}:${(d.history || []).length}`, title: 'Deposit to check', body: `${shopName(d.shop_id)} sent ${money(d.amount)} for ${dayLabel(d.day)} (ref ${d.ref}).` });
  for (const d of t.queried) out.push({ key: `dep:${d.id}:${(d.history || []).length}`, title: 'Deposit queried', body: d.review_note || 'Admin / Accounts has a question about a deposit.' });
  for (const x of t.due) out.push({ key: `due:${x.day}`, title: 'Deposit not sent', body: `${money(x.owed)} from ${dayLabel(x.day)} still needs a deposit slip or MoMo screenshot.` });
  return out;
}

export const todoCount = (t) => t.review.length + t.queried.length + t.due.length;
