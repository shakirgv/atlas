// Tests run with the English messages, as the app does before any translation.
import en from "@/messages/en.json";
import { setTranslator } from "@/lib/i18n";
import { setFormatLocale } from "@/lib/format";

setTranslator("en", en);
setFormatLocale("en");
