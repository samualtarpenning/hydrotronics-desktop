import { app, BrowserWindow, dialog, ipcMain, session } from "electron";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

function loadEnv(): void {
  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(app.getAppPath(), ".env"),
    path.join(path.dirname(process.execPath), ".env"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
  }
  dotenv.config();
}

loadEnv();

const DEFAULT_BASE_URL = "https://api.hydrotronicspro.com";

function getRuntimeConfig() {
  const apiBaseUrl = (process.env.HYDROTRONICS_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const apiKey = process.env.HYDROTRONICS_API_KEY || "";
  const signalrHubUrl =
    process.env.HYDROTRONICS_SIGNALR_HUB_URL || `${apiBaseUrl}/hubs/live`;
  const cameraStreamUrl =
    process.env.HYDROTRONICS_CAMERA_STREAM_URL || `${apiBaseUrl}/api/camera/stream`;
  return { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl };
}

function registerAuthHeaderInterceptor(): void {
  const { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl } = getRuntimeConfig();
  if (!apiKey) return;

  const origins = new Set<string>();
  for (const raw of [apiBaseUrl, signalrHubUrl, cameraStreamUrl]) {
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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#0A0D12",
    title: "Hydrotronics Desktop",
    autoHideMenuBar: true,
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

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("hydrotronics:get-config", () => {
  const { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl } = getRuntimeConfig();
  return {
    apiBaseUrl,
    signalrHubUrl,
    cameraStreamUrl,
    hasApiKey: Boolean(apiKey),
  };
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

      const response = await fetch(payload.url, { headers });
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

app.whenReady().then(() => {
  registerAuthHeaderInterceptor();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
