import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Database, KeyRound, Rocket, Terminal, UserPlus } from "lucide-react";
import { APP_NAME } from "@/lib/config";

const STEPS = [
  {
    icon: Database,
    get title() { return tr("setup.step1Title"); },
    get body() { return tr("setup.step1Body"); },
  },
  {
    icon: KeyRound,
    get title() { return tr("setup.step2Title"); },
    get body() { return tr("setup.step2Body"); },
  },
  {
    icon: Terminal,
    get title() { return tr("setup.step3Title"); },
    get body() { return tr("setup.step3Body"); },
  },
  {
    icon: UserPlus,
    get title() { return tr("setup.step4Title"); },
    get body() { return tr("setup.step4Body"); },
  },
  {
    icon: Rocket,
    get title() { return tr("setup.step5Title"); },
    get body() { return tr("setup.step5Body"); },
  },
];

export function SetupRequired() {
  const t = useTranslations();
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-6 py-16">
      <div className="flex flex-col gap-3">
        <div className="eyebrow">{t("setup.eyebrow", { app: APP_NAME })}</div>
        <h1 className="text-[40px] font-semibold">{t("setup.title")}</h1>
        <p className="text-[15px] text-muted">
          {t("setup.description", { app: APP_NAME })}
        </p>
      </div>
      <ol className="card divide-y divide-border">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 p-5">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <s.icon className="size-5" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="font-medium">
                <span className="num me-2 text-muted">{i + 1}.</span>
                {s.title}
              </p>
              <p className="text-sm text-muted">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted">{t("setup.footer")}</p>
    </main>
  );
}
