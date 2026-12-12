// App state, saved on the phone (IndexedDB) so every screen works offline.
// Every change is applied here first, queued in `outbox`, and sent to the server when there's internet.
// Sync = send the outbox, then pull rows changed on the server since the last pull.
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { idbStorage } from '../lib/idbStorage';
import { DEMO, STORE_KEY } from '../config';
import { live } from './live';
import { demo } from './demo';
import { isNetwork, friendly } from '../lib/supabase';
import { uid, round2, cleanPhone } from '../lib/format';
import { today } from '../lib/dates';
import { levels, batchesAt, pickFefo } from '../lib/stock';
import { saleTotals } from '../lib/sales';
import { TABLES, emptyDb } from './tables';
import { splitReceived } from '../lib/transfers';
import { savePhoto, loadPhoto } from '../lib/photos';
import { countMoves } from '../lib/counts';
import { openingDone, openingMoves, priceFlags } from '../lib/opening';
import { holdLoc } from '../lib/stock';
import { intlPhone, plain } from '../lib/messages';
import { onHand } from '../lib/stock';
import { deviceId, deviceInfo, APP_KIND, BUILD } from '../lib/device';
import { clearSaved } from '../lib/idbStorage';

export const api = DEMO ? demo : live;

const empty = () => ({ session: null, db: emptyDb(), outbox: [], cursor: null, lastSync: null, device: null, release: null });

export const useStore = create(
  persist(
    () => ({
      ...empty(),
      hydrated: false,
      online: typeof navigator === 'undefined' ? true : navigator.onLine,
      syncing: false,
      syncError: '',
      prefs: { dark: false, shopId: null },
    }),
    {
      name: STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ session: s.session, db: s.db, outbox: s.outbox, cursor: s.cursor, lastSync: s.lastSync, prefs: s.prefs, device: s.device }),
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);
const set = (p) => useStore.setState(p);
const get = () => useStore.getState();

// ------------------------------------------------------------------ device control (Super Admin)
/** Reports in; carries out a sign-out / wipe the Super Admin asked for. Returns true when the app must stop. */
async function checkin() {
  const id = deviceId();
  const d = await api.checkin(id, deviceInfo());
  set({ device: d });
  if (d?.commands?.wipe) {
    await api.ack(id, 'wipe').catch(() => {});
    try { await api.signOut(); } catch { /* offline */ }
    await clearSaved((k) => k.startsWith('o2stock'));
    set({ ...empty() });
    location.reload();
    return true;
  }
  if (d?.commands?.signout) {
    await api.ack(id, 'signout').catch(() => {});
    if (get().outbox.length) await flush().catch(() => {});
    try { await api.signOut(); } catch { /* offline */ }
    set({ ...empty() });
    return true;
  }
  if (APP_KIND !== 'web' && BUILD) api.latestRelease(APP_KIND).then((r) => set({ release: r && Number(r.code) > BUILD ? r : null })).catch(() => {});
  return !!d && !d.allowed && d.status !== 'unknown';
}
/** Is a feature switched on for this device? (Super Admin switches; on unless switched off.) */
export const useFeature = (name) => useStore((s) => s.device?.features?.[name] !== false);
export const featureOn = (name) => get().device?.features?.[name] !== false;

// ------------------------------------------------------------------ sync
let flushing = null;
/** Sends queued changes in order. Stops at the first "no internet". */
export async function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    while (get().outbox.length) {
      const op = get().outbox[0];
      try {
        if (op.t === 'file') {
          const data = await loadPhoto(op.id);
          if (data) await api.pushFile(op.id, data);
        } else await api.push(op);
        set({ outbox: get().outbox.slice(1), syncError: '' });
      } catch (e) {
        if (isNetwork(e)) { set({ online: false }); break; }
        // The server refused it (e.g. permission): drop it so the queue doesn't jam, and say so.
        set({ outbox: get().outbox.slice(1), syncError: friendly(e) });
      }
    }
  })();
  try { await flushing; } finally { flushing = null; }
}

/** Merges rows from the server. Rows still waiting in the outbox keep the local copy. */
function merge(rows) {
  const waiting = new Set(get().outbox.filter((o) => o.row).map((o) => `${o.table}:${o.row.id}`));
  const db = { ...get().db };
  for (const t of TABLES) {
    const incoming = rows[t];
    if (!incoming?.length) continue;
    const map = new Map(db[t].map((r) => [r.id, r]));
    for (const r of incoming) if (!waiting.has(`${t}:${r.id}`)) map.set(r.id, r);
    db[t] = [...map.values()];
  }
  set({ db });
}

