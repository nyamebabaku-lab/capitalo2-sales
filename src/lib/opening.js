// Opening stock count: the first time a shop's manager or attendant signs in, they count every
// product in the shop. The counted amounts become the shop's stock at once (no approval), once per
// shop. While counting they also confirm each price; a wrong price becomes a request the owner decides.
import { batchesAt } from './stock.js';

/** Shop staff (manager / attendant) whose shop has not finished its opening count. */
export function needsOpening(me, counts, shops) {
  if (!me || !['manager', 'attendant'].includes(me.role) || !me.shop_id) return false;
  const shop = shops?.[me.shop_id];
  if (shop && shop.kind === 'warehouse') return false;
  return !openingDone(counts, me.shop_id);
}

export const openingDone = (counts, loc) => counts.some((c) => c.kind === 'opening' && c.status === 'approved' && c.location_id === loc);

/** The draft opening count of a shop, if someone has started one on this phone or another. */
export const openingDraft = (counts, loc) => counts.find((c) => c.kind === 'opening' && c.status === 'draft' && c.location_id === loc);

/** A line is finished when it has a count and the price is either confirmed or corrected. */
export function lineDone(l) {
  const counted = l.counted !== '' && l.counted != null && Number(l.counted) >= 0;
  const price = l.price_ok === true || (l.price_ok === false && Number(l.shelf_price) > 0);
  return counted && price;
}

export function openingProgress(lines) {
  const done = lines.filter(lineDone).length;
  return { done, total: lines.length, ready: lines.length > 0 && done === lines.length };
}

/** Lines whose price the shop says is wrong: [{ variant_id, app_price, shelf_price }]. */
export function priceFlags(lines, priceOf) {
  return lines
    .filter((l) => l.price_ok === false && Number(l.shelf_price) > 0 && Number(l.shelf_price) !== Number(priceOf(l.variant_id)))
    .map((l) => ({ variant_id: l.variant_id, app_price: Number(priceOf(l.variant_id)) || 0, shelf_price: Number(l.shelf_price) }));
}

/**
 * Stock movements that make a shop's stock exactly what was counted.
 * - With an expiry date: all of that item's stock ends up on one batch with that expiry
 *   (`batchFor(variant_id, expiry)` returns its id), and every other batch is emptied.
 * - Without one: only the difference moves, like a normal count (missing units leave the
 *   earliest-expiring batches first; extra units go onto the batch that expires last).
 */
export function openingMoves({ lines, locationId, lv, batchMeta, batchFor }) {
  const out = [];
  for (const l of lines) {
    const counted = Math.max(0, Math.floor(Number(l.counted) || 0));
    const bs = batchesAt(lv, locationId, l.variant_id, batchMeta);
    const target = new Map();
    if (l.expiry) {
      target.set(batchFor(l.variant_id, l.expiry), counted);
    } else {
      // Keep the batches, take the shortfall from the earliest expiry, put any extra on the latest.
      let left = counted;
      const pos = bs.filter((b) => b.qty > 0);
      const latest = [...pos].filter((b) => b.batch_id).sort((a, b) => (b.expiry || '').localeCompare(a.expiry || ''))[0]
        || pos[pos.length - 1] || null;
      // Fill from the latest-expiring batch backwards, so what is missing comes off the earliest first.
      for (const b of [...pos].reverse()) {
        const keep = Math.min(b.qty, left);
        target.set(b.batch_id, keep);
        left -= keep;
      }
      if (left > 0) {
        const k = latest ? latest.batch_id : null;
        target.set(k, (target.get(k) || 0) + left);
      }
    }
    const now = new Map(bs.map((b) => [b.batch_id, b.qty]));
    for (const k of new Set([...now.keys(), ...target.keys()])) {
      const diff = (target.get(k) || 0) - (now.get(k) || 0);
      if (diff) out.push({ variant_id: l.variant_id, batch_id: k, qty: diff });
    }
  }
  return out;
}
