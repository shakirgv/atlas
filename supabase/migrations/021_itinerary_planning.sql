-- Itinerary planner: stops linked to bookings, a custom type, fixed times, travel overrides,
-- travel days shared by two cities, and days that re-time themselves.
-- Safe to run more than once. Nothing is dropped and no row is deleted. Until it runs the planner keeps
-- working: bookings and stops are still matched on the fly, and only saving the new fields reports that
-- this file still has to be run.
begin;

alter table public.itinerary_items
  -- The booking this stop describes (a flight, a hotel check-in). One row is shown for both.
  add column if not exists booking_id uuid references public.bookings (id) on delete set null,
  -- Keep the stop's own time even though its booking says another.
  add column if not exists keep_time boolean not null default false,
  -- A type the user picked by hand (one of the item kinds), instead of the one the linked place gives.
  add column if not exists kind text check (kind is null or kind in
    ('flight', 'train', 'bus', 'ferry', 'car', 'walk', 'checkin', 'checkout', 'sight', 'museum', 'food', 'cafe',
     'nightlife', 'activity', 'shopping', 'nature', 'free', 'other')),
  -- Optimize order leaves a stop with a fixed time where it is.
  add column if not exists fixed_time boolean not null default false,
  -- How to get to this stop from the one before, when the routed estimate is not what I'll do.
  add column if not exists travel_mode text check (travel_mode is null or travel_mode in ('walk', 'metro', 'taxi', 'bus')),
  add column if not exists travel_minutes int check (travel_minutes is null or travel_minutes between 0 and 1440);

create index if not exists itinerary_items_booking_id_idx on public.itinerary_items (booking_id);

alter table public.itinerary_days
  -- A travel day that belongs to both cities of the move.
  add column if not exists both_cities boolean not null default false,
  -- Moving a stop re-times the day from its first stop.
  add column if not exists auto_time boolean not null default false;

-- A stop linked to a place takes its coarse type from the place, when the stop still has the generic default.
update public.itinerary_items i
set type = case p.category
    when 'food' then 'food'
    when 'cafe' then 'food'
    when 'stay' then 'stay'
    when 'transport' then 'transport'
    else 'activity'
  end
from public.places p
where i.place_id = p.id
  and i.kind is null
  and i.type in ('activity', 'transport')
  and i.type <> case p.category
    when 'food' then 'food'
    when 'cafe' then 'food'
    when 'stay' then 'stay'
    when 'transport' then 'transport'
    else 'activity'
  end;

notify pgrst, 'reload schema';

commit;
