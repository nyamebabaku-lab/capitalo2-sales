import { useMemo, useState } from 'react';
import { MessageSquareText, MessageCircle, Moon, Send, Users, Inbox } from 'lucide-react';
import { Card, PageHead, Button, Input, Field, Pill, Segment, Toggle, Avatar, Empty, cx } from '../components/ui';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, put, kick } from '../data/store';
import { useMaps } from '../lib/useData';
import { ROLES } from '../data/tables';
import { ALERT_TYPES, CHANNELS, DEFAULT_ALERT_SETTINGS, alertsOf, intlPhone, plain } from '../lib/messages';
import { DEMO } from '../config';
import { hm, dayLabel } from '../lib/format';
import { ymd } from '../lib/dates';

const STATUS = {
  queued: { label: 'Sending…', tone: 'low' },
  sent: { label: 'Sent', tone: 'ok' },
  simulated: { label: DEMO ? 'Demo — not sent' : 'Not sent (no account yet)', tone: 'gray' },
  failed: { label: 'Failed', tone: 'out' },
  limit: { label: 'Over monthly limit', tone: 'out' },
};
const when = (x) => `${dayLabel(ymd(new Date(x)))} ${hm(x)}`;

export default function Alerts() {
  const [tab, setTab] = useState('people');
  return (
    <div className="animate-fade-in space-y-4">
      <PageHead title="SMS & WhatsApp alerts" sub="Who gets a text, about what, and what was sent" />
      <Segment value={tab} onChange={setTab} options={[{ id: 'people', label: 'Who gets what' }, { id: 'settings', label: 'Settings' }, { id: 'log', label: 'Messages sent' }]} />
      {tab === 'people' && <People />}
      {tab === 'settings' && <Settings />}
      {tab === 'log' && <Log />}
    </div>
  );
}

