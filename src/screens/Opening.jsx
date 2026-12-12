// Opening stock count: shown instead of the app the first time anyone in a shop signs in,
// until the shop has counted every product, confirmed every price and sent it.
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Search, Check, X, LogOut, Play, CheckCheck, AlertTriangle, CalendarClock } from 'lucide-react';
import { Card, Button, Input, Modal, cx } from '../components/ui';
import { FullLogo } from '../components/Logo';
import { SyncBadge } from '../components/Layout';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, saveOpening, submitOpening, signOut } from '../data/store';
import { useMaps, useCatalog } from '../lib/useData';
import { openingDraft, openingProgress, lineDone, priceFlags } from '../lib/opening';
import { money, num } from '../lib/format';

const blank = (variant_id) => ({ variant_id, counted: '', expiry: '', price_ok: null, shelf_price: '' });

export default function Opening() {
  const me = useMe();
  const maps = useMaps();
  const counts = useStore((s) => s.db.counts);
  const shop = maps.shops[me.shop_id];
  const draft = openingDraft(counts, me.shop_id);
  return (
    <div className="min-h-screen bg-slate-50 pb-28 dark:bg-ink-950">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/95 backdrop-blur dark:border-white/5 dark:bg-ink-900/95">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <FullLogo className="h-9" onLight />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">Opening stock count</p>
            <p className="truncate text-xs text-slate-500">{shop?.name || 'Your shop'}</p>
          </div>
          <SyncBadge />
          <button onClick={signOut} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5" aria-label="Sign out" title="Sign out"><LogOut className="h-5 w-5" /></button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-3 p-4">
        {draft ? <Sheet key={draft.id} draft={draft} /> : <Intro me={me} shop={shop} />}
      </main>
    </div>
  );
}

function Intro({ me, shop }) {
  const catalog = useCatalog();
  const start = () => {
    saveOpening({ location_id: me.shop_id, lines: catalog.map((v) => blank(v.id)) });
    toast.success('Count started', 'Your count is saved as you go. You can stop and carry on later.');
  };
  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"><ClipboardList className="h-6 w-6" /></span>
        <div>
          <p className="text-lg font-bold text-slate-900 dark:text-white">Welcome, {me.name.split(' ')[0]}. First, count your stock.</p>
          <p className="mt-1 text-sm text-slate-500">Before {shop?.name || 'your shop'} starts using the app, count every product you have in the shop and store room. What you count becomes the shop’s stock in the app.</p>
        </div>
      </div>
      <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
        <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span>Count <b>single units</b> (bottles, packs) for all {catalog.length} items. Type <b>0</b> if you have none.</span></li>
        <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span>Check each <b>price</b>. Tap <b>Right</b> if it matches the shelf, or <b>Wrong</b> and type the price you see. The owner decides any change.</span></li>
        <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span>Add the <b>expiry date</b> if you can see it (earliest one on the shelf). You can leave it blank.</span></li>
        <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span>Best done before opening or after closing. Only one person per shop needs to do it.</span></li>
      </ul>
      <Button size="lg" className="w-full" onClick={start} disabled={!catalog.length}><Play className="h-5 w-5" />Start counting</Button>
      {!catalog.length && <p className="text-center text-xs text-slate-500">No products yet. Sync, or ask the owner to add products.</p>}
    </Card>
  );
}

