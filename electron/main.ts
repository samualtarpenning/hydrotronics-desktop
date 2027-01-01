import { app, BrowserWindow, dialog, ipcMain, screen, session } from "electron";
import * as fs from "fs";
import * as path from "path";
import { ApiProxyHandle, startApiProxy } from "./apiProxy";
import {
  electronEnvSearchDirs,
  getHydrotronicsConfig,
  loadHydrotronicsEnv,
} from "./env";
import {
  checkDesktopUpdate,
  downloadDesktopUpdate,
  getDesktopUpdateStatus,
  installDesktopUpdate,
  setupDesktopUpdates,
} from "./desktopUpdates";

function loadEnv(): void {
  loadHydrotronicsEnv({
    cwd: process.cwd(),
    extraDirs: [
      app.getAppPath(),
      (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath,
      path.dirname(process.execPath),
      ...electronEnvSearchDirs(),
    ],
  });
}

loadEnv();

function getRuntimeConfig() {
  return getHydrotronicsConfig();
}

function pathAndSearch(rawUrl: string, fallbackPath: string): string {
  try {
    const parsed = new URL(rawUrl);
    const pathName = parsed.pathname || fallbackPath;
    return `${pathName}${parsed.search}`;
  } catch {
    return fallbackPath;
  }
}

let apiProxy: ApiProxyHandle | null = null;

function getRendererConfig() {
  const { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl } = getRuntimeConfig();
  const proxyOrigin = apiProxy?.origin;
  return {
    apiBaseUrl: proxyOrigin ?? apiBaseUrl,
    signalrHubUrl: proxyOrigin
      ? `${proxyOrigin}${pathAndSearch(signalrHubUrl, "/hubs/live")}`
      : signalrHubUrl,
    cameraStreamUrl: proxyOrigin
      ? `${proxyOrigin}${pathAndSearch(cameraStreamUrl, "/api/camera/stream")}`
      : cameraStreamUrl,
    displayApiBaseUrl: apiBaseUrl,
    displaySignalrHubUrl: signalrHubUrl,
    displayCameraStreamUrl: cameraStreamUrl,
    hasApiKey: Boolean(apiKey),
  };
}

function registerAuthHeaderInterceptor(): void {
  const { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl } = getRuntimeConfig();
  if (!apiKey) return;

  const origins = new Set<string>();
  for (const raw of [apiBaseUrl, signalrHubUrl, cameraStreamUrl, apiProxy?.origin]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      origins.add(`${parsed.origin}/*`);
    } catch {
      // Ignore malformed URLs
    }
  }

  if (origins.size === 0) return;

  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: Array.from(origins) },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      requestHeaders["X-Api-Key"] = apiKey;
      callback({ requestHeaders });
    }
  );
}

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let splashPainted = false;

function windowSize(): { width: number; height: number } {
  return { width: 1366, height: 768 };
}

function splashUrl(): string {
  const version = encodeURIComponent(app.getVersion());
  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    return `${devUrl.replace(/\/$/, "")}/splash.html?v=${version}`;
  }
  return `file://${path.join(__dirname, "../dist/splash.html")}?v=${version}`;
}

function createSplashWindow(): void {
  const { width, height } = windowSize();
  const display = screen.getPrimaryDisplay().workArea;
  splashWindow = new BrowserWindow({
    width,
    height,
    x: Math.round(display.x + (display.width - width) / 2),
    y: Math.round(display.y + (display.height - height) / 2),
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: true,
    backgroundColor: "#07090D",
    title: "Hydrotronics",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  void splashWindow.loadURL(splashUrl());
  splashWindow.on("closed", () => {
    splashWindow = null;
  });
}

function revealMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
}

function createWindow(): void {
  splashPainted = false;
  createSplashWindow();
  const { width, height } = windowSize();
  const display = screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    width,
    height,
    x: Math.round(display.x + (display.width - width) / 2),
    y: Math.round(display.y + (display.height - height) / 2),
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: "#07090D",
    title: "Hydrotronics",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.once("ready-to-show", () => {
    if (splashPainted) revealMainWindow();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
  });
}

async function stopApiProxy(): Promise<void> {
  if (!apiProxy) return;
  const current = apiProxy;
  apiProxy = null;
  try {
    await current.close();
  } catch {
    // Ignore shutdown errors
  }
}

ipcMain.handle("hydrotronics:get-config", () => getRendererConfig());
ipcMain.handle("hydrotronics:get-app-version", () => app.getVersion());
ipcMain.on("hydrotronics:splash-painted", () => {
  splashPainted = true;
  revealMainWindow();
});
ipcMain.handle("hydrotronics:desktop-update-status", () => getDesktopUpdateStatus());
ipcMain.handle("hydrotronics:desktop-update-check", () => checkDesktopUpdate());
ipcMain.handle("hydrotronics:desktop-update-download", () => downloadDesktopUpdate());
ipcMain.handle("hydrotronics:desktop-update-install", () => {
  installDesktopUpdate();
});

ipcMain.handle(
  "hydrotronics:export-mp4",
  async (
    event,
    payload: { url: string; defaultFilename: string }
  ): Promise<{ saved: boolean; filePath?: string; error?: string }> => {
    const { apiKey } = getRuntimeConfig();
    const win = BrowserWindow.fromWebContents(event.sender);
    const saveResult = await dialog.showSaveDialog(win ?? mainWindow!, {
      title: "Export Time-lapse MP4",
      defaultPath: payload.defaultFilename || "hydrotronics-timelapse.mp4",
      filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
    });

    if (saveResult.canceled || !saveResult.filePath) {
      return { saved: false };
    }

    try {
      const headers: Record<string, string> = {};
      if (apiKey) headers["X-Api-Key"] = apiKey;

      const exportUrl = apiProxy ? apiProxy.rewriteToUpstream(payload.url) : payload.url;
      const response = await fetch(exportUrl, { headers });
      if (!response.ok) {
        return {
          saved: false,
          error: `Export failed (HTTP ${response.status})`,
        };
      }

      const contentLength = Number(response.headers.get("content-length") || "0");
      const reader = response.body?.getReader();
      if (!reader) {
        const buf = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(saveResult.filePath, buf);
        return { saved: true, filePath: saveResult.filePath };
      }

      const writeStream = fs.createWriteStream(saveResult.filePath);
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          writeStream.write(Buffer.from(value));
          received += value.byteLength;
          if (contentLength > 0) {
            const pct = Math.min(99, Math.round((received / contentLength) * 100));
            event.sender.send("hydrotronics:export-progress", { percent: pct });
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.end(() => resolve());
        writeStream.on("error", reject);
      });

      event.sender.send("hydrotronics:export-progress", { percent: 100 });
      return { saved: true, filePath: saveResult.filePath };
    } catch (err) {
      return {
        saved: false,
        error: err instanceof Error ? err.message : "Export failed",
      };
    }
  }
);

app.whenReady().then(async () => {
  loadEnv();
  const { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl } = getRuntimeConfig();
  apiProxy = await startApiProxy({
    apiBaseUrl,
    apiKey,
    signalrHubUrl,
    cameraStreamUrl,
    host: "127.0.0.1",
    port: 0,
  });

  registerAuthHeaderInterceptor();
  setupDesktopUpdates(() => mainWindow);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  void stopApiProxy();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    void stopApiProxy();
    app.quit();
  }
});
