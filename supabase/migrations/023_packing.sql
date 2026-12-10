-- Packing: quantities, notes, item states (to buy / ready / packed), bags with weights and a baggage
-- allowance, items linked to a booking or document, return packing, template conditions and per-trip
-- packing preferences. Then a one-time tidy of existing lists.
-- Safe to run more than once. Nothing is dropped and no row is deleted. Until it runs the Packing page keeps
-- working: quantities are read from the names, and only saving the new fields reports that this file still
-- has to be run.
begin;

-- Bags first: items point at them.
create table if not exists public.packing_bags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  trip_id uuid not null references public.trips on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  -- What the bag is for. "wearing" never counts toward a weight limit.
  kind text not null default 'other' check (kind in ('carry_on', 'checked', 'wearing', 'other')),
  -- The flight whose baggage allowance this bag is checked against.
  booking_id uuid references public.bookings (id) on delete set null,
  -- An allowance typed in by hand, in kg. Wins over the flight's.
  limit_kg numeric(5, 1) check (limit_kg is null or limit_kg between 0 and 200),
  order_index int not null default 0
);
create index if not exists packing_bags_user_id_idx on public.packing_bags (user_id);
create index if not exists packing_bags_trip_id_idx on public.packing_bags (trip_id);
create index if not exists packing_bags_booking_id_idx on public.packing_bags (booking_id);
alter table public.packing_bags enable row level security;
drop policy if exists "own rows" on public.packing_bags;
create policy "own rows" on public.packing_bags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.packing_items
  add column if not exists quantity int not null default 1 check (quantity between 1 and 999),
  -- A short second line under the name.
  add column if not exists note text check (note is null or char_length(note) <= 300),
  -- Still to buy. A packed item is never "to buy": packed wins.
  add column if not exists to_buy boolean not null default false,
  add column if not exists bag_id uuid references public.packing_bags (id) on delete set null,
  -- Grams for one piece; the bag total multiplies by quantity.
  add column if not exists weight_g int check (weight_g is null or weight_g between 0 and 100000),
  -- A ticket or confirmation: "have it on your phone or printed".
  add column if not exists booking_id uuid references public.bookings (id) on delete set null,
  add column if not exists document_id uuid references public.documents (id) on delete set null,
  -- Not coming home (used up, given away): left out of return packing.
  add column if not exists leave_behind boolean not null default false,
  -- Return packing has its own ticks, apart from "packed" for the way out.
  add column if not exists return_packed boolean not null default false,
  -- For offline changes: the newest change wins.
  add column if not exists updated_at timestamptz not null default now();

create index if not exists packing_items_bag_id_idx on public.packing_items (bag_id);
create index if not exists packing_items_booking_id_idx on public.packing_items (booking_id);
create index if not exists packing_items_document_id_idx on public.packing_items (document_id);

-- When a template is recommended: { min_below, max_above, min_days, countries: [ISO], statuses: [trip status] }.
alter table public.packing_templates
  add column if not exists conditions jsonb not null default '{}'::jsonb;

-- Per trip: { categories: [{ name, icon }], order: [name], dismissed: [suggestion id] }.
alter table public.trips
  add column if not exists packing_prefs jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- One-time tidy of existing lists
-- ---------------------------------------------------------------------------

-- 1. Quantities written into names: "Wool socks x5", "Socks ×7", "T-shirts (3)", "2x Chargers".
-- The same four patterns as parseQuantity in lib/packing.ts. A letter x needs a space before it ("Box5" stays).
update public.packing_items
set quantity = greatest(1, (regexp_match(label, '^(.*\S)(?:\s+[xX]|\s*×)\s*(\d{1,3})\s*$'))[2]::int),
    label = btrim((regexp_match(label, '^(.*\S)(?:\s+[xX]|\s*×)\s*(\d{1,3})\s*$'))[1])
where quantity = 1 and label ~ '^(.*\S)(?:\s+[xX]|\s*×)\s*(\d{1,3})\s*$';

