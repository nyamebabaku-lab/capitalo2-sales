// Copied from src/lib/deposits.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Daily sales returns: for each shop and sales day, what should be banked / sent, and what the
// shop manager has proved with a receipt photo, transaction ID or screenshot.
import { summarize } from './sales.js';
import { round2 } from './format.js';

export const METHODS = {
  bank: { label: 'Cash paid into bank', short: 'Bank', refLabel: 'Deposit slip / teller no.' },
  momo: { label: 'MoMo sent to company', short: 'MoMo', refLabel: 'MoMo transaction ID' },
  office: { label: 'Cash handed to office', short: 'Office', refLabel: 'Office receipt no.' },
};
export const isCash = (m) => m === 'bank' || m === 'office';

export const REVIEW = {
  submitted: { label: 'Waiting for check', tone: 'low' },
  verified: { label: 'Verified', tone: 'ok' },
  queried: { label: 'Queried', tone: 'out' },
};

export const DAY_STATE = {
  nothing: { label: 'No sales', tone: 'gray' },
  due: { label: 'Not deposited', tone: 'out' },
  part: { label: 'Part deposited', tone: 'soon30' },
  submitted: { label: 'Waiting for check', tone: 'low' },
  queried: { label: 'Queried', tone: 'out' },
  verified: { label: 'Verified', tone: 'ok' },
};

/**
 * What a shop should hand over for a day. Shop expenses are paid out of the cash drawer,
 * so they come off the cash to bank. MoMo received goes to the company in full. Credit is not money yet.
 */
export function expectedFor({ sales, expenses, shopId, day, payments = [] }) {
  const r = summarize({ sales, expenses, from: day, to: day, shopId });
  // Money customers paid back on their credit that day is handed over too.
  const rep = payments.filter((p) => !p.voided && p.shop_id === shopId && p.day === day);
  const repCash = round2(rep.filter((p) => p.method !== 'momo').reduce((a, p) => a + Number(p.amount || 0), 0));
  const repMomo = round2(rep.filter((p) => p.method === 'momo').reduce((a, p) => a + Number(p.amount || 0), 0));
  const cashDue = round2(Math.max(0, r.cash + repCash - r.expenses));
  const momoDue = round2(r.momo + repMomo);
  return { sales: r.total, count: r.count, cash: r.cash, momo: r.momo, credit: r.credit, expenses: r.expenses, repaid: round2(repCash + repMomo), repCash, repMomo, cashDue, momoDue, totalDue: round2(cashDue + momoDue) };
}

/** Deposits submitted for a shop's sales day, split cash / MoMo. */
export function depositedFor(deposits, shopId, day) {
  const list = deposits.filter((d) => d.shop_id === shopId && d.day === day && !d.voided);
  const cash = round2(list.filter((d) => isCash(d.method)).reduce((a, d) => a + Number(d.amount), 0));
  const momo = round2(list.filter((d) => d.method === 'momo').reduce((a, d) => a + Number(d.amount), 0));
  return { list, cash, momo, total: round2(cash + momo) };
}

/** Where a shop's day stands: nothing / due / part / submitted / queried / verified. */
export function dayState(exp, dep) {
  if (!dep.list.length) return exp.totalDue > 0 ? 'due' : 'nothing';
  if (dep.list.some((d) => d.status === 'queried')) return 'queried';
  const short = round2(exp.totalDue - dep.total) > 0;
  if (short) return 'part';
  return dep.list.every((d) => d.status === 'verified') ? 'verified' : 'submitted';
}

/** Amount still to be deposited for a day (never negative). */
export const outstanding = (exp, dep) => round2(Math.max(0, exp.totalDue - dep.total));
