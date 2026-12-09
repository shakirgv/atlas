-- Bookings: time zones per endpoint, payment status, free cancellation, type-specific details,
-- notes, and attachments (several documents per booking).
-- Safe to run more than once. Nothing is dropped and no row is deleted. Until it runs the Bookings page
-- keeps working: zones are guessed on the fly, and only saving the new fields reports that this file still
-- has to be run.
begin;

alter table public.bookings
  -- IANA zone of the departure / arrival endpoint (a stay uses the property's zone for both).
  -- start_at and end_at stay local wall-clock times; these say where that wall clock is.
  add column if not exists start_tz text,
  add column if not exists end_tz text,
  -- The zones were filled in by this migration, not chosen: shown as "zone guessed" until the booking is saved.
  add column if not exists tz_guessed boolean not null default false,
  -- Where a journey leaves from (the city), next to city_id, which is where it arrives.
  add column if not exists from_city text,
  add column if not exists amount_paid numeric(12, 2),
  add column if not exists payment_due date,
  -- Local wall time in the property's / departure endpoint's zone, like start_at.
  add column if not exists free_cancel_until timestamptz,
  add column if not exists notes text,
  -- Fields that belong to one type: carrier, flight number, terminals, seat, room type, endpoints with codes,
  -- coordinates and zones, and the like. See lib/booking-model.ts.
  add column if not exists details jsonb not null default '{}'::jsonb;

-- Payment status, separate from the booking status. Added once: a second run keeps what was saved since.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'bookings' and column_name = 'payment_status'
  ) then
    alter table public.bookings
      add column payment_status text not null default 'not_paid'
        check (payment_status in ('not_paid', 'deposit', 'paid', 'pay_at_property'));
    -- A confirmed ticket or tour was paid when it was booked; a stay often isn't, so it starts as not paid.
    -- Pending and cancelled bookings (with a cost or not) start as not paid.
    update public.bookings
    set payment_status = 'paid'
    where status = 'booked' and type not in ('hotel', 'hostel', 'apartment');
  end if;
end $$;

-- Guess the zones of existing bookings once: the linked city's zone for where it arrives (or the stay),
-- a city of the same trip named in "from" for where a journey leaves, else the home zone when "from"
-- names home. Bookings whose ends stay unknown get them from the airport code when the page loads.
update public.bookings b
set end_tz = c.timezone, tz_guessed = true
from public.cities c
where b.city_id = c.id and b.end_tz is null and c.timezone is not null;

update public.bookings b
set start_tz = b.end_tz
where b.start_tz is null and b.end_tz is not null and b.type in ('hotel', 'hostel', 'apartment', 'tour', 'other');

update public.bookings b
set start_tz = c.timezone, tz_guessed = true
from public.cities c
join public.trip_countries tc on tc.id = c.trip_country_id
where b.start_tz is null
  and b.type in ('flight', 'train', 'bus', 'ferry', 'car')
  and tc.trip_id = b.trip_id
  and c.timezone is not null
  and b.from_label is not null
  and lower(b.from_label) like '%' || lower(c.name) || '%';

update public.bookings b
set start_tz = s.home_timezone, tz_guessed = true
from public.settings s
where b.start_tz is null
  and s.user_id = b.user_id
  and s.home_timezone is not null
  and s.home_city is not null
  and b.from_label is not null
  and lower(b.from_label) like '%' || lower(s.home_city) || '%';

update public.bookings set tz_guessed = true
where (start_tz is null or end_tz is null) and (start_at is not null or end_at is not null);

-- Attachments: a booking can hold several documents, and a document can belong to several bookings
-- (one e-ticket for the way there and back).
create table if not exists public.booking_documents (
  booking_id uuid not null references public.bookings on delete cascade,
  document_id uuid not null references public.documents on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (booking_id, document_id)
);
create index if not exists booking_documents_document_id_idx on public.booking_documents (document_id);
create index if not exists booking_documents_user_id_idx on public.booking_documents (user_id);

alter table public.booking_documents enable row level security;
drop policy if exists "own rows" on public.booking_documents;
create policy "own rows" on public.booking_documents for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The one linked document of before becomes the first attachment. bookings.document_id stays, so older
-- code that reads it keeps working.
insert into public.booking_documents (booking_id, document_id, user_id)
select id, document_id, user_id from public.bookings where document_id is not null
on conflict do nothing;

notify pgrst, 'reload schema';

commit;
