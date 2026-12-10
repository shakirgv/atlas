import type { PlaceCategory } from "@/lib/types";

/** What a visit usually takes, by category. A leaf module, so Settings' prefs can read it without a cycle. */
export const DEFAULT_VISIT_MINUTES: Partial<Record<PlaceCategory, number>> = { museum: 120, sight: 60, food: 60, cafe: 45, nature: 120, shopping: 60, nightlife: 120 };
