// Capital O2 Daily Sales Returns — staff sign-ins (phone + PIN). Staff can't sign up themselves:
//   setup   — first-time set-up: makes the owner, needs the one-time code O2STOCK_SETUP_CODE, only while no owner exists.
//   set_pin — owner only: creates the sign-in for a staff member already added in the app (same id as their staff row), or resets it.
//             This is a one-time STARTING PIN: the person must choose their own PIN the first time they sign in.
//   my_pin  — any signed-in staff member chooses their own PIN (first sign-in, or later under More).
//   forgot  — "Forgot PIN?": texts a 6-digit code to the phone registered for that person (10 min, 5 tries, 1 text a minute, 5 a day).
//   reset   — phone + that code + new PIN.
//   super_setup — makes the one Super Admin (the developer, above the owner), needs O2STOCK_SUPER_CODE, only while none exists.
//             Super Admin sign-in is <phone>@super.o2stock.app, separate from any staff sign-in.
// Shop managers may give their OWN shop's attendants a new starting PIN; the owner can for anyone.
// Sign-in email is <phone>@phone.o2stock.app and the password is "o2s-<PIN>" (the app does this).
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) || '';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-id', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { db: { schema: 'o2stock' }, auth: { persistSession: false } });
const local = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? `0${d.slice(-9)}` : ''; };
const email = (phone: string) => `${local(phone)}@phone.o2stock.app`;
const password = (pin: string) => `o2s-${pin}`;
const pinOk = (p: string) => /^\d{4,6}$/.test(String(p || ''));
const weak = (p: string) => /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

async function findUserByEmail(e: string) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const u = data.users.find((x) => x.email === e);
    if (u || data.users.length < 1000) return u || null;
  }
  return null;
}

