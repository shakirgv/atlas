-- Atlas: documents upgrade (warnings, entry tracking, versions, PIN hardening, activity, emergency access).
-- Run after 026_memory_drafts.sql. Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. "Flight" and "Ticket" are one type now: "Ticket / boarding pass" (stored as 'ticket').
--    The app already shows old 'flight' rows as tickets; this makes the stored value match.
-- ---------------------------------------------------------------------------
update public.documents set type = 'ticket' where type = 'flight';

-- ---------------------------------------------------------------------------
-- 2. Visa application tracking, and drafts copied from an unverified suggestion.
--    draft_source = 'suggestion' means the requirement came from the bundled dataset and has not been
--    checked against an official source yet: it can't be Ready, and "Mark as verified" clears it only
--    once an official source link is saved.
-- ---------------------------------------------------------------------------
alter table public.entry_requirements
  add column if not exists processing_days int check (processing_days is null or processing_days between 1 and 365),
  add column if not exists application_ref text check (application_ref is null or length(application_ref) <= 120),
  add column if not exists expense_id uuid references public.expenses on delete set null,
  add column if not exists draft_source text check (draft_source is null or draft_source = 'suggestion');
create index if not exists entry_requirements_expense_id_idx on public.entry_requirements (expense_id);

-- Unverified visa suggestions (hints only) can be turned off in Settings.
alter table public.settings add column if not exists visa_suggestions boolean not null default true;

-- ---------------------------------------------------------------------------
-- 3. More document types, versions (replace / renew) and the page count of a file.
--    A replaced document is archived and points at the version that replaced it.
-- ---------------------------------------------------------------------------
alter table public.documents
  add column if not exists archived_at timestamptz,
  add column if not exists replaced_by uuid references public.documents on delete set null,
  add column if not exists page_count int check (page_count is null or page_count between 1 and 10000);
create index if not exists documents_replaced_by_idx on public.documents (replaced_by);

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.documents'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%(type = any%'
  loop
    execute format('alter table public.documents drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.documents add constraint documents_type_check check (type in (
  'passport', 'id', 'visa', 'ticket', 'accommodation', 'insurance', 'vaccination',
  'driving_licence', 'residence_permit', 'student_id', 'bank_statement', 'invitation_letter', 'admission_letter', 'other'
));

-- ---------------------------------------------------------------------------
-- 4. PIN hardening. Each 5 wrong PINs lock the vault for longer: 5 minutes, then 15, then an hour.
--    A correct PIN, or a new PIN set with the account password ("Forgot PIN"), starts over.
--    Auto-lock can now be 1, 5, 15 or 60 minutes (30 stays valid for rows that already have it).
-- ---------------------------------------------------------------------------
alter table public.vault_secrets add column if not exists pin_lockouts int not null default 0;

alter table public.settings drop constraint if exists settings_lock_timeout_check;
alter table public.settings add constraint settings_lock_timeout_check check (lock_timeout_minutes in (1, 5, 15, 30, 60));

