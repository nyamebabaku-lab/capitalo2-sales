// Live backend: Supabase, schema `o2stock`. Every table has a `server_ts` (bigint, set by a trigger
// from a sequence on insert/update) so phones can pull "everything changed since my last pull".
// Row-level security decides what each role sees (an attendant only gets their own shop).
import { supabase } from '../lib/supabase';
import { PHONE_DOMAIN } from '../config';
import { cleanPhone } from '../lib/format';
import { TABLES } from './tables';

const need = () => { if (!supabase) throw new Error('The app is not connected to the server yet.'); return supabase; };
const ok = ({ data, error }) => { if (error) throw error; return data; };
export const emailFor = (phone) => `${cleanPhone(phone)}@${PHONE_DOMAIN}`;
// Supabase needs 6+ characters, a PIN can be 4, so it is wrapped.
export const passwordFor = (pin) => `o2s-${pin}`;
// Columns that only exist on the phone are not sent.
const strip = ({ pending: _p, ...r }) => r;

async function fn(action, body) {
  const { data, error } = await need().functions.invoke('o2stock-staff', { body: { action, ...body } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* keep message */ }
    throw new Error(msg);
  }
  return data;
}

export const live = {
  async signIn(phone, pin) {
    const data = ok(await need().auth.signInWithPassword({ email: emailFor(phone), password: passwordFor(pin) }));
    return { userId: data.user.id, phone: cleanPhone(phone) };
  },
  async signOut() { await need().auth.signOut(); },
  /** True once the company's owner account exists (before that, the sign-in screen offers first-time set-up). */
  async ownerExists() { return ok(await need().rpc('owner_exists')); },
  /** First-time set-up: makes the owner account with the one-time set-up code. */
  async setup({ code, name, phone, pin }) { return fn('setup', { code, name, phone: cleanPhone(phone), pin }); },
  /** Owner only: gives a staff member their sign-in (phone + PIN), or a new PIN. The staff row must already be saved. */
  async setPin(staffId, pin) { return fn('set_pin', { staff_id: staffId, pin }); },
  /** Anyone signed in chooses their own PIN (also clears the owner's one-time starting PIN). */
  /** Forgot PIN: text a one-time code to the registered phone, then set a new PIN with it. */
  async forgotPin(phone) { return fn('forgot', { phone: cleanPhone(phone) }); },
  async resetPin(phone, code, pin) { return fn('reset', { phone: cleanPhone(phone), code, pin }); },
  async changeMyPin(pin, oldPin) { return fn('my_pin', { pin, old_pin: oldPin || undefined }); },
  /** Reports this device in; returns its status, feature switches and any sign-out / wipe command. */
  async checkin(id, info) { return ok(await need().rpc('device_checkin', { p_id: id, p_info: info })); },
  async ack(id, kind) { ok(await need().rpc('device_ack', { p_id: id, p_kind: kind })); },
  /** Newest published version of this app. */
  async latestRelease(app) { const r = ok(await need().from('releases').select('data').eq('data->>app', app).order('server_ts', { ascending: false }).limit(1)); return r?.[0]?.data || null; },
  async push(op) {
    if (op.t !== 'put') return;
    const row = strip(op.row);
    ok(await need().from(op.table).upsert({ id: row.id, data: row }));
  },
  /** Photos go to the private storage bucket `o2stock` (only staff of that shop and owner/accounts can read them). */
  async pushFile(id, dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
    ok(await need().storage.from('o2stock').upload(`photos/${id}.jpg`, blob, { contentType: 'image/jpeg', upsert: true }));
  },
  async getFile(id) {
    const data = ok(await need().storage.from('o2stock').createSignedUrl(`photos/${id}.jpg`, 3600));
    return data.signedUrl;
  },
  async pull(cursor) {
    // A little overlap: a row saved just before the last pull may get its number but finish saving a moment
    // later. Pulling the last 200 numbers again costs little and never misses it (merging twice is harmless).
    const since = Math.max(0, (cursor || 0) - 200);
    const rows = {};
    let max = cursor || 0;
    await Promise.all(TABLES.map(async (t) => {
      const list = [];
      // Page through in 1000s (the API's limit per request).
      for (let from = 0; ; from += 1000) {
        const page = ok(await need().from(t).select('id, data, server_ts').gt('server_ts', since).order('server_ts').range(from, from + 999));
        list.push(...page.map((r) => ({ ...r.data, id: r.id, server_ts: Number(r.server_ts) })));
        if (page.length < 1000) break;
      }
      for (const r of list) if (r.server_ts > max) max = r.server_ts;
      rows[t] = list;
    }));
    return { rows, cursor: max };
  },
};
