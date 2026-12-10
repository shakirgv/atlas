-- Atlas: the flight log (Bookings → Flights). Run after 031_inspiration_events.sql. Safe to run more than once;
-- nothing is dropped. Until it runs, the Flights tab shows "One more SQL step" and the rest of the app keeps working.
begin;

-- One row per flight. A flight booking has exactly one row, matched by booking_id (unique): saving the booking
-- updates it, deleting the booking deletes it. Rows without a booking are flights I added by hand or imported.
create table if not exists public.flights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  booking_id uuid unique references public.bookings on delete cascade,
  trip_id uuid references public.trips on delete set null,
  source text not null default 'manual' check (source in ('booking', 'manual', 'import')),
  -- The local departure date.
  date date not null,
  airline_code text check (airline_code is null or char_length(airline_code) <= 3),
  airline_name text check (airline_name is null or char_length(airline_name) <= 120),
  flight_number text check (flight_number is null or char_length(flight_number) <= 12),
  from_code text check (from_code is null or char_length(from_code) <= 4),
  from_name text check (from_name is null or char_length(from_name) <= 200),
  from_city text check (from_city is null or char_length(from_city) <= 120),
  from_country char(2),
  from_lat double precision,
  from_lng double precision,
  from_tz text check (from_tz is null or char_length(from_tz) <= 64),
  to_code text check (to_code is null or char_length(to_code) <= 4),
  to_name text check (to_name is null or char_length(to_name) <= 200),
  to_city text check (to_city is null or char_length(to_city) <= 120),
  to_country char(2),
  to_lat double precision,
  to_lng double precision,
  to_tz text check (to_tz is null or char_length(to_tz) <= 64),
  -- Scheduled times as local wall-clock times ("2027-02-14T08:05"), each in its own airport's zone.
  dep_local text check (dep_local is null or dep_local ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  arr_local text check (arr_local is null or arr_local ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  aircraft text check (aircraft is null or char_length(aircraft) <= 60),
  seat text check (seat is null or char_length(seat) <= 12),
  seat_position text check (seat_position is null or seat_position in ('window', 'middle', 'aisle')),
  cabin text check (cabin is null or cabin in ('economy', 'premium', 'business', 'first')),
  reason text check (reason is null or reason in ('leisure', 'study', 'work', 'other')),
  notes text check (notes is null or char_length(notes) <= 2000),
  status text not null default 'upcoming' check (status in ('upcoming', 'completed', 'cancelled'))
);
create index if not exists flights_user_id_idx on public.flights (user_id);
create index if not exists flights_trip_id_idx on public.flights (trip_id);
create index if not exists flights_date_idx on public.flights (user_id, date);

-- ---------------------------------------------------------------------------
-- Row level security: own rows only, and two-factor when enrolled (as every other table)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['flights'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists "two-factor when enrolled" on public.%I', t);
    execute format('create policy "two-factor when enrolled" on public.%I as restrictive for all to authenticated using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()))', t);
  end loop;
end $$;

commit;
