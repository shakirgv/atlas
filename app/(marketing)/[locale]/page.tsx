import { notFound } from "next/navigation";

/**
 * Placeholder for the marketing home page. Until it is written, /en, /az, /ru and /tr answer 404,
 * so nothing empty is published or indexed.
 */
export default function MarketingHome() {
  notFound();
}
