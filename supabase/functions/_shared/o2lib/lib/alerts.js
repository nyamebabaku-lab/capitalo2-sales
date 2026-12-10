// Copied from src/lib/alerts.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Stock alerts worked out from the ledger: out of stock, low (at or below reorder level), and expiring batches.
import { onHand, reorderRule, stockState, suggestQty, expiryState } from './stock.js';

/** [{ kind: 'out'|'low', location_id, variant_id, qty, level, suggest }] for every active location × variant. */
export function stockAlerts({ lv, variants, locations }) {
  const out = [];
  for (const loc of locations) {
    for (const v of variants) {
      if (v.active === false) continue;
      const qty = onHand(lv, loc.id, v.id);
      const rule = reorderRule(v, loc.id);
      const st = stockState(qty, rule.level);
      if (st !== 'ok') out.push({ kind: st, location_id: loc.id, variant_id: v.id, qty, level: rule.level, suggest: suggestQty(qty, rule) });
    }
  }
  return out.sort((a, b) => (a.kind === b.kind ? a.qty - b.qty : a.kind === 'out' ? -1 : 1));
}

/** Batches that still have stock somewhere and expire within `days` (or already expired). */
export function expiryAlerts({ lv, batches, today, days = 90 }) {
  const meta = Object.fromEntries(batches.map((b) => [b.id, b]));
  const out = [];
  for (const [k, qty] of lv) {
    if (qty <= 0) continue;
    const [loc, variant, batch] = k.split('|');
    if (loc.endsWith('#hold')) continue; // returned goods waiting for a decision are not on sale
    const b = batch && meta[batch];
    if (!b?.expiry) continue;
    const e = expiryState(b.expiry, today);
    if (e.days <= days) out.push({ location_id: loc, variant_id: variant, batch_id: batch, code: b.code, expiry: b.expiry, qty, days: e.days, state: e.state });
  }
  return out.sort((a, b) => a.days - b.days);
}
