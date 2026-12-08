import "server-only";
import * as dns from "node:dns/promises";
import * as http from "node:http";
import * as https from "node:https";
import { isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import ipaddr from "ipaddr.js";

export class SeoNetworkError extends Error {}
export type PublicAddress = { address: string; family: 4 | 6 };
export type PublicResponse = {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: Buffer;
};
type TransportResponse = {
  status: number;
  headers: Record<string, string>;
  body: AsyncIterable<Uint8Array>;
};
type PublicTransport = (
  url: URL,
  address: PublicAddress,
  timeoutMs: number,
) => Promise<TransportResponse>;
type PublicResolver = (hostname: string) => Promise<PublicAddress[]>;
type FetchOptions = {
  maxBytes?: number;
  maxRedirects?: number;
  timeoutMs?: number;
  allowUrl?: (url: URL) => boolean;
};

export function isPublicAddress(address: string) {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

export function publicUrl(raw: string | URL) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SeoNetworkError("This public URL is invalid.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port &&
      !(
        (url.protocol === "https:" && url.port === "443") ||
        (url.protocol === "http:" && url.port === "80")
      )) ||
    !host ||
    host.endsWith(".") ||
    /(^|\.)(localhost|local|internal|home|lan|test|invalid)$/i.test(host) ||
    (isIP(host) ? !isPublicAddress(host) : !host.includes("."))
  )
    throw new SeoNetworkError(
      "Only public HTTP or HTTPS URLs on standard ports can be inspected.",
    );
  url.hash = "";
  return url;
}

const resolvePublic: PublicResolver = async (hostname) => {
  const family = isIP(hostname);
  if (family === 4 || family === 6) return [{ address: hostname, family }];
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.flatMap(({ address, family }) =>
    family === 4 || family === 6 ? [{ address, family }] : [],
  );
};

export function pinnedPublicRequestOptions(url: URL, address: PublicAddress) {
  return {
    method: "GET",
    hostname: address.address,
    family: address.family,
    autoSelectFamily: false,
    servername: url.hostname.replace(/^\[|\]$/g, ""),
    agent: false,
    headers: {
      Host: url.host,
      "User-Agent": "Pedicule-SEO-Review/1.0",
      Accept:
        "text/html, text/plain, text/markdown, application/xml;q=0.9, */*;q=0.5",
      "Accept-Encoding": "identity",
    },
  };
}

const sendPublic: PublicTransport = (url, address, timeoutMs) =>
  new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      url,
      pinnedPublicRequestOptions(url, address),
      (response) => {
        const headers: Record<string, string> = {};
        for (const [key, value] of Object.entries(response.headers)) {
          if (value !== undefined)
            headers[key.toLowerCase()] = Array.isArray(value)
              ? value.join(", ")
              : value;
        }
        response.once("end", () => clearTimeout(timer));
        response.once("close", () => clearTimeout(timer));
        resolve({ status: response.statusCode ?? 0, headers, body: response });
      },
    );
    const timer = setTimeout(
      () =>
        request.destroy(new SeoNetworkError("The public request timed out.")),
      timeoutMs,
    );
    request.once("error", () => {
      clearTimeout(timer);
      reject(
        new SeoNetworkError("The public page could not be read securely."),
      );
    });
    request.end();
  });

export function createPublicFetcher({
  resolve = resolvePublic,
  send = sendPublic,
}: {
  resolve?: PublicResolver;
  send?: PublicTransport;
} = {}) {
  return async function fetchPublic(
    raw: string | URL,
    options: FetchOptions = {},
  ): Promise<PublicResponse> {
    const maxBytes = Math.min(
      25_000_000,
      Math.max(1, options.maxBytes ?? 2_000_000),
    );
    const maxRedirects = Math.min(4, Math.max(0, options.maxRedirects ?? 3));
    const deadline =
      Date.now() + Math.min(20_000, Math.max(1, options.timeoutMs ?? 15_000));
    let url = publicUrl(raw);
    for (let hop = 0; ; hop++) {
      if (options.allowUrl && !options.allowUrl(url))
        throw new SeoNetworkError("This request redirected outside its permitted website.");
      const remaining = deadline - Date.now();
      if (remaining <= 0)
        throw new SeoNetworkError("The public request timed out.");
      let timer: ReturnType<typeof setTimeout> | undefined;
      const addresses = await Promise.race([
        resolve(url.hostname.replace(/^\[|\]$/g, "")),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new SeoNetworkError("Public DNS lookup timed out.")),
            remaining,
          );
        }),
      ]).finally(() => clearTimeout(timer));
      if (
        !addresses.length ||
        addresses.some(
          ({ address, family }) =>
            !isPublicAddress(address) || isIP(address) !== family,
        )
      )
        throw new SeoNetworkError(
          "This hostname does not resolve exclusively to public addresses.",
        );
      const address = addresses[0];
      if (!address)
        throw new SeoNetworkError("No public address was available.");
      const response = await send(
        url,
        address,
        Math.max(1, deadline - Date.now()),
      );
      const length = Number(response.headers["content-length"]);
      if (Number.isFinite(length) && length > maxBytes) {
        await response.body[Symbol.asyncIterator]().return?.();
        throw new SeoNetworkError(
          "The public response exceeds the size limit.",
        );
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes || Date.now() > deadline)
          throw new SeoNetworkError(
            "The public response exceeds its size or time limit.",
          );
        chunks.push(Buffer.from(chunk));
      }
      let body = Buffer.concat(chunks);
      const encoding = response.headers["content-encoding"]?.toLowerCase();
      try {
        if (encoding === "gzip")
          body = gunzipSync(body, { maxOutputLength: maxBytes });
        else if (encoding === "br")
          body = brotliDecompressSync(body, { maxOutputLength: maxBytes });
        else if (encoding === "deflate")
          body = inflateSync(body, { maxOutputLength: maxBytes });
        else if (encoding && encoding !== "identity")
          throw new Error("Unsupported encoding");
      } catch {
        throw new SeoNetworkError(
          "The public response encoding is invalid or exceeds the size limit.",
        );
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (hop >= maxRedirects || !response.headers.location)
          throw new SeoNetworkError(
            "The public URL exceeded the redirect limit.",
          );
        const destination = publicUrl(new URL(response.headers.location, url));
        if (url.protocol === "https:" && destination.protocol !== "https:")
          throw new SeoNetworkError(
            "A secure public request cannot redirect to an insecure connection.",
          );
        url = destination;
        continue;
      }
      return {
        url: url.href,
        status: response.status,
        headers: response.headers,
        body,
      };
    }
  };
}

export const safePublicFetch = createPublicFetcher();
