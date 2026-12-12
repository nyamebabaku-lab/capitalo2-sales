import { useMemo, useState } from 'react';
import { Users, Star, Search, UserPlus, HandCoins, MessageSquare, Trophy, PieChart, Settings2, Send, Phone, Gift } from 'lucide-react';
import { Card, PageHead, Button, Input, Field, Select, Modal, Pill, Segment, Empty, Stat, Toggle, cx } from '../components/ui';
import { toast } from '../components/toast';
import { useMe, useSettings, useDb, saveCustomer, recordRepayment, textCustomers, put, useFeature } from '../data/store';
import { useMaps, useLocations } from '../lib/useData';
import { CustomerForm, cleanCustomer } from '../components/CustomerPicker';
import { pointsFor, debtFor, debtors, customerStats, segment, breakdown, SEGMENTS, AGE_BUCKETS, HEALTH, KEY_GROUPS, DEFAULT_LOYALTY, DEFAULT_CREDIT } from '../lib/customers';
import { DEFAULT_ALERT_SETTINGS, plain } from '../lib/messages';
import { isHQ } from '../data/tables';
import { money, num, dayLabel, phoneOk, round2 } from '../lib/format';
import { today, addDays } from '../lib/dates';

const useCustomerData = () => {
  const settings = useSettings();
  return {
    settings,
    cur: settings.currency,
    loyalty: { ...DEFAULT_LOYALTY, ...(settings.loyalty || {}) },
    credit: { ...DEFAULT_CREDIT, ...(settings.credit || {}) },
    customers: useDb('customers'),
    sales: useDb('sales'),
    payments: useDb('payments'),
  };
};

