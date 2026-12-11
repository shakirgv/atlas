import { getTranslations } from "next-intl/server";
import { getScope } from "@/lib/scope";
import { PageHeader } from "@/components/common/page-header";
import { SettingsNav, SettingsSearch } from "@/components/settings/settings-nav";

/** Settings: a sticky nav of groups and sections on the left (a select on mobile), the group's sections on the right. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations();
  const { scope } = await getScope();
  return (
    <div className="flex flex-col">
      <PageHeader eyebrow={t("settings.account")} title={t("settings.nav.label")} description={scope.email ? t("settings.signedInAs", { email: scope.email }) : undefined} actions={<SettingsSearch />} />
      <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
        <aside className="md:self-start md:sticky md:top-6">
          <SettingsNav />
        </aside>
        <div className="flex min-w-0 max-w-[720px] flex-col gap-10">{children}</div>
      </div>
    </div>
  );
}
