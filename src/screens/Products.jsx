import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Package, Search } from 'lucide-react';
import { Card, PageHead, Button, Input, Field, Modal, Pill, Empty, Toggle } from '../components/ui';
import { toast } from '../components/toast';
import { useMe, useDb, useSettings, put, kick } from '../data/store';
import { useLocations } from '../lib/useData';
import { money } from '../lib/format';

export default function Products() {
  const me = useMe();
  const { currency: cur } = useSettings();
  const products = useDb('products');
  const variants = useDb('variants');
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const canEdit = me.role === 'owner';
  const list = useMemo(() => [...products].sort((a, b) => a.name.localeCompare(b.name)).filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase())), [products, q]);

  return (
    <div className="animate-fade-in">
      <PageHead title="Products" sub={`${products.length} products · ${variants.length} sizes`} right={canEdit && <Button onClick={() => setEdit({})}><Plus className="h-4 w-4" />Add</Button>} />
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-slate-400" />
        <Input className="pl-10" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length === 0 ? <Empty icon={Package} title="No products yet" /> : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {list.map((p) => (
            <Card key={p.id} className={`p-4 ${p.active === false ? 'opacity-60' : ''}`}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div><p className="font-bold">{p.name}</p><p className="text-xs text-slate-500">{p.category} · sold per {p.unit}</p></div>
                <div className="flex items-center gap-1">
                  {p.active === false && <Pill>Hidden</Pill>}
                  {canEdit && <Button size="sm" variant="ghost" onClick={() => setEdit(p)} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>}
                </div>
              </div>
              <ul className="space-y-1 text-sm">
                {variants.filter((v) => v.product_id === p.id).map((v) => (
                  <li key={v.id} className="flex justify-between gap-2">
                    <span>{v.name}{v.active === false ? ' (hidden)' : ''} <span className="text-xs text-slate-400">{v.sku}</span></span>
                    <span className="text-right"><b>{money(v.price, cur)}</b>{v.packs?.[0] && <span className="block text-xs text-slate-500">{v.packs[0].name} of {v.packs[0].units}: {money(v.packs[0].price, cur)}</span>}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      {edit && <ProductModal product={edit} variants={variants.filter((v) => v.product_id === edit.id)} onClose={() => setEdit(null)} />}
    </div>
  );
}

const blankVariant = () => ({ name: '', sku: '', barcode: '', price: '', packName: 'Carton', packUnits: '', packPrice: '', reorder_level: '', reorder_qty: '', whLevel: '', active: true });

function ProductModal({ product, variants, onClose }) {
  const { warehouses } = useLocations();
  const wh = warehouses[0]?.id;
  const [p, setP] = useState({ name: product.name || '', category: product.category || '', unit: product.unit || 'bottle', active: product.active !== false });
  const [vs, setVs] = useState(variants.length ? variants.map((v) => ({
    ...v, packName: v.packs?.[0]?.name || 'Carton', packUnits: v.packs?.[0]?.units ?? '', packPrice: v.packs?.[0]?.price ?? '', whLevel: wh ? v.reorder?.[wh]?.level ?? '' : '',
  })) : [blankVariant()]);
  const upd = (i, patch) => setVs(vs.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const ok = p.name.trim() && vs.length && vs.every((v) => v.name.trim() && Number(v.price) > 0);

  const save = () => {
    const prod = put('products', { ...product, ...p, name: p.name.trim() });
    for (const v of vs) {
      const { packName, packUnits, packPrice, whLevel, product: _x, ...rest } = v;
      const packs = Number(packUnits) > 1 ? [{ name: packName || 'Carton', units: Number(packUnits), price: Number(packPrice) || Number(v.price) * Number(packUnits) }] : [];
      const reorder = { ...(v.reorder || {}) };
      if (wh) { if (whLevel !== '' && whLevel != null) reorder[wh] = { ...(reorder[wh] || {}), level: Number(whLevel) }; else delete reorder[wh]; }
      put('variants', { ...rest, product_id: prod.id, name: v.name.trim(), price: Number(v.price), packs, reorder_level: Number(v.reorder_level) || 0, reorder_qty: Number(v.reorder_qty) || 0, reorder });
    }
    kick();
    toast.success('Product saved');
    onClose();
  };

  return (
    <Modal open wide onClose={onClose} title={product.id ? 'Edit product' : 'New product'} footer={<Button className="w-full" disabled={!ok} onClick={save}>Save product</Button>}>
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Field label="Name" className="sm:col-span-3"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="e.g. Moringa Capsules" /></Field>
          <Field label="Category"><Input value={p.category} onChange={(e) => setP({ ...p, category: e.target.value })} placeholder="Supplements" /></Field>
          <Field label="Sold per"><Input value={p.unit} onChange={(e) => setP({ ...p, unit: e.target.value })} placeholder="bottle" /></Field>
        </div>
        <Toggle checked={p.active} onChange={(a) => setP({ ...p, active: a })} label="Show in shops" sub="Turn off to hide a product you no longer sell." />
        <h3 className="pt-2 text-sm font-bold">Sizes</h3>
        {vs.map((v, i) => (
          <div key={v.id || i} className="space-y-2 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Size"><Input value={v.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder="500 ml" /></Field>
              <Field label="Price"><Input inputMode="decimal" value={v.price} onChange={(e) => upd(i, { price: e.target.value })} /></Field>
              <Field label="Code (SKU)"><Input value={v.sku} onChange={(e) => upd(i, { sku: e.target.value })} /></Field>
              <Field label="Barcode"><Input value={v.barcode} onChange={(e) => upd(i, { barcode: e.target.value })} /></Field>
              <Field label="Pack name"><Input value={v.packName} onChange={(e) => upd(i, { packName: e.target.value })} /></Field>
              <Field label="Units per pack"><Input inputMode="numeric" value={v.packUnits} onChange={(e) => upd(i, { packUnits: e.target.value })} placeholder="24" /></Field>
              <Field label="Pack price"><Input inputMode="decimal" value={v.packPrice} onChange={(e) => upd(i, { packPrice: e.target.value })} /></Field>
              <div />
              <Field label="Shop reorder level" hint="Alert when a shop has this many or fewer"><Input inputMode="numeric" value={v.reorder_level} onChange={(e) => upd(i, { reorder_level: e.target.value })} /></Field>
              <Field label="Shop reorder qty"><Input inputMode="numeric" value={v.reorder_qty} onChange={(e) => upd(i, { reorder_qty: e.target.value })} /></Field>
              {wh && <Field label="Warehouse reorder level"><Input inputMode="numeric" value={v.whLevel} onChange={(e) => upd(i, { whLevel: e.target.value })} /></Field>}
            </div>
            <div className="flex items-center justify-between">
              <Toggle checked={v.active !== false} onChange={(a) => upd(i, { active: a })} label="On sale" />
              {!v.id && vs.length > 1 && <Button size="sm" variant="ghost" onClick={() => setVs(vs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" />Remove</Button>}
            </div>
          </div>
        ))}
        <Button variant="soft" size="sm" onClick={() => setVs([...vs, blankVariant()])}><Plus className="h-4 w-4" />Add another size</Button>
      </div>
    </Modal>
  );
}
