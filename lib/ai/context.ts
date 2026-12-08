/** What the assistant knows about the page it was opened from. Shared by client and server. */
import { z } from "zod";

export const pageContextSchema = z.object({
  route: z.string().max(300),
  tripId: z.uuid().nullish(),
  tripCountryId: z.uuid().nullish(),
  dayId: z.uuid().nullish(),
  cityId: z.uuid().nullish(),
  placeId: z.uuid().nullish(),
  bookingId: z.uuid().nullish(),
  expenseId: z.uuid().nullish(),
  label: z.string().max(120).nullish(),
});
export type PageContext = z.infer<typeof pageContextSchema>;

/** Browser time zone and language are sent along so "today" is right where I am. */
export const clientInfoSchema = z.object({
  timeZone: z.string().max(64).nullish(),
  now: z.string().max(40).nullish(),
});
export type ClientInfo = z.infer<typeof clientInfoSchema>;
