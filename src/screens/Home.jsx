import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Wallet, Smartphone, HandCoins, AlertTriangle, CalendarClock, Receipt, ClipboardList, Store, TrendingUp, TrendingDown, PackageOpen, ClipboardCheck, Download } from 'lucide-react';
import { Card, PageHead, Stat, Pill, Button, Empty } from '../components/ui';
import { countTodo } from '../lib/counts';
import { useStore, useMe, useSettings } from '../data/store';
import { useLevels, useMaps, useLocations } from '../lib/useData';
import { summarize } from '../lib/sales';
import { stockAlerts, expiryAlerts } from '../lib/alerts';
import { periodRange, shiftPeriod } from '../lib/periods';
import { today } from '../lib/dates';
import { money, hm, num, dayLabel } from '../lib/format';
import { ROLES, isHQ } from '../data/tables';
import { transferTodo, transferNo } from '../lib/transfers';
import { depositTodo } from '../lib/depositTodo';
import { Landmark } from 'lucide-react';
import { Truck, ChevronRight } from 'lucide-react';
import { OpeningProgress, PriceChecks } from '../components/OpeningOwner';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Home() {
  const me = useMe();
  const sales = useStore((s) => s.db.sales);
  const expenses = useStore((s) => s.db.expenses);
  const variants = useStore((s) => s.db.variants);
  const batches = useStore((s) => s.db.batches);
  const { currency: cur } = useSettings();
  const lv = useLevels();
  const maps = useMaps();
  const loc = useLocations();
  const td = today();
  const myLoc = me.shop_id;
  const scope = isHQ(me) ? loc.all : loc.all.filter((l) => l.id === myLoc);

  const day = useMemo(() => summarize({ sales, expenses, from: td, to: td, shopId: isHQ(me) ? null : myLoc }), [sales, expenses, td, me, myLoc]);
  const wk = periodRange('week', td);
  const lastWk = periodRange('week', shiftPeriod('week', td, -1));
  const week = useMemo(() => summarize({ sales, from: wk.from, to: td, shopId: isHQ(me) ? null : myLoc }), [sales, wk.from, td, me, myLoc]);
  // Same number of days last week, for a fair comparison.
  const daysIn = Math.round((new Date(td) - new Date(wk.from)) / 86400000);
  const prev = useMemo(() => summarize({ sales, from: lastWk.from, to: shiftPeriod('day', lastWk.from, daysIn), shopId: isHQ(me) ? null : myLoc }), [sales, lastWk.from, daysIn, me, myLoc]);
  const change = prev.total ? Math.round(((week.total - prev.total) / prev.total) * 100) : null;

  const alerts = useMemo(() => stockAlerts({ lv, variants, locations: scope }), [lv, variants, scope]);
  const expiring = useMemo(() => expiryAlerts({ lv, batches, today: td, days: 30 }).filter((e) => scope.some((l) => l.id === e.location_id)), [lv, batches, td, scope]);
  const seller = me.role === 'attendant' || me.role === 'manager';
  const recent = sales.filter((s) => s.day === td && !s.voided && (isHQ(me) || s.shop_id === myLoc)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHead title={`${greet()}, ${me.name.split(' ')[0]}`} sub={`${ROLES[me.role].label}${myLoc ? ` · ${maps.shops[myLoc]?.name}` : ' · all shops'}`} />

      <UpdateBanner />
      <TodoBanner me={me} maps={maps} />
      <DepositBanner me={me} maps={maps} cur={cur} />
      <CountBanner me={me} maps={maps} />
      <PriceChecks />
      {isHQ(me) && <OpeningProgress />}

      {seller && (
        <div className="grid grid-cols-3 gap-2">
          <Link to="/sell"><Button size="lg" className="w-full !px-2"><ShoppingCart className="h-5 w-5" />Sell</Button></Link>
          <Link to="/dayend"><Button size="lg" variant="soft" className="w-full !px-2"><ClipboardList className="h-5 w-5" /><span className="whitespace-nowrap">Day-end</span></Button></Link>
          <Link to="/expenses"><Button size="lg" variant="outline" className="w-full !px-2"><Wallet className="h-5 w-5" />Expense</Button></Link>
        </div>
      )}

      {me.role !== 'warehouse' && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Sales today" value={money(day.total, cur)} sub={`${day.count} sale${day.count === 1 ? '' : 's'}${day.discount ? ` · ${money(day.discount, cur)} discount` : ''}`} icon={Receipt} />
            <Stat label="Cash" value={money(day.cash, cur)} icon={Wallet} tone="green" />
            <Stat label="MoMo" value={money(day.momo, cur)} icon={Smartphone} tone="amber" />
            <Stat label="On credit" value={money(day.credit, cur)} sub={day.expenses ? `Expenses ${money(day.expenses, cur)}` : undefined} icon={HandCoins} tone="violet" />
          </div>
          <Card className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">This week so far</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white">{money(week.total, cur)}</p>
            </div>
            {change != null && (
              <Pill tone={change >= 0 ? 'ok' : 'out'} className="!text-xs">
                {change >= 0 ? <TrendingUp className="mr-1 h-3.5 w-3.5" /> : <TrendingDown className="mr-1 h-3.5 w-3.5" />}
                {change >= 0 ? '+' : ''}{change}% vs last week
              </Pill>
            )}
          </Card>
        </>
      )}

      {isHQ(me) && <ShopsToday sales={sales} cur={cur} shops={loc.shops} td={td} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4 text-amber-500" />Reorder needed</h2>
            <Link to="/stock" className="text-xs font-semibold text-brand-700 dark:text-brand-300">See stock</Link>
          </div>
          {alerts.length === 0 ? <Empty icon={PackageOpen} title="All stock above reorder levels" /> : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {alerts.slice(0, 7).map((a) => (
                <li key={`${a.location_id}${a.variant_id}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium">{maps.vname(a.variant_id)}</span>{scope.length > 1 && <span className="text-xs text-slate-500">{maps.shops[a.location_id]?.name}</span>}</span>
                  <span className="shrink-0 text-right"><Pill tone={a.kind}>{a.kind === 'out' ? 'Out of stock' : `${num(a.qty)} left`}</Pill><span className="block text-[11px] text-slate-500">order {num(a.suggest)}</span></span>
                </li>
              ))}
              {alerts.length > 7 && <li className="pt-2 text-xs text-slate-500">+{alerts.length - 7} more</li>}
            </ul>
          )}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><CalendarClock className="h-4 w-4 text-orange-500" />Expiring within 30 days</h2>
          {expiring.length === 0 ? <Empty icon={CalendarClock} title="Nothing expiring soon" /> : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {expiring.slice(0, 7).map((e) => (
                <li key={`${e.location_id}${e.batch_id}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium">{maps.vname(e.variant_id)}</span><span className="text-xs text-slate-500">{num(e.qty)} units · batch {e.code}{scope.length > 1 ? ` · ${maps.shops[e.location_id]?.name}` : ''}</span></span>
                  <Pill tone={e.state}>{e.days < 0 ? 'Expired' : `${e.days} days`}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {me.role !== 'warehouse' && recent.length > 0 && (
        <Card className="p-4">
          <h2 className="mb-2 font-bold">Latest sales today</h2>
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {recent.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                <span className="min-w-0 truncate"><span className="mr-2 text-slate-400">{hm(s.at)}</span>{s.lines.map((l) => maps.vname(l.variant_id)).join(', ')}</span>
                <span className="ml-2 shrink-0 font-semibold">{money(s.total, cur)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function ShopsToday({ sales, cur, shops, td }) {
  const r = useMemo(() => summarize({ sales, from: td, to: td }), [sales, td]);
  const max = Math.max(1, ...shops.map((s) => r.byShop[s.id] || 0));
  return (
    <Card className="p-4">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Store className="h-4 w-4 text-brand-600" />Today by shop</h2>
      <div className="space-y-3">
        {shops.map((s) => (
          <div key={s.id}>
            <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{s.name}</span><span className="font-semibold">{money(r.byShop[s.id] || 0, cur)}</span></div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-white/5"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${((r.byShop[s.id] || 0) / max) * 100}%` }} /></div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Deliveries waiting for this shop / requests and differences for the warehouse and owner. */
function TodoBanner({ me, maps }) {
  const transfers = useStore((s) => s.db.transfers);
  const todo = transferTodo(transfers, me, (id) => maps.shops[id]?.kind === 'warehouse');
  if (!todo.length) return null;
  return (
    <div className="space-y-2">
      {todo.slice(0, 3).map((t) => (
        <Link key={t.id} to="/transfers" className="flex items-center gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-300 dark:bg-amber-500/10 dark:ring-amber-500/30">
          <span className="rounded-xl bg-amber-400 p-2 text-amber-950"><Truck className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold text-amber-950 dark:text-amber-100">{t.status === 'sent' ? `Stock on the way from ${maps.shops[t.from_id]?.name}` : t.status === 'requested' ? `${maps.shops[t.to_id]?.name} is asking for stock` : `Difference on delivery to ${maps.shops[t.to_id]?.name}`}</span>
            <span className="block text-xs text-amber-900/80 dark:text-amber-200/80">{transferNo(t)} · {(t.status === 'requested' ? t.request_lines : t.lines).length} items{t.status === 'sent' ? (me.role === 'manager' ? ' · count and confirm when it arrives' : ' · your manager must confirm it') : ''}</span>
          </span>
          <ChevronRight className="h-5 w-5 text-amber-700" />
        </Link>
      ))}
    </div>
  );
}

/** Shop manager: days not yet paid in + queries. Admin / Accounts: deposits waiting for a check. */
function DepositBanner({ me, maps, cur }) {
  const sales = useStore((s) => s.db.sales);
  const expenses = useStore((s) => s.db.expenses);
  const deposits = useStore((s) => s.db.deposits);
  const td = today();
  const payments = useStore((s) => s.db.payments);
  const t = useMemo(() => depositTodo({ me, sales, expenses, deposits, today: td, payments }), [me, sales, expenses, deposits, td, payments]);
  const items = [];
  if (t.review.length) items.push({ k: 'r', title: `${t.review.length} deposit${t.review.length === 1 ? '' : 's'} waiting for your check`, sub: [...new Set(t.review.map((d) => maps.shops[d.shop_id]?.name))].join(', ') });
  for (const d of t.queried) items.push({ k: d.id, title: `Deposit for ${dayLabel(d.day)} was queried`, sub: d.review_note, red: true });
  if (t.due.length) items.push({ k: 'due', title: `${money(t.due.reduce((a, x) => a + x.owed, 0), cur)} not yet paid in`, sub: `${t.due.map((x) => dayLabel(x.day)).join(', ')} — send the slip or MoMo screenshot`, red: true });
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      {items.map((i) => (
        <Link key={i.k} to="/deposits" className={`flex items-center gap-3 rounded-2xl p-4 ring-1 ${i.red ? 'bg-rose-50 ring-rose-300 dark:bg-rose-500/10 dark:ring-rose-500/30' : 'bg-sky-50 ring-sky-300 dark:bg-sky-500/10 dark:ring-sky-500/30'}`}>
          <span className={`rounded-xl p-2 text-white ${i.red ? 'bg-rose-500' : 'bg-sky-500'}`}><Landmark className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm"><span className="block font-bold text-slate-900 dark:text-white">{i.title}</span><span className="block truncate text-xs text-slate-600 dark:text-slate-300">{i.sub}</span></span>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      ))}
    </div>
  );
}

function CountBanner({ me, maps }) {
  const counts = useStore((s) => s.db.counts);
  const t = countTodo(counts, me);
  const items = [];
  if (t.approve.length) items.push({ k: 'a', title: `${t.approve.length} stock check${t.approve.length === 1 ? '' : 's'} to approve`, sub: [...new Set(t.approve.map((c) => maps.shops[c.location_id]?.name))].join(', ') });
  for (const c of t.rejected) items.push({ k: c.id, title: `${c.kind === 'count' ? 'Stock count' : 'Write-off'} was rejected`, sub: c.decide_note, red: true });
  if (t.drafts.length) items.push({ k: 'd', title: 'Stock count not finished', sub: 'Carry on counting and send it' });
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      {items.map((i) => (
        <Link key={i.k} to="/counts" className={`flex items-center gap-3 rounded-2xl p-4 ring-1 ${i.red ? 'bg-rose-50 ring-rose-300 dark:bg-rose-500/10 dark:ring-rose-500/30' : 'bg-violet-50 ring-violet-300 dark:bg-violet-500/10 dark:ring-violet-500/30'}`}>
          <span className={`rounded-xl p-2 text-white ${i.red ? 'bg-rose-500' : 'bg-violet-500'}`}><ClipboardCheck className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm"><span className="block font-bold text-slate-900 dark:text-white">{i.title}</span><span className="block truncate text-xs text-slate-600 dark:text-slate-300">{i.sub}</span></span>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      ))}
    </div>
  );
}

/** Super Admin published a newer version of this app. */
function UpdateBanner() {
  const r = useStore((s) => s.release);
  if (!r?.url) return null;
  return (
    <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-brand-600 p-4 text-white shadow">
      <Download className="h-6 w-6 shrink-0" />
      <span className="min-w-0 flex-1"><span className="block font-bold">Update available — version {r.version}</span><span className="block text-xs text-white/80">{r.notes || 'Tap to download, then open the file to install. Your data stays.'}</span></span>
    </a>
  );
}
