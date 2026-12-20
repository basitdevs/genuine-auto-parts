-- Paste into Supabase Dashboard -> SQL Editor -> New query -> Run (existing project, after 0600).
-- Same as supabase/migrations/20261123000700_warranty.sql. Safe to run more than once.

-- =============================================================================
-- 0700: Warranty on orders (included 30-day + paid extended warranty)
--
-- Requires 0600 (orders.source, order_events, create_order_request).
--
--  1. order_items: warranty tier, label, days, price per part, line total and expiry date.
--  2. orders.warranty_total; total = subtotal + warranty + shipping + tax − discount.
--  3. create_order_request_v2(): like create_order_request(), plus warranty per item.
--     Server-only (service_role). The app computes warranty prices from its config and the
--     database part price, then calls this with the verified customer id. Anon/authenticated
--     can't call it, so a browser can never submit its own warranty price.
--  4. Warranty expiry moves to "ship date + days" when an order is marked shipped.
--  5. New products default to the 30-day included warranty.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. order_items warranty columns
-- -----------------------------------------------------------------------------
alter table public.order_items add column if not exists warranty_tier       text not null default 'included';
alter table public.order_items add column if not exists warranty_label      text;
alter table public.order_items add column if not exists warranty_days       integer not null default 0;
alter table public.order_items add column if not exists warranty_unit_price numeric(10, 2) not null default 0;
alter table public.order_items add column if not exists warranty_expires_on date;
alter table public.order_items add column if not exists warranty_total      numeric(10, 2)
  generated always as (warranty_unit_price * quantity) stored;

alter table public.order_items drop constraint if exists order_items_warranty_check;
alter table public.order_items add constraint order_items_warranty_check check (
  warranty_tier ~ '^[a-z0-9]{1,12}$'
  and warranty_days between 0 and 3650
  and warranty_unit_price >= 0
  and (warranty_label is null or length(warranty_label) <= 60)
);

comment on column public.order_items.warranty_tier is 'included or an extended tier id from src/config/site-config.ts (e.g. 90d, 180d, 1y)';
comment on column public.order_items.warranty_unit_price is 'Warranty price per part, computed server-side at order time';
comment on column public.order_items.warranty_expires_on is 'Order date + days; reset to ship date + days when the order ships';

-- -----------------------------------------------------------------------------
-- 2. orders.warranty_total
-- -----------------------------------------------------------------------------
alter table public.orders add column if not exists warranty_total numeric(10, 2) not null default 0;
alter table public.orders drop constraint if exists orders_warranty_total_check;
alter table public.orders add constraint orders_warranty_total_check check (warranty_total >= 0);

-- RLS: the existing order_items / orders policies (owner read, staff write) cover the new columns.

-- -----------------------------------------------------------------------------
-- 3. create_order_request_v2 (server-only)
-- -----------------------------------------------------------------------------
create or replace function public.create_order_request_v2(
  p_customer_id uuid, p_email text, p_name text, p_phone text, p_postal_code text, p_notes text, p_items jsonb)
