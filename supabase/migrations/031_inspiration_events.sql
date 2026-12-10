-- Atlas: Inspiration board and Events. Run after 030_safety.sql. Safe to run more than once; nothing is dropped.
-- Until it runs, /inspiration and /events show "One more SQL step" and the rest of the app keeps working.
begin;

-- ---------------------------------------------------------------------------
-- Inspiration: boards, saved items (links, screenshots, notes) and the places AI suggests from them
-- ---------------------------------------------------------------------------
create table if not exists public.inspiration_boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  -- A trip's own board (one per trip, created when first needed); null for free boards such as "Someday".
  trip_id uuid references public.trips on delete cascade,
  cover_path text,
  is_default boolean not null default false
);
create index if not exists inspiration_boards_user_id_idx on public.inspiration_boards (user_id);
create unique index if not exists inspiration_boards_trip_idx on public.inspiration_boards (user_id, trip_id) where trip_id is not null;
create unique index if not exists inspiration_boards_default_idx on public.inspiration_boards (user_id) where is_default;

create table if not exists public.inspiration_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  type text not null check (type in ('link', 'screenshot', 'note')),
  url text check (url is null or char_length(url) <= 2000),
  source text not null default 'other' check (source in ('youtube', 'tiktok', 'instagram', 'article', 'other')),
  title text check (title is null or char_length(title) <= 300),
  author text check (author is null or char_length(author) <= 200),
  -- Stored copies in the private photos bucket: the link's thumbnail and the screenshot itself.
  thumb_path text,
  image_path text,
  -- The caption, description or article text as fetched (untrusted), or a caption I pasted myself.
  caption text check (caption is null or char_length(caption) <= 20000),
  note text check (note is null or char_length(note) <= 5000),
  tags text[] not null default '{}',
  trip_id uuid references public.trips on delete set null,
  city_id uuid references public.cities on delete set null,
  board_id uuid references public.inspiration_boards on delete set null,
  status text not null default 'new' check (status in ('new', 'reviewed', 'used', 'archived')),
  -- Fetch details: embed id, the hint shown when a caption can't be read, the site name.
  meta jsonb not null default '{}'::jsonb,
  -- AI extraction: null (not run), done, skipped (off, no key, limit) or failed, with a message for the card.
  extraction text check (extraction is null or extraction in ('done', 'skipped', 'failed')),
  extraction_note text
);
create index if not exists inspiration_items_user_id_idx on public.inspiration_items (user_id);
create index if not exists inspiration_items_trip_id_idx on public.inspiration_items (trip_id);
create index if not exists inspiration_items_city_id_idx on public.inspiration_items (city_id);
create index if not exists inspiration_items_board_id_idx on public.inspiration_items (board_id);

create table if not exists public.inspiration_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  item_id uuid not null references public.inspiration_items on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  category text not null default 'sight' check (category in
    ('sight', 'museum', 'food', 'cafe', 'nightlife', 'nature', 'shopping', 'activity', 'stay', 'transport', 'other')),
  city_name text,
  country_code char(2),
  lat double precision,
  lng double precision,
  address text,
  why text check (why is null or char_length(why) <= 200),
  quote text check (quote is null or char_length(quote) <= 300),
  -- 0..1 from the AI; null for a place I added by hand.
  confidence numeric(3, 2) check (confidence is null or confidence between 0 and 1),
  -- No single clear match near the city: shown as "Needs location".
  needs_location boolean not null default false,
  -- The trip city the suggestion belongs to, when one of mine matches.
  city_id uuid references public.cities on delete set null,
  -- An existing place that looks like the same one: offered as "Link to existing".
  match_place_id uuid references public.places on delete set null,
  -- The place it was added as or linked to.
  place_id uuid references public.places on delete set null,
  status text not null default 'pending' check (status in ('pending', 'added', 'linked', 'dismissed'))
);
create index if not exists inspiration_suggestions_user_id_idx on public.inspiration_suggestions (user_id);
create index if not exists inspiration_suggestions_item_id_idx on public.inspiration_suggestions (item_id);
create index if not exists inspiration_suggestions_city_id_idx on public.inspiration_suggestions (city_id);
create index if not exists inspiration_suggestions_match_place_id_idx on public.inspiration_suggestions (match_place_id);
create index if not exists inspiration_suggestions_place_id_idx on public.inspiration_suggestions (place_id);

-- "Saved from: <title> ↗" on a place added from an inspiration item. The title goes in places.source (020).
alter table public.places
  add column if not exists source_url text check (source_url is null or char_length(source_url) <= 2000);

-- ---------------------------------------------------------------------------
-- Events: public holidays, Ticketmaster, AI-found and my own
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 200),
  category text not null default 'other' check (category in ('holiday', 'festival', 'concert', 'sport', 'exhibition', 'market', 'other')),
  -- Local dates and wall times in `tz`; no time means all day.
  start_date date not null,
  end_date date,
  start_time time,
  end_time time,
  tz text,
  country_code char(2),
  trip_id uuid references public.trips on delete cascade,
  city_id uuid references public.cities on delete set null,
  venue text check (venue is null or char_length(venue) <= 200),
  place_id uuid references public.places on delete set null,
  url text check (url is null or char_length(url) <= 2000),
  price numeric(12, 2),
  currency text,
  source text not null default 'manual' check (source in ('holiday', 'ticketmaster', 'ai', 'manual')),
  -- For dedupe: the Ticketmaster id, or trip + country + date + name for a holiday.
  source_ref text,
  -- AI events: the pages the event was found on.
  sources jsonb not null default '[]'::jsonb,
  status text not null default 'suggested' check (status in ('suggested', 'interested', 'going', 'booked', 'dismissed')),
  notes text check (notes is null or char_length(notes) <= 5000),
  itinerary_item_id uuid references public.itinerary_items on delete set null,
  booking_id uuid references public.bookings on delete set null,
  unique (user_id, source, source_ref)
);
create index if not exists events_user_id_idx on public.events (user_id);
create index if not exists events_trip_id_idx on public.events (trip_id);
create index if not exists events_city_id_idx on public.events (city_id);
create index if not exists events_place_id_idx on public.events (place_id);
create index if not exists events_itinerary_item_id_idx on public.events (itinerary_item_id);
create index if not exists events_booking_id_idx on public.events (booking_id);
create index if not exists events_start_date_idx on public.events (user_id, start_date);

-- Nager.Date answers per country and year, kept for 30 days. supported = false: the country isn't covered.
create table if not exists public.holiday_cache (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  country_code char(2) not null,
  year int not null check (year between 1900 and 2200),
  fetched_at timestamptz not null default now(),
  supported boolean not null default true,
  holidays jsonb not null default '[]'::jsonb,
  primary key (user_id, country_code, year)
);

-- When an outside event search last ran (Ticketmaster per city and dates), so it runs at most every 12 hours.
create table if not exists public.event_searches (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null check (char_length(key) <= 300),
  searched_at timestamptz not null default now(),
  found int not null default 0,
  primary key (user_id, key)
);

-- ---------------------------------------------------------------------------
-- Row level security: own rows only, and two-factor when enrolled (as every other table)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['inspiration_boards', 'inspiration_items', 'inspiration_suggestions', 'events', 'holiday_cache', 'event_searches'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "two-factor when enrolled" on public.%I', t);
    execute format('create policy "two-factor when enrolled" on public.%I as restrictive for all to authenticated using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()))', t);
  end loop;
end $$;

commit;

notify pgrst, 'reload schema';
