-- Atlas: Language section (shared phrasebook, flashcards, alphabet progress, practice conversations).
-- Run after 009_ai.sql. Safe to run twice.
--
-- Until this runs, the rest of the app works as before; the Language pages say this file still has to run.
--
-- Migration of per-country phrases: before this file, Atlas stored no phrases per country (the
-- Essentials tab had emergency numbers only, and there was no SOS phrase list), so there is nothing to
-- move. From now on every phrase lives once, in public.phrases, under its language code; country
-- Essentials and the SOS list read from it.

-- Languages the user studies. Country links are editable; the defaults come from the country facts.
create table if not exists public.languages (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  code text not null check (code ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  created_at timestamptz not null default now(),
  name text not null,
  script text not null default 'Latin',
  countries text[] not null default '{}',
  voice_uri text,
  -- Per-language study settings; null = use language_settings.
  directions text[],
  typing boolean,
  new_per_day int check (new_per_day is null or new_per_day between 0 and 200),
  goal_minutes int check (goal_minutes is null or goal_minutes between 1 and 240),
  -- I already speak it: no trip goal.
  known boolean not null default false,
  -- { "Ж": { "streak": 2, "mastered": false }, ... }
  alphabet_progress jsonb not null default '{}'::jsonb,
  primary key (user_id, code)
);

create table if not exists public.phrases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  language text not null,
  english text not null check (length(english) between 1 and 500),
  local_text text not null check (length(local_text) between 1 and 500),
  transliteration text,
  category text not null default 'Custom',
  notes text,
  favorite boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'ai', 'migrated')),
  verified boolean not null default false
);
create index if not exists phrases_user_language_idx on public.phrases (user_id, language);
-- Dedupe: one phrase per language + English + local text.
create unique index if not exists phrases_unique_idx on public.phrases (user_id, language, lower(english), local_text);

-- One flashcard per phrase and direction. SM-2 state.
create table if not exists public.srs_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  phrase_id uuid not null references public.phrases on delete cascade,
  language text not null,
  direction text not null check (direction in ('en_local', 'local_en', 'listening')),
  ease numeric(4, 2) not null default 2.5,
  interval_days numeric(8, 3) not null default 0,
  reps int not null default 0,
  lapses int not null default 0,
  due_at timestamptz not null default now(),
  last_review_at timestamptz,
  unique (phrase_id, direction)
);
create index if not exists srs_cards_due_idx on public.srs_cards (user_id, language, due_at);

-- Every review, for streaks, minutes and last-write-wins sync. The id is made on the device.
create table if not exists public.srs_reviews (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id uuid not null references public.srs_cards on delete cascade,
  language text not null,
  rating int not null check (rating between 1 and 4),
  reviewed_at timestamptz not null,
  duration_ms int not null default 0 check (duration_ms >= 0)
);
create index if not exists srs_reviews_user_lang_idx on public.srs_reviews (user_id, language, reviewed_at);

-- One row per user.
create table if not exists public.language_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  updated_at timestamptz not null default now(),
  directions text[] not null default '{en_local,local_en}',
  typing boolean not null default false,
  new_per_day int not null default 10 check (new_per_day between 0 and 200),
  goal_minutes int not null default 5 check (goal_minutes between 1 and 240),
  reminder_on boolean not null default false,
  reminder_time text not null default '20:00' check (reminder_time ~ '^\d{2}:\d{2}$'),
  quiet_start text check (quiet_start is null or quiet_start ~ '^\d{2}:\d{2}$'),
  quiet_end text check (quiet_end is null or quiet_end ~ '^\d{2}:\d{2}$'),
  tts_rate numeric(3, 2) not null default 1 check (tts_rate between 0.6 and 1.2),
  show_translit boolean not null default true
);

alter table public.languages enable row level security;
alter table public.phrases enable row level security;
alter table public.srs_cards enable row level security;
alter table public.srs_reviews enable row level security;
alter table public.language_settings enable row level security;

drop policy if exists "own rows" on public.languages;
drop policy if exists "own rows" on public.phrases;
drop policy if exists "own rows" on public.srs_cards;
drop policy if exists "own rows" on public.srs_reviews;
drop policy if exists "own rows" on public.language_settings;
create policy "own rows" on public.languages for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.phrases for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.srs_cards for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.srs_reviews for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.language_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Conversation practice is stored with the assistant conversations (same retention purge).
alter table public.ai_conversations drop constraint if exists ai_conversations_source_check;
alter table public.ai_conversations add constraint ai_conversations_source_check check (source in ('page', 'panel', 'practice'));
alter table public.ai_conversations add column if not exists meta jsonb;
