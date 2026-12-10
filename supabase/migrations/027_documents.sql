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

notify pgrst, 'reload schema';
