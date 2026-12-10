import { redirect } from "next/navigation";

/** /settings opens Account. Old #anchors are sent on to their group by the nav on arrival. */
export default function SettingsPage() {
  redirect("/settings/account");
}
