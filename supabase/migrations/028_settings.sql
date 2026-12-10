-- Atlas: Settings reorganisation (preferences, recovery codes, sessions, activity, enrichment ignore,
-- duplicate finder, storage usage, backups). Run after 027_documents.sql. Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. Preferences: units & formats, planning defaults, notifications, quiet hours, backup reminder.
--    One JSON object so a new preference never needs another SQL step. Unknown keys are ignored.
-- ---------------------------------------------------------------------------
alter table public.settings
  add column if not exists prefs jsonb not null default '{}'::jsonb,
  add column if not exists last_backup_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Authenticator recovery codes. Only hashes are stored. The authenticator's key is kept encrypted
--    with a key that only the app's server holds, so a recovery code can finish a sign-in without the
--    phone. Nobody signed in can read these tables: only the app's server (service role) uses them.
-- ---------------------------------------------------------------------------
create table if not exists public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  code_hash text not null check (length(code_hash) = 64),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mfa_recovery_codes_user_idx on public.mfa_recovery_codes (user_id);
alter table public.mfa_recovery_codes enable row level security;

create table if not exists public.mfa_recovery_secrets (
  user_id uuid primary key references auth.users on delete cascade,
  factor_id uuid not null,
  secret_enc text not null,
  created_at timestamptz not null default now()
);
alter table public.mfa_recovery_secrets enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Sessions. A signed-out session loses database access at once, not when its token expires:
--    the two-factor check every table already uses now also asks that the session still exists.
-- ---------------------------------------------------------------------------
create or replace function public.atlas_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
  ) and (
    auth.jwt() ->> 'session_id' is null
    or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid)
  );
$$;
revoke all on function public.atlas_mfa_ok() from public, anon;
grant execute on function public.atlas_mfa_ok() to authenticated;

-- Where a session signed in from: the country only (never the address), and whether the device was new.
create table if not exists public.session_meta (
  session_id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  new_device boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists session_meta_user_idx on public.session_meta (user_id);
alter table public.session_meta enable row level security;
drop policy if exists "own rows" on public.session_meta;
create policy "own rows" on public.session_meta for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.atlas_sessions()
returns table (id uuid, created_at timestamptz, last_active_at timestamptz, user_agent text, current boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.created_at, coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at), s.user_agent,
         s.id::text = auth.jwt() ->> 'session_id'
  from auth.sessions s
  where s.user_id = auth.uid() and public.atlas_mfa_ok()
  order by coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at) desc;
$$;

-- Ends one of my sessions (not this one: Sign out does that). Its refresh token stops working too.
create or replace function public.atlas_session_end(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.atlas_mfa_ok() then
    raise exception 'two-factor verification required';
  end if;
  if p_id::text = auth.jwt() ->> 'session_id' then
    raise exception 'use Sign out for this device';
  end if;
  delete from auth.sessions where id = p_id and user_id = auth.uid();
end;
$$;

revoke all on function public.atlas_sessions() from public, anon;
revoke all on function public.atlas_session_end(uuid) from public, anon;
grant execute on function public.atlas_sessions() to authenticated;
grant execute on function public.atlas_session_end(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Activity: sign-ins, PIN failures, share links, imports and exports, cleanups, sample data.
--    Never holds content or IP addresses: an action, a short label and a time. Kept 12 months.
--    Document events stay in document_events and are shown together with these.
-- ---------------------------------------------------------------------------
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category text not null check (category in ('sign_in', 'security', 'share', 'data', 'cleanup', 'sample')),
  action text not null check (length(action) <= 60),
  detail text check (detail is null or length(detail) <= 200),
  new_device boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists activity_events_user_idx on public.activity_events (user_id, created_at desc);
alter table public.activity_events enable row level security;
drop policy if exists "own rows read" on public.activity_events;
create policy "own rows read" on public.activity_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own rows add" on public.activity_events;
create policy "own rows add" on public.activity_events for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "own old rows prune" on public.activity_events;
create policy "own old rows prune" on public.activity_events for delete to authenticated
  using (user_id = (select auth.uid()) and created_at < now() - interval '12 months');
drop policy if exists "two-factor when enrolled" on public.activity_events;
create policy "two-factor when enrolled" on public.activity_events as restrictive for all to authenticated
  using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));

-- ---------------------------------------------------------------------------
-- 5. Background enrichment: "Ignore" an item that can't be fixed (Bouvet Island has no photos).
--    'ignored' is final: the job never picks it again and it leaves "Needs a manual fix".
-- ---------------------------------------------------------------------------
alter table public.places drop constraint if exists places_geocode_status_check;
alter table public.places add constraint places_geocode_status_check check (geocode_status in ('found', 'not_found', 'error', 'ignored'));
alter table public.places drop constraint if exists places_cover_status_check;
alter table public.places add constraint places_cover_status_check check (cover_status in ('found', 'not_found', 'error', 'ignored'));
alter table public.cities drop constraint if exists cities_cover_status_check;
alter table public.cities add constraint cities_cover_status_check check (cover_status in ('found', 'not_found', 'error', 'ignored'));
alter table public.trip_countries drop constraint if exists trip_countries_cover_status_check;
alter table public.trip_countries add constraint trip_countries_cover_status_check check (cover_status in ('found', 'not_found', 'error', 'ignored'));

-- ---------------------------------------------------------------------------
-- 6. Duplicate finder: pairs marked "Not a duplicate" are never suggested again.
-- ---------------------------------------------------------------------------
create table if not exists public.duplicate_dismissals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('trip', 'country', 'city', 'place', 'booking', 'expense')),
  pair_key text not null check (length(pair_key) <= 80),
  created_at timestamptz not null default now(),
  unique (user_id, kind, pair_key)
);
alter table public.duplicate_dismissals enable row level security;
drop policy if exists "own rows" on public.duplicate_dismissals;
create policy "own rows" on public.duplicate_dismissals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "two-factor when enrolled" on public.duplicate_dismissals;
create policy "two-factor when enrolled" on public.duplicate_dismissals as restrictive for all to authenticated
  using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));

-- ---------------------------------------------------------------------------
-- 7. Storage: the size of each of my files, for Settings → Storage.
-- ---------------------------------------------------------------------------
create or replace function public.atlas_storage_files()
returns table (bucket text, name text, size bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name, coalesce((o.metadata ->> 'size')::bigint, 0), o.created_at
  from storage.objects o
  where o.bucket_id in ('photos', 'documents')
    and (storage.foldername(o.name))[1] = auth.uid()::text
    and public.atlas_mfa_ok();
$$;
revoke all on function public.atlas_storage_files() from public, anon;
grant execute on function public.atlas_storage_files() to authenticated;
