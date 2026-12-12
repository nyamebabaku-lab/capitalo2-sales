import { useMemo, useState } from 'react';
import { Truck, Send, PackageCheck, ArrowRight, Plus, Trash2, Search, ClipboardCheck, AlertTriangle, Ban, Wand2, CheckCheck, Inbox, Undo2 } from 'lucide-react';
import { PhotoPicker, Thumb, Viewer } from '../components/Photos';
import { Card, PageHead, Button, Input, Select, Field, Modal, Pill, Segment, Empty, cx } from '../components/ui';
import { toast } from '../components/toast';
import { useStore, useFeature, useMe, issueTransfer, receiveTransfer, cancelTransfer, requestStock, resolveShort, returnGoods } from '../data/store';
import { useLevels, useMaps, useLocations, useCatalog } from '../lib/useData';
import { onHand, batchesAt } from '../lib/stock';
import { STATUS, KINDS, RETURN_REASONS, kindOf, differences, totalUnits, transferNo } from '../lib/transfers';
import { stockAlerts } from '../lib/alerts';
import { num, hm, dayLabel } from '../lib/format';
import { ymd, today } from '../lib/dates';

const when = (x) => (x ? `${dayLabel(ymd(new Date(x)))} ${hm(x)}` : '');

export default function Transfers() {
  const me = useMe();
  const all = useStore((s) => s.db.transfers);
  const maps = useMaps();
  const loc = useLocations();
  const here = me.shop_id; // my shop / warehouse (null for owner = everything)
  const isShop = me.role === 'manager' || me.role === 'attendant';
  const mine = useMemo(() => all.filter((t) => !here || t.from_id === here || t.to_id === here)
    .sort((a, b) => (b.sent_at || b.requested_at || b.created_at || '').localeCompare(a.sent_at || a.requested_at || a.created_at || '')), [all, here]);
  const n = (f) => mine.filter(f).length;
  const toMe = (t) => t.status === 'sent' && here && t.to_id === here;
  const tabs = [
    ...(here ? [{ id: 'confirm', label: `To receive ${n(toMe)}`, f: toMe }] : []),
    { id: 'req', label: `Requests ${n((t) => t.status === 'requested')}`, f: (t) => t.status === 'requested' },
    { id: 'transit', label: `On the way ${n((t) => t.status === 'sent' && !toMe(t))}`, f: (t) => t.status === 'sent' && !toMe(t) },
    ...(me.role !== 'attendant' ? [{ id: 'short', label: `Differences ${n((t) => t.short && !t.short_resolved)}`, f: (t) => t.short && !t.short_resolved }] : []),
    { id: 'done', label: 'History', f: (t) => t.status === 'received' || t.status === 'cancelled' },
  ];
  const [tab, setTab] = useState(() => (tabs.slice(0, -1).find((t) => mine.some(t.f)) || tabs[0]).id);
  const [modal, setModal] = useState(null);
  const list = mine.filter((tabs.find((t) => t.id === tab) || tabs[0]).f);
  const wh = loc.warehouses[0];
  const returnsOn = useFeature('returns');
  const canSend = me.role === 'manager' || me.role === 'warehouse' || me.role === 'owner';

  return (
    <div className="animate-fade-in">
      <PageHead title={isShop ? 'Deliveries' : 'Transfers'} sub={isShop ? 'Stock between your shop, other shops and the warehouse' : 'Stock moving between the warehouse and shops'} />
      {canSend && (
          <div className="-mt-2 mb-4 flex flex-wrap gap-2">
            {me.role !== 'warehouse' && me.role !== 'owner' && <Button variant="soft" size="sm" className="whitespace-nowrap" onClick={() => setModal({ kind: 'request' })}><Plus className="h-4 w-4" />Request</Button>}
            <Button size="sm" className="whitespace-nowrap" onClick={() => setModal({ kind: 'issue' })}><Send className="h-4 w-4" />{me.role === 'manager' ? 'Send to a shop' : 'Issue stock'}</Button>
            {me.role === 'manager' && wh && returnsOn && <Button variant="outline" size="sm" className="whitespace-nowrap" onClick={() => setModal({ kind: 'return' })}><Undo2 className="h-4 w-4" />Return to warehouse</Button>}
          </div>
      )}
      <div className="mb-4 overflow-x-auto"><Segment value={tab} onChange={setTab} options={tabs} /></div>
      {list.length === 0 ? <Card><Empty icon={Inbox} title={tab === 'confirm' ? 'Nothing waiting to be received' : 'Nothing here'} /></Card> : (
        <div className="space-y-3">
          {list.map((t) => <TransferCard key={t.id} t={t} me={me} maps={maps} onOpen={setModal} />)}
        </div>
      )}
      {modal?.kind === 'issue' && <IssueModal fromId={modal.t?.from_id || here || wh?.id} request={modal.t} shops={loc.shops} onClose={() => setModal(null)} />}
      {modal?.kind === 'request' && <RequestModal toId={here} sources={loc.all.filter((l) => l.id !== here)} onClose={() => setModal(null)} />}
      {modal?.kind === 'return' && <ReturnModal fromId={here} warehouses={loc.warehouses} onClose={() => setModal(null)} />}
      {modal?.kind === 'receive' && <ReceiveModal t={modal.t} maps={maps} onClose={() => setModal(null)} />}
      {modal?.kind === 'cancel' && <CancelModal t={modal.t} onClose={() => setModal(null)} />}
      {modal?.kind === 'resolve' && <ResolveModal t={modal.t} maps={maps} onClose={() => setModal(null)} />}
    </div>
  );
}

