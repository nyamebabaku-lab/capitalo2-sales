// Copied from src/lib/messages.js by scripts/sync-fn-lib.mjs — edit the original, not this copy.
// SMS / WhatsApp alerts. Pure: the server (or the demo backend) calls buildMessages on a timer.
// Each person gets the same notices the app shows them, filtered by the alert types they chose.
// Every notice has a stable key, so it is texted once; many at once are merged into one text to save SMS.
import { levels } from './stock.js';
import { stockAlerts, expiryAlerts } from './alerts.js';
import { transferNotices } from './transfers.js';
import { depositTodo, depositNotices } from './depositTodo.js';
import { countNotices } from './counts.js';
import { summarize } from './sales.js';
import { cleanPhone, money as fmtMoney } from './format.js';
import { birthdayOn, debtors, DEFAULT_CREDIT } from './customers.js';

export const ALERT_TYPES = {
  transfers: { label: 'Deliveries & stock requests', hint: 'Stock sent to a shop, requests, short deliveries' },
  deposits: { label: 'Deposits', hint: 'Deposits to check, queried deposits, days not paid in' },
  counts: { label: 'Stock counts & write-offs', hint: 'Waiting for approval, approved or rejected' },
  stock: { label: 'Low & out of stock', hint: 'When the list of low items changes' },
  expiry: { label: 'Expiring stock', hint: 'Expired or within 30 days' },
  digest: { label: 'Daily summary', hint: 'Sales by shop and what needs attention, once a day' },
};
export const CHANNELS = { sms: 'SMS', whatsapp: 'WhatsApp' };

/** Sensible starting choices per role; the owner can change them for each person. */
export function defaultAlerts(role) {
  const t = {
    owner: ['digest', 'counts', 'stock'],
    accounts: ['deposits', 'counts', 'digest'],
    warehouse: ['transfers', 'stock', 'expiry', 'counts'],
    manager: ['transfers', 'deposits', 'counts', 'stock', 'expiry'],
  }[role] || [];
  return { sms: t.length > 0, whatsapp: false, types: t };
}
export const alertsOf = (s) => s.alerts || defaultAlerts(s.role);

export const DEFAULT_ALERT_SETTINGS = {
  sms_on: true, whatsapp_on: false, quiet_from: '21:00', quiet_to: '07:00', digest_at: '19:00', monthly_limit: 1500, sender: 'CapitalO2',
  // Texts to customers (only those who agreed to messages; debt reminders go to anyone who owes).
  birthday_on: false, birthday_text: 'Happy birthday {name}! Wishing you good health from all of us at Capital O2. Show this SMS in any of our shops this week for a special gift.',
  reminder_on: false, reminder_every: 7,
};

/** Ghana numbers: 024… → 23324… (what mNotify and WhatsApp expect). */
export const intlPhone = (p) => { const c = cleanPhone(p || ''); return /^0\d{9}$/.test(c) ? `233${c.slice(1)}` : null; };

const hash = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };
const hhmm = (iso) => iso.slice(11, 16); // Ghana is on UTC all year
export function inQuiet(nowIso, from, to) {
  const t = hhmm(nowIso);
  return from <= to ? t >= from && t < to : t >= from || t < to;
}

function stockNotices({ me, lv, variants, locations, batches, today, vname, locName, types }) {
  const mine = me.role === 'owner' ? locations : locations.filter((l) => l.id === me.shop_id);
  const out = [];
  for (const loc of mine) {
    if (types.includes('stock')) {
      const a = stockAlerts({ lv, variants, locations: [loc] });
      // The owner only hears about items that ran out; the location also hears about low items.
      const list = me.role === 'owner' ? a.filter((x) => x.kind === 'out') : a;
      if (list.length) {
        const nOut = list.filter((x) => x.kind === 'out').length;
        const nLow = list.length - nOut;
        const items = list.slice(0, 4).map((x) => `${vname(x.variant_id)} (${x.qty}${x.suggest ? `, order ${x.suggest}` : ''})`).join('; ');
        out.push({ type: 'stock', key: `stk:${loc.id}:${hash(list.map((x) => `${x.variant_id}${x.kind}`).sort().join())}`,
          title: `${locName(loc.id)}: ${[nOut && `${nOut} out of stock`, nLow && `${nLow} low`].filter(Boolean).join(', ')}`,
          body: `${items}${list.length > 4 ? ` +${list.length - 4} more` : ''}` });
      }
    }
    if (types.includes('expiry') && me.role !== 'owner') {
      const ex = expiryAlerts({ lv, batches, today, days: 30 }).filter((x) => x.location_id === loc.id);
      if (ex.length) {
        const gone = ex.filter((x) => x.days < 0);
        out.push({ type: 'expiry', key: `exp:${loc.id}:${hash(ex.map((x) => `${x.batch_id}${x.days < 0}`).sort().join())}`,
          title: gone.length ? `${locName(loc.id)}: ${gone.length} batch${gone.length === 1 ? '' : 'es'} EXPIRED` : `${locName(loc.id)}: stock expiring within 30 days`,
          body: `${ex.slice(0, 4).map((x) => `${vname(x.variant_id)} ×${x.qty} ${x.days < 0 ? 'expired' : `in ${x.days}d`}`).join('; ')}${ex.length > 4 ? ` +${ex.length - 4} more` : ''}. Take expired items off the shelf and write them off.` });
      }
    }
  }
  return out;
}

