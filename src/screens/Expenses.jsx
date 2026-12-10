import { useState } from 'react';
import { Plus, Wallet } from 'lucide-react';
import { Card, PageHead, Button, Input, Select, Field, Modal, Empty } from '../components/ui';
import { toast } from '../components/toast';
import { useStore, useMe, useSettings, addExpense } from '../data/store';
import { useMaps, useLocations } from '../lib/useData';
import { EXPENSE_CATEGORIES, isHQ } from '../data/tables';
import { today } from '../lib/dates';
import { money, dayLabel } from '../lib/format';

export default function Expenses() {
  const me = useMe();
  const { currency: cur } = useSettings();
  const all = useStore((s) => s.db.expenses);
  const maps = useMaps();
  const { shops } = useLocations();
  const [open, setOpen] = useState(false);
  const mine = all.filter((e) => !e.voided && (isHQ(me) || e.shop_id === me.shop_id)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
  return (
    <div className="animate-fade-in">
      <PageHead title="Expenses" sub="Money spent from the shop" right={me.shop_id || shops.length ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add</Button> : null} />
      <Card>
        {mine.length === 0 ? <Empty icon={Wallet} title="No expenses yet" /> : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {mine.map((e) => (
              <li key={e.id} className="flex items-center justify-between p-4 text-sm">
                <span><span className="block font-medium">{e.category}{e.note ? ` — ${e.note}` : ''}</span><span className="text-xs text-slate-500">{dayLabel(e.day)}{isHQ(me) ? ` · ${maps.shops[e.shop_id]?.name}` : ''} · {maps.staff[e.by]?.name || ''}</span></span>
                <span className="font-semibold">{money(e.amount, cur)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {open && <AddExpense onClose={() => setOpen(false)} shops={shops} fixedShop={me.shop_id} />}
    </div>
  );
}

function AddExpense({ onClose, shops, fixedShop }) {
  const [f, setF] = useState({ shopId: fixedShop || shops[0]?.id, category: 'Transport', amount: '', note: '', day: today() });
  const ok = Number(f.amount) > 0 && f.shopId;
  return (
    <Modal open onClose={onClose} title="Add expense" footer={<Button className="w-full" disabled={!ok} onClick={() => { addExpense({ ...f, amount: Number(f.amount) }); toast.success('Expense saved'); onClose(); }}>Save</Button>}>
      <div className="space-y-3">
        {!fixedShop && <Field label="Shop"><Select value={f.shopId} onChange={(e) => setF({ ...f, shopId: e.target.value })}>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        <Field label="What for"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Amount"><Input autoFocus inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Date"><Input type="date" max={today()} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
        </div>
        <Field label="Note (optional)"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
