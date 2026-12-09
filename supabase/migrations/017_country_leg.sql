-- Countries section, phase 3: "How do I get here" becomes structured. Safe to run more than once.
-- Nothing moves and nothing is dropped: the old free text in trip_countries.transport_note stays where
-- it is and is shown as the leg's "Notes" field, so every existing note keeps working.
begin;

alter table public.trip_countries
  add column if not exists transport_from text,
  add column if not exists transport_to text,
  add column if not exists transport_carrier text,
  add column if not exists transport_number text,
  add column if not exists transport_depart_date date,
  add column if not exists transport_depart_time text,
  add column if not exists transport_arrive_time text,
  add column if not exists transport_price numeric(12, 2),
  add column if not exists transport_booked boolean not null default false,
  add column if not exists transport_booking_id uuid references public.bookings (id) on delete set null;

create index if not exists trip_countries_transport_booking_id_idx on public.trip_countries (transport_booking_id);

commit;
