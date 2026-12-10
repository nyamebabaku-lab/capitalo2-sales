import { useMemo, useState } from 'react';
import { Search, PackagePlus, Boxes } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Field, Modal, Pill, Segment, Empty } from '../components/ui';
import { toast } from '../components/toast';
import { useMe, useDb, receiveStock } from '../data/store';
import { isHQ } from '../data/tables';
import { useLevels, useMaps, useLocations, useCatalog } from '../lib/useData';
import { onHand, reorderRule, stockState, batchesAt, expiryState, byLocation, suggestQty } from '../lib/stock';
import { today, addDays } from '../lib/dates';
import { num, dayLabel } from '../lib/format';

const EXP_LABEL = { expired: 'Expired', soon30: '≤ 30 days', soon60: '≤ 60 days', soon90: '≤ 90 days' };

export default function Stock() {
  const me = useMe();
  const loc = useLocations();
  const lv = useLevels();
  const maps = useMaps();
  const catalog = useCatalog();
  const batches = useDb('batches');
  const canSwitch = isHQ(me) || me.role === 'warehouse';
  const [where, setWhere] = useState(me.shop_id || loc.warehouses[0]?.id || loc.all[0]?.id);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [receiving, setReceiving] = useState(false);
  const td = today();
  const meta = useMemo(() => Object.fromEntries(batches.map((b) => [b.id, b])), [batches]);

  const rows = useMemo(() => catalog.map((v) => {
    const qty = onHand(lv, where, v.id);
    const rule = reorderRule(v, where);
    const bs = batchesAt(lv, where, v.id, meta).filter((b) => b.qty > 0 && b.expiry);
    const next = bs[0]?.expiry || null;
    return { v, qty, rule, state: stockState(qty, rule.level), next, exp: expiryState(next, td), suggest: suggestQty(qty, rule) };
  }), [catalog, lv, where, meta, td]);
  const counts = { low: rows.filter((r) => r.state !== 'ok').length, exp: rows.filter((r) => r.exp.state !== 'ok').length };
  const shown = rows.filter((r) => (filter === 'all' || (filter === 'low' ? r.state !== 'ok' : r.exp.state !== 'ok'))
    && `${r.v.product.name} ${r.v.name} ${r.v.sku}`.toLowerCase().includes(q.toLowerCase()));
  const canReceive = me.role === 'owner' || (me.role === 'warehouse' && maps.shops[where]?.kind === 'warehouse');

  return (
    <div className="animate-fade-in">
      <PageHead title="Stock" sub={maps.shops[where]?.name} right={canReceive && <Button onClick={() => setReceiving(true)}><PackagePlus className="h-4 w-4" />Receive</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {canSwitch && (
          <Select className="sm:w-56" value={where} onChange={(e) => setWhere(e.target.value)}>
            {loc.all.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        )}
        <Segment value={filter} onChange={setFilter} options={[{ id: 'all', label: `All ${rows.length}` }, { id: 'low', label: `Reorder ${counts.low}` }, { id: 'exp', label: `Expiring ${counts.exp}` }]} />
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
          <Input className="pl-10" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <Card>
        {shown.length === 0 ? <Empty icon={Boxes} title="Nothing to show" /> : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {shown.map((r) => (
              <li key={r.v.id}>
                <button onClick={() => setOpen(r.v)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{r.v.product.name} · {r.v.name}</p>
                    <p className="text-xs text-slate-500">Reorder at {num(r.rule.level)}{r.next ? ` · next expiry ${dayLabel(r.next, true)}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-lg font-bold">{num(r.qty)}</span>
                    <div className="flex gap-1">
                      {r.state !== 'ok' && <Pill tone={r.state}>{r.state === 'out' ? 'Out' : `Order ${num(r.suggest)}`}</Pill>}
                      {r.exp.state !== 'ok' && <Pill tone={r.exp.state}>{EXP_LABEL[r.exp.state]}</Pill>}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {open && <ItemModal v={open} where={where} lv={lv} meta={meta} maps={maps} locs={loc.all} onClose={() => setOpen(null)} />}
      {receiving && <ReceiveModal where={where} catalog={catalog} onClose={() => setReceiving(false)} />}
    </div>
  );
}

function ItemModal({ v, where, lv, meta, maps, locs, onClose }) {
  const bs = batchesAt(lv, where, v.id, meta).filter((b) => b.qty !== 0);
  const per = byLocation(lv, v.id);
  const td = today();
  return (
    <Modal open onClose={onClose} title={`${v.product.name} · ${v.name}`}>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Batches at {maps.shops[where]?.name}</h3>
      {bs.length === 0 ? <p className="mb-4 text-sm text-slate-500">No stock here.</p> : (
        <ul className="mb-4 divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-white/5 dark:border-white/5">
          {bs.map((b) => {
            const e = expiryState(b.expiry, td);
            return (
              <li key={b.batch_id || 'none'} className="flex items-center justify-between p-3 text-sm">
                <span>{b.batch_id ? `Batch ${meta[b.batch_id]?.code || '—'}` : 'No batch'}<span className="block text-xs text-slate-500">{b.expiry ? `Expires ${dayLabel(b.expiry, true)}` : 'No expiry date'}</span></span>
                <span className="text-right"><b>{num(b.qty)}</b>{e.state !== 'ok' && <Pill tone={e.state} className="ml-2">{EXP_LABEL[e.state]}</Pill>}</span>
              </li>
            );
          })}
        </ul>
      )}
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">All locations</h3>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-white/5 dark:border-white/5">
        {locs.map((l) => {
          const qty = per[l.id] || 0;
          const st = stockState(qty, reorderRule(v, l.id).level);
          return <li key={l.id} className="flex items-center justify-between p-3 text-sm"><span>{l.name}</span><span className="flex items-center gap-2"><b>{num(qty)}</b>{st !== 'ok' && <Pill tone={st}>{st === 'out' ? 'Out' : 'Low'}</Pill>}</span></li>;
        })}
      </ul>
    </Modal>
  );
}

function ReceiveModal({ where, catalog, onClose }) {
  const [f, setF] = useState({ variantId: catalog[0]?.id || '', cartons: '', units: '', code: '', expiry: addDays(today(), 365), note: '' });
  const v = catalog.find((x) => x.id === f.variantId);
  const per = v?.packs?.[0]?.units || 0;
  const qty = (Number(f.cartons) || 0) * per + (Number(f.units) || 0);
  return (
    <Modal open onClose={onClose} title="Receive stock" footer={<Button className="w-full" disabled={!v || qty <= 0} onClick={() => {
      receiveStock({ locationId: where, variantId: v.id, qty, batchCode: f.code.trim(), expiry: f.expiry || null, note: f.note });
      toast.success('Stock added', `${num(qty)} × ${v.product.name} ${v.name}`);
      onClose();
    }}>Add {num(qty)} units</Button>}>
      <div className="space-y-3">
        <Field label="Item"><Select value={f.variantId} onChange={(e) => setF({ ...f, variantId: e.target.value })}>{catalog.map((x) => <option key={x.id} value={x.id}>{x.product.name} · {x.name}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-2">
          {per > 0 && <Field label={`${v.packs[0].name}s (${per} each)`}><Input inputMode="numeric" value={f.cartons} onChange={(e) => setF({ ...f, cartons: e.target.value.replace(/\D/g, '') })} placeholder="0" /></Field>}
          <Field label="Single units"><Input inputMode="numeric" value={f.units} onChange={(e) => setF({ ...f, units: e.target.value.replace(/\D/g, '') })} placeholder="0" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Batch / lot no."><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
          <Field label="Expiry date"><Input type="date" value={f.expiry} onChange={(e) => setF({ ...f, expiry: e.target.value })} /></Field>
        </div>
        <Field label="Note (e.g. production batch, delivery no.)"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
