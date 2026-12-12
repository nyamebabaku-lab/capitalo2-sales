import { useState } from 'react';
import { Plus, Pencil, Store, Warehouse, Users } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Field, Modal, Pill, Avatar, Toggle } from '../components/ui';
import { toast } from '../components/toast';
import { useDb, put, kick, flush, api } from '../data/store';
import { friendly } from '../lib/supabase';
import { ROLES } from '../data/tables';
import { DEMO, VIDEO } from '../config';
import { DEMO_PIN } from '../data/demo';
import { cleanPhone, phoneOk, pinOk } from '../lib/format';

export default function Team() {
  const shops = useDb('shops');
  const staff = useDb('staff');
  const [shop, setShop] = useState(null);
  const [person, setPerson] = useState(null);
  const sorted = [...shops].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'warehouse' ? -1 : 1));
  return (
    <div className="animate-fade-in space-y-6">
      <section>
        <PageHead title="Shops & warehouse" sub={`${shops.filter((s) => s.kind === 'shop' && s.active !== false).length} shops`} right={<Button onClick={() => setShop({ kind: 'shop' })}><Plus className="h-4 w-4" />Add</Button>} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sorted.map((s) => (
            <Card key={s.id} className={`flex items-center gap-3 p-4 ${s.active === false ? 'opacity-60' : ''}`}>
              <span className="rounded-xl bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{s.kind === 'warehouse' ? <Warehouse className="h-5 w-5" /> : <Store className="h-5 w-5" />}</span>
              <div className="min-w-0 flex-1"><p className="font-semibold">{s.name}</p><p className="truncate text-xs text-slate-500">{s.area}{s.phone ? ` · ${s.phone}` : ''}</p></div>
              <span className="text-xs text-slate-500">{staff.filter((p) => p.shop_id === s.id && p.active !== false).length} staff</span>
              <Button size="sm" variant="ghost" onClick={() => setShop(s)} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
            </Card>
          ))}
        </div>
      </section>
      <section>
        <PageHead title="Staff" sub={`${staff.filter((s) => s.active !== false).length} active`} right={<Button onClick={() => setPerson({ role: 'attendant' })}><Plus className="h-4 w-4" />Add</Button>} />
        <Card>
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {[...staff].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
              <li key={p.id} className={`flex items-center gap-3 p-4 ${p.active === false ? 'opacity-50' : ''}`}>
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1"><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-500">{p.phone} · {shops.find((s) => s.id === p.shop_id)?.name || 'All shops'}</p></div>
                <Pill tone={p.role === 'owner' ? 'brand' : 'gray'}>{ROLES[p.role]?.short}</Pill>
                {p.active === false && <Pill tone="out">Off</Pill>}
                <Button size="sm" variant="ghost" onClick={() => setPerson(p)} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        </Card>
      </section>
      {shop && <ShopModal shop={shop} onClose={() => setShop(null)} />}
      {person && <StaffModal person={person} shops={sorted} staff={staff} onClose={() => setPerson(null)} />}
    </div>
  );
}

