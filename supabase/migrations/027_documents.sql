-- Atlas: documents upgrade (warnings, entry tracking, versions, PIN hardening, activity, emergency access).
-- Run after 026_memory_drafts.sql. Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. "Flight" and "Ticket" are one type now: "Ticket / boarding pass" (stored as 'ticket').
--    The app already shows old 'flight' rows as tickets; this makes the stored value match.
-- ---------------------------------------------------------------------------
update public.documents set type = 'ticket' where type = 'flight';

notify pgrst, 'reload schema';
