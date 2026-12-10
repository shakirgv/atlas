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

notify pgrst, 'reload schema';
