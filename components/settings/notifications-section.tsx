"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCheckInNotifications } from "@/components/bookings/check-in-notifier";
import { Switch } from "@/components/ui/misc";

/** Opt-in for browser notifications: a flight's online check-in opening, and packing reminders. Kept in this browser only. */
export function NotificationsSection() {
  const [on, setOn] = useCheckInNotifications();
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  useEffect(() => {
    const t = setTimeout(() => setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission), 0);
    return () => clearTimeout(t);
  }, []);

  const toggle = async (next: boolean) => {
    if (!next) return setOn(false);
    if (typeof Notification === "undefined") return void toast.error("This browser can't show notifications.");
    const result = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    setPermission(result);
    if (result !== "granted") return void toast.error("Notifications are blocked for Atlas. Allow them in the browser's site settings, then try again.");
    setOn(true);
    toast.success("You'll be notified when online check-in opens, when it's time to pack and before documents expire");
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
        <span>
          Check-in, packing and documents
          <span className="block text-xs text-muted">A notification when a flight&rsquo;s check-in window opens, packing reminders in the last days before a trip, and 90, 30 and 7 days before a document expires, while Atlas is open in a tab. This browser only.</span>
        </span>
        <Switch checked={on && permission === "granted"} onCheckedChange={(v) => void toggle(v)} disabled={permission === "unsupported"} aria-label="Notify when online check-in opens, when it's time to pack and before documents expire" />
      </label>
      {permission === "denied" ? <p className="text-xs text-danger">Notifications are blocked for this site in the browser&rsquo;s settings.</p> : null}
      {permission === "unsupported" ? <p className="text-xs text-muted">This browser can&rsquo;t show notifications.</p> : null}
    </div>
  );
}
