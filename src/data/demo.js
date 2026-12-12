// Demo backend: a pretend server kept in this browser, filled with sample shops, staff, herbal products
// and two months of sales — so every screen has something real-looking to show.
import { idbStorage } from '../lib/idbStorage';
import { ymd, addDays } from '../lib/dates';
import { cleanPhone } from '../lib/format';
import { TABLES } from './tables';
import { buildMessages } from '../lib/messages';
import { VIDEO } from '../config';
// Video mode only: the real shops, products and prices (a local copy, never committed).
const REAL = VIDEO ? Object.values(import.meta.glob('./video-catalog.json', { eager: true, import: 'default' }))[0] || null : null;

const KEY = 'o2stock-demoserver';
export const DEMO_PIN = '1234';
let db = null;
let rnd = 11;
const rand = () => { rnd = (rnd * 16807) % 2147483647; return (rnd - 1) / 2147483646; };
const pick = (a) => a[Math.floor(rand() * a.length)];
const between = (a, b) => a + Math.round(rand() * (b - a));
let n = 0;
const id = (p) => `${p}-${(++n).toString(36)}`;

export const DEMO_USERS = [
  { id: 'u-owner', name: 'Kwabena Owusu', phone: '0200000001', role: 'owner', shop_id: null },
  { id: 'u-acc', name: 'Esi Quaye', phone: '0200000009', role: 'accounts', shop_id: null },
  { id: 'u-wh', name: 'Abena Sarpong', phone: '0200000002', role: 'warehouse', shop_id: 'L-wh' },
  { id: 'u-m1', name: 'Yaw Mensah', phone: '0200000003', role: 'manager', shop_id: 'L-osu' },
  { id: 'u-a1', name: 'Efua Addo', phone: '0200000004', role: 'attendant', shop_id: 'L-osu' },
  { id: 'u-m2', name: 'Kojo Asante', phone: '0200000005', role: 'manager', shop_id: 'L-mad' },
  { id: 'u-a2', name: 'Akua Boateng', phone: '0200000006', role: 'attendant', shop_id: 'L-mad' },
  { id: 'u-m3', name: 'Ama Darko', phone: '0200000007', role: 'manager', shop_id: 'L-ksi' },
  { id: 'u-a3', name: 'Kwesi Appiah', phone: '0200000008', role: 'attendant', shop_id: 'L-ksi' },
];

const PRODUCTS = [
  ['Moringa Capsules', 'Supplements', 'bottle', [['60 caps', 45, 12], ['120 caps', 80, 8]]],
  ['Black Seed Oil', 'Oils', 'bottle', [['100 ml', 55, 10], ['250 ml', 120, 6]]],
  ['Herbal Bitters', 'Herbal mixtures', 'bottle', [['500 ml', 35, 15], ['1 litre', 60, 10]]],
  ['Prekese Syrup', 'Herbal mixtures', 'bottle', [['250 ml', 30, 12]]],
  ['Ginger & Turmeric Tea', 'Teas', 'box', [['20 bags', 25, 15]]],
  ['Detox Tea', 'Teas', 'box', [['30 bags', 40, 10]]],
  ['Raw Shea Butter', 'Skin care', 'tub', [['250 g', 20, 15], ['500 g', 35, 10]]],
  ['Neem Soap', 'Skin care', 'bar', [['Single bar', 12, 24]]],
  ['Aloe Vera Gel', 'Skin care', 'tube', [['150 ml', 38, 10]]],
  ['Pure Honey', 'Foods', 'jar', [['500 g', 50, 12], ['1 kg', 90, 8]]],
  ['Garlic Capsules', 'Supplements', 'bottle', [['90 caps', 65, 8]]],
  ['Cocoa Butter Lotion', 'Skin care', 'bottle', [['400 ml', 42, 10]]],
];

