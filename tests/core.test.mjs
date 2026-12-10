import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, shiftPeriod, buckets } from '../src/lib/periods.js';
import { levels, onHand, batchesAt, pickFefo, reorderRule, stockState, suggestQty, expiryState, byLocation, packUnits } from '../src/lib/stock.js';
import { saleTotals, parseDiscount, payOk, summarize } from '../src/lib/sales.js';
import { cleanPhone, phoneOk } from '../src/lib/format.js';

test('periods: week runs Monday to Sunday', () => {
  assert.deepEqual(periodRange('week', '2026-12-10'), { kind: 'week', from: '2026-12-07', to: '2026-12-13', label: '7 Dec – 13 Dec 2026' });
  assert.equal(periodRange('week', '2026-12-13').from, '2026-12-07'); // Sunday belongs to the week before
});
test('periods: month, quarter, year, leap February', () => {
  assert.equal(periodRange('month', '2028-02-10').to, '2028-02-29');
  assert.deepEqual([periodRange('quarter', '2026-12-10').from, periodRange('quarter', '2026-12-10').to], ['2026-10-01', '2026-12-31']);
  assert.equal(periodRange('quarter', '2026-05-02').label, 'Q2 2026');
  assert.equal(periodRange('year', '2026-07-01').from, '2026-01-01');
});
test('periods: shifting does not skip short months', () => {
  assert.equal(shiftPeriod('month', '2026-01-31', 1), '2026-02-01');
  assert.equal(shiftPeriod('quarter', '2026-12-10', 1), '2027-03-01');
  assert.equal(shiftPeriod('week', '2026-12-10', -1), '2026-12-03');
});
test('periods: buckets', () => {
  assert.equal(buckets('year', '2026-01-01', '2026-12-31').length, 12);
  assert.equal(buckets('month', '2026-02-01', '2026-02-28').length, 28);
  const q = buckets('quarter', '2026-10-01', '2026-12-31');
  assert.equal(q[0].from, '2026-10-01');
  assert.equal(q.at(-1).to, '2026-12-31');
});

