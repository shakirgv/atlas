import { useTranslations } from "next-intl";
import Link from "next/link";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const t = useTranslations();
  return (
    <EmptyState
      icon={Compass}
      title={t("notFoundPage.title")}
      description={t("notFoundPage.description")}
      action={
        <Button asChild>
          <Link href="/">{t("notFoundPage.action")}</Link>
        </Button>
      }
    />
  );
}