/** Push queued changes, then pull everything changed since the last pull. */
export async function sync() {
  const s = get();
  if (!s.session || s.syncing) return;
  set({ syncing: true });
  try {
    try { if (await checkin()) return; } catch (e) { if (isNetwork(e)) throw e; /* device control not available: carry on */ }
    await flush();
    const { rows, cursor } = await api.pull(get().cursor);
    merge(rows);
    set({ online: true, cursor, lastSync: new Date().toISOString(), syncError: '' });
  } catch (e) {
    if (isNetwork(e)) set({ online: false }); else set({ syncError: friendly(e) });
  } finally {
    set({ syncing: false });
  }
}

/** Saves a row here and queues it for the server. */
export function put(table, row) {
  const me = get().session?.userId;
  const r = { ...row, id: row.id || uid(), updated_at: new Date().toISOString(), updated_by: me };
  const list = get().db[table];
  const i = list.findIndex((x) => x.id === r.id);
  const next = i >= 0 ? list.map((x, j) => (j === i ? { ...x, ...r } : x)) : [...list, r];
  set({ db: { ...get().db, [table]: next } });
  set({ outbox: [...get().outbox, { t: 'put', table, row: i >= 0 ? { ...list[i], ...r } : r }] });
  return i >= 0 ? next[i] : r;
}
function putMany(table, rows) { rows.forEach((r) => put(table, r)); }
export const kick = () => { if (get().online) flush(); };

// ------------------------------------------------------------------ actions
const nowIso = () => new Date().toISOString();

/** Adds new stock into the warehouse (new batch with expiry when given). */
export function receiveStock({ locationId, variantId, qty, batchCode, expiry, note = '' }) {
  let batchId = null;
  if (batchCode || expiry) {
    const existing = get().db.batches.find((b) => b.variant_id === variantId && b.code === batchCode && b.expiry === (expiry || null));
    batchId = existing?.id || put('batches', { variant_id: variantId, code: batchCode || '', expiry: expiry || null, created_at: nowIso() }).id;
  }
  put('moves', { at: nowIso(), day: today(), location_id: locationId, variant_id: variantId, batch_id: batchId, qty: Number(qty), kind: 'receive', note, by: get().session?.userId });
  kick();
}

/**
 * Records a sale. `lines`: [{ variant_id, pack, count, price, units }].
 * Takes stock out of the shop, earliest-expiring batch first.
 */
export function recordSale({ shopId, lines, discount = 0, pay, customerId = null, mode = 'quick', day = today(), note = '', keyDiscount = 0, pointsUsed = 0, pointsValue = 0 }) {
  const t = saleTotals(lines, round2(discount + keyDiscount + pointsValue));
  const by = get().session?.userId;
  const sale = put('sales', {
    at: nowIso(), day, shop_id: shopId, by, mode, note, customer_id: customerId,
    lines: lines.map((l) => ({ variant_id: l.variant_id, pack: l.pack || null, count: Number(l.count), price: Number(l.price), units: Number(l.units) })),
    ...t, pay: { cash: round2(pay.cash || 0), momo: round2(pay.momo || 0), credit: round2(pay.credit || 0) }, voided: false,
    ...(keyDiscount ? { key_discount: round2(keyDiscount) } : {}), ...(pointsUsed ? { points_used: pointsUsed, points_value: round2(pointsValue) } : {}),
  });
  const lv = levels(get().db.moves);
  const meta = Object.fromEntries(get().db.batches.map((b) => [b.id, b]));
  const mv = [];
  for (const l of sale.lines) {
    for (const p of pickFefo(batchesAt(lv, shopId, l.variant_id, meta), l.units)) {
      mv.push({ at: sale.at, day, location_id: shopId, variant_id: l.variant_id, batch_id: p.batch_id, qty: -p.qty, kind: 'sale', ref_id: sale.id, by });
    }
  }
  putMany('moves', mv);
  kick();
  return sale;
}

