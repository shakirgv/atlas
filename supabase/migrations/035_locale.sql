-- Interface language: the locale the app, emails and exports use for this account ("en", "az", "ru", "tr").
-- Null means "not chosen yet": the app then follows the NEXT_LOCALE cookie and the browser's language.
-- Run after 034_food.sql. Safe to run more than once. The check allows any BCP 47 language tag, so adding
-- a locale later needs no SQL.
begin;

alter table public.settings
  add column if not exists locale text
  check (locale is null or locale ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$');

commit;

notify pgrst, 'reload schema';
