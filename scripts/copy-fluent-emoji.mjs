// Emoji are drawn with Microsoft's Fluent 3D artwork (MIT, via @lobehub/fluent-emoji-3d) so they look the
// same on every device. This copies the images to public/emoji/3d/, named by codepoints without the FE0F
// variation selector (what lib/emoji.ts asks for), and writes public/emoji/index.json for the emoji picker:
// every emoji with an image, with its name, group and search words (from emojibase-data, MIT).
// Runs on postinstall, like the MapLibre and pdf.js workers.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "@lobehub", "fluent-emoji-3d", "assets");
const out = join(root, "public", "emoji");
const to = join(out, "3d");
const key = (hex) =>
  hex
    .toLowerCase()
    .split("-")
    .filter((c) => c !== "fe0f")
    .join("-");

if (!existsSync(from)) {
  console.warn("Fluent emoji not installed: emoji fall back to the system font.");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
const have = new Set();
for (const file of readdirSync(from)) {
  if (!file.endsWith(".webp")) continue;
  const k = key(file.slice(0, -5));
  if (have.has(k)) continue;
  have.add(k);
  copyFileSync(join(from, file), join(to, `${k}.webp`));
}

// Group 2 is skin-tone and hair components, not emoji to pick. Skin tones stay out of the picker too.
const data = JSON.parse(readFileSync(join(root, "node_modules", "emojibase-data", "en", "compact.json"), "utf8"));
const index = data
  .filter((e) => e.group !== undefined && e.group !== 2 && have.has(key(e.hexcode)))
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  .map((e) => ({ u: e.unicode, n: e.label, g: e.group, t: (e.tags ?? []).join(" ") }));
writeFileSync(join(out, "index.json"), JSON.stringify(index));
console.log(`Fluent 3D emoji copied to public/emoji/ (${have.size} images, ${index.length} in the picker).`);
