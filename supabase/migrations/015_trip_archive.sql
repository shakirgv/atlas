-- Archived trips are kept, and listed apart at the bottom of the Trips page.
alter table public.trips add column if not exists archived_at timestamptz;
