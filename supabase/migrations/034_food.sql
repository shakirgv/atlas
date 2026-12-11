-- Atlas: the Food log (/food). Run after 033_collections.sql. Safe to run more than once; nothing is dropped.
-- Until it runs, /food and every food save show "One more SQL step", and every other part of the app keeps working.
begin;

-- One row per dish: on my must-try list (To try) or eaten (Tried), with where, when and how it was.
create table if not exists public.dishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  local_name text check (local_name is null or char_length(local_name) <= 120),
  transliteration text check (transliteration is null or char_length(transliteration) <= 120),
  country_code char(2) not null,
  category text not null default 'main' check (category in ('main', 'street_food', 'dessert', 'drink', 'snack', 'breakfast', 'soup', 'bread_pastry')),
  description text check (description is null or char_length(description) <= 500),
  -- Dietary flags: vegetarian, vegan, pork, alcohol, nuts, spicy.
  flags text[] not null default '{}' check (flags <@ array['vegetarian', 'vegan', 'pork', 'alcohol', 'nuts', 'spicy']::text[]),
  status text not null default 'to_try' check (status in ('to_try', 'tried')),
  tried_on date,
  -- The trip city it was eaten in, or a city name when it wasn't on a trip.
  city_id uuid references public.cities on delete set null,
  city_name text check (city_name is null or char_length(city_name) <= 120),
  place_id uuid references public.places on delete set null,
  trip_id uuid references public.trips on delete set null,
  rating smallint check (rating is null or rating between 1 and 5),
  price numeric(12, 2) check (price is null or price >= 0),
  currency char(3),
  notes text check (notes is null or char_length(notes) <= 2000),
  -- 'ai' when it came from "Suggest dishes with AI" (and I confirmed it).
  source text not null default 'manual' check (source in ('manual', 'ai')),
  -- A rating only for a dish I tried.
  constraint dishes_rating_when_tried check (rating is null or status = 'tried')
);
create index if not exists dishes_user_country_idx on public.dishes (user_id, country_code);
create index if not exists dishes_city_id_idx on public.dishes (city_id);
create index if not exists dishes_place_id_idx on public.dishes (place_id);
create index if not exists dishes_trip_id_idx on public.dishes (trip_id);

-- Dish photos live in the photos table like every other photo, under entity_type 'dish'.
alter table public.photos drop constraint if exists photos_entity_type_check;
alter table public.photos add constraint photos_entity_type_check
  check (entity_type in ('trip', 'country', 'city', 'place', 'memory', 'expense', 'dish'));

-- ---------------------------------------------------------------------------
-- Row level security: own rows only, and two-factor when enrolled (as every other table)
-- ---------------------------------------------------------------------------
alter table public.dishes enable row level security;
drop policy if exists "own rows" on public.dishes;
create policy "own rows" on public.dishes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "two-factor when enrolled" on public.dishes;
create policy "two-factor when enrolled" on public.dishes as restrictive for all to authenticated using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));

commit;