const moves = [
  { location_id: 'W', variant_id: 'v1', batch_id: 'b1', qty: 100 },
  { location_id: 'W', variant_id: 'v1', batch_id: 'b2', qty: 50 },
  { location_id: 'W', variant_id: 'v1', batch_id: 'b1', qty: -30 },
  { location_id: 'S1', variant_id: 'v1', batch_id: 'b1', qty: 30 },
  { location_id: 'S1', variant_id: 'v1', batch_id: 'b1', qty: -4 },
  { location_id: 'S1', variant_id: 'v1', batch_id: 'b1', qty: -99, voided: true },
];
test('stock: ledger sums per location, ignores voided', () => {
  const lv = levels(moves);
  assert.equal(onHand(lv, 'W', 'v1'), 120);
  assert.equal(onHand(lv, 'S1', 'v1'), 26);
  assert.deepEqual(byLocation(lv, 'v1'), { W: 120, S1: 26 });
});
test('stock: first expiry first out, shortfall goes negative without a batch', () => {
  const lv = levels(moves);
  const av = batchesAt(lv, 'W', 'v1', { b1: { expiry: '2027-06-01' }, b2: { expiry: '2027-01-01' } });
  assert.deepEqual(av.map((b) => b.batch_id), ['b2', 'b1']);
  assert.deepEqual(pickFefo(av, 60), [{ batch_id: 'b2', qty: 50 }, { batch_id: 'b1', qty: 10 }]);
  assert.deepEqual(pickFefo(av, 130), [{ batch_id: 'b2', qty: 50 }, { batch_id: 'b1', qty: 70 }, { batch_id: null, qty: 10 }]);
});
test('stock: reorder rules and suggestions', () => {
  const v = { reorder_level: 10, reorder_qty: 24, reorder: { S1: { level: 5 } } };
  assert.deepEqual(reorderRule(v, 'S1'), { level: 5, qty: 24 });
  assert.deepEqual(reorderRule(v, 'S2'), { level: 10, qty: 24 });
  assert.equal(stockState(0, 10), 'out');
  assert.equal(stockState(10, 10), 'low');
  assert.equal(stockState(11, 10), 'ok');
  assert.equal(suggestQty(3, { level: 10, qty: 24 }), 24);
  assert.equal(suggestQty(3, { level: 10, qty: 0 }), 17);
  assert.equal(suggestQty(11, { level: 10, qty: 24 }), 0);
});
test('stock: expiry and packs', () => {
  assert.equal(expiryState('2026-12-09', '2026-12-10').state, 'expired');
  assert.equal(expiryState('2027-01-05', '2026-12-10').state, 'soon30');
  assert.equal(expiryState('2027-02-20', '2026-12-10').state, 'soon90');
  assert.equal(packUnits({ packs: [{ name: 'Carton', units: 24 }] }, 'Carton'), 24);
  assert.equal(packUnits({}, null), 1);
});
test('sales: totals, discounts and payment split', () => {
  const t = saleTotals([{ count: 3, price: 0.1 }, { count: 1, price: 0.2 }], 0);
  assert.equal(t.total, 0.5);
  assert.deepEqual(saleTotals([{ count: 1, price: 10 }], 50), { subtotal: 10, discount: 10, total: 0 });
  assert.equal(parseDiscount('10%', 85), 8.5);
  assert.equal(parseDiscount('5', 85), 5);
  assert.ok(payOk({ cash: 50, momo: 26.5, credit: 0 }, 76.5));
  assert.ok(!payOk({ cash: 50, momo: 20 }, 76.5));
});
test('sales: summary for a period and shop', () => {
  const sales = [
    { day: '2026-12-01', shop_id: 'S1', subtotal: 100, discount: 10, total: 90, pay: { cash: 90 }, lines: [{ variant_id: 'v1', units: 2, count: 2, price: 50 }] },
    { day: '2026-12-02', shop_id: 'S2', subtotal: 40, discount: 0, total: 40, pay: { momo: 40 }, lines: [{ variant_id: 'v1', units: 1, count: 1, price: 40 }] },
    { day: '2026-12-02', shop_id: 'S2', subtotal: 40, discount: 0, total: 40, pay: { momo: 40 }, voided: true, lines: [] },
    { day: '2026-11-30', shop_id: 'S1', subtotal: 5, discount: 0, total: 5, pay: { cash: 5 }, lines: [] },
  ];
  const r = summarize({ sales, expenses: [{ day: '2026-12-01', shop_id: 'S1', amount: 20 }], from: '2026-12-01', to: '2026-12-31' });
  assert.equal(r.count, 2);
  assert.equal(r.total, 130);
  assert.equal(r.discount, 10);
  assert.deepEqual([r.cash, r.momo], [90, 40]);
  assert.equal(r.net, 110);
  assert.equal(r.byVariant.v1.units, 3);
  assert.equal(summarize({ sales, from: '2026-12-01', to: '2026-12-31', shopId: 'S2' }).total, 40);
});
test('phones', () => {
  assert.equal(cleanPhone('+233 24 123 4567'), '0241234567');
  assert.ok(phoneOk('024 123 4567'));
  assert.ok(!phoneOk('12345'));
});

