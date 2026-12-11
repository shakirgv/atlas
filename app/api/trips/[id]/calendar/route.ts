import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { buildCalendar, tripEvents } from "@/lib/ics";
import { HOME_CITY } from "@/lib/next-destination";
import { apiError, apiUser } from "@/lib/server/api";
import { loadTripExport } from "@/lib/server/trip-export-data";
import { tzForCoords } from "@/lib/server/tz-lookup";
import { homeOf } from "@/lib/trip-route";

/** "Add to calendar": the trip as an .ics download. */
export async function GET(_req: Request, { params }: RouteContext<"/api/trips/[id]/calendar">) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const id = z.uuid().parse((await params).id);
    const data = await loadTripExport(auth.supabase, id);
    if (!data) return NextResponse.json({ error: tr("errors.notFound") }, { status: 404 });
    const { data: settings } = await auth.supabase.from("settings").select("home_city, home_lat, home_lng, home_timezone").maybeSingle();
    const home = homeOf(settings);
    const events = tripEvents({
      tripTitle: data.trip.title,
      stops: data.stops,
      bookings: data.bookings,
      days: data.days,
      items: data.items,
      home: { name: home.name, tz: settings?.home_timezone || (home.lat != null && home.lng != null ? tzForCoords(home.lat, home.lng) : HOME_CITY.tz) },
    });
    const file = data.trip.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "trip";
    return new NextResponse(buildCalendar(data.trip.title, events), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="trip.ics"; filename*=UTF-8''${encodeURIComponent(file)}.ics`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
