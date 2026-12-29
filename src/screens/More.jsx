import { Link } from 'react-router-dom';
import { useState } from 'react';
import { LogOut, Moon, RefreshCw, Wallet, ClipboardList, Users, RotateCcw, ChevronRight, CloudUpload, Bell, Package, Truck, BarChart3, Receipt, Boxes, ClipboardCheck, MessageSquareText, KeyRound, Contact } from 'lucide-react';
import { notifyState, askNotify } from '../lib/notify';
import { AppLockSwitch } from '../components/AppLock';
import { Card, PageHead, Button, Avatar, Toggle, Modal, Field, Input } from '../components/ui';
import { useStore, useMe, sync, signOut, savePrefs, api } from '../data/store';
import { friendly } from '../lib/supabase';
import { toast } from '../components/toast';
import { pinOk } from '../lib/format';
import { useMaps } from '../lib/useData';
import { ROLES } from '../data/tables';
import { DEMO, VIDEO, APP_NAME, APP_SHORT, COMPANY } from '../config';
import { PAGE_FEATURE } from '../lib/features';
import { demo } from '../data/demo';
import { clearSaved } from '../lib/idbStorage';
import { ago } from '../lib/format';

export default function More() {
  const me = useMe();
  const maps = useMaps();
  const dark = useStore((s) => s.prefs.dark);
  const outbox = useStore((s) => s.outbox.length);
  const lastSync = useStore((s) => s.lastSync);
  const syncing = useStore((s) => s.syncing);
  const err = useStore((s) => s.syncError);
  const features = useStore((s) => s.device?.features);
  const links = [
    (me.role === 'attendant' || me.role === 'manager') && { to: '/dayend', icon: ClipboardList, label: 'Day-end totals' },
    me.role !== 'warehouse' && { to: '/expenses', icon: Wallet, label: 'Expenses' },
    me.role !== 'warehouse' && { to: '/customers', icon: Contact, label: 'Customers, debtors & loyalty' },
    { to: '/counts', icon: ClipboardCheck, label: 'Stock checks (counts & write-offs)' },
    me.role === 'manager' && { to: '/reports', icon: BarChart3, label: 'Sales reports' },
    me.role === 'owner' && { to: '/sales', icon: Receipt, label: 'Sales list' },
    me.role === 'owner' && { to: '/stock', icon: Boxes, label: 'Stock' },
    me.role === 'owner' && { to: '/products', icon: Package, label: 'Products' },
    me.role === 'owner' && { to: '/team', icon: Users, label: 'Shops & staff' },
    me.role === 'owner' && { to: '/alerts', icon: MessageSquareText, label: 'SMS & WhatsApp alerts' },
    me.role === 'attendant' && { to: '/transfers', icon: Truck, label: 'Deliveries to my shop' },
    me.role === 'manager' && { to: '/stock', icon: Package, label: 'Stock in my shop' },
  ].filter(Boolean).filter((l) => features?.[PAGE_FEATURE[l.to]] !== false);
  return (
    <div className="animate-fade-in space-y-4">
      <PageHead title="More" />
      <Card className="flex items-center gap-3 p-4">
        <Avatar name={me.name} className="h-12 w-12" />
        <div><p className="font-bold">{me.name}</p><p className="text-xs text-slate-500">{ROLES[me.role].label}{me.shop_id ? ` · ${maps.shops[me.shop_id]?.name}` : ''} · {me.phone}</p></div>
      </Card>
      {links.length > 0 && (
        <Card>
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="flex items-center gap-3 border-b border-slate-100 p-4 text-sm font-semibold last:border-0 dark:border-white/5"><l.icon className="h-5 w-5 text-brand-600" />{l.label}<ChevronRight className="ml-auto h-4 w-4 text-slate-400" /></Link>
          ))}
        </Card>
      )}
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Sync</p>
            <p className="text-xs text-slate-500">Last synced {ago(lastSync)}{outbox ? ` · ${outbox} change(s) waiting to send` : ' · nothing waiting'}</p>
            {err && <p className="text-xs text-rose-600">{err}</p>}
          </div>
          <Button size="sm" variant="soft" loading={syncing} onClick={sync}>{outbox ? <CloudUpload className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}Sync now</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Everything works without internet. Sales and changes are kept on this phone and sent automatically when you're back online.</p>
      </Card>
      <NotifyCard />
      <Card className="px-4">
        <Toggle checked={!!dark} onChange={(d) => savePrefs({ dark: d })} label={<span className="flex items-center gap-2"><Moon className="h-4 w-4" />Dark mode</span>} />
        <AppLockSwitch user={me} appName={APP_SHORT} />
      </Card>
      <div className="grid gap-2">
        {(!DEMO || VIDEO) && me.role === 'manager' && <ShopStaff me={me} />}
        {(!DEMO || VIDEO) && <ChangePin />}
        <Button variant="outline" size="lg" onClick={signOut}><LogOut className="h-5 w-5" />Sign out</Button>
        {DEMO && !VIDEO && <Button variant="ghost" onClick={async () => { if (confirm('Start the demo again with fresh sample data?')) { await demo.reset(); await clearSaved((k) => k === 'o2stock-demo'); location.reload(); } }}><RotateCcw className="h-4 w-4" />Reset demo data</Button>}
      </div>
      <p className="text-center text-xs text-slate-400">{APP_NAME} · {COMPANY}</p>
    </div>
  );
}

