import { useMemo, useState } from 'react';
import { Landmark, Smartphone, Building2, Plus, CheckCircle2, MessageSquareWarning, Reply, Receipt, CloudUpload } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Field, Modal, Pill, Segment, Empty, cx } from '../components/ui';
import { Thumb, Viewer, PhotoPicker } from '../components/Photos';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, addDeposit, answerQuery, reviewDeposit } from '../data/store';
import { useMaps, useLocations } from '../lib/useData';
import { isHQ } from '../data/tables';
import { METHODS, REVIEW, DAY_STATE, expectedFor, depositedFor, dayState, outstanding } from '../lib/deposits';
import { today, addDays, ymd } from '../lib/dates';
import { money, dayLabel, hm } from '../lib/format';

const ICON = { bank: Landmark, momo: Smartphone, office: Building2 };
const when = (x) => (x ? `${dayLabel(ymd(new Date(x)))} ${hm(x)}` : '');

export default function Deposits() {
  const me = useMe();
  return isHQ(me) ? <Review me={me} /> : <ShopReturns me={me} />;
}

function useDayRows(shopId, days) {
  const sales = useStore((s) => s.db.sales);
  const payments = useStore((s) => s.db.payments);
  const expenses = useStore((s) => s.db.expenses);
  const deposits = useStore((s) => s.db.deposits);
  return useMemo(() => days.map((day) => {
    const exp = expectedFor({ sales, expenses, shopId, day, payments });
    const dep = depositedFor(deposits, shopId, day);
    return { day, exp, dep, state: dayState(exp, dep), owed: outstanding(exp, dep) };
  }), [sales, expenses, deposits, shopId, days, payments]);
}

// ------------------------------------------------------------------ shop manager
function ShopReturns({ me }) {
  const { currency: cur } = useSettings();
  const maps = useMaps();
  const [show, setShow] = useState('action');
  const [modal, setModal] = useState(null);
  const [view, setView] = useState(null);
  const td = today();
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(td, -i)), [td]);
  const rows = useDayRows(me.shop_id, days);
  const shown = rows.filter((r) => (show === 'all' ? r.state !== 'nothing' || r.day === td : ['due', 'part', 'queried'].includes(r.state) || r.day === td));
  const canSubmit = me.role === 'manager';

  return (
    <div className="animate-fade-in">
      <PageHead title="Daily sales returns" sub={`${maps.shops[me.shop_id]?.name} · pay in each day’s takings and send the proof`} />
      <Segment className="mb-4" value={show} onChange={setShow} options={[{ id: 'action', label: 'Needs action' }, { id: 'all', label: 'Last 3 weeks' }]} />
      {shown.length === 0 ? <Card><Empty icon={CheckCircle2} title="All days are paid in and sent" /></Card> : (
        <div className="space-y-3">
          {shown.map((r) => (
            <DayCard key={r.day} r={r} cur={cur} maps={maps} onView={setView} isToday={r.day === td}
              onAdd={canSubmit ? () => setModal({ kind: 'add', r }) : null}
              onAnswer={canSubmit ? (d) => setModal({ kind: 'answer', d }) : null} />
          ))}
        </div>
      )}
      {!canSubmit && <p className="mt-4 text-center text-xs text-slate-500">Only the shop manager can send deposits.</p>}
      {modal?.kind === 'add' && <AddDeposit r={modal.r} shopId={me.shop_id} cur={cur} onClose={() => setModal(null)} />}
      {modal?.kind === 'answer' && <AnswerModal d={modal.d} cur={cur} maps={maps} onClose={() => setModal(null)} />}
      <Viewer src={view} onClose={() => setView(null)} />
    </div>
  );
}

