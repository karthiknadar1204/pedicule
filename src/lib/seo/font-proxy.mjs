import http from "node:http";
import net from "node:net";
import { lookup } from "node:dns/promises";
import { fileURLToPath } from "node:url";

export function allowedFontAuthority(authority) {
  return /^(?:fonts\.googleapis\.com|fonts\.gstatic\.com):443$/.test(authority);
}

function publicAddress(address) {
  if (net.isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export function createFontProxy() {
  const sockets = new Set();
  let transferred = 0;
  const server = http.createServer((_request, response) => {
    response.writeHead(403, { Connection: "close" });
    response.end("Only Google Fonts HTTPS tunnels are permitted.");
  });
  server.maxHeadersCount = 20;
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  server.on("clientError", (_error, socket) => socket.destroy());
  server.on("connection", (socket) => {
    if (sockets.size >= 24) return socket.destroy();
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.setTimeout(30000, () => socket.destroy());
  });
  server.on("connect", async (request, downstream, head) => {
    if (!allowedFontAuthority(request.url ?? "") || transferred >= 24_000_000) {
      downstream.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    let upstream;
    const timer = setTimeout(() => {
      downstream.destroy();
      upstream?.destroy();
    }, 30000);
    const close = () => {
      clearTimeout(timer);
      downstream.destroy();
      upstream?.destroy();
    };
    downstream.once("close", close);
    downstream.once("error", close);
    try {
      const hostname = request.url.slice(0, -4);
      const addresses = await lookup(hostname, { all: true, family: 4 });
      const address = addresses.find((item) => publicAddress(item.address));
      if (!address || downstream.destroyed) return close();
      upstream = net.connect({ host: address.address, port: 443 });
      upstream.once("error", close);
      let connectionBytes = 0;
      const count = (chunk) => {
        connectionBytes += chunk.length;
        transferred += chunk.length;
        if (connectionBytes > 8_000_000 || transferred > 24_000_000) close();
      };
      downstream.on("data", count);
      upstream.on("data", count);
      upstream.once("connect", () => {
        if (downstream.destroyed) return close();
        downstream.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) {
          count(head);
          if (!upstream.destroyed) upstream.write(head);
        }
        downstream.pipe(upstream);
        upstream.pipe(downstream);
      });
      upstream.once("close", close);
    } catch {
      close();
    }
  });
  server.on("close", () => {
    for (const socket of sockets) socket.destroy();
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createFontProxy().listen(3128, "0.0.0.0");
}
