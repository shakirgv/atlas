import { describe, expect, it } from "vitest";
import { checkUrl, isBlockedIp, safeFetch, SafeFetchError, type RawResponse, type Resolver, type Transport } from "@/lib/safe-fetch";

const DNS: Record<string, string[]> = {
  "example.com": ["93.184.215.14"],
  "news.example": ["93.184.215.15"],
  "evil.example": ["10.0.0.7"],
  "metadata.example": ["169.254.169.254"],
  "loop.example": ["127.0.0.1"],
  "mixed.example": ["93.184.215.16", "192.168.1.1"],
  "v6local.example": ["fd00:ec2::254"],
  "mapped.example": ["::ffff:127.0.0.1"],
};
const resolve: Resolver = async (host) => {
  const ips = DNS[host];
  if (!ips) throw new Error("ENOTFOUND");
  return ips.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
};

type Reply = { status?: number; headers?: Record<string, string>; body?: string };
function fakeTransport(routes: Record<string, Reply>) {
  const calls: { url: string; address: string }[] = [];
  const transport: Transport = async (url, { address }) => {
    calls.push({ url: url.href, address: address.address });
    const r = routes[url.href];
    if (!r) throw new Error(`unexpected ${url.href}`);
    const body = Buffer.from(r.body ?? "");
    const res: RawResponse = {
      status: r.status ?? 200,
      headers: { "content-type": "text/html; charset=utf-8", ...(r.headers ?? {}) },
      body: (async function* () {
        yield body;
      })(),
      destroy: () => {},
    };
    return res;
  };
  return { transport, calls };
}

async function reason(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof SafeFetchError) return e.reason;
    throw e;
  }
  return "ok";
}

describe("isBlockedIp", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "198.18.0.1",
    "::",
    "::1",
    "fe80::1",
    "fc00::1",
    "fd00:ec2::254",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1",
    "64:ff9b::a9fe:a9fe",
    "2002:a9fe:a9fe::1",
    "2001:db8::1",
    "not-an-ip",
  ])("blocks %s", (ip) => expect(isBlockedIp(ip)).toBe(true));

  it.each(["93.184.215.14", "8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "2a00:1450:4001:80b::200e", "::ffff:8.8.8.8"])("allows %s", (ip) => expect(isBlockedIp(ip)).toBe(false));
});

describe("checkUrl", () => {
  it.each([
    ["ftp://example.com/file", "protocol"],
    ["file:///etc/passwd", "protocol"],
    ["javascript:alert(1)", "protocol"],
    ["gopher://example.com", "protocol"],
    ["not a url", "protocol"],
    ["http://user:pass@example.com/", "credentials"],
    ["http://example.com:22/", "port"],
    ["http://localhost/", "host"],
    ["http://localhost:8080/admin", "host"],
    ["http://api.localhost/", "host"],
    ["http://metadata.google.internal/computeMetadata/v1/", "host"],
    ["http://169.254.169.254/latest/meta-data/", "private_ip"],
    ["http://127.0.0.1/", "private_ip"],
    ["http://[::1]/", "private_ip"],
    ["http://[::ffff:169.254.169.254]/", "private_ip"],
    // Decimal and hex spellings are normalised by the URL parser to 169.254.169.254 / 127.0.0.1.
    ["http://2852039166/", "private_ip"],
    ["http://0x7f000001/", "private_ip"],
    ["http://0177.0.0.1/", "private_ip"],
  ])("rejects %s", (url, why) => {
    try {
      checkUrl(url);
      expect.fail("should have thrown");
    } catch (e) {
      expect((e as SafeFetchError).reason).toBe(why);
    }
  });

  it("accepts ordinary links", () => {
    expect(checkUrl("https://example.com/a?b=1").hostname).toBe("example.com");
    expect(checkUrl("http://example.com:8080/").port).toBe("8080");
  });
});

