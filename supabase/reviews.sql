-- =============================================================
-- Food reviews (customers rate their meal after it is served).
-- Shown in the Owner portal (/owner/reviews).
-- Run once in Supabase → SQL Editor (safe to run again).
-- Customers never write here directly: /api/orders/:id/review
-- validates the order's secret view key and inserts with the
-- service-role key.
-- =============================================================

-- One review per order: overall rating + optional comment
create table if not exists public.reviews (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null unique references public.orders(id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  comment    text not null default '' check (char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

-- Optional per-dish ratings inside a review
create table if not exists public.review_items (
  id           uuid primary key default gen_random_uuid(),
  review_id    uuid not null references public.reviews(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  name         text not null,       -- snapshot of the dish name
  rating       smallint not null check (rating between 1 and 5),
  unique (review_id, menu_item_id)
);

create index if not exists reviews_created_idx on public.reviews (created_at desc);
create index if not exists review_items_review_idx on public.review_items (review_id);
create index if not exists review_items_menu_idx on public.review_items (menu_item_id);

alter table public.reviews      enable row level security;
alter table public.review_items enable row level security;

-- Admin staff may read reviews from the browser; everything else goes through the server.
drop policy if exists "reviews admin read" on public.reviews;
create policy "reviews admin read" on public.reviews for select using (public.is_admin());
drop policy if exists "review items admin read" on public.review_items;
create policy "review items admin read" on public.review_items for select using (public.is_admin());