function TransferCard({ t, me, maps, onOpen }) {
  const st = STATUS[t.status];
  const lines = t.status === 'requested' ? t.request_lines : t.lines;
  const diffs = differences(t.lines || []);
  const here = me.shop_id;
  const owner = me.role === 'owner';
  const atFrom = here === t.from_id && (me.role === 'manager' || me.role === 'warehouse');
  const atTo = here === t.to_id && (me.role === 'manager' || me.role === 'warehouse');
  const kind = kindOf(t);
  const [view, setView] = useState(null);
  return (
    <Card className={cx('p-4', t.status === 'sent' && here === t.to_id && 'ring-2 ring-amber-400')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 font-bold">{maps.shops[t.from_id]?.name}<ArrowRight className="h-4 w-4 text-slate-400" />{maps.shops[t.to_id]?.name}</p>
          <p className="text-xs text-slate-500">{transferNo(t)} · {t.status === 'requested' ? `asked by ${maps.staff[t.requested_by]?.name || '—'} ${when(t.requested_at)}` : `sent by ${maps.staff[t.sent_by]?.name || '—'} ${when(t.sent_at)}`}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {kind !== 'supply' && <Pill tone={kind === 'return' ? 'out' : 'brand'}>{KINDS[kind].label}</Pill>}
          <Pill tone={st.tone}>{st.label}</Pill>
          {t.short && <Pill tone={t.short_resolved ? 'gray' : 'out'}>{t.short_resolved ? 'Difference checked' : 'Difference'}</Pill>}
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {lines.slice(0, 6).map((l, i) => {
          const d = diffs.find((x) => x.variant_id === l.variant_id);
          return (
            <li key={`${l.variant_id}${i}`} className="flex justify-between gap-2">
              <span className="truncate">{maps.vname(l.variant_id)}{l.reason && <span className="text-xs text-rose-600"> · {RETURN_REASONS[l.reason] || l.reason}</span>}</span>
              <span className="shrink-0 font-semibold">{num(l.qty)}{t.status === 'received' && d && <span className="ml-1 text-rose-600">→ {num(d.received)} arrived</span>}</span>
            </li>
          );
        })}
        {lines.length > 6 && <li className="text-xs text-slate-500">+{lines.length - 6} more items</li>}
      </ul>
      {t.photos?.length > 0 && <div className="mt-2 flex gap-2">{t.photos.map((p) => <Thumb key={p} id={p} onOpen={setView} />)}</div>}
      <p className="mt-2 text-xs text-slate-500">{lines.length} item{lines.length === 1 ? '' : 's'} · {num(totalUnits(lines))} units
        {t.note ? ` · ${t.note}` : ''}{t.request_note ? ` · “${t.request_note}”` : ''}
        {t.status === 'received' ? ` · confirmed by ${maps.staff[t.received_by]?.name || '—'} ${when(t.received_at)}` : ''}
        {t.receive_note ? ` · “${t.receive_note}”` : ''}{t.cancel_reason ? ` · cancelled: ${t.cancel_reason}` : ''}{t.short_note ? ` · ${t.short_note}` : ''}</p>
      {kind === 'return' && t.status === 'received' && <p className="mt-1 text-xs text-slate-500">In the warehouse hold stock — owner / accounts decide: destroy, or put back into warehouse stock.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {t.status === 'sent' && atTo && <Button onClick={() => onOpen({ kind: 'receive', t })}><ClipboardCheck className="h-4 w-4" />Count & confirm</Button>}
        {t.status === 'sent' && me.role === 'attendant' && here === t.to_id && <p className="text-xs text-amber-700">Your shop manager must count and confirm this delivery.</p>}
        {t.status === 'requested' && (atFrom || (owner && maps.shops[t.from_id]?.kind === 'warehouse')) && <Button onClick={() => onOpen({ kind: 'issue', t })}><Send className="h-4 w-4" />Send this request</Button>}
        {t.status === 'sent' && (atFrom || owner) && <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: 'cancel', t })}><Ban className="h-4 w-4" />Cancel transfer</Button>}
        {t.status === 'requested' && (atFrom || atTo || owner) && <Button variant="ghost" size="sm" onClick={() => onOpen({ kind: 'cancel', t })}><Ban className="h-4 w-4" />{atTo ? 'Withdraw' : 'Decline'}</Button>}
        {t.short && !t.short_resolved && (atFrom || owner) && <Button variant="soft" size="sm" onClick={() => onOpen({ kind: 'resolve', t })}><AlertTriangle className="h-4 w-4" />Look into difference</Button>}
      </div>
      <Viewer src={view} onClose={() => setView(null)} />
    </Card>
  );
}

