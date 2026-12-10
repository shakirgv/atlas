/**
 * Fetching a URL someone pasted, safely (server only; no "server-only" import so tests can load it).
 *
 * - Only http and https, no user:password in the URL, only the usual web ports.
 * - The host is resolved first and every address must be public: private, loopback, link-local (cloud metadata
 *   at 169.254.169.254), carrier-grade NAT, multicast and reserved ranges are refused, in IPv4 and IPv6
 *   (mapped and NAT64 forms included). The connection then uses exactly the checked address, so a second DNS
 *   answer can't point it somewhere else.
 * - At most 3 redirects, each checked the same way. 10 s for the whole fetch, 2 MB of body (after
 *   decompression), and only the content types the caller allows.
 * - No cookies, no auth headers: only a user agent, Accept and Accept-Language are sent.
 */
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { Readable } from "node:stream";

export const SAFE_FETCH_DEFAULTS = { timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024, maxRedirects: 3 } as const;
const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

export type BlockReason = "protocol" | "credentials" | "port" | "host" | "private_ip" | "dns" | "redirects" | "content_type" | "too_large" | "timeout" | "status" | "network";

/** A fetch that was refused or failed. The message is safe to show. */
export class SafeFetchError extends Error {
  constructor(
    readonly reason: BlockReason,
    message: string,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------------ IP ranges */

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
];

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

function v4Blocked(ip: string) {
  const n = v4ToInt(ip);
  return V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

/** Eight 16-bit groups of an IPv6 address (with an IPv4 tail turned into two groups). */
function v6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0]!;
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const n = v4ToInt(tail[1]!);
    s = `${s.slice(0, -tail[1]!.length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, rest] = s.split("::");
  const a = head ? head.split(":") : [];
  const b = rest !== undefined ? (rest ? rest.split(":") : []) : [];
  if (s.includes("::") ? a.length + b.length > 7 : a.length !== 8) return null;
  const groups = [...a, ...Array(8 - a.length - b.length).fill("0"), ...b].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

const v4From = (hi: number, lo: number) => `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;

function v6Blocked(ip: string) {
  const g = v6Groups(ip);
  if (!g) return true;
  const zeros = (n: number) => g.slice(0, n).every((x) => x === 0);
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d): judge the IPv4 address.
  if (zeros(5) && g[5] === 0xffff) return v4Blocked(v4From(g[6]!, g[7]!));
  if (zeros(6)) return true; // ::, ::1 and the old compatible form
  // NAT64 (64:ff9b::/96) carries an IPv4 address too.
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return v4Blocked(v4From(g[6]!, g[7]!));
  // 6to4 (2002::/16) embeds the IPv4 address in groups 1-2.
  if (g[0] === 0x2002) return v4Blocked(v4From(g[1]!, g[2]!));
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x2001 && g[1]! < 0x200) return true; // Teredo, benchmarking, ORCHID and other IETF ranges
  if (g[0] === 0x0100 && zeros(4)) return true; // discard
  // Only global unicast (2000::/3) is allowed: this drops fc00::/7 (unique local, fd00:ec2::254 metadata),
  // fe80::/10 (link-local), fec0::/10 and ff00::/8 (multicast).
  return (g[0]! & 0xe000) !== 0x2000;
}

/** True for any address a pasted URL must never reach. Anything that isn't an IP at all counts as blocked. */
export function isBlockedIp(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "");
  if (net.isIPv4(bare)) return v4Blocked(bare);
  if (net.isIPv6(bare)) return v6Blocked(bare);
  return true;
}

/* ------------------------------------------------------------------ URL checks */

const BLOCKED_HOSTS = [/^localhost$/, /\.localhost$/, /\.local$/, /\.internal$/, /\.home\.arpa$/, /^metadata$/];

/** Parses and checks a URL before any DNS: protocol, credentials, port, local names and literal IPs. */
export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SafeFetchError("protocol", "That doesn't look like a web link.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SafeFetchError("protocol", "Only http and https links can be saved.");
  if (url.username || url.password) throw new SafeFetchError("credentials", "Links with a user name or password can't be fetched.");
  if (!ALLOWED_PORTS.has(url.port)) throw new SafeFetchError("port", "Links to that port can't be fetched.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || BLOCKED_HOSTS.some((re) => re.test(host))) throw new SafeFetchError("host", "Links to local or internal addresses can't be fetched.");
  if (net.isIP(host) && isBlockedIp(host)) throw new SafeFetchError("private_ip", "Links to private or local addresses can't be fetched.");
  return url;
}

/* ------------------------------------------------------------------ transport */

export type Resolver = (host: string) => Promise<{ address: string; family: 4 | 6 }[]>;

export type RawResponse = { status: number; headers: Record<string, string | string[] | undefined>; body: AsyncIterable<Uint8Array>; destroy: () => void };

/** Opens one request to `url`, connecting only to `address` (already checked). */
export type Transport = (url: URL, init: { address: { address: string; family: 4 | 6 }; headers: Record<string, string>; signal: AbortSignal }) => Promise<RawResponse>;

export const systemResolver: Resolver = (host) =>
  new Promise((resolve, reject) =>
    dnsLookup(host, { all: true, verbatim: true }, (err, addresses) => (err ? reject(err) : resolve(addresses.map((a) => ({ address: a.address, family: a.family === 6 ? 6 : 4 }))))),
  );

export const nodeTransport: Transport = (url, { address, headers, signal }) =>
  new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    // The socket may only go to the address checked above: a lookup that always answers with it (pinned).
    const lookup = (_host: string, options: { all?: boolean }, cb: (...args: unknown[]) => void) => {
      if (isBlockedIp(address.address)) return cb(new SafeFetchError("private_ip", "Links to private or local addresses can't be fetched."));
      if (options?.all) cb(null, [{ address: address.address, family: address.family }]);
      else cb(null, address.address, address.family);
    };
    const req = mod.request(url, { method: "GET", headers, signal, agent: false, lookup: lookup as unknown as net.LookupFunction }, (res) =>
      resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res, destroy: () => res.destroy() }),
    );
    req.on("error", reject);
    req.end();
  });

