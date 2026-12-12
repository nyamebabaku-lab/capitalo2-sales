-- 0003: Super Admin (the developer, above the company owner): devices, approvals, blocking, locks,
-- feature switches, remote sign-out / wipe, and app updates.
--
-- Every app sends its device id in the `x-device-id` request header. When "device control" is ON
-- (o2stock.control), only approved devices get any data: my_role() returns null for any other device,
-- so every rule that depends on it refuses. A BLOCKED device is refused even when device control is off.

create table if not exists o2stock.super_admins (user_id uuid primary key, created_at timestamptz not null default now());
alter table o2stock.super_admins enable row level security;
grant all on o2stock.super_admins to service_role;
grant select on o2stock.super_admins to authenticated;

do $$ declare t text; begin
  foreach t in array array['devices', 'releases', 'control'] loop
    execute format($f$
      create table if not exists o2stock.%1$I (
        id text primary key,
        data jsonb not null default '{}'::jsonb,
        server_ts bigint not null default nextval('o2stock.clock'),
        updated_at timestamptz not null default now()
      )$f$, t);
    execute format('drop trigger if exists t_stamp on o2stock.%I', t);
    execute format('create trigger t_stamp before insert or update on o2stock.%I for each row execute function o2stock.stamp()', t);
    execute format('alter table o2stock.%I enable row level security', t);
    execute format('grant select, insert, update, delete on o2stock.%I to authenticated', t);
    execute format('grant all on o2stock.%I to service_role', t);
  end loop;
end $$;
grant select on o2stock.releases to anon;
insert into o2stock.control (id, data) values ('control', '{"device_control": false, "require_approval": false, "features": {"global": {}, "shop": {}, "staff": {}}}')
  on conflict (id) do nothing;

create or replace function o2stock.is_super() returns boolean
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select exists (select 1 from o2stock.super_admins where user_id = auth.uid())
$$;

create or replace function o2stock.device_id() returns text language sql stable as $$
  select nullif(coalesce(current_setting('request.headers', true), '{}')::json->>'x-device-id', '')
$$;

