import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Ban, Receipt, CloudUpload } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Modal, Field, Pill, Empty, Stat } from '../components/ui';
import { toast } from '../components/toast';
import { isHQ } from '../data/tables';
import { useStore, useMe, useSettings, voidSale } from '../data/store';
import { useMaps, useLocations } from '../lib/useData';
import { summarize } from '../lib/sales';
import { today, addDays } from '../lib/dates';
import { money, hm, dayLabel } from '../lib/format';

export default function Sales() {
  const me = useMe();
  const { currency: cur } = useSettings();
  const all = useStore((s) => s.db.sales);
  const expenses = useStore((s) => s.db.expenses);
  const outbox = useStore((s) => s.outbox);
  const maps = useMaps();
  const { shops } = useLocations();
  const [day, setDay] = useState(today());
  const [shop, setShop] = useState(me.shop_id || '');
  const [voiding, setVoiding] = useState(null);
  const waiting = useMemo(() => new Set(outbox.filter((o) => o.table === 'sales').map((o) => o.row.id)), [outbox]);
  const list = all.filter((s) => s.day === day && (!shop || s.shop_id === shop)).sort((a, b) => b.at.localeCompare(a.at));
  const sum = summarize({ sales: all, expenses, from: day, to: day, shopId: shop || null });
  const canVoid = me.role === 'owner' || me.role === 'manager';

  return (
    <div className="animate-fade-in">
      <PageHead title="Sales" sub={dayLabel(day, true)} right={
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></Button>
          <Input type="date" className="!h-9 !w-36 text-sm" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <Button size="sm" variant="outline" disabled={day >= today()} onClick={() => setDay(addDays(day, 1))} aria-label="Next day"><ChevronRight className="h-4 w-4" /></Button>
        </div>
      } />
      {isHQ(me) && (
        <Select className="mb-4 sm:w-64" value={shop} onChange={(e) => setShop(e.target.value)}>
          <option value="">All shops</option>
          {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total" value={money(sum.total, cur)} sub={`${sum.count} sales`} />
        <Stat label="Cash / MoMo" value={money(sum.cash, cur)} sub={`MoMo ${money(sum.momo, cur)}`} tone="green" />
        <Stat label="Credit" value={money(sum.credit, cur)} tone="violet" />
        <Stat label="Discounts · expenses" value={money(sum.discount, cur)} sub={`Expenses ${money(sum.expenses, cur)}`} tone="rose" />
      </div>
      <Card>
        {list.length === 0 ? <Empty icon={Receipt} title="No sales on this day" /> : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {list.map((s) => (
              <li key={s.id} className={`flex items-start gap-3 p-4 ${s.voided ? 'opacity-50' : ''}`}>
                <span className="w-12 shrink-0 pt-0.5 text-xs text-slate-500">{hm(s.at)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{s.lines.map((l) => `${l.count}× ${maps.vname(l.variant_id)}${l.pack ? ` (${l.pack})` : ''}`).join(', ')}</p>
                  <p className="mt-0.5 flex flex-wrap gap-1 text-xs text-slate-500">
                    {!shop && <span>{maps.shops[s.shop_id]?.name} ·</span>}
                    <span>{maps.staff[s.by]?.name || '—'}</span>
                    {s.mode === 'eod' && <Pill tone="brand">Day-end entry</Pill>}
                    {s.pay.cash > 0 && <Pill tone="ok">Cash</Pill>}
                    {s.pay.momo > 0 && <Pill tone="low">MoMo</Pill>}
                    {s.pay.credit > 0 && <Pill tone="gray">Credit · {maps.customers[s.customer_id]?.name || 'customer'}</Pill>}
                    {s.discount > 0 && <Pill tone="out">−{money(s.discount, cur)}</Pill>}
                    {waiting.has(s.id) && <Pill tone="gray"><CloudUpload className="mr-1 h-3 w-3" />Not sent yet</Pill>}
                    {s.voided && <Pill tone="out">Cancelled{s.void_reason ? `: ${s.void_reason}` : ''}</Pill>}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-bold ${s.voided ? 'line-through' : ''}`}>{money(s.total, cur)}</p>
                  {canVoid && !s.voided && <button onClick={() => setVoiding(s)} className="mt-1 inline-flex items-center gap-1 text-xs text-rose-600"><Ban className="h-3 w-3" />Cancel</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {voiding && <VoidModal sale={voiding} cur={cur} onClose={() => setVoiding(null)} />}
    </div>
  );
}

function VoidModal({ sale, cur, onClose }) {
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title="Cancel this sale?" footer={<>
      <Button variant="outline" className="flex-1" onClick={onClose}>Keep it</Button>
      <Button variant="danger" className="flex-1" disabled={!reason.trim()} onClick={() => { voidSale(sale.id, reason.trim()); toast.success('Sale cancelled', 'The items are back in stock.'); onClose(); }}>Cancel sale</Button>
    </>}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">{money(sale.total, cur)} will be removed from the totals and the items go back into stock.</p>
      <Field label="Reason"><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. entered twice" /></Field>
    </Modal>
  );
}
