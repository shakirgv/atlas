import { tr } from "@/lib/i18n";
/**
 * Encrypted backups: AES-GCM 256 with a key from the passphrase (PBKDF2-SHA-256, 310 000 rounds), all in
 * the browser with WebCrypto. File layout: "ATLASBK1" (8 bytes), salt (16), IV (12), ciphertext.
 * Atlas can open the file again under Settings → Data → Export & backup.
 */
const MAGIC = new TextEncoder().encode("ATLASBK1");
const ROUNDS = 310_000;

async function keyFrom(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ROUNDS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(data: Uint8Array<ArrayBuffer>, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(passphrase, salt), data));
  const out = new Uint8Array(MAGIC.length + salt.length + iv.length + cipher.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + 16);
  out.set(cipher, MAGIC.length + 28);
  return out;
}

export const isEncryptedBackup = (data: Uint8Array) => data.length > MAGIC.length + 28 && MAGIC.every((b, i) => data[i] === b);

/** Throws "Wrong passphrase…" when the passphrase doesn't open it. */
export async function decryptBackup(data: Uint8Array<ArrayBuffer>, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!isEncryptedBackup(data)) throw new Error(tr("settings.backup.notEncrypted"));
  const salt = data.slice(MAGIC.length, MAGIC.length + 16);
  const iv = data.slice(MAGIC.length + 16, MAGIC.length + 28);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await keyFrom(passphrase, salt), data.slice(MAGIC.length + 28)));
  } catch {
    throw new Error(tr("settings.backup.wrongPassphrase"));
  }
}
