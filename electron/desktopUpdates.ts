import { app, BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";

export interface DesktopUpdateStatus {
  state: "idle" | "checking" | "available" | "downloading" | "ready" | "error" | "unsupported";
  currentVersion: string;
  availableVersion: string | null;
  percent: number | null;
  releaseNotes: string | null;
  errorCode: string | null;
}

let status: DesktopUpdateStatus = {
  state: "idle",
  currentVersion: app.getVersion(),
  availableVersion: null,
  percent: null,
  releaseNotes: null,
  errorCode: null,
};

function emit(win: BrowserWindow | null): void {
  win?.webContents.send("hydrotronics:desktop-update-status", status);
}

function notesFrom(info: { releaseNotes?: unknown }): string | null {
  if (typeof info.releaseNotes === "string") return info.releaseNotes;
  return null;
}

export function getDesktopUpdateStatus(): DesktopUpdateStatus {
  return { ...status, currentVersion: app.getVersion() };
}

export function setupDesktopUpdates(getWindow: () => BrowserWindow | null): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on("checking-for-update", () => {
    status = { ...status, state: "checking", errorCode: null };
    emit(getWindow());
  });
  autoUpdater.on("update-available", (info) => {
    status = {
      ...status,
      state: "available",
      availableVersion: info.version ?? null,
      releaseNotes: notesFrom(info),
      percent: 0,
      errorCode: null,
    };
    emit(getWindow());
  });
  autoUpdater.on("update-not-available", () => {
    status = {
      ...status,
      state: "idle",
      availableVersion: null,
      percent: null,
      errorCode: null,
    };
    emit(getWindow());
  });
  autoUpdater.on("download-progress", (progress) => {
    status = {
      ...status,
      state: "downloading",
      percent: Math.round(progress.percent),
    };
    emit(getWindow());
  });
  autoUpdater.on("update-downloaded", (info) => {
    status = {
      ...status,
      state: "ready",
      availableVersion: info.version ?? status.availableVersion,
      percent: 100,
      releaseNotes: notesFrom(info) ?? status.releaseNotes,
    };
    emit(getWindow());
  });
  autoUpdater.on("error", () => {
    status = { ...status, state: "error", errorCode: "UPD_DOWNLOAD_FAILED" };
    emit(getWindow());
  });
}

export async function checkDesktopUpdate(): Promise<DesktopUpdateStatus> {
  if (!app.isPackaged) {
    status = { ...status, state: "unsupported", currentVersion: app.getVersion() };
    return getDesktopUpdateStatus();
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    status = { ...status, state: "error", errorCode: "UPD_DOWNLOAD_FAILED" };
  }
  return getDesktopUpdateStatus();
}

export async function downloadDesktopUpdate(): Promise<DesktopUpdateStatus> {
  if (!app.isPackaged) {
    status = { ...status, state: "unsupported" };
    return getDesktopUpdateStatus();
  }
  try {
    status = { ...status, state: "downloading", percent: 0 };
    await autoUpdater.downloadUpdate();
  } catch {
    status = { ...status, state: "error", errorCode: "UPD_DOWNLOAD_FAILED" };
  }
  return getDesktopUpdateStatus();
}

export function installDesktopUpdate(): void {
  if (!app.isPackaged) return;
  autoUpdater.quitAndInstall(false, true);
}
