-- Countries section, phase 1. Safe to run more than once.
begin;

-- 1. Embassy contacts get their own fields. An email typed into "Phone" moves to "Email".
alter table public.country_info_overrides
  add column if not exists embassy_email text,
  add column if not exists embassy_emergency_phone text;

update public.country_info_overrides
set embassy_email = trim(embassy_phone), embassy_phone = null
where embassy_email is null
  and embassy_phone ~* '^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$';

-- 2. One notes place: the Essentials "My notes" text joins each stop's country notes,
--    after a divider when both have text, and is then cleared.
update public.trip_countries tc
set notes = case
  when coalesce(trim(tc.notes), '') = '' then o.notes
  when position(trim(o.notes) in tc.notes) > 0 then tc.notes
  else tc.notes || E'\n\n---\n\n' || o.notes
end
from public.country_info_overrides o
where o.user_id = tc.user_id
  and upper(o.country_code) = upper(trim(tc.country_code))
  and coalesce(trim(o.notes), '') <> '';

-- Only where the text now lives on a stop; a country in no trip keeps its notes here.
update public.country_info_overrides o set notes = null
where o.notes is not null
  and exists (
    select 1 from public.trip_countries tc
    where tc.user_id = o.user_id and upper(trim(tc.country_code)) = upper(o.country_code)
  );

commit;
