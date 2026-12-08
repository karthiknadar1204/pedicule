import { expect, mock, test } from "bun:test";
import http from "node:http";
import net from "node:net";
import {
  allowedFontAuthority,
  createFontProxy,
} from "../../src/lib/seo/font-proxy.mjs";

mock.module("server-only", () => ({}));
const { seoContainerArgs } = await import("../../src/lib/seo/checks");

test("font tunnels accept only the exact two Google authorities on TLS port443", () => {
  expect(allowedFontAuthority("fonts.googleapis.com:443")).toBe(true);
  expect(allowedFontAuthority("fonts.gstatic.com:443")).toBe(true);
  for (const authority of [
    "example.com:443",
    "169.254.169.254:443",
    "127.0.0.1:443",
    "[::1]:443",
    "fonts.googleapis.com:80",
    "fonts.googleapis.com",
    "fonts.googleapis.com.evil.test:443",
    "fonts.googleapis.com:443/path",
    "user@fonts.googleapis.com:443",
    "fonts%2egoogleapis.com:443",
    "fonts.googleapis.com:443\r\nHost: example.com",
    "FONTS.GOOGLEAPIS.COM:443",
  ])
    expect(allowedFontAuthority(authority)).toBe(false);
});

test("build font access uses its internal network and fixed proxy without general DNS", () => {
  const network = {
    networkName: "pedicule-font-fixture",
    proxyUrl: "http://172.28.0.2:3128",
  };
  const build = ["node", "node_modules/next/dist/bin/next", "build"];
  const args = seoContainerArgs(
    "/tmp/site",
    "sha256:pinned",
    "test",
    false,
    build,
    network,
  );
  expect(args[args.indexOf("--network") + 1]).toBe(network.networkName);
  expect(args[args.indexOf("--dns") + 1]).toBe("127.0.0.1");
  expect(args).toContain(`HTTPS_PROXY=${network.proxyUrl}`);
  expect(args).toContain(`HTTP_PROXY=${network.proxyUrl}`);
  expect(args).not.toContain("bridge");
  expect(args).not.toContain("--publish");
  expect(args).not.toContain("--add-host");
  expect(() =>
    seoContainerArgs(
      "/tmp/site",
      "sha256:pinned",
      "test",
      false,
      ["node", "test.js"],
      network,
    ),
  ).toThrow("fixed production build");
  expect(() =>
    seoContainerArgs(
      "/tmp/site",
      "sha256:pinned",
      "test",
      true,
      build,
      network,
    ),
  ).toThrow("fixed production build");
});

test("only the fixed production build receives a nonsecret loopback database configuration", () => {
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "unit-private-database-credential";
  try {
    const build = ["node", "node_modules/next/dist/bin/next", "build"];
    const args = seoContainerArgs(
      "/tmp/site",
      "sha256:pinned",
      "test",
      false,
      build,
    );
    expect(args).toContain(
      "DATABASE_URL=postgresql://build:build@127.0.0.1:1/build",
    );
    expect(args.join(" ")).not.toContain(process.env.DATABASE_URL);
    for (const [install, command] of [
      [true, ["npm", "ci"]],
      [false, ["node", "node_modules/next/dist/bin/next", "typegen"]],
      [false, ["node", "node_modules/typescript/bin/tsc", "--noEmit"]],
      [false, ["node", "node_modules/vitest/vitest.mjs", "run"]],
      [false, ["node", "build.js"]],
    ] satisfies [boolean, string[]][]) {
      const offline = seoContainerArgs(
        "/tmp/site",
        "sha256:pinned",
        "test",
        install,
        command,
      );
      expect(offline.some((arg) => arg.startsWith("DATABASE_URL="))).toBe(
        false,
      );
      expect(offline.join(" ")).not.toContain(process.env.DATABASE_URL);
    }
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  }
});

test("the real proxy rejects ordinary HTTP and nonfont CONNECT requests without upstream access", async () => {
  const server = createFontProxy();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Proxy fixture did not bind");
  try {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      http
        .get(
          {
            host: "127.0.0.1",
            port: address.port,
            path: "http://example.com/",
            agent: false,
          },
          (response) => {
            response.resume();
            response.once("end", () => resolve(response.statusCode));
          },
        )
        .once("error", reject);
    });
    expect(status).toBe(403);
    const denied = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(address.port, "127.0.0.1", () => {
        socket.write(
          "CONNECT 169.254.169.254:443 HTTP/1.1\r\nHost: 169.254.169.254:443\r\n\r\n",
        );
      });
      const chunks: Buffer[] = [];
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.once("end", () => resolve(Buffer.concat(chunks).toString()));
      socket.once("error", reject);
    });
    expect(denied).toContain("403 Forbidden");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
