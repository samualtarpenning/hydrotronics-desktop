import * as http from "http";
import * as https from "https";
import * as net from "net";
import * as tls from "tls";
import { AddressInfo } from "net";
import { Duplex } from "stream";
import { URL } from "url";

export interface ApiProxyOptions {
  apiBaseUrl: string;
  apiKey: string;
  signalrHubUrl?: string;
  cameraStreamUrl?: string;
  host?: string;
  port?: number;
}

export interface ApiProxyHandle {
  host: string;
  port: number;
  origin: string;
  close: () => Promise<void>;
  rewriteToUpstream: (url: string) => string;
}

interface UpstreamTarget {
  origin: string;
  protocol: "http:" | "https:";
  hostname: string;
  port: number;
  hostHeader: string;
}

interface RouteRule {
  pathPrefix: string;
  target: UpstreamTarget;
}

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "proxy-connection",
]);

const STRIP_REQUEST_HEADERS = new Set([
  "host",
  "origin",
  "referer",
  "referrer",
  ...HOP_BY_HOP_HEADERS,
]);

function trimUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function parseTarget(rawUrl: string): { target: UpstreamTarget; pathname: string } {
  const parsed = new URL(rawUrl);
  const protocol = parsed.protocol === "http:" ? "http:" : "https:";
  const port = parsed.port
    ? Number(parsed.port)
    : protocol === "https:"
      ? 443
      : 80;
  const hostHeader =
    (protocol === "https:" && port === 443) || (protocol === "http:" && port === 80)
      ? parsed.hostname
      : `${parsed.hostname}:${port}`;

  return {
    target: {
      origin: `${protocol}//${hostHeader}`,
      protocol,
      hostname: parsed.hostname,
      port,
      hostHeader,
    },
    pathname: parsed.pathname.replace(/\/+$/, "") || "/",
  };
}

function corsOrigin(req: http.IncomingMessage): string {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.length > 0) {
    return origin;
  }
  return "*";
}

function applyCorsHeaders(
  req: http.IncomingMessage,
  headers: http.OutgoingHttpHeaders
): void {
  const origin = corsOrigin(req);
  headers["Access-Control-Allow-Origin"] = origin;
  headers["Access-Control-Allow-Credentials"] = "true";
  headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
  const requested = req.headers["access-control-request-headers"];
  headers["Access-Control-Allow-Headers"] =
    typeof requested === "string" && requested.trim() ? requested : "*";
  headers["Access-Control-Max-Age"] = "86400";
  headers["Access-Control-Expose-Headers"] = "*";
  headers["Vary"] = "Origin";
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value.join(", ");
  return value;
}

function buildForwardHeaders(
  req: http.IncomingMessage,
  target: UpstreamTarget,
  apiKey: string,
  extra?: Record<string, string>
): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = {};
  for (const [rawName, rawValue] of Object.entries(req.headers)) {
    const name = rawName.toLowerCase();
    if (STRIP_REQUEST_HEADERS.has(name)) continue;
    if (rawValue === undefined) continue;
    headers[name] = rawValue;
  }
  headers.host = target.hostHeader;
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  if (extra) {
    for (const [name, value] of Object.entries(extra)) {
      headers[name.toLowerCase()] = value;
    }
  }
  return headers;
}

function copyResponseHeaders(
  req: http.IncomingMessage,
  proxyRes: http.IncomingMessage
): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = {};
  for (const [rawName, rawValue] of Object.entries(proxyRes.headers)) {
    const name = rawName.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(name)) continue;
    if (name.startsWith("access-control-")) continue;
    if (rawValue === undefined) continue;
    headers[name] = rawValue;
  }
  applyCorsHeaders(req, headers);
  return headers;
}

function matchRoute(pathname: string, routes: RouteRule[], fallback: UpstreamTarget): UpstreamTarget {
  let best: RouteRule | null = null;
  for (const route of routes) {
    if (pathname === route.pathPrefix || pathname.startsWith(`${route.pathPrefix}/`)) {
      if (!best || route.pathPrefix.length > best.pathPrefix.length) {
        best = route;
      }
    }
  }
  return best?.target ?? fallback;
}

function destroyQuietly(socket: Duplex | undefined): void {
  if (!socket) return;
  try {
    socket.destroy();
  } catch {
    // Ignore close errors
  }
}

