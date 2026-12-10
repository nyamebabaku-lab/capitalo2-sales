-- 0002: goods returned to the warehouse "hold" stock, shop-to-shop transfers, customers & credit control.

-- A warehouse's hold stock lives at '<warehouse id>#hold' and belongs to that warehouse.
create or replace function o2stock.mine(p_loc text) returns boolean language sql stable as $$
  select o2stock.is_hq() or (p_loc is not null and split_part(p_loc, '#', 1) = o2stock.my_shop())
$$;

-- Stock rules: only owner / accounts decide what happens to held goods (destroy / put back into stock);
-- staff may only put returned goods INTO hold by confirming a return.
create or replace function o2stock.guard() returns trigger
language plpgsql security definer set search_path = o2stock, pg_temp as $$
declare
  st text := new.data->>'status';
  old_st text := case when tg_op = 'UPDATE' then old.data->>'status' end;
begin
  if auth.uid() is null or o2stock.is_hq() then return new; end if;   -- server / owner / accounts
  if tg_table_name = 'moves' then
    if new.data->>'kind' in ('count', 'writeoff', 'adjust', 'opening', 'destroy', 'restock', 'supplier_return') then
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

-- Customers are shared by every shop, so a customer's credit sales and repayments are visible to all
-- staff (to see what they owe, their points and history). Other sales stay own-shop only.
drop policy if exists r on o2stock.sales;
create policy r on o2stock.sales for select to authenticated
  using (o2stock.mine(loc) or (o2stock.is_active() and coalesce(data->>'customer_id', '') <> ''));
drop policy if exists r on o2stock.payments;
create policy r on o2stock.payments for select to authenticated using (o2stock.is_active());

-- Only owner / accounts set credit limits, terms, key-account status and special prices.
create or replace function o2stock.guard_customer() returns trigger
language plpgsql security definer set search_path = o2stock, pg_temp as $$
declare k text;
begin
  if auth.uid() is null or o2stock.is_hq() then return new; end if;
  foreach k in array array['type', 'price_off', 'credit_limit', 'terms_days', 'group'] loop
    if tg_op = 'INSERT' then
      if new.data ? k and not (k = 'type' and new.data->>k = 'regular') then raise exception 'Only the owner or accounts can set %', k; end if;
    elsif new.data->k is distinct from old.data->k then
      raise exception 'Only the owner or accounts can change %', k;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists t_guard on o2stock.customers;
create trigger t_guard before insert or update on o2stock.customers for each row execute function o2stock.guard_customer();

-- Texts to customers: managers may queue debt reminders / statements; marketing texts are HQ only.
drop policy if exists wc on o2stock.messages;
create policy wc on o2stock.messages for insert to authenticated with check (
  loc is null and coalesce(data->>'customer_id', '') <> '' and data->>'status' = 'queued' and data->>'channel' = 'sms'
  and (o2stock.is_hq() or (o2stock.my_role() = 'manager' and data->'types' <@ '["reminder","statement"]'::jsonb and jsonb_array_length(data->'types') = 1)));
