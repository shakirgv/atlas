-- Cities section: structured "How do I get here", transfer notes, a city budget cap and local info.
-- Safe to run more than once. Nothing moves and nothing is dropped: the old free text in
-- cities.transport_note stays where it is and is shown as the leg's "Leg notes" field.
begin;

alter table public.cities
  add column if not exists transport_from text,
  add column if not exists transport_to text,
  add column if not exists transport_carrier text,
  add column if not exists transport_number text,
  add column if not exists transport_depart_date date,
  add column if not exists transport_depart_time text,
  add column if not exists transport_arrive_time text,
  add column if not exists transport_price numeric(12, 2),
  add column if not exists transport_booked boolean not null default false,
  add column if not exists transport_booking_id uuid references public.bookings (id) on delete set null,
  -- "Transfer to centre" notes, one per arrival point: [{ "point": "VKO", "note": "Aeroexpress, ~35 min" }]
  add column if not exists transfer_notes jsonb not null default '[]'::jsonb,
  -- Optional spending cap for the city, in the base currency.
  add column if not exists budget_cap numeric(12, 2),
  -- Getting around, neighbourhoods, safety and useful links. Starts empty.
  add column if not exists local_info jsonb not null default '{}'::jsonb;

create index if not exists cities_transport_booking_id_idx on public.cities (transport_booking_id);

notify pgrst, 'reload schema';

commit;
