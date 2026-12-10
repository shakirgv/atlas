"use server";
import { requireUser } from "@/lib/auth";
import { EVENT_LABELS } from "@/lib/document-event-labels";
import { ACTIVITY_CATEGORIES, type ActivityCategory, type ActivityItem } from "@/lib/activity-log";
import { fail, isMissingSchema, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

const RETENTION_MONTHS = 12;

/**
 * Settings → Activity: the last 12 months of sign-ins, PIN failures, document events, share links,
 * imports and exports, cleanups and sample data, newest first. Older lines are deleted first.
 */
export async function getActivity(): Promise<ActionResult<{ items: ActivityItem[]; missing: { general: boolean; documents: boolean } }>> {
  try {
    const { supabase } = await requireUser();
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS);
    const iso = cutoff.toISOString();
    const [p1, p2] = await Promise.all([supabase.from("activity_events").delete().lt("created_at", iso), supabase.from("document_events").delete().lt("created_at", iso)]);
    const [general, docs] = await Promise.all([
      isMissingSchema(p1.error) ? null : supabase.from("activity_events").select("*").order("created_at", { ascending: false }).limit(1000),
      isMissingSchema(p2.error) ? null : supabase.from("document_events").select("*").order("created_at", { ascending: false }).limit(1000),
    ]);
    const items: ActivityItem[] = [
      ...(general?.data ?? []).map((r) => ({ id: r.id, at: r.created_at, category: (ACTIVITY_CATEGORIES as readonly string[]).includes(r.category) ? (r.category as ActivityCategory) : "data", action: r.action, title: null, detail: r.detail, newDevice: r.new_device })),
      ...(docs?.data ?? []).map((r) => ({ id: r.id, at: r.created_at, category: "document" as const, action: EVENT_LABELS[r.action] ?? r.action, title: r.document_title, detail: r.action === "emergency_opened" ? null : r.detail, newDevice: false, documentId: r.document_id })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    return ok({ items, missing: { general: !general || Boolean(general.error), documents: !docs || Boolean(docs.error) } });
  } catch (e) {
    return fail(e);
  }
}
