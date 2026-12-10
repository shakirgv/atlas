import type { Metadata } from "next";
import { APP_NAME } from "@/lib/config";
import { OfflineViewer } from "@/components/documents/offline-viewer";

export const metadata: Metadata = { title: { absolute: `Offline documents · ${APP_NAME}` }, robots: { index: false, follow: false } };

/** Static on purpose: no server data, so the service worker can keep it for use without a connection. */
export const dynamic = "force-static";

export default function OfflineDocumentsPage() {
  return <OfflineViewer />;
}
