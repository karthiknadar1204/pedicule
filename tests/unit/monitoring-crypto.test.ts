import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";

mock.module("server-only", () => ({}));
const { decryptProviderSecret, encryptProviderSecret, maskProviderSecret } =
  await import("../../src/lib/monitoring/crypto");
const originalKey = process.env.PROVIDER_ENCRYPTION_KEY;
const unitKey = Buffer.alloc(32, 17).toString("base64url");
beforeEach(() => {
  process.env.PROVIDER_ENCRYPTION_KEY = unitKey;
});
afterAll(() => {
  if (originalKey === undefined) delete process.env.PROVIDER_ENCRYPTION_KEY;
  else process.env.PROVIDER_ENCRYPTION_KEY = originalKey;
});
const context = { workspaceId: "workspace-a", provider: "openai" } as const;

describe("workspace provider credential encryption", () => {
  test("round-trips a secret with a fresh 12-byte IV on every encryption", () => {
    const first = encryptProviderSecret({
      ...context,
      secret: "unit-provider-secret",
    });
    const second = encryptProviderSecret({
      ...context,
      secret: "unit-provider-secret",
    });
    expect(first).not.toBe(second);
    expect(first).not.toContain("unit-provider-secret");
    expect(Buffer.from(first.split(".")[1], "base64url").length).toBe(12);
    expect(decryptProviderSecret({ ...context, ciphertext: first })).toBe(
      "unit-provider-secret",
    );
    expect(decryptProviderSecret({ ...context, ciphertext: second })).toBe(
      "unit-provider-secret",
    );
  });

  test("binds ciphertext to the workspace and credential provider", () => {
    const ciphertext = encryptProviderSecret({
      ...context,
      secret: "unit-provider-secret",
    });
    expect(() =>
      decryptProviderSecret({
        ...context,
        workspaceId: "workspace-b",
        ciphertext,
      }),
    ).toThrow();
    expect(() =>
      decryptProviderSecret({ ...context, provider: "anthropic", ciphertext }),
    ).toThrow();
  });

  test("rejects a changed IV, authentication tag, ciphertext, or encryption key", () => {
    const ciphertext = encryptProviderSecret({
      ...context,
      secret: "unit-provider-secret",
    });
    for (const index of [1, 2, 3]) {
      const parts = ciphertext.split(".");
      const bytes = Buffer.from(parts[index], "base64url");
      bytes[0] ^= 1;
      parts[index] = bytes.toString("base64url");
      expect(() =>
        decryptProviderSecret({ ...context, ciphertext: parts.join(".") }),
      ).toThrow();
    }
    process.env.PROVIDER_ENCRYPTION_KEY = randomBytes(32).toString("base64url");
    expect(() => decryptProviderSecret({ ...context, ciphertext })).toThrow();
  });

  test("rejects malformed envelopes, blank secrets, and invalid key configuration", () => {
    for (const ciphertext of [
      "",
      "v0.a.b.c",
      "v1.a.b.c",
      "v1.a.b.c.extra",
      "v1.$.b.c",
    ]) {
      expect(() => decryptProviderSecret({ ...context, ciphertext })).toThrow();
    }
    expect(() => encryptProviderSecret({ ...context, secret: " " })).toThrow();
    for (const key of [
      "",
      "not-a-key",
      Buffer.alloc(16).toString("base64url"),
    ]) {
      process.env.PROVIDER_ENCRYPTION_KEY = key;
      expect(() =>
        encryptProviderSecret({ ...context, secret: "unit-provider-secret" }),
      ).toThrow();
    }
  });

  test("reveals only a short suffix and never exposes a short key", () => {
    expect(maskProviderSecret("unit-provider-secret")).toBe("••••cret");
    expect(maskProviderSecret("short")).toBe("••••");
    expect(maskProviderSecret("12345678")).toBe("••••");
  });
});