function Sheet({ draft }) {
  const maps = useMaps();
  const catalog = useCatalog();
  const { currency: cur } = useSettings();
  // Products added by the owner after counting started are added to the sheet.
  const [lines, setLines] = useState(() => {
    const have = new Set(draft.lines.map((l) => l.variant_id));
    return [...draft.lines, ...catalog.filter((v) => !have.has(v.id)).map((v) => blank(v.id))];
  });
  const [q, setQ] = useState('');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [cat, setCat] = useState('');
  const [review, setReview] = useState(false);
  const persist = (next = lines) => saveOpening({ ...draft, lines: next });
  useEffect(() => { if (lines.length !== draft.lines.length) persist(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (vid, p, save = false) => {
    const next = lines.map((l) => (l.variant_id === vid ? { ...l, ...p } : l));
    setLines(next);
    if (save) persist(next);
  };
  const prog = openingProgress(lines);
  const catOf = (vid) => maps.products[maps.variants[vid]?.product_id]?.category || 'Other';
  const cats = [...new Set(lines.map((l) => catOf(l.variant_id)))].sort();
  const order = useMemo(() => Object.fromEntries(catalog.map((v, i) => [v.id, i])), [catalog]);
  const shown = lines
    .filter((l) => maps.variants[l.variant_id])
    .filter((l) => (!q || maps.vname(l.variant_id).toLowerCase().includes(q.toLowerCase())) && (!cat || catOf(l.variant_id) === cat) && (!onlyLeft || !lineDone(l)))
    .sort((a, b) => (order[a.variant_id] ?? 1e9) - (order[b.variant_id] ?? 1e9));

  return (
    <>
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold">{prog.done} of {prog.total} items done</p>
          <button className={cx('rounded-full px-3 py-1 text-xs font-semibold', onlyLeft ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')} onClick={() => setOnlyLeft(!onlyLeft)}>{onlyLeft ? 'Showing what’s left' : 'Show what’s left'}</button>
        </div>
        <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-white/5"><div className="h-2 rounded-full bg-brand-600 transition-all" style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /></div>
        <p className="mt-2 text-xs text-slate-500">Saved on this phone as you go. An item is done when it has a count and its price is marked Right or Wrong.</p>
      </Card>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Find an item" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {cats.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {['', ...cats].map((c) => <button key={c || 'all'} onClick={() => setCat(c)} className={cx('shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold', cat === c ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-ink-900 dark:text-slate-300 dark:ring-white/10')}>{c || 'All'}</button>)}
        </div>
      )}
      <div className="space-y-2">
        {shown.map((l) => <Line key={l.variant_id} l={l} maps={maps} cur={cur} upd={upd} persist={() => persist()} />)}
        {!shown.length && <Card className="p-6 text-center text-sm text-slate-500">{onlyLeft ? 'Everything here is done.' : 'No items match.'}</Card>}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/70 bg-white/95 p-3 backdrop-blur dark:border-white/5 dark:bg-ink-900/95" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto max-w-3xl">
          <Button size="lg" className="w-full" disabled={!prog.ready} onClick={() => { persist(); setReview(true); }}>
            <CheckCheck className="h-5 w-5" />{prog.ready ? 'Check and send' : `${prog.total - prog.done} item${prog.total - prog.done === 1 ? '' : 's'} left`}
          </Button>
        </div>
      </div>
      {review && <Review draft={draft} lines={lines} maps={maps} cur={cur} onClose={() => setReview(false)} />}
    </>
  );
}

function Line({ l, maps, cur, upd, persist }) {
  const v = maps.variants[l.variant_id];
  const done = lineDone(l);
  return (
    <Card className={cx('p-3', done && 'ring-1 ring-brand-500/30')}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{maps.vname(l.variant_id)}</p>
          {v?.packs?.[0]?.units > 1 && <p className="text-[11px] text-slate-500">Count single units (1 {v.packs[0].name || 'pack'} = {v.packs[0].units})</p>}
        </div>
        <Input type="number" inputMode="numeric" min="0" aria-label={`How many ${maps.vname(l.variant_id)}`} placeholder="How many" value={l.counted}
          className={cx('!w-28 shrink-0 text-right', l.counted !== '' && 'ring-2 ring-brand-500/40')}
          onChange={(e) => upd(l.variant_id, { counted: e.target.value === '' ? '' : Math.max(0, Math.floor(Number(e.target.value))) })} onBlur={persist} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">Price</span>
        <b className="text-sm">{money(v?.price, cur)}</b>
        <div className="flex gap-1">
          <button onClick={() => upd(l.variant_id, { price_ok: true, shelf_price: '' }, true)} className={cx('inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold', l.price_ok === true ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}><Check className="h-3.5 w-3.5" />Right</button>
          <button onClick={() => upd(l.variant_id, { price_ok: false }, true)} className={cx('inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold', l.price_ok === false ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}><X className="h-3.5 w-3.5" />Wrong</button>
        </div>
        {l.price_ok === false && (
          <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder="Shelf price" aria-label={`Shelf price of ${maps.vname(l.variant_id)}`} value={l.shelf_price}
            className="!h-9 !w-28" onChange={(e) => upd(l.variant_id, { shelf_price: e.target.value })} onBlur={persist} />
        )}
        <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-500">
          <CalendarClock className="h-3.5 w-3.5" />Expiry
          <input type="date" aria-label={`Expiry of ${maps.vname(l.variant_id)}`} value={l.expiry || ''} onChange={(e) => upd(l.variant_id, { expiry: e.target.value }, true)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 dark:border-white/10 dark:bg-ink-950 dark:text-white" />
        </label>
      </div>
    </Card>
  );
}

function Review({ draft, lines, maps, cur, onClose }) {
  const [busy, setBusy] = useState(false);
  const price = (vid) => maps.variants[vid]?.price || 0;
  const units = lines.reduce((a, l) => a + Number(l.counted || 0), 0);
  const value = lines.reduce((a, l) => a + Number(l.counted || 0) * price(l.variant_id), 0);
  const none = lines.filter((l) => Number(l.counted) === 0).length;
  const withExpiry = lines.filter((l) => l.expiry).length;
  const flags = priceFlags(lines, price);
  const send = async () => {
    setBusy(true);
    try {
      const r = await submitOpening(draft.id);
      if (r.already) toast.info('Already counted', 'Someone in your shop has already sent the opening count. Your stock is set from theirs.');
      else toast.success('Stock is set', r.flags ? `Price check sent to the owner for ${r.flags} item${r.flags === 1 ? '' : 's'}.` : 'You can start using the app.');
    } finally { setBusy(false); }
  };
  return (
    <Modal open wide title="Check before sending" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs text-slate-500">Items</p><p className="text-lg font-bold">{lines.length}</p><p className="text-xs text-slate-500">{none} with none</p></div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs text-slate-500">Units</p><p className="text-lg font-bold">{num(units)}</p><p className="text-xs text-slate-500">{withExpiry} with expiry</p></div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs text-slate-500">Value</p><p className="text-lg font-bold">{money(value, cur)}</p><p className="text-xs text-slate-500">at app prices</p></div>
      </div>
      {flags.length > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-sm font-semibold">Prices sent to the owner to check</p>
          <ul className="divide-y divide-slate-100 rounded-xl bg-amber-50 px-3 text-sm dark:divide-white/5 dark:bg-amber-500/10">
            {flags.map((f) => <li key={f.variant_id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0">{maps.vname(f.variant_id)}</span><span className="shrink-0">app {money(f.app_price, cur)} → shelf <b>{money(f.shelf_price, cur)}</b></span></li>)}
          </ul>
          <p className="mt-1 text-xs text-slate-500">Until the owner approves, the app keeps selling at the app price.</p>
        </div>
      )}
      <p className="mt-4 flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 dark:bg-white/5 dark:text-slate-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />Your shop’s stock will be set to exactly these numbers. Only the owner can correct it after this, so check any number you are not sure of.</p>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Back to counting</Button><Button loading={busy} onClick={send}><CheckCheck className="h-4 w-4" />Send and set stock</Button></div>
    </Modal>
  );
}
