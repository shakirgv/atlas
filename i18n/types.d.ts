import type { AppLocale } from "./config";
import type messages from "@/messages/en.json";

// Type-safe keys: a key that isn't in messages/en.json fails the type check and the build.
declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale;
    Messages: typeof messages;
  }
}
