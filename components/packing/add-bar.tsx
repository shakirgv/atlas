"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Plus } from "lucide-react";
import { GENERAL } from "@/lib/packing";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { useCategoryOptions } from "./item-dialogs";
import { usePacking } from "./store";

/** "Passport, Wool socks x5": comma-separated names, each with an optional quantity, into one category. */
export function AddBar({ categories }: { categories: string[] }) {
  const t = useTranslations();
  const { add, pending } = usePacking();
  const [text, setText] = useState("");
  const [category, setCategory] = useState(GENERAL);
  const options = useCategoryOptions(categories);
  return (
    <form
      className="card flex flex-col gap-2 p-3 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
        if (!parts.length) return;
        setText("");
        add(parts.map((label) => ({ label, category })));
      }}
    >
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("packing.addPlaceholder")} aria-label={t("packing.newItem")} className="flex-1" />
      <div className="flex gap-2">
        <Combobox value={category} onChange={setCategory} options={options} aria-label={t("packing.category")} placeholder={t("packing.category")} searchPlaceholder={t("packing.findCategory")} emptyText={t("packing.noCategoryFound")} className="w-48 max-sm:flex-1" />
        <Button type="submit" disabled={pending || !text.trim()}>
          <Plus /> {t("packing.suggestions.add")}
        </Button>
      </div>
    </form>
  );
}
