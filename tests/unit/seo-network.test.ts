import { expect, mock, test } from "bun:test";
import { gzipSync } from "node:zlib";
mock.module("server-only", () => ({}));
const {
  createPublicFetcher,
  publicUrl,
  isPublicAddress,
  pinnedPublicRequestOptions,
} = await import("../../src/lib/seo/network");
const address: import("../../src/lib/seo/network").PublicAddress = {
  address: "93.184.216.34",
  family: 4,
};
async function* bytes(value: string | Buffer) {
  yield Buffer.from(value);
}

test("public inspection rejects private, mapped, reserved, credentialed and nonstandard destinations", () => {
  for (const value of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "192.0.2.1",
    "224.0.0.1",
  ])
    expect(isPublicAddress(value)).toBe(false);
  for (const value of [
    "http://localhost/",
    "http://0x7f000001/",
    "http://2130706433/",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
    "file:///etc/passwd",
    "https://service.internal/",
    "http://[::ffff:127.0.0.1]/",
  ])
    expect(() => publicUrl(value)).toThrow();
  expect(publicUrl("https://example.com/faq#section").href).toBe(
    "https://example.com/faq",
  );
});

test("DNS pinning hands only the checked address to transport and rejects mixed private answers", async () => {
  const sent: string[] = [];
  const fetch = createPublicFetcher({
    resolve: async () => [address],
    send: async (url, pinned) => {
      sent.push(`${url.hostname}:${pinned.address}`);
      return {
        status: 200,
        headers: { "content-type": "text/plain" },
        body: bytes("public"),
      };
    },
  });
  expect((await fetch("https://example.com/")).body.toString()).toBe("public");
  expect(sent).toEqual(["example.com:93.184.216.34"]);
  const blocked = createPublicFetcher({
    resolve: async () => [address, { address: "127.0.0.1", family: 4 }],
    send: async () => {
      throw new Error("must not send");
    },
  });
  await expect(blocked("https://example.com/")).rejects.toThrow(
    "exclusively to public",
  );
});

test("each redirect resolves again and cannot rebind to a private address", async () => {
  let lookups = 0,
    sends = 0;
  const fetch = createPublicFetcher({
    resolve: async () =>
      ++lookups === 1 ? [address] : [{ address: "10.0.0.1", family: 4 }],
    send: async () => {
      sends++;
      return { status: 302, headers: { location: "/second" }, body: bytes("") };
    },
  });
  await expect(fetch("https://example.com/")).rejects.toThrow(
    "exclusively to public",
  );
  expect(lookups).toBe(2);
  expect(sends).toBe(1);
});

test("redirect limits, credential redirects and HTTPS downgrades cannot escape the boundary", async () => {
  for (const location of [
    "http://127.0.0.1/",
    "https://user:secret@example.com/",
    "http://example.com/",
  ]) {
    const fetch = createPublicFetcher({
      resolve: async () => [address],
      send: async () => ({
        status: 302,
        headers: { location },
        body: bytes(""),
      }),
    });
    await expect(fetch("https://example.com/")).rejects.toThrow();
  }
  let sends = 0;
  const fetch = createPublicFetcher({
    resolve: async () => [address],
    send: async () => {
      sends++;
      return { status: 302, headers: { location: "/again" }, body: bytes("") };
    },
  });
  await expect(
    fetch("https://example.com/", { maxRedirects: 1 }),
  ).rejects.toThrow("redirect limit");
  expect(sends).toBe(2);
});

test("wire, declared and decompressed response sizes are bounded", async () => {
  const responses: {
    status: number;
    headers: Record<string, string>;
    body: AsyncIterable<Uint8Array>;
  }[] = [
    { status: 200, headers: {}, body: bytes("x".repeat(101)) },
    { status: 200, headers: { "content-length": "200" }, body: bytes("x") },
    {
      status: 200,
      headers: { "content-encoding": "gzip" },
      body: bytes(gzipSync("x".repeat(5000))),
    },
  ];
  for (const response of responses) {
    const fetch = createPublicFetcher({
      resolve: async () => [address],
      send: async () => response,
    });
    await expect(
      fetch("https://example.com/", { maxBytes: 100 }),
    ).rejects.toThrow("size");
  }
});

test("DNS has an absolute deadline and HTTP error pages retain their real status", async () => {
  const stalled = createPublicFetcher({
    resolve: async () => new Promise(() => {}),
    send: async () => {
      throw new Error("not called");
    },
  });
  await expect(
    stalled("https://example.com/", { timeoutMs: 5 }),
  ).rejects.toThrow("timed out");
  const missing = createPublicFetcher({
    resolve: async () => [address],
    send: async () => ({
      status: 404,
      headers: { "content-type": "text/html" },
      body: bytes("<html>Missing</html>"),
    }),
  });
  expect((await missing("https://example.com/")).status).toBe(404);
});

test("native transport connects only to the validated IP while retaining HTTP and TLS hostname identity", () => {
  expect(
    pinnedPublicRequestOptions(new URL("https://example.com/faq"), address),
  ).toMatchObject({
    hostname: address.address,
    family: 4,
    autoSelectFamily: false,
    servername: "example.com",
    agent: false,
    headers: { Host: "example.com" },
  });
});