import { stockAlerts, expiryAlerts } from '../src/lib/alerts.js';
test('alerts: low, out and expiring', () => {
  const lv = levels([
    { location_id: 'S1', variant_id: 'v1', batch_id: 'b1', qty: 3 },
    { location_id: 'S1', variant_id: 'v2', batch_id: 'b2', qty: 50 },
    { location_id: 'S2', variant_id: 'v2', batch_id: 'b2', qty: 2 },
    { location_id: 'S2', variant_id: 'v2', batch_id: 'b2', qty: -2 },
  ]);
  const variants = [{ id: 'v1', reorder_level: 5, reorder_qty: 12 }, { id: 'v2', reorder_level: 5 }];
  const a = stockAlerts({ lv, variants, locations: [{ id: 'S1' }, { id: 'S2' }] });
  assert.deepEqual(a.map((x) => `${x.kind}:${x.location_id}:${x.variant_id}`), ['out:S2:v1', 'out:S2:v2', 'low:S1:v1']);
  assert.equal(a.at(-1).suggest, 12);
  const e = expiryAlerts({ lv, batches: [{ id: 'b1', expiry: '2027-01-01', code: 'X' }, { id: 'b2', expiry: '2028-01-01' }], today: '2026-12-10' });
  assert.equal(e.length, 1);
  assert.equal(e[0].state, 'soon30');
});

import { splitReceived, differences, totalUnits } from '../src/lib/transfers.js';
test('transfers: received qty is split over the sent batches', () => {
  const sent = [{ batch_id: 'b1', qty: 10 }, { batch_id: 'b2', qty: 14 }];
  assert.deepEqual(splitReceived(sent, 24), sent);
  assert.deepEqual(splitReceived(sent, 20), [{ batch_id: 'b1', qty: 10 }, { batch_id: 'b2', qty: 10 }]);
  assert.deepEqual(splitReceived(sent, 6), [{ batch_id: 'b1', qty: 6 }]);
  assert.deepEqual(splitReceived(sent, 26), [{ batch_id: 'b1', qty: 10 }, { batch_id: 'b2', qty: 16 }]);
  assert.deepEqual(splitReceived(sent, 0), []);
});
test('transfers: differences and totals', () => {
  const lines = [{ variant_id: 'a', qty: 24, received: 24 }, { variant_id: 'b', qty: 12, received: 10 }, { variant_id: 'c', qty: 5, received: 6 }];
  assert.deepEqual(differences(lines), [{ variant_id: 'b', sent: 12, received: 10, diff: -2 }, { variant_id: 'c', sent: 5, received: 6, diff: 1 }]);
  assert.equal(totalUnits(lines), 41);
  assert.equal(totalUnits(lines, 'received'), 40);
});

import { expectedFor, depositedFor, dayState, outstanding } from '../src/lib/deposits.js';
test('deposits: what each shop owes for a day and where it stands', () => {
  const sales = [
    { day: '2026-12-09', shop_id: 'S1', subtotal: 300, discount: 0, total: 300, pay: { cash: 200, momo: 80, credit: 20 }, lines: [] },
    { day: '2026-12-09', shop_id: 'S2', subtotal: 50, discount: 0, total: 50, pay: { cash: 50 }, lines: [] },
  ];
  const expenses = [{ day: '2026-12-09', shop_id: 'S1', amount: 30 }];
  const exp = expectedFor({ sales, expenses, shopId: 'S1', day: '2026-12-09' });
  assert.deepEqual([exp.cashDue, exp.momoDue, exp.totalDue, exp.credit], [170, 80, 250, 20]);
  const none = depositedFor([], 'S1', '2026-12-09');
  assert.equal(dayState(exp, none), 'due');
  assert.equal(dayState(expectedFor({ sales, expenses, shopId: 'S9', day: '2026-12-09' }), none), 'nothing');
  const deps = [
    { shop_id: 'S1', day: '2026-12-09', method: 'bank', amount: 170, status: 'verified' },
    { shop_id: 'S1', day: '2026-12-09', method: 'momo', amount: 50, status: 'submitted' },
    { shop_id: 'S2', day: '2026-12-09', method: 'bank', amount: 50, status: 'verified' },
  ];
  const d1 = depositedFor(deps, 'S1', '2026-12-09');
  assert.deepEqual([d1.cash, d1.momo, d1.total], [170, 50, 220]);
  assert.equal(dayState(exp, d1), 'part');
  assert.equal(outstanding(exp, d1), 30);
  deps.push({ shop_id: 'S1', day: '2026-12-09', method: 'momo', amount: 30, status: 'submitted' });
  assert.equal(dayState(exp, depositedFor(deps, 'S1', '2026-12-09')), 'submitted');
  deps[1].status = 'queried';
  assert.equal(dayState(exp, depositedFor(deps, 'S1', '2026-12-09')), 'queried');
  deps.forEach((d) => { d.status = 'verified'; });
  assert.equal(dayState(exp, depositedFor(deps, 'S1', '2026-12-09')), 'verified');
});

