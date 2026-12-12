import { useMemo, useState } from 'react';
import { Search, Trash2, ShoppingCart, Wallet, Smartphone, HandCoins, Check, Gift, AlertTriangle } from 'lucide-react';
import { CustomerPicker } from '../components/CustomerPicker';
import { pointsFor, debtFor, creditCheck, DEFAULT_LOYALTY, DEFAULT_CREDIT } from '../lib/customers';
import { today } from '../lib/dates';
import { isHQ } from '../data/tables';
import { Card, PageHead, Button, Input, Field, Modal, Stepper, Pill, Toggle, cx } from '../components/ui';
import { toast } from '../components/toast';
import { useMe, useSettings, recordSale, useDb, useFeature } from '../data/store';
import { useCatalog, useLevels } from '../lib/useData';
import { onHand, packUnits } from '../lib/stock';
import { saleTotals, parseDiscount, payOk } from '../lib/sales';
import { money, num, round2 } from '../lib/format';

/** Quick sale: tap products, set quantity, discount, then how the customer paid. */
export default function Sell() {
  const me = useMe();
  const shopId = me.shop_id;
  const settings = useSettings();
  const { currency: cur } = settings;
  const loyaltyOn = useFeature('loyalty');
  const custOn = useFeature('customers');
  const loyalty = { ...DEFAULT_LOYALTY, ...(settings.loyalty || {}), ...(loyaltyOn ? {} : { on: false }) };
  const customers = useDb('customers');
  const allSales = useDb('sales');
  const payments = useDb('payments');
  const [customerId, setCustomerId] = useState('');
  const [usePoints, setUsePoints] = useState(false);
  const catalog = useCatalog();
  const lv = useLevels();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [cart, setCart] = useState([]);
  const [disc, setDisc] = useState('');
  const [payOpen, setPayOpen] = useState(false);

  const cats = useMemo(() => [...new Set(catalog.map((v) => v.product.category).filter(Boolean))].sort(), [catalog]);
  const list = catalog.filter((v) => (!cat || v.product.category === cat) && `${v.product.name} ${v.name} ${v.sku} ${v.barcode}`.toLowerCase().includes(q.toLowerCase()));
  const lines = cart.map((c) => { const v = catalog.find((x) => x.id === c.variant_id); return { ...c, units: c.count * packUnits(v, c.pack) }; });
  const sub = saleTotals(lines, 0).subtotal;
  const cust = customers.find((c) => c.id === customerId);
  const keyPct = cust?.type === 'key' ? Math.min(Math.max(Number(cust.price_off) || 0, 0), 100) : 0;
  const keyDiscount = round2((sub * keyPct) / 100);
  const pts = cust ? pointsFor(allSales, cust.id, loyalty) : null;
  const manual = parseDiscount(disc, sub);
  const canRedeem = loyalty.on && pts && pts.balance >= loyalty.min_redeem;
  const pointsValue = usePoints && canRedeem ? round2(Math.min(pts.worth, Math.max(0, sub - keyDiscount - manual))) : 0;
  const pointsUsed = pointsValue ? Math.ceil(pointsValue / loyalty.value) : 0;
  const t = saleTotals(lines, round2(manual + keyDiscount + pointsValue));
  const debt = cust ? debtFor({ sales: allSales, payments, customerId: cust.id, today: today(), termsDays: Number(cust.terms_days ?? settings.credit?.terms_days ?? DEFAULT_CREDIT.terms_days) }) : null;

  const add = (v, pack = null) => {
    const price = pack ? v.packs.find((p) => p.name === pack).price : v.price;
    setCart((c) => {
      const i = c.findIndex((x) => x.variant_id === v.id && x.pack === pack);
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, count: x.count + 1 } : x));
      return [...c, { variant_id: v.id, pack, count: 1, price, label: `${v.product.name} · ${v.name}${pack ? ` (${pack})` : ''}` }];
    });
  };
  const setCount = (i, n) => setCart((c) => (n <= 0 ? c.filter((_, j) => j !== i) : c.map((x, j) => (j === i ? { ...x, count: n } : x))));

  return (
    <div className="animate-fade-in">
      <PageHead title="New sale" sub="Tap a product to add it." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
            <Input className="pl-10" placeholder="Search product, size or code" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {['', ...cats].map((c) => (
              <button key={c || 'all'} onClick={() => setCat(c)} className={cx('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold', cat === c ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-ink-900 dark:text-slate-300 dark:ring-white/10')}>{c || 'All'}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {list.map((v) => {
              const have = onHand(lv, shopId, v.id);
              return (
                <Card key={v.id} className="flex flex-col p-3">
                  <button className="flex-1 text-left" onClick={() => add(v)}>
                    <p className="text-sm font-semibold leading-tight text-slate-900 dark:text-white">{v.product.name}</p>
                    <p className="text-xs text-slate-500">{v.name}</p>
                    <p className="mt-2 font-bold text-brand-700 dark:text-brand-300">{money(v.price, cur)}</p>
                  </button>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <Pill tone={have <= 0 ? 'out' : have <= (v.reorder?.[shopId]?.level ?? v.reorder_level) ? 'low' : 'gray'}>{num(have)} in shop</Pill>
                    {v.packs?.map((p) => <button key={p.name} onClick={() => add(v, p.name)} className="rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-200 dark:text-brand-300 dark:ring-brand-500/30">+{p.name}</button>)}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Card className="h-fit min-w-0 p-4 lg:sticky lg:top-8">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><ShoppingCart className="h-4 w-4" />This sale</h2>
          {cart.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Nothing added yet.</p> : (
            <ul className="mb-3 space-y-3">
              {lines.map((l, i) => {
                const have = onHand(lv, shopId, l.variant_id);
                return (
                  <li key={`${l.variant_id}${l.pack}`}>
                    <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{l.label}</span><span className="font-semibold">{money(l.count * l.price, cur)}</span></div>
                    <div className="mt-1 flex items-center justify-between">
                      <Stepper value={l.count} onChange={(n) => setCount(i, n)} />
                      <span className="text-xs text-slate-500">{money(l.price, cur)} each</span>
                      <button onClick={() => setCount(i, 0)} className="p-1.5 text-slate-400 hover:text-rose-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    {l.units > have && <p className="mt-1 text-xs text-amber-600">Only {num(have)} in stock here — the sale will still be saved and stock will show negative.</p>}
                  </li>
                );
              })}
            </ul>
          )}
          {custOn && <div className="mb-3"><CustomerPicker value={customerId} onChange={(id) => { setCustomerId(id); setUsePoints(false); }} /></div>}
          {cust && (
            <div className="mb-3 space-y-1 text-xs text-slate-500">
              {keyPct > 0 && <p className="font-semibold text-brand-700 dark:text-brand-300">Key account price: {keyPct}% off</p>}
              {debt?.owed > 0 && <p className={debt.overdue > 0 ? 'font-semibold text-rose-600' : ''}>Owes {money(debt.owed, cur)}{debt.overdue > 0 ? ` (${money(debt.overdue, cur)} overdue)` : ''}</p>}
              {loyalty.on && pts && <p>{num(pts.balance)} points (worth {money(pts.worth, cur)}){!canRedeem && pts.balance > 0 ? ` · can use from ${loyalty.min_redeem}` : ''}</p>}
              {canRedeem && <Toggle checked={usePoints} onChange={setUsePoints} label={<span className="flex items-center gap-1"><Gift className="h-4 w-4" />Use points on this sale</span>} />}
            </div>
          )}
          <Field label="Discount" hint="Amount (e.g. 5) or percent (e.g. 10%)"><Input value={disc} onChange={(e) => setDisc(e.target.value)} placeholder="0" /></Field>
          <div className="my-3 space-y-1 border-t border-slate-100 pt-3 text-sm dark:border-white/5">
            <div className="flex justify-between"><span>Subtotal</span><span>{money(t.subtotal, cur)}</span></div>
            {keyDiscount > 0 && <div className="flex justify-between text-brand-700 dark:text-brand-300"><span>Key account price</span><span>− {money(keyDiscount, cur)}</span></div>}
            {pointsValue > 0 && <div className="flex justify-between text-brand-700 dark:text-brand-300"><span>Points ({num(pointsUsed)})</span><span>− {money(pointsValue, cur)}</span></div>}
            {t.discount - keyDiscount - pointsValue > 0 && <div className="flex justify-between text-rose-600"><span>Discount</span><span>− {money(round2(t.discount - keyDiscount - pointsValue), cur)}</span></div>}
            <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{money(t.total, cur)}</span></div>
          </div>
          <Button size="lg" className="w-full" disabled={!cart.length} onClick={() => setPayOpen(true)}><Check className="h-5 w-5" />Take payment</Button>
        </Card>
      </div>
      {payOpen && <PayModal total={t.total} cur={cur} customer={cust} owed={debt?.owed || 0} canOverride={isHQ(me)} creditDefaults={{ ...DEFAULT_CREDIT, ...(settings.credit || {}) }} onClose={() => setPayOpen(false)} onPaid={(pay) => {
        recordSale({ shopId, lines, discount: round2(t.discount - keyDiscount - pointsValue), keyDiscount, pointsUsed, pointsValue, pay, customerId: customerId || null });
        toast.success('Sale saved', `${money(t.total, cur)}${navigator.onLine ? '' : ' — will sync when online'}`);
        setCart([]); setDisc(''); setPayOpen(false); setCustomerId(''); setUsePoints(false);
      }} />}
    </div>
  );
}

function PayModal({ total, cur, customer, owed, canOverride, creditDefaults, onClose, onPaid }) {
  const [how, setHow] = useState('cash');
  const [split, setSplit] = useState({ cash: '', momo: '', credit: '' });
  const pay = how === 'split' ? { cash: Number(split.cash) || 0, momo: Number(split.momo) || 0, credit: Number(split.credit) || 0 } : { cash: 0, momo: 0, credit: 0, [how]: total };
  const needCustomer = pay.credit > 0;
  const chk = needCustomer && customer ? creditCheck(customer, owed, pay.credit, creditDefaults) : null;
  const overLimit = chk && !chk.ok;
  const ok = payOk(pay, total) && (!needCustomer || customer) && (!overLimit || canOverride);
  const left = round2(total - pay.cash - pay.momo - pay.credit);
  const opts = [
    { id: 'cash', label: 'Cash', icon: Wallet },
    { id: 'momo', label: 'MoMo', icon: Smartphone },
    { id: 'credit', label: 'Credit', icon: HandCoins },
    { id: 'split', label: 'Split', icon: Check },
  ];
  return (
    <Modal open onClose={onClose} title={`Payment · ${money(total, cur)}`} footer={<Button size="lg" className="w-full" disabled={!ok} onClick={() => onPaid(pay)}><Check className="h-5 w-5" />Save sale</Button>}>
      <div className="mb-4 grid grid-cols-4 gap-2">
        {opts.map((o) => (
          <button key={o.id} onClick={() => setHow(o.id)} className={cx('flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold', how === o.id ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'border-slate-200 dark:border-white/10')}>
            <o.icon className="h-5 w-5" />{o.label}
          </button>
        ))}
      </div>
      {how === 'split' && (
        <div className="mb-4 grid grid-cols-3 gap-2">
          {['cash', 'momo', 'credit'].map((k) => <Field key={k} label={k === 'momo' ? 'MoMo' : k[0].toUpperCase() + k.slice(1)}><Input inputMode="decimal" value={split[k]} onChange={(e) => setSplit({ ...split, [k]: e.target.value })} placeholder="0" /></Field>)}
          <p className={cx('col-span-3 text-xs', left === 0 ? 'text-emerald-600' : 'text-amber-600')}>{left === 0 ? 'Adds up to the total.' : left > 0 ? `${money(left, cur)} still to cover` : `${money(-left, cur)} too much`}</p>
        </div>
      )}
      {needCustomer && !customer && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">Close this and choose the customer who owes this (search or add them above the discount).</p>}
      {chk && (
        <div className={cx('rounded-xl p-3 text-sm', overLimit ? 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200' : 'bg-slate-50 dark:bg-white/5')}>
          {overLimit && <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-4 w-4" />Over the credit limit</p>}
          <p>{customer.name} owes {money(owed, cur)} · limit {money(chk.limit, cur)} · after this sale {money(chk.after, cur)}</p>
          {overLimit && <p className="mt-1 text-xs">{chk.limit <= 0 ? 'This customer is not allowed credit.' : `Only ${money(chk.room, cur)} more can go on credit.`} {canOverride ? 'You can still save it as owner / accounts.' : 'Ask the owner or accounts to raise the limit, or take cash / MoMo.'}</p>}
        </div>
      )}
    </Modal>
  );
}