function digest({ db, me, today, locName, cur, waiting }) {
  const s = summarize({ sales: db.sales, expenses: db.expenses, from: today, to: today });
  const shops = Object.entries(s.byShop).map(([id, v]) => `${locName(id)} ${fmtMoney(v, cur)}`).join(', ');
  return { type: 'digest', key: `digest:${today}`, title: `Today's sales ${fmtMoney(s.total, cur)}`,
    body: `${shops || 'No sales recorded'}. Cash ${fmtMoney(s.cash, cur)}, MoMo ${fmtMoney(s.momo, cur)}.${waiting ? ` ${waiting} waiting for ${me.role === 'accounts' ? 'your check' : 'you'} in the app.` : ''}` };
}

/** All notices for one person right now (before filtering out ones already texted). */
export function noticesFor({ db, me, now, lv, cur }) {
  const today = now.slice(0, 10);
  const settings = { ...DEFAULT_ALERT_SETTINGS, ...(db.settings?.[0]?.alerts || {}) };
  const { types } = alertsOf(me);
  const shopMap = Object.fromEntries(db.shops.map((s) => [s.id, s]));
  const locName = (id) => shopMap[id]?.name || 'a shop';
  const pm = Object.fromEntries(db.products.map((p) => [p.id, p]));
  const vm = Object.fromEntries(db.variants.map((v) => [v.id, v]));
  const vname = (id) => { const v = vm[id]; return v ? `${pm[v.product_id]?.name || ''} ${v.name}` : 'item'; };
  const money = (n) => fmtMoney(n, cur);
  const out = [];
  if (types.includes('transfers')) out.push(...transferNotices(db.transfers, me, locName, (id) => shopMap[id]?.kind === 'warehouse').map((n) => ({ ...n, type: 'transfers' })));
  const dt = depositTodo({ me, sales: db.sales, expenses: db.expenses, deposits: db.deposits, today, payments: db.payments || [] });
  if (types.includes('deposits')) {
    // One text for "deposits to check" instead of one per deposit.
    const rev = dt.review;
    const rest = depositNotices({ ...dt, review: [] }, locName, money);
    if (rev.length) out.push({ type: 'deposits', key: `deprev:${hash(rev.map((d) => `${d.id}${(d.history || []).length}`).sort().join())}`, title: `${rev.length} deposit${rev.length === 1 ? '' : 's'} to check`, body: [...new Set(rev.map((d) => locName(d.shop_id)))].join(', ') });
    out.push(...rest.map((n) => ({ ...n, type: 'deposits' })));
  }
  if (types.includes('counts')) out.push(...countNotices(db.counts, me, locName).map((n) => ({ ...n, type: 'counts' })));
  const locations = db.shops.filter((s) => s.active !== false);
  out.push(...stockNotices({ me, lv, variants: db.variants, locations, batches: db.batches, today, vname, locName, types }));
  if (types.includes('digest') && hhmm(now) >= settings.digest_at) {
    const waiting = dt.review.length + db.counts.filter((c) => c.status === 'submitted').length;
    out.push(digest({ db, me, today, locName, cur, waiting: me.role === 'owner' || me.role === 'accounts' ? waiting : 0 }));
  }
  return out;
}

/** Turns notices into one text (merged when there are several). WhatsApp template values can't hold new lines. */
export function compose(list, company = 'Capital O2') {
  const t = list.length === 1
    ? `${company}: ${list[0].title}. ${list[0].body}`
    : `${company}: ${list.length} alerts. ${list.map((n, i) => `${i + 1}) ${n.title}`).join(' ')} Open the app for details.`;
  return plain(t);
}

