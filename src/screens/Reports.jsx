import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, TrendingUp, TrendingDown, Receipt, Wallet, Percent, Landmark, BarChart3 } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Segment, Stat, Empty, cx } from '../components/ui';
import BarChart from '../components/BarChart';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings } from '../data/store';
import { useLocations } from '../lib/useData';
import { isHQ } from '../data/tables';
import { PERIODS, periodRange, shiftPeriod, periodLabel } from '../lib/periods';
import { buildReport } from '../lib/reports';
import { reportPdf, reportCsv } from '../lib/reportExport';
import { today, addDays } from '../lib/dates';
import { money, num, dayLabel } from '../lib/format';

// Payment-split colours (checked for colour-blind separation); every segment is also labelled in text.
const PAY = [
  { k: 'cash', label: 'Cash', cls: 'bg-[#388e3c] dark:bg-[#5cb860]' },
  { k: 'momo', label: 'MoMo', cls: 'bg-[#2f6fd6] dark:bg-[#6a9cf0]' },
  { k: 'credit', label: 'Credit', cls: 'bg-[#b4469c] dark:bg-[#d779c0]' },
];

export default function Reports() {
  const me = useMe();
  const { currency: cur } = useSettings();
  const db = useStore((s) => s.db);
  const { shops } = useLocations();
  const hq = isHQ(me);
  const td = today();
  const [kind, setKind] = useState('month');
  const [anchor, setAnchor] = useState(td);
  const [custom, setCustom] = useState({ from: addDays(td, -29), to: td });
  const [shop, setShop] = useState(hq ? '' : me.shop_id);
  const [busy, setBusy] = useState('');

  const range = kind === 'custom' ? { from: custom.from, to: custom.to, label: periodLabel('week', custom.from, custom.to) } : periodRange(kind, anchor);
  const r = useMemo(() => buildReport({
    sales: db.sales, expenses: db.expenses, deposits: db.deposits, payments: db.payments, variants: db.variants, products: db.products, staff: db.staff, shops: db.shops,
    from: range.from, to: range.to, kind, shopId: shop || null, upTo: td,
  }), [db, range.from, range.to, kind, shop, td]);
  const shopName = shop ? shops.find((s) => s.id === shop)?.name : 'All shops';
  const title = `Sales report ${range.label} ${shopName}`;
  const future = range.from > td;
  const exp = async (what) => {
    setBusy(what);
    try { await (what === 'pdf' ? reportPdf(r, title) : reportCsv(r, title)); } catch (e) { toast.error('Could not create the file', e.message); } finally { setBusy(''); }
  };
  const payTotal = r.now.cash + r.now.momo + r.now.credit;

  return (
    <div className="animate-fade-in space-y-4">
      <PageHead title="Sales reports" sub={`${shopName} · ${range.label}`} right={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" loading={busy === 'pdf'} onClick={() => exp('pdf')}><FileDown className="h-4 w-4" />PDF</Button>
          <Button size="sm" variant="outline" loading={busy === 'csv'} onClick={() => exp('csv')}><FileSpreadsheet className="h-4 w-4" />Excel</Button>
        </div>
      } />

      {/* Filters, in one row above everything. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto"><Segment value={kind} onChange={(k) => { setKind(k); setAnchor(td); }} options={[...PERIODS, { id: 'custom', label: 'Custom' }]} /></div>
        {kind !== 'custom' ? (
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-ink-900">
            <button className="px-3 py-2 text-slate-500 hover:text-slate-900 dark:hover:text-white" onClick={() => setAnchor(shiftPeriod(kind, anchor, -1))} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
            <span className="min-w-[120px] text-center text-sm font-semibold">{range.label}</span>
            <button className="px-3 py-2 text-slate-500 hover:text-slate-900 disabled:opacity-30 dark:hover:text-white" disabled={range.to >= td} onClick={() => setAnchor(shiftPeriod(kind, anchor, 1))} aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <Input type="date" className="!h-9 !w-40 text-sm" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            <span className="text-slate-400">–</span>
            <Input type="date" className="!h-9 !w-40 text-sm" value={custom.to} min={custom.from} max={td} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </div>
        )}
        {hq && (
          <Select className="!h-9 sm:!w-48" value={shop} onChange={(e) => setShop(e.target.value)}>
            <option value="">All shops</option>
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        )}
      </div>

      {future ? <Card><Empty icon={BarChart3} title="This period hasn’t started yet" /></Card> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-slate-500"><Receipt className="h-4 w-4 text-brand-600" />Total sales</p>
              <p className="mt-2 whitespace-nowrap text-xl font-bold sm:text-2xl">{money(r.now.total, cur)}</p>
              {r.change != null && (
                <>
                  <p className={cx('mt-0.5 flex items-center gap-1 text-xs font-semibold', r.change >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                    {r.change >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{r.change > 0 ? '+' : ''}{r.change}%
                  </p>
                  <p className="text-xs text-slate-500">vs {money(r.prev.total, cur)} before</p>
                </>
              )}
            </Card>
            <Stat label="Number of sales" value={num(r.now.count)} sub={`Average ${money(r.avgSale, cur)} · ${num(r.now.units)} items`} icon={BarChart3} tone="violet" />
            <Stat label="Discounts · expenses" value={money(r.now.discount, cur)} sub={`Expenses ${money(r.now.expenses, cur)} · net ${money(r.now.net, cur)}`} icon={Percent} tone="rose" />
            <Stat label="Paid in" value={money(r.deposited, cur)} sub={r.owed > 0 ? `${money(r.owed, cur)} still to pay in` : 'Nothing owed'} icon={Landmark} tone={r.owed > 0 ? 'amber' : 'green'} />
          </div>

          <Card className="p-4">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Wallet className="h-4 w-4" />How customers paid</h2>
            {payTotal <= 0 ? <p className="text-sm text-slate-500">No sales in this period.</p> : (
              <>
                <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-md">
                  {PAY.filter((p) => r.now[p.k] > 0).map((p) => <div key={p.k} className={p.cls} style={{ width: `${(r.now[p.k] / payTotal) * 100}%` }} title={`${p.label} ${money(r.now[p.k], cur)}`} />)}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  {PAY.map((p) => (
                    <div key={p.k}>
                      <p className="flex items-center gap-1.5 text-xs text-slate-500"><span className={cx('h-2.5 w-2.5 rounded-sm', p.cls)} />{p.label} · {Math.round((r.now[p.k] / payTotal) * 100)}%</p>
                      <p className="font-semibold">{money(r.now[p.k], cur)}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {r.trend.length > 0 && (
            <Card className="p-4">
              <h2 className="mb-1 font-bold">Sales by {kind === 'year' || (kind === 'custom' && r.trend[0]?.label.length === 3) ? 'month' : kind === 'quarter' ? 'week' : 'day'}</h2>
              <p className="mb-2 text-xs text-slate-500">{shopName}, {range.label}. Tap a bar for the figure.</p>
              <BarChart data={r.trend} cur={cur} />
            </Card>
          )}

          {hq && !shop && r.shops.length > 0 && (
            <Card className="overflow-x-auto p-4">
              <h2 className="mb-3 font-bold">By shop</h2>
              <table className="w-full min-w-[880px] text-[13px] [&_td]:whitespace-nowrap [&_td+td]:pl-4 [&_th+th]:pl-4">
                <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Shop</th>{['Sales', 'Change', 'Cash', 'MoMo', 'Credit', 'Discounts', 'Expenses', 'Paid in', 'Still owed'].map((h) => <th key={h} className="pb-2 text-right font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {r.shops.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100 dark:border-white/5">
                      <td className="py-2 font-medium">{s.name}</td>
                      <td className="py-2 text-right font-semibold">{money(s.total, cur)}</td>
                      <td className={cx('py-2 text-right text-xs', s.change == null ? 'text-slate-400' : s.change >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{s.change == null ? '—' : `${s.change > 0 ? '+' : ''}${s.change}%`}</td>
                      <td className="py-2 text-right">{money(s.cash, cur)}</td>
                      <td className="py-2 text-right">{money(s.momo, cur)}</td>
                      <td className="py-2 text-right">{money(s.credit, cur)}</td>
                      <td className="py-2 text-right">{money(s.discount, cur)}</td>
                      <td className="py-2 text-right">{money(s.expenses, cur)}</td>
                      <td className="py-2 text-right">{money(s.deposited, cur)}</td>
                      <td className={cx('py-2 text-right font-semibold', s.owed > 0 ? 'text-rose-600' : 'text-emerald-600')}>{money(s.owed, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 font-bold">Top products</h2>
              {r.top.length === 0 ? <p className="text-sm text-slate-500">No sales.</p> : (
                <ul className="space-y-2.5">
                  {r.top.map((p) => (
                    <li key={p.variant_id}>
                      <div className="flex justify-between gap-2 text-sm"><span className="truncate">{p.name}</span><span className="shrink-0 font-semibold">{money(p.amount, cur)}</span></div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-white/5"><div className="h-1.5 rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${(p.amount / r.top[0].amount) * 100}%` }} /></div>
                        <span className="w-24 text-right text-[11px] text-slate-500">{num(p.units)} sold · {p.share}%</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-4">
              <Card className="p-4">
                <h2 className="mb-1 font-bold">Slow movers</h2>
                <p className="mb-2 text-xs text-slate-500">Least sold in this period — check stock and expiry.</p>
                <ul className="divide-y divide-slate-100 text-sm dark:divide-white/5">
                  {r.slow.map((p) => <li key={p.variant_id} className="flex justify-between py-1.5"><span className="truncate">{p.name}</span><span className={cx('shrink-0', p.units === 0 ? 'font-semibold text-rose-600' : 'text-slate-500')}>{p.units === 0 ? 'none sold' : `${num(p.units)} sold`}</span></li>)}
                </ul>
              </Card>
              <Card className="p-4">
                <h2 className="mb-2 font-bold">By category</h2>
                <ul className="divide-y divide-slate-100 text-sm dark:divide-white/5">
                  {r.categories.map((c) => <li key={c.category} className="flex justify-between py-1.5"><span>{c.category}</span><span><span className="mr-3 text-xs text-slate-500">{num(c.units)} items</span><b>{money(c.amount, cur)}</b></span></li>)}
                </ul>
              </Card>
            </div>
          </div>

          <Card className="overflow-x-auto p-4">
            <h2 className="mb-3 font-bold">By staff</h2>
            {r.staff.length === 0 ? <p className="text-sm text-slate-500">No sales.</p> : (
              <table className="w-full min-w-[420px] text-sm">
                <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Staff</th><th className="pb-2 text-right font-medium">Sales</th><th className="pb-2 text-right font-medium">Amount</th><th className="pb-2 text-right font-medium">Discounts given</th></tr></thead>
                <tbody>{r.staff.map((s) => <tr key={s.id} className="border-t border-slate-100 dark:border-white/5"><td className="py-2">{s.name}</td><td className="py-2 text-right">{num(s.count)}</td><td className="py-2 text-right font-semibold">{money(s.total, cur)}</td><td className="py-2 text-right">{money(s.discount, cur)}</td></tr>)}</tbody>
              </table>
            )}
          </Card>
          <p className="text-center text-xs text-slate-400">Figures run to {dayLabel(r.end, true)}. Cancelled sales are left out. Compared with {dayLabel(r.prevRange.from)} – {dayLabel(r.prevRange.to, true)}.</p>
        </>
      )}
    </div>
  );
}
