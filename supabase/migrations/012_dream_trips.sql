-- Atlas: dream trips on the map.
-- Run after 011_dashboard.sql. Safe to run twice. Changes no tables.
--
-- A dream trip (someday, not really planned) is a trip with status 'dreaming', a status the trips table
-- already allows. The app now paints a dream trip's countries as "Dream" on the maps, hidden by default,
-- instead of "Planned", and leaves them out of the "All time" totals.
--
-- This marks the "World Tour 2037" trip as a dream, if a trip with exactly that name exists and is still
-- only being planned. Any other trip can be switched in the app: Trips, open the trip, Edit trip, "Dream trip".

update public.trips
set status = 'dreaming'
where lower(btrim(title)) = 'world tour 2037'
  and status = 'planning';
