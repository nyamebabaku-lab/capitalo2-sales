import { useState } from 'react';
import { UserPlus, X, Search, Star } from 'lucide-react';
import { Button, Input, Field, Select, Toggle, Pill } from './ui';
import { useDb, saveCustomer } from '../data/store';
import { phoneOk, cleanPhone } from '../lib/format';
import { HEARD, HEALTH, GENDERS } from '../lib/customers';

/** The customer data a shop collects. `full` adds the optional extras (birthday, health, how they heard). */
export function CustomerForm({ value, onChange, full = true, hq = false }) {
  const v = value;
  const set = (k, x) => onChange({ ...v, [k]: x });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name"><Input value={v.name || ''} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Phone" error={v.phone && !phoneOk(v.phone) ? '10 digits, e.g. 0241234567' : null}><Input inputMode="tel" value={v.phone || ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Area / town"><Input value={v.area || ''} onChange={(e) => set('area', e.target.value)} placeholder="e.g. Madina" /></Field>
        <Field label="Address / landmark"><Input value={v.address || ''} onChange={(e) => set('address', e.target.value)} /></Field>
      </div>
      {full && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Birthday" hint="Day and month are enough"><Input type="date" value={v.birthday?.length === 10 ? v.birthday : ''} onChange={(e) => set('birthday', e.target.value)} /></Field>
            <Field label="Gender"><Select value={v.gender || ''} onChange={(e) => set('gender', e.target.value)}><option value="">—</option>{Object.entries(GENDERS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="How did they hear of us?"><Select value={v.heard || ''} onChange={(e) => set('heard', e.target.value)}><option value="">—</option>{HEARD.map((h) => <option key={h}>{h}</option>)}</Select></Field>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
            <Toggle checked={!!v.health_ok} onChange={(x) => onChange({ ...v, health_ok: x, health: x ? v.health || [] : [] })} label="Customer agreed to share health interests" sub="Private. Only managers, accounts and the owner can see it. Used to suggest the right products." />
            {v.health_ok && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {HEALTH.map((h) => { const on = (v.health || []).includes(h); return <button type="button" key={h} onClick={() => set('health', on ? v.health.filter((x) => x !== h) : [...(v.health || []), h])} className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${on ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-white/10'}`}>{h}</button>; })}
              </div>
            )}
          </div>
        </>
      )}
      <Toggle checked={!!v.marketing_ok} onChange={(x) => set('marketing_ok', x)} label="Customer agreed to receive SMS offers and birthday messages" sub="Ask them. Without a yes they only get texts about money they owe." />
      {hq && (
        <div className="grid gap-3 rounded-xl border border-amber-200 p-3 sm:grid-cols-2 dark:border-amber-500/30">
          <Field label="Account type"><Select value={v.type || 'regular'} onChange={(e) => set('type', e.target.value)}><option value="regular">Regular customer</option><option value="key">Key account</option></Select></Field>
          {v.type === 'key' && <Field label="Special price" hint="Percent off every sale"><Input inputMode="decimal" value={v.price_off ?? ''} onChange={(e) => set('price_off', e.target.value)} placeholder="e.g. 10" /></Field>}
          <Field label="Credit limit" hint="0 = no credit"><Input inputMode="decimal" value={v.credit_limit ?? ''} onChange={(e) => set('credit_limit', e.target.value)} placeholder="default" /></Field>
          <Field label="Pay within (days)"><Input inputMode="numeric" value={v.terms_days ?? ''} onChange={(e) => set('terms_days', e.target.value)} placeholder="default" /></Field>
        </div>
      )}
    </div>
  );
}

export const cleanCustomer = (v) => {
  const n = (x) => (x === '' || x == null ? undefined : Number(x));
  return { ...v, phone: cleanPhone(v.phone || ''), price_off: v.type === 'key' ? n(v.price_off) : undefined, credit_limit: n(v.credit_limit), terms_days: n(v.terms_days), health: v.health_ok ? v.health || [] : [] };
};

/** Pick a customer for a sale (search by name or phone), or add a new one on the spot. */
export function CustomerPicker({ value, onChange }) {
  const customers = useDb('customers');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(null);
  const cur = customers.find((c) => c.id === value);
  if (cur) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm dark:bg-brand-500/10">
        <span className="min-w-0 flex-1 truncate font-semibold">{cur.name}{cur.phone ? <span className="font-normal text-slate-500"> · {cur.phone}</span> : null}</span>
        {cur.type === 'key' && <Pill tone="brand"><Star className="mr-0.5 h-3 w-3" />Key</Pill>}
        <button onClick={() => onChange('')} className="p-1 text-slate-400" aria-label="Remove customer"><X className="h-4 w-4" /></button>
      </div>
    );
  }
  if (adding) {
    const ok = adding.name?.trim() && (!adding.phone || phoneOk(adding.phone));
    return (
      <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
        <CustomerForm value={adding} onChange={setAdding} full={false} />
        <div className="flex gap-2"><Button size="sm" disabled={!ok} onClick={() => { const c = saveCustomer({ ...cleanCustomer(adding), type: 'regular' }); onChange(c.id); setAdding(null); }}>Add customer</Button><Button size="sm" variant="ghost" onClick={() => setAdding(null)}>Cancel</Button></div>
      </div>
    );
  }
  const t = q.trim().toLowerCase();
  const hits = t ? customers.filter((c) => c.active !== false && `${c.name} ${c.phone}`.toLowerCase().includes(t)).slice(0, 6) : [];
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" /><Input className="pl-10" placeholder="Customer name or phone (optional)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Button variant="outline" onClick={() => setAdding({ name: /\d/.test(q) ? '' : q, phone: /\d/.test(q) ? q : '', marketing_ok: false })} aria-label="New customer"><UserPlus className="h-4 w-4" /></Button>
      </div>
      {hits.length > 0 && (
        <ul className="mt-1 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200 dark:divide-white/5 dark:ring-white/10">
          {hits.map((c) => <li key={c.id}><button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={() => { onChange(c.id); setQ(''); }}><span className="flex-1 truncate">{c.name} <span className="text-slate-500">{c.phone}</span></span>{c.type === 'key' && <Star className="h-3.5 w-3.5 text-amber-500" />}</button></li>)}
        </ul>
      )}
    </div>
  );
}