function DayCard({ r, cur, maps, onAdd, onAnswer, onView, isToday }) {
  const st = DAY_STATE[r.state];
  return (
    <Card className={cx('p-4', (r.state === 'due' || r.state === 'queried') && !isToday && 'ring-2 ring-rose-300')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold">{isToday ? 'Today' : dayLabel(r.day, true)}</p>
          <p className="text-xs text-slate-500">{r.exp.count} sales · {money(r.exp.sales, cur)}{r.exp.credit ? ` · ${money(r.exp.credit, cur)} on credit` : ''}</p>
        </div>
        {isToday ? <Pill>Still selling</Pill> : <Pill tone={st.tone}>{st.label}</Pill>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl bg-slate-50 p-2 dark:bg-white/5"><p className="text-slate-500">Cash to pay in</p><p className="text-sm font-bold">{money(r.exp.cashDue, cur)}</p>{r.exp.expenses > 0 && <p className="text-[10px] text-slate-400">after {money(r.exp.expenses, cur)} expenses</p>}{r.exp.repaid > 0 && <p className="text-[10px] text-slate-400">incl. {money(r.exp.repaid, cur)} debt repaid</p>}</div>
        <div className="rounded-xl bg-slate-50 p-2 dark:bg-white/5"><p className="text-slate-500">MoMo to send</p><p className="text-sm font-bold">{money(r.exp.momoDue, cur)}</p></div>
        <div className={cx('rounded-xl p-2', r.owed > 0 ? 'bg-rose-50 dark:bg-rose-500/10' : 'bg-emerald-50 dark:bg-emerald-500/10')}><p className="text-slate-500">Still to send</p><p className={cx('text-sm font-bold', r.owed > 0 ? 'text-rose-600' : 'text-emerald-600')}>{money(r.owed, cur)}</p></div>
      </div>
      {r.dep.list.length > 0 && <ul className="mt-3 space-y-2">{r.dep.list.map((d) => <DepositRow key={d.id} d={d} cur={cur} maps={maps} onView={onView} onAnswer={onAnswer} />)}</ul>}
      {onAdd && !isToday && r.state !== 'nothing' && r.owed > 0 && <Button className="mt-3 w-full" onClick={onAdd}><Plus className="h-4 w-4" />Send deposit proof · {money(r.owed, cur)}</Button>}
      {onAdd && !isToday && r.owed <= 0 && r.state !== 'nothing' && <Button variant="ghost" size="sm" className="mt-2" onClick={onAdd}><Plus className="h-4 w-4" />Add another slip</Button>}
      {onAdd && isToday && r.exp.totalDue > 0 && <Button variant="outline" size="sm" className="mt-3" onClick={onAdd}><Plus className="h-4 w-4" />Already paid in some of today’s money</Button>}
    </Card>
  );
}

function DepositRow({ d, cur, maps, onView, onAnswer }) {
  const Icon = ICON[d.method];
  const waiting = useStore((s) => s.outbox.some((o) => o.table === 'deposits' && o.row.id === d.id));
  return (
    <li className="rounded-xl border border-slate-100 p-3 dark:border-white/5">
      <div className="flex gap-3">
        <div className="flex gap-1.5">{d.photos.slice(0, 2).map((p) => <Thumb key={p} id={p} onOpen={onView} />)}</div>
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex items-center gap-1.5 font-semibold"><Icon className="h-4 w-4 text-brand-600" />{METHODS[d.method].short} · {money(d.amount, cur)}</p>
          <p className="truncate text-xs text-slate-500">Ref {d.ref}{d.paid_on ? ` · paid ${dayLabel(d.paid_on)}` : ''}{d.photos.length > 2 ? ` · ${d.photos.length} photos` : ''}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Pill tone={REVIEW[d.status].tone}>{REVIEW[d.status].label}</Pill>
            {waiting && <Pill><CloudUpload className="mr-1 h-3 w-3" />Not sent yet</Pill>}
          </div>
        </div>
      </div>
      {d.status === 'queried' && (
        <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <p><b>{maps.staff[d.reviewed_by]?.name || 'Accounts'}:</b> {d.review_note}</p>
          {onAnswer && <Button size="sm" variant="danger" className="mt-2" onClick={() => onAnswer(d)}><Reply className="h-4 w-4" />Answer query</Button>}
        </div>
      )}
    </li>
  );
}

function AddDeposit({ r, shopId, cur, onClose }) {
  const cashLeft = Math.max(0, r.exp.cashDue - r.dep.cash);
  const momoLeft = Math.max(0, r.exp.momoDue - r.dep.momo);
  const [f, setF] = useState({ method: cashLeft > 0 || momoLeft === 0 ? 'bank' : 'momo', amount: String(cashLeft > 0 || momoLeft === 0 ? cashLeft : momoLeft), account: '', ref: '', paidOn: today(), note: '' });
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const setMethod = (m) => setF({ ...f, method: m, amount: String(m === 'momo' ? momoLeft : cashLeft) });
  const ok = Number(f.amount) > 0 && f.ref.trim().length >= 3 && photos.length > 0;
  const save = async () => {
    setBusy(true);
    await addDeposit({ shopId, day: r.day, method: f.method, amount: Number(f.amount), account: f.account.trim(), ref: f.ref, paidOn: f.paidOn, photos, note: f.note.trim() });
    toast.success('Deposit proof sent', navigator.onLine ? 'Admin / Accounts will check it.' : 'Saved — it will send when you are back online.');
    setBusy(false);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Deposit for ${dayLabel(r.day, true)}`} footer={<Button size="lg" className="w-full" loading={busy} disabled={!ok} onClick={save}><CloudUpload className="h-5 w-5" />Send to Admin / Accounts</Button>}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(METHODS).map(([k, m]) => {
            const I = ICON[k];
            return <button key={k} type="button" onClick={() => setMethod(k)} className={cx('flex flex-col items-center gap-1 rounded-xl border p-2.5 text-xs font-semibold', f.method === k ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200' : 'border-slate-200 dark:border-white/10')}><I className="h-5 w-5" />{m.short}</button>;
          })}
        </div>
        <p className="text-xs text-slate-500">{METHODS[f.method].label}. Still to send: cash {money(cashLeft, cur)} · MoMo {money(momoLeft, cur)}</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Amount"><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Date paid"><Input type="date" max={today()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></Field>
        </div>
        <Field label={METHODS[f.method].refLabel}><Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder={f.method === 'momo' ? 'e.g. 48291736502' : 'e.g. TLR482917'} /></Field>
        <Field label={f.method === 'momo' ? 'Sent to (number / merchant)' : f.method === 'bank' ? 'Bank & account' : 'Received by'}><Input value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} /></Field>
        <Field label="Photo of slip, receipt or MoMo screenshot (required)"><PhotoPicker value={photos} onChange={setPhotos} /></Field>
        <Field label="Note (optional)"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function AnswerModal({ d, cur, maps, onClose }) {
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState(String(d.amount));
  const [ref, setRef] = useState(d.ref);
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Answer the query" footer={<Button size="lg" className="w-full" loading={busy} disabled={note.trim().length < 3} onClick={async () => {
      setBusy(true);
      await answerQuery(d.id, { note: note.trim(), photos, amount: Number(amount) !== d.amount ? Number(amount) : null, ref: ref !== d.ref ? ref : null });
      toast.success('Answer sent', 'It goes back to Admin / Accounts to check.');
      onClose();
    }}><Reply className="h-5 w-5" />Send answer</Button>}>
      <div className="space-y-3">
        <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"><b>{maps.staff[d.reviewed_by]?.name}:</b> {d.review_note}</p>
        <Field label="Your answer"><Input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. the other GH₵ 20 was paid on a second slip" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={`Amount (${cur})`}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Reference"><Input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        </div>
        <Field label="Extra photos (optional)"><PhotoPicker value={photos} onChange={setPhotos} /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ admin / accounts
function Review({ me }) {
  const { currency: cur } = useSettings();
  const deposits = useStore((s) => s.db.deposits);
  const maps = useMaps();
  const { shops } = useLocations();
  const [tab, setTab] = useState('check');
  const [shop, setShop] = useState('');
  const [view, setView] = useState(null);
  const [act, setAct] = useState(null);
  const sorted = useMemo(() => [...deposits].filter((d) => !d.voided && (!shop || d.shop_id === shop)).sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || '')), [deposits, shop]);
  const lists = { check: sorted.filter((d) => d.status === 'submitted'), queried: sorted.filter((d) => d.status === 'queried'), verified: sorted.filter((d) => d.status === 'verified').slice(0, 40) };
  return (
    <div className="animate-fade-in">
      <PageHead title="Daily sales returns" sub="Check each shop’s deposits against its sales" />
      <ShopGrid shops={shops} cur={cur} />
      <div className="mb-4 mt-6 flex flex-wrap items-center gap-2">
        <Segment value={tab} onChange={setTab} options={[{ id: 'check', label: `To check ${lists.check.length}` }, { id: 'queried', label: `Queried ${lists.queried.length}` }, { id: 'verified', label: 'Verified' }]} />
        <Select className="!h-9 sm:w-48" value={shop} onChange={(e) => setShop(e.target.value)}><option value="">All shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
      </div>
      {lists[tab].length === 0 ? <Card><Empty icon={Receipt} title={tab === 'check' ? 'Nothing waiting to be checked' : 'Nothing here'} /></Card> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {lists[tab].map((d) => <ReviewCard key={d.id} d={d} cur={cur} maps={maps} onView={setView} onAct={(ok) => setAct({ d, ok })} canAct={tab !== 'verified'} />)}
        </div>
      )}
      {act && <ReviewModal {...act} cur={cur} maps={maps} me={me} onClose={() => setAct(null)} />}
      <Viewer src={view} onClose={() => setView(null)} />
    </div>
  );
}

/** Shops × last 7 days: who has paid in, who hasn't. */
function ShopGrid({ shops, cur }) {
  const td = today();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(td, -7 + i)), [td]);
  return (
    <Card className="overflow-x-auto p-4">
      <h2 className="mb-3 font-bold">Last 7 days</h2>
      <table className="w-full min-w-[560px] text-xs">
        <thead><tr className="text-slate-500"><th className="pb-2 text-left font-medium">Shop</th>{days.map((d) => <th key={d} className="pb-2 font-medium">{dayLabel(d).slice(0, 6)}</th>)}<th className="pb-2 text-right font-medium">Still owed</th></tr></thead>
        <tbody>{shops.map((s) => <GridRow key={s.id} shop={s} days={days} cur={cur} />)}</tbody>
      </table>
    </Card>
  );
}
function GridRow({ shop, days, cur }) {
  const rows = useDayRows(shop.id, days);
  const owed = rows.reduce((a, r) => a + r.owed, 0);
  const dot = { nothing: 'bg-slate-200 dark:bg-white/10', due: 'bg-rose-500', part: 'bg-orange-400', submitted: 'bg-amber-300', queried: 'bg-rose-300 ring-2 ring-rose-500', verified: 'bg-emerald-500' };
  return (
    <tr className="border-t border-slate-100 dark:border-white/5">
      <td className="py-2 font-medium">{shop.name}</td>
      {rows.map((r) => <td key={r.day} className="py-2 text-center"><span title={DAY_STATE[r.state].label} className={cx('inline-block h-3.5 w-3.5 rounded-full', dot[r.state])} /></td>)}
      <td className={cx('py-2 text-right font-semibold', owed > 0 ? 'text-rose-600' : 'text-emerald-600')}>{money(owed, cur)}</td>
    </tr>
  );
}

function ReviewCard({ d, cur, maps, onView, onAct, canAct }) {
  const sales = useStore((s) => s.db.sales);
  const payments = useStore((s) => s.db.payments);
  const expenses = useStore((s) => s.db.expenses);
  const deposits = useStore((s) => s.db.deposits);
  const exp = expectedFor({ sales, expenses, shopId: d.shop_id, day: d.day, payments });
  const dep = depositedFor(deposits, d.shop_id, d.day);
  const Icon = ICON[d.method];
  const due = d.method === 'momo' ? exp.momoDue : exp.cashDue;
  const paid = d.method === 'momo' ? dep.momo : dep.cash;
  const gap = Math.round((due - paid) * 100) / 100;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold">{maps.shops[d.shop_id]?.name}</p>
          <p className="text-xs text-slate-500">Sales of {dayLabel(d.day, true)} · sent by {maps.staff[d.submitted_by]?.name} {when(d.submitted_at)}</p>
        </div>
        <Pill tone={REVIEW[d.status].tone}>{REVIEW[d.status].label}</Pill>
      </div>
      <div className="mt-3 flex gap-3">
        <div className="flex flex-wrap gap-1.5">{d.photos.map((p) => <Thumb key={p} id={p} onOpen={onView} className="!h-28 !w-24" />)}</div>
        <div className="min-w-0 flex-1 space-y-0.5 text-sm">
          <p className="flex items-center gap-1.5 text-lg font-bold"><Icon className="h-5 w-5 text-brand-600" />{money(d.amount, cur)}</p>
          <p className="text-xs text-slate-500">{METHODS[d.method].label}</p>
          <p className="text-xs"><span className="text-slate-500">{METHODS[d.method].refLabel}:</span> <b className="break-all">{d.ref}</b></p>
          {d.account && <p className="truncate text-xs text-slate-500">{d.account}</p>}
          {d.paid_on && <p className="text-xs text-slate-500">Paid {dayLabel(d.paid_on, true)}</p>}
          {d.note && <p className="text-xs italic text-slate-500">“{d.note}”</p>}
        </div>
      </div>
      <div className={cx('mt-3 rounded-xl p-2.5 text-xs', gap > 0 ? 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200')}>
        {d.method === 'momo' ? 'MoMo sales' : 'Cash sales less expenses'} that day: <b>{money(due, cur)}</b> · all {d.method === 'momo' ? 'MoMo' : 'cash'} slips for that day: <b>{money(paid, cur)}</b>
        {gap > 0 ? ` · ${money(gap, cur)} short` : gap < 0 ? ` · ${money(-gap, cur)} over` : ' · matches'}
      </div>
      {(d.history || []).length > 1 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">{d.history.slice(1).map((h, i) => <li key={i}><b>{maps.staff[h.by]?.name}</b> {h.action} {when(h.at)}{h.note ? ` — “${h.note}”` : ''}</li>)}</ul>
      )}
      {canAct && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => onAct(false)}><MessageSquareWarning className="h-4 w-4" />Query</Button>
          <Button variant="success" onClick={() => onAct(true)}><CheckCircle2 className="h-4 w-4" />Verify</Button>
        </div>
      )}
    </Card>
  );
}

function ReviewModal({ d, ok, cur, maps, onClose }) {
  const [note, setNote] = useState('');
  return (
    <Modal open onClose={onClose} title={ok ? 'Verify this deposit?' : 'Query this deposit'} footer={<Button className="w-full" variant={ok ? 'success' : 'danger'} disabled={!ok && note.trim().length < 3} onClick={() => { reviewDeposit(d.id, ok, note.trim()); toast.success(ok ? 'Verified' : 'Query sent to the shop manager'); onClose(); }}>{ok ? 'Verify' : 'Send query'}</Button>}>
      <p className="mb-3 text-sm">{maps.shops[d.shop_id]?.name} · {dayLabel(d.day, true)} · {METHODS[d.method].short} {money(d.amount, cur)} · ref {d.ref}</p>
      <Field label={ok ? 'Note (optional)' : 'What is wrong? The shop manager will see this.'}><Input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder={ok ? '' : 'e.g. amount on slip does not match'} /></Field>
    </Modal>
  );
}