import { buildReport, previousRange, pctChange } from '../src/lib/reports.js';
test('reports: previous range and change', () => {
  assert.deepEqual(previousRange('2026-12-07', '2026-12-10'), { from: '2026-12-03', to: '2026-12-06' });
  assert.equal(pctChange(110, 100), 10);
  assert.equal(pctChange(5, 0), null);
});
test('reports: a month report with trend, products, staff, shops and deposits', () => {
  const sale = (day, shop, total, v, by, pay = { cash: total }) => ({ id: `${day}${shop}${total}`, day, shop_id: shop, by, subtotal: total, discount: 0, total, pay, lines: [{ variant_id: v, units: 1, count: 1, price: total }] });
  const sales = [
    sale('2026-12-01', 'S1', 100, 'v1', 'a'), sale('2026-12-02', 'S1', 50, 'v2', 'b', { momo: 50 }),
    sale('2026-12-02', 'S2', 30, 'v1', 'c'), sale('2026-11-25', 'S1', 90, 'v1', 'a'),
    sale('2026-12-20', 'S1', 999, 'v1', 'a'), // after "today", left out
  ];
  const r = buildReport({
    sales, expenses: [{ day: '2026-12-01', shop_id: 'S1', amount: 10 }],
    deposits: [{ shop_id: 'S1', day: '2026-12-01', method: 'bank', amount: 90, status: 'verified' }],
    variants: [{ id: 'v1', product_id: 'p1', name: '60', active: true }, { id: 'v2', product_id: 'p1', name: '120', active: true }, { id: 'v3', product_id: 'p2', name: 'x', active: true }],
    products: [{ id: 'p1', name: 'Moringa', category: 'Supplements' }, { id: 'p2', name: 'Soap', category: 'Skin' }],
    staff: [{ id: 'a', name: 'Efua' }], shops: [{ id: 'S1', name: 'Osu', kind: 'shop' }, { id: 'S2', name: 'Madina', kind: 'shop' }, { id: 'W', name: 'WH', kind: 'warehouse' }],
    from: '2026-12-01', to: '2026-12-31', kind: 'month', upTo: '2026-12-10',
  });
  assert.equal(r.now.total, 180);
  assert.equal(r.prev.total, 90); // 1–10 Dec is compared with 21–30 Nov
  assert.equal(r.trend.length, 31);
  assert.equal(r.trend[1].total, 80);
  assert.ok(r.trend[20].future);
  assert.equal(r.top[0].name, 'Moringa · 60');
  assert.equal(r.slow[0].name, 'Soap · x');
  assert.equal(r.staff[0].name, 'Efua');
  const osu = r.shops.find((s) => s.id === 'S1');
  assert.deepEqual([osu.total, osu.due, osu.deposited, osu.owed], [150, 140, 90, 50]);
  assert.equal(r.categories[0].category, 'Supplements');
});

