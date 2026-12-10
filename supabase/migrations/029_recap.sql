-- Year recap: a memory can be left out of the recap (its quote, mood and photos), whatever else it is.
-- Run after 028_settings.sql. Safe to run more than once. Every existing memory starts included (false).
begin;

alter table public.memories
  add column if not exists exclude_from_recap boolean not null default false;

commit;

notify pgrst, 'reload schema';
