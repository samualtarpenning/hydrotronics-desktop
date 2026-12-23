import { createHash } from "crypto";
import * as http from "http";
import { AddressInfo } from "net";
import { afterEach, describe, expect, it } from "vitest";
import { startApiProxy, ApiProxyHandle } from "../electron/apiProxy";

interface CapturedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function wsAccept(key: string): string {
  return createHash("sha1")
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest("base64");
}

function encodeWsText(payload: string): Buffer {
  const data = Buffer.from(payload, "utf8");
  const frame = Buffer.alloc(2 + data.length);
  frame[0] = 0x81;
  frame[1] = data.length;
  data.copy(frame, 2);
  return frame;
}

function decodeWsFrame(buffer: Buffer): { payload: string; rest: Buffer } | null {
  if (buffer.length < 2) return null;
  const masked = (buffer[1] & 0x80) !== 0;
  let payloadLen = buffer[1] & 0x7f;
  let offset = 2;
  if (payloadLen === 126) {
    if (buffer.length < 4) return null;
    payloadLen = buffer.readUInt16BE(2);
    offset = 4;
  }
  const maskLen = masked ? 4 : 0;
  if (buffer.length < offset + maskLen + payloadLen) return null;
  let payload = buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
  if (masked) {
    const mask = buffer.subarray(offset, offset + 4);
    const unmasked = Buffer.alloc(payloadLen);
    for (let i = 0; i < payloadLen; i++) {
      unmasked[i] = payload[i] ^ mask[i % 4];
    }
    payload = unmasked;
  }
  return {
    payload: payload.toString("utf8"),
    rest: buffer.subarray(offset + maskLen + payloadLen),
  };
}

