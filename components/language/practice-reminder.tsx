"use client";
import { tr } from "@/lib/i18n";
import { useEffect } from "react";
import { reminderState } from "@/actions/language";
import { reminderDue } from "@/lib/language/learn";

const FIRED = "atlas-lang-reminder-fired";
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const day = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/**
 * Daily practice reminder (opt-in in Settings → Language). Checked on this device every few minutes
 * while Atlas is open or installed; fires once a day after the set time, only when cards are due and
 * outside quiet hours. Uses the service worker so it also shows when the tab is in the background.
 */
export function PracticeReminder() {
  useEffect(() => {
    if (typeof Notification === "undefined") return;
    let stopped = false;
    const check = async () => {
      if (stopped || Notification.permission !== "granted") return;
      const now = new Date();
      if (localStorage.getItem(FIRED) === day(now)) return;
      const r = await reminderState().catch(() => null);
      if (!r?.ok || !r.data) return;
      const total = r.data.due.reduce((s, d) => s + d.count, 0);
      if (!reminderDue({ nowHHMM: hhmm(now), reminderTime: r.data.time, due: total, firedToday: false, quietStart: r.data.quietStart, quietEnd: r.data.quietEnd })) return;
      localStorage.setItem(FIRED, day(now));
      const top = [...r.data.due].sort((a, b) => b.count - a.count)[0]!;
      const title = tr("language.reminder", { language: top.name });
      const body = r.data.due.map((d) => `${d.count} ${d.name} card${d.count === 1 ? "" : "s"} due`).join(" · ");
      const opts = { body, tag: "atlas-language-reminder", icon: "/icons/icon-192.png", data: { url: `/language/${top.code}?tab=cards` } };
      const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
      if (reg) await reg.showNotification(title, opts);
      else new Notification(title, opts).onclick = () => window.location.assign(opts.data.url);
    };
    void check();
    const t = setInterval(check, 5 * 60_000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, []);
  return null;
}
