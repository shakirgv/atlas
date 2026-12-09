-- Places section: automatic status, visit duration, tickets, must-see, import source.
-- Safe to run more than once. Nothing is dropped. Until it runs the app keeps working: status is kept
-- in step by the app itself, and only saving the new fields (duration, tickets, must-see, source,
-- a booking linked to a place) reports that this file still has to be run.
begin;

alter table public.places
  add column if not exists must_see boolean not null default false,
  add column if not exists visit_minutes int check (visit_minutes is null or visit_minutes between 5 and 1440),
  add column if not exists ticket_needed boolean not null default false,
  add column if not exists ticket_price numeric(10, 2),
  add column if not exists ticket_booked boolean not null default false,
  add column if not exists ticket_url text,
  add column if not exists ticket_booking_id uuid references public.bookings (id) on delete set null,
  add column if not exists phone text,
  -- Where the place came from, e.g. 'Imported from Google Maps'.
  add column if not exists source text;

create index if not exists places_ticket_booking_id_idx on public.places (ticket_booking_id);

-- How long a stop takes, so a day can show its planned hours.
alter table public.itinerary_items
  add column if not exists duration_minutes int check (duration_minutes is null or duration_minutes between 5 and 1440);

-- A booking made for a place (a ticket) and the day it is for.
alter table public.bookings
  add column if not exists place_id uuid references public.places (id) on delete set null,
  add column if not exists day_id uuid references public.itinerary_days (id) on delete set null;

create index if not exists bookings_place_id_idx on public.bookings (place_id);
create index if not exists bookings_day_id_idx on public.bookings (day_id);

-- Status follows the itinerary: on a day = planned, on no day = want. Visited is never touched.
create or replace function public.sync_place_status(p_place_id uuid) returns void
language plpgsql as $$
begin
  if p_place_id is null then return; end if;
  if exists (select 1 from public.itinerary_items where place_id = p_place_id) then
    update public.places set status = 'planned' where id = p_place_id and status = 'want';
  else
    update public.places set status = 'want' where id = p_place_id and status = 'planned';
  end if;
end $$;

create or replace function public.itinerary_items_sync_place() returns trigger
language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.sync_place_status(old.place_id); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.sync_place_status(new.place_id); end if;
  return null;
end $$;

drop trigger if exists itinerary_items_sync_place on public.itinerary_items;
create trigger itinerary_items_sync_place
  after insert or delete or update of place_id on public.itinerary_items
  for each row execute function public.itinerary_items_sync_place();

-- One-off: recompute every existing place from its itinerary links. Visited stays as it is.
update public.places p set status = 'planned'
  where p.status = 'want' and exists (select 1 from public.itinerary_items i where i.place_id = p.id);
update public.places p set status = 'want'
  where p.status = 'planned' and not exists (select 1 from public.itinerary_items i where i.place_id = p.id);

notify pgrst, 'reload schema';

commit;
