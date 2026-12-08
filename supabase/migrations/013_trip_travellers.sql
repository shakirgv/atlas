-- Atlas: how many people travel on a trip (for the "Solo traveller" badge on Travel Stats).
-- Run after 012_dream_trips.sql. Safe to run twice. Adds one nullable column; existing trips keep null
-- ("not set"), and nothing else changes.

alter table public.trips
  add column if not exists travellers smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'trips_travellers_check') then
    alter table public.trips add constraint trips_travellers_check check (travellers is null or travellers between 1 and 99);
  end if;
end $$;