describe("safeFetch", () => {
  it("fetches a public page and connects to the checked address", async () => {
    const { transport, calls } = fakeTransport({ "https://example.com/": { body: "<html>hi</html>" } });
    const res = await safeFetch("https://example.com/", { accept: ["html"] }, { resolve, transport });
    expect(res.body.toString()).toBe("<html>hi</html>");
    expect(calls).toEqual([{ url: "https://example.com/", address: "93.184.215.14" }]);
  });

  it.each(["http://169.254.169.254/latest/meta-data/", "http://localhost/", "http://evil.example/", "http://metadata.example/", "http://loop.example/", "http://mixed.example/", "http://v6local.example/", "http://mapped.example/"])(
    "never connects for %s",
    async (url) => {
      const { transport, calls } = fakeTransport({});
      expect(await reason(safeFetch(url, { accept: ["html"] }, { resolve, transport }))).toMatch(/private_ip|host/);
      expect(calls).toHaveLength(0);
    },
  );

  it("refuses a redirect to the metadata address", async () => {
    const { transport, calls } = fakeTransport({ "https://example.com/go": { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } } });
    expect(await reason(safeFetch("https://example.com/go", { accept: ["html"] }, { resolve, transport }))).toBe("private_ip");
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect to a name that resolves to a private address", async () => {
    const { transport, calls } = fakeTransport({ "https://example.com/go": { status: 301, headers: { location: "http://loop.example/admin" } } });
    expect(await reason(safeFetch("https://example.com/go", { accept: ["html"] }, { resolve, transport }))).toBe("private_ip");
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect to localhost and to another protocol", async () => {
    const a = fakeTransport({ "https://example.com/a": { status: 307, headers: { location: "http://localhost:8080/" } } });
    expect(await reason(safeFetch("https://example.com/a", { accept: ["html"] }, { resolve, transport: a.transport }))).toBe("host");
    const b = fakeTransport({ "https://example.com/b": { status: 302, headers: { location: "file:///etc/passwd" } } });
    expect(await reason(safeFetch("https://example.com/b", { accept: ["html"] }, { resolve, transport: b.transport }))).toBe("protocol");
  });

  it("follows up to 3 redirects, and no more", async () => {
    const hop = (n: number) => `https://example.com/${n}`;
    const routes: Record<string, Reply> = {};
    for (let i = 0; i < 4; i++) routes[hop(i)] = { status: 302, headers: { location: hop(i + 1) } };
    routes[hop(3)] = { body: "end" };
    expect((await safeFetch(hop(0), { accept: ["html"] }, { resolve, transport: fakeTransport(routes).transport })).body.toString()).toBe("end");
    routes[hop(3)] = { status: 302, headers: { location: hop(4) } };
    routes[hop(4)] = { body: "too far" };
    expect(await reason(safeFetch(hop(0), { accept: ["html"] }, { resolve, transport: fakeTransport(routes).transport }))).toBe("redirects");
  });

  it("follows a relative redirect to another public host", async () => {
    const { transport } = fakeTransport({ "https://example.com/x": { status: 301, headers: { location: "https://news.example/story" } }, "https://news.example/story": { body: "story" } });
    expect((await safeFetch("https://example.com/x", { accept: ["html"] }, { resolve, transport })).url).toBe("https://news.example/story");
  });

  it("only accepts the allowed content types", async () => {
    const { transport } = fakeTransport({ "https://example.com/f.pdf": { headers: { "content-type": "application/pdf" } }, "https://example.com/d.json": { headers: { "content-type": "application/json" }, body: "{}" } });
    expect(await reason(safeFetch("https://example.com/f.pdf", { accept: ["html", "json"] }, { resolve, transport }))).toBe("content_type");
    expect(await reason(safeFetch("https://example.com/d.json", { accept: ["html"] }, { resolve, transport }))).toBe("content_type");
    expect((await safeFetch("https://example.com/d.json", { accept: ["json"] }, { resolve, transport })).contentType).toBe("application/json");
  });

  it("caps the body size", async () => {
    const big = "x".repeat(3000);
    const { transport } = fakeTransport({ "https://example.com/big": { body: big }, "https://example.com/said": { headers: { "content-length": "99999999" } } });
    expect(await reason(safeFetch("https://example.com/big", { accept: ["html"], maxBytes: 1000 }, { resolve, transport }))).toBe("too_large");
    expect(await reason(safeFetch("https://example.com/said", { accept: ["html"] }, { resolve, transport }))).toBe("too_large");
  });

  it("sends no cookies or auth headers", async () => {
    let sent: Record<string, string> = {};
    const transport: Transport = async (_url, init) => {
      sent = init.headers;
      return { status: 200, headers: { "content-type": "text/html" }, body: (async function* () {})(), destroy: () => {} };
    };
    await safeFetch("https://example.com/", { accept: ["html"] }, { resolve, transport });
    expect(Object.keys(sent).map((k) => k.toLowerCase()).sort()).toEqual(["accept", "accept-encoding", "accept-language", "user-agent"]);
  });

  it("reports an unknown host and a timeout", async () => {
    expect(await reason(safeFetch("https://nowhere.example/", { accept: ["html"] }, { resolve, transport: fakeTransport({}).transport }))).toBe("dns");
    const slow: Transport = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    expect(await reason(safeFetch("https://example.com/", { accept: ["html"], timeoutMs: 20 }, { resolve, transport: slow }))).toBe("timeout");
  });
});
