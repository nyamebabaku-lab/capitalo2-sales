// Capital O2 Daily Sales Returns — staff sign-ins (phone + PIN). Staff can't sign up themselves:
//   setup   — first-time set-up: makes the owner, needs the one-time code O2STOCK_SETUP_CODE, only while no owner exists.
//   set_pin — owner only: creates the sign-in for a staff member already added in the app (same id as their staff row), or resets it.
//             This is a one-time STARTING PIN: the person must choose their own PIN the first time they sign in.
//   my_pin  — any signed-in staff member chooses their own PIN (first sign-in, or later under More).
// Sign-in email is <phone>@phone.o2stock.app and the password is "o2s-<PIN>" (the app does this).
import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) || '';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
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
    if (!pinOk(pin)) return json({ error: 'The PIN must be 4 to 6 digits.' }, 400);
    if (weak(pin)) return json({ error: 'That PIN is too easy to guess. Avoid 1234, 0000 and similar.' }, 400);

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
      if (me?.data?.role !== 'owner' || me?.data?.active === false) return json({ error: 'Only the owner can set PINs.' }, 403);
      const { data: st } = await admin.from('staff').select('data').eq('id', String(body.staff_id || '')).single();
      if (!st) return json({ error: 'Save the staff member first (it needs internet), then set the PIN.' }, 404);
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
