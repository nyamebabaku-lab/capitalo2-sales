// Copied from src/lib/stock.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Stock is never stored as a number that gets overwritten. It is the sum of a ledger of movements
// (receive, transfer, sale, count, write-off…). Phones that were offline only ever ADD movements,
// so two shops syncing late can never wipe out each other's stock changes.
import { daysBetween } from './dates.js';

export const MOVE_KINDS = {
  receive: 'New stock into warehouse',
  transfer_out: 'Sent to another location',
  transfer_in: 'Received from another location',
  transfer_cancel: 'Transfer cancelled — back in warehouse',
  sale: 'Sold',
  sale_void: 'Sale cancelled',
  count: 'Stock count correction',
  adjust: 'Adjustment',
  writeoff: 'Written off (expired / damaged / missing)',
  opening: 'Opening stock',
  destroy: 'Destroyed (returned goods)',
  restock: 'Put back on sale',
};

// Returned expired / damaged goods sit at "<warehouse>#hold": counted, never sold, until owner / accounts decide.
export const holdLoc = (loc) => `${loc}#hold`;
export const isHold = (loc) => String(loc).endsWith('#hold');

const key = (loc, variant, batch) => `${loc}|${variant}|${batch || ''}`;

/** Map "location|variant|batch" → units on hand. */
export function levels(moves) {
  const m = new Map();
  for (const x of moves) {
    if (x.voided) continue;
    const k = key(x.location_id, x.variant_id, x.batch_id);
    m.set(k, (m.get(k) || 0) + Number(x.qty || 0));
  }
  return m;
}

/** Units of a variant at a location (all batches). */
export function onHand(lv, loc, variant) {
  let t = 0;
  const pre = `${loc}|${variant}|`;
  for (const [k, q] of lv) if (k.startsWith(pre)) t += q;
  return t;
}

/** Units per location for one variant: { [loc]: qty }. */
export function byLocation(lv, variant) {
  const out = {};
  for (const [k, q] of lv) {
    const [loc, v] = k.split('|');
    if (v === variant && !isHold(loc)) out[loc] = (out[loc] || 0) + q;
  }
  return out;
}

/** Batches with stock at a location, earliest expiry first: [{ batch_id, qty, expiry }]. No-batch stock last. */
export function batchesAt(lv, loc, variant, batchMeta = {}) {
  const pre = `${loc}|${variant}|`;
  const list = [];
  for (const [k, q] of lv) {
    if (!k.startsWith(pre) || q === 0) continue;
    const b = k.slice(pre.length) || null;
    list.push({ batch_id: b, qty: q, expiry: b ? batchMeta[b]?.expiry || null : null });
  }
  return list.sort((a, b) => (a.expiry || '9999') .localeCompare(b.expiry || '9999'));
}

/**
 * First-expiry-first-out: which batches to take `qty` units from.
 * If there isn't enough stock (e.g. a sale recorded before a delivery synced), the rest is taken
 * with batch_id null, so stock shows negative and someone can fix it with a count.
 */
export function pickFefo(available, qty) {
  const out = [];
  let left = qty;
  for (const b of available) {
    if (left <= 0) break;
    if (b.qty <= 0) continue;
    const take = Math.min(b.qty, left);
    out.push({ batch_id: b.batch_id, qty: take });
    left -= take;
  }
  if (left > 0) {
    const nb = out.find((o) => o.batch_id === null);
    if (nb) nb.qty += left; else out.push({ batch_id: null, qty: left });
  }
  return out;
}

/** Reorder level and amount for a variant at a location (per-location override, else the default). */
export function reorderRule(variant, loc) {
  const o = variant.reorder?.[loc];
  return {
    level: Number(o?.level ?? variant.reorder_level ?? 0),
    qty: Number(o?.qty ?? variant.reorder_qty ?? 0),
  };
}

/** 'out' | 'low' | 'ok' */
export function stockState(qty, level) {
  if (qty <= 0) return 'out';
  if (level > 0 && qty <= level) return 'low';
  return 'ok';
}

/** How many to send/order so stock gets back above the level. */
export function suggestQty(qty, rule) {
  if (qty > rule.level) return 0;
  const want = rule.qty || Math.max(rule.level * 2 - qty, 1);
  return Math.max(want, rule.level - qty + 1);
}

/** Expiry status of a batch on `todayYmd`: { days, state: 'expired' | 'soon30' | 'soon60' | 'soon90' | 'ok' }. */
export function expiryState(expiry, todayYmd) {
  if (!expiry) return { days: null, state: 'ok' };
  const days = daysBetween(todayYmd, expiry);
  const state = days < 0 ? 'expired' : days <= 30 ? 'soon30' : days <= 60 ? 'soon60' : days <= 90 ? 'soon90' : 'ok';
  return { days, state };
}

/** Units for a pack choice: a carton of 24 → 24 × count. */
export const packUnits = (variant, packName) => {
  if (!packName) return 1;
  const p = (variant.packs || []).find((x) => x.name === packName);
  return Number(p?.units || 1);
};
