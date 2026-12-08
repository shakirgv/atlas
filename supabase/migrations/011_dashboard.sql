-- Atlas: dashboard additions.
-- Run after 010_language.sql. Safe to run twice.
--
-- Until this runs, the app works as before; only attaching existing photos to a memory and ticking off
-- countdown tasks fail, with a message pointing here.

-- A photo that already belongs to a trip, country, city or place can also be part of one memory.
-- It stays where it is: deleting the memory only drops this link.
alter table public.photos
  add column if not exists memory_id uuid references public.memories on delete set null;

create index if not exists photos_memory_id_idx on public.photos (memory_id) where memory_id is not null;

-- Countdown tasks ticked off for a trip, by the ids in lib/countdown-tasks.ts.
alter table public.trips
  add column if not exists countdown_done text[] not null default '{}';

notify pgrst, 'reload schema';
