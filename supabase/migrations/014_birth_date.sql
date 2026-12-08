-- Atlas: birth date in Settings → Home (for the "Birthday trip" achievement on Travel Stats).
-- Run after 013_trip_travellers.sql. Safe to run twice. Adds one nullable column; existing settings keep null
-- ("not set"), and nothing else changes. Only the month and day are used.

alter table public.settings
  add column if not exists birth_date date;
