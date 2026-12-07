-- Atlas: background enrichment (place coordinates and covers filled in by a cron job).
-- Run after 007_memory_itinerary_day.sql. Safe to run twice.
--
-- Until this runs, the app works as before; only the background job and the Settings panel
-- report that this file still has to be run.
--
-- Status values (null = never tried):
--   found      a value was stored
--   not_found  the lookup answered but nothing fit; not retried, listed in Settings to fix by hand
--   error      the lookup failed (rate limit, network, quota); retried later, given up after 5 attempts

alter table public.places
  add column if not exists geocode_status text check (geocode_status in ('found', 'not_found', 'error')),
  add column if not exists geocode_error text,
  add column if not exists geocode_attempts int not null default 0,
  add column if not exists geocoded_at timestamptz;

alter table public.places
  add column if not exists cover_status text check (cover_status in ('found', 'not_found', 'error')),
  add column if not exists cover_error text,
  add column if not exists cover_attempts int not null default 0,
  add column if not exists cover_checked_at timestamptz;

alter table public.cities
  add column if not exists cover_status text check (cover_status in ('found', 'not_found', 'error')),
  add column if not exists cover_error text,
  add column if not exists cover_attempts int not null default 0,
  add column if not exists cover_checked_at timestamptz;

alter table public.trip_countries
  add column if not exists cover_status text check (cover_status in ('found', 'not_found', 'error')),
  add column if not exists cover_error text,
  add column if not exists cover_attempts int not null default 0,
  add column if not exists cover_checked_at timestamptz;

-- Finding the work quickly once there are thousands of places.
create index if not exists places_missing_coords_idx on public.places (city_id) where lat is null or lng is null;
create index if not exists places_missing_cover_idx on public.places (city_id) where cover_path is null;

-- Calls made to each provider, per hour (UTC). Daily totals are the sum of a day's hours.
-- Only the server (service role) reads and writes it: RLS is on with no policies.
create table if not exists public.enrichment_usage (
  hour timestamptz not null,
  provider text not null,
  calls int not null default 0,
  primary key (hour, provider)
);
alter table public.enrichment_usage enable row level security;

-- Atomic "add n calls to this hour" so two runs at once can't lose a count.
create or replace function public.enrichment_bump(p_provider text, p_hour timestamptz, p_calls int)
returns int
language sql
security definer
set search_path = public
as $$
  insert into public.enrichment_usage (hour, provider, calls)
  values (p_hour, p_provider, p_calls)
  on conflict (hour, provider) do update set calls = public.enrichment_usage.calls + excluded.calls
  returning calls;
$$;
revoke all on function public.enrichment_bump(text, timestamptz, int) from public, anon, authenticated;
grant execute on function public.enrichment_bump(text, timestamptz, int) to service_role;

notify pgrst, 'reload schema';