-- Is the device making this request allowed? (security definer: reads devices + control, which staff can't.)
create or replace function o2stock.device_ok() returns boolean
language sql stable security definer set search_path = o2stock, pg_temp as $$
  with d as (select data from o2stock.devices where id = o2stock.device_id()),
       c as (select coalesce((data->>'device_control')::boolean, false) as on_ from o2stock.control where id = 'control'),
       s as (select data->>'shop_id' as shop from o2stock.staff where id = auth.uid()::text)
  select
    not exists (select 1 from d where d.data->>'status' = 'blocked')
    and (
      not coalesce((select on_ from c), false)
      or exists (
        select 1 from d
         where d.data->>'status' = 'approved'
           and (coalesce(d.data->'lock'->>'shop_id', '') = '' or d.data->'lock'->>'shop_id' = (select shop from s))
           and (jsonb_array_length(coalesce(d.data->'lock'->'staff_ids', '[]'::jsonb)) = 0 or d.data->'lock'->'staff_ids' ? auth.uid()::text)
      )
    )
$$;

-- The role every rule builds on now also requires an allowed device.
create or replace function o2stock.my_role() returns text
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select data->>'role' from o2stock.staff
   where id = auth.uid()::text and coalesce((data->>'active')::boolean, true) and o2stock.device_ok();
$$;
create or replace function o2stock.my_shop() returns text
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select data->>'shop_id' from o2stock.staff
   where id = auth.uid()::text and coalesce((data->>'active')::boolean, true) and o2stock.device_ok();
$$;
-- Photos: storage requests may not carry the device header, so they only check the person.
create or replace function o2stock.staff_active() returns boolean
language sql stable security definer set search_path = o2stock, pg_temp as $$
  select exists (select 1 from o2stock.staff where id = auth.uid()::text and coalesce((data->>'active')::boolean, true))
$$;
drop policy if exists o2stock_photo_read on storage.objects;
drop policy if exists o2stock_photo_add on storage.objects;
drop policy if exists o2stock_photo_upd on storage.objects;
create policy o2stock_photo_read on storage.objects for select to authenticated using (bucket_id = 'o2stock' and o2stock.staff_active());
create policy o2stock_photo_add on storage.objects for insert to authenticated with check (bucket_id = 'o2stock' and o2stock.staff_active() and name like 'photos/%');
create policy o2stock_photo_upd on storage.objects for update to authenticated using (bucket_id = 'o2stock' and o2stock.staff_active()) with check (bucket_id = 'o2stock' and o2stock.staff_active());

-- Super Admin sees and manages devices, releases and controls; reads staff + shops for names. Never sales or money.
drop policy if exists s on o2stock.devices;
create policy s on o2stock.devices for all to authenticated using (o2stock.is_super()) with check (o2stock.is_super());
drop policy if exists s on o2stock.control;
create policy s on o2stock.control for all to authenticated using (o2stock.is_super()) with check (o2stock.is_super());
drop policy if exists r on o2stock.releases;
create policy r on o2stock.releases for select to anon, authenticated using (true);
drop policy if exists s on o2stock.releases;
create policy s on o2stock.releases for all to authenticated using (o2stock.is_super()) with check (o2stock.is_super());
drop policy if exists s on o2stock.staff;
create policy s on o2stock.staff for select to authenticated using (o2stock.is_super());
drop policy if exists s on o2stock.shops;
create policy s on o2stock.shops for select to authenticated using (o2stock.is_super());
drop policy if exists s on o2stock.super_admins;
create policy s on o2stock.super_admins for select to authenticated using (user_id = auth.uid());

-- Each app reports in (at start and every sync) and gets back what it may do.
create or replace function o2stock.device_checkin(p_id text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = o2stock, pg_temp as $$
declare
  uid text := auth.uid()::text;
  st jsonb;
  c jsonb;
  d jsonb;
  f jsonb;
  ok boolean;
begin
  if uid is null or coalesce(p_id, '') = '' or length(p_id) > 64 then raise exception 'not allowed'; end if;
  if o2stock.is_super() then return jsonb_build_object('status', 'approved', 'super', true); end if;
  select data into st from o2stock.staff where id = uid;
  if st is null then return jsonb_build_object('status', 'unknown'); end if;
  select data into c from o2stock.control where id = 'control';
  c := coalesce(c, '{}'::jsonb);
  p_info := coalesce(p_info, '{}'::jsonb) - 'status' - 'lock' - 'features' - 'commands' - 'name' - 'note';
  select data into d from o2stock.devices where id = p_id;
  if d is null then
    d := p_info || jsonb_build_object('status', case when coalesce((c->>'require_approval')::boolean, false) then 'pending' else 'approved' end,
                                      'first_seen', now(), 'last_seen', now(), 'staff_id', uid, 'staff_name', st->>'name', 'role', st->>'role', 'shop_id', st->>'shop_id');
    insert into o2stock.devices (id, data) values (p_id, d);
  else
    d := d || p_info || jsonb_build_object('last_seen', now(), 'staff_id', uid, 'staff_name', st->>'name', 'role', st->>'role', 'shop_id', st->>'shop_id');
    update o2stock.devices set data = d where id = p_id;
  end if;
  -- Feature switches: everyone → shop → person → this device (later ones win).
  f := coalesce(c->'features'->'global', '{}'::jsonb)
    || coalesce(c->'features'->'shop'->(st->>'shop_id'), '{}'::jsonb)
    || coalesce(c->'features'->'staff'->uid, '{}'::jsonb)
    || coalesce(d->'features', '{}'::jsonb);
  ok := (d->>'status') = 'approved' or ((d->>'status') <> 'blocked' and not coalesce((c->>'device_control')::boolean, false));
  return jsonb_build_object(
    'status', d->>'status',
    'allowed', ok and (coalesce(d->'lock'->>'shop_id', '') = '' or d->'lock'->>'shop_id' = st->>'shop_id')
               and (jsonb_array_length(coalesce(d->'lock'->'staff_ids', '[]'::jsonb)) = 0 or d->'lock'->'staff_ids' ? uid),
    'locked_out', not ((coalesce(d->'lock'->>'shop_id', '') = '' or d->'lock'->>'shop_id' = st->>'shop_id')
               and (jsonb_array_length(coalesce(d->'lock'->'staff_ids', '[]'::jsonb)) = 0 or d->'lock'->'staff_ids' ? uid)),
    'features', f,
    'commands', coalesce(d->'commands', '{}'::jsonb),
    'name', d->>'name');
end $$;
grant execute on function o2stock.device_checkin(text, jsonb) to authenticated;

-- The app confirms it carried out a sign-out / wipe, so it is not repeated.
create or replace function o2stock.device_ack(p_id text, p_kind text) returns void
language plpgsql security definer set search_path = o2stock, pg_temp as $$
begin
  if auth.uid() is null or p_kind not in ('signout', 'wipe') then raise exception 'not allowed'; end if;
  update o2stock.devices set data = jsonb_set(data, '{commands}', coalesce(data->'commands', '{}'::jsonb) - p_kind)
         || jsonb_build_object('last_' || p_kind, now())
   where id = p_id;
end $$;
grant execute on function o2stock.device_ack(text, text) to authenticated;

-- App files (APK installers) published by the Super Admin. Public read so phones can download updates.
insert into storage.buckets (id, name, public) values ('o2stock-releases', 'o2stock-releases', true) on conflict (id) do nothing;
drop policy if exists o2stock_rel_add on storage.objects;
drop policy if exists o2stock_rel_upd on storage.objects;
create policy o2stock_rel_add on storage.objects for insert to authenticated with check (bucket_id = 'o2stock-releases' and o2stock.is_super());
create policy o2stock_rel_upd on storage.objects for update to authenticated using (bucket_id = 'o2stock-releases' and o2stock.is_super()) with check (bucket_id = 'o2stock-releases' and o2stock.is_super());

create or replace function o2stock.super_exists() returns boolean
language sql stable security definer set search_path = o2stock, pg_temp as $$ select exists (select 1 from o2stock.super_admins) $$;
grant execute on function o2stock.super_exists() to anon, authenticated;
