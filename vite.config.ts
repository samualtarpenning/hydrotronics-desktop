import type { ProxyOptions } from "vite";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import {
  getHydrotronicsConfig,
  loadHydrotronicsEnv,
} from "./electron/env";

function originOf(rawUrl: string): string {
  return new URL(rawUrl).origin;
}

function pathAndSearch(rawUrl: string, fallback: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.pathname || fallback}${parsed.search}`;
  } catch {
    return fallback;
  }
}

function attachProxyAuth(
  proxy: { on: (event: string, listener: (proxyReq: { setHeader: (name: string, value: string) => void; removeHeader: (name: string) => void }) => void) => void },
  apiKey: string
): void {
  const inject = (proxyReq: {
    setHeader: (name: string, value: string) => void;
    removeHeader: (name: string) => void;
  }) => {
    if (apiKey) {
      proxyReq.setHeader("X-Api-Key", apiKey);
    }
    proxyReq.removeHeader("origin");
    proxyReq.removeHeader("referer");
  };
  proxy.on("proxyReq", inject);
  proxy.on("proxyReqWs", inject);
}

function createProxy(target: string, apiKey: string, ws = false): ProxyOptions {
  return {
    target,
    changeOrigin: true,
    secure: true,
    ws,
    configure(proxy) {
      attachProxyAuth(proxy, apiKey);
    },
  };
}

export default defineConfig(({ mode }) => {
  loadEnv(mode, process.cwd(), "");
  const cfg = loadHydrotronicsEnv({ cwd: process.cwd() });
  const apiOrigin = originOf(cfg.apiBaseUrl);
  const hubOrigin = originOf(cfg.signalrHubUrl);
  const cameraUrl = new URL(cfg.cameraStreamUrl);

  const proxy: Record<string, ProxyOptions> = {};
  if (cameraUrl.origin !== apiOrigin) {
    proxy[cameraUrl.pathname] = createProxy(cameraUrl.origin, cfg.apiKey);
  }
  proxy["/api"] = createProxy(apiOrigin, cfg.apiKey);
  proxy["/hubs"] = createProxy(hubOrigin, cfg.apiKey, true);

  const browserConfig = {
    apiBaseUrl: "",
    signalrHubUrl: pathAndSearch(cfg.signalrHubUrl, "/hubs/live"),
    cameraStreamUrl: pathAndSearch(cfg.cameraStreamUrl, "/api/camera/stream"),
    displayApiBaseUrl: cfg.apiBaseUrl,
    displaySignalrHubUrl: cfg.signalrHubUrl,
    displayCameraStreamUrl: cfg.cameraStreamUrl,
    hasApiKey: Boolean(cfg.apiKey),
  };

  const serveBrowserConfig = (
    req: { url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (body: string) => void },
    next: () => void
  ) => {
    if (req.url?.split("?")[0] !== "/__hydrotronics/config") {
      next();
      return;
    }
    const latest = getHydrotronicsConfig();
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ...browserConfig,
        displayApiBaseUrl: latest.apiBaseUrl,
        displaySignalrHubUrl: latest.signalrHubUrl,
        displayCameraStreamUrl: latest.cameraStreamUrl,
        hasApiKey: Boolean(latest.apiKey),
      })
    );
  };

  return {
    plugins: [
      react(),
      {
        name: "hydrotronics-env-config",
        configureServer(server) {
          server.middlewares.use(serveBrowserConfig);
        },
        configurePreviewServer(server) {
          server.middlewares.use(serveBrowserConfig);
        },
      },
    ],
    base: "./",
    server: {
      port: 5173,
      strictPort: true,
      proxy,
      watch: {
        ignored: ["**/.vs/**", "**/bin/**", "**/obj/**"],
      },
    },
    preview: {
      port: 5173,
      strictPort: true,
      proxy,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