returns table (o_id uuid, o_number text, o_subtotal numeric, o_warranty_total numeric, o_total numeric, o_items integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_order    uuid;
  v_number   text;
  v_customer uuid := p_customer_id;
  v_sub      numeric(10, 2) := 0;
  v_war      numeric(10, 2) := 0;
  v_count    integer := 0;
  v_price    numeric(10, 2);
  r          record;
begin
  if p_email is null or length(p_email) > 254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'create_order_request_v2: invalid email' using errcode = '22023';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 or length(p_name) > 120 then
    raise exception 'create_order_request_v2: invalid name' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'create_order_request_v2: invalid items' using errcode = '22023';
  end if;
  if v_customer is not null and not exists (select 1 from public.profiles where id = v_customer) then
    v_customer := null;
  end if;

  insert into public.orders (customer_id, email, customer_name, phone, status, source, notes, shipping_address, placed_at)
  values (
    v_customer,
    lower(btrim(p_email)),
    btrim(p_name),
    nullif(left(btrim(coalesce(p_phone, '')), 40), ''),
    'new',
    'request',
    nullif(left(btrim(coalesce(p_notes, '')), 2000), ''),
    case when nullif(btrim(coalesce(p_postal_code, '')), '') is null then null
         else jsonb_build_object('postal_code', left(btrim(p_postal_code), 10)) end,
    now()
  )
  returning id, order_number into v_order, v_number;

  for r in
    select p.id, p.sku, p.title, p.price,
           least(greatest(coalesce((i.value ->> 'quantity')::integer, 1), 1), p.quantity, 10) as qty,
           coalesce(nullif(i.value ->> 'warranty_tier', ''), 'included') as w_tier,
           nullif(left(btrim(coalesce(i.value ->> 'warranty_label', '')), 60), '') as w_label,
           coalesce((i.value ->> 'warranty_days')::integer, 0) as w_days,
           coalesce((i.value ->> 'warranty_unit_price')::numeric, 0) as w_price
      from (select distinct on (value ->> 'product_id') value from jsonb_array_elements(p_items)) i
      join public.products p on p.id = (i.value ->> 'product_id')::uuid
     where p.status = 'active' and p.quantity > 0 and p.deleted_at is null
  loop
    if r.w_tier !~ '^[a-z0-9]{1,12}$' or r.w_days not between 0 and 3650 or r.w_price < 0 or r.w_price > 100000
       or (r.w_tier = 'included' and r.w_price <> 0) then
      raise exception 'create_order_request_v2: invalid warranty for %', r.sku using errcode = '22023';
    end if;
    v_price := round(r.w_price, 2);
    insert into public.order_items (order_id, product_id, sku, title, unit_price, quantity,
                                    warranty_tier, warranty_label, warranty_days, warranty_unit_price, warranty_expires_on)
    values (v_order, r.id, r.sku, r.title, r.price, r.qty,
            r.w_tier, r.w_label, r.w_days, v_price,
            case when r.w_days > 0 then (now() at time zone 'America/Phoenix')::date + r.w_days end);
    v_sub := v_sub + r.price * r.qty;
    v_war := v_war + v_price * r.qty;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'create_order_request_v2: no available items' using errcode = 'P0001';
  end if;

  update public.orders set subtotal = v_sub, warranty_total = v_war, total = v_sub + v_war where id = v_order;
  insert into public.order_events (order_id, kind, status, message)
  values (v_order, 'created', 'new',
          'Order request submitted from the website' ||
          case when v_war > 0 then ' (includes extended warranty $' || to_char(v_war, 'FM999999990.00') || ')' else '' end);

  return query select v_order, v_number, v_sub, v_war, v_sub + v_war, v_count;
end $$;

revoke execute on function public.create_order_request_v2(uuid, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_order_request_v2(uuid, text, text, text, text, text, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Warranty expiry follows the ship date
-- -----------------------------------------------------------------------------
create or replace function public.order_items_warranty_on_ship()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.shipped_at is not null and new.shipped_at is distinct from old.shipped_at then
    update public.order_items
       set warranty_expires_on = (new.shipped_at at time zone 'America/Phoenix')::date + warranty_days
     where order_id = new.id and warranty_days > 0;
  end if;
  return null;
end $$;
revoke execute on function public.order_items_warranty_on_ship() from public, anon, authenticated;

drop trigger if exists orders_warranty_on_ship on public.orders;
create trigger orders_warranty_on_ship after update of shipped_at on public.orders
  for each row execute function public.order_items_warranty_on_ship();

-- -----------------------------------------------------------------------------
-- 5. Included warranty default for new products (existing rows are left as they are;
--    the storefront uses the included warranty from the site config).
-- -----------------------------------------------------------------------------
alter table public.products alter column warranty_days set default 30;

-- Make the new columns and function visible to the API right away.
notify pgrst, 'reload schema';
