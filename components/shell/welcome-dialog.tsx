"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Compass } from "lucide-react";
import { toast } from "sonner";
import { completeWelcome } from "@/actions/settings";
import { APP_NAME } from "@/lib/config";
import { CURRENCIES } from "@/lib/money";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/forms/form-bits";

/** First run: ask for a display name and base currency. */
export function WelcomeDialog({ open }: { open: boolean }) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [dismissed, setDismissed] = useState(false);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await completeWelcome({ display_name: name, base_currency: currency });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("shell.welcome.titleNamed", { name: name.split(" ")[0] }));
      setDismissed(true);
    });
  };
  return (
    <Dialog open={open && !dismissed}>
      <DialogContent hideClose onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()} className="max-w-md">
        <form onSubmit={submit} className="contents">
          <DialogHeader className="items-start">
            <div className="mb-2 grid size-11 place-items-center rounded-2xl bg-ink text-bg">
              <Compass className="size-5" />
            </div>
            <DialogTitle>{t("shell.welcome.titleApp", { app: APP_NAME })}</DialogTitle>
            <DialogDescription>{t("shell.welcome.description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4 pb-5">
            <Field label={t("shell.welcome.nameLabel")} htmlFor="welcome-name">
              <Input id="welcome-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("shell.welcome.namePlaceholder")} autoFocus required maxLength={80} />
            </Field>
            <Field label={t("common.baseCurrency")} htmlFor="welcome-cur" hint={t("shell.welcome.currencyHint")}>
              <NativeSelect id="welcome-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
          </DialogBody>
          <DialogFooter>
            <SubmitButton pending={pending} disabled={!name.trim()} className="w-full sm:w-auto">
              {t("shell.welcome.action")}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