/** Pick items and quantities. `extra(v)` shows helpful numbers per item (stock here / there). */
function LinesEditor({ lines, setLines, extra, warn }) {
  const catalog = useCatalog();
  const [q, setQ] = useState('');
  const by = Object.fromEntries(catalog.map((v) => [v.id, v]));
  const found = q ? catalog.filter((v) => !lines.some((l) => l.variant_id === v.id) && `${v.product.name} ${v.name} ${v.sku}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const set = (i, qty) => setLines(lines.map((l, j) => (j === i ? { ...l, qty } : l)));
  return (
    <div>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
        <Input className="pl-10" placeholder="Add an item…" value={q} onChange={(e) => setQ(e.target.value)} />
        {found.length > 0 && (
          <ul className="absolute inset-x-0 top-12 z-10 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-ink-900">
            {found.map((v) => <li key={v.id}><button className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setLines([...lines, { variant_id: v.id, qty: v.packs?.[0]?.units || 1 }]); setQ(''); }}>{v.product.name} · {v.name}<span className="ml-2 text-xs text-slate-500">{extra(v)}</span></button></li>)}
          </ul>
        )}
      </div>
      {lines.length === 0 ? <p className="py-4 text-center text-sm text-slate-500">No items yet.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {lines.map((l, i) => {
            const v = by[l.variant_id];
            const per = v?.packs?.[0]?.units;
            const w = warn?.(v, Number(l.qty));
            return (
              <li key={l.variant_id} className="py-2">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{v ? `${v.product.name} · ${v.name}` : 'Unknown'}</span><span className="text-xs text-slate-500">{v && extra(v)}{per && Number(l.qty) >= per ? ` · ${Math.floor(Number(l.qty) / per)} ${v.packs[0].name.toLowerCase()}${Math.floor(Number(l.qty) / per) === 1 ? '' : 's'}${Number(l.qty) % per ? ` + ${Number(l.qty) % per}` : ''}` : ''}</span></span>
                  <Input className="!h-10 !w-20 shrink-0 text-center" inputMode="numeric" value={l.qty} onChange={(e) => set(i, e.target.value.replace(/\D/g, ''))} />
                  <button className="p-2 text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                </div>
                {w && <p className="mt-1 text-xs text-amber-600">{w}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function IssueModal({ fromId, request, shops, onClose }) {
  const lv = useLevels();
  const variants = useStore((s) => s.db.variants);
  const maps = useMaps();
  const [toId, setToId] = useState(request?.to_id || '');
  const [lines, setLines] = useState(request ? request.request_lines.map((l) => ({ ...l })) : []);
  const [note, setNote] = useState('');
  const addLow = () => {
    const shop = shops.find((s) => s.id === toId);
    if (!shop) return;
    const low = stockAlerts({ lv, variants, locations: [shop] });
    const add = low.filter((a) => !lines.some((l) => l.variant_id === a.variant_id))
      .map((a) => ({ variant_id: a.variant_id, qty: Math.min(a.suggest, Math.max(0, onHand(lv, fromId, a.variant_id))) }))
      .filter((l) => l.qty > 0);
    setLines([...lines, ...add]);
    toast.info(add.length ? `Added ${add.length} low item${add.length === 1 ? '' : 's'}` : 'No low items the warehouse can cover');
  };
  const ok = toId && lines.length && lines.every((l) => Number(l.qty) > 0);
  const send = () => {
    const t = issueTransfer({ fromId, toId, lines, note: note.trim(), transferId: request?.id || null, kind: maps.shops[fromId]?.kind === 'shop' ? 'shop' : 'supply' });
    toast.success('Stock issued', `${transferNo(t)} — ${maps.shops[toId]?.name} will be asked to count and confirm it.`);
    onClose();
  };
  return (
    <Modal open wide onClose={onClose} title={request ? `Send request ${transferNo(request)}` : `Send stock from ${maps.shops[fromId]?.name || ''}`} footer={<Button size="lg" className="w-full" disabled={!ok} onClick={send}><Truck className="h-5 w-5" />Send {num(totalUnits(lines))} units</Button>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">From <b className="text-slate-800 dark:text-slate-100">{maps.shops[fromId]?.name}</b></p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="To shop" className="min-w-[160px] flex-1">
            <Select value={toId} disabled={!!request} onChange={(e) => setToId(e.target.value)}><option value="">Choose shop…</option>{shops.filter((s) => s.id !== fromId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
          {!request && <Button variant="soft" disabled={!toId} onClick={addLow}><Wand2 className="h-4 w-4" />Add its low items</Button>}
        </div>
        {request?.request_note && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-900 dark:bg-brand-500/10 dark:text-brand-100">“{request.request_note}” — {maps.staff[request.requested_by]?.name}</p>}
        <LinesEditor lines={lines} setLines={setLines}
          extra={(v) => `here ${num(onHand(lv, fromId, v.id))}${toId ? ` · there ${num(onHand(lv, toId, v.id))}` : ''}`}
          warn={(v, q) => (v && q > onHand(lv, fromId, v.id) ? `Only ${num(onHand(lv, fromId, v.id))} at ${maps.shops[fromId]?.name}.` : null)} />
        <Field label="Note for the shop (driver, vehicle…)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-xs text-slate-500">Stock leaves {maps.shops[fromId]?.name} now. It is added to the other shop only after its manager counts it and confirms.</p>
      </div>
    </Modal>
  );
}

function RequestModal({ toId, sources, onClose }) {
  const lv = useLevels();
  const variants = useStore((s) => s.db.variants);
  const maps = useMaps();
  const [fromId, setFromId] = useState((sources.find((l) => l.kind === 'warehouse') || sources[0])?.id || '');
  const [lines, setLines] = useState(() => stockAlerts({ lv, variants, locations: [{ id: toId }] }).map((a) => ({ variant_id: a.variant_id, qty: a.suggest })));
  const [note, setNote] = useState('');
  const ok = fromId && lines.length && lines.every((l) => Number(l.qty) > 0);
  const send = () => {
    requestStock({ fromId, toId, lines: lines.map((l) => ({ ...l, qty: Number(l.qty) })), note: note.trim(), kind: maps.shops[fromId]?.kind === 'shop' ? 'shop' : 'supply' });
    toast.success(`Request sent to ${maps.shops[fromId]?.name}`);
    onClose();
  };
  return (
    <Modal open wide onClose={onClose} title="Request stock" footer={<Button size="lg" className="w-full" disabled={!ok} onClick={send}><Send className="h-5 w-5" />Send request</Button>}>
      <Field label="Ask" className="mb-3"><Select value={fromId} onChange={(e) => setFromId(e.target.value)}>{sources.map((l) => <option key={l.id} value={l.id}>{l.name}{l.kind === 'warehouse' ? ' (warehouse)' : ''}</option>)}</Select></Field>
      <p className="mb-3 text-sm text-slate-500">Your low items are already filled in. Change anything you need.</p>
      <LinesEditor lines={lines} setLines={setLines} extra={(v) => `here ${num(onHand(lv, toId, v.id))} · ${maps.shops[fromId]?.name || ''} has ${num(onHand(lv, fromId, v.id))}`}
        warn={(v, q) => (v && fromId && q > onHand(lv, fromId, v.id) ? `${maps.shops[fromId]?.name} only has ${num(onHand(lv, fromId, v.id))}.` : null)} />
      <Field label="Note (optional)" className="mt-3"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

/** A shop sends expired / damaged goods back to the warehouse. They go into the warehouse's hold stock. */
function ReturnModal({ fromId, warehouses, onClose }) {
  const lv = useLevels();
  const maps = useMaps();
  const catalog = useCatalog();
  const td = today();
  const [toId, setToId] = useState(warehouses[0]?.id || '');
  const [lines, setLines] = useState([]);
  const [pick, setPick] = useState({ variant_id: '', batch_id: '', qty: '', reason: 'expired' });
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const inStock = catalog.filter((v) => onHand(lv, fromId, v.id) > 0);
  const bs = pick.variant_id ? batchesAt(lv, fromId, pick.variant_id, maps.batches).filter((b) => b.qty > 0) : [];
  const expired = inStock.flatMap((v) => batchesAt(lv, fromId, v.id, maps.batches).filter((b) => b.qty > 0 && b.expiry && b.expiry < td).map((b) => ({ variant_id: v.id, batch_id: b.batch_id, qty: b.qty, reason: 'expired' })));
  const used = (vid, bid) => lines.filter((l) => l.variant_id === vid && (l.batch_id || '') === (bid || '')).reduce((a, l) => a + l.qty, 0);
  const add = () => {
    const qty = Math.floor(Number(pick.qty));
    const b = bs.find((x) => (x.batch_id || '') === pick.batch_id) || bs[0];
    if (!b || !(qty > 0)) return toast.error('Pick the item and how many');
    if (qty + used(pick.variant_id, b.batch_id) > b.qty) return toast.error('More than you have', `Only ${b.qty} of that batch here.`);
    setLines([...lines, { variant_id: pick.variant_id, batch_id: b.batch_id, qty, reason: pick.reason }]);
    setPick({ ...pick, variant_id: '', batch_id: '', qty: '' });
  };
  const addExpired = () => { const fresh = expired.filter((e) => !lines.some((l) => l.variant_id === e.variant_id && l.batch_id === e.batch_id)); if (!fresh.length) return toast.info('No expired stock here'); setLines([...lines, ...fresh]); };
  const send = async () => {
    setBusy(true);
    try { const t = await returnGoods({ fromId, toId, lines, note: note.trim(), photos }); toast.success('Return sent', `${transferNo(t)} — the warehouse counts and confirms it.`); onClose(); } finally { setBusy(false); }
  };
  const label = (b) => `${b.expiry ? `expires ${dayLabel(b.expiry, true)}${b.expiry < td ? ' (EXPIRED)' : ''}` : 'no batch'} · ${b.qty} here`;
  return (
    <Modal open wide onClose={onClose} title="Return goods to the warehouse" footer={<Button size="lg" className="w-full" disabled={!lines.length || !toId} loading={busy} onClick={send}><Undo2 className="h-5 w-5" />Send {num(totalUnits(lines))} units back</Button>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">For expired, damaged or faulty goods. They leave your stock now and wait at the warehouse (not for sale) until the owner decides.</p>
        {warehouses.length > 1 && <Field label="To"><Select value={toId} onChange={(e) => setToId(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>}
        {expired.length > 0 && <Button variant="soft" size="sm" onClick={addExpired}><Wand2 className="h-4 w-4" />Add all expired stock ({expired.reduce((a, e) => a + e.qty, 0)})</Button>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Item"><Select value={pick.variant_id} onChange={(e) => setPick({ ...pick, variant_id: e.target.value, batch_id: '' })}><option value="">Choose…</option>{inStock.map((v) => <option key={v.id} value={v.id}>{maps.vname(v.id)} ({onHand(lv, fromId, v.id)})</option>)}</Select></Field>
          <Field label="Batch"><Select value={pick.batch_id} disabled={!bs.length} onChange={(e) => setPick({ ...pick, batch_id: e.target.value })}>{bs.map((b) => <option key={b.batch_id || 'none'} value={b.batch_id || ''}>{label(b)}</option>)}</Select></Field>
          <Field label="Reason"><Select value={pick.reason} onChange={(e) => setPick({ ...pick, reason: e.target.value })}>{Object.entries(RETURN_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="How many (single units)"><div className="flex gap-2"><Input type="number" inputMode="numeric" min="1" value={pick.qty} onChange={(e) => setPick({ ...pick, qty: e.target.value })} /><Button variant="outline" onClick={add}><Plus className="h-4 w-4" />Add</Button></div></Field>
        </div>
        {lines.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 text-sm dark:divide-white/5 dark:bg-white/5">
            {lines.map((l, i) => (
              <li key={i} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{maps.vname(l.variant_id)} <span className="text-xs text-rose-600">· {RETURN_REASONS[l.reason]}</span></span>
                <b>{l.qty}</b>
                <button className="p-1 text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customer returned 2 bottles with broken seals" /></Field>
        <Field label="Photos (optional)"><PhotoPicker value={photos} onChange={setPhotos} /></Field>
      </div>
    </Modal>
  );
}

/** The shop manager counts each item. Stock is only added when they confirm. */
function ReceiveModal({ t, maps, onClose }) {
  const [got, setGot] = useState({});
  const [note, setNote] = useState('');
  const filled = t.lines.every((l) => got[l.variant_id] !== undefined && got[l.variant_id] !== '');
  const diffs = differences(t.lines.map((l) => ({ ...l, received: got[l.variant_id] === undefined || got[l.variant_id] === '' ? null : Number(got[l.variant_id]) })));
  const ok = filled && (diffs.length === 0 || note.trim().length > 2);
  const confirmIt = () => {
    receiveTransfer(t.id, Object.fromEntries(t.lines.map((l) => [l.variant_id, Number(got[l.variant_id])])), note.trim());
    toast.success('Delivery confirmed', diffs.length ? 'Stock added. The difference has been reported to the warehouse and owner.' : 'Stock added to your shop.');
    onClose();
  };
  return (
    <Modal open wide onClose={onClose} title={`Count delivery ${transferNo(t)}`} footer={<Button size="lg" variant="success" className="w-full" disabled={!ok} onClick={confirmIt}><PackageCheck className="h-5 w-5" />Confirm & add to stock</Button>}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Count what actually arrived and type the number for each item. Nothing is added to your stock until you confirm.</p>
      <Button size="sm" variant="outline" className="mb-2" onClick={() => setGot(Object.fromEntries(t.lines.map((l) => [l.variant_id, String(l.qty)])))}><CheckCheck className="h-4 w-4" />Everything arrived as sent</Button>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {t.lines.map((l) => {
          const v = got[l.variant_id];
          const bad = v !== undefined && v !== '' && Number(v) !== l.qty;
          return (
            <li key={l.variant_id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium">{maps.vname(l.variant_id)}</span>
                <span className="text-xs text-slate-500">Sent {num(l.qty)} · {l.batches.map((b) => (b.batch_id ? `batch ${maps.batches[b.batch_id]?.code || '—'}${maps.batches[b.batch_id]?.expiry ? ` exp ${dayLabel(maps.batches[b.batch_id].expiry, true)}` : ''}` : 'no batch')).join(', ')}</span>
              </span>
              <Input className={cx('!h-11 !w-20 shrink-0 text-center font-bold', bad && '!border-rose-400 !text-rose-600')} inputMode="numeric" placeholder="?" value={v ?? ''} onChange={(e) => setGot({ ...got, [l.variant_id]: e.target.value.replace(/\D/g, '') })} />
            </li>
          );
        })}
      </ul>
      {diffs.length > 0 && (
        <div className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="font-semibold">{diffs.length} item{diffs.length === 1 ? '' : 's'} different from what was sent:</p>
          <ul className="mt-1 text-xs">{diffs.map((d) => <li key={d.variant_id}>{maps.vname(d.variant_id)}: {d.diff < 0 ? `${num(-d.diff)} missing` : `${num(d.diff)} extra`}</li>)}</ul>
          <Field label="What happened? (required)" className="mt-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2 bottles broken in the box" /></Field>
        </div>
      )}
    </Modal>
  );
}

function CancelModal({ t, onClose }) {
  const [reason, setReason] = useState('');
  const sent = t.status === 'sent';
  return (
    <Modal open onClose={onClose} title={sent ? 'Cancel this transfer?' : 'Close this request?'} footer={<>
      <Button variant="outline" className="flex-1" onClick={onClose}>Keep it</Button>
      <Button variant="danger" className="flex-1" disabled={!reason.trim()} onClick={() => { cancelTransfer(t.id, reason.trim()); toast.success(sent ? 'Transfer cancelled — stock is back in the warehouse' : 'Request closed'); onClose(); }}>{sent ? 'Cancel transfer' : 'Close request'}</Button>
    </>}>
      {sent && <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Only do this if the goods never left the warehouse or came back. The shop will no longer be able to confirm it.</p>}
      <Field label="Reason"><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

function ResolveModal({ t, maps, onClose }) {
  const [note, setNote] = useState('');
  const diffs = differences(t.lines);
  return (
    <Modal open onClose={onClose} title={`Difference on ${transferNo(t)}`} footer={<Button className="w-full" disabled={note.trim().length < 3} onClick={() => { resolveShort(t.id, note.trim()); toast.success('Marked as checked'); onClose(); }}>Mark as checked</Button>}>
      <ul className="mb-3 space-y-1 text-sm">{diffs.map((d) => <li key={d.variant_id} className="flex justify-between"><span>{maps.vname(d.variant_id)}</span><span className={d.diff < 0 ? 'text-rose-600' : 'text-emerald-600'}>sent {num(d.sent)}, arrived {num(d.received)}</span></li>)}</ul>
      {t.receive_note && <p className="mb-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">Shop said: “{t.receive_note}” — {maps.staff[t.received_by]?.name}</p>}
      <Field label="What you found / did"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. driver returned 2 bottles; deducted from pay" /></Field>
    </Modal>
  );
}
