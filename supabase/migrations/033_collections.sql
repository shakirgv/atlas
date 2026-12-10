-- Atlas: Collections in Stats (UNESCO sites, capitals, Seven Wonders and my own collections). Run after
-- 032_flights.sql. Safe to run more than once; nothing is dropped. Until it runs, Stats → Collections shows
-- "One more SQL step" for saving, and every other part of the app keeps working.
begin;

-- My own collections: a name, an emoji icon and a description, in my order.
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  icon text check (icon is null or char_length(icon) <= 16),
  description text check (description is null or char_length(description) <= 500),
  order_index integer not null default 0
);
create index if not exists collections_user_id_idx on public.collections (user_id, order_index);

-- One row per item I gave a status, a note or an answer to. A built-in item (builtin + item_key, the Wikidata
-- id) has a row only once I touch it; derived Planned is never stored. An item of my own collection
-- (collection_id) always has a row, with its own name and location.
create table if not exists public.collection_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  builtin text check (builtin is null or builtin in ('unesco', 'capitals', 'wonders')),
  collection_id uuid references public.collections on delete cascade,
  item_key text not null check (char_length(item_key) between 1 and 64),
  name text check (name is null or char_length(name) <= 200),
  country_code char(2),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  status text check (status is null or status in ('visited', 'planned', 'wishlist')),
  visited_on date,
  place_id uuid references public.places on delete set null,
  memory_id uuid references public.memories on delete set null,
  trip_id uuid references public.trips on delete set null,
  note text check (note is null or char_length(note) <= 2000),
  -- "No" to a "Did you visit…?" suggestion: it isn't asked again.
  dismissed_at timestamptz,
  order_index integer not null default 0,
  constraint collection_items_one_parent check ((builtin is null) <> (collection_id is null))
);
create unique index if not exists collection_items_builtin_key on public.collection_items (user_id, builtin, item_key) where builtin is not null;
create unique index if not exists collection_items_custom_key on public.collection_items (collection_id, item_key) where collection_id is not null;
create index if not exists collection_items_user_id_idx on public.collection_items (user_id);
create index if not exists collection_items_place_id_idx on public.collection_items (place_id);
create index if not exists collection_items_memory_id_idx on public.collection_items (memory_id);
create index if not exists collection_items_trip_id_idx on public.collection_items (trip_id);

-- ---------------------------------------------------------------------------
-- Row level security: own rows only, and two-factor when enrolled (as every other table)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['collections', 'collection_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "two-factor when enrolled" on public.%I', t);
    execute format('create policy "two-factor when enrolled" on public.%I as restrictive for all to authenticated using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()))', t);
  end loop;
end $$;

commit;
