import { tr } from "@/lib/i18n";
/** Plain-English names for the stored actions. */
export const EVENT_LABELS: Record<string, string> = {
  get uploaded() { return tr("documents.history.events.uploaded"); },
  get edited() { return tr("documents.history.events.edited"); },
  get replaced() { return tr("documents.history.events.replaced"); },
  get deleted() { return tr("documents.history.events.deleted"); },
  get viewed() { return tr("documents.history.events.viewed"); },
  get downloaded() { return tr("documents.history.events.downloaded"); },
  get watermarked() { return tr("documents.history.events.watermarked"); },
  get offline_saved() { return tr("documents.history.events.offline_saved"); },
  get emergency_created() { return tr("documents.history.events.emergency_created"); },
  get emergency_opened() { return tr("documents.history.events.emergency_opened"); },
  get emergency_revoked() { return tr("documents.history.events.emergency_revoked"); },
};
