// Owner / accounts side of the opening stock count: which shops have counted, and price checks to decide.
import { useState } from 'react';
import { ClipboardList, Tag, Check, X } from 'lucide-react';
import { Card, Button, Input, Field, Modal, Pill, cx } from './ui';
import { toast } from './toast';
import { useStore, useMe, useSettings, decidePrices } from '../data/store';
import { useMaps, useLocations } from '../lib/useData';
import { openingDone } from '../lib/opening';
import { money, hm, dayLabel } from '../lib/format';
import { ymd } from '../lib/dates';

const when = (x) => (x ? `${dayLabel(ymd(new Date(x)))} ${hm(x)}` : '');

/** "3 of 5 shops have done their opening count", with the shops still to do it. Hidden once all are done. */
export function OpeningProgress() {
  const counts = useStore((s) => s.db.counts);
  const { shops } = useLocations();
  const maps = useMaps();
  if (!shops.length) return null;
  const done = shops.filter((s) => openingDone(counts, s.id));
  if (done.length === shops.length) return null;
  const left = shops.filter((s) => !openingDone(counts, s.id));
  const counting = (id) => counts.some((c) => c.kind === 'opening' && c.status === 'draft' && c.location_id === id);
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-brand-50 p-2 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"><ClipboardList className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">Opening stock counts: {done.length} of {shops.length} shops done</p>
          <p className="text-xs text-slate-500">Shop staff count every product the first time they sign in. The shop’s stock is set from their count.</p>
        </div>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-slate-100 dark:bg-white/5"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${(done.length / shops.length) * 100}%` }} /></div>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {left.map((s) => <li key={s.id}><Pill tone={counting(s.id) ? 'low' : 'gray'}>{maps.shops[s.id]?.name}{counting(s.id) ? ' · counting' : ' · not started'}</Pill></li>)}
      </ul>
    </Card>
  );
}

/** Owner only: prices a shop says are different on the shelf. Approved prices apply to every shop. */
export function PriceChecks() {
  const me = useMe();
  const counts = useStore((s) => s.db.counts);
  const maps = useMaps();
  const { currency: cur } = useSettings();
  const [open, setOpen] = useState(null);
  if (me?.role !== 'owner') return null;
  const list = counts.filter((c) => c.kind === 'price' && c.status === 'submitted').sort((a, b) => (a.submitted_at || '').localeCompare(b.submitted_at || ''));
  if (!list.length) return null;
  return (
    <div className="space-y-2">
      {list.map((c) => (
        <button key={c.id} onClick={() => setOpen(c)} className="flex w-full items-center gap-3 rounded-2xl bg-amber-50 p-4 text-left ring-1 ring-amber-300 dark:bg-amber-500/10 dark:ring-amber-500/30">
          <span className="rounded-xl bg-amber-500 p-2 text-white"><Tag className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold text-slate-900 dark:text-white">Price check: {c.lines.length} item{c.lines.length === 1 ? '' : 's'} from {maps.shops[c.location_id]?.name}</span>
            <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{c.lines.slice(0, 2).map((l) => `${maps.vname(l.variant_id)} ${money(l.app_price, cur)} → ${money(l.shelf_price, cur)}`).join(' · ')}</span>
          </span>
        </button>
      ))}
      {open && <DecidePrices c={open} maps={maps} cur={cur} onClose={() => setOpen(null)} />}
    </div>
  );
}

function DecidePrices({ c, maps, cur, onClose }) {
  const [ok, setOk] = useState({});
  const [note, setNote] = useState('');
  const decided = c.lines.every((l) => ok[l.variant_id] !== undefined);
  const go = () => {
    decidePrices(c.id, ok, note.trim());
    const n = Object.values(ok).filter(Boolean).length;
    toast.success(n ? `${n} price${n === 1 ? '' : 's'} changed for every shop` : 'Prices kept as they are');
    onClose();
  };
  return (
    <Modal open wide title={`Price check · ${maps.shops[c.location_id]?.name}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-500">Sent by {maps.staff[c.submitted_by]?.name || '—'} during the opening count, {when(c.submitted_at)}. An approved price is used by <b>every shop</b> from now on.</p>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {c.lines.map((l) => {
          const now = maps.variants[l.variant_id]?.price;
          const v = ok[l.variant_id];
          return (
            <li key={l.variant_id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
              <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                <p className="font-medium">{maps.vname(l.variant_id)}</p>
                <p className="text-xs text-slate-500">App {money(now, cur)} · shelf <b className="text-slate-800 dark:text-slate-100">{money(l.shelf_price, cur)}</b>{Number(now) !== Number(l.app_price) ? ` (was ${money(l.app_price, cur)} when counted)` : ''}</p>
              </div>
              <div className="flex w-full gap-1 sm:w-auto">
                <button onClick={() => setOk({ ...ok, [l.variant_id]: false })} className={cx('inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold sm:flex-none', v === false ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}><X className="h-3.5 w-3.5" />Keep {money(now, cur)}</button>
                <button onClick={() => setOk({ ...ok, [l.variant_id]: true })} className={cx('inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold sm:flex-none', v === true ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300')}><Check className="h-3.5 w-3.5" />Use {money(l.shelf_price, cur)}</button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Carton / pack prices don’t change here. Update them in Products if needed.</p>
      <Field label="Note to the shop (optional)" className="mt-3"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Old price tags — please replace them" /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Later</Button><Button disabled={!decided} onClick={go}>Save decisions</Button></div>
    </Modal>
  );
}
