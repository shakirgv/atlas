import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { FileText, ShieldAlert, ShieldCheck } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { FooterLanguageSwitcher } from "@/components/i18n/language-switcher";
import { fmtDate } from "@/lib/dates";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { emergencyCookie, findEmergencyLink, sessionValid } from "@/lib/server/emergency";
import { normalizeDocumentType } from "@/lib/types";
import { EmergencyCodeForm } from "./code-form";

/** In the visitor's language (the proxy marks this page as viewer-locale); never indexed. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: { absolute: `${t("documents.emergency.visitor.pageTitle")} · ${APP_NAME}` }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-10">
      <div className="card flex w-full max-w-md flex-col gap-5 p-6">{children}</div>
      <FooterLanguageSwitcher className="mt-4" />
    </main>
  );
}

function Closed({ text }: { text: string }) {
  const t = useTranslations();
  return (
    <Shell>
      <ShieldAlert className="size-8 text-danger" />
      <h1 className="font-display text-2xl font-semibold">{t("documents.emergency.visitor.notAvailable")}</h1>
      <p className="text-sm text-muted">{text}</p>
    </Shell>
  );
}

/**
 * The page someone opens from an emergency link. Nothing about the documents shows until the code is
 * entered; then only the chosen documents, each served as a watermarked copy, for 30 minutes.
 */
export default async function EmergencyPage({ params }: PageProps<"/emergency/[token]">) {
  const t = await getTranslations();
  const { token } = await params;
  if (!isSharingEnabled()) return <Closed text={t("documents.emergency.visitor.notConfigured")} />;
  const admin = createAdminClient();
  const found = await findEmergencyLink(admin, token);
  if (found.kind !== "open") return <Closed text={t("documents.emergency.visitor.closed")} />;
  const { link } = found;
  const session = (await cookies()).get(emergencyCookie(link.id))?.value;

  if (!sessionValid(link, session)) {
    return (
      <Shell>
        <ShieldCheck className="size-8 text-accent" />
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-semibold">{t("documents.emergency.visitor.pageTitle")}</h1>
          <p className="text-sm text-muted">{t("documents.emergency.visitor.intro")}</p>
        </div>
        <EmergencyCodeForm token={token} />
        <p className="text-xs text-muted">{t("documents.emergency.visitor.worksUntil", { date: fmtDate(link.expires_at) })}</p>
      </Shell>
    );
  }

  const { data: docs } = await admin.from("documents").select("id, title, type").in("id", link.document_ids).eq("user_id", link.user_id);
  const list = (docs ?? []).sort((a, b) => link.document_ids.indexOf(a.id) - link.document_ids.indexOf(b.id));
  return (
    <Shell>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-semibold">{t("documents.emergency.visitor.pageTitle")}</h1>
        <p className="text-sm text-muted">{t("documents.emergency.visitor.copiesNote")}</p>
      </div>
      {list.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {list.map((d) => {
            const m = DOCUMENT_TYPE_META[normalizeDocumentType(d.type)];
            return (
              <li key={d.id}>
                <a href={`/emergency/${token}/file/${d.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-ink/5">
                  <m.icon className="size-5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.title}</span>
                    <span className="text-xs text-muted">{m.label}</span>
                  </span>
                  <FileText className="size-4 text-muted" />
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("documents.emergency.visitor.removed")}</p>
      )}
      <p className="text-xs text-muted">{t("documents.emergency.visitor.validUntil", { date: fmtDate(link.expires_at) })}</p>
    </Shell>
  );
}