function seed() {
  rnd = 11; n = 0;
  const t0 = new Date();
  const iso = (d) => new Date(d).toISOString();
  const td = ymd(t0);
  const out = Object.fromEntries(TABLES.map((t) => [t, []]));
  out.settings.push({ id: 'settings', company: 'Capital O2 Natural Health Ltd', currency: 'GH₵', expiry_warn_days: 90, updated_at: iso(t0) });
  out.shops.push(
    { id: 'L-wh', name: 'Main Warehouse', kind: 'warehouse', area: 'Kaneshie, Accra', phone: '0302000001', active: true },
    { id: 'L-osu', name: 'Osu Shop', kind: 'shop', area: 'Oxford St, Osu', phone: '0302000002', active: true },
    { id: 'L-mad', name: 'Madina Shop', kind: 'shop', area: 'Madina Market', phone: '0302000003', active: true },
    { id: 'L-ksi', name: 'Kumasi Adum Shop', kind: 'shop', area: 'Adum, Kumasi', phone: '0322000004', active: true },
  );
  if (REAL) {
    // The four demo locations take real names; the other real shops are added with no history yet.
    const nm = (x) => String(x || '').replace(/\s+/g, ' ').trim();
    const real = REAL.shops.filter((x) => x.active !== false);
    const as = { 'L-wh': 'Warehouse HQ', 'L-osu': 'Head Office Shop', 'L-mad': 'Madina Shop', 'L-ksi': 'Kumasi Mbrom Shop' };
    for (const sh of out.shops) { const r = real.find((x) => nm(x.name) === as[sh.id]); sh.name = as[sh.id]; sh.area = nm(r?.area) || (sh.id === 'L-wh' ? 'Accra' : sh.area); }
    for (const r of real) if (!Object.values(as).includes(nm(r.name))) out.shops.push({ id: r.id, name: nm(r.name), kind: r.kind, area: nm(r.area), phone: '', active: true });
  }
  for (const u of DEMO_USERS) out.staff.push({ ...u, active: true, created_at: iso(t0), ...(VIDEO && u.id === 'u-a1' ? { pin_temp: true } : {}) });

  if (REAL) for (const p of REAL.products.filter((x) => x.active !== false)) {
    out.products.push({ id: p.id, name: p.name.replace(/\s+/g, ' ').trim(), category: (p.category || '').trim(), unit: p.unit || 'bottle', active: true });
    for (const v of REAL.variants.filter((x) => x.product_id === p.id && x.active !== false)) {
      const level = Number(v.reorder_level) || 0;
      out.variants.push({ id: v.id, product_id: p.id, name: v.name, sku: v.sku || '', barcode: '', price: Number(v.price), packs: v.packs || [], reorder_level: level, reorder_qty: Number(v.reorder_qty) || level * 2,
        reorder: { 'L-wh': { level: Math.max(level, 6) * 6, qty: (v.packs?.[0]?.units || 12) * 6 } }, active: true });
    }
  }
  else for (const [name, category, unit, sizes] of PRODUCTS) {
    const pid = id('p');
    out.products.push({ id: pid, name, category, unit, active: true });
    for (const [size, price, level] of sizes) {
      const per = unit === 'bar' ? 48 : 24;
      out.variants.push({
        id: id('v'), product_id: pid, name: size, sku: `${name.split(' ').map((w) => w[0]).join('')}-${size.replace(/\D/g, '') || '1'}`.toUpperCase(),
        barcode: '', price, packs: [{ name: 'Carton', units: per, price: Math.round(price * per * 0.9) }], reorder_level: level, reorder_qty: level * 2,
        reorder: { 'L-wh': { level: level * 6, qty: per * 6 } }, active: true,
      });
    }
  }
  const shops = ['L-osu', 'L-mad', 'L-ksi'];
  const start = addDays(td, -62);
  const mv = (day, loc, v, b, qty, kind, ref = null, by = 'u-wh') => out.moves.push({ id: id('m'), at: iso(new Date(`${day}T08:00:00`)), day, location_id: loc, variant_id: v, batch_id: b, qty, kind, ref_id: ref, by });
  // Stock held in the demo while seeding, so sales never go below zero.
  const have = {};
  const add = (loc, v, b, q) => { const k = `${loc}|${v}`; (have[k] ||= []).push({ b, q }); };
  const take = (loc, v, q) => {
    const list = have[`${loc}|${v}`] || [];
    const res = [];
    for (const x of list) { if (q <= 0) break; const t = Math.min(x.q, q); if (t > 0) { res.push({ b: x.b, q: t }); x.q -= t; q -= t; } }
    return res;
  };
  const b2s = {};
  for (const v of out.variants) {
    // Two deliveries: one older batch (some expiring soon), one fresh 20 days ago.
    const b1 = { id: id('b'), variant_id: v.id, code: `B${between(1000, 9999)}`, expiry: addDays(td, between(10, 120)) };
    const b2 = { id: id('b'), variant_id: v.id, code: `B${between(1000, 9999)}`, expiry: addDays(td, between(250, 700)) };
    out.batches.push(b1, b2);
    const per = v.packs[0]?.units || 12;
    const q1 = per * between(9, 14);
    mv(start, 'L-wh', v.id, b1.id, q1, 'receive', null);
    add('L-wh', v.id, b1.id, q1);
    b2s[v.id] = { b: b2.id, q: per * between(5, 9) };
  }
  // Each shop gets a delivery on day 1 and a top-up every 10 days (one transfer per shop per trip).
  const mgr = { 'L-osu': 'u-m1', 'L-mad': 'u-m2', 'L-ksi': 'u-m3' };
  const at = (d, h) => iso(new Date(`${d}T${h}:00`));
  for (let d = start, trip = 0; d <= addDays(td, -4); d = addDays(d, 10), trip++) {
    if (d >= addDays(td, -20) && !b2s.done) {
      for (const v of out.variants) { const x = b2s[v.id]; mv(addDays(td, -20), 'L-wh', v.id, x.b, x.q, 'receive', null); add('L-wh', v.id, x.b, x.q); }
      b2s.done = true;
    }
    for (const s of shops) {
      const tid = id('t');
      const lines = [];
      for (const v of out.variants) {
        if (trip > 0 && rand() < 0.45) continue; // top-ups only carry some items
        const lv0 = Math.max(v.reorder_level, 6); const got = take('L-wh', v.id, between(lv0 * 2, lv0 * 3));
        const qty = got.reduce((a2, x) => a2 + x.q, 0);
        if (!qty) continue;
        const short = rand() < 0.02 ? 1 : 0;
        lines.push({ variant_id: v.id, qty, received: qty - short, batches: got.map((x) => ({ batch_id: x.b, qty: x.q })) });
        for (const x of got) mv(d, 'L-wh', v.id, x.b, -x.q, 'transfer_out', tid);
        let left = qty - short;
        for (const x of got) { const q = Math.min(x.q, left); if (q > 0) { mv(d, s, v.id, x.b, q, 'transfer_in', tid, mgr[s]); add(s, v.id, x.b, q); } left -= q; }
      }
      const short = lines.some((l) => l.received !== l.qty);
      out.transfers.push({ id: tid, from_id: 'L-wh', to_id: s, status: 'received', created_at: at(d, '07:00'), sent_by: 'u-wh', sent_at: at(d, '07:30'), received_by: mgr[s], received_at: at(d, '12:00'), lines, short, short_resolved: short, short_note: short ? 'Checked — broken in transport, written off.' : undefined, receive_note: short ? 'One item damaged on arrival.' : '' });
    }
  }
  if (!b2s.done) for (const v of out.variants) { const x = b2s[v.id]; mv(addDays(td, -20), 'L-wh', v.id, x.b, x.q, 'receive', null); add('L-wh', v.id, x.b, x.q); }
  // Customers: a few key accounts (pharmacies, a clinic) and regulars who agreed to texts.
  const CUST = [
    ['Good Health Pharmacy', '0244112233', 'Osu', 'key', { group: 'pharmacy', price_off: 10, credit_limit: 3000, terms_days: 30 }],
    ['Ridge Family Clinic', '0207665544', 'Ridge', 'key', { group: 'clinic', price_off: 8, credit_limit: 5000, terms_days: 45 }],
    ['Asante Herbal Stores', '0548889900', 'Kumasi', 'key', { group: 'reseller', price_off: 12, credit_limit: 4000, terms_days: 30 }],
    ['Akosua Boateng', '0241230001', 'Madina', 'regular', { gender: 'female', birthday: `1988-${td.slice(5)}`, health: ['Blood pressure', 'Weight'], heard: 'Radio' }],
    ['Kwame Appiah', '0551230002', 'Adenta', 'regular', { gender: 'male', birthday: '1979-03-14', health: ['Diabetes / sugar'], heard: 'Friend or family' }],
    ['Efua Owusu', '0201230003', 'Osu', 'regular', { gender: 'female', birthday: '1992-07-02', heard: 'Facebook' }],
    ['Yaa Asantewaa', '0261230004', 'Kumasi', 'regular', { gender: 'female', birthday: '1965-12-28', health: ['Joints & pain'], heard: 'Health talk / outreach' }],
    ['Kofi Mensah', '0571230005', 'Madina', 'regular', { gender: 'male', heard: 'Walk-in / saw the shop', credit_limit: 300 }],
    ['Abena Darko', '0241230006', 'Labadi', 'regular', { gender: 'female', birthday: '1990-11-19', health: ['Skin & hair'], heard: 'Instagram / TikTok' }],
    ['Nana Yeboah', '0201230007', 'Kumasi', 'regular', { gender: 'male', heard: 'TV' }],
    ['Ama Serwaa', '0551230008', 'Madina', 'regular', { gender: 'female', health: ['Women’s health'], heard: 'WhatsApp' }],
    ['Joseph Tetteh', '0241230009', 'Osu', 'regular', { gender: 'male', heard: 'Doctor / pharmacy', credit_limit: 500 }],
  ];
  const custs = CUST.map(([name, phone, area, type, x], i) => {
    const c = { id: `C-${i + 1}`, name, phone, area, type, marketing_ok: i % 4 !== 2, health_ok: !!x.health, active: true, created_at: iso(new Date(`${addDays(td, -80 + i)}T10:00:00`)), created_by: 'u-m1', ...x };
    out.customers.push(c);
    return c;
  });
  const shopCust = { 'L-osu': ['C-1', 'C-2', 'C-6', 'C-9', 'C-12'], 'L-mad': ['C-4', 'C-5', 'C-8', 'C-11', 'C-2'], 'L-ksi': ['C-3', 'C-7', 'C-10'] };
  const keyOf = Object.fromEntries(custs.map((c) => [c.id, c]));
  // Sales: busier on Fridays/Saturdays, Osu busiest.
  const weight = { 'L-osu': 1.3, 'L-mad': 1, 'L-ksi': 0.8 };
  const users = { 'L-osu': ['u-a1', 'u-m1'], 'L-mad': ['u-a2', 'u-m2'], 'L-ksi': ['u-a3', 'u-m3'] };
  for (let d = start; d <= td; d = addDays(d, 1)) {
    const dow = new Date(`${d}T12:00:00`).getDay();
    if (dow === 0) continue; // closed on Sundays
    for (const s of shops) {
      const count = Math.round(between(4, 9) * weight[s] * (dow >= 5 ? 1.4 : 1) * (d === td ? 0.5 : 1));
      for (let i = 0; i < count; i++) {
        const lines = [];
        for (let k = 0, kk = rand() < 0.3 ? 2 : 1; k < kk; k++) {
          const v = pick(out.variants);
          if (lines.some((l) => l.variant_id === v.id)) continue;
          const c = rand() < 0.75 ? 1 : between(2, 3);
          const got = take(s, v.id, c);
          const units = got.reduce((a, x) => a + x.q, 0);
          if (!units) continue;
          lines.push({ variant_id: v.id, pack: null, count: units, price: v.price, units, got });
        }
        if (!lines.length) continue;
        const subtotal = lines.reduce((a, l) => a + l.count * l.price, 0);
        const r = rand();
        const cid = r >= 0.92 || rand() < 0.3 ? pick(shopCust[s]) : null;
        const kd = cid && keyOf[cid].price_off ? Math.round(subtotal * keyOf[cid].price_off) / 100 : 0;
        const discount = !kd && rand() < 0.12 ? Math.round(subtotal * 0.05) : 0;
        const total = Math.round((subtotal - discount - kd) * 100) / 100;
        const pay = r < 0.5 ? { cash: total, momo: 0, credit: 0 } : r < 0.92 ? { cash: 0, momo: total, credit: 0 } : { cash: 0, momo: 0, credit: total };
        const sid = id('s');
        const at = new Date(`${d}T${String(between(8, 18)).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}:00`);
        const by = pick(users[s]);
        out.sales.push({ id: sid, at: iso(at), day: d, shop_id: s, by, mode: 'quick', lines: lines.map(({ got: _g, ...l }) => l), subtotal, discount: discount + kd, ...(kd ? { key_discount: kd } : {}), total, pay, customer_id: cid, voided: false, note: '' });
        for (const l of lines) for (const x of l.got) out.moves.push({ id: id('m'), at: iso(at), day: d, location_id: s, variant_id: l.variant_id, batch_id: x.b, qty: -x.q, kind: 'sale', ref_id: sid, by });
      }
      if (rand() < 0.35) out.expenses.push({ id: id('e'), day: d, shop_id: s, category: pick(['Transport', 'Electricity', 'Water', 'Cleaning', 'Food', 'Airtime / data']), amount: between(10, 80), note: '', at: iso(new Date(`${d}T17:00:00`)), by: users[s][1], voided: false });
    }
  }
  // Daily sales returns: older days banked and verified, the last two waiting for a check,
  // one Madina day queried, and Osu's yesterday not yet deposited.
  // Repayments: most credit older than 3 weeks is paid back (some only in part); a few are overdue.
  for (const c of custs) {
    const credit = out.sales.filter((x) => x.customer_id === c.id && x.pay.credit > 0 && x.day < addDays(td, -21));
    const owed = credit.reduce((a2, x) => a2 + x.pay.credit, 0);
    if (!owed || c.id === 'C-8') continue; // Kofi Mensah never paid: overdue
    const part = c.type === 'key' ? 1 : 0.6;
    const amt = Math.round(owed * part * 100) / 100;
    const shopId = credit[credit.length - 1].shop_id;
    const day = addDays(credit[credit.length - 1].day, between(3, 10));
    if (day >= td) continue;
    out.payments.push({ id: id('p'), customer_id: c.id, shop_id: shopId, amount: amt, method: rand() < 0.5 ? 'cash' : 'momo', note: '', day, at: at(day, '11:00'), by: mgr[shopId], voided: false });
  }
  const acc = 'u-acc';
  for (const s of shops) {
    for (let d = start; d < td; d = addDays(d, 1)) {
      if (s === 'L-osu' && d === addDays(td, -1)) continue;
      const daySales = out.sales.filter((x) => x.shop_id === s && x.day === d);
      if (!daySales.length && !out.payments.some((p) => p.shop_id === s && p.day === d)) continue;
      const rep = out.payments.filter((p) => p.shop_id === s && p.day === d);
      const cash = Math.round((daySales.reduce((a2, x) => a2 + x.pay.cash, 0) + rep.filter((p) => p.method === 'cash').reduce((a2, p) => a2 + p.amount, 0) - out.expenses.filter((e) => e.shop_id === s && e.day === d).reduce((a2, e) => a2 + e.amount, 0)) * 100) / 100;
      const momo = Math.round((daySales.reduce((a2, x) => a2 + x.pay.momo, 0) + rep.filter((p) => p.method === 'momo').reduce((a2, p) => a2 + p.amount, 0)) * 100) / 100;
      const recent = d >= addDays(td, -2);
      const queried = s === 'L-mad' && d === addDays(td, -3);
      const paidOn = addDays(d, 1);
      const mk = (method, amount, ref, account) => {
        const photo = `demo-rcpt~${method}~${ref}~${amount}~${paidOn}~${s}`;
        const status = queried && method === 'bank' ? 'queried' : recent ? 'submitted' : 'verified';
        const note = status === 'queried' ? 'Slip shows GH₵ 20 less than the cash sales for this day. Please explain or send the second slip.' : '';
        out.deposits.push({
          id: id('d'), shop_id: s, day: d, method, amount, account, ref, paid_on: paidOn, photos: [photo], note: '', status, voided: false,
          submitted_by: mgr[s], submitted_at: at(paidOn, '10:20'),
          ...(status !== 'submitted' ? { reviewed_by: acc, reviewed_at: at(paidOn, '15:05'), review_note: note } : {}),
          history: [{ at: at(paidOn, '10:20'), by: mgr[s], action: 'submitted', note: '' }, ...(status !== 'submitted' ? [{ at: at(paidOn, '15:05'), by: acc, action: status, note }] : [])],
        });
      };
      if (cash > 0) mk('bank', queried ? cash - 20 : cash, `TLR${between(100000, 999999)}`, 'GCB Bank · Capital O2 Natural Health Ltd');
      if (momo > 0) mk('momo', momo, `${between(10000000000, 99999999999)}`, 'MTN MoMo Merchant · Capital O2');
    }
  }
  // A return of damaged / expiring goods from Osu, received into the warehouse hold stock; a shop-to-shop request from Kumasi to Madina.
  const tRet = id('t');
  const retLines = [];
  for (const [vi, why] of [[2, 'damaged'], [9, 'near_expiry']]) {
    const v = out.variants[vi];
    const got = take('L-osu', v.id, 3);
    if (!got.length) continue;
    retLines.push({ variant_id: v.id, qty: got.reduce((a2, x) => a2 + x.q, 0), received: got.reduce((a2, x) => a2 + x.q, 0), reason: why, batches: got.map((x) => ({ batch_id: x.b, qty: x.q })) });
    for (const x of got) { mv(addDays(td, -4), 'L-osu', v.id, x.b, -x.q, 'transfer_out', tRet); mv(addDays(td, -3), 'L-wh#hold', v.id, x.b, x.q, 'transfer_in', tRet); }
  }
  out.transfers.push({ id: tRet, kind: 'return', from_id: 'L-osu', to_id: 'L-wh', status: 'received', created_at: at(addDays(td, -4), '16:00'), sent_by: 'u-m1', sent_at: at(addDays(td, -4), '16:05'), note: 'Customer returns + dented tins', lines: retLines, received_by: 'u-wh', received_at: at(addDays(td, -3), '10:20'), short: false });
  out.transfers.push({ id: id('t'), kind: 'shop', from_id: 'L-mad', to_id: 'L-ksi', status: 'requested', created_at: at(td, '09:10'), requested_by: 'u-m3', requested_at: at(td, '09:10'), request_note: 'Customer waiting — can you spare these?', lines: [],
    request_lines: [{ variant_id: out.variants[0].id, qty: 6 }, { variant_id: out.variants[4].id, qty: 4 }] });
  // Stock checks: an old approved count at Kumasi, a count from Madina and a write-off from the warehouse waiting for approval.
  const level = (loc, v) => out.moves.filter((m) => m.location_id === loc && m.variant_id === v).reduce((a2, m) => a2 + m.qty, 0);
  const vs = out.variants;
  const cOld = id('c');
  const oldDay = addDays(td, -14);
  out.counts.push({ id: cOld, kind: 'count', location_id: 'L-ksi', status: 'approved', started_by: 'u-m3', submitted_by: 'u-m3', submitted_at: at(oldDay, '19:10'), decided_by: 'u-owner', decided_at: at(addDays(oldDay, 1), '09:00'), decide_note: 'OK — shortage recovered from staff.', note: 'Monthly count after closing',
    lines: vs.slice(0, 8).map((v, i) => ({ variant_id: v.id, expected: 20, counted: i === 2 ? 18 : 20 })) });
  const osuCount = vs.slice(0, 10).map((v, i) => { const e = level('L-mad', v.id); return { variant_id: v.id, expected: e, counted: i === 1 ? e - 2 : i === 4 ? e - 1 : i === 7 ? e + 1 : e }; });
  out.counts.push({ id: id('c'), kind: 'count', location_id: 'L-mad', status: 'submitted', started_by: 'u-m2', started_at: at(addDays(td, -1), '18:40'), submitted_by: 'u-m2', submitted_at: at(addDays(td, -1), '19:25'), note: 'Counted after closing', lines: osuCount });
  // Opening stock counts: Madina and Kumasi did theirs when they started; Osu has not yet (shows the first-sign-in count).
  // Kumasi also reported one shelf price that differs, waiting for the owner.
  const opDay = addDays(td, -58);
  for (const [loc, who] of [['L-mad', 'u-a2'], ['L-ksi', 'u-m3']]) {
    const oid = id('c');
    out.counts.push({ id: oid, kind: 'opening', location_id: loc, status: 'approved', started_by: who, started_at: at(opDay, '07:10'), submitted_by: who, submitted_at: at(opDay, '08:05'), decided_at: at(opDay, '08:05'), decide_note: 'Opening stock — set from the count',
      lines: vs.map((v) => ({ variant_id: v.id, counted: 0, expected: 0, expiry: null, price_ok: true, shelf_price: null })) });
    if (loc === 'L-ksi') out.counts.push({ id: id('c'), kind: 'price', location_id: loc, ref_id: oid, status: 'submitted', submitted_by: who, submitted_at: at(td, '07:50'), lines: [{ variant_id: vs[3].id, app_price: vs[3].price, shelf_price: vs[3].price + 5 }] });
  }
  const wv = vs[6];
  const wb = out.batches.find((b) => b.variant_id === wv.id);
  out.counts.push({ id: id('c'), kind: 'writeoff', location_id: 'L-wh', status: 'submitted', submitted_by: 'u-wh', submitted_at: at(td, '09:05'), note: 'Carton crushed by forklift', photos: [], lines: [{ variant_id: wv.id, batch_id: wb.id, qty: 3, reason: 'damaged' }] });
  // Leave the latest short delivery open so the owner has one to look into.
  const lastShort = [...out.transfers].reverse().find((t) => t.short);
  if (lastShort) { lastShort.short_resolved = false; delete lastShort.short_note; }
  // Waiting right now: a delivery on its way to Osu (manager must confirm) and a stock request from Madina.
  const tOsu = id('t');
  const osuLines = [];
  for (const v of out.variants.slice(0, 5)) {
    const got = take('L-wh', v.id, v.packs[0]?.units || 12);
    const qty = got.reduce((a2, x) => a2 + x.q, 0);
    if (!qty) continue;
    osuLines.push({ variant_id: v.id, qty, received: null, batches: got.map((x) => ({ batch_id: x.b, qty: x.q })) });
    for (const x of got) mv(td, 'L-wh', v.id, x.b, -x.q, 'transfer_out', tOsu);
  }
  out.transfers.push({ id: tOsu, from_id: 'L-wh', to_id: 'L-osu', status: 'sent', created_at: at(td, '07:00'), sent_by: 'u-wh', sent_at: at(td, '07:40'), note: 'Driver: Kofi, GT-4521-24', lines: osuLines });
  out.transfers.push({ id: id('t'), from_id: 'L-wh', to_id: 'L-mad', status: 'requested', created_at: at(td, '08:15'), requested_by: 'u-m2', requested_at: at(td, '08:15'), request_note: 'Running low before the weekend', lines: [],
    request_lines: out.variants.filter((_, i) => i % 4 === 1).map((v) => ({ variant_id: v.id, qty: v.reorder_qty })) });
  // Turn texts on for the demo: everything already waiting becomes the starting point, then a few sample texts.
  out.settings[0].alerts = { sms_on: true, whatsapp_on: true, quiet_from: '21:00', quiet_to: '07:00', digest_at: '19:00', monthly_limit: 1500, sender: 'CapitalO2', birthday_on: true, reminder_on: true, reminder_every: 7 };
  out.settings[0].loyalty = { on: true, per: 10, value: 0.1, min_redeem: 50 };
  out.settings[0].credit = { limit: 1000, terms_days: 30 };
  out.staff.find((s) => s.id === 'u-m1').alerts = { sms: true, whatsapp: true, types: ['transfers', 'deposits', 'counts', 'stock', 'expiry'] };
  const baseNow = at(td, '07:30');
  out.messages.push(...buildMessages({ db: { ...out, messages: [] }, now: baseNow, makeId: () => id('msg') }));
  const sample = (sid, ch, text, when2, types) => out.messages.push({ id: id('msg'), staff_id: sid, channel: ch, to: `233${out.staff.find((s) => s.id === sid).phone.slice(1)}`, text, keys: [], types, status: 'simulated', created_at: when2 });
  sample('u-owner', 'sms', 'Capital O2: Today\'s sales GHS 3,412.00. Osu Shop GHS 1,302.00, Madina Shop GHS 1,155.00, Kumasi Adum Shop GHS 955.00. Cash GHS 1,980.00, MoMo GHS 1,210.00. 3 waiting for you in the app.', at(addDays(td, -1), '19:00'), ['digest']);
  sample('u-m1', 'whatsapp', 'Capital O2: Stock on the way. TR-1209 from Main Warehouse - 6 items. Count and confirm when it arrives.', at(addDays(td, -1), '08:10'), ['transfers']);
  sample('u-wh', 'sms', 'Capital O2: Main Warehouse: 2 low. Prekese Syrup 250 ml (38, order 120); Detox Tea 30 bags (41, order 96)', at(addDays(td, -2), '11:20'), ['stock']);
  const stamp = iso(t0);
  for (const t of TABLES) out[t] = out[t].map((r) => ({ updated_at: stamp, ...r, server_ts: 1 }));
  return { tables: out, clock: 1, current: null };
}

