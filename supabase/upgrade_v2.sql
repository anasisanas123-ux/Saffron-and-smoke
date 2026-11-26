-- =============================================================
-- Upgrade v2: waiter calls, wait-time estimates, kitchen timing,
-- takeaway & delivery, staff shifts, push notifications, owner settings.
-- Run AFTER schema.sql and reviews.sql, in Supabase → SQL Editor.
-- Safe to run again.
-- =============================================================

-- ---------- Settings (one row, edited in Owner portal → Settings) ----------
create table if not exists public.restaurant_settings (
  id                     int primary key default 1 check (id = 1),
  takeaway_enabled       boolean  not null default true,
  delivery_enabled       boolean  not null default true,
  delivery_fee           integer  not null default 150 check (delivery_fee >= 0),
  delivery_min_order     integer  not null default 0   check (delivery_min_order >= 0),
  late_after_minutes     integer  not null default 20  check (late_after_minutes between 5 and 180),
  notify_email           text     not null default '',
  daily_summary_enabled  boolean  not null default true,
  bad_review_threshold   smallint not null default 2   check (bad_review_threshold between 1 and 5),
  updated_at             timestamptz not null default now()
);
insert into public.restaurant_settings (id) values (1) on conflict (id) do nothing;

alter table public.restaurant_settings enable row level security;
drop policy if exists "settings staff read" on public.restaurant_settings;
create policy "settings staff read" on public.restaurant_settings for select using (public.is_staff());

-- ---------- Staff: deactivate instead of delete (keeps their shifts & sales history) ----------
alter table public.staff add column if not exists active boolean not null default true;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and active);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'admin' and active);
$$;

-- ---------- Orders: type, customer details, status timestamps, who served ----------
alter table public.orders add column if not exists order_type text not null default 'dine_in'
  check (order_type in ('dine_in', 'takeaway', 'delivery'));
alter table public.orders add column if not exists customer_name    text    not null default '';
alter table public.orders add column if not exists customer_phone   text    not null default '';
alter table public.orders add column if not exists delivery_address text    not null default '';
alter table public.orders add column if not exists delivery_fee     integer not null default 0;
alter table public.orders add column if not exists confirmed_at timestamptz;
alter table public.orders add column if not exists preparing_at timestamptz;
alter table public.orders add column if not exists ready_at     timestamptz;
alter table public.orders add column if not exists served_at    timestamptz;
alter table public.orders add column if not exists served_by    uuid references public.staff(user_id) on delete set null;

-- Stamp the time of every status change (feeds wait-time estimates + kitchen analytics),
-- and remember which staff member marked the order served (per-waiter sales).
create or replace function public.stamp_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status in ('confirmed', 'preparing', 'ready', 'served') then
      new.confirmed_at := coalesce(new.confirmed_at, now());
    end if;
    if new.status = 'preparing' then new.preparing_at := coalesce(new.preparing_at, now()); end if;
    if new.status = 'ready'     then new.ready_at     := coalesce(new.ready_at, now()); end if;
    if new.status = 'served' then
      new.served_at := coalesce(new.served_at, now());
      if new.served_by is null and exists (select 1 from public.staff where user_id = auth.uid()) then
        new.served_by := auth.uid();
      end if;
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists orders_stamp_status on public.orders;
create trigger orders_stamp_status before insert or update on public.orders
  for each row execute function public.stamp_order_status();

update public.orders set confirmed_at = created_at
where confirmed_at is null and status in ('confirmed', 'preparing', 'ready', 'served');

create index if not exists orders_table_idx on public.orders (table_id, created_at desc);

-- ---------- Waiter calls / bill requests / bad-review alerts ----------
create table if not exists public.table_requests (
  id          uuid primary key default gen_random_uuid(),
  table_id    uuid references public.restaurant_tables(id) on delete cascade,
  order_id    uuid references public.orders(id) on delete set null,
  kind        text not null check (kind in ('waiter', 'bill', 'bad_review')),
  message     text not null default '',
  status      text not null default 'open' check (status in ('open', 'done')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.staff(user_id) on delete set null
);
-- one open waiter call / bill request per table at a time
create unique index if not exists table_requests_one_open
  on public.table_requests (table_id, kind) where status = 'open' and kind in ('waiter', 'bill');
create index if not exists table_requests_open_idx on public.table_requests (status, created_at desc);

alter table public.table_requests enable row level security;
drop policy if exists "requests staff read" on public.table_requests;
create policy "requests staff read" on public.table_requests for select using (public.is_staff());
drop policy if exists "requests staff update" on public.table_requests;
create policy "requests staff update" on public.table_requests for update using (public.is_staff()) with check (public.is_staff());

do $$ begin
  alter publication supabase_realtime add table public.table_requests;
exception when duplicate_object then null; end $$;

-- ---------- Staff shifts (clock in / out) ----------
create table if not exists public.staff_shifts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.staff(user_id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index if not exists staff_shifts_one_open on public.staff_shifts (user_id) where ended_at is null;
create index if not exists staff_shifts_started_idx on public.staff_shifts (started_at desc);

alter table public.staff_shifts enable row level security;
drop policy if exists "shifts own read" on public.staff_shifts;
create policy "shifts own read" on public.staff_shifts for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "shifts own insert" on public.staff_shifts;
create policy "shifts own insert" on public.staff_shifts for insert with check (user_id = auth.uid() and public.is_staff());
drop policy if exists "shifts own update" on public.staff_shifts;
create policy "shifts own update" on public.staff_shifts for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Push notification subscriptions (server-only) ----------
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  audience   text not null check (audience in ('staff', 'owner')),
  user_id    uuid references auth.users(id) on delete cascade,
  role       text not null default '',
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security; -- no policies: service role only
