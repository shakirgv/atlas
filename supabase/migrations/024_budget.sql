-- Budget: scopes, caps, per-day estimates, booking links, "mark as paid", category limits, per-trip wallets.
-- Safe to run more than once. Nothing is deleted: the old "Details" text is copied into the note first,
-- and every wallet keeps its transactions.
begin;

-- ---------------------------------------------------------------------------
-- expenses
-- ---------------------------------------------------------------------------
alter table public.expenses
  -- null = decided from the country and the title; 'country', 'transit' (Getting there & back) or 'trip' (Trip-wide)
  add column if not exists scope text,
  add column if not exists booking_id uuid references public.bookings (id) on delete set null,
  -- a payment made against an estimate that is still partly open (a deposit)
  add column if not exists estimate_id uuid references public.expenses (id) on delete set null,
  -- what the estimate was, in the base currency, before it was marked as paid
  add column if not exists estimate_amount_base numeric(12, 2),
  add column if not exists per_day_rate numeric(12, 2),
  -- null = the days of the city's stay
  add column if not exists per_day_days integer,
  add column if not exists card_label text,
  add column if not exists cancelled_at timestamptz,
  -- set when an automatic change could not be made safely, for me to look at
  add column if not exists review_note text;

alter table public.expenses drop constraint if exists expenses_scope_check;
alter table public.expenses add constraint expenses_scope_check check (scope is null or scope in ('country', 'transit', 'trip'));
alter table public.expenses drop constraint if exists expenses_per_day_days_check;
alter table public.expenses add constraint expenses_per_day_days_check check (per_day_days is null or per_day_days between 1 and 3660);

create index if not exists expenses_estimate_id_idx on public.expenses (estimate_id);
-- One booking has at most one planned expense.
create unique index if not exists expenses_booking_planned_idx on public.expenses (booking_id) where booking_id is not null and kind = 'planned';
create index if not exists expenses_booking_id_idx on public.expenses (booking_id);

-- One "Note" field: the old Details text joins the note on a new line, then the Details field is emptied.
update public.expenses
set title = case when coalesce(trim(title), '') = '' then trim(notes) else title || E'\n' || trim(notes) end,
    notes = null
where coalesce(trim(notes), '') <> '';

-- ---------------------------------------------------------------------------
-- trips: the "Getting there & back" cap and category limits
-- ---------------------------------------------------------------------------
alter table public.trips
  add column if not exists transit_cap numeric(12, 2),
  add column if not exists category_limits jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- settings: the margin added to exchange rates when suggesting how much cash to bring
-- ---------------------------------------------------------------------------
alter table public.settings add column if not exists exchange_margin numeric(5, 2) not null default 3;

-- ---------------------------------------------------------------------------
-- cash wallets belong to a trip and can be archived
-- ---------------------------------------------------------------------------
alter table public.cash_wallets
  add column if not exists trip_id uuid references public.trips (id) on delete cascade,
  add column if not exists archived_at timestamptz;
create index if not exists cash_wallets_trip_id_idx on public.cash_wallets (trip_id);

-- Existing wallets move to the current trip: the one under way today, else the next, else the latest.
update public.cash_wallets w
set trip_id = (
  select t.id from public.trips t
  where t.user_id = w.user_id
  order by
    case
      when t.start_date <= current_date and coalesce(t.end_date, t.start_date) >= current_date then 0
      when t.start_date > current_date then 1
      else 2
    end,
    case when t.start_date > current_date then t.start_date end asc nulls last,
    t.start_date desc nulls last,
    t.created_at desc
  limit 1
)
where w.trip_id is null;

-- One wallet per currency per trip (was: per user).
alter table public.cash_wallets drop constraint if exists cash_wallets_user_id_currency_key;
create unique index if not exists cash_wallets_trip_currency_idx
  on public.cash_wallets (user_id, coalesce(trip_id, '00000000-0000-0000-0000-000000000000'::uuid), currency);

commit;

-- What changed, to check:
select count(*) filter (where notes is null) as expenses_with_one_note, count(*) as expenses from public.expenses;
select currency, trip_id from public.cash_wallets order by created_at;
