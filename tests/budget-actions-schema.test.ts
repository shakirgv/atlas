import { describe, expect, it } from "vitest";
import { z } from "zod";
import { EXPENSE_CATEGORIES } from "@/lib/types";

// The same shape actions/budget.ts uses: one category at a time must parse.
const limitsSchema = z.partialRecord(z.enum(EXPENSE_CATEGORIES), z.number().min(0).max(1e10).nullable());

describe("category limits patch", () => {
  it("accepts a single category", () => {
    expect(limitsSchema.parse({ food: 600 })).toEqual({ food: 600 });
    expect(limitsSchema.parse({ food: null })).toEqual({ food: null });
  });
  it("refuses unknown categories and NaN", () => {
    expect(() => limitsSchema.parse({ snacks: 5 })).toThrow();
    expect(() => limitsSchema.parse({ food: Number.NaN })).toThrow();
  });
});