create or replace function public.atlas_pin_check(p_hash text, p_token_hash text)
returns table (ok boolean, locked_until timestamptz, attempts_left int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vault_secrets%rowtype;
  failed int;
  until timestamptz;
begin
  if auth.uid() is null or not public.atlas_mfa_ok() then
    raise exception 'two-factor verification required';
  end if;
  select * into v from public.vault_secrets s where s.user_id = auth.uid() for update;
  if not found or v.pin_hash is null then
    raise exception 'no PIN set';
  end if;
  if v.pin_locked_until > now() then
    return query select false, v.pin_locked_until, 0;
    return;
  end if;
  if v.pin_hash = p_hash then
    update public.vault_secrets s
    set pin_failed_attempts = 0,
        pin_locked_until = null,
        pin_lockouts = 0,
        unlock_token_hash = p_token_hash,
        unlock_until = now() + make_interval(mins => coalesce((select st.lock_timeout_minutes from public.settings st where st.user_id = auth.uid()), 5))
    where s.user_id = auth.uid();
    return query select true, null::timestamptz, 5;
    return;
  end if;
  failed := v.pin_failed_attempts + 1;
  if failed >= 5 then
    until := now() + case coalesce(v.pin_lockouts, 0) when 0 then interval '5 minutes' when 1 then interval '15 minutes' else interval '1 hour' end;
    update public.vault_secrets s
    set pin_failed_attempts = 0, pin_locked_until = until, pin_lockouts = coalesce(v.pin_lockouts, 0) + 1,
        unlock_token_hash = null, unlock_until = null
    where s.user_id = auth.uid();
    return query select false, until, 0;
    return;
  end if;
  update public.vault_secrets s set pin_failed_attempts = failed, pin_locked_until = null where s.user_id = auth.uid();
  return query select false, null::timestamptz, 5 - failed;
end;
$$;

create or replace function public.atlas_pin_set(p_hash text, p_salt text, p_length int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (
    select 1
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as method
    where method ->> 'method' = 'password'
      and (method ->> 'timestamp')::bigint > extract(epoch from now()) - 120
  ) then
    raise exception 'confirm your password first';
  end if;
  if p_hash is not null and (p_salt is null or p_length not between 4 and 8) then
    raise exception 'invalid PIN';
  end if;
  insert into public.vault_secrets (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.vault_secrets
  set pin_hash = p_hash,
      pin_salt = p_salt,
      pin_length = p_length,
      pin_failed_attempts = 0,
      pin_locked_until = null,
      pin_lockouts = 0,
      unlock_token_hash = null,
      unlock_until = null
  where user_id = auth.uid();
end;
$$;

revoke all on function public.atlas_pin_check(text, text) from public, anon;
revoke all on function public.atlas_pin_set(text, text, int) from public, anon;
grant execute on function public.atlas_pin_check(text, text) to authenticated;
grant execute on function public.atlas_pin_set(text, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Activity log per document: who opened, downloaded, shared or changed it, kept 12 months.
--    Never holds document contents or numbers: only the action, the title and a short note such as
--    a watermark purpose. Rows can't be edited; only those older than 12 months can be deleted.
-- ---------------------------------------------------------------------------
create table if not exists public.document_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  document_id uuid references public.documents on delete set null,
  document_title text check (document_title is null or length(document_title) <= 200),
  action text not null check (action in (
    'uploaded', 'edited', 'replaced', 'deleted', 'viewed', 'downloaded', 'watermarked',
    'offline_saved', 'emergency_created', 'emergency_opened', 'emergency_revoked'
  )),
  detail text check (detail is null or length(detail) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists document_events_user_idx on public.document_events (user_id, created_at desc);
create index if not exists document_events_document_idx on public.document_events (document_id, created_at desc);

alter table public.document_events enable row level security;
drop policy if exists "own rows read" on public.document_events;
create policy "own rows read" on public.document_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own rows add" on public.document_events;
create policy "own rows add" on public.document_events for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "own old rows prune" on public.document_events;
create policy "own old rows prune" on public.document_events for delete to authenticated
  using (user_id = (select auth.uid()) and created_at < now() - interval '12 months');
drop policy if exists "two-factor when enrolled" on public.document_events;
create policy "two-factor when enrolled" on public.document_events as restrictive for all to authenticated
  using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));

-- ---------------------------------------------------------------------------
-- 6. Emergency access links: chosen documents for someone else, for at most 7 days, behind a
--    separate 6-digit code. Only hashes of the link token, the code and the visitor's session are
--    stored. Visitors never touch these tables: the app's server checks every request (expiry,
--    revocation, wrong-code lockout) and serves watermarked copies only.
-- ---------------------------------------------------------------------------
create table if not exists public.emergency_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  code_hash text not null,
  code_salt text not null,
  document_ids uuid[] not null check (cardinality(document_ids) between 1 and 20),
  label text check (label is null or length(label) <= 80),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  access_count int not null default 0,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  session_hash text,
  session_until timestamptz,
  last_access_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '7 days 1 hour')
);
create index if not exists emergency_links_user_idx on public.emergency_links (user_id, created_at desc);

alter table public.emergency_links enable row level security;
drop policy if exists "own rows" on public.emergency_links;
create policy "own rows" on public.emergency_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "two-factor when enrolled" on public.emergency_links;
create policy "two-factor when enrolled" on public.emergency_links as restrictive for all to authenticated
  using ((select public.atlas_mfa_ok())) with check ((select public.atlas_mfa_ok()));


-- Claims one code try for a link, atomically, before the code is compared: so parallel requests can't
-- get more guesses than allowed. Every 5th try pauses the link for 15 minutes; the 20th revokes it.
-- A right code gives its try back. Only the app's server (service role) may call these.
create or replace function public.atlas_emergency_claim(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  update public.emergency_links l
  set failed_attempts = l.failed_attempts + 1,
      locked_until = case when (l.failed_attempts + 1) % 5 = 0 then now() + interval '15 minutes' else l.locked_until end,
      revoked_at = case when l.failed_attempts + 1 >= 20 then now() else l.revoked_at end,
      session_hash = case when l.failed_attempts + 1 >= 20 then null else l.session_hash end
  where l.id = p_id
    and l.revoked_at is null
    and l.expires_at > now()
    and (l.locked_until is null or l.locked_until <= now())
  returning l.failed_attempts into n;
  return n is not null;
end;
$$;

create or replace function public.atlas_emergency_success(p_id uuid, p_session_hash text, p_minutes int)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.emergency_links l
  set failed_attempts = greatest(l.failed_attempts - 1, 0),
      locked_until = null,
      session_hash = p_session_hash,
      session_until = now() + make_interval(mins => p_minutes),
      access_count = l.access_count + 1,
      last_access_at = now()
  where l.id = p_id and l.revoked_at is null;
$$;

revoke all on function public.atlas_emergency_claim(uuid) from public, anon, authenticated;
revoke all on function public.atlas_emergency_success(uuid, text, int) from public, anon, authenticated;
grant execute on function public.atlas_emergency_claim(uuid) to service_role;
grant execute on function public.atlas_emergency_success(uuid, text, int) to service_role;

notify pgrst, 'reload schema';
