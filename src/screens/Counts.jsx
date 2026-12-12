import { useMemo, useState } from 'react';
import { ClipboardList, PackageX, History, CheckCheck, Search, Plus, Trash2, Play, EyeOff, AlertTriangle, ShieldCheck, X } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Field, Modal, Pill, Segment, Empty, cx } from '../components/ui';
import { PhotoPicker, Thumb, Viewer } from '../components/Photos';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, saveCount, submitCount, submitWriteoff, decideAdjustment, decideHold } from '../data/store';
import { useLevels, useMaps, useLocations, useCatalog } from '../lib/useData';
import { isHQ } from '../data/tables';
import { onHand, batchesAt, expiryState, holdLoc } from '../lib/stock';
import { RETURN_REASONS } from '../lib/transfers';
import { CSTATUS, WRITEOFF_REASONS, countSummary, writeoffValue, countTodo } from '../lib/counts';
import { money, num, hm, dayLabel } from '../lib/format';
import { ymd, today } from '../lib/dates';

const when = (x) => (x ? `${dayLabel(ymd(new Date(x)))} ${hm(x)}` : '');

export default function Counts() {
  const me = useMe();
  const hq = isHQ(me);
  const counts = useStore((s) => s.db.counts);
  const { all } = useLocations();
  const [loc, setLoc] = useState(me.shop_id || all[0]?.id || '');
  const todo = countTodo(counts, me);
  const [tab, setTab] = useState(hq && todo.approve.length ? 'approve' : hq ? 'history' : 'count');
  const tabs = [
    ...(hq ? [{ id: 'approve', label: `To approve${todo.approve.length ? ` (${todo.approve.length})` : ''}` }] : []),
    { id: 'count', label: 'Count' },
    { id: 'writeoff', label: 'Write off' },
    ...(hq || me.role === 'warehouse' ? [{ id: 'hold', label: 'Held stock' }] : []),
    { id: 'history', label: 'History' },
  ];
  const locName = all.find((l) => l.id === loc)?.name || '';

  return (
    <div className="animate-fade-in space-y-4">
      <PageHead title="Stock checks" sub={hq ? 'Counts and write-offs from every shop and the warehouse' : `${locName} · counts and write-offs`} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto"><Segment value={tab} onChange={setTab} options={tabs} /></div>
        {hq && tab !== 'approve' && tab !== 'hold' && (
          <Select className="!h-9 sm:!w-52" value={loc} onChange={(e) => setLoc(e.target.value)}>
            {all.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        )}
      </div>
      {tab === 'approve' && <Approvals list={todo.approve} />}
      {tab === 'count' && <CountTab loc={loc} />}
      {tab === 'writeoff' && <WriteoffTab loc={loc} onDone={() => setTab('history')} />}
      {tab === 'hold' && <HoldTab />}
      {tab === 'history' && <HistoryTab loc={loc} />}
    </div>
  );
}

// ---------------------------------------------------------------- counting
function CountTab({ loc }) {
  const me = useMe();
  const counts = useStore((s) => s.db.counts);
  const catalog = useCatalog();
  const draft = counts.find((c) => c.status === 'draft' && c.kind === 'count' && c.location_id === loc);
  const waiting = counts.find((c) => c.status === 'submitted' && c.kind === 'count' && c.location_id === loc);
  const lv = useLevels();
  const [cat, setCat] = useState('');
  const cats = [...new Set(catalog.map((v) => v.product.category))].sort();
  if (!draft) {
    const start = () => {
      const items = catalog.filter((v) => (!cat || v.product.category === cat) && (onHand(lv, loc, v.id) !== 0 || !cat));
      saveCount({ location_id: loc, category: cat || null, lines: items.map((v) => ({ variant_id: v.id, counted: '' })) });
      toast.success('Count started', 'Count what is on the shelves and in the store room.');
    };
    return (
      <Card className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"><ClipboardList className="h-6 w-6" /></span>
          <div className="text-sm">
            <p className="font-bold text-slate-900 dark:text-white">Count the stock you really have</p>
            <p className="mt-1 text-slate-500">Best done before opening or after closing, so no sales happen while you count. You can stop and carry on later — your count is saved on this phone. The app’s figures stay hidden until you finish, so the count is honest.</p>
          </div>
        </div>
        {waiting && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">The count sent {when(waiting.submitted_at)} is still waiting for approval. A new count can start once it is approved or rejected, so nothing is corrected twice.</p>}
        <div className="flex flex-wrap items-end gap-2">
          <Field label="What to count" className="min-w-[200px] flex-1">
            <Select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Everything (full count)</option>
              {cats.map((c) => <option key={c} value={c}>{c} only</option>)}
            </Select>
          </Field>
          <Button onClick={start} disabled={!loc || !!waiting}><Play className="h-4 w-4" />Start count</Button>
        </div>
        {me.role === 'attendant' && <p className="text-xs text-slate-500">Your manager sends the finished count.</p>}
      </Card>
    );
  }
  return <CountSheet draft={draft} />;
}

function CountSheet({ draft }) {
  const me = useMe();
  const { currency: cur } = useSettings();
  const maps = useMaps();
  const lv = useLevels();
  const [q, setQ] = useState('');
  const [lines, setLines] = useState(draft.lines);
  const [review, setReview] = useState(false);
  const [discard, setDiscard] = useState(false);
  const done = lines.filter((l) => l.counted !== '' && l.counted != null).length;
  const persist = (next) => saveCount({ ...draft, lines: next });
  const set = (vid, val) => setLines((ls) => ls.map((l) => (l.variant_id === vid ? { ...l, counted: val === '' ? '' : Math.max(0, Math.floor(Number(val))) } : l)));
  const shown = lines.filter((l) => !q || maps.vname(l.variant_id).toLowerCase().includes(q.toLowerCase()));
  const canSend = me.role !== 'attendant';

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="font-bold">Count in progress{draft.category ? ` · ${draft.category}` : ''}</p>
          <p className="text-xs text-slate-500">Started {when(draft.started_at)} by {maps.staff[draft.started_by]?.name || '—'} · {done} of {lines.length} counted</p>
          <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-white/5"><div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${(done / Math.max(1, lines.length)) * 100}%` }} /></div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setDiscard(true)}><X className="h-4 w-4" />Discard</Button>
        {canSend && <Button size="sm" disabled={!done} onClick={() => { persist(lines); setReview(true); }}><CheckCheck className="h-4 w-4" />Finish</Button>}
      </Card>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Find an item" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <p className="flex items-center gap-1.5 text-xs text-slate-500"><EyeOff className="h-3.5 w-3.5" />Enter what you count. Leave blank anything you didn’t count; 0 means none there.</p>
      <Card className="divide-y divide-slate-100 dark:divide-white/5">
        {shown.map((l) => {
          const v = maps.variants[l.variant_id];
          return (
            <div key={l.variant_id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{maps.vname(l.variant_id)}</p>{v?.pack_size > 1 && <p className="text-[11px] text-slate-500">count single units (1 {v.pack_name || 'pack'} = {v.pack_size})</p>}</div>
              <Input type="number" inputMode="numeric" min="0" aria-label={`Counted ${maps.vname(l.variant_id)}`} className={cx('!w-24 shrink-0 text-right', l.counted !== '' && 'ring-2 ring-brand-500/40')} value={l.counted} placeholder="—"
                onChange={(e) => set(l.variant_id, e.target.value)} onBlur={() => persist(lines)} />
            </div>
          );
        })}
        {!shown.length && <p className="p-4 text-sm text-slate-500">No items match.</p>}
      </Card>
      {review && <ReviewCount draft={{ ...draft, lines }} lv={lv} maps={maps} cur={cur} onClose={() => setReview(false)} />}
      {discard && (
        <Modal open title="Discard this count?" onClose={() => setDiscard(false)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">What you entered will be thrown away. Stock does not change.</p>
          <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setDiscard(false)}>Keep counting</Button><Button variant="danger" onClick={() => { saveCount({ ...draft, status: 'rejected', decide_note: 'Discarded before sending', decided_at: new Date().toISOString() }); setDiscard(false); }}>Discard</Button></div>
        </Modal>
      )}
    </div>
  );
}

function ReviewCount({ draft, lv, maps, cur, onClose }) {
  const [note, setNote] = useState('');
  const lines = draft.lines.map((l) => ({ ...l, expected: onHand(lv, draft.location_id, l.variant_id) }));
  const s = countSummary(lines, (v) => maps.variants[v]?.price);
  const send = () => {
    const r = submitCount(draft.id, note.trim());
    toast.success(r.status === 'approved' ? 'Count matches — all good' : 'Count sent for approval', r.status === 'approved' ? 'Every item matched the app.' : 'Stock will be corrected once the owner or accounts approves.');
    onClose();
  };
  return (
    <Modal open title="Check before sending" onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/5"><p className="text-xs text-slate-500">Counted</p><p className="text-lg font-bold">{s.counted}</p></div>
        <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10"><p className="text-xs text-rose-700 dark:text-rose-300">Short</p><p className="text-lg font-bold text-rose-700 dark:text-rose-300">{s.short}</p><p className="text-xs text-rose-700 dark:text-rose-300">{money(-s.valueShort, cur)}</p></div>
        <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10"><p className="text-xs text-emerald-700 dark:text-emerald-300">Extra</p><p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{s.over}</p><p className="text-xs text-emerald-700 dark:text-emerald-300">{money(s.valueOver, cur)}</p></div>
      </div>
      {s.off.length ? (
        <div className="mt-4 max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="pb-1 font-medium">Item</th><th className="pb-1 text-right font-medium">App</th><th className="pb-1 text-right font-medium">Counted</th><th className="pb-1 text-right font-medium">Difference</th></tr></thead>
            <tbody>{s.off.map((r) => <tr key={r.variant_id} className="border-t border-slate-100 dark:border-white/5"><td className="py-1.5 pr-2">{maps.vname(r.variant_id)}</td><td className="py-1.5 text-right">{num(r.expected)}</td><td className="py-1.5 text-right">{num(r.counted)}</td><td className={cx('py-1.5 text-right font-semibold', r.diff < 0 ? 'text-rose-600' : 'text-emerald-600')}>{r.diff > 0 ? '+' : ''}{r.diff} ({money(r.value, cur)})</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">Everything you counted matches the app.</p>}
      {s.off.length > 0 && <Field label="Note for the owner (why it is different, if you know)" className="mt-4"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2 bottles broke last week" /></Field>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Back to counting</Button><Button onClick={send}><CheckCheck className="h-4 w-4" />{s.off.length ? 'Send for approval' : 'Finish'}</Button></div>
    </Modal>
  );
}

// ---------------------------------------------------------------- write-offs
function WriteoffTab({ loc, onDone }) {
  const { currency: cur } = useSettings();
  const maps = useMaps();
  const lv = useLevels();
  const catalog = useCatalog();
  const td = today();
  const [lines, setLines] = useState([]);
  const [pick, setPick] = useState({ variant_id: '', batch_id: '', qty: '', reason: 'expired' });
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const inStock = useMemo(() => catalog.filter((v) => onHand(lv, loc, v.id) > 0), [catalog, lv, loc]);
  const bs = pick.variant_id ? batchesAt(lv, loc, pick.variant_id, maps.batches).filter((b) => b.qty > 0) : [];
  const expired = useMemo(() => inStock.flatMap((v) => batchesAt(lv, loc, v.id, maps.batches).filter((b) => b.qty > 0 && b.expiry && expiryState(b.expiry, td) === 'expired').map((b) => ({ variant_id: v.id, batch_id: b.batch_id, qty: b.qty, reason: 'expired' }))), [inStock, lv, loc, maps.batches, td]);
  const avail = (vid, bid) => { const b = batchesAt(lv, loc, vid, maps.batches).find((x) => (x.batch_id || '') === (bid || '')); return b ? b.qty : onHand(lv, loc, vid); };
  const already = (vid, bid) => lines.filter((l) => l.variant_id === vid && (l.batch_id || '') === (bid || '')).reduce((a, l) => a + l.qty, 0);
  const add = () => {
    const qty = Math.floor(Number(pick.qty));
    if (!pick.variant_id || !(qty > 0)) return toast.error('Pick the item and how many');
    const bid = pick.batch_id || bs[0]?.batch_id || null;
    if (qty + already(pick.variant_id, bid) > avail(pick.variant_id, bid)) return toast.error('More than you have', `Only ${avail(pick.variant_id, bid)} in stock for that batch.`);
    setLines([...lines, { variant_id: pick.variant_id, batch_id: bid, qty, reason: pick.reason }]);
    setPick({ ...pick, variant_id: '', batch_id: '', qty: '' });
  };
  const addExpired = () => {
    const fresh = expired.filter((e) => !lines.some((l) => l.variant_id === e.variant_id && l.batch_id === e.batch_id));
    if (!fresh.length) return toast.info('No expired stock here');
    setLines([...lines, ...fresh]);
  };
  const needsPhoto = lines.some((l) => l.reason === 'damaged');
  const send = async () => {
    if (needsPhoto && !photos.length) return toast.error('Add a photo of the damaged items');
    setBusy(true);
    try { await submitWriteoff({ locationId: loc, lines, note: note.trim(), photos }); toast.success('Write-off sent for approval', 'Stock comes off once the owner or accounts approves.'); onDone(); } finally { setBusy(false); }
  };
  const label = (b) => (b.expiry ? `Expires ${dayLabel(b.expiry, true)}${expiryState(b.expiry, td) === 'expired' ? ' (EXPIRED)' : ''} · ${b.qty} left` : `No batch · ${b.qty} left`);

  return (
    <div className="space-y-3">
      {expired.length > 0 && (
        <Card className="flex items-center gap-3 border-rose-200 bg-rose-50 p-4 dark:bg-rose-500/10">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
          <p className="flex-1 text-sm text-rose-800 dark:text-rose-200"><b>{expired.reduce((a, e) => a + e.qty, 0)} expired item(s)</b> still counted as stock here. Take them off the shelf and write them off.</p>
          <Button size="sm" variant="outline" onClick={addExpired}>Add them</Button>
        </Card>
      )}
      <Card className="space-y-3 p-4">
        <p className="font-bold">What is being written off?</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Item"><Select value={pick.variant_id} onChange={(e) => setPick({ ...pick, variant_id: e.target.value, batch_id: '' })}><option value="">Choose…</option>{inStock.map((v) => <option key={v.id} value={v.id}>{maps.vname(v.id)} ({onHand(lv, loc, v.id)})</option>)}</Select></Field>
          <Field label="Batch"><Select value={pick.batch_id} onChange={(e) => setPick({ ...pick, batch_id: e.target.value })} disabled={!bs.length}>{bs.map((b) => <option key={b.batch_id || 'none'} value={b.batch_id || ''}>{label(b)}</option>)}</Select></Field>
          <Field label="Reason"><Select value={pick.reason} onChange={(e) => setPick({ ...pick, reason: e.target.value })}>{Object.entries(WRITEOFF_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="How many (single units)"><div className="flex gap-2"><Input type="number" inputMode="numeric" min="1" value={pick.qty} onChange={(e) => setPick({ ...pick, qty: e.target.value })} /><Button variant="outline" onClick={add}><Plus className="h-4 w-4" />Add</Button></div></Field>
        </div>
      </Card>
      {lines.length > 0 && (
        <Card className="space-y-3 p-4">
          <ul className="divide-y divide-slate-100 text-sm dark:divide-white/5">
            {lines.map((l, i) => (
              <li key={i} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{maps.vname(l.variant_id)}</p><p className="text-xs text-slate-500">{WRITEOFF_REASONS[l.reason]}{maps.batches[l.batch_id]?.expiry ? ` · batch expires ${dayLabel(maps.batches[l.batch_id].expiry, true)}` : ''}</p></div>
                <span className="font-semibold">−{l.qty}</span>
                <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <p className="text-right text-sm text-slate-500">Value at selling price: <b className="text-slate-900 dark:text-white">{money(writeoffValue(lines, (v) => maps.variants[v]?.price), cur)}</b></p>
          <Field label="What happened?"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Carton fell from the shelf" /></Field>
          <Field label={`Photo of the items${needsPhoto ? ' (required for damaged)' : ' (optional)'}`}><PhotoPicker value={photos} onChange={setPhotos} /></Field>
          <div className="flex justify-end"><Button loading={busy} onClick={send}><PackageX className="h-4 w-4" />Send for approval</Button></div>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- history & approval
function AdjustmentCard({ c, children }) {
  const { currency: cur } = useSettings();
  const maps = useMaps();
  const [view, setView] = useState(null);
  const price = (v) => maps.variants[v]?.price;
  const isCount = c.kind === 'count' || c.kind === 'opening';
  const s = isCount ? countSummary(c.lines, price) : null;
  const rows = isCount ? s.off : c.lines;
  const st = CSTATUS[c.status];
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start gap-2">
        <span className={cx('rounded-xl p-2', isCount ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>{isCount ? <ClipboardList className="h-5 w-5" /> : <PackageX className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{c.kind === 'opening' ? 'Opening stock count' : isCount ? 'Stock count' : c.kind === 'disposal' ? HOLD_ACTIONS[c.action]?.label : 'Write-off'} · {maps.shops[String(c.location_id).replace('#hold', '')]?.name}</p>
          <p className="text-xs text-slate-500">{maps.staff[c.submitted_by || c.started_by]?.name || '—'} · {when(c.submitted_at || c.started_at)}</p>
        </div>
        <Pill tone={st.tone}>{st.label}</Pill>
      </div>
      {isCount ? (
        <p className="text-sm">{s.counted} items counted · {s.off.length ? <><span className="text-rose-600">{s.short} short ({money(-s.valueShort, cur)})</span> · <span className="text-emerald-600">{s.over} extra ({money(s.valueOver, cur)})</span></> : 'no differences'}</p>
      ) : <p className="text-sm">{num(c.lines.reduce((a, l) => a + Number(l.qty), 0))} unit{c.lines.reduce((a, l) => a + Number(l.qty), 0) === 1 ? '' : 's'} · {money(writeoffValue(c.lines, price), cur)} at selling price</p>}
      {rows.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 text-sm dark:divide-white/5 dark:bg-white/5">
          {rows.map((r, i) => (
            <li key={i} className="flex justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate">{maps.vname(r.variant_id)}{!isCount && r.reason && <span className="text-xs text-slate-500"> · {WRITEOFF_REASONS[r.reason] || RETURN_REASONS[r.reason]}</span>}</span>
              {isCount ? <span className={cx('shrink-0 font-semibold', r.diff < 0 ? 'text-rose-600' : 'text-emerald-600')}>{num(r.expected)} → {num(r.counted)} ({r.diff > 0 ? '+' : ''}{r.diff})</span> : <span className="shrink-0 font-semibold text-rose-600">−{r.qty}</span>}
            </li>
          ))}
        </ul>
      )}
      {c.note && <p className="text-sm text-slate-600 dark:text-slate-300">“{c.note}”</p>}
      {c.photos?.length > 0 && <div className="flex gap-2">{c.photos.map((p) => <Thumb key={p} id={p} onOpen={setView} />)}</div>}
      {c.decided_at && c.status !== 'submitted' && <p className="text-xs text-slate-500">{st.label} by {maps.staff[c.decided_by]?.name || 'the app'} · {when(c.decided_at)}{c.decide_note ? ` — ${c.decide_note}` : ''}</p>}
      {children}
      <Viewer src={view} onClose={() => setView(null)} />
    </Card>
  );
}

function Approvals({ list }) {
  const [deciding, setDeciding] = useState(null);
  if (!list.length) return <Card><Empty icon={ShieldCheck} title="Nothing waiting">Counts and write-offs from shops and the warehouse appear here for approval.</Empty></Card>;
  return (
    <div className="space-y-3">
      {list.map((c) => (
        <AdjustmentCard key={c.id} c={c}>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeciding({ c, ok: false })}>Reject</Button>
            <Button size="sm" onClick={() => setDeciding({ c, ok: true })}><CheckCheck className="h-4 w-4" />Approve</Button>
          </div>
        </AdjustmentCard>
      ))}
      {deciding && <DecideModal {...deciding} onClose={() => setDeciding(null)} />}
    </div>
  );
}

function DecideModal({ c, ok, onClose }) {
  const [note, setNote] = useState('');
  const go = () => {
    if (!ok && !note.trim()) return toast.error('Say why it is rejected');
    decideAdjustment(c.id, ok, note.trim());
    toast.success(ok ? 'Approved — stock corrected' : 'Rejected — stock not changed');
    onClose();
  };
  return (
    <Modal open title={ok ? 'Approve and correct the stock?' : 'Reject this?'} onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300">{ok ? (c.kind === 'count' ? 'Each item’s stock is set to what was counted (sales made after the count are kept).' : 'These items are taken out of stock.') : 'Stock stays as it is. The shop is told why.'}</p>
      <Field label={ok ? 'Note (optional)' : 'Reason'} className="mt-3"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={ok ? 'e.g. Shortage recovered from staff' : 'e.g. Please recount Black Seed Oil'} /></Field>
      <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={ok ? 'primary' : 'danger'} onClick={go}>{ok ? 'Approve' : 'Reject'}</Button></div>
    </Modal>
  );
}

function HistoryTab({ loc }) {
  const counts = useStore((s) => s.db.counts);
  const list = counts.filter((c) => (c.location_id === loc || c.location_id === holdLoc(loc)) && c.status !== 'draft' && c.kind !== 'price' && c.decide_note !== 'Discarded before sending').sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''));
  if (!list.length) return <Card><Empty icon={History} title="No counts or write-offs yet" /></Card>;
  return <div className="space-y-3">{list.map((c) => <AdjustmentCard key={c.id} c={c} />)}</div>;
}

// ---------------------------------------------------------------- returned goods on hold at the warehouse
const HOLD_ACTIONS = {
  destroy: { label: 'Destroyed', verb: 'Destroy', hint: 'Disposed of safely. Taken out of stock for good.' },
  restock: { label: 'Put back into warehouse stock', verb: 'Put back into warehouse stock', hint: 'Checked and fine — moved into the warehouse’s normal stock, ready to issue to shops again.' },
};

function HoldTab() {
  const me = useMe();
  const hq = isHQ(me);
  const { currency: cur } = useSettings();
  const maps = useMaps();
  const lv = useLevels();
  const { warehouses } = useLocations();
  const transfers = useStore((s) => s.db.transfers);
  const [decide, setDecide] = useState(null);
  const whs = me.role === 'warehouse' ? warehouses.filter((w) => w.id === me.shop_id) : warehouses;
  // Why each batch came back: the reasons on the return transfers.
  const why = {};
  for (const t of transfers) if (t.kind === 'return' && t.status === 'received') for (const l of t.lines) for (const b of l.batches || []) {
    const k = `${t.to_id}|${l.variant_id}|${b.batch_id || ''}`;
    (why[k] ||= new Set()).add(`${RETURN_REASONS[l.reason] || 'Returned'} (${maps.shops[t.from_id]?.name || 'shop'})`);
  }
  const rows = whs.flatMap((w) => {
    const out = [];
    for (const [k, q] of lv) {
      if (q <= 0 || !k.startsWith(`${holdLoc(w.id)}|`)) continue;
      const [, variant_id, batch_id] = k.split('|');
      out.push({ wh: w.id, variant_id, batch_id: batch_id || null, qty: q, expiry: maps.batches[batch_id]?.expiry, why: [...(why[`${w.id}|${variant_id}|${batch_id}`] || [])].join(', ') });
    }
    return out;
  });
  if (!rows.length) return <Card><Empty icon={PackageX} title="Nothing on hold">Expired or damaged goods that shops send back wait here until the owner or accounts decides: destroy, or put back into warehouse stock.</Empty></Card>;
  const value = rows.reduce((a, r) => a + r.qty * (maps.variants[r.variant_id]?.price || 0), 0);
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1"><p className="font-bold">{num(rows.reduce((a, r) => a + r.qty, 0))} units on hold</p><p className="text-xs text-slate-500">Worth {money(value, cur)} at selling price. Not counted as stock and never sold.</p></div>
        {hq && <div className="flex flex-wrap gap-2">{Object.entries(HOLD_ACTIONS).map(([k, a]) => <Button key={k} size="sm" variant={k === 'restock' ? 'outline' : 'soft'} onClick={() => setDecide(k)}>{a.verb}</Button>)}</div>}
      </Card>
      <Card className="divide-y divide-slate-100 dark:divide-white/5">
        {rows.map((r) => (
          <div key={`${r.wh}${r.variant_id}${r.batch_id}`} className="flex items-center gap-3 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{maps.vname(r.variant_id)}</p>
              <p className="text-xs text-slate-500">{r.expiry ? `Batch expires ${dayLabel(r.expiry, true)}` : 'No batch'}{r.why ? ` · ${r.why}` : ''}{whs.length > 1 ? ` · ${maps.shops[r.wh]?.name}` : ''}</p>
            </div>
            <b>{num(r.qty)}</b>
          </div>
        ))}
      </Card>
      {!hq && <p className="text-xs text-slate-500">The owner or accounts decides what happens to these.</p>}
      {decide && <HoldModal action={decide} rows={rows} maps={maps} onClose={() => setDecide(null)} />}
    </div>
  );
}

function HoldModal({ action, rows, maps, onClose }) {
  const a = HOLD_ACTIONS[action];
  const [qty, setQty] = useState({});
  const [note, setNote] = useState('');
  const k = (r) => `${r.wh}|${r.variant_id}|${r.batch_id || ''}`;
  const chosen = rows.filter((r) => Number(qty[k(r)]) > 0);
  const go = () => {
    if (!chosen.length) return toast.error('Enter how many of each item');
    if (chosen.some((r) => Number(qty[k(r)]) > r.qty)) return toast.error('More than is on hold');
    for (const wh of [...new Set(chosen.map((r) => r.wh))]) {
      decideHold({ warehouseId: wh, action, note: note.trim(), lines: chosen.filter((r) => r.wh === wh).map((r) => ({ variant_id: r.variant_id, batch_id: r.batch_id, qty: Number(qty[k(r)]) })) });
    }
    toast.success(`${a.label}`, `${chosen.reduce((x, r) => x + Number(qty[k(r)]), 0)} units`);
    onClose();
  };
  return (
    <Modal open wide title={a.verb} onClose={onClose} footer={<Button className="w-full" variant={action === 'destroy' ? 'danger' : 'primary'} onClick={go}>{a.verb}</Button>}>
      <p className="mb-3 text-sm text-slate-500">{a.hint}</p>
      <div className="mb-2 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setQty(Object.fromEntries(rows.map((r) => [k(r), r.qty])))}>All</Button></div>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-white/5">
        {rows.map((r) => (
          <li key={k(r)} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1"><span className="block truncate">{maps.vname(r.variant_id)}</span><span className="text-xs text-slate-500">{r.qty} on hold{r.expiry ? ` · expires ${dayLabel(r.expiry, true)}` : ''}</span></span>
            <Input type="number" min="0" max={r.qty} inputMode="numeric" className="!w-20 shrink-0 text-right" aria-label={`How many ${maps.vname(r.variant_id)}`} value={qty[k(r)] ?? ''} onChange={(e) => setQty({ ...qty, [k(r)]: e.target.value })} />
          </li>
        ))}
      </ul>
      <Field label="Note" className="mt-3"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={action === 'destroy' ? 'e.g. Burnt at site with witness' : ''} /></Field>
    </Modal>
  );
}