/** Cancels a sale: marks it voided and puts the stock back into the same batches. */
export function voidSale(saleId, reason) {
  const sale = get().db.sales.find((s) => s.id === saleId);
  if (!sale || sale.voided) return;
  put('sales', { ...sale, voided: true, void_reason: reason, voided_at: nowIso() });
  const back = get().db.moves.filter((m) => m.ref_id === saleId && m.kind === 'sale' && !m.voided)
    .map((m) => ({ at: nowIso(), day: today(), location_id: m.location_id, variant_id: m.variant_id, batch_id: m.batch_id, qty: -m.qty, kind: 'sale_void', ref_id: saleId, by: get().session?.userId }));
  putMany('moves', back);
  kick();
}

// ------------------------------------------------------------------ transfers (warehouse → shop)
const by = () => get().session?.userId;

/** A shop manager asks the warehouse for stock. `lines`: [{ variant_id, qty }]. */
export function requestStock({ fromId, toId, lines, note = '', kind = 'supply' }) {
  const t = put('transfers', { kind, from_id: fromId, to_id: toId, status: 'requested', requested_by: by(), requested_at: nowIso(), request_lines: lines, request_note: note, lines: [], created_at: nowIso() });
  kick();
  return t;
}

/**
 * The warehouse issues stock to a shop. Stock leaves the warehouse now (earliest expiry first) and is
 * "in transit" until the shop manager confirms what arrived. Pass `transferId` to fulfil a request.
 */
export function issueTransfer({ fromId, toId, lines, note = '', transferId = null, kind = 'supply', photos = [] }) {
  const lv = levels(get().db.moves);
  const meta = Object.fromEntries(get().db.batches.map((b) => [b.id, b]));
  const out = lines.filter((l) => Number(l.qty) > 0).map((l) => ({
    variant_id: l.variant_id, qty: Number(l.qty), received: null, ...(l.reason ? { reason: l.reason } : {}),
    // Returns name the batch (the expired / damaged one); otherwise earliest expiry goes first.
    batches: l.batch_id !== undefined ? [{ batch_id: l.batch_id, qty: Number(l.qty) }] : pickFefo(batchesAt(lv, fromId, l.variant_id, meta), Number(l.qty)),
  }));
  const prev = transferId ? get().db.transfers.find((t) => t.id === transferId) : null;
  const t = put('transfers', { ...(prev || { created_at: nowIso() }), id: prev?.id, from_id: fromId, to_id: toId, status: 'sent', kind: prev?.kind || kind, sent_by: by(), sent_at: nowIso(), note, lines: out, ...(photos.length ? { photos } : {}) });
  const mv = [];
  for (const l of out) for (const b of l.batches) mv.push({ at: t.sent_at, day: today(), location_id: fromId, variant_id: l.variant_id, batch_id: b.batch_id, qty: -b.qty, kind: 'transfer_out', ref_id: t.id, by: by() });
  putMany('moves', mv);
  kick();
  return t;
}

/**
 * The shop manager has counted what arrived. `received`: { [variant_id]: qty }.
 * Only now is the stock added to the shop. Differences are kept on the transfer for the owner and warehouse.
 */
export function receiveTransfer(id, received, note = '') {
  const t = get().db.transfers.find((x) => x.id === id);
  if (!t || t.status !== 'sent') return null;
  const lines = t.lines.map((l) => ({ ...l, received: Number(received[l.variant_id] ?? l.qty) }));
  const short = lines.some((l) => l.received !== l.qty);
  const done = put('transfers', { ...t, status: 'received', lines, short, received_by: by(), received_at: nowIso(), receive_note: note });
  const mv = [];
  // Returned goods go into the warehouse's hold stock, never back on sale by themselves.
  const into = t.kind === 'return' ? holdLoc(t.to_id) : t.to_id;
  for (const l of lines) for (const b of splitReceived(l.batches, l.received)) mv.push({ at: done.received_at, day: today(), location_id: into, variant_id: l.variant_id, batch_id: b.batch_id, qty: b.qty, kind: 'transfer_in', ref_id: t.id, by: by() });
  putMany('moves', mv);
  kick();
  return done;
}

/** Cancels a transfer. If it had been sent, the stock goes back into the warehouse batches it came from. */
export function cancelTransfer(id, reason = '') {
  const t = get().db.transfers.find((x) => x.id === id);
  if (!t || (t.status !== 'sent' && t.status !== 'requested')) return;
  put('transfers', { ...t, status: 'cancelled', cancelled_by: by(), cancelled_at: nowIso(), cancel_reason: reason });
  if (t.status === 'sent') {
    const back = get().db.moves.filter((m) => m.ref_id === id && m.kind === 'transfer_out')
      .map((m) => ({ at: nowIso(), day: today(), location_id: m.location_id, variant_id: m.variant_id, batch_id: m.batch_id, qty: -m.qty, kind: 'transfer_cancel', ref_id: id, by: by() }));
    putMany('moves', back);
  }
  kick();
}

