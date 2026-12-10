"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import { expiryNotice, type ExpiryWatch } from "@/lib/expiry-notices";

const SENT = "atlas.expiry-notified";

const sent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * A browser notification when a document reaches 90, 30 and 7 days before it expires, once per step,
 * while Atlas is open. Uses the notifications opt-in from Settings and the browser's permission.
 * Sensitive documents are named by their kind only (such as "Passport"), as notifications can show on a locked screen.
 */
export function ExpiryNotifier({ documents, today, steps }: { documents: ExpiryWatch[]; today: string; steps?: readonly number[] }) {
  const [on] = useCheckInNotifications();
  const router = useRouter();
  useEffect(() => {
    if (!on || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const done = sent();
    const fresh: string[] = [];
    for (const d of documents) {
      const notice = expiryNotice(d, today, steps);
      if (!notice || done.includes(notice.key)) continue;
      fresh.push(notice.key);
      const n = new Notification(notice.title, { body: notice.body, tag: notice.key });
      n.onclick = () => {
        window.focus();
        router.push(`/documents?open=${d.id}`);
        n.close();
      };
    }
    if (fresh.length) localStorage.setItem(SENT, JSON.stringify([...done, ...fresh].slice(-200)));
  }, [on, documents, today, router, steps]);
  return null;
}