/* ------------------------------------------------------------------ safeFetch */

export type Accept = "html" | "json" | "image";

const TYPES: Record<Accept, RegExp> = {
  html: /^(text\/html|application\/xhtml\+xml)$/,
  json: /^(application\/json|application\/[a-z0-9.+-]+\+json|text\/json)$/,
  image: /^image\/(jpeg|png|webp|gif|avif)$/,
};

export type SafeResponse = { url: string; status: number; contentType: string; charset: string | null; body: Buffer };

export type SafeFetchOptions = { accept: Accept[]; timeoutMs?: number; maxBytes?: number; maxRedirects?: number; acceptLanguage?: string };

const header = (h: RawResponse["headers"], name: string) => {
  const v = h[name];
  return Array.isArray(v) ? v[0] : v;
};

async function checkedAddress(url: URL, resolve: Resolver) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return { address: host, family: (net.isIPv6(host) ? 6 : 4) as 4 | 6 };
  let addresses: Awaited<ReturnType<Resolver>>;
  try {
    addresses = await resolve(host);
  } catch {
    throw new SafeFetchError("dns", "That site couldn't be found.");
  }
  if (!addresses.length) throw new SafeFetchError("dns", "That site couldn't be found.");
  // Every answer must be public: one private record is enough to refuse (a host can't mix the two).
  if (addresses.some((a) => isBlockedIp(a.address))) throw new SafeFetchError("private_ip", "Links to private or local addresses can't be fetched.");
  return addresses[0]!;
}

function decoded(res: RawResponse): AsyncIterable<Uint8Array> {
  const enc = (header(res.headers, "content-encoding") ?? "").toLowerCase().trim();
  if (!enc || enc === "identity") return res.body;
  const stream = Readable.from(res.body);
  if (enc === "gzip" || enc === "x-gzip") return stream.pipe(zlib.createGunzip());
  if (enc === "deflate") return stream.pipe(zlib.createInflate());
  if (enc === "br") return stream.pipe(zlib.createBrotliDecompress());
  throw new SafeFetchError("content_type", "That page uses an encoding Atlas can't read.");
}

async function readCapped(res: RawResponse, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of decoded(res)) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      res.destroy();
      throw new SafeFetchError("too_large", "That page is too large to read.");
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * GET a pasted URL under the rules above. Throws SafeFetchError (with a message fit for the UI) when the URL,
 * an address, a redirect, the type or the size is refused, or when the site doesn't answer in time.
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions, deps: { resolve?: Resolver; transport?: Transport } = {}): Promise<SafeResponse> {
  const resolve = deps.resolve ?? systemResolver;
  const transport = deps.transport ?? nodeTransport;
  const timeoutMs = options.timeoutMs ?? SAFE_FETCH_DEFAULTS.timeoutMs;
  const maxBytes = options.maxBytes ?? SAFE_FETCH_DEFAULTS.maxBytes;
  const maxRedirects = options.maxRedirects ?? SAFE_FETCH_DEFAULTS.maxRedirects;
  const signal = AbortSignal.timeout(timeoutMs);
  const accept = options.accept.map((a) => (a === "html" ? "text/html,application/xhtml+xml" : a === "json" ? "application/json" : "image/*")).join(", ");
  const headers = {
    "User-Agent": "Mozilla/5.0 (compatible; AtlasTravel/1.0; personal travel dashboard)",
    Accept: `${accept};q=1.0, */*;q=0.1`,
    "Accept-Language": options.acceptLanguage ?? "en;q=1.0",
    "Accept-Encoding": "gzip, deflate, br",
  };
  let url = checkUrl(rawUrl);
  try {
    for (let hop = 0; ; hop++) {
      const address = await checkedAddress(url, resolve);
      const res = await transport(url, { address, headers, signal });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        res.destroy();
        const location = header(res.headers, "location");
        if (!location) throw new SafeFetchError("status", "That link redirects nowhere.");
        if (hop >= maxRedirects) throw new SafeFetchError("redirects", "That link redirects too many times.");
        url = checkUrl(new URL(location, url).href);
        continue;
      }
      if (res.status < 200 || res.status >= 300) {
        res.destroy();
        throw new SafeFetchError("status", `The site answered ${res.status}.`);
      }
      const fullType = header(res.headers, "content-type") ?? "";
      const contentType = fullType.split(";")[0]!.trim().toLowerCase();
      const charset = fullType.match(/charset="?([\w-]+)/i)?.[1]?.toLowerCase() ?? null;
      if (!options.accept.some((a) => TYPES[a].test(contentType))) {
        res.destroy();
        throw new SafeFetchError("content_type", "That link isn't a web page Atlas can read.");
      }
      const length = Number(header(res.headers, "content-length"));
      if (Number.isFinite(length) && length > maxBytes) {
        res.destroy();
        throw new SafeFetchError("too_large", "That page is too large to read.");
      }
      const body = await readCapped(res, maxBytes);
      return { url: url.href, status: res.status, contentType, charset, body };
    }
  } catch (e) {
    if (e instanceof SafeFetchError) throw e;
    if (signal.aborted || (e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError"))) throw new SafeFetchError("timeout", "That site took too long to answer.");
    throw new SafeFetchError("network", "That site couldn't be reached.");
  }
}