import { countSummary, countMoves, writeoffValue } from '../src/lib/counts.js';
test('counts: differences, value and the stock moves on approval', () => {
  const price = (v) => ({ v1: 10, v2: 5 })[v];
  const s = countSummary([{ variant_id: 'v1', expected: 20, counted: '18' }, { variant_id: 'v2', expected: 4, counted: 6 }, { variant_id: 'v3', expected: 3, counted: '' }], price);
  assert.equal(s.counted, 2);
  assert.deepEqual([s.short, s.over, s.valueShort, s.valueOver, s.net], [1, 1, -20, 10, -10]);
  const lv = levels([
    { location_id: 'S', variant_id: 'v1', batch_id: 'old', qty: 5 }, { location_id: 'S', variant_id: 'v1', batch_id: 'new', qty: 15 },
    { location_id: 'S', variant_id: 'v2', batch_id: 'a', qty: 4 },
  ]);
  const meta = { old: { expiry: '2027-01-01' }, new: { expiry: '2028-01-01' }, a: { expiry: '2027-05-01' } };
  const mv = countMoves({ lines: [{ variant_id: 'v1', expected: 20, counted: 13 }, { variant_id: 'v2', expected: 4, counted: 6 }, { variant_id: 'v9', expected: 0, counted: 0 }], locationId: 'S', lv, batchMeta: meta });
  assert.deepEqual(mv, [{ variant_id: 'v1', batch_id: 'old', qty: -5 }, { variant_id: 'v1', batch_id: 'new', qty: -2 }, { variant_id: 'v2', batch_id: 'a', qty: 2 }]);
  assert.equal(writeoffValue([{ variant_id: 'v1', qty: 3 }], price), 30);
});

import { buildMessages, compose, intlPhone, inQuiet, plain } from '../src/lib/messages.js';
test('messages: who is texted, once only, merged, quiet hours and limits', () => {
  assert.equal(intlPhone('024 412 3456'), '233244123456');
  assert.equal(intlPhone('12'), null);
  assert.equal(inQuiet('2026-12-10T22:00:00Z', '21:00', '07:00'), true);
  assert.equal(inQuiet('2026-12-10T08:00:00Z', '21:00', '07:00'), false);
  assert.equal(plain('GH₵ 5 — “ok” · ×2'), 'GHS 5 - "ok" - x2');
  assert.match(compose([{ title: 'A', body: 'b' }, { title: 'C', body: 'd' }]), /2 alerts\. 1\) A 2\) C/);
  const v = { id: 'v1', product_id: 'p1', name: '250 ml', reorder: { S: { level: 5, qty: 20 } } };
  const db = {
    settings: [{ alerts: { sms_on: true, whatsapp_on: true } }],
    shops: [{ id: 'W', name: 'Warehouse', kind: 'warehouse' }, { id: 'S', name: 'Osu', kind: 'shop' }],
    staff: [
      { id: 'm', role: 'manager', shop_id: 'S', phone: '0241111111', alerts: { sms: true, whatsapp: true, types: ['transfers', 'stock'] } },
      { id: 'a', role: 'attendant', shop_id: 'S', phone: '0242222222' },
      { id: 'x', role: 'manager', shop_id: 'S', phone: 'bad' },
    ],
    products: [{ id: 'p1', name: 'Oil' }], variants: [v], batches: [],
    moves: [{ location_id: 'S', variant_id: 'v1', batch_id: null, qty: 2 }],
    sales: [], expenses: [], deposits: [], counts: [], messages: [],
    transfers: [{ id: 't1', status: 'sent', from_id: 'W', to_id: 'S', lines: [{}], created_at: '2026-12-10T08:00:00Z' }],
  };
  let n = 0; const makeId = () => `id${++n}`;
  const now = '2026-12-10T10:00:00Z';
  const first = buildMessages({ db, now, makeId });
  assert.deepEqual(first.map((r) => [r.staff_id, r.channel, r.status]), [['m', 'sms', 'baseline'], ['m', 'whatsapp', 'baseline']]);
  db.messages.push(...first);
  assert.equal(buildMessages({ db, now, makeId }).length, 0, 'nothing new → nothing sent');
  db.transfers.push({ id: 't2', status: 'sent', from_id: 'W', to_id: 'S', lines: [{}, {}] });
  const next = buildMessages({ db, now, makeId });
  assert.equal(next.length, 2);
  assert.equal(next[0].status, 'queued');
  assert.equal(next[0].to, '233241111111');
  assert.match(next[0].text, /^Capital O2: Stock on the way/);
  assert.ok(!/[^\x20-\x7E]/.test(next[0].text), 'plain SMS characters only');
  db.messages.push(...next);
  db.transfers.push({ id: 't3', status: 'sent', from_id: 'W', to_id: 'S', lines: [{}] });
  assert.equal(buildMessages({ db, now: '2026-12-10T23:00:00Z', makeId }).length, 0, 'quiet at night');
  db.settings[0].alerts.monthly_limit = 1;
  const lim = buildMessages({ db, now, makeId });
  assert.equal(lim.find((r) => r.channel === 'sms').status, 'limit');
  assert.equal(lim.find((r) => r.channel === 'whatsapp').status, 'queued');
});