// Reset codes are stored only as an HMAC (staff rows are readable by colleagues, so a plain hash of 6 digits would be guessable).
async function hmac(text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('O2STOCK_HOOK_SECRET') || env('SUPABASE_SERVICE_ROLE_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sms(phone: string, text: string) {
  const r = await fetch(`https://api.mnotify.com/api/sms/quick?key=${env('O2STOCK_MNOTIFY_API_KEY')}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ recipient: [phone], sender: 'CapitalO2', message: text, is_schedule: false, schedule_date: '' }) });
  const j = await r.json().catch(() => ({}));
  return { ok: j.status === 'success' };
}

/** Makes or updates the sign-in whose id is the staff row's id. */
async function upsertLogin(id: string, phone: string, pin: string) {
  const e = email(phone);
  const other = await findUserByEmail(e);
  if (other && other.id !== id) throw new Error('Another account already uses this phone number.');
  const { data: existing } = await admin.auth.admin.getUserById(id);
  if (existing?.user) {
    const { error } = await admin.auth.admin.updateUserById(id, { email: e, password: password(pin), email_confirm: true });
    if (error) throw error;
  } else {
    const { error } = await admin.auth.admin.createUser({ id, email: e, password: password(pin), email_confirm: true, user_metadata: { app: 'o2stock' } });
    if (error) throw error;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const pin = String(body.pin || '');

    if (body.action === 'forgot') {
      const phone = local(body.phone);
      const sent = { ok: true, message: 'If this number belongs to a staff member, a code is on its way by SMS.' };
      if (!phone) return json({ error: 'Enter your phone number.' }, 400);
      if (!env('O2STOCK_MNOTIFY_API_KEY')) return json({ error: 'Text messages are not set up yet. Ask your shop manager or the owner for a new starting PIN.' }, 503);
      const { data: rows } = await admin.from('staff').select('id, data').eq('data->>phone', phone).limit(1);
      const st = rows?.[0];
      if (!st || st.data.active === false) return json(sent); // never say whether a number is registered
      const r = st.data.reset || {};
      const now = Date.now();
      const today = new Date().toISOString().slice(0, 10);
      const sentToday = r.day === today ? r.count || 0 : 0;
      if (r.sent_at && now - Date.parse(r.sent_at) < 60_000) return json({ error: 'Wait a minute before asking for another code.' }, 429);
      if (sentToday >= 5) return json({ error: 'Too many codes today. Ask your shop manager or the owner.' }, 429);
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      const reset = { hash: await hmac(`${st.id}:${code}`), expires: new Date(now + 10 * 60_000).toISOString(), tries: 0, sent_at: new Date(now).toISOString(), day: today, count: sentToday + 1 };
      await admin.from('staff').update({ data: { ...st.data, reset } }).eq('id', st.id);
      const res = await sms(phone, `Capital O2: your PIN reset code is ${code}. It expires in 10 minutes. Never share it with anyone.`);
      if (!res.ok) return json({ error: 'The text could not be sent. Try again, or ask your shop manager.' }, 502);
      return json(sent);
    }

    if (!pinOk(pin)) return json({ error: 'The PIN must be 4 to 6 digits.' }, 400);
    if (weak(pin)) return json({ error: 'That PIN is too easy to guess. Avoid 1234, 0000 and similar.' }, 400);

    if (body.action === 'reset') {
      const phone = local(body.phone);
      const { data: rows } = await admin.from('staff').select('id, data').eq('data->>phone', phone).limit(1);
      const st = rows?.[0];
      const r = st?.data?.reset;
      const bad = () => json({ error: 'That code is not right or has expired. Ask for a new one.' }, 400);
      if (!st || st.data.active === false || !r?.hash) return bad();
      if (Date.parse(r.expires) < Date.now() || (r.tries || 0) >= 5) return bad();
      if (r.hash !== await hmac(`${st.id}:${String(body.code || '').trim()}`)) {
        await admin.from('staff').update({ data: { ...st.data, reset: { ...r, tries: (r.tries || 0) + 1 } } }).eq('id', st.id);
        return bad();
      }
      await upsertLogin(st.id, st.data.phone, pin);
      const { reset: _r, ...rest } = st.data;
      await admin.from('staff').update({ data: { ...rest, reset: { day: r.day, count: r.count }, pin_temp: false, pin_set_at: new Date().toISOString() } }).eq('id', st.id);
      return json({ ok: true });
    }

    if (body.action === 'super_setup') {
      const code = env('O2STOCK_SUPER_CODE');
      if (!code || String(body.code || '').trim().toUpperCase() !== code.toUpperCase()) return json({ error: 'That set-up code is not right.' }, 403);
      const { data: sup } = await admin.from('super_admins').select('user_id').limit(1);
      if (sup?.length) return json({ error: 'The Super Admin already exists. Sign in instead.' }, 409);
      const phone = local(body.phone);
      const name = String(body.name || '').trim();
      if (!phone || !name || !/^\d{6}$/.test(pin) || weak(pin)) return json({ error: 'Enter your name, phone number and a 6-digit PIN that is not too simple.' }, 400);
      const { data: u, error } = await admin.auth.admin.createUser({ email: `${phone}@super.o2stock.app`, password: password(pin), email_confirm: true, user_metadata: { app: 'o2stock-super', name } });
      if (error) throw error;
      const { error: e2 } = await admin.from('super_admins').insert({ user_id: u.user.id });
      if (e2) { await admin.auth.admin.deleteUser(u.user.id); throw e2; }
      return json({ ok: true });
    }

    if (body.action === 'setup') {
      const code = env('O2STOCK_SETUP_CODE');
      if (!code || String(body.code || '').trim().toUpperCase() !== code.toUpperCase()) return json({ error: 'That set-up code is not right.' }, 403);
      const { data: owners } = await admin.from('staff').select('id').eq('data->>role', 'owner').limit(1);
      if (owners?.length) return json({ error: 'The owner account already exists. Sign in instead.' }, 409);
      const phone = local(body.phone);
      const name = String(body.name || '').trim();
      if (!phone || !name) return json({ error: 'Enter your name and phone number.' }, 400);
      const id = crypto.randomUUID();
      await upsertLogin(id, phone, pin);
      const now = new Date().toISOString();
      const { error } = await admin.from('staff').insert({ id, data: { id, name, phone, role: 'owner', shop_id: null, active: true, created_at: now, updated_at: now } });
      if (error) throw error;
      const { data: s } = await admin.from('settings').select('id').limit(1);
      if (!s?.length) await admin.from('settings').insert({ id: 'settings', data: { id: 'settings', company: 'Capital O2 Natural Health Ltd', currency: 'GH₵', expiry_warn_days: 90, updated_at: now } });
      return json({ ok: true });
    }

    if (body.action === 'set_pin') {
      // Who is asking? Must be the active owner.
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
      const { data: who } = await admin.auth.getUser(token);
      if (!who?.user) return json({ error: 'Please sign in again.' }, 401);
      const { data: me } = await admin.from('staff').select('data').eq('id', who.user.id).single();
      if (!me || me.data.active === false || !['owner', 'manager'].includes(me.data.role)) return json({ error: 'Only the owner or a shop manager can give a starting PIN.' }, 403);
      const { data: st } = await admin.from('staff').select('data').eq('id', String(body.staff_id || '')).single();
      if (!st) return json({ error: 'Save the staff member first (it needs internet), then set the PIN.' }, 404);
      if (me.data.role === 'manager' && (st.data.role !== 'attendant' || !st.data.shop_id || st.data.shop_id !== me.data.shop_id)) return json({ error: 'Managers can only reset PINs for attendants in their own shop.' }, 403);
      if (!local(st.data.phone)) return json({ error: 'This staff member has no valid phone number.' }, 400);
      await upsertLogin(String(body.staff_id), st.data.phone, pin);
      await admin.from('staff').update({ data: { ...st.data, pin_temp: true } }).eq('id', String(body.staff_id));
      return json({ ok: true });
    }

    if (body.action === 'my_pin') {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
      const { data: who } = await admin.auth.getUser(token);
      if (!who?.user) return json({ error: 'Please sign in again.' }, 401);
      const { data: st } = await admin.from('staff').select('data').eq('id', who.user.id).single();
      if (!st || st.data.active === false) return json({ error: 'Your account is switched off. Ask the owner.' }, 403);
      if (body.old_pin && String(body.old_pin) === pin) return json({ error: 'Choose a PIN different from the starting one.' }, 400);
      const { error } = await admin.auth.admin.updateUserById(who.user.id, { password: password(pin) });
      if (error) throw error;
      if (st.data.pin_temp) await admin.from('staff').update({ data: { ...st.data, pin_temp: false, pin_set_at: new Date().toISOString() } }).eq('id', who.user.id);
      return json({ ok: true });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