describe("local API proxy", () => {
  let proxy: ApiProxyHandle | null = null;
  let upstream: http.Server | null = null;

  afterEach(async () => {
    if (proxy) {
      await proxy.close();
      proxy = null;
    }
    if (upstream) {
      await closeServer(upstream);
      upstream = null;
    }
  });

  it("answers OPTIONS preflight with 204 and CORS headers without hitting upstream", async () => {
    let upstreamHits = 0;
    upstream = http.createServer((_req, res) => {
      upstreamHits += 1;
      res.writeHead(500);
      res.end("should not be called");
    });
    const upstreamPort = await listen(upstream);

    proxy = await startApiProxy({
      apiBaseUrl: `http://127.0.0.1:${upstreamPort}`,
      apiKey: "test-key",
    });

    const res = await fetch(`${proxy.origin}/api/readings/current`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "content-type,x-api-key",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(res.headers.get("access-control-allow-methods")).toContain("GET");
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
    expect(res.headers.get("access-control-allow-methods")).toContain("OPTIONS");
    expect(res.headers.get("access-control-max-age")).toBe("86400");
    expect(upstreamHits).toBe(0);
  });

  it("forwards GET/POST path, query, and body, injects X-Api-Key, strips Origin, and returns CORS headers", async () => {
    const captured: CapturedRequest[] = [];
    upstream = http.createServer(async (req, res) => {
      captured.push({
        method: req.method || "",
        url: req.url || "",
        headers: req.headers,
        body: await readBody(req),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    const upstreamPort = await listen(upstream);

    proxy = await startApiProxy({
      apiBaseUrl: `http://127.0.0.1:${upstreamPort}`,
      apiKey: "secret-proxy-key",
    });

    const getRes = await fetch(`${proxy.origin}/api/history?metric=ph&hours=24`, {
      headers: {
        Origin: "http://localhost:5173",
        Referer: "http://localhost:5173/",
        Accept: "application/json",
      },
    });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(getRes.headers.get("access-control-allow-credentials")).toBe("true");
    expect(await getRes.json()).toEqual({ ok: true });

    const postRes = await fetch(`${proxy.origin}/api/actuators/pump/override`, {
      method: "POST",
      headers: {
        Origin: "http://localhost:5173",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ on: true, expiresInSeconds: 30 }),
    });
    expect(postRes.status).toBe(200);

    expect(captured).toHaveLength(2);
    expect(captured[0].method).toBe("GET");
    expect(captured[0].url).toBe("/api/history?metric=ph&hours=24");
    expect(captured[0].headers["x-api-key"]).toBe("secret-proxy-key");
    expect(captured[0].headers.origin).toBeUndefined();
    expect(captured[0].headers.referer).toBeUndefined();

    expect(captured[1].method).toBe("POST");
    expect(captured[1].url).toBe("/api/actuators/pump/override");
    expect(captured[1].headers["x-api-key"]).toBe("secret-proxy-key");
    expect(captured[1].headers.origin).toBeUndefined();
    expect(captured[1].body).toBe(JSON.stringify({ on: true, expiresInSeconds: 30 }));
  });

  it("forwards streaming responses without buffering the full body", async () => {
    let releaseSecondChunk: (() => void) | undefined;
    const secondChunkGate = new Promise<void>((resolve) => {
      releaseSecondChunk = resolve;
    });

    upstream = http.createServer((_req, res) => {
      res.writeHead(200, {
        "Content-Type": "multipart/x-mixed-replace; boundary=frame",
        "Cache-Control": "no-cache",
      });
      res.write("--frame\r\nchunk-one\r\n");
      void secondChunkGate.then(() => {
        res.end("--frame\r\nchunk-two\r\n");
      });
    });
    const upstreamPort = await listen(upstream);

    proxy = await startApiProxy({
      apiBaseUrl: `http://127.0.0.1:${upstreamPort}`,
      apiKey: "stream-key",
    });

    const res = await fetch(`${proxy.origin}/api/camera/stream`, {
      headers: { Origin: "http://localhost:5173" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.body).toBeTruthy();

    const reader = res.body!.getReader();
    const first = await reader.read();
    const firstText = Buffer.from(first.value ?? []).toString("utf8");
    expect(first.done).toBe(false);
    expect(firstText).toContain("chunk-one");
    expect(firstText).not.toContain("chunk-two");

    releaseSecondChunk?.();
    let rest = "";
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      rest += Buffer.from(next.value ?? []).toString("utf8");
    }
    expect(rest).toContain("chunk-two");
  });

  it("tunnels WebSocket upgrades, injects X-Api-Key, and relays frames", async () => {
    let upgradeHeaders: http.IncomingHttpHeaders | null = null;
    const upgradeSockets = new Set<import("stream").Duplex>();

    upstream = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    upstream.on("upgrade", (req, socket, head) => {
      upgradeSockets.add(socket);
      socket.on("close", () => upgradeSockets.delete(socket));
      upgradeHeaders = req.headers;
      const key = String(req.headers["sec-websocket-key"] || "");
      socket.write(
        [
          "HTTP/1.1 101 Switching Protocols",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Accept: ${wsAccept(key)}`,
          "",
          "",
        ].join("\r\n")
      );
      if (head.length > 0) socket.write(head);

      let pending: Buffer = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        pending = Buffer.concat([pending, Buffer.from(chunk)]);
        const decoded = decodeWsFrame(pending);
        if (!decoded) return;
        pending = Buffer.from(decoded.rest);
        socket.write(encodeWsText(`echo:${decoded.payload}`));
      });
    });
    const upstreamPort = await listen(upstream);

    proxy = await startApiProxy({
      apiBaseUrl: `http://127.0.0.1:${upstreamPort}`,
      apiKey: "ws-secret",
      signalrHubUrl: `http://127.0.0.1:${upstreamPort}/hubs/live`,
    });

    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/hubs/live?id=abc`);
    const opened = new Promise<void>((resolve, reject) => {
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", () => reject(new Error("websocket failed")));
    });
    await opened;

    const echoed = new Promise<string>((resolve, reject) => {
      ws.addEventListener("message", (event) => resolve(String(event.data)));
      ws.addEventListener("error", () => reject(new Error("websocket message failed")));
    });
    ws.send("ping-frame");
    await expect(echoed).resolves.toBe("echo:ping-frame");
    const capturedUpgrade = upgradeHeaders as http.IncomingHttpHeaders | null;
    expect(capturedUpgrade?.["x-api-key"]).toBe("ws-secret");
    expect(capturedUpgrade?.origin).toBeUndefined();
    await new Promise<void>((resolve) => {
      ws.addEventListener("close", () => resolve());
      ws.close();
      setTimeout(resolve, 500);
    });
    for (const socket of upgradeSockets) {
      socket.destroy();
    }
    upgradeSockets.clear();
  });
});
