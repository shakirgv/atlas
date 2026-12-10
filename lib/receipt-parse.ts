/**
 * Reading a receipt photo: the strict JSON the AI returns (validated with zod) and the expense form fields
 * it fills. Nothing is saved from it until the person confirms the form. Pure: server, browser and tests.
 */
import { z } from "zod";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";

/** The largest image sent, as base64 characters (about 4 MB of image). */
export const MAX_RECEIPT_BASE64 = 5_600_000;
export const RECEIPT_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const parsedReceiptSchema = z.object({
  total: z.number().nonnegative().nullable().describe("The amount actually paid, tip and tax included"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .describe("ISO 4217 code, e.g. AZN, RUB, EUR; null when the receipt doesn't show it"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .describe("Date of purchase as YYYY-MM-DD"),
  merchant: z.string().max(120).nullable().describe("Shop, restaurant or company name"),
  category: z.enum(EXPENSE_CATEGORIES).nullable(),
  payment: z.enum(["card", "cash"]).nullable().describe("How it was paid, when the receipt says"),
});
export type ParsedReceipt = z.infer<typeof parsedReceiptSchema>;

export const RECEIPT_INSTRUCTIONS = [
  "You read one receipt, bill or ticket from an image and return its details as JSON.",
  "Use null for anything the image doesn't show. Never guess a currency from the language alone: use the symbol, code or country shown.",
  "total is the final amount paid, after discounts, with tax and tip.",
  `category is one of: ${EXPENSE_CATEGORIES.join(", ")}. Restaurants, cafés and groceries are food; taxis, metro and fuel are transport; museums and tours are activities.`,
].join("\n");

/** The form fields a receipt fills, and which ones, so the form can highlight them. */
export function receiptFields(r: ParsedReceipt): { values: { amount?: number; currency?: string; date?: string; title?: string; category?: ExpenseCategory; payment_method?: "card" | "cash" }; filled: string[] } {
  const values: ReturnType<typeof receiptFields>["values"] = {};
  if (r.total != null && r.total > 0) values.amount = r.total;
  if (r.currency) values.currency = r.currency;
  if (r.date) values.date = r.date;
  if (r.merchant?.trim()) values.title = r.merchant.trim();
  if (r.category) values.category = r.category;
  if (r.payment) values.payment_method = r.payment;
  const names: Record<string, string> = { payment_method: "payment_method" };
  return { values, filled: Object.keys(values).map((k) => names[k] ?? k) };
}