export async function startApiProxy(options: ApiProxyOptions): Promise<ApiProxyHandle> {
  const host = options.host ?? "127.0.0.1";
  const listenPort = options.port ?? 0;
  const apiKey = options.apiKey.trim();
  const apiParsed = parseTarget(trimUrl(options.apiBaseUrl));
  const routes: RouteRule[] = [];

  if (options.signalrHubUrl?.trim()) {
    const hub = parseTarget(trimUrl(options.signalrHubUrl));
    if (hub.target.origin !== apiParsed.target.origin && hub.pathname !== "/") {
      routes.push({ pathPrefix: hub.pathname, target: hub.target });
    }
  }

  if (options.cameraStreamUrl?.trim()) {
    const camera = parseTarget(trimUrl(options.cameraStreamUrl));
    if (camera.target.origin !== apiParsed.target.origin && camera.pathname !== "/") {
      routes.push({ pathPrefix: camera.pathname, target: camera.target });
    }
  }

  const sockets = new Set<Duplex>();

  const server = http.createServer((req, res) => {
    const method = (req.method || "GET").toUpperCase();

    if (method === "OPTIONS") {
      const headers: http.OutgoingHttpHeaders = {};
      applyCorsHeaders(req, headers);
      res.writeHead(204, headers);
      res.end();
      return;
    }

    let requestUrl: URL;
    try {
      requestUrl = new URL(req.url || "/", `http://${host}`);
    } catch {
      const headers: http.OutgoingHttpHeaders = { "Content-Type": "text/plain" };
      applyCorsHeaders(req, headers);
      res.writeHead(400, headers);
      res.end("Bad request");
      return;
    }

    const target = matchRoute(requestUrl.pathname, routes, apiParsed.target);
    const upstreamPath = `${requestUrl.pathname}${requestUrl.search}`;
    const transport = target.protocol === "https:" ? https : http;

    const proxyReq = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: upstreamPath,
        method,
        headers: buildForwardHeaders(req, target, apiKey),
        servername: target.hostname,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, copyResponseHeaders(req, proxyRes));
        proxyRes.pipe(res);
      }
    );

    proxyReq.on("error", (err) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const headers: http.OutgoingHttpHeaders = { "Content-Type": "text/plain" };
      applyCorsHeaders(req, headers);
      res.writeHead(502, headers);
      res.end(`Upstream request failed: ${err.message}`);
    });

    req.on("aborted", () => {
      proxyReq.destroy();
    });
    res.on("close", () => {
      if (!res.writableEnded) {
        proxyReq.destroy();
      }
    });

    req.pipe(proxyReq);
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  server.on("upgrade", (req, clientSocket, head) => {
    const upgrade = headerValue(req.headers.upgrade)?.toLowerCase();
    if (upgrade !== "websocket") {
      clientSocket.destroy();
      return;
    }

    let requestUrl: URL;
    try {
      requestUrl = new URL(req.url || "/", `http://${host}`);
    } catch {
      clientSocket.destroy();
      return;
    }

    const target = matchRoute(requestUrl.pathname, routes, apiParsed.target);
    const upstreamPath = `${requestUrl.pathname}${requestUrl.search}`;
    const connect =
      target.protocol === "https:"
        ? tls.connect({
            host: target.hostname,
            port: target.port,
            servername: target.hostname,
          })
        : net.connect({
            host: target.hostname,
            port: target.port,
          });

    sockets.add(clientSocket);
    sockets.add(connect);

    const cleanup = () => {
      sockets.delete(clientSocket);
      sockets.delete(connect);
      destroyQuietly(clientSocket);
      destroyQuietly(connect);
    };

    clientSocket.on("error", cleanup);
    connect.on("error", cleanup);
    clientSocket.on("close", cleanup);
    connect.on("close", cleanup);

    const onReady = () => {
      const headers = buildForwardHeaders(req, target, apiKey, {
        connection: "Upgrade",
        upgrade: "websocket",
      });

      const lines = [`GET ${upstreamPath} HTTP/1.1`];
      for (const [name, value] of Object.entries(headers)) {
        if (value === undefined) continue;
        const rendered = Array.isArray(value) ? value.join(", ") : String(value);
        lines.push(`${name}: ${rendered}`);
      }
      lines.push("", "");
      connect.write(lines.join("\r\n"));
      if (head && head.length > 0) {
        connect.write(head);
      }

      clientSocket.pipe(connect);
      connect.pipe(clientSocket);
    };

    if (target.protocol === "https:") {
      (connect as tls.TLSSocket).once("secureConnect", onReady);
    } else {
      connect.once("connect", onReady);
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address() as AddressInfo;
  const origin = `http://${host}:${address.port}`;

  const rewriteToUpstream = (rawUrl: string): string => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname !== host && parsed.hostname !== "localhost") {
        return rawUrl;
      }
      if (Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80)) !== address.port) {
        return rawUrl;
      }
      const target = matchRoute(parsed.pathname, routes, apiParsed.target);
      return `${target.origin}${parsed.pathname}${parsed.search}`;
    } catch {
      return rawUrl;
    }
  };

  const close = async (): Promise<void> => {
    for (const socket of sockets) {
      destroyQuietly(socket);
    }
    sockets.clear();
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  };

  return {
    host,
    port: address.port,
    origin,
    close,
    rewriteToUpstream,
  };
}