/** The owner or warehouse marks a short delivery as looked into. */
export function resolveShort(id, note) {
  const t = get().db.transfers.find((x) => x.id === id);
  if (!t) return;
  put('transfers', { ...t, short_resolved: true, short_resolved_by: by(), short_resolved_at: nowIso(), short_note: note });
  kick();
}

// ------------------------------------------------------------------ deposits (daily sales returns)
/** Saves photos on the phone and queues them to be sent before the deposit that uses them. */
async function keepPhotos(dataUrls) {
  const ids = [];
  for (const d of dataUrls) {
    const id = uid();
    await savePhoto(id, d);
    set({ outbox: [...get().outbox, { t: 'file', id }] });
    ids.push(id);
  }
  return ids;
}

/**
 * The shop manager records money paid in for a sales day, with proof:
 * a reference / transaction ID and at least one photo of the receipt or screenshot.
 */
export async function addDeposit({ shopId, day, method, amount, account = '', ref, paidOn, photos, note = '' }) {
  const ids = await keepPhotos(photos);
  const d = put('deposits', {
    shop_id: shopId, day, method, amount: round2(amount), account, ref: ref.trim(), paid_on: paidOn, photos: ids, note,
    status: 'submitted', submitted_by: by(), submitted_at: nowIso(), voided: false,
    history: [{ at: nowIso(), by: by(), action: 'submitted', note }],
  });
  kick();
  return d;
}

/** Answers a query: extra photos and/or a corrected amount or reference, then it goes back for checking. */
export async function answerQuery(id, { photos = [], note, amount, ref }) {
  const d = get().db.deposits.find((x) => x.id === id);
  if (!d) return;
  const ids = await keepPhotos(photos);
  put('deposits', {
    ...d, photos: [...d.photos, ...ids], status: 'submitted', ...(amount != null ? { amount: round2(amount) } : {}), ...(ref ? { ref: ref.trim() } : {}),
    history: [...(d.history || []), { at: nowIso(), by: by(), action: 'answered', note }],
  });
  kick();
}

/** Admin / accounts: verify the deposit, or query it with a comment the shop manager must answer. */
export function reviewDeposit(id, ok, comment = '') {
  const d = get().db.deposits.find((x) => x.id === id);
  if (!d) return;
  put('deposits', {
    ...d, status: ok ? 'verified' : 'queried', reviewed_by: by(), reviewed_at: nowIso(), review_note: comment,
    history: [...(d.history || []), { at: nowIso(), by: by(), action: ok ? 'verified' : 'queried', note: comment }],
  });
  kick();
}

/** A shop sends expired / damaged goods back to the warehouse (photos optional). `lines`: [{ variant_id, batch_id, qty, reason }]. */
export async function returnGoods({ fromId, toId, lines, note = '', photos = [] }) {
  const ids = await keepPhotos(photos);
  return issueTransfer({ fromId, toId, lines, note, kind: 'return', photos: ids });
}

/**
 * Owner / accounts decide what happens to returned goods in a warehouse's hold stock.
 * action: 'destroy' | 'restock' (back into the warehouse's sellable stock). `lines`: [{ variant_id, batch_id, qty }].
 */
export function decideHold({ warehouseId, action, lines, note = '' }) {
  const at = nowIso();
  const rec = put('counts', { kind: 'disposal', action, location_id: holdLoc(warehouseId), lines, note, status: 'approved', submitted_by: by(), submitted_at: at, decided_by: by(), decided_at: at });
  const mv = [];
  for (const l of lines) {
    mv.push({ at, day: today(), location_id: holdLoc(warehouseId), variant_id: l.variant_id, batch_id: l.batch_id || null, qty: -Number(l.qty), kind: action, ref_id: rec.id, by: by(), note });
    if (action === 'restock') mv.push({ at, day: today(), location_id: warehouseId, variant_id: l.variant_id, batch_id: l.batch_id || null, qty: Number(l.qty), kind: 'restock', ref_id: rec.id, by: by(), note });
  }
  putMany('moves', mv);
  kick();
  return rec;
}

