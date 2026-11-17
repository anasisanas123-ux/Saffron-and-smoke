-- =============================================================
-- Restaurant Management System — Supabase schema
-- Run this whole file once in Supabase Dashboard → SQL Editor.
-- =============================================================

create extension if not exists "pgcrypto";

-- ---------- Staff ----------
create table if not exists public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '',
  role       text not null default 'kitchen' check (role in ('admin', 'kitchen', 'waiter')),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'admin');
$$;

-- ---------- Menu ----------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  sort_order int  not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid references public.categories(id) on delete set null,
  name         text not null,
  description  text not null default '',
  price        integer not null check (price >= 0),          -- whole PKR
  image_url    text,                                         -- normal cover photo
  media_type   text not null default 'image' check (media_type in ('image', 'spin', 'model')),
  spin_frames  text[] not null default '{}',                 -- ordered URLs for 360° spin
  model_url    text,                                         -- .glb for 3D / AR
  model_ios_url text,                                        -- optional .usdz for iPhone AR
  is_available boolean not null default true,
  is_veg       boolean not null default false,
  spicy_level  smallint not null default 0 check (spicy_level between 0 and 3),
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);

-- ---------- Tables (physical) ----------
create table if not exists public.restaurant_tables (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,                 -- e.g. "T1" — used by the camera config
  label       text not null,                        -- e.g. "Table 1 (window)"
  seats       int  not null default 4,
  qr_token    text not null unique default encode(gen_random_bytes(9), 'hex'),
  status      text not null default 'free' check (status in ('free', 'occupied', 'needs_cleaning', 'reserved')),
  people_count int not null default 0,
  status_source text not null default 'manual' check (status_source in ('manual', 'camera')),
  status_updated_at timestamptz not null default now(),
  camera_last_seen  timestamptz,
  pos_x       real not null default 10,             -- floor-plan position, % of width
  pos_y       real not null default 10,             -- floor-plan position, % of height
  shape       text not null default 'square' check (shape in ('square', 'round', 'long')),
  created_at  timestamptz not null default now()
);

-- ---------- Orders ----------
create table if not exists public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_number    serial,
  table_id        uuid references public.restaurant_tables(id) on delete set null,
  status          text not null default 'pending'
                  check (status in ('pending', 'confirmed', 'preparing', 'ready', 'served', 'cancelled')),
  payment_method  text not null check (payment_method in ('online', 'cash')),
  payment_status  text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'failed', 'refunded')),
  subtotal        integer not null,
  total           integer not null,
  customer_note   text not null default '',
  view_key        text not null default encode(gen_random_bytes(12), 'hex'), -- lets the customer view their own order
  safepay_tracker text unique,
  paid_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  name         text not null,       -- snapshot at time of order
  unit_price   integer not null,    -- snapshot at time of order
  quantity     int not null check (quantity > 0),
  note         text not null default ''
);

create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists order_items_order_idx on public.order_items (order_id);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- =============================================================
-- Row Level Security
-- Customers never touch orders/tables directly: the Next.js API
-- routes do that with the service-role key after validating input.
-- =============================================================
alter table public.staff             enable row level security;
alter table public.categories        enable row level security;
alter table public.menu_items        enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;

-- Menu: everyone can read, admins can write
drop policy if exists "menu read" on public.categories;
create policy "menu read" on public.categories for select using (true);
drop policy if exists "menu admin" on public.categories;
create policy "menu admin" on public.categories for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "items read" on public.menu_items;
create policy "items read" on public.menu_items for select using (true);
drop policy if exists "items admin" on public.menu_items;
create policy "items admin" on public.menu_items for all using (public.is_admin()) with check (public.is_admin());

-- Tables: staff read/update, admin full control
drop policy if exists "tables staff read" on public.restaurant_tables;
create policy "tables staff read" on public.restaurant_tables for select using (public.is_staff());
drop policy if exists "tables staff update" on public.restaurant_tables;
create policy "tables staff update" on public.restaurant_tables for update using (public.is_staff()) with check (public.is_staff());
drop policy if exists "tables admin" on public.restaurant_tables;
create policy "tables admin" on public.restaurant_tables for all using (public.is_admin()) with check (public.is_admin());

-- Orders: staff read/update
drop policy if exists "orders staff read" on public.orders;
create policy "orders staff read" on public.orders for select using (public.is_staff());
drop policy if exists "orders staff update" on public.orders;
create policy "orders staff update" on public.orders for update using (public.is_staff()) with check (public.is_staff());
drop policy if exists "order items staff read" on public.order_items;
create policy "order items staff read" on public.order_items for select using (public.is_staff());

-- Staff: you can see your own row; admins see all
drop policy if exists "staff self" on public.staff;
create policy "staff self" on public.staff for select using (user_id = auth.uid() or public.is_admin());

-- =============================================================
-- Realtime (kitchen board + floor map update live)
-- =============================================================
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.restaurant_tables;
exception when duplicate_object then null; end $$;

-- =============================================================
-- Storage bucket for food photos, 360° frames and 3D models
-- =============================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('menu-media', 'menu-media', true, 52428800)
on conflict (id) do nothing;

drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects for select using (bucket_id = 'menu-media');
drop policy if exists "media admin write" on storage.objects;
create policy "media admin write" on storage.objects for insert with check (bucket_id = 'menu-media' and public.is_admin());
drop policy if exists "media admin update" on storage.objects;
create policy "media admin update" on storage.objects for update using (bucket_id = 'menu-media' and public.is_admin());
drop policy if exists "media admin delete" on storage.objects;
create policy "media admin delete" on storage.objects for delete using (bucket_id = 'menu-media' and public.is_admin());
