-- 0004: opening stock count. The first time a shop's staff sign in, they count every product; the
-- counted amounts become the shop's stock at once (no approval), ONCE per shop. Shop staff may:
--   * mark their own shop's opening count (kind 'opening') approved, only if the shop has none yet;
--   * add 'opening' stock moves for their shop, only pointing at that count, for items on it,
--     and only within a day of the count reaching the server.
-- Wrong prices found during the count go to the owner as a 'price' request (status 'submitted');
-- only owner / accounts can approve or reject it (unchanged rule for non-count kinds), and only the
-- owner can change product prices (unchanged rule on variants).
-- Everything else is the guard from 0002, unchanged.

create or replace function o2stock.guard() returns trigger
language plpgsql security definer set search_path = o2stock, pg_temp as $$
declare
  st text := new.data->>'status';
  old_st text := case when tg_op = 'UPDATE' then old.data->>'status' end;
  shop_staff boolean;
begin
  if auth.uid() is null or o2stock.is_hq() then return new; end if;   -- server / owner / accounts
  shop_staff := coalesce(o2stock.my_role() in ('manager', 'attendant'), false);
  if tg_table_name = 'moves' then
    if new.data->>'kind' = 'opening' then
      if tg_op = 'UPDATE' then
        if new.data->>'qty' is distinct from old.data->>'qty' or new.data->>'kind' is distinct from old.data->>'kind'
          or new.data->>'variant_id' is distinct from old.data->>'variant_id' or new.data->>'location_id' is distinct from old.data->>'location_id' then
          raise exception 'Stock movements cannot be changed';
        end if;
        return new;
      end if;
      if not shop_staff or new.data->>'location_id' like '%#hold' or not exists (
        select 1 from o2stock.counts c
        where c.id = new.data->>'ref_id' and c.data->>'kind' = 'opening' and c.data->>'status' = 'approved'
          and c.loc = new.data->>'location_id' and c.updated_at > now() - interval '1 day'
          and exists (select 1 from jsonb_array_elements(c.data->'lines') l where l->>'variant_id' = new.data->>'variant_id')) then
        raise exception 'Only the owner or accounts can correct stock';
      end if;
      return new;
    end if;
    if new.data->>'kind' in ('count', 'writeoff', 'adjust', 'destroy', 'restock', 'supplier_return') then
      raise exception 'Only the owner or accounts can correct stock';
    end if;
    if new.data->>'location_id' like '%#hold' and new.data->>'kind' <> 'transfer_in' then
      raise exception 'Only the owner or accounts can move held stock';
    end if;
    if tg_op = 'UPDATE' and (new.data->>'qty' is distinct from old.data->>'qty' or new.data->>'kind' is distinct from old.data->>'kind') then
      raise exception 'Stock movements cannot be changed';
    end if;
  elsif tg_table_name = 'deposits' then
    if st in ('verified', 'queried') and st is distinct from old_st then
      raise exception 'Only the owner or accounts can check deposits';
    end if;
  elsif tg_table_name = 'counts' then
    if new.data->>'kind' = 'opening' or (tg_op = 'UPDATE' and old.data->>'kind' = 'opening') then
      if tg_op = 'UPDATE' and old_st = 'approved' then
        if new.data is distinct from old.data and (new.data - 'updated_at' - 'updated_by') is distinct from (old.data - 'updated_at' - 'updated_by') then
          raise exception 'A finished opening count cannot be changed';
        end if;
        return new;
      end if;
      if new.data->>'kind' is distinct from 'opening' then
        raise exception 'Only the owner or accounts can approve stock checks';
      end if;
      if st = 'approved' then
        if not shop_staff then
          raise exception 'Only shop staff send an opening count';
        end if;
        if exists (select 1 from o2stock.counts c where c.loc = new.data->>'location_id' and c.id <> new.id
                   and c.data->>'kind' = 'opening' and c.data->>'status' = 'approved') then
          raise exception 'This shop has already done its opening count';
        end if;
      elsif st not in ('draft', 'rejected') then
        raise exception 'Only the owner or accounts can approve stock checks';
      end if;
      return new;
    end if;
    if new.data->>'kind' = 'price' and st is distinct from 'submitted' and st is distinct from old_st then
      raise exception 'Only the owner can decide prices';
    end if;
    if st = 'approved' and st is distinct from old_st then
      if new.data->>'kind' <> 'count' or exists (
        select 1 from jsonb_array_elements(new.data->'lines') l where (l->>'counted')::numeric <> (l->>'expected')::numeric) then
        raise exception 'Only the owner or accounts can approve stock checks';
      end if;
    elsif st = 'rejected' and st is distinct from old_st and coalesce(old_st, 'draft') <> 'draft' then
      raise exception 'Only the owner or accounts can reject stock checks';
    end if;
  end if;
  return new;
end $$;