update public.packing_items
set quantity = greatest(1, (regexp_match(label, '^(.*?)\s+(\d{1,3})\s*[xX×]\s*$'))[2]::int),
    label = btrim((regexp_match(label, '^(.*?)\s+(\d{1,3})\s*[xX×]\s*$'))[1])
where quantity = 1 and label ~ '^(.*?)\s+(\d{1,3})\s*[xX×]\s*$';

update public.packing_items
set quantity = greatest(1, (regexp_match(label, '^(.*\S)\s*\((\d{1,3})\)\s*$'))[2]::int),
    label = btrim((regexp_match(label, '^(.*\S)\s*\((\d{1,3})\)\s*$'))[1])
where quantity = 1 and label ~ '^(.*\S)\s*\((\d{1,3})\)\s*$';

update public.packing_items
set quantity = greatest(1, (regexp_match(label, '^(\d{1,3})\s*[xX×]\s+(.+)$'))[1]::int),
    label = btrim((regexp_match(label, '^(\d{1,3})\s*[xX×]\s+(.+)$'))[2])
where quantity = 1 and label ~ '^(\d{1,3})\s*[xX×]\s+(.+)$';


-- 2. Apps and other things to do before leaving move out of "General" into "Before you go".
create temp table if not exists packing_023_moved (trip text, item text) on commit preserve rows;
with moved as (
  update public.packing_items p
  set category = 'Before you go'
  where p.category = 'General'
    and p.label ~* '\m(apps?|offline|download|downloads|install|vpn|yandex|maps?|translate|translator)\M'
  returning p.trip_id, p.label
)
insert into packing_023_moved (trip, item)
select t.title, m.label from moved m join public.trips t on t.id = m.trip_id;

-- 3. Tickets and confirmations linked to their booking. A train ticket named after the train ("Sapsan e-ticket")
--    goes to the booking with that name; "Hotel bookings printed" goes to the trip's first stay.
update public.packing_items p
set booking_id = (
  select b.id from public.bookings b
  where b.trip_id = p.trip_id and b.status <> 'cancelled'
    and b.type in ('flight', 'train', 'bus', 'ferry')
    and lower(b.title) like '%' || lower(split_part(btrim(p.label), ' ', 1)) || '%'
  order by b.start_at nulls last
  limit 1
)
where p.booking_id is null
  and p.label ~* '\m(e-?tickets?|tickets?|boarding pass(es)?)\M'
  and char_length(split_part(btrim(p.label), ' ', 1)) >= 4
  and lower(split_part(btrim(p.label), ' ', 1)) not in ('print', 'printed', 'tickets', 'ticket', 'e-ticket', 'e-tickets', 'train', 'flight', 'plane', 'boarding');

update public.packing_items p
set booking_id = (
  select b.id from public.bookings b
  where b.trip_id = p.trip_id and b.status <> 'cancelled' and b.type in ('hotel', 'hostel', 'apartment')
  order by b.start_at nulls last
  limit 1
)
where p.booking_id is null
  and p.label ~* '\m(hotel|hostel|apartment|accommodation|stay)\M'
  and p.label ~* '\m(bookings?|confirmations?|reservations?|vouchers?)\M';

-- 4. The three usual bags for every trip that has a list. The checked bag goes against the trip's first flight.
insert into public.packing_bags (user_id, trip_id, name, kind, order_index, booking_id)
select t.user_id, t.id, b.name, b.kind, b.ord,
  case when b.kind = 'checked' then (
    select bk.id from public.bookings bk
    where bk.trip_id = t.id and bk.type = 'flight' and bk.status <> 'cancelled'
    order by bk.start_at nulls last limit 1
  ) end
from public.trips t
cross join (values ('Carry-on', 'carry_on', 0), ('Checked', 'checked', 1), ('Wearing', 'wearing', 2)) as b (name, kind, ord)
where exists (select 1 from public.packing_items p where p.trip_id = t.id)
  and not exists (select 1 from public.packing_bags x where x.trip_id = t.id);

commit;

-- What step 2 moved, to check by eye. Empty when nothing matched (or on a second run).
select trip, item as moved_to_before_you_go from packing_023_moved order by trip, item;
