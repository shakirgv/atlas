import { describe, expect, it } from "vitest";
import { applyOps, canUndo, selectedOps, type Executor } from "@/lib/ai/proposals/engine";
import { hashRows } from "@/lib/ai/proposals/version";
import { findOverlaps } from "@/lib/ai/proposals/checks";
import type { ExecOp } from "@/lib/ai/proposals/types";

/** An in-memory itinerary that behaves like the server executor: each op returns its inverse. */
function memoryStore() {
  const stops = new Map<string, { day: string; title: string; start: string | null }>();
  let n = 0;
  const log: string[] = [];
  const exec: Executor = async (op: ExecOp) => {
    log.push(op.fn);
    switch (op.fn) {
      case "addStop": {
        if (op.stop.title === "FAIL") throw new Error("Title is required");
        const id = `s${++n}`;
        stops.set(id, { day: op.dayId, title: op.stop.title, start: op.stop.start_time ?? null });
        return { inverse: [{ fn: "deleteStop", id }], created: [{ label: op.stop.title, href: `/itinerary?day=${op.dayId}` }] };
      }
      case "deleteStop": {
        const s = stops.get(op.id)!;
        stops.delete(op.id);
        return { inverse: [{ fn: "addStop", dayId: s.day, stop: { title: s.title, type: "activity", start_time: s.start } }] };
      }
      default:
        throw new Error(`unsupported ${op.fn}`);
    }
  };
  const version = () => hashRows({ items: [...stops.entries()].map(([id, s]) => ({ id, ...s })) });
  return { stops, exec, version, log };
}

const add = (title: string, start = "19:00"): ExecOp => ({ fn: "addStop", dayId: "day2", stop: { title, type: "activity", start_time: start } });

describe("apply and undo (happy path: add Bolshoi Theatre to Day 2 at 19:00)", () => {
  it("applies, then undo removes the item", async () => {
    const s = memoryStore();
    const before = s.version();
    const r = await applyOps([add("Bolshoi Theatre")], s.exec);
    expect(r.ok).toBe(true);
    expect([...s.stops.values()]).toEqual([{ day: "day2", title: "Bolshoi Theatre", start: "19:00" }]);
    if (!r.ok) return;
    expect(r.links[0]!.label).toBe("Bolshoi Theatre");

    const applied = { status: "applied", appliedAt: new Date().toISOString(), appliedVersion: s.version() };
    expect(canUndo(applied, s.version()).ok).toBe(true);
    const u = await applyOps(r.undo, s.exec);
    expect(u.ok).toBe(true);
    expect(s.stops.size).toBe(0);
    expect(s.version()).toBe(before);
  });
});

describe("all or nothing", () => {
  it("rolls back earlier steps when a later one fails", async () => {
    const s = memoryStore();
    const r = await applyOps([add("A"), add("B"), add("FAIL")], s.exec);
    expect(r).toMatchObject({ ok: false, rolledBack: true, error: "Title is required" });
    expect(s.stops.size).toBe(0);
  });

  it("undo runs inverses newest first", async () => {
    const s = memoryStore();
    const r = await applyOps([add("A"), add("B")], s.exec);
    if (!r.ok) throw new Error();
    expect(r.undo.map((o) => (o as { id: string }).id)).toEqual(["s2", "s1"]);
  });
});

describe("partial apply", () => {
  it("runs only the ticked rows", () => {
    const rows = [{ ops: [add("A")] }, { ops: [add("B")] }, { ops: [add("C")] }];
    expect(selectedOps(rows, [0, 2]).map((o) => (o as { stop: { title: string } }).stop.title)).toEqual(["A", "C"]);
    expect(selectedOps(rows, null)).toHaveLength(3);
  });
});

describe("version check", () => {
  it("detects a change since the proposal was made", async () => {
    const s = memoryStore();
    const base = s.version();
    await applyOps([add("Someone else's edit")], s.exec);
    expect(s.version()).not.toBe(base);
  });

  it("hash ignores row order", () => {
    expect(hashRows({ a: [{ id: "1", x: 1 }, { id: "2", x: 2 }] })).toBe(hashRows({ a: [{ id: "2", x: 2 }, { id: "1", x: 1 }] }));
  });

  it("refuses undo after the data changed, after 30 s, or when not applied", () => {
    const now = Date.now();
    const p = { status: "applied", appliedAt: new Date(now - 1000).toISOString(), appliedVersion: "v1" };
    expect(canUndo(p, "v1", now).ok).toBe(true);
    expect(canUndo(p, "v2", now)).toMatchObject({ ok: false });
    expect(canUndo({ ...p, appliedAt: new Date(now - 31_000).toISOString() }, "v1", now)).toMatchObject({ ok: false });
    expect(canUndo({ ...p, status: "pending" }, "v1", now)).toMatchObject({ ok: false });
  });
});

describe("overlap check", () => {
  it("flags overlapping stops only", () => {
    expect(findOverlaps([{ title: "A", start_time: "18:30", end_time: "19:30" }, { title: "B", start_time: "19:00", end_time: null }])).toEqual([["A", "B"]]);
    expect(findOverlaps([{ title: "A", start_time: "10:00", end_time: "11:00" }, { title: "B", start_time: "11:00", end_time: null }])).toEqual([]);
  });
});
