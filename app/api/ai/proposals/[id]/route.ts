import { tr } from "@/lib/i18n";
import { z } from "zod";
import { apiUser } from "@/lib/server/api";
import { applyProposal, markProposal, undoProposal } from "@/lib/ai/proposals/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  action: z.enum(["apply", "undo", "discard", "edited"]),
  selected: z.array(z.number().int().min(0).max(100)).max(100).nullish(),
});

/** Apply re-validates through the existing server actions; nothing here writes around them. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const { id } = await params;
  const pid = z.uuid().safeParse(id);
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!pid.success || !body.success) return Response.json({ ok: false, error: tr("errors.invalidRequest") }, { status: 400 });
  try {
    const db = auth.supabase;
    const r =
      body.data.action === "apply"
        ? await applyProposal(db, pid.data, body.data.selected)
        : body.data.action === "undo"
          ? await undoProposal(db, pid.data)
          : await markProposal(db, pid.data, body.data.action === "discard" ? "discarded" : "edited");
    return Response.json(r, { status: r.ok ? 200 : 409 });
  } catch (e) {
    console.error("[ai] proposal action failed", { id: pid.data, action: body.data.action });
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
