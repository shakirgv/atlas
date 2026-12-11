import { tr } from "@/lib/i18n";
import type { MetadataRoute } from "next";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_TAGLINE,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F5F2EC",
    theme_color: "#15181E",
    categories: ["travel", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android: Share from TikTok, Instagram, YouTube or Chrome opens "Add inspiration" with the link filled in.
    share_target: { action: "/inspiration", method: "GET", params: { title: "title", text: "text", url: "url" } },
    shortcuts: [
      { name: tr("common.addExpense"), url: "/budget", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: tr("common.itinerary"), url: "/itinerary", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: tr("nav.inspiration"), url: "/inspiration", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
