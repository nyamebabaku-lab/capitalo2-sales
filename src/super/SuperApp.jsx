// Super Admin (the developer, above the company owner): every device using Capital O2 Daily Sales Returns —
// approve, block, lock, switch features, sign out / wipe remotely, and publish app updates.
// Talks to Supabase directly (no offline queue): these are live controls.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Smartphone, Monitor, Globe, RefreshCw, LogOut, Search, Ban, Check, Trash2, Eraser, Upload, Lock, SlidersHorizontal, Rocket, KeyRound } from 'lucide-react';
import { Card, Button, Input, Select, Field, Modal, Pill, Segment, Empty, Toggle, Stat, Toasts, cx } from '../components/ui';
import { toast } from '../components/toast';
import { AppLock, AppLockSwitch } from '../components/AppLock';
import { FullLogo, BrandBackdrop } from '../components/Logo';
import { supabase, friendly } from '../lib/supabase';
import { FEATURES } from '../lib/device';
import { ROLES } from '../data/tables';
import { cleanPhone, phoneOk, pinOk, ago } from '../lib/format';

const SUPER_DOMAIN = 'super.o2stock.app';
const db = () => { if (!supabase) throw new Error('Not connected to the server.'); return supabase; };
const ok = ({ data, error }) => { if (error) throw error; return data; };
const APPS = { shop: 'Shop app', manager: 'Manager app', desktop: 'Windows app', web: 'Web / iPhone' };
const STATUS = { pending: { label: 'Waiting', tone: 'low' }, approved: { label: 'Approved', tone: 'ok' }, blocked: { label: 'Blocked', tone: 'out' } };
const online = (d) => d.last_seen && Date.now() - Date.parse(d.last_seen) < 10 * 60_000;
const AppIcon = ({ app, className }) => { const I = app === 'desktop' ? Monitor : app === 'web' ? Globe : Smartphone; return <I className={className} />; };

export default function SuperApp() {
  const [session, setSession] = useState(undefined);
  const [isSuper, setIsSuper] = useState(null);
  useEffect(() => {
    if (!supabase) return setSession(null);
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) return setIsSuper(null);
    db().from('super_admins').select('user_id').eq('user_id', session.user.id).then(({ data }) => setIsSuper(!!data?.length));
  }, [session]);
  let body;
  if (session === undefined || (session && isSuper === null)) body = <Shell title="Loading…" />;
  else if (!session) body = <SuperLogin />;
  else if (!isSuper) body = <Shell title="Not a Super Admin" sub="This account cannot use the Super Admin app."><Button size="lg" variant="outline" className="w-full !bg-transparent !text-white" onClick={() => supabase.auth.signOut()}><LogOut className="h-5 w-5" />Sign out</Button></Shell>;
  else body = <Console />;
  const user = session === undefined ? undefined : session ? { id: session.user.id } : null;
  return <><AppLock user={user} appName="O2 Super Admin" color="#1a431e" onSignOut={() => supabase.auth.signOut({ scope: 'local' })}>{body}</AppLock><Toasts /></>;
}