// ------------------------------------------------------------------ customers
/** Adds or updates a customer. Credit limit, terms and key-account price can only be set by owner / accounts (the screen hides them for others). */
export function saveCustomer(c) {
  const row = put('customers', { active: true, created_by: by(), created_at: nowIso(), ...c, name: c.name.trim(), phone: cleanPhone(c.phone || '') });
  kick();
  return row;
}

/** A customer pays back credit at a shop. The money is part of that shop's deposit for the day. */
export function recordRepayment({ customerId, shopId, amount, method = 'cash', note = '', day = today() }) {
  const p = put('payments', { customer_id: customerId, shop_id: shopId, amount: round2(amount), method, note, day, at: nowIso(), by: by(), voided: false });
  kick();
  return p;
}

/** Queues texts to customers (marketing, statements, reminders). The server sends them. */
export function textCustomers({ list, text, type }) {
  const now = nowIso();
  for (const c of list) {
    const to = intlPhone(c.phone);
    if (!to) continue;
    put('messages', { staff_id: null, customer_id: c.id, channel: 'sms', to, text: plain(text.replaceAll('{name}', c.name.split(' ')[0])), keys: [], types: [type], status: 'queued', created_at: now, by: by() });
  }
  kick();
}

// ------------------------------------------------------------------ stock counts & write-offs
/** Starts (or keeps) a count sheet for a location. Saved on the phone so counting can be paused. */
export function saveCount(row) {
  const c = put('counts', { kind: 'count', status: 'draft', started_by: by(), started_at: nowIso(), ...row });
  kick();
  return c;
}

/**
 * Finishes a count. The system figure is taken at this moment, so count before opening or after closing.
 * A count with no differences is closed straight away; otherwise it waits for the owner / accounts.
 */
export function submitCount(id, note = '') {
  const c = get().db.counts.find((x) => x.id === id);
  if (!c) return null;
  const lv = levels(get().db.moves);
  const lines = c.lines.filter((l) => l.counted !== '' && l.counted != null).map((l) => ({ variant_id: l.variant_id, counted: Number(l.counted), expected: onHand(lv, c.location_id, l.variant_id) }));
  const same = lines.every((l) => l.counted === l.expected);
  const done = put('counts', { ...c, lines, note, status: same ? 'approved' : 'submitted', submitted_by: by(), submitted_at: nowIso(), ...(same ? { decided_at: nowIso(), decide_note: 'No differences' } : {}) });
  kick();
  return done;
}

/** Stock to take out because it expired, broke or went missing. Waits for approval. `lines`: [{ variant_id, batch_id, qty, reason }]. */
export async function submitWriteoff({ locationId, lines, note = '', photos = [] }) {
  const ids = await keepPhotos(photos);
  const w = put('counts', { kind: 'writeoff', location_id: locationId, lines, note, photos: ids, status: 'submitted', submitted_by: by(), submitted_at: nowIso() });
  kick();
  return w;
}

/** Owner / accounts approve or reject a count or write-off. Only an approval changes the stock. */
export function decideAdjustment(id, ok, note = '') {
  const c = get().db.counts.find((x) => x.id === id);
  if (!c || c.status !== 'submitted') return;
  put('counts', { ...c, status: ok ? 'approved' : 'rejected', decided_by: by(), decided_at: nowIso(), decide_note: note });
  if (ok) {
    const at = nowIso();
    let mv;
    if (c.kind === 'count') {
      const lv = levels(get().db.moves);
      const meta = Object.fromEntries(get().db.batches.map((b) => [b.id, b]));
      mv = countMoves({ lines: c.lines, locationId: c.location_id, lv, batchMeta: meta }).map((m) => ({ ...m, kind: 'count' }));
    } else {
      mv = c.lines.map((l) => ({ variant_id: l.variant_id, batch_id: l.batch_id || null, qty: -Number(l.qty), kind: 'writeoff', note: l.reason }));
    }
    putMany('moves', mv.map((m) => ({ ...m, at, day: today(), location_id: c.location_id, ref_id: c.id, by: by() })));
  }
  kick();
}

// ------------------------------------------------------------------ opening stock count (once per shop)
/** Starts or saves the shop's opening count. Lines: { variant_id, counted, expiry, price_ok, shelf_price }. */
export function saveOpening(row) {
  const c = put('counts', { kind: 'opening', status: 'draft', started_by: by(), started_at: nowIso(), ...row });
  kick();
  return c;
}

