-- Memories: type, favourite, private, weather snapshot, cover photo, photo date/place choice,
-- optimised photo sizes, skipped daily prompts and shares of several memories.
-- Run after 024_budget.sql. Safe to run more than once. Nothing is deleted or rewritten:
-- every existing memory and photo keeps its values, and the new columns start empty or false.
begin;

-- ---------------------------------------------------------------------------
-- memories
-- ---------------------------------------------------------------------------
alter table public.memories
  -- null = worked out from the date and the trip dates (before / during / after)
  add column if not exists memory_type text,
  add column if not exists favorite boolean not null default false,
  -- a private memory is never part of any share, even a whole-trip one
  add column if not exists is_private boolean not null default false,
  -- { "code": 71, "tmin": -12.3, "tmax": -6.1, "label": "Snow", "source": "archive" }
  add column if not exists weather jsonb,
  add column if not exists cover_photo_id uuid references public.photos (id) on delete set null;

alter table public.memories drop constraint if exists memories_memory_type_check;
alter table public.memories add constraint memories_memory_type_check
  check (memory_type is null or memory_type in ('before', 'during', 'after'));

create index if not exists memories_cover_photo_id_idx on public.memories (cover_photo_id) where cover_photo_id is not null;
create index if not exists memories_favorite_idx on public.memories (user_id) where favorite;

-- ---------------------------------------------------------------------------
-- photos
-- ---------------------------------------------------------------------------
-- taken_at, lat and lng already hold the EXIF date and GPS. They stay in the database only:
-- the stored files are re-encoded without metadata.
alter table public.photos
  -- show the photo's own EXIF date / place instead of its memory's (set by "Use date" / "Use place")
  add column if not exists use_own_date boolean not null default false,
  add column if not exists use_own_place boolean not null default false,
  -- the 1024 px copy; thumb_path is the 400 px one
  add column if not exists medium_path text,
  -- set once the file is re-encoded at 2560 px WebP without metadata, so the one-off script can resume
  add column if not exists optimized_at timestamptz;

-- ---------------------------------------------------------------------------
-- skipped "How was Day 3?" prompts
-- ---------------------------------------------------------------------------
create table if not exists public.memory_prompt_skips (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, trip_id, date)
);
create index if not exists memory_prompt_skips_trip_id_idx on public.memory_prompt_skips (trip_id);

alter table public.memory_prompt_skips enable row level security;
drop policy if exists "own rows" on public.memory_prompt_skips;
create policy "own rows" on public.memory_prompt_skips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- shares: a link to a chosen set of memories
-- ---------------------------------------------------------------------------
alter table public.shares drop constraint if exists shares_kind_check;
alter table public.shares add constraint shares_kind_check check (kind in ('memory', 'trip', 'recap', 'memories'));

commit;

notify pgrst, 'reload schema';