function Shell({ title, sub, children }) {
  return (
    <div className="min-h-screen bg-brand-950 text-white">
      <BrandBackdrop strong />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-10 pt-[max(3rem,env(safe-area-inset-top))]">
        <FullLogo className="h-20 max-w-full" />
        <p className="mt-4 flex items-center gap-2 text-lg font-extrabold"><ShieldCheck className="h-5 w-5 text-accent-300" />Super Admin</p>
        <h1 className="mt-6 text-2xl font-extrabold">{title}</h1>
        {sub && <p className="mt-1 text-sm text-brand-100/70">{sub}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

const dark = '!border-white/10 !bg-white/5 !text-white placeholder:text-brand-100/40';
function SuperLogin() {
  const [setup, setSetup] = useState(false);
  const [f, setF] = useState({ phone: '', pin: '', code: '', name: '', pin2: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase?.rpc('super_exists').then(({ data }) => setSetup(data === false)); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: k === 'phone' || k === 'name' || k === 'code' ? e.target.value : e.target.value.replace(/\D/g, '') });
  const signIn = async (e) => {
    e?.preventDefault();
    if (!phoneOk(f.phone) || !pinOk(f.pin)) return toast.error('Enter your phone number and PIN');
    setBusy(true);
    try { ok(await db().auth.signInWithPassword({ email: `${cleanPhone(f.phone)}@${SUPER_DOMAIN}`, password: `o2s-${f.pin}` })); } catch (err) { toast.error('Could not sign in', friendly(err)); } finally { setBusy(false); }
  };
  const create = async (e) => {
    e?.preventDefault();
    if (!f.code.trim() || !f.name.trim() || !phoneOk(f.phone)) return toast.error('Fill in every box');
    if (!pinOk(f.pin) || f.pin.length < 6) return toast.error('Choose a 6-digit PIN');
    if (f.pin !== f.pin2) return toast.error('The two PINs are different');
    setBusy(true);
    try {
      const { error } = await db().functions.invoke('o2stock-staff', { body: { action: 'super_setup', code: f.code, name: f.name.trim(), phone: cleanPhone(f.phone), pin: f.pin } });
      if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { /* keep */ } throw new Error(m); }
      await signIn();
    } catch (err) { toast.error('Could not create the Super Admin', friendly(err)); } finally { setBusy(false); }
  };
  const fld = (k, label, p = {}) => <Field label={<span className="text-brand-100/80">{label}</span>}><Input className={dark} value={f[k]} onChange={set(k)} {...p} /></Field>;
  return setup ? (
    <Shell title="First-time set-up" sub="Create the Super Admin account. Needs the Super Admin set-up code.">
      <form onSubmit={create} className="space-y-3">
        {fld('code', 'Super Admin set-up code', { autoCapitalize: 'characters' })}
        {fld('name', 'Your name')}
        {fld('phone', 'Phone number', { inputMode: 'tel', placeholder: '024 123 4567' })}
        {fld('pin', '6-digit PIN', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
        {fld('pin2', 'Type the PIN again', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
        <Button size="lg" className="w-full !bg-accent-500 !text-brand-950" loading={busy}><KeyRound className="h-5 w-5" />Create Super Admin</Button>
      </form>
    </Shell>
  ) : (
    <Shell title="Sign in" sub="Super Admin only.">
      <form onSubmit={signIn} className="space-y-3">
        {fld('phone', 'Phone number', { inputMode: 'tel', placeholder: '024 123 4567', autoComplete: 'tel' })}
        {fld('pin', 'PIN', { type: 'password', inputMode: 'numeric', maxLength: 6, autoComplete: 'current-password' })}
        <Button size="lg" className="w-full !bg-accent-500 !text-brand-950" loading={busy}>Sign in</Button>
      </form>
    </Shell>
  );
}

// ------------------------------------------------------------------ console
function useData() {
  const [state, setState] = useState({ devices: [], staff: [], shops: [], releases: [], control: null, loading: true });
  const load = useCallback(async () => {
    try {
      const [d, st, sh, r, c] = await Promise.all([
        db().from('devices').select('id, data'), db().from('staff').select('id, data'), db().from('shops').select('id, data'),
        db().from('releases').select('id, data, server_ts').order('server_ts', { ascending: false }), db().from('control').select('id, data').eq('id', 'control'),
      ].map((q) => q.then(ok)));
      const un = (rows) => rows.map((x) => ({ ...x.data, id: x.id }));
      setState({ devices: un(d), staff: un(st), shops: un(sh), releases: un(r), control: c[0]?.data || {}, loading: false });
    } catch (e) { toast.error('Could not load', friendly(e)); setState((s) => ({ ...s, loading: false })); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);
  return [state, load];
}

async function saveDevice(dev, patch) {
  const { id, ...data } = dev;
  ok(await db().from('devices').update({ data: { ...data, ...patch } }).eq('id', id));
}
async function saveControl(control, patch) {
  ok(await db().from('control').update({ data: { ...control, ...patch } }).eq('id', 'control'));
}

function Console() {
  const [data, reload] = useData();
  const [tab, setTab] = useState('devices');
  const pending = data.devices.filter((d) => d.status === 'pending').length;
  return (
    <div className="min-h-screen bg-stone-50 dark:bg-ink-950">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-brand-950 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <ShieldCheck className="h-6 w-6 text-accent-300" />
        <div className="min-w-0 flex-1"><p className="font-extrabold leading-tight">Super Admin</p><p className="text-xs text-white/60">Capital O2 Daily Sales Returns</p></div>
        <button onClick={reload} className="rounded-lg p-2 hover:bg-white/10" aria-label="Refresh"><RefreshCw className={cx('h-5 w-5', data.loading && 'animate-spin')} /></button>
        <button onClick={() => supabase.auth.signOut()} className="rounded-lg p-2 hover:bg-white/10" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
      </header>
      <main className="mx-auto max-w-4xl p-4">
        <div className="mb-4 overflow-x-auto"><Segment value={tab} onChange={setTab} options={[{ id: 'devices', label: `Devices${pending ? ` · ${pending} waiting` : ''}` }, { id: 'updates', label: 'Updates' }, { id: 'controls', label: 'Controls' }]} /></div>
        {tab === 'devices' && <Devices data={data} reload={reload} />}
        {tab === 'updates' && <Updates data={data} reload={reload} />}
        {tab === 'controls' && <Controls data={data} reload={reload} />}
        <div className="mt-6 px-1"><SuperLock /></div>
      </main>
    </div>
  );
}

function SuperLock() {
  const [id, setId] = useState(null);
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setId(data.session?.user.id)); }, []);
  return <AppLockSwitch user={id ? { id } : null} appName="O2 Super Admin" />;
}

function Devices({ data, reload }) {
  const [f, setF] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const shops = Object.fromEntries(data.shops.map((s) => [s.id, s]));
  const latest = useMemo(() => Object.fromEntries(Object.keys(APPS).map((a) => [a, data.releases.find((r) => r.app === a)])), [data.releases]);
  const t = q.trim().toLowerCase();
  const list = data.devices
    .filter((d) => (f === 'all' || (f === 'online' ? online(d) : f === 'old' ? latest[d.app] && Number(d.build || 0) < Number(latest[d.app].code) : d.status === f)))
    .filter((d) => !t || `${d.name || ''} ${d.model} ${d.staff_name} ${shops[d.shop_id]?.name || ''} ${d.id}`.toLowerCase().includes(t))
    .sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0) || (b.last_seen || '').localeCompare(a.last_seen || ''));
  const n = (fn) => data.devices.filter(fn).length;
  const cur = open && data.devices.find((d) => d.id === open);
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Devices" value={n(() => true)} icon={Smartphone} />
        <Stat label="Online now" value={n(online)} tone="green" />
        <Stat label="Waiting approval" value={n((d) => d.status === 'pending')} tone="amber" />
        <Stat label="Blocked" value={n((d) => d.status === 'blocked')} tone="rose" />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" /><Input className="pl-10" placeholder="Name, phone model, staff, shop, code" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select className="!w-44" value={f} onChange={(e) => setF(e.target.value)} aria-label="Show"><option value="all">All devices</option><option value="pending">Waiting approval</option><option value="approved">Approved</option><option value="blocked">Blocked</option><option value="online">Online now</option><option value="old">Old app version</option></Select>
      </div>
      {!list.length ? <Card><Empty icon={Smartphone} title={data.devices.length ? 'No devices match' : 'No devices yet'}>Devices appear here the first time someone signs in on them (version 1.0.3 or newer).</Empty></Card> : (
        <Card className="divide-y divide-slate-100 dark:divide-white/5">
          {list.map((d) => (
            <button key={d.id} onClick={() => setOpen(d.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
              <span className="relative"><AppIcon app={d.app} className="h-8 w-8 rounded-lg bg-slate-100 p-1.5 text-slate-600 dark:bg-white/5" />{online(d) && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{d.name || d.model || 'Device'} <span className="font-normal text-slate-500">· {APPS[d.app] || d.app}</span></span>
                <span className="block truncate text-xs text-slate-500">{d.staff_name || '—'}{d.role ? ` (${ROLES[d.role]?.short || d.role})` : ''}{shops[d.shop_id] ? ` · ${shops[d.shop_id].name}` : ''} · v{d.version} · {d.last_seen ? ago(d.last_seen) : 'never'}</span>
              </span>
              <Pill tone={STATUS[d.status]?.tone}>{STATUS[d.status]?.label || d.status}</Pill>
            </button>
          ))}
        </Card>
      )}
      {cur && <DeviceModal d={cur} data={data} onClose={() => setOpen(null)} reload={reload} />}
    </>
  );
}

function DeviceModal({ d, data, onClose, reload }) {
  const [name, setName] = useState(d.name || '');
  const [lockShop, setLockShop] = useState(d.lock?.shop_id || '');
  const [lockStaff, setLockStaff] = useState(d.lock?.staff_ids || []);
  const [feat, setFeat] = useState(d.features || {});
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const shops = data.shops.filter((s) => s.active !== false);
  const people = data.staff.filter((s) => s.active !== false && (!lockShop || s.shop_id === lockShop));
  const act = async (label, patch, done) => {
    setBusy(label);
    try { await saveDevice(d, patch); toast.success(done); await reload(); setConfirm(null); } catch (e) { toast.error('Could not save', friendly(e)); } finally { setBusy(''); }
  };
  const del = async () => { setBusy('del'); try { ok(await db().from('devices').delete().eq('id', d.id)); toast.success('Device removed', 'If it is used again it appears as a new device.'); await reload(); onClose(); } catch (e) { toast.error('Could not delete', friendly(e)); } finally { setBusy(''); } };
  const now = new Date().toISOString();
  const code = d.id.replace(/-/g, '').slice(0, 8).toUpperCase().replace(/(.{4})/, '$1-');
  return (
    <Modal open wide onClose={onClose} title={d.name || d.model || 'Device'}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={STATUS[d.status]?.tone}>{STATUS[d.status]?.label}</Pill>
          {online(d) && <Pill tone="ok">Online</Pill>}
          <span className="font-mono text-xs text-slate-500">Code {code}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
          {[['App', APPS[d.app] || d.app], ['Version', `${d.version || '—'} (build ${d.build || 0})`], ['Device', [d.model, d.os].filter(Boolean).join(' · ')], ['Signed in', d.staff_name ? `${d.staff_name} (${ROLES[d.role]?.short || d.role})` : '—'], ['Shop', data.shops.find((s) => s.id === d.shop_id)?.name || '—'], ['First seen', d.first_seen ? ago(d.first_seen) : '—'], ['Last seen', d.last_seen ? ago(d.last_seen) : '—'], ['Last wipe', d.last_wipe ? ago(d.last_wipe) : '—'], ['Waiting', Object.keys(d.commands || {}).join(', ') || '—']].map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
        </dl>
        <div className="flex flex-wrap gap-2">
          {d.status !== 'approved' && <Button size="sm" loading={busy === 'ok'} onClick={() => act('ok', { status: 'approved' }, 'Device approved')}><Check className="h-4 w-4" />{d.status === 'blocked' ? 'Unblock' : 'Approve'}</Button>}
          {d.status !== 'blocked' && <Button size="sm" variant="danger" onClick={() => setConfirm('block')}><Ban className="h-4 w-4" />Block</Button>}
          <Button size="sm" variant="outline" onClick={() => setConfirm('signout')}><LogOut className="h-4 w-4" />Sign out</Button>
          <Button size="sm" variant="outline" className="!text-rose-600" onClick={() => setConfirm('wipe')}><Eraser className="h-4 w-4" />Wipe app data</Button>
          <Button size="sm" variant="ghost" className="!text-rose-600" onClick={() => setConfirm('delete')}><Trash2 className="h-4 w-4" />Delete record</Button>
        </div>
        <Field label="Name for this device" hint="e.g. Osu counter phone"><div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} /><Button variant="outline" loading={busy === 'name'} onClick={() => act('name', { name: name.trim() }, 'Name saved')}>Save</Button></div></Field>
        <Card className="space-y-3 p-3">
          <p className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4" />Lock this device</p>
          <Field label="Only for this shop"><Select value={lockShop} onChange={(e) => { setLockShop(e.target.value); setLockStaff([]); }}><option value="">Any shop</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-500">Only these people (none ticked = anyone{lockShop ? ' in that shop' : ''})</p>
            <div className="flex flex-wrap gap-1.5">{people.map((p) => { const on = lockStaff.includes(p.id); return <button key={p.id} onClick={() => setLockStaff(on ? lockStaff.filter((x) => x !== p.id) : [...lockStaff, p.id])} className={cx('rounded-full px-2.5 py-1 text-xs font-semibold ring-1', on ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 dark:ring-white/10')}>{p.name}</button>; })}</div>
          </div>
          <Button size="sm" variant="soft" loading={busy === 'lock'} onClick={() => act('lock', { lock: lockShop || lockStaff.length ? { shop_id: lockShop || null, staff_ids: lockStaff } : {} }, 'Lock saved')}>Save lock</Button>
        </Card>
        <Card className="p-3">
          <p className="mb-2 flex items-center gap-2 font-semibold"><SlidersHorizontal className="h-4 w-4" />Features on this device</p>
          <FeatureGrid value={feat} onChange={setFeat} />
          <Button size="sm" variant="soft" className="mt-2" loading={busy === 'feat'} onClick={() => act('feat', { features: feat }, 'Features saved')}>Save features</Button>
        </Card>
      </div>
      {confirm && (
        <Modal open title={{ block: 'Block this device?', signout: 'Sign this device out?', wipe: 'Wipe the app on this device?', delete: 'Delete this device record?' }[confirm]} onClose={() => setConfirm(null)}
          footer={<Button className="w-full" variant={confirm === 'signout' ? 'primary' : 'danger'} loading={!!busy} onClick={() => (confirm === 'delete' ? del()
            : confirm === 'block' ? act('block', { status: 'blocked' }, 'Device blocked')
              : act(confirm, { commands: { ...(d.commands || {}), [confirm]: now } }, confirm === 'wipe' ? 'Wipe sent — happens the next time the device is online' : 'Sign-out sent — happens the next time the device is online'))}>Yes</Button>}>
          <p className="text-sm">{{
            block: 'It gets no data at all, straight away, even if device control is off. Unblock it any time.',
            signout: 'The person is signed out the next time this device goes online. Unsent sales are sent first if possible.',
            wipe: 'The next time it goes online the app signs out and deletes ALL its saved data on this device (including anything not yet sent). Use for lost or stolen devices. It then shows as a new device.',
            delete: 'Removes it from this list. If the device is used again it comes back as a new device (waiting for approval if approval is on). To stop it, block it instead.',
          }[confirm]}</p>
        </Modal>
      )}
    </Modal>
  );
}

/** Tri-state switches: default (follow the level above) / on / off. */
function FeatureGrid({ value, onChange }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {Object.entries(FEATURES).map(([k, label]) => {
        const v = value[k];
        const set = (x) => { const n = { ...value }; if (x === undefined) delete n[k]; else n[k] = x; onChange(n); };
        return (
          <div key={k} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-white/5">
              {[[undefined, 'Default'], [true, 'On'], [false, 'Off']].map(([x, l]) => <button key={l} onClick={() => set(x)} className={cx('rounded-md px-2 py-1 font-semibold', v === x ? (x === false ? 'bg-rose-600 text-white' : x === true ? 'bg-emerald-600 text-white' : 'bg-white shadow-sm dark:bg-ink-800') : 'text-slate-500')}>{l}</button>)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Updates({ data, reload }) {
  const [f, setF] = useState({ app: 'shop', version: '', code: '', url: '', notes: '', required: false });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const counts = (app, code) => data.devices.filter((d) => d.app === app && Number(d.build || 0) < Number(code)).length;
  const publish = async () => {
    const code = Math.floor(Number(f.code));
    if (!f.version.trim() || !(code > 0)) return toast.error('Enter the version name and build number', 'e.g. 1.0.3 and 3');
    if (!file && !/^https:\/\//.test(f.url.trim())) return toast.error('Choose the APK file or paste a download link');
    setBusy(true);
    try {
      let url = f.url.trim();
      if (file) {
        const path = `${f.app}/Capital-O2-${f.app}-${f.version.trim()}.${file.name.split('.').pop() || 'apk'}`;
        ok(await db().storage.from('o2stock-releases').upload(path, file, { upsert: true, contentType: file.type || 'application/vnd.android.package-archive' }));
        url = db().storage.from('o2stock-releases').getPublicUrl(path).data.publicUrl;
      }
      const id = `${f.app}-${code}`;
      ok(await db().from('releases').upsert({ id, data: { app: f.app, version: f.version.trim(), code, url, notes: f.notes.trim(), required: f.required, published_at: new Date().toISOString() } }));
      toast.success('Update published', `${counts(f.app, code)} device(s) will be told to update.`);
      setF({ ...f, version: '', code: '', url: '', notes: '', required: false }); setFile(null);
      await reload();
    } catch (e) { toast.error('Could not publish', friendly(e)); } finally { setBusy(false); }
  };
  const setRequired = async (r, required) => { try { ok(await db().from('releases').update({ data: { ...r, id: undefined, required } }).eq('id', r.id)); await reload(); } catch (e) { toast.error('Could not save', friendly(e)); } };
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <p className="flex items-center gap-2 font-bold"><Rocket className="h-4 w-4" />Publish a new version</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="App"><Select value={f.app} onChange={(e) => setF({ ...f, app: e.target.value })}><option value="shop">Shop app (APK)</option><option value="manager">Manager app (APK)</option><option value="desktop">Windows app</option></Select></Field>
          <Field label="Version name"><Input value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} placeholder="1.0.3" /></Field>
          <Field label="Build number" hint="Must be higher than the last one"><Input inputMode="numeric" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} placeholder="3" /></Field>
        </div>
        <Field label={f.app === 'desktop' ? 'Installer download link (too big to upload here)' : 'APK file'}>
          {f.app === 'desktop' ? <Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" />
            : <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 text-sm dark:border-white/20"><Upload className="h-4 w-4" /><span className="truncate">{file ? `${file.name} (${(file.size / 1e6).toFixed(1)} MB)` : 'Choose the .apk file'}</span><input type="file" accept=".apk,application/vnd.android.package-archive" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>}
        </Field>
        <Field label="What’s new (shown to staff)"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Faster sync, new reports" /></Field>
        <Toggle checked={f.required} onChange={(x) => setF({ ...f, required: x })} label="Required update" sub="Older versions stop working until they install this one." />
        <Button className="w-full" loading={busy} onClick={publish}><Rocket className="h-4 w-4" />Publish</Button>
      </Card>
      <Card className="divide-y divide-slate-100 dark:divide-white/5">
        {!data.releases.length ? <Empty icon={Rocket} title="Nothing published yet" /> : data.releases.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{APPS[r.app]} {r.version} <span className="text-xs font-normal text-slate-500">build {r.code} · {r.published_at ? ago(r.published_at) : ''}</span></span><span className="block truncate text-xs text-slate-500">{counts(r.app, r.code)} device(s) still older{r.notes ? ` · ${r.notes}` : ''}</span></span>
            <Pill tone={r.required ? 'out' : 'gray'}>{r.required ? 'Required' : 'Optional'}</Pill>
            <Button size="sm" variant="ghost" onClick={() => setRequired(r, !r.required)}>{r.required ? 'Make optional' : 'Make required'}</Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

function Controls({ data, reload }) {
  const c = data.control || {};
  const [level, setLevel] = useState('global');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const feats = c.features || { global: {}, shop: {}, staff: {} };
  const cur = level === 'global' ? feats.global || {} : (feats[level] || {})[target] || {};
  const [draft, setDraft] = useState(null);
  const value = draft || cur;
  const unknown = data.devices.length === 0;
  const toggle = async (patch, msg) => { setBusy(true); try { await saveControl(c, patch); toast.success(msg); await reload(); } catch (e) { toast.error('Could not save', friendly(e)); } finally { setBusy(false); } };
  const saveFeat = () => {
    const next = level === 'global' ? { ...feats, global: value } : { ...feats, [level]: { ...(feats[level] || {}), [target]: value } };
    toggle({ features: next }, 'Features saved').then(() => setDraft(null));
  };
  return (
    <div className="space-y-3">
      <Card className="p-4">
        <Toggle checked={!!c.device_control} onChange={(x) => toggle({ device_control: x }, x ? 'Device control ON' : 'Device control off')} label="Device control"
          sub="ON: only approved devices get any data, and locks are enforced. Turn on only after every phone has the new app (1.0.3+), or older apps stop working." />
        {unknown && <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">No devices have reported in yet. Keep this off until they have.</p>}
        <Toggle checked={!!c.require_approval} onChange={(x) => toggle({ require_approval: x }, x ? 'New devices now wait for approval' : 'New devices are approved automatically')} label="New devices need my approval"
          sub="New phones / computers show 'Waiting for approval' with a code until you approve them under Devices." />
        <p className="text-xs text-slate-500">Blocking a device works whether these are on or off.</p>
      </Card>
      <Card className="space-y-3 p-4">
        <p className="flex items-center gap-2 font-bold"><SlidersHorizontal className="h-4 w-4" />Feature switches</p>
        <p className="text-xs text-slate-500">Set for everyone, then override for a shop, a person, or a single device (under Devices). The most specific one wins.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Apply to"><Select value={level} onChange={(e) => { setLevel(e.target.value); setTarget(''); setDraft(null); }}><option value="global">Everyone</option><option value="shop">A shop / warehouse</option><option value="staff">A person</option></Select></Field>
          {level !== 'global' && <Field label={level === 'shop' ? 'Shop' : 'Person'}><Select value={target} onChange={(e) => { setTarget(e.target.value); setDraft(null); }}><option value="">Choose…</option>{(level === 'shop' ? data.shops : data.staff.filter((s) => s.active !== false)).map((x) => <option key={x.id} value={x.id}>{x.name}{x.role ? ` (${ROLES[x.role]?.short})` : ''}</option>)}</Select></Field>}
        </div>
        {(level === 'global' || target) && (<><FeatureGrid value={value} onChange={setDraft} /><Button loading={busy} onClick={saveFeat}>Save switches</Button></>)}
      </Card>
    </div>
  );
}
