import { useEffect, useState } from 'react';
import { LogIn, LogOut, RefreshCw, ShieldAlert, KeyRound, Download } from 'lucide-react';
import { shortCode } from '../lib/device';
import { Button, Field, Input } from '../components/ui';
import { toast } from '../components/toast';
import { signIn, signOut, sync, api } from '../data/store';
import { DEMO, VIDEO, APP_NAME, COMPANY } from '../config';
import { friendly } from '../lib/supabase';
import { phoneOk, pinOk } from '../lib/format';
import { DEMO_USERS, DEMO_PIN } from '../data/demo';
import { ROLES } from '../data/tables';
import { FullLogo, BrandBackdrop } from '../components/Logo';

function Shell({ children, title, sub }) {
  return (
    <div className="min-h-screen bg-brand-950 text-white">
      <BrandBackdrop strong />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-10 pt-[max(3rem,env(safe-area-inset-top))]">
        <div className="mb-8">
          <FullLogo className="h-24 max-w-full" />
          <p className="mt-4 text-lg font-extrabold leading-tight tracking-tight">{APP_NAME}</p>
          <p className="text-xs text-accent-300/90">{COMPANY}</p>
        </div>
        {title && <h1 className="text-2xl font-bold">{title}</h1>}
        {sub && <p className="mb-6 mt-1 text-sm text-brand-100/70">{sub}</p>}
        {children}
      </div>
    </div>
  );
}
const dark = '!border-white/10 !bg-white/5 !text-white placeholder:text-brand-100/40';
const Lbl = ({ children }) => <span className="text-brand-100/80">{children}</span>;

export default function Auth() {
  // Before the owner account exists, the live app offers first-time set-up instead.
  const [setup, setSetup] = useState(false);
  useEffect(() => { if (!DEMO) api.ownerExists().then((x) => setSetup(!x)).catch(() => {}); }, []);
  if (setup) return <Setup onDone={() => setSetup(false)} />;
  return (
    <Shell title="Welcome" sub="Sign in with your phone number and PIN.">
      <SignIn />
      {DEMO && !VIDEO && <DemoUsers />}
    </Shell>
  );
}