export default function Customers() {
  const me = useMe();
  const hq = isHQ(me);
  const marketingOn = useFeature('marketing');
  const tabs = [
    { id: 'all', label: 'Customers' },
    { id: 'top', label: 'Top customers' },
    { id: 'debt', label: 'Debtors' },
    ...(hq && marketingOn ? [{ id: 'sms', label: 'Texts' }] : []),
    ...(hq ? [ { id: 'insight', label: 'Insights' }, { id: 'setup', label: 'Settings' }] : []),
  ];
  const [tab, setTab] = useState('all');
  const [open, setOpen] = useState(null); // customer id | 'new'
  return (
    <div className="animate-fade-in">
      <PageHead title="Customers" sub="Profiles, key accounts, debtors and loyalty"
        right={<Button size="sm" onClick={() => setOpen('new')}><UserPlus className="h-4 w-4" />Add</Button>} />
      <div className="mb-4 overflow-x-auto"><Segment value={tab} onChange={setTab} options={tabs} /></div>
      {tab === 'all' && <AllTab onOpen={setOpen} />}
      {tab === 'top' && <TopTab onOpen={setOpen} />}
      {tab === 'debt' && <DebtTab onOpen={setOpen} />}
      {tab === 'sms' && <SmsTab />}
      {tab === 'insight' && <InsightTab />}
      {tab === 'setup' && <SetupTab />}
      {open === 'new' && <EditModal onClose={() => setOpen(null)} onSaved={(c) => setOpen(c.id)} />}
      {open && open !== 'new' && <CustomerModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AllTab({ onOpen }) {
  const { customers, sales, payments, cur, loyalty } = useCustomerData();
  const [q, setQ] = useState('');
  const [f, setF] = useState('');
  const td = today();
  const t = q.trim().toLowerCase();
  const list = customers.filter((c) => c.active !== false && (!t || `${c.name} ${c.phone} ${c.area || ''}`.toLowerCase().includes(t)) && (!f || (f === 'key' ? c.type === 'key' : f === 'consent' ? c.marketing_ok : true)))
    .sort((a, b) => (b.type === 'key') - (a.type === 'key') || a.name.localeCompare(b.name));
  return (
    <>
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" /><Input className="pl-10" placeholder="Name, phone or area" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select className="!w-36" value={f} onChange={(e) => setF(e.target.value)} aria-label="Filter"><option value="">All</option><option value="key">Key accounts</option><option value="consent">Agreed to SMS</option></Select>
      </div>
      {!list.length ? <Card><Empty icon={Users} title="No customers yet">Add customers here or while making a sale.</Empty></Card> : (
        <Card className="divide-y divide-slate-100 dark:divide-white/5">
          {list.slice(0, 200).map((c) => {
            const d = debtFor({ sales, payments, customerId: c.id, today: td });
            const p = pointsFor(sales, c.id, loyalty);
            return (
              <button key={c.id} onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-semibold">{c.name}{c.type === 'key' && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />}</p>
                  <p className="truncate text-xs text-slate-500">{c.phone || 'no phone'}{c.area ? ` · ${c.area}` : ''}{loyalty.on && p.balance ? ` · ${num(p.balance)} pts` : ''}</p>
                </div>
                {d.owed > 0 && <Pill tone={d.overdue > 0 ? 'out' : 'low'}>Owes {money(d.owed, cur)}</Pill>}
              </button>
            );
          })}
        </Card>
      )}
    </>
  );
}

const PERIODS = { 30: 'Last 30 days', 90: 'Last 3 months', 365: 'Last 12 months', 0: 'All time' };
function TopTab({ onOpen }) {
  const { customers, sales, cur } = useCustomerData();
  const maps = useMaps();
  const [days, setDays] = useState('90');
  const [key, setKey] = useState(false);
  const td = today();
  const byId = Object.fromEntries(customers.map((c) => [c.id, c]));
  const rows = customerStats(sales, Number(days) ? addDays(td, -Number(days)) : '0000-00-00', td).filter((r) => byId[r.id] && (!key || byId[r.id].type === 'key')).slice(0, 50);
  const total = rows.reduce((a, r) => a + r.total, 0);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select className="!w-48" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period">{Object.entries(PERIODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Button size="sm" variant={key ? 'primary' : 'outline'} onClick={() => setKey(!key)}><Star className="h-4 w-4" />Key accounts only</Button>
      </div>
      {!rows.length ? <Card><Empty icon={Trophy} title="No named customer sales in this period">Sales count here when a customer is chosen at the till.</Empty></Card> : (
        <Card className="divide-y divide-slate-100 dark:divide-white/5">
          {rows.map((r, i) => {
            const fav = Object.entries(r.items).sort((a, b) => b[1] - a[1])[0];
            return (
              <button key={r.id} onClick={() => onOpen(r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
                <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold', i < 3 ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-semibold">{byId[r.id].name}{byId[r.id].type === 'key' && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />}</p>
                  <p className="truncate text-xs text-slate-500">{r.count} visit{r.count === 1 ? '' : 's'} · avg {money(r.avg, cur)} · last {dayLabel(r.last)}{fav ? ` · buys ${maps.vname(fav[0])}` : ''}</p>
                </div>
                <div className="text-right"><p className="font-bold">{money(r.total, cur)}</p><p className="text-[11px] text-slate-500">{total ? Math.round((r.total / total) * 100) : 0}%</p></div>
              </button>
            );
          })}
        </Card>
      )}
    </>
  );
}

function DebtTab({ onOpen }) {
  const me = useMe();
  const hq = isHQ(me);
  const { customers, sales, payments, cur, credit } = useCustomerData();
  const td = today();
  const list = useMemo(() => debtors({ customers, sales, payments, today: td, defaults: credit }), [customers, sales, payments, td, credit]);
  const [pay, setPay] = useState(null);
  const sum = (k) => round2(list.reduce((a, d) => a + d.buckets[k], 0));
  const owed = round2(list.reduce((a, d) => a + d.owed, 0));
  const remind = (d) => {
    textCustomers({ list: [d.customer], type: 'reminder', text: `Dear {name}, your Capital O2 account shows ${money(d.owed, cur)} outstanding${d.overdue > 0 ? ` (${money(d.overdue, cur)} overdue)` : ''}. Kindly pay at any of our shops or by MoMo. Thank you.` });
    toast.success('Reminder queued', d.customer.phone);
  };
  if (!list.length) return <Card><Empty icon={HandCoins} title="Nobody owes money">Credit sales show here until they are paid back.</Empty></Card>;
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Owed in total" value={money(owed, cur)} sub={`${list.length} customer${list.length === 1 ? '' : 's'}`} tone="violet" />
        {AGE_BUCKETS.map((b, i) => <Stat key={b.id} label={b.label} value={money(sum(b.id), cur)} tone={i === 0 ? 'brand' : i === 1 ? 'amber' : 'rose'} />)}
      </div>
      <Card className="divide-y divide-slate-100 dark:divide-white/5">
        {list.map((d) => (
          <div key={d.customer.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <button className="min-w-0 basis-full text-left sm:basis-0 sm:flex-1" onClick={() => onOpen(d.customer.id)}>
              <p className="flex items-center gap-1.5 font-semibold"><span className="truncate">{d.customer.name}</span>{d.customer.type === 'key' && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />}<b className={cx('ml-auto shrink-0', d.overdue > 0 && 'text-rose-600')}>{money(d.owed, cur)}</b></p>
              <p className="text-xs text-slate-500">{d.customer.phone || 'no phone'} · oldest {d.oldestAge} day{d.oldestAge === 1 ? '' : 's'}{d.overdue > 0 ? <span className="text-rose-600"> · {money(d.overdue, cur)} overdue</span> : ''}</p>
            </button>
            <div className="ml-auto flex gap-1">
              {(me.shop_id || hq) && <Button size="sm" variant="soft" onClick={() => setPay(d)}>Paid</Button>}
              {d.customer.phone && (hq || me.role === 'manager') && <Button size="sm" variant="ghost" onClick={() => remind(d)} aria-label="Send reminder"><MessageSquare className="h-4 w-4" /></Button>}
            </div>
          </div>
        ))}
      </Card>
      {pay && <RepayModal customer={pay.customer} owed={pay.owed} onClose={() => setPay(null)} />}
    </>
  );
}

function RepayModal({ customer, owed, onClose }) {
  const me = useMe();
  const { cur } = useCustomerData();
  const { shops } = useLocations();
  const [shopId, setShopId] = useState(me.shop_id || '');
  const [amount, setAmount] = useState(String(owed));
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const a = Number(amount);
  const ok = a > 0 && a <= owed + 0.001;
  const save = () => {
    recordRepayment({ customerId: customer.id, shopId: shopId || null, amount: a, method, note: note.trim() });
    toast.success('Repayment saved', `${money(a, cur)} from ${customer.name}${shopId ? ' — add it to today’s deposit' : ''}`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`${customer.name} pays back`} footer={<Button className="w-full" disabled={!ok} onClick={save}><HandCoins className="h-4 w-4" />Save {ok ? money(a, cur) : ''}</Button>}>
      <p className="mb-3 text-sm text-slate-500">Owes {money(owed, cur)}. The oldest credit is cleared first.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Amount" error={a > owed + 0.001 ? 'More than they owe' : null}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Paid by"><Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash</option><option value="momo">MoMo</option></Select></Field>
        {!me.shop_id && <Field label="Received at" hint="A shop: it joins that shop’s deposit"><Select value={shopId} onChange={(e) => setShopId(e.target.value)}><option value="">Head office</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. MoMo ID" /></Field>
      </div>
    </Modal>
  );
}

function CustomerModal({ id, onClose }) {
  const me = useMe();
  const hq = isHQ(me);
  const { customers, sales, payments, cur, loyalty, credit } = useCustomerData();
  const maps = useMaps();
  const c = customers.find((x) => x.id === id);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  if (!c) return null;
  if (edit) return <EditModal customer={c} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />;
  const td = today();
  const d = debtFor({ sales, payments, customerId: c.id, today: td, termsDays: Number(c.terms_days ?? credit.terms_days) });
  const p = pointsFor(sales, c.id, loyalty);
  const st = customerStats(sales.filter((s) => s.customer_id === c.id))[0];
  const hist = sales.filter((s) => s.customer_id === c.id && !s.voided).sort((a, b) => (b.day + (b.at || '')).localeCompare(a.day + (a.at || ''))).slice(0, 15);
  const reps = payments.filter((x) => x.customer_id === c.id && !x.voided).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 10);
  const canSeeHealth = me.role !== 'attendant';
  const statement = () => {
    const lines = d.open.slice(0, 5).map((o) => `${o.day.slice(5)} ${money(o.left, cur)}`).join(', ');
    textCustomers({ list: [c], type: 'statement', text: `Dear {name}, Capital O2 statement: you owe ${money(d.owed, cur)}. Open: ${lines}${d.open.length > 5 ? '...' : ''}. Thank you.` });
    toast.success('Statement queued', c.phone);
  };
  return (
    <Modal open wide onClose={onClose} title={c.name}
      footer={<div className="flex w-full flex-wrap gap-2"><Button variant="outline" onClick={() => setEdit(true)}>Edit</Button>{d.owed > 0 && <Button variant="soft" onClick={() => setPay(true)}><HandCoins className="h-4 w-4" />Record repayment</Button>}{d.owed > 0 && c.phone && (hq || me.role === 'manager') && <Button variant="ghost" onClick={statement}><Send className="h-4 w-4" />Text statement</Button>}</div>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {c.type === 'key' && <Pill tone="brand"><Star className="mr-1 h-3 w-3" />Key account{c.price_off ? ` · ${c.price_off}% off` : ''}</Pill>}
          {c.group && <Pill>{KEY_GROUPS[c.group]}</Pill>}
          <Pill tone={c.marketing_ok ? 'ok' : 'gray'}>{c.marketing_ok ? 'Agreed to SMS offers' : 'No SMS offers'}</Pill>
        </div>
        <p className="text-slate-600 dark:text-slate-300">
          {c.phone && <a href={`tel:${c.phone}`} className="mr-3 inline-flex items-center gap-1 font-semibold text-brand-700"><Phone className="h-4 w-4" />{c.phone}</a>}
          {[c.area, c.address].filter(Boolean).join(' · ')}{c.birthday ? ` · Birthday ${dayLabel(c.birthday).replace(/ \d{4}$/, '')}` : ''}{c.heard ? ` · Heard via ${c.heard}` : ''}
        </p>
        {canSeeHealth && c.health_ok && c.health?.length > 0 && <p className="text-xs"><span className="font-semibold">Health interests (private):</span> {c.health.join(', ')}</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Spent (all time)" value={money(st?.total || 0, cur)} sub={st ? `${st.count} visits` : undefined} />
          <Stat label="Owes" value={money(d.owed, cur)} sub={d.overdue > 0 ? `${money(d.overdue, cur)} overdue` : `limit ${money(Number(c.credit_limit ?? credit.limit), cur)}`} tone={d.overdue > 0 ? 'rose' : 'violet'} />
          <Stat label="Points" value={num(p.balance)} sub={`worth ${money(p.worth, cur)}`} icon={Gift} tone="amber" />
          <Stat label="Last visit" value={st ? dayLabel(st.last) : '—'} />
        </div>
        {d.open.length > 0 && (
          <div>
            <p className="mb-1 font-semibold">Unpaid credit</p>
            <ul className="divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 dark:divide-white/5 dark:bg-white/5">
              {d.open.map((o) => <li key={o.sale_id} className="flex justify-between py-1.5"><span>{dayLabel(o.day)} · {maps.shops[o.shop_id]?.name}<span className={cx('ml-1 text-xs', o.age > Number(c.terms_days ?? credit.terms_days) ? 'text-rose-600' : 'text-slate-500')}>{o.age} days</span></span><b>{money(o.left, cur)}</b></li>)}
            </ul>
          </div>
        )}
        <div>
          <p className="mb-1 font-semibold">Recent purchases</p>
          {!hist.length ? <p className="text-slate-500">None yet.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {hist.map((s) => <li key={s.id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0 truncate">{dayLabel(s.day)} · {(s.lines || []).map((l) => maps.vname(l.variant_id)).join(', ')}</span><span className="shrink-0">{money(s.total, cur)}{s.pay?.credit > 0 ? <span className="text-xs text-violet-600"> credit</span> : ''}</span></li>)}
            </ul>
          )}
        </div>
        {reps.length > 0 && (
          <div>
            <p className="mb-1 font-semibold">Repayments</p>
            <ul className="divide-y divide-slate-100 dark:divide-white/5">{reps.map((r) => <li key={r.id} className="flex justify-between py-1.5"><span>{dayLabel(r.day)} · {r.method === 'momo' ? 'MoMo' : 'Cash'} · {maps.shops[r.shop_id]?.name || 'Head office'}</span><b>{money(r.amount, cur)}</b></li>)}</ul>
          </div>
        )}
      </div>
      {pay && <RepayModal customer={c} owed={d.owed} onClose={() => setPay(false)} />}
    </Modal>
  );
}

function EditModal({ customer, onClose, onSaved }) {
  const me = useMe();
  const hq = isHQ(me);
  const [v, setV] = useState(customer || { name: '', phone: '', type: 'regular', marketing_ok: false });
  const ok = v.name?.trim() && (!v.phone || phoneOk(v.phone));
  const save = () => {
    const row = saveCustomer({ ...cleanCustomer(v), ...(customer ? { id: customer.id } : {}) });
    toast.success(customer ? 'Customer updated' : 'Customer added');
    onSaved?.(row);
  };
  return (
    <Modal open wide onClose={onClose} title={customer ? `Edit ${customer.name}` : 'New customer'} footer={<Button className="w-full" disabled={!ok} onClick={save}>Save</Button>}>
      <CustomerForm value={v} onChange={setV} hq={hq} />
      {hq && v.type === 'key' && <Field label="Kind of key account" className="mt-3"><Select value={v.group || ''} onChange={(e) => setV({ ...v, group: e.target.value })}><option value="">—</option>{Object.entries(KEY_GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>}
      {hq && customer && <Button variant="ghost" size="sm" className="mt-3 text-rose-600" onClick={() => { saveCustomer({ ...customer, active: false }); toast.success('Customer hidden'); onClose(); }}>Hide this customer</Button>}
    </Modal>
  );
}

function SmsTab() {
  const { customers, sales, settings } = useCustomerData();
  const [seg, setSeg] = useState('all');
  const [health, setHealth] = useState(HEALTH[0]);
  const [area, setArea] = useState('');
  const [text, setText] = useState('Hello {name}, Capital O2 Natural Health: ');
  const [confirm, setConfirm] = useState(false);
  const al = { ...DEFAULT_ALERT_SETTINGS, ...(settings.alerts || {}) };
  const list = segment({ customers, sales, today: today(), id: seg, health, area });
  const len = plain(text.replaceAll('{name}', 'Akosua')).length;
  const parts = Math.max(1, Math.ceil(len / 160));
  const areas = breakdown(customers, 'area').map((x) => x.k).filter((x) => x !== 'Not given');
  const send = () => { textCustomers({ list, text, type: 'marketing' }); toast.success('Texts queued', `${list.length} customers`); setConfirm(false); };
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <p className="text-sm text-slate-500">Only customers who agreed to SMS offers are ever included. Texts go out from the server ({al.sms_on ? 'SMS on' : 'SMS is switched off in Alerts'}).</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Send to"><Select value={seg} onChange={(e) => setSeg(e.target.value)}>{Object.entries(SEGMENTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</Select></Field>
          {seg === 'health' && <Field label="Health interest"><Select value={health} onChange={(e) => setHealth(e.target.value)}>{HEALTH.map((h) => <option key={h}>{h}</option>)}</Select></Field>}
          {seg === 'area' && <Field label="Area / town"><Select value={area} onChange={(e) => setArea(e.target.value)}><option value="">Choose…</option>{areas.map((a) => <option key={a}>{a}</option>)}</Select></Field>}
        </div>
        <Field label="Message" hint={`{name} becomes their first name · ${len} characters · ${parts} SMS each`}>
          <textarea className="min-h-[110px] w-full rounded-xl border border-slate-200 bg-white p-3 text-[15px] outline-none focus:border-brand-500 dark:border-white/10 dark:bg-ink-900" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm"><b>{list.length}</b> customer{list.length === 1 ? '' : 's'} · about <b>{list.length * parts}</b> SMS</p>
          <Button disabled={!list.length || text.trim().length < 10} onClick={() => setConfirm(true)}><Send className="h-4 w-4" />Send</Button>
        </div>
      </Card>
      {confirm && (
        <Modal open onClose={() => setConfirm(false)} title="Send these texts?" footer={<Button className="w-full" onClick={send}>Yes, send to {list.length}</Button>}>
          <p className="text-sm">{list.length} customers will get:</p>
          <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">{plain(text.replaceAll('{name}', list[0]?.name.split(' ')[0] || 'Akosua'))}</p>
        </Modal>
      )}
    </div>
  );
}

function InsightTab() {
  const { customers } = useCustomerData();
  const live = customers.filter((c) => c.active !== false);
  const block = (title, rows) => (
    <Card className="p-4">
      <p className="mb-2 font-bold">{title}</p>
      <ul className="space-y-1.5 text-sm">
        {rows.slice(0, 8).map((r) => (
          <li key={r.k} className="flex items-center gap-2">
            <span className="w-40 shrink-0 truncate">{r.k}</span>
            <span className="h-2 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-white/5"><span className="block h-full rounded bg-brand-600" style={{ width: `${(r.n / Math.max(1, rows[0].n)) * 100}%` }} /></span>
            <span className="w-8 text-right font-semibold">{r.n}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
  if (!live.length) return <Card><Empty icon={PieChart} title="No customers yet" /></Card>;
  const pct = (f) => Math.round((live.filter(f).length / live.length) * 100);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Customers" value={num(live.length)} />
        <Stat label="Key accounts" value={num(live.filter((c) => c.type === 'key').length)} tone="amber" />
        <Stat label="Agreed to SMS" value={`${pct((c) => c.marketing_ok)}%`} />
        <Stat label="Have a phone" value={`${pct((c) => !!c.phone)}%`} />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {block('Where they live', breakdown(live, 'area'))}
        {block('How they heard of us', breakdown(live, 'heard'))}
        {block('Health interests (with consent)', breakdown(live.filter((c) => c.health_ok), 'health'))}
        {block('Gender', breakdown(live, 'gender').map((r) => ({ ...r, k: r.k === 'female' ? 'Female' : r.k === 'male' ? 'Male' : r.k })))}
      </div>
    </div>
  );
}

function SetupTab() {
  const me = useMe();
  const { settings, loyalty, credit, cur } = useCustomerData();
  const al = { ...DEFAULT_ALERT_SETTINGS, ...(settings.alerts || {}) };
  const [l, setL] = useState(loyalty);
  const [c, setC] = useState(credit);
  const [a, setA] = useState({ birthday_on: al.birthday_on, birthday_text: al.birthday_text, reminder_on: al.reminder_on, reminder_every: al.reminder_every });
  const owner = me.role === 'owner';
  const save = () => {
    put('settings', { ...settings, loyalty: { on: l.on, per: Number(l.per) || 10, value: Number(l.value) || 0, min_redeem: Number(l.min_redeem) || 0 }, credit: { limit: Number(c.limit) || 0, terms_days: Number(c.terms_days) || 30 }, alerts: { ...(settings.alerts || {}), ...a, reminder_every: Number(a.reminder_every) || 7 } });
    toast.success('Saved');
  };
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="flex items-center gap-2 font-bold"><Gift className="h-4 w-4" />Loyalty points</p>
        <Toggle checked={l.on} onChange={(x) => setL({ ...l, on: x })} label="Customers earn points" sub="Points are earned on every sale with the customer’s name on it." />
        {l.on && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={`1 point for every (${cur})`}><Input inputMode="decimal" value={l.per} onChange={(e) => setL({ ...l, per: e.target.value })} /></Field>
            <Field label={`1 point is worth (${cur})`}><Input inputMode="decimal" value={l.value} onChange={(e) => setL({ ...l, value: e.target.value })} /></Field>
            <Field label="Can use points from"><Input inputMode="numeric" value={l.min_redeem} onChange={(e) => setL({ ...l, min_redeem: e.target.value })} /></Field>
          </div>
        )}
      </Card>
      <Card className="p-4">
        <p className="mb-2 flex items-center gap-2 font-bold"><HandCoins className="h-4 w-4" />Credit (for customers without their own limit)</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={`Credit limit (${cur})`} hint="0 = no credit unless set on the customer"><Input inputMode="decimal" value={c.limit} onChange={(e) => setC({ ...c, limit: e.target.value })} /></Field>
          <Field label="Pay within (days)"><Input inputMode="numeric" value={c.terms_days} onChange={(e) => setC({ ...c, terms_days: e.target.value })} /></Field>
        </div>
      </Card>
      <Card className="p-4">
        <p className="flex items-center gap-2 font-bold"><Settings2 className="h-4 w-4" />Automatic texts to customers</p>
        <Toggle checked={a.birthday_on} onChange={(x) => setA({ ...a, birthday_on: x })} label="Birthday message" sub="Sent once on the day (after 9am) to customers who agreed to SMS." />
        {a.birthday_on && <Field label="Birthday text" hint="{name} becomes their first name"><Input value={a.birthday_text} onChange={(e) => setA({ ...a, birthday_text: e.target.value })} /></Field>}
        <Toggle checked={a.reminder_on} onChange={(x) => setA({ ...a, reminder_on: x })} label="Remind customers with overdue debt" sub="A polite SMS about money they owe — needs no SMS-offers consent." />
        {a.reminder_on && <Field label="Repeat every (days)"><Input inputMode="numeric" value={a.reminder_every} onChange={(e) => setA({ ...a, reminder_every: e.target.value })} /></Field>}
      </Card>
      {owner ? <Button className="w-full" onClick={save}>Save settings</Button> : <p className="text-xs text-slate-500">Only the owner can change these.</p>}
    </div>
  );
}