import { pointsFor, debtFor, creditCheck, customerStats, debtors, birthdayOn, segment } from '../src/lib/customers.js';
test('customers: points, debts with ageing, credit limit, top customers, marketing groups', () => {
  const sales = [
    { id: 's1', customer_id: 'c1', day: '2026-09-01', total: 200, pay: { credit: 200 }, lines: [{ variant_id: 'v1', units: 2 }] },
    { id: 's2', customer_id: 'c1', day: '2026-11-20', total: 100, pay: { credit: 100 }, lines: [{ variant_id: 'v2', units: 1 }] },
    { id: 's3', customer_id: 'c1', day: '2026-12-01', total: 55, pay: { cash: 55 }, points_used: 10, lines: [] },
    { id: 's4', customer_id: 'c2', day: '2026-12-05', total: 500, pay: { cash: 500 }, lines: [] },
    { id: 's5', customer_id: 'c2', day: '2026-12-06', total: 999, pay: { cash: 999 }, voided: true, lines: [] },
  ];
  assert.deepEqual(pointsFor(sales, 'c1'), { earned: 20 + 10 + 5, used: 10, balance: 25, worth: 2.5 });
  const d = debtFor({ sales, payments: [{ customer_id: 'c1', amount: 150 }], customerId: 'c1', today: '2026-12-10', termsDays: 30 });
  assert.equal(d.owed, 150);
  assert.deepEqual(d.open.map((o) => [o.sale_id, o.left, o.age]), [['s1', 50, 100], ['s2', 100, 20]]);
  assert.deepEqual(d.buckets, { b30: 100, b60: 0, b90: 0, old: 50 });
  assert.equal(d.overdue, 50);
  assert.deepEqual(creditCheck({ credit_limit: 300 }, 150, 100), { limit: 300, after: 250, ok: true, room: 150 });
  assert.equal(creditCheck({ credit_limit: 300 }, 150, 200).ok, false);
  assert.equal(creditCheck({ credit_limit: 0 }, 0, 1).ok, false, 'no credit allowed when limit is 0');
  const top = customerStats(sales);
  assert.deepEqual(top.map((t) => [t.id, t.total, t.count]), [['c2', 500, 1], ['c1', 355, 3]]);
  assert.equal(debtors({ customers: [{ id: 'c1' }, { id: 'c2' }], sales, payments: [], today: '2026-12-10' }).length, 1);
  assert.ok(birthdayOn({ birthday: '1990-12-10' }, '2026-12-10') && birthdayOn({ birthday: '12-10' }, '2026-12-10'));
  const customers = [{ id: 'c1', phone: '024', marketing_ok: true, type: 'key' }, { id: 'c2', phone: '025', marketing_ok: false, type: 'key' }];
  assert.deepEqual(segment({ customers, sales, today: '2026-12-10', id: 'key' }).map((c) => c.id), ['c1'], 'never texts someone who did not agree');
});
