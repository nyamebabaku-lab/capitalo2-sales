// Derived data shared by many screens, computed once per change of the underlying rows.
import { useMemo } from 'react';
import { useStore, useMe } from '../data/store';
import { levels } from './stock';

export function useLevels() {
  const moves = useStore((s) => s.db.moves);
  return useMemo(() => levels(moves), [moves]);
}

/** Lookup maps: shops, staff, products, variants, batches by id, plus a display name for a variant. */
export function useMaps() {
  const db = useStore((s) => s.db);
  return useMemo(() => {
    const by = (t) => Object.fromEntries(db[t].map((r) => [r.id, r]));
    const products = by('products');
    const variants = by('variants');
    const vname = (vid) => { const v = variants[vid]; if (!v) return 'Unknown item'; const p = products[v.product_id]; return `${p?.name || ''} · ${v.name}`; };
    return { shops: by('shops'), staff: by('staff'), products, variants, batches: by('batches'), customers: by('customers'), vname };
  }, [db]);
}

/** Active shops (not the warehouse) and warehouses, sorted by name. */
export function useLocations() {
  const shops = useStore((s) => s.db.shops);
  return useMemo(() => {
    const act = shops.filter((s) => s.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    return { all: act, shops: act.filter((s) => s.kind === 'shop'), warehouses: act.filter((s) => s.kind === 'warehouse') };
  }, [shops]);
}

/** The location this person works at; owner → null (all). */
export function useMyLocation() {
  const me = useMe();
  return me?.shop_id || null;
}

/** Sellable variants with their product, sorted. */
export function useCatalog() {
  const products = useStore((s) => s.db.products);
  const variants = useStore((s) => s.db.variants);
  return useMemo(() => {
    const pm = Object.fromEntries(products.map((p) => [p.id, p]));
    return variants.filter((v) => v.active !== false && pm[v.product_id]?.active !== false)
      .map((v) => ({ ...v, product: pm[v.product_id] }))
      .filter((v) => v.product)
      .sort((a, b) => a.product.name.localeCompare(b.product.name) || a.price - b.price);
  }, [products, variants]);
}
