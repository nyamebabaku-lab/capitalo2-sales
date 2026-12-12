import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levels, onHand } from '../src/lib/stock.js';
import { needsOpening, openingMoves, priceFlags, lineDone, openingProgress } from '../src/lib/opening.js';

const meta = { b1: { expiry: '2027-01-31' }, b2: { expiry: '2027-06-30' } };
const base = [
  { location_id: 'S', variant_id: 'v', batch_id: 'b1', qty: 4 },
  { location_id: 'S', variant_id: 'v', batch_id: 'b2', qty: 6 },
];
const apply = (moves, add) => levels([...moves, ...add.map((m) => ({ ...m, location_id: 'S' }))]);

test('opening: only shop staff of a shop without a finished opening count', () => {
  const shops = { S: { kind: 'shop' }, W: { kind: 'warehouse' } };
  assert.equal(needsOpening({ role: 'attendant', shop_id: 'S' }, [], shops), true);
  assert.equal(needsOpening({ role: 'manager', shop_id: 'S' }, [{ kind: 'opening', status: 'draft', location_id: 'S' }], shops), true);
  assert.equal(needsOpening({ role: 'manager', shop_id: 'S' }, [{ kind: 'opening', status: 'approved', location_id: 'S' }], shops), false);
  assert.equal(needsOpening({ role: 'owner', shop_id: null }, [], shops), false);
  assert.equal(needsOpening({ role: 'warehouse', shop_id: 'W' }, [], shops), false);
  assert.equal(needsOpening({ role: 'manager', shop_id: 'W' }, [], shops), false);
});

test('opening: fewer counted, no expiry → shortfall comes off the earliest batch', () => {
  const lv = levels(base);
  const mv = openingMoves({ lines: [{ variant_id: 'v', counted: 7 }], locationId: 'S', lv, batchMeta: meta, batchFor: () => 'x' });
  const after = apply(base, mv);
  assert.equal(onHand(after, 'S', 'v'), 7);
  assert.equal(after.get('S|v|b1'), 1);
  assert.equal(after.get('S|v|b2'), 6);
});

test('opening: more counted, no expiry → extra goes on the latest batch', () => {
  const mv = openingMoves({ lines: [{ variant_id: 'v', counted: 15 }], locationId: 'S', lv: levels(base), batchMeta: meta, batchFor: () => 'x' });
  const after = apply(base, mv);
  assert.equal(onHand(after, 'S', 'v'), 15);
  assert.equal(after.get('S|v|b2'), 11);
});

test('opening: with expiry → everything on that batch, others emptied', () => {
  const mv = openingMoves({ lines: [{ variant_id: 'v', counted: 9, expiry: '2028-03-31' }], locationId: 'S', lv: levels(base), batchMeta: meta, batchFor: (v, e) => `new-${e}` });
  const after = apply(base, mv);
  assert.equal(onHand(after, 'S', 'v'), 9);
  assert.equal(after.get('S|v|new-2028-03-31'), 9);
  assert.equal(after.get('S|v|b1'), 0);
});

test('opening: no stock before, negative stock, zero counted', () => {
  const neg = [{ location_id: 'S', variant_id: 'v', batch_id: null, qty: -3 }];
  let after = apply(neg, openingMoves({ lines: [{ variant_id: 'v', counted: 5 }], locationId: 'S', lv: levels(neg), batchMeta: {}, batchFor: () => 'x' }));
  assert.equal(onHand(after, 'S', 'v'), 5);
  after = apply([], openingMoves({ lines: [{ variant_id: 'v', counted: 4 }], locationId: 'S', lv: levels([]), batchMeta: {}, batchFor: () => 'x' }));
  assert.equal(onHand(after, 'S', 'v'), 4);
  after = apply(base, openingMoves({ lines: [{ variant_id: 'v', counted: 0 }], locationId: 'S', lv: levels(base), batchMeta: meta, batchFor: () => 'x' }));
  assert.equal(onHand(after, 'S', 'v'), 0);
});

test('opening: a line is done with a count and a price answer', () => {
  assert.equal(lineDone({ counted: 3, price_ok: true }), true);
  assert.equal(lineDone({ counted: 0, price_ok: true }), true);
  assert.equal(lineDone({ counted: '', price_ok: true }), false);
  assert.equal(lineDone({ counted: 3, price_ok: null }), false);
  assert.equal(lineDone({ counted: 3, price_ok: false, shelf_price: '' }), false);
  assert.equal(lineDone({ counted: 3, price_ok: false, shelf_price: '85' }), true);
  assert.deepEqual(openingProgress([{ counted: 1, price_ok: true }, { counted: '' }]), { done: 1, total: 2, ready: false });
});

test('opening: price flags only for real differences', () => {
  const price = (v) => ({ a: 80, b: 50 })[v];
  const f = priceFlags([{ variant_id: 'a', price_ok: false, shelf_price: '85' }, { variant_id: 'b', price_ok: false, shelf_price: '50' }, { variant_id: 'a', price_ok: true }], price);
  assert.deepEqual(f, [{ variant_id: 'a', app_price: 80, shelf_price: 85 }]);
});
