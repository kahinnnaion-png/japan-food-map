-- Tokyo Food Map (東京搵食圖鑑) Supabase Postgres Schema
-- Paste and run in Supabase SQL Editor: https://supabase.com/dashboard

create table if not exists public.restaurants (
  id text primary key,
  name_zh text not null,
  name_jp text not null,
  area text not null,
  category text not null,
  emoji text not null default '🍽️',
  lat double precision not null,
  lng double precision not null,
  station text not null default '',
  address_jp text not null default '',
  google_rating numeric(2,1) not null default 0,
  google_reviews integer not null default 0,
  google_place_id text,
  google_maps_url text,
  tabelog_rating numeric(3,2),
  tabelog_reviews integer,
  tabelog_badge text,
  tabelog_url text,
  price_label text not null default '¥1,500–2,500',
  price_tier smallint not null default 2,
  wait_minutes integer not null default 20,
  hours jsonb not null default '{"open": 11, "close": 21}'::jsonb,
  hours_text text not null default '11:00–21:00',
  solo_friendly boolean not null default true,
  no_reservation boolean not null default true,
  accepts_card boolean not null default true,
  hot_this_week boolean not null default false,
  late_night boolean not null default false,
  threads_mentions integer not null default 1,
  threads_likes integer not null default 0,
  badge text not null default '🔥 熱門推薦',
  must_order jsonb not null default '[]'::jsonb,
  ai_pros jsonb not null default '[]'::jsonb,
  ai_tips jsonb not null default '[]'::jsonb,
  threads_posts jsonb not null default '[]'::jsonb,
  source text not null default 'curated',
  updated_at timestamptz not null default now()
);

create index if not exists idx_restaurants_area on public.restaurants (area);
create index if not exists idx_restaurants_tabelog on public.restaurants (tabelog_rating desc nulls last);
create index if not exists idx_restaurants_threads_likes on public.restaurants (threads_likes desc);

create table if not exists public.processed_threads_posts (
  post_id text primary key,
  restaurant_id text references public.restaurants(id) on delete set null,
  processed_at timestamptz not null default now()
);

create table if not exists public.sync_logs (
  id bigint generated always as identity primary key,
  summary text not null,
  synced_at timestamptz not null default now()
);

-- Public read-only access for website visitors; writes happen via server service_role key
alter table public.restaurants enable row level security;
create policy "Public read restaurants" on public.restaurants
  for select using (true);
