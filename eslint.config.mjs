import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import atlasI18n from "./eslint-rules/i18n.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Photos are served through short-lived Supabase signed URLs, which
      // cannot go through the next/image optimizer cache. Plain <img> is intended.
      "@next/next/no-img-element": "off",
      // react-hook-form's watch() is intentionally used; the React Compiler is not enabled.
      "react-hooks/incompatible-library": "off",
      // The marketing segment app/(marketing)/[locale] matches every one-segment path, so this rule would flag
      // every plain <a>. The app's plain links are deliberate: downloads, full reloads, the offline pages.
      "@next/next/no-html-link-for-pages": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Text a person reads comes from messages/en.json (docs/i18n.md). A warning only: proper names, codes and
    // symbols may stay in the code. The development fixture gallery is never shown to users.
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    ignores: ["app/dev/**"],
    plugins: { "atlas-i18n": atlasI18n },
    rules: {
      "atlas-i18n/no-hardcoded-text": ["warn", { ignore: ["^(Atlas|WhatsApp|Telegram|Signal|Viber|Google Maps|Apple Maps|TomTom|MapLibre|Unsplash|Foursquare|Wikimedia|Ticketmaster|POEditor|Supabase|Vercel|Anthropic|Claude|PDF|CSV|GPX|ICS|JSON|SVG|PNG|JPEG|MP4|WebM|PIN|IBAN|SWIFT|OK)$"] }],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "lib/database.types.ts", "supabase/**", "scripts/**", "public/maplibre/**", "public/pdfjs/**", "public/tesseract/**"]),
]);

export default eslintConfig;