async function load() {
  if (db) return db;
  try { const raw = await idbStorage.getItem(KEY); if (raw) db = JSON.parse(raw); } catch { /* reseed */ }
  if (!db || db.v !== 10) db = { v: 10, ...seed() };
  return db;
}
// What the real server does every few minutes: work out new texts. The demo never sends them.
function runAlerts() {
  const t = db.tables;
  const rows = buildMessages({ db: t, now: new Date().toISOString(), makeId: () => `msg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` });
  for (const m of t.messages) if (m.status === 'queued') { m.status = 'simulated'; m.server_ts = ++db.clock; }
  for (const r of rows) t.messages.push({ ...r, status: r.status === 'queued' ? 'simulated' : r.status, server_ts: ++db.clock, updated_at: r.created_at });
}
const save = () => idbStorage.setItem(KEY, JSON.stringify(db));
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const offline = () => { if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('Failed to fetch'); };

export const demo = {
  async signIn(phone, pin) {
    offline();
    await load(); await wait();
    const u = db.tables.staff.find((s) => cleanPhone(s.phone) === cleanPhone(phone) && s.active);
    if (!u || String(pin) !== String(u.pin || DEMO_PIN)) throw new Error('Invalid login credentials');
    db.current = u.id; await save();
    return { userId: u.id, phone: u.phone };
  },
  async signOut() { await load(); db.current = null; await save(); },
  async push(op) {
    offline();
    await load();
    if (op.t !== 'put') return;
    const list = db.tables[op.table];
    const row = { ...op.row, server_ts: ++db.clock };
    const i = list.findIndex((r) => r.id === row.id);
    if (i >= 0) list[i] = { ...list[i], ...row }; else list.push(row);
    db.dirty = true;
    await save();
  },
  async pull(cursor) {
    offline();
    await load(); await wait(60);
    if (db.dirty) { runAlerts(); db.dirty = false; await save(); }
    const since = cursor || 0;
    const rows = Object.fromEntries(TABLES.map((t) => [t, db.tables[t].filter((r) => r.server_ts > since)]));
    return { rows, cursor: db.clock };
  },
  async pushFile(fid, data) {
    offline();
    await idbStorage.setItem(`o2stock-demofile:${fid}`, data);
  },
  async getFile(fid) {
    if (String(fid).startsWith('demo-rcpt~')) return receiptImage(fid);
    return idbStorage.getItem(`o2stock-demofile:${fid}`);
  },
  async ownerExists() { return true; },
  async setPin() { return { ok: true }; },
  async changeMyPin(pin) {
    await load();
    const u = db.tables.staff.find((s) => s.id === db.current);
    if (u) { if (VIDEO) u.pin = String(pin); u.pin_temp = false; u.server_ts = ++db.clock; await save(); }
  },
  // Tests can preview Super Admin switches by saving JSON under o2stock-demo-device (e.g. {"features":{"reports":false}}).
  async checkin() { let x = {}; try { x = JSON.parse(localStorage.getItem('o2stock-demo-device') || '{}'); } catch { /* none */ } return { status: 'approved', allowed: true, features: {}, commands: {}, ...x }; },
  async ack() {},
  async latestRelease() { return null; },
  async forgotPin() { if (VIDEO) return { message: 'We sent a 6-digit code to your phone.' }; throw new Error('In the demo every PIN is 1234.'); },
  async resetPin(phone, code, pin) {
    if (!VIDEO) return;
    await load();
    const u = db.tables.staff.find((s) => cleanPhone(s.phone) === cleanPhone(phone));
    if (u) { u.pin = String(pin); u.server_ts = ++db.clock; await save(); }
  },
  async reset() { db = { v: 10, ...seed() }; await save(); },
};

