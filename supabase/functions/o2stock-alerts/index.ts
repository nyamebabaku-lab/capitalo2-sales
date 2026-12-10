// Capital O2 Daily Sales Returns — SMS & WhatsApp alerts.
// Run every 10 minutes by pg_cron (see supabase/o2stock-alerts.sql) with the hook secret, it:
//   1. loads the data, works out new alerts per person (same code as the app: _shared/o2lib),
//   2. adds them to o2stock.messages (merged per person, never the same alert twice),
//   3. sends every queued message (including "Send me a test") by SMS (mNotify) or WhatsApp (Meta Cloud API).
// Without provider keys, messages are marked "simulated" so the app still works.
// Secrets: O2STOCK_HOOK_SECRET, O2STOCK_MNOTIFY_API_KEY, O2STOCK_WA_TOKEN, O2STOCK_WA_PHONE_ID, O2STOCK_WA_TEMPLATE (default o2_alert).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildMessages, DEFAULT_ALERT_SETTINGS } from '../_shared/o2lib/lib/messages.js';
import { TABLES } from '../_shared/o2lib/data/tables.js';

const env = (k: string) => Deno.env.get(k) || '';
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { db: { schema: 'o2stock' }, auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
// Tables the alert rules read (photos, payments etc. are not needed).
const NEED = ['settings', 'shops', 'staff', 'products', 'variants', 'batches', 'moves', 'sales', 'expenses', 'transfers', 'deposits', 'counts', 'messages'];

async function all(t: string) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(t).select('id, data').range(from, from + 999);
    if (error) throw error;
    out.push(...data.map((r: { id: string; data: Record<string, unknown> }) => ({ ...r.data, id: r.id })));
    if (data.length < 1000) return out;
  }
}

async function sms(to: string, text: string, sender: string) {
  const key = env('O2STOCK_MNOTIFY_API_KEY');
  if (!key) return { status: 'simulated' };
  const r = await fetch(`https://api.mnotify.com/api/sms/quick?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ recipient: [`0${to.slice(3)}`], sender: sender.slice(0, 11), message: text, is_schedule: false, schedule_date: '' }) });
  const j = await r.json().catch(() => ({}));
  return j.status === 'success' ? { status: 'sent' } : { status: 'failed', error: j.message || `mNotify ${r.status}` };
}

// Business-started WhatsApp messages must use an approved template. Template "o2_alert" (category Utility):
//   body: "{{1}}"  — one parameter holding the whole alert text (no new lines allowed in it).
async function whatsapp(to: string, text: string) {
  const token = env('O2STOCK_WA_TOKEN');
  const phoneId = env('O2STOCK_WA_PHONE_ID');
  if (!token || !phoneId) return { status: 'simulated' };
  const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template',
      template: { name: env('O2STOCK_WA_TEMPLATE') || 'o2_alert', language: { code: 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: text.slice(0, 1000) }] }] } }) });
  const j = await r.json().catch(() => ({}));
  return r.ok && j.messages?.[0]?.id ? { status: 'sent', provider_id: j.messages[0].id } : { status: 'failed', error: j.error?.message || `WhatsApp ${r.status}` };
}

Deno.serve(async (req) => {
  if (!env('O2STOCK_HOOK_SECRET') || req.headers.get('x-hook-secret') !== env('O2STOCK_HOOK_SECRET')) return json({ error: 'forbidden' }, 403);
  const data: Record<string, unknown[]> = {};
  await Promise.all(NEED.map(async (t) => { data[t] = await all(t); }));
  for (const t of TABLES) data[t] ||= [];
  const now = new Date().toISOString();
  const rows = buildMessages({ db: data, now, makeId: () => crypto.randomUUID() });
  if (rows.length) {
    const { error } = await db.from('messages').insert(rows.map((r: { id: string }) => ({ id: r.id, data: r })));
    if (error) return json({ error: error.message }, 500);
  }
  const settings = { ...DEFAULT_ALERT_SETTINGS, ...((data.settings[0] as { alerts?: object })?.alerts || {}) };
  const { data: queuedRows } = await db.from('messages').select('id, data').eq('data->>status', 'queued').order('server_ts').limit(200);
  const queued = (queuedRows || []).map((r: { id: string; data: Record<string, string> }) => ({ ...r.data, id: r.id }));
  let sent = 0;
  const save = (m: Record<string, unknown>, patch: Record<string, unknown>) => db.from('messages').update({ data: { ...m, ...patch } }).eq('id', m.id);
  for (const m of queued) {
    try {
      const res = m.channel === 'sms' ? await sms(m.to, m.text, settings.sender) : await whatsapp(m.to, m.text);
      await save(m, { ...res, sent_at: new Date().toISOString() });
      if (res.status === 'sent') sent++;
    } catch (e) {
      await save(m, { status: 'failed', error: (e as Error).message });
    }
  }
  return json({ ok: true, created: rows.length, sent });
});
