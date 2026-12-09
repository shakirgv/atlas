-- Countries phase 4: the Essentials "Payments" card. Safe to run more than once.
-- Only new, empty columns are added: no existing notes, embassy data or "How do I get here" text is touched.
begin;

alter table public.country_info_overrides
  add column if not exists payments_cards text,
  add column if not exists payments_networks text,
  add column if not exists payments_cash text,
  add column if not exists payments_atm text,
  add column if not exists payments_cash_currency text;

commit;