/** A drawn bank slip / MoMo screenshot for the sample deposits (the demo has no real photos). */
function receiptImage(fid) {
  const [, method, ref, amount, date, shop] = fid.split('~');
  const amt = `GH₵ ${Number(amount).toLocaleString('en-GH', { minimumFractionDigits: 2 })}`;
  const name = { 'L-osu': 'Osu Shop', 'L-mad': 'Madina Shop', 'L-ksi': 'Kumasi Adum Shop' }[shop] || '';
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const T = (x, y, size, text, o = '') => `<text x="${x}" y="${y}" font-family="Arial" font-size="${size}" ${o}>${esc(text)}</text>`;
  const svg = method === 'momo'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960"><rect width="540" height="960" fill="#ffcc00"/><rect x="30" y="160" width="480" height="560" rx="28" fill="#fff"/>${T(270, 100, 40, 'MoMo', 'font-weight="700" text-anchor="middle" fill="#004f71"')}<circle cx="270" cy="250" r="50" fill="#1aa260"/><path d="M245 250l18 18 34-36" stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round"/>${T(270, 350, 30, 'Payment successful', 'text-anchor="middle" fill="#333"')}${T(270, 420, 52, amt, 'font-weight="700" text-anchor="middle" fill="#111"')}${T(270, 480, 24, 'To: CAPITAL O2 NATURAL HEALTH', 'text-anchor="middle" fill="#555"')}${T(270, 520, 24, `From: ${name}`, 'text-anchor="middle" fill="#555"')}${T(270, 590, 22, 'Transaction ID', 'text-anchor="middle" fill="#777"')}${T(270, 625, 28, ref, 'font-weight="700" text-anchor="middle" fill="#111"')}${T(270, 680, 22, `${date} 10:14`, 'text-anchor="middle" fill="#777"')}${T(270, 880, 20, 'Sample screenshot — demo only', 'text-anchor="middle" fill="#004f71"')}</svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960"><rect width="720" height="960" fill="#e8e4da"/><g transform="rotate(-2 360 480)"><rect x="70" y="80" width="580" height="800" fill="#fffef8" stroke="#ccc"/><rect x="70" y="80" width="580" height="90" fill="#7a1f2b"/>${T(360, 138, 34, 'BANK · CASH DEPOSIT', 'font-weight="700" text-anchor="middle" fill="#fff"')}${T(110, 230, 24, 'Account: CAPITAL O2 NATURAL HEALTH LTD', 'fill="#222"')}${T(110, 270, 24, 'Acc no: 1021 3300 4471', 'fill="#222"')}${T(110, 330, 24, `Paid in by: ${name}`, 'fill="#222"')}${T(110, 370, 24, `Date: ${date}`, 'fill="#222"')}${T(110, 470, 30, 'AMOUNT:', 'fill="#222"')}${T(610, 470, 40, amt, 'font-weight="700" text-anchor="end" fill="#111"')}<line x1="110" y1="500" x2="610" y2="500" stroke="#999" stroke-dasharray="6 6"/>${T(110, 570, 24, `Teller ref: ${ref}`, 'fill="#222"')}<circle cx="520" cy="720" r="80" fill="none" stroke="#2b4fa0" stroke-width="6" opacity=".7"/>${T(520, 715, 22, 'PAID', 'font-weight="700" text-anchor="middle" fill="#2b4fa0"')}${T(520, 745, 18, date, 'text-anchor="middle" fill="#2b4fa0"')}${T(110, 840, 18, 'Sample slip — demo only', 'fill="#888"')}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
