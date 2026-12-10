-- Capital O2 Daily Sales Returns — schema "o2stock" in the shared Supabase project.
-- Every table keeps the app's row as JSON in `data` (so new fields never need a migration),
-- plus a few columns pulled out of it for the security rules. `server_ts` comes from one sequence,
-- so phones can pull "everything changed since my last pull".
create schema if not exists o2stock;
grant usage on schema o2stock to anon, authenticated, service_role;
create sequence if not exists o2stock.clock;
grant usage on sequence o2stock.clock to authenticated, service_role;

create or replace function o2stock.stamp() returns trigger language plpgsql as $$
begin
  new.server_ts := nextval('o2stock.clock');
  new.updated_at := now();
  return new;
end $$;

-- Tables. `loc` = the shop / warehouse the row belongs to; transfers also have `loc2` (the receiving shop).
do $$
declare
  t text;
  loc_expr text;
begin
  foreach t in array array['settings','shops','staff','products','variants','batches','moves','sales','expenses','customers','payments','transfers','deposits','counts','messages','alerts'] loop
    loc_expr := case
      when t in ('sales','expenses','deposits','payments') then $e$(data->>'shop_id')$e$
      when t in ('moves','counts') then $e$(data->>'location_id')$e$
      when t = 'transfers' then $e$(data->>'from_id')$e$
      when t = 'staff' then $e$(data->>'shop_id')$e$
      when t = 'messages' then $e$(data->>'staff_id')$e$
      else 'null::text' end;
    execute format($f$
      create table if not exists o2stock.%1$I (
        id text primary key,
        data jsonb not null,
        loc text generated always as (%2$s) stored,
        loc2 text generated always as (%3$s) stored,
        server_ts bigint not null default nextval('o2stock.clock'),
        updated_at timestamptz not null default now()
      )$f$, t, loc_expr, case when t = 'transfers' then $e$(data->>'to_id')$e$ else 'null::text' end);
    execute format('create index if not exists %1$s_ts on o2stock.%1$I (server_ts)', t);
    execute format('create index if not exists %1$s_loc on o2stock.%1$I (loc)', t);
    execute format('drop trigger if exists t_stamp on o2stock.%I', t);
    execute format('create trigger t_stamp before insert or update on o2stock.%I for each row execute function o2stock.stamp()', t);
    execute format('alter table o2stock.%I enable row level security', t);
    execute format('grant select, insert, update on o2stock.%I to authenticated', t);
    execute format('grant all on o2stock.%I to service_role', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ who is signed in
create or replace function o2stock.my_role() returns text
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select data->>'role' from o2stock.staff
   where id = auth.uid()::text and coalesce((data->>'active')::boolean, true);
$$;
create or replace function o2stock.my_shop() returns text
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select data->>'shop_id' from o2stock.staff
   where id = auth.uid()::text and coalesce((data->>'active')::boolean, true);
$$;
create or replace function o2stock.is_active() returns boolean language sql stable as $$ select o2stock.my_role() is not null $$;
create or replace function o2stock.is_hq() returns boolean language sql stable as $$ select coalesce(o2stock.my_role() in ('owner', 'accounts'), false) $$;
create or replace function o2stock.is_owner() returns boolean language sql stable as $$ select coalesce(o2stock.my_role() = 'owner', false) $$;
-- Own shop / warehouse, or HQ (owner + accounts) for everything.
create or replace function o2stock.mine(p_loc text) returns boolean language sql stable as $$
  select o2stock.is_hq() or (p_loc is not null and p_loc = o2stock.my_shop())
$$;

-- ------------------------------------------------------------------ rules per table
-- Company-wide lists every active person can read.
create policy r on o2stock.settings for select to authenticated using (o2stock.is_active());
create policy w on o2stock.settings for insert to authenticated with check (o2stock.is_owner());
create policy u on o2stock.settings for update to authenticated using (o2stock.is_owner()) with check (o2stock.is_owner());

create policy r on o2stock.shops for select to authenticated using (o2stock.is_active());
create policy w on o2stock.shops for insert to authenticated with check (o2stock.is_owner());
create policy u on o2stock.shops for update to authenticated using (o2stock.is_owner()) with check (o2stock.is_owner());

create policy r on o2stock.staff for select to authenticated using (o2stock.is_active() or id = auth.uid()::text);
create policy w on o2stock.staff for insert to authenticated with check (o2stock.is_owner());
create policy u on o2stock.staff for update to authenticated using (o2stock.is_owner()) with check (o2stock.is_owner());

create policy r on o2stock.products for select to authenticated using (o2stock.is_active());
create policy w on o2stock.products for insert to authenticated with check (o2stock.my_role() in ('owner', 'warehouse'));
create policy u on o2stock.products for update to authenticated using (o2stock.my_role() in ('owner', 'warehouse')) with check (o2stock.my_role() in ('owner', 'warehouse'));
create policy r on o2stock.variants for select to authenticated using (o2stock.is_active());
create policy w on o2stock.variants for insert to authenticated with check (o2stock.my_role() in ('owner', 'warehouse'));
create policy u on o2stock.variants for update to authenticated using (o2stock.my_role() in ('owner', 'warehouse')) with check (o2stock.my_role() in ('owner', 'warehouse'));

-- Batches (expiry dates) are made when stock is received; customers are shared by all shops.
create policy r on o2stock.batches for select to authenticated using (o2stock.is_active());
create policy w on o2stock.batches for insert to authenticated with check (o2stock.is_active());
create policy u on o2stock.batches for update to authenticated using (o2stock.is_active()) with check (o2stock.is_active());
create policy r on o2stock.customers for select to authenticated using (o2stock.is_active());
create policy w on o2stock.customers for insert to authenticated with check (o2stock.is_active());
create policy u on o2stock.customers for update to authenticated using (o2stock.is_active()) with check (o2stock.is_active());

-- Stock ledger: everyone can see stock everywhere (to request and plan); you only add moves for your own location.
create policy r on o2stock.moves for select to authenticated using (o2stock.is_active());
create policy w on o2stock.moves for insert to authenticated with check (o2stock.is_active() and o2stock.mine(loc));
create policy u on o2stock.moves for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));

