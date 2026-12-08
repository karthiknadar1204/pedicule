import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { CredentialProvider } from "./types";

function encryptionKey() {
  const encoded = process.env.PROVIDER_ENCRYPTION_KEY;
  if (!encoded || !/^[A-Za-z0-9_-]{43}=?$/.test(encoded)) {
    throw new Error(
      "PROVIDER_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.",
    );
  }
  const key = Buffer.from(encoded, "base64url");
  if (key.length !== 32) {
    throw new Error(
      "PROVIDER_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.",
    );
  }
  return key;
}

function additionalData(workspaceId: string, provider: CredentialProvider) {
  return Buffer.from(
    JSON.stringify(["pedicule-provider-v1", workspaceId, provider]),
  );
}

export function encryptProviderSecret({
  secret,
  workspaceId,
  provider,
}: {
  secret: string;
  workspaceId: string;
  provider: CredentialProvider;
}) {
  if (!secret.trim()) throw new Error("An API key is required.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(additionalData(workspaceId, provider));
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptProviderSecret({
  ciphertext,
  workspaceId,
  provider,
}: {
  ciphertext: string;
  workspaceId: string;
  provider: CredentialProvider;
}) {
  const parts = ciphertext.split(".");
  const [version, ivString, tagString, encryptedString] = parts;
  if (
    parts.length !== 4 ||
    version !== "v1" ||
    !ivString ||
    !tagString ||
    !encryptedString ||
    !parts.slice(1).every((part) => /^[A-Za-z0-9_-]+$/.test(part))
  ) {
    throw new Error("The saved API key could not be decrypted.");
  }
  const iv = Buffer.from(ivString, "base64url");
  const tag = Buffer.from(tagString, "base64url");
  if (iv.length !== 12 || tag.length !== 16)
    throw new Error("The saved API key could not be decrypted.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAAD(additionalData(workspaceId, provider));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedString, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("The saved API key could not be decrypted.");
  }
}

export function maskProviderSecret(secret: string) {
  return secret.length > 8 ? `••••${secret.slice(-4)}` : "••••";
}