function NotifyCard() {
  const [state, setState] = useState(notifyState());
  if (state === 'native' || state === 'unsupported') return null;
  return (
    <Card className="flex items-center justify-between gap-3 p-4">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4" />Notifications</p>
        <p className="text-xs text-slate-500">{state === 'granted' ? 'On — you will be told about deliveries, requests and differences.' : state === 'denied' ? 'Blocked in this browser. Allow them in the browser’s site settings.' : 'Get a phone alert when stock is sent to your shop or a shop asks for stock.'}</p>
      </div>
      {state === 'default' && <Button size="sm" onClick={async () => setState(await askNotify())}>Turn on</Button>}
    </Card>
  );
}

function ChangePin() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ pin: '', pin2: '' });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!pinOk(f.pin)) return toast.error('Choose a PIN', '4 to 6 digits');
    if (f.pin !== f.pin2) return toast.error('The two PINs are different');
    setBusy(true);
    try { await api.changeMyPin(f.pin); toast.success('PIN changed', 'Use the new PIN next time you sign in.'); setOpen(false); setF({ pin: '', pin2: '' }); } catch (e) { toast.error('Could not change the PIN', friendly(e)); } finally { setBusy(false); }
  };
  const inp = (k) => <Input type="password" inputMode="numeric" maxLength={6} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} />;
  return (
    <>
      <Button variant="outline" size="lg" onClick={() => setOpen(true)}><KeyRound className="h-5 w-5" />Change my PIN</Button>
      {open && (
        <Modal open title="Change my PIN" onClose={() => setOpen(false)} footer={<Button className="w-full" loading={busy} onClick={go}>Save new PIN</Button>}>
          <div className="space-y-3"><Field label="New PIN (4 to 6 digits)">{inp('pin')}</Field><Field label="Type it again">{inp('pin2')}</Field><p className="text-xs text-slate-500">Only you will know it. Needs internet.</p></div>
        </Modal>
      )}
    </>
  );
}

/** A shop manager gives their own attendants a new one-time starting PIN (e.g. a forgotten PIN). */
function ShopStaff({ me }) {
  const staff = useStore((s) => s.db.staff).filter((x) => x.role === 'attendant' && x.shop_id === me.shop_id && x.active !== false);
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  if (!staff.length) return null;
  const make = () => { for (;;) { const p = String(Math.floor(100000 + Math.random() * 900000)); if (!/^(\d)\1+$/.test(p) && !'0123456789'.includes(p) && !'9876543210'.includes(p)) return p; } };
  const go = async () => {
    setBusy(true);
    try { await api.setPin(who.id, pin); await sync(); toast.success('Starting PIN set', `${who.name} signs in with ${pin} once, then chooses their own.`); setWho(null); } catch (e) { toast.error('Could not set the PIN', friendly(e)); } finally { setBusy(false); }
  };
  return (
    <Card className="p-4">
      <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4" />My shop staff</p>
      <p className="mb-2 text-xs text-slate-500">Someone forgot their PIN and can’t get the text? Give them a new starting PIN.</p>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {staff.map((x) => (
          <li key={x.id} className="flex items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{x.name} <span className="text-xs text-slate-500">{x.phone}{x.pin_temp ? ' · has not chosen own PIN yet' : ''}</span></span>
            <Button size="sm" variant="soft" onClick={() => { setWho(x); setPin(make()); }}>New PIN</Button>
          </li>
        ))}
      </ul>
      {who && (
        <Modal open title={`New starting PIN for ${who.name}`} onClose={() => setWho(null)} footer={<Button className="w-full" loading={busy} onClick={go}>Set starting PIN</Button>}>
          <p className="text-sm">Tell {who.name.split(' ')[0]} this PIN in person:</p>
          <p className="my-3 text-center text-3xl font-black tracking-[.3em]">{pin}</p>
          <p className="text-xs text-slate-500">Their old PIN stops working. They sign in with this once and must then choose their own. Needs internet.</p>
        </Modal>
      )}
    </Card>
  );
}