-- Money: own shop only (owner + accounts see all). The warehouse sees none of it.
create policy r on o2stock.sales for select to authenticated using (o2stock.mine(loc));
create policy w on o2stock.sales for insert to authenticated with check (o2stock.mine(loc));
create policy u on o2stock.sales for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));
create policy r on o2stock.expenses for select to authenticated using (o2stock.mine(loc));
create policy w on o2stock.expenses for insert to authenticated with check (o2stock.mine(loc));
create policy u on o2stock.expenses for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));
create policy r on o2stock.payments for select to authenticated using (o2stock.mine(loc));
create policy w on o2stock.payments for insert to authenticated with check (o2stock.mine(loc));
create policy u on o2stock.payments for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));
create policy r on o2stock.deposits for select to authenticated using (o2stock.mine(loc));
create policy w on o2stock.deposits for insert to authenticated with check (o2stock.mine(loc));
create policy u on o2stock.deposits for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));

-- Transfers: the sending and the receiving location (and HQ).
create policy r on o2stock.transfers for select to authenticated using (o2stock.mine(loc) or o2stock.mine(loc2));
create policy w on o2stock.transfers for insert to authenticated with check (o2stock.mine(loc) or o2stock.mine(loc2));
create policy u on o2stock.transfers for update to authenticated using (o2stock.mine(loc) or o2stock.mine(loc2)) with check (o2stock.mine(loc) or o2stock.mine(loc2));

create policy r on o2stock.counts for select to authenticated using (o2stock.mine(loc));
create policy w on o2stock.counts for insert to authenticated with check (o2stock.mine(loc));
create policy u on o2stock.counts for update to authenticated using (o2stock.mine(loc)) with check (o2stock.mine(loc));

-- Text messages: written by the server; the owner reads them and may queue a test to themself.
create policy r on o2stock.messages for select to authenticated using (o2stock.is_owner());
create policy w on o2stock.messages for insert to authenticated with check (
  o2stock.is_owner() and loc = auth.uid()::text and data->>'status' = 'queued' and data->'types' = '["test"]'::jsonb);

create policy r on o2stock.alerts for select to authenticated using (o2stock.is_hq());

-- ------------------------------------------------------------------ guards the rules above can't express
-- Only owner / accounts decide: stock corrections and write-offs, deposit checks, count approvals.
create or replace function o2stock.guard() returns trigger
language plpgsql security definer set search_path = o2stock, pg_temp as $$
declare
  st text := new.data->>'status';
  old_st text := case when tg_op = 'UPDATE' then old.data->>'status' end;
begin
  if auth.uid() is null or o2stock.is_hq() then return new; end if;   -- server / owner / accounts
  if tg_table_name = 'moves' then
    if new.data->>'kind' in ('count', 'writeoff', 'adjust', 'opening') then
      raise exception 'Only the owner or accounts can correct stock';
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
      -- A count that matched everywhere closes itself; anything else needs owner / accounts.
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
create trigger t_guard before insert or update on o2stock.moves for each row execute function o2stock.guard();
create trigger t_guard before insert or update on o2stock.deposits for each row execute function o2stock.guard();
create trigger t_guard before insert or update on o2stock.counts for each row execute function o2stock.guard();

-- The `loc` of a row can't be moved to another shop by someone who doesn't own both.
create or replace function o2stock.keep_loc() returns trigger language plpgsql as $$
begin
  -- (generated columns are not filled in yet inside a BEFORE trigger, so compare the JSON itself)
  if auth.uid() is not null and not o2stock.is_hq()
     and coalesce(new.data->>'shop_id', new.data->>'location_id') is distinct from coalesce(old.data->>'shop_id', old.data->>'location_id') then
    raise exception 'Not allowed';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['moves','sales','expenses','payments','deposits','counts'] loop
    execute format('create trigger t_keep_loc before update on o2stock.%I for each row execute function o2stock.keep_loc()', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ photos (deposit slips, damaged stock)
insert into storage.buckets (id, name, public) values ('o2stock', 'o2stock', false) on conflict (id) do nothing;
create policy o2stock_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'o2stock' and o2stock.is_active());
create policy o2stock_photo_add on storage.objects for insert to authenticated
  with check (bucket_id = 'o2stock' and o2stock.is_active() and name like 'photos/%');
create policy o2stock_photo_upd on storage.objects for update to authenticated
  using (bucket_id = 'o2stock' and o2stock.is_active()) with check (bucket_id = 'o2stock' and o2stock.is_active());

-- ------------------------------------------------------------------ first-time set-up check (before sign-in)
create or replace function o2stock.owner_exists() returns boolean
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select exists (select 1 from o2stock.staff where data->>'role' = 'owner');
$$;
grant execute on function o2stock.owner_exists() to anon, authenticated;
