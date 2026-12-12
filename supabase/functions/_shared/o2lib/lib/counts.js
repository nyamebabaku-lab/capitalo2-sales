// Copied from src/lib/counts.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// Stock counts and write-offs. Nothing changes the stock until the owner or accounts approves:
// a count turns each difference into a "count" correction; a write-off takes the stock out.
import { batchesAt, pickFefo } from './stock.js';
import { round2 } from './format.js';

export const WRITEOFF_REASONS = {
  expired: 'Expired',
  damaged: 'Damaged / broken',
  missing: 'Missing / stolen',
  sample: 'Free sample / gift',
  other: 'Other',
};

export const CSTATUS = {
  draft: { label: 'Not finished', tone: 'gray' },
  submitted: { label: 'Waiting for approval', tone: 'low' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'out' },
};

/** Differences on a finished count sheet: [{ variant_id, expected, counted, diff, value }] plus totals. */
export function countSummary(lines, priceOf) {
  const rows = lines.filter((l) => l.counted !== '' && l.counted != null).map((l) => {
    const diff = Number(l.counted) - Number(l.expected);
    return { ...l, counted: Number(l.counted), diff, value: round2(diff * (priceOf(l.variant_id) || 0)) };
  });
  const off = rows.filter((r) => r.diff !== 0);
  return {
    rows, off,
    counted: rows.length,
    short: off.filter((r) => r.diff < 0).length,
    over: off.filter((r) => r.diff > 0).length,
    valueShort: round2(off.filter((r) => r.diff < 0).reduce((a, r) => a + r.value, 0)),
    valueOver: round2(off.filter((r) => r.diff > 0).reduce((a, r) => a + r.value, 0)),
    net: round2(off.reduce((a, r) => a + r.value, 0)),
  };
}

/**
 * Stock movements for an approved count. Each line moves stock by (counted − expected at the time of
 * counting), so sales made after the count are not undone. Missing units come out of the
 * earliest-expiring batches; extra units go onto the batch that expires last.
 */
export function countMoves({ lines, locationId, lv, batchMeta }) {
  const out = [];
  for (const l of lines) {
    const diff = Number(l.counted) - Number(l.expected);
    if (!diff) continue;
    const bs = batchesAt(lv, locationId, l.variant_id, batchMeta);
    if (diff < 0) {
      for (const p of pickFefo(bs, -diff)) out.push({ variant_id: l.variant_id, batch_id: p.batch_id, qty: -p.qty });
    } else {
      const last = [...bs].filter((b) => b.batch_id).sort((a, b) => (b.expiry || '').localeCompare(a.expiry || ''))[0];
      out.push({ variant_id: l.variant_id, batch_id: last?.batch_id || null, qty: diff });
    }
  }
  return out;
}

/** Value of a write-off at selling price. */
export const writeoffValue = (lines, priceOf) => round2(lines.reduce((a, l) => a + Number(l.qty || 0) * (priceOf(l.variant_id) || 0), 0));

/** What needs this person's action: HQ approves; the counting location sees its drafts and rejections. */
export function countTodo(counts, me) {
  if (!me) return { approve: [], drafts: [], rejected: [] };
  const hq = me.role === 'owner' || me.role === 'accounts';
  const mine = (c) => c.location_id === me.shop_id;
  const recent = (c) => c.decided_at && Date.now() - new Date(c.decided_at).getTime() < 3 * 864e5;
  return {
    approve: hq ? counts.filter((c) => c.status === 'submitted' && (c.kind === 'count' || c.kind === 'writeoff')) : [],
    drafts: counts.filter((c) => c.status === 'draft' && c.kind === 'count' && mine(c)),
    rejected: counts.filter((c) => c.status === 'rejected' && (c.kind === 'count' || c.kind === 'writeoff') && mine(c) && recent(c)),
  };
}

/** Phone notifications: HQ hears about new requests; the location hears the decision. */
export function countNotices(counts, me, name) {
  const t = countTodo(counts, me);
  const what = (c) => (c.kind === 'count' ? 'Stock count' : c.kind === 'price' ? 'Price check' : 'Write-off');
  const decided = me && me.role !== 'owner' && me.role !== 'accounts'
    ? counts.filter((c) => c.location_id === me.shop_id && c.submitted_by === me.id && (c.status === 'approved' || c.status === 'rejected') && c.decided_by && Date.now() - new Date(c.decided_at).getTime() < 3 * 864e5)
    : [];
  // Owner: wrong prices reported in opening counts, and each shop finishing its opening count.
  const owner = me?.role === 'owner';
  const prices = owner ? counts.filter((c) => c.kind === 'price' && c.status === 'submitted') : [];
  const opened = me && (me.role === 'owner' || me.role === 'accounts')
    ? counts.filter((c) => c.kind === 'opening' && c.status === 'approved' && Date.now() - new Date(c.submitted_at).getTime() < 3 * 864e5) : [];
  return [
    ...prices.map((c) => ({ key: `prc:${c.id}`, title: 'Price check from a shop', body: `${name(c.location_id)} says ${c.lines.length} price${c.lines.length === 1 ? ' is' : 's are'} different on the shelf. Prices change only if you approve.` })),
    ...opened.map((c) => ({ key: `opn:${c.id}`, title: 'Opening stock count done', body: `${name(c.location_id)} counted ${c.lines.length} item${c.lines.length === 1 ? '' : 's'}. Its stock is now set from the count.` })),
    ...t.approve.map((c) => ({ key: `cnt:${c.id}:sub`, title: `${what(c)} to approve`, body: `${name(c.location_id)} — ${c.lines.length} item${c.lines.length === 1 ? '' : 's'}. Stock changes only after you approve.` })),
    ...decided.map((c) => ({ key: `cnt:${c.id}:${c.status}`, title: `${what(c)} ${c.status}`, body: c.decide_note || (c.status === 'approved' ? 'Stock has been corrected.' : 'Stock was not changed.') })),
  ];
}