function Setup({ onDone }) {
  const [f, setF] = useState({ code: '', name: '', phone: '', pin: '', pin2: '' });
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    if (!f.code.trim()) return toast.error('Enter the set-up code');
    if (!f.name.trim()) return toast.error('Enter your name');
    if (!phoneOk(f.phone)) return toast.error('Enter your phone number', 'e.g. 024 123 4567');
    if (!pinOk(f.pin)) return toast.error('Choose a PIN', '4 to 6 digits');
    if (f.pin !== f.pin2) return toast.error('The two PINs are different');
    setBusy(true);
    try {
      await api.setup({ code: f.code, name: f.name.trim(), phone: f.phone, pin: f.pin });
      await signIn(f.phone, f.pin);
      onDone();
    } catch (err) { toast.error('Could not set up', friendly(err)); } finally { setBusy(false); }
  };
  const fld = (k, label, props = {}) => <Field label={<Lbl>{label}</Lbl>}><Input className={dark} value={f[k]} onChange={(e) => setF({ ...f, [k]: props.inputMode === 'numeric' ? e.target.value.replace(/\D/g, '') : e.target.value })} {...props} /></Field>;
  return (
    <Shell title="First-time set-up" sub="Make the owner account. You then add shops, products and staff in the app.">
      <form onSubmit={go} className="space-y-4">
        {fld('code', 'Set-up code', { placeholder: 'From the person who installed the app', autoCapitalize: 'characters' })}
        {fld('name', 'Your full name', { autoComplete: 'name' })}
        {fld('phone', 'Your phone number', { inputMode: 'tel', placeholder: '024 123 4567' })}
        {fld('pin', 'Choose a PIN (4 to 6 digits)', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
        {fld('pin2', 'Type the PIN again', { type: 'password', inputMode: 'numeric', maxLength: 6 })}
        <Button size="lg" className="w-full !bg-accent-500 !text-brand-950 hover:!bg-accent-400" loading={busy}><KeyRound className="h-5 w-5" />Create owner account</Button>
      </form>
    </Shell>
  );
}

function SignIn({ preset }) {
  const [phone, setPhone] = useState(preset || '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  if (forgot) return <ForgotPin phone={phone} onDone={(p) => { setPhone(p); setPin(''); setForgot(false); }} />;
  const go = async (e) => {
    e?.preventDefault();
    if (!phoneOk(phone)) { toast.error('Enter your phone number', 'e.g. 024 123 4567'); return; }
    if (!pinOk(pin)) { toast.error('Enter your PIN', '4 to 6 digits'); return; }
    setBusy(true);
    try { await signIn(phone, pin); } catch (err) { toast.error('Could not sign in', friendly(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={go} className="space-y-4">
      <Field label={<Lbl>Phone number</Lbl>}><Input className={dark} inputMode="tel" autoComplete="tel" placeholder="024 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <Field label={<Lbl>PIN</Lbl>}><Input className={`${dark} tracking-[.5em]`} type="password" inputMode="numeric" maxLength={6} autoComplete="current-password" placeholder="••••" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
      <Button size="lg" className="w-full !bg-accent-500 !text-brand-950 hover:!bg-accent-400" loading={busy}><LogIn className="h-5 w-5" />Sign in</Button>
      <button type="button" onClick={() => setForgot(true)} className="block w-full text-center text-sm font-semibold text-accent-300">Forgot your PIN?</button>
    </form>
  );
}

function DemoUsers() {
  const [busy, setBusy] = useState('');
  const go = async (u) => {
    setBusy(u.id);
    try { await signIn(u.phone, DEMO_PIN); } catch (err) { toast.error('Could not sign in', friendly(err)); } finally { setBusy(''); }
  };
  return (
    <div className="mt-8">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent-300">Demo — tap someone to try their view (PIN {DEMO_PIN})</p>
      <div className="grid gap-2">
        {DEMO_USERS.filter((u, i) => i < 6).map((u) => (
          <button key={u.id} disabled={!!busy} onClick={() => go(u)} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left hover:bg-white/10 disabled:opacity-60">
            <span><span className="block text-sm font-semibold">{u.name}</span><span className="block text-xs text-brand-100/60">{ROLES[u.role].label}{u.shop_id ? ` · ${{ 'L-wh': 'Main Warehouse', 'L-osu': 'Osu Shop', 'L-mad': 'Madina Shop' }[u.shop_id]}` : ' · all shops'}</span></span>
            {busy === u.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4 text-accent-300" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NoProfile() {
  return (
    <Shell title="Account not found" sub="You signed in, but you're not on the staff list. Ask the owner to add your phone number.">
      <div className="grid gap-2">
        <Button size="lg" onClick={sync}><RefreshCw className="h-5 w-5" />Check again</Button>
        <Button size="lg" variant="outline" className="!bg-transparent !text-white" onClick={signOut}><LogOut className="h-5 w-5" />Sign out</Button>
      </div>
    </Shell>
  );
}

export function WrongApp() {
  return (
    <Shell title="Wrong app" sub="This app is for a different role. Shop staff use the Shop app; the owner, accounts and warehouse use the Manager app.">
      <div className="mb-4 flex items-center gap-2 rounded-2xl bg-white/5 p-4 text-sm"><ShieldAlert className="h-5 w-5 text-accent-300" />Install the other app, or use the web app.</div>
      <Button size="lg" variant="outline" className="!bg-transparent !text-white" onClick={signOut}><LogOut className="h-5 w-5" />Sign out</Button>
    </Shell>
  );
}

/** The owner gave a one-time starting PIN: the person must choose their own before using the app. */
export function ChoosePin({ name }) {
  const [f, setF] = useState({ pin: '', pin2: '' });
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e?.preventDefault();
    if (!pinOk(f.pin)) return toast.error('Choose a PIN', '4 to 6 digits');
    if (f.pin !== f.pin2) return toast.error('The two PINs are different');
    setBusy(true);
    try { await api.changeMyPin(f.pin); toast.success('Your PIN is set', 'Use it every time you sign in. Nobody else knows it.'); await sync(); } catch (err) { toast.error('Could not set the PIN', friendly(err)); } finally { setBusy(false); }
  };
  const inp = (k) => <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} className="!bg-white/10 !text-white" />;
  return (
    <Shell title={`Welcome${name ? `, ${name.split(' ')[0]}` : ''}`} sub="Choose your own PIN. The starting PIN you were given stops working, and nobody else — not even the owner — will know your new one.">
      <form onSubmit={go} className="space-y-3">
        <Field label={<span className="text-white/80">New PIN (4 to 6 digits)</span>}>{inp('pin')}</Field>
        <Field label={<span className="text-white/80">Type it again</span>}>{inp('pin2')}</Field>
        <p className="text-xs text-white/60">Avoid 1234, 0000, your birthday or phone digits. Needs internet.</p>
        <Button size="lg" className="w-full" loading={busy} type="submit"><KeyRound className="h-5 w-5" />Save my PIN</Button>
        <Button size="lg" variant="ghost" className="w-full !text-white/70" type="button" onClick={signOut}><LogOut className="h-5 w-5" />Sign out</Button>
      </form>
    </Shell>
  );
}

/** Forgot PIN: a code is texted to the phone registered for this person; with it they choose a new PIN. */
function ForgotPin({ phone: start, onDone }) {
  const [phone, setPhone] = useState(start || '');
  const [step, setStep] = useState('phone');
  const [f, setF] = useState({ code: '', pin: '', pin2: '' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const send = async (e) => {
    e?.preventDefault();
    if (!phoneOk(phone)) return toast.error('Enter your phone number', 'e.g. 024 123 4567');
    setBusy(true);
    try { const r = await api.forgotPin(phone); setNote(r?.message || ''); setStep('code'); } catch (err) { setNote(friendly(err)); } finally { setBusy(false); }
  };
  const save = async (e) => {
    e?.preventDefault();
    if (!/^\d{6}$/.test(f.code)) return toast.error('Enter the 6-digit code from the text');
    if (!pinOk(f.pin)) return toast.error('Choose a PIN', '4 to 6 digits');
    if (f.pin !== f.pin2) return toast.error('The two PINs are different');
    setBusy(true);
    try { await api.resetPin(phone, f.code, f.pin); toast.success('New PIN saved', 'Sign in with it now.'); onDone(phone); } catch (err) { toast.error('Could not reset the PIN', friendly(err)); } finally { setBusy(false); }
  };
  const num = (k, n, auto) => <Input className={`${dark} tracking-[.3em]`} type={k === 'code' ? 'text' : 'password'} inputMode="numeric" autoComplete={auto} maxLength={n} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} />;
  return (
    <form onSubmit={step === 'phone' ? send : save} className="space-y-4">
      <p className="text-sm font-bold">Reset your PIN</p>
      {step === 'phone' ? (
        <>
          <Field label={<Lbl>Your phone number</Lbl>}><Input className={dark} inputMode="tel" autoComplete="tel" placeholder="024 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <p className="text-xs text-brand-100/60">We text a 6-digit code to this number. It must be the number your manager or the owner registered for you.</p>
          {note && <p className="rounded-xl bg-white/10 p-3 text-sm">{note}</p>}
          <Button size="lg" className="w-full !bg-accent-500 !text-brand-950 hover:!bg-accent-400" loading={busy}>Text me a code</Button>
        </>
      ) : (
        <>
          {note && <p className="rounded-xl bg-white/10 p-3 text-sm">{note}</p>}
          <Field label={<Lbl>Code from the text</Lbl>}>{num('code', 6, 'one-time-code')}</Field>
          <Field label={<Lbl>New PIN (4 to 6 digits)</Lbl>}>{num('pin', 6, 'new-password')}</Field>
          <Field label={<Lbl>Type it again</Lbl>}>{num('pin2', 6, 'new-password')}</Field>
          <Button size="lg" className="w-full !bg-accent-500 !text-brand-950 hover:!bg-accent-400" loading={busy}><KeyRound className="h-5 w-5" />Save new PIN</Button>
          <button type="button" onClick={send} className="block w-full text-center text-xs text-brand-100/60">No text after a minute? Send again</button>
        </>
      )}
      <button type="button" onClick={() => onDone(phone)} className="block w-full text-center text-sm text-brand-100/70">Back to sign in</button>
    </form>
  );
}

/** Device control: waiting for approval, blocked, or locked to another shop / person. */
export function DeviceGate({ device }) {
  const [busy, setBusy] = useState(false);
  const again = async () => { setBusy(true); try { await sync(); } finally { setBusy(false); } };
  const blocked = device.status === 'blocked';
  const pending = device.status === 'pending';
  return (
    <Shell title={blocked ? 'This device is blocked' : pending ? 'Waiting for approval' : 'Not allowed on this device'}
      sub={blocked ? 'The system administrator has blocked this phone / computer. Contact your manager or the owner.'
        : pending ? 'This is a new device. The system administrator must approve it before it can be used. Read them the device code below.'
          : 'This device is set up for another shop or other staff only. Sign out and use your own device.'}>
      <div className="mb-4 rounded-2xl bg-white/5 p-4 text-center">
        <p className="text-xs text-brand-100/60">Device code</p>
        <p className="font-mono text-2xl font-black tracking-widest">{shortCode()}</p>
        {device.name && <p className="mt-1 text-xs text-brand-100/60">{device.name}</p>}
      </div>
      {!blocked && <Button size="lg" className="mb-3 w-full !bg-accent-500 !text-brand-950" loading={busy} onClick={again}><RefreshCw className="h-5 w-5" />Check again</Button>}
      <Button size="lg" variant="outline" className="w-full !bg-transparent !text-white" onClick={signOut}><LogOut className="h-5 w-5" />Sign out</Button>
    </Shell>
  );
}

/** A required update: old versions stop until the new one is installed. */
export function MustUpdate({ release }) {
  return (
    <Shell title="Update needed" sub={`Version ${release.version} is required to keep using the app.${release.notes ? ` ${release.notes}` : ''}`}>
      <a href={release.url} target="_blank" rel="noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent-500 font-bold text-brand-950"><Download className="h-5 w-5" />Download update</a>
      <p className="mt-3 text-center text-xs text-brand-100/60">Open the downloaded file to install it over this version. Your data stays.</p>
    </Shell>
  );
}
