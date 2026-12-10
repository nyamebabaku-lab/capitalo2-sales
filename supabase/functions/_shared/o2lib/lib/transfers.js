// Copied from src/lib/transfers.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Warehouse → shop transfers.
// requested (shop asked) → sent (warehouse issued; stock has left the warehouse and is "in transit")
// → received (shop manager counted it and confirmed; only now is it added to the shop's stock).
// A sent transfer can be cancelled before it is received; the stock goes back to the warehouse.

// kind: 'supply' (warehouse → shop, the default), 'shop' (shop ↔ shop) or 'return' (expired / damaged goods
// sent back to the warehouse, where they go into the hold stock).
export const KINDS = {
  supply: { label: 'Supply' },
  shop: { label: 'Shop to shop' },
  return: { label: 'Return' },
};
export const RETURN_REASONS = { expired: 'Expired', near_expiry: 'Close to expiry', damaged: 'Damaged / broken', defective: 'Defective / faulty', recalled: 'Recalled', other: 'Other' };
export const kindOf = (t) => t.kind || 'supply';

export const STATUS = {
  requested: { label: 'Requested', tone: 'brand' },
  sent: { label: 'On the way', tone: 'low' },
  received: { label: 'Received', tone: 'ok' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
};

/**
 * Splits the quantity the shop actually counted across the batches that were sent,
 * earliest-expiring first. If more arrived than was sent, the extra goes on the last batch.
 */
export function splitReceived(batches, received) {
  const out = [];
  let left = Math.max(0, Number(received) || 0);
  batches.forEach((b, i) => {
    const take = i === batches.length - 1 ? left : Math.min(b.qty, left);
    if (take > 0) out.push({ batch_id: b.batch_id, qty: take });
    left -= take;
  });
  if (!batches.length && left > 0) out.push({ batch_id: null, qty: left });
  return out;
}

/** Lines where what arrived differs from what was sent: [{ variant_id, sent, received, diff }] (diff < 0 = short). */
export function differences(lines) {
  return lines
    .filter((l) => l.received != null && Number(l.received) !== Number(l.qty))
    .map((l) => ({ variant_id: l.variant_id, sent: Number(l.qty), received: Number(l.received), diff: Number(l.received) - Number(l.qty) }));
}

export const totalUnits = (lines, key = 'qty') => lines.reduce((a, l) => a + (Number(l[key]) || 0), 0);

/** Short reference staff can read out on the phone, e.g. TR-1210-4F2A. */
export const transferNo = (t) => `TR-${(t.sent_at || t.requested_at || t.created_at || '').slice(5, 10).replace('-', '')}-${String(t.id).replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase()}`;

/** What needs attention for this person: used for the tab badge, the home banner and notifications. */
export function transferTodo(transfers, me, isWarehouse = () => false) {
  if (!me) return [];
  const here = me.shop_id;
  if (me.role === 'attendant') return transfers.filter((t) => t.status === 'sent' && t.to_id === here);
  if (me.role === 'manager' || me.role === 'warehouse') {
    return transfers.filter((t) => (t.status === 'sent' && t.to_id === here)
      || (t.status === 'requested' && t.from_id === here)
      || (t.short && !t.short_resolved && t.from_id === here));
  }
  // The owner looks after warehouse supply; shops deal with each other directly.
  if (me.role === 'owner') return transfers.filter((t) => kindOf(t) === 'supply' && isWarehouse(t.from_id) && (t.status === 'requested' || (t.short && !t.short_resolved)));
  return [];
}


/** One notice per thing that needs this person's attention: { key, title, body }. Keys are stable so each is announced once. */
export function transferNotices(transfers, me, shopName, isWarehouse) {
  return transferTodo(transfers, me, isWarehouse).map((t) => {
    if (t.status === 'sent' && kindOf(t) === 'return') return { key: `${t.id}:sent`, title: 'Returned goods on the way', body: `${transferNo(t)} from ${shopName(t.from_id)} — ${t.lines.length} items (expired / damaged). Count and confirm when they arrive.` };
    if (t.status === 'sent') return { key: `${t.id}:sent`, title: 'Stock on the way', body: `${transferNo(t)} from ${shopName(t.from_id)} — ${t.lines.length} items. Count and confirm when it arrives.` };
    if (t.status === 'requested') return { key: `${t.id}:req`, title: 'Stock request', body: `${shopName(t.to_id)} asked ${shopName(t.from_id)} for ${t.request_lines.length} items.` };
    return { key: `${t.id}:short`, title: 'Delivery difference', body: `${shopName(t.to_id)} received less/more than sent on ${transferNo(t)}.` };
  });
}