/**
 * Sends the opening count: the shop's stock becomes exactly what was counted, straight away.
 * Wrong prices become one request for the owner. Checks first (when online) that another phone in
 * the shop hasn't already finished it, so the stock isn't set twice.
 */
export async function submitOpening(id) {
  let c = get().db.counts.find((x) => x.id === id);
  if (!c) return { error: 'not found' };
  if (get().online) await sync().catch(() => {});
  const loc = c.location_id;
  if (openingDone(get().db.counts, loc)) return { already: true };
  c = get().db.counts.find((x) => x.id === id) || c;
  const at = nowIso();
  const lv = levels(get().db.moves);
  const meta = Object.fromEntries(get().db.batches.map((b) => [b.id, b]));
  const lines = c.lines.map((l) => ({ ...l, counted: Number(l.counted), expected: onHand(lv, loc, l.variant_id), expiry: l.expiry || null, shelf_price: l.price_ok === false ? Number(l.shelf_price) : null }));
  const batchFor = (variantId, expiry) => {
    const b = get().db.batches.find((x) => x.variant_id === variantId && x.expiry === expiry);
    return b ? b.id : put('batches', { variant_id: variantId, code: 'OPENING', expiry, created_at: at }).id;
  };
  const mv = openingMoves({ lines, locationId: loc, lv, batchMeta: meta, batchFor });
  // The count goes first (the server only accepts opening moves that point at a finished opening count).
  const done = put('counts', { ...c, lines, status: 'approved', submitted_by: by(), submitted_at: at, decided_at: at, decide_note: 'Opening stock — set from the count' });
  putMany('moves', mv.map((m) => ({ ...m, kind: 'opening', at, day: today(), location_id: loc, ref_id: c.id, by: by() })));
  const flags = priceFlags(lines, (v) => get().db.variants.find((x) => x.id === v)?.price);
  if (flags.length) put('counts', { kind: 'price', location_id: loc, ref_id: c.id, lines: flags, status: 'submitted', submitted_by: by(), submitted_at: at });
  kick();
  return { count: done, moves: mv.length, flags: flags.length };
}

/** Owner decides a shop's price corrections. `ok`: { [variant_id]: true | false }. Approved prices apply to every shop. */
export function decidePrices(id, ok, note = '') {
  const c = get().db.counts.find((x) => x.id === id);
  if (!c || c.status !== 'submitted') return;
  const at = nowIso();
  const lines = c.lines.map((l) => ({ ...l, decision: ok[l.variant_id] ? 'approved' : 'rejected' }));
  for (const l of lines) {
    if (l.decision !== 'approved') continue;
    const v = get().db.variants.find((x) => x.id === l.variant_id);
    if (v) put('variants', { ...v, price: l.shelf_price, price_changed_at: at, price_changed_by: by() });
  }
  const any = lines.some((l) => l.decision === 'approved');
  put('counts', { ...c, lines, status: any ? 'approved' : 'rejected', decided_by: by(), decided_at: at, decide_note: note });
  kick();
}

export function addExpense({ shopId, category, amount, note, day = today() }) {
  put('expenses', { shop_id: shopId, category, amount: round2(amount), note, day, at: nowIso(), by: get().session?.userId, voided: false });
  kick();
}

export const savePrefs = (p) => set({ prefs: { ...get().prefs, ...p } });

// ------------------------------------------------------------------ account
export async function signIn(phone, pin) {
  const session = await api.signIn(phone, pin);
  set({ ...empty(), session });
  if (typeof location !== 'undefined') location.hash = '#/';
  await sync();
}

export async function signOut() {
  if (get().outbox.length) await flush();
  if (get().outbox.length && !confirm(`${get().outbox.length} change(s) have not been sent yet (no internet). Sign out anyway and lose them?`)) return;
  try { await api.signOut(); } catch { /* offline: still sign out here */ }
  set({ ...empty() });
}

// ------------------------------------------------------------------ selectors
export const useDb = (t) => useStore((s) => s.db[t]);
export function useMe() {
  const id = useStore((s) => s.session?.userId);
  const staff = useStore((s) => s.db.staff);
  return staff.find((x) => x.id === id) || null;
}
export const useSettings = () => useStore((s) => s.db.settings[0]) || { currency: 'GH₵', company: '' };