function ShopModal({ shop, onClose }) {
  const [f, setF] = useState({ name: '', area: '', phone: '', kind: 'shop', active: true, ...shop });
  return (
    <Modal open onClose={onClose} title={shop.id ? 'Edit location' : 'New location'} footer={<Button className="w-full" disabled={!f.name.trim()} onClick={() => { put('shops', { ...f, name: f.name.trim() }); kick(); toast.success('Saved'); onClose(); }}>Save</Button>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Tema Shop" /></Field>
        <Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="shop">Shop (sells to customers)</option><option value="warehouse">Warehouse (supplies shops)</option></Select></Field>
        <Field label="Area / address"><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></Field>
        <Field label="Phone"><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Toggle checked={f.active !== false} onChange={(a) => setF({ ...f, active: a })} label="Open" sub="Closed locations are hidden from lists and alerts." />
      </div>
    </Modal>
  );
}

/** A random starting PIN that passes the 'too easy' check. */
const startPin = () => { for (;;) { const p = String(Math.floor(100000 + Math.random() * 900000)); if (!/^(\d)\1+$/.test(p) && !'0123456789'.includes(p) && !'9876543210'.includes(p)) return p; } };

function StaffModal({ person, shops, staff, onClose }) {
  const [f, setF] = useState({ name: '', phone: '', role: 'attendant', shop_id: '', active: true, ...person });
  const needsShop = f.role !== 'owner';
  const pool = shops.filter((s) => (f.role === 'warehouse' ? s.kind === 'warehouse' : s.kind === 'shop'));
  const dup = staff.some((s) => s.id !== person.id && cleanPhone(s.phone) === cleanPhone(f.phone));
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  // Live: a new person, or a new phone number, needs a PIN (their sign-in is phone + PIN).
  const phoneChanged = person.id && cleanPhone(person.phone) !== cleanPhone(f.phone);
  const needPin = (!DEMO || VIDEO) && (!person.id || phoneChanged);
  const ok = f.name.trim() && phoneOk(f.phone) && !dup && (!needsShop || f.shop_id) && (pin ? pinOk(pin) : !needPin);
  const save = async () => {
    const row = put('staff', { ...f, name: f.name.trim(), phone: cleanPhone(f.phone), shop_id: needsShop ? f.shop_id : null, created_at: f.created_at || new Date().toISOString(), ...((!DEMO || VIDEO) && pin ? { pin_temp: true } : {}) });
    if (DEMO || !pin) {
      kick();
      toast.success('Saved', DEMO && !VIDEO && !person.id ? `They sign in with ${cleanPhone(f.phone)} and PIN ${DEMO_PIN}` : undefined);
      return onClose();
    }
    setBusy(true);
    try {
      await flush();
      await api.setPin(row.id, pin);
      toast.success('Saved', `${f.name.trim()} signs in with ${cleanPhone(f.phone)} and starting PIN ${pin} once, then chooses their own PIN.`);
      onClose();
    } catch (e) {
      toast.error('Saved, but the PIN was not set', `${friendly(e)} Open this person again to set it when you have internet.`);
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={person.id ? 'Edit staff' : 'Add staff'} footer={<Button className="w-full" disabled={!ok} loading={busy} onClick={save}>Save</Button>}>
      <div className="space-y-3">
        <Field label="Full name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone number" error={dup ? 'Someone already has this number' : undefined}><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="024 123 4567" /></Field>
        <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, shop_id: '' })}>{Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</Select></Field>
        {needsShop && <Field label={f.role === 'warehouse' ? 'Warehouse' : 'Shop'}><Select value={f.shop_id || ''} onChange={(e) => setF({ ...f, shop_id: e.target.value })}><option value="">Choose…</option>{pool.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        <Toggle checked={f.active !== false} onChange={(a) => setF({ ...f, active: a })} label="Can sign in" sub="Turn off when someone leaves." />
        {(!DEMO || VIDEO) && (
          <Field label={needPin ? 'Starting PIN (used once)' : 'Forgot their PIN? Give a new starting PIN'} hint="They sign in with it once, then must choose their own PIN that only they know.">
            <div className="flex gap-2">
              <Input inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder={needPin ? '' : 'leave empty to keep their PIN'} />
              <Button type="button" variant="outline" onClick={() => setPin(startPin())}>Make one</Button>
            </div>
          </Field>
        )}
        {(!DEMO || VIDEO) && person.id && person.pin_temp && <p className="text-xs text-amber-700">Has not chosen their own PIN yet.</p>}
        {!person.id && DEMO && !VIDEO && <p className="flex items-center gap-2 text-xs text-slate-500"><Users className="h-4 w-4" />Demo: new staff sign in with PIN {DEMO_PIN}.</p>}
      </div>
    </Modal>
  );
}
