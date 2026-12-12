import { useMemo, useState } from 'react';
import { ClipboardList, Check, Info } from 'lucide-react';
import { Card, PageHead, Button, Input, Field } from '../components/ui';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, recordSale } from '../data/store';
import { useCatalog } from '../lib/useData';
import { saleTotals, parseDiscount, payOk } from '../lib/sales';
import { summarize } from '../lib/sales';
import { today } from '../lib/dates';
import { money, round2, dayLabel } from '../lib/format';

/**
 * Day-end totals: for shops that don't enter every sale. Staff type how many of each item they sold
 * that weren't already entered one by one, plus the cash and MoMo collected for them.
 */
export default function DayEnd() {
  const me = useMe();
  const shopId = me.shop_id;
  const { currency: cur } = useSettings();
  const catalog = useCatalog();
  const sales = useStore((s) => s.db.sales);
  const [day, setDay] = useState(today());
  const [counts, setCounts] = useState({});
  const [disc, setDisc] = useState('');
  const [pay, setPay] = useState({ cash: '', momo: '' });
  const [q, setQ] = useState('');
  const already = useMemo(() => summarize({ sales, from: day, to: day, shopId }), [sales, day, shopId]);

  const lines = catalog.filter((v) => Number(counts[v.id]) > 0).map((v) => ({ variant_id: v.id, pack: null, count: Number(counts[v.id]), price: v.price, units: Number(counts[v.id]) }));
  const sub = saleTotals(lines).subtotal;
  const t = saleTotals(lines, parseDiscount(disc, sub));
  const p = { cash: Number(pay.cash) || 0, momo: Number(pay.momo) || 0, credit: 0 };
  const left = round2(t.total - p.cash - p.momo);
  const ok = lines.length > 0 && payOk(p, t.total);

  const save = () => {
    recordSale({ shopId, lines, discount: t.discount, pay: p, mode: 'eod', day, note: 'Day-end totals' });
    toast.success('Day-end totals saved', money(t.total, cur));
    setCounts({}); setDisc(''); setPay({ cash: '', momo: '' });
  };
  const shown = catalog.filter((v) => `${v.product.name} ${v.name}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="animate-fade-in">
      <PageHead title="Day-end totals" sub="For sales that were not entered one by one." />
      <Card className="mb-4 flex items-start gap-3 bg-brand-50 p-4 text-sm text-brand-900 dark:bg-brand-500/10 dark:text-brand-100">
        <Info className="mt-0.5 h-5 w-5 shrink-0" />
        <p>Already entered for {dayLabel(day)}: <b>{already.count} sales, {money(already.total, cur)}</b>. Only type what is <b>not</b> in that, so nothing is counted twice.</p>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="p-4">
          <div className="mb-3 flex gap-2">
            <Input type="date" className="!w-40 shrink-0" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} />
            <Input placeholder="Find item" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {shown.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 text-sm"><span className="block font-medium">{v.product.name} · {v.name}</span><span className="text-xs text-slate-500">{money(v.price, cur)} each</span></span>
                <Input className="!h-10 !w-20 shrink-0 text-center" inputMode="numeric" placeholder="0" value={counts[v.id] || ''} onChange={(e) => setCounts({ ...counts, [v.id]: e.target.value.replace(/\D/g, '') })} />
              </li>
            ))}
          </ul>
        </Card>
        <Card className="h-fit space-y-3 p-4 lg:sticky lg:top-8">
          <h2 className="flex items-center gap-2 font-bold"><ClipboardList className="h-4 w-4" />Summary</h2>
          <div className="flex justify-between text-sm"><span>{lines.reduce((a, l) => a + l.units, 0)} items</span><span>{money(t.subtotal, cur)}</span></div>
          <Field label="Discounts given in total"><Input value={disc} onChange={(e) => setDisc(e.target.value)} placeholder="0" /></Field>
          <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{money(t.total, cur)}</span></div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cash collected"><Input inputMode="decimal" value={pay.cash} onChange={(e) => setPay({ ...pay, cash: e.target.value })} /></Field>
            <Field label="MoMo received"><Input inputMode="decimal" value={pay.momo} onChange={(e) => setPay({ ...pay, momo: e.target.value })} /></Field>
          </div>
          {lines.length > 0 && <p className={`text-xs ${left === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{left === 0 ? 'Cash + MoMo match the total.' : left > 0 ? `${money(left, cur)} not yet covered by cash/MoMo` : `${money(-left, cur)} more than the total`}</p>}
          <Button size="lg" className="w-full" disabled={!ok} onClick={save}><Check className="h-5 w-5" />Save day-end</Button>
        </Card>
      </div>
    </div>
  );
}