function People() {
  const staff = useStore((s) => s.db.staff);
  const maps = useMaps();
  const list = staff.filter((s) => s.active !== false).sort((a, b) => Object.keys(ROLES).indexOf(a.role) - Object.keys(ROLES).indexOf(b.role) || a.name.localeCompare(b.name));
  const save = (s, patch) => { put('staff', { ...s, alerts: { ...alertsOf(s), ...patch } }); kick(); };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Each person only hears about their own shop (the warehouse keeper about the warehouse). Several alerts at once are joined into one text to save SMS.</p>
      {list.map((s) => {
        const a = alertsOf(s);
        const phoneOk = !!intlPhone(s.phone);
        return (
          <Card key={s.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={s.name} className="h-10 w-10" />
              <div className="min-w-[150px] flex-1"><p className="font-bold">{s.name}</p><p className="text-xs text-slate-500">{ROLES[s.role]?.label}{s.shop_id ? ` · ${maps.shops[s.shop_id]?.name}` : ''} · {phoneOk ? s.phone : <span className="text-rose-600">no valid phone number</span>}</p></div>
              <div className="flex w-full gap-1.5 sm:w-auto">
                {Object.entries(CHANNELS).map(([ch, label]) => (
                  <button key={ch} type="button" aria-pressed={!!a[ch]} onClick={() => save(s, { [ch]: !a[ch] })}
                    className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1', a[ch] ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-500 ring-slate-200 dark:bg-white/5 dark:ring-white/10')}>
                    {ch === 'sms' ? <MessageSquareText className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />}{label}
                  </button>
                ))}
              </div>
            </div>
            <div className={cx('flex flex-wrap gap-1.5', !(a.sms || a.whatsapp) && 'opacity-40')}>
              {Object.entries(ALERT_TYPES).map(([k, t]) => {
                const on = a.types.includes(k);
                return (
                  <button key={k} type="button" title={t.hint} aria-pressed={on} onClick={() => save(s, { types: on ? a.types.filter((x) => x !== k) : [...a.types, k] })}
                    className={cx('rounded-lg px-2.5 py-1 text-xs ring-1', on ? 'bg-brand-50 font-semibold text-brand-800 ring-brand-300 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/40' : 'text-slate-500 ring-slate-200 dark:ring-white/10')}>
                    {on ? '✓ ' : ''}{t.label}
                  </button>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function Settings() {
  const me = useMe();
  const settings = useSettings();
  const messages = useStore((s) => s.db.messages);
  const a = { ...DEFAULT_ALERT_SETTINGS, ...(settings.alerts || {}) };
  const [f, setF] = useState(a);
  const set = (patch) => setF({ ...f, ...patch });
  const month = new Date().toISOString().slice(0, 7);
  const used = messages.filter((m) => m.channel === 'sms' && ['sent', 'queued', 'simulated'].includes(m.status) && (m.created_at || '').startsWith(month)).length;
  const save = () => { put('settings', { ...settings, alerts: { ...f, monthly_limit: Math.max(0, Number(f.monthly_limit) || 0), sender: f.sender.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 11) || 'CapitalO2' } }); kick(); toast.success('Alert settings saved'); };
  const test = () => {
    const to = intlPhone(me.phone);
    if (!to) return toast.error('Your phone number is not valid');
    const now = new Date().toISOString();
    for (const ch of Object.keys(CHANNELS).filter((c) => f[`${c}_on`])) {
      put('messages', { staff_id: me.id, channel: ch, to, text: plain(`Capital O2: Test message from Daily Sales Returns. If you got this, ${CHANNELS[ch]} alerts work.`), keys: [], types: ['test'], status: 'queued', created_at: now });
    }
    kick();
    toast.success('Test sent', DEMO ? 'In the demo nothing really goes out — see Messages sent.' : `To ${me.phone}`);
  };
  return (
    <div className="space-y-4">
      <Card className="divide-y divide-slate-100 px-4 dark:divide-white/5">
        <Toggle checked={f.sms_on} onChange={(v) => set({ sms_on: v })} label="Send SMS" sub={`${used} SMS this month (limit ${f.monthly_limit}). Sent through mNotify.`} />
        <Toggle checked={f.whatsapp_on} onChange={(v) => set({ whatsapp_on: v })} label="Send WhatsApp messages" sub="Through the WhatsApp Business account (Meta). Free up to a monthly allowance." />
      </Card>
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Quiet from"><Input type="time" value={f.quiet_from} onChange={(e) => set({ quiet_from: e.target.value })} /></Field>
        <Field label="Quiet until"><Input type="time" value={f.quiet_to} onChange={(e) => set({ quiet_to: e.target.value })} /></Field>
        <p className="flex items-center gap-1.5 text-xs text-slate-500 sm:col-span-2"><Moon className="h-3.5 w-3.5" />Nothing is texted in quiet hours; alerts wait until the morning.</p>
        <Field label="Daily summary at"><Input type="time" value={f.digest_at} onChange={(e) => set({ digest_at: e.target.value })} /></Field>
        <Field label="Most SMS per month"><Input type="number" min="0" value={f.monthly_limit} onChange={(e) => set({ monthly_limit: e.target.value })} /></Field>
        <Field label="SMS sender name (max 11 letters)"><Input value={f.sender} maxLength={11} onChange={(e) => set({ sender: e.target.value })} /></Field>
      </Card>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={test}><Send className="h-4 w-4" />Send me a test</Button>
        <Button onClick={save}>Save settings</Button>
      </div>
    </div>
  );
}

function Log() {
  const messages = useStore((s) => s.db.messages);
  const maps = useMaps();
  const [ch, setCh] = useState('all');
  const list = useMemo(() => messages.filter((m) => m.status !== 'baseline' && (ch === 'all' || m.channel === ch)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200), [messages, ch]);
  return (
    <div className="space-y-3">
      <Segment value={ch} onChange={setCh} options={[{ id: 'all', label: 'All' }, { id: 'sms', label: 'SMS' }, { id: 'whatsapp', label: 'WhatsApp' }]} />
      {!list.length ? <Card><Empty icon={Inbox} title="No messages yet">Texts appear here as things happen in the shops.</Empty></Card> : (
        <Card className="divide-y divide-slate-100 dark:divide-white/5">
          {list.map((m) => {
            const st = STATUS[m.status] || STATUS.queued;
            return (
              <div key={m.id} className="space-y-1 p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {m.channel === 'sms' ? <MessageSquareText className="h-4 w-4 text-brand-600" /> : <MessageCircle className="h-4 w-4 text-emerald-600" />}
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{maps.staff[m.staff_id]?.name || (m.customer_id && `${maps.customers[m.customer_id]?.name || 'Customer'} (customer)`) || m.to}</span>
                  <span>{CHANNELS[m.channel]} · {when(m.created_at)}</span>
                  <span className="ml-auto"><Pill tone={st.tone}>{st.label}</Pill></span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200">{m.text}</p>
                {m.error && <p className="text-xs text-rose-600">{m.error}</p>}
              </div>
            );
          })}
        </Card>
      )}
      <p className="flex items-center gap-1.5 text-xs text-slate-400"><Users className="h-3.5 w-3.5" />Shows the latest 200 messages.</p>
    </div>
  );
}
