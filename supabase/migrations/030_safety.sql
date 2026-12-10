-- Atlas: SOS page and jet lag planner. Run after 029_recap.sql. Safe to run more than once.
-- Sleep profile, emergency contacts, world clocks and the lost-passport checklist live in settings.prefs
-- (028) and the hotel's local-script address in bookings.details (022): neither needs SQL.
begin;

-- 1. A place's address in the local language and script, with its transliteration, for the taxi card.
alter table public.places
  add column if not exists local_address text check (local_address is null or char_length(local_address) <= 400),
  add column if not exists local_translit text check (local_translit is null or char_length(local_translit) <= 400);

-- 2. Type-specific document fields. Insurance: insurer and 24/7 hotline (the policy number stays in reference_no).
alter table public.documents
  add column if not exists details jsonb not null default '{}'::jsonb;

-- 3. The medical card: free fields I choose to fill in, plus my own or a confirmed translation.
--    The app shows it only while the PIN vault is unlocked, and never sends it to the AI on its own.
create table if not exists public.medical_cards (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  enabled boolean not null default false,
  fields jsonb not null default '[]'::jsonb,
  translation jsonb,
  updated_at timestamptz not null default now()
);
alter table public.medical_cards enable row level security;
drop policy if exists "own rows" on public.medical_cards;
create policy "own rows" on public.medical_cards for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "two-factor when enrolled" on public.medical_cards;
create policy "two-factor when enrolled" on public.medical_cards as restrictive for all to authenticated
  using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));

commit;

notify pgrst, 'reload schema';