/** Keeps texts in the basic SMS alphabet (a ₵ or a long dash makes every SMS part cost double). */
export const plain = (t) => t.replace(/GH₵/g, 'GHS').replace(/₵/g, 'GHS').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/×/g, 'x')
  .replace(/·/g, '-').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();

/**
 * New messages to send now. `sent` is the messages table: a key already in someone's messages
 * (for that channel) is never sent again. The first run for a person only records what is already
 * there ("baseline"), so turning alerts on does not send a flood of old news.
 * Returns rows: { id, staff_id, channel, to, text, keys, status: 'queued'|'baseline', created_at }.
 */
export function buildMessages({ db, now, cur = 'GHS', makeId }) {
  const settings = { ...DEFAULT_ALERT_SETTINGS, ...(db.settings?.[0]?.alerts || {}) };
  const channels = Object.keys(CHANNELS).filter((c) => settings[`${c}_on`]);
  if (!channels.length || inQuiet(now, settings.quiet_from, settings.quiet_to)) return [];
  const month = now.slice(0, 7);
  let used = db.messages.filter((m) => m.channel === 'sms' && m.status !== 'baseline' && (m.created_at || '').startsWith(month)).length;
  const lv = levels(db.moves);
  const rows = [];
  for (const me of db.staff) {
    if (me.active === false) continue;
    const pref = alertsOf(me);
    const to = intlPhone(me.phone);
    if (!to || !pref.types.length) continue;
    const list = noticesFor({ db, me, now, lv, cur });
    for (const ch of channels) {
      if (!pref[ch]) continue;
      const mineSent = db.messages.filter((m) => m.staff_id === me.id && m.channel === ch);
      const seen = new Set(mineSent.flatMap((m) => m.keys || []));
      const fresh = list.filter((n) => !seen.has(n.key));
      if (!fresh.length) continue;
      const first = mineSent.length === 0;
      const isLimit = ch === 'sms' && !first && used >= settings.monthly_limit;
      if (!first && !isLimit && ch === 'sms') used += 1;
      rows.push({ id: makeId(), staff_id: me.id, channel: ch, to, keys: fresh.map((n) => n.key), types: [...new Set(fresh.map((n) => n.type))],
        text: compose(fresh), status: first ? 'baseline' : isLimit ? 'limit' : 'queued', created_at: now });
    }
  }
  // Customers: birthday greetings (after 9am) and overdue-debt reminders (every N days), once each.
  const year = now.slice(0, 4);
  const seenC = new Set(db.messages.filter((m) => m.customer_id).flatMap((m) => m.keys || []));
  const day = now.slice(0, 10);
  const customers = (db.customers || []).filter((c) => c.active !== false && intlPhone(c.phone));
  const custMsg = (c, key, text, type) => {
    if (seenC.has(key)) return;
    if (used >= settings.monthly_limit) return;
    used += 1;
    rows.push({ id: makeId(), staff_id: null, customer_id: c.id, channel: 'sms', to: intlPhone(c.phone), keys: [key], types: [type], text: plain(text), status: 'queued', created_at: now });
  };
  if (settings.sms_on && settings.birthday_on && hhmm(now) >= '09:00') {
    for (const c of customers) if (c.marketing_ok && birthdayOn(c, day)) custMsg(c, `bday:${year}:${c.id}`, settings.birthday_text.replaceAll('{name}', c.name.split(' ')[0]), 'birthday');
  }
  if (settings.sms_on && settings.reminder_on) {
    const every = Math.max(1, Number(settings.reminder_every) || 7);
    const period = Math.floor(Date.parse(`${day}T00:00:00Z`) / 864e5 / every);
    for (const d of debtors({ customers, sales: db.sales, payments: db.payments || [], today: day, defaults: { ...DEFAULT_CREDIT, ...(db.settings?.[0]?.credit || {}) } })) {
      if (d.overdue <= 0) continue;
      custMsg(d.customer, `debt:${d.customer.id}:${period}`, `Dear ${d.customer.name.split(' ')[0]}, your Capital O2 account shows ${fmtMoney(d.owed, cur)} outstanding (${fmtMoney(d.overdue, cur)} overdue). Kindly pay at any of our shops or by MoMo. Thank you.`, 'reminder');
    }
  }
  return rows;
}
