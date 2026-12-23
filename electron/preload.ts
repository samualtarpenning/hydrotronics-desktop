import { contextBridge, ipcRenderer } from "electron";

export interface HydrotronicsDesktopConfig {
  apiBaseUrl: string;
  signalrHubUrl: string;
  cameraStreamUrl: string;
  displayApiBaseUrl?: string;
  displaySignalrHubUrl?: string;
  displayCameraStreamUrl?: string;
  hasApiKey: boolean;
}

contextBridge.exposeInMainWorld("hydrotronics", {
  getConfig: (): Promise<HydrotronicsDesktopConfig> =>
    ipcRenderer.invoke("hydrotronics:get-config"),

  exportMp4: (
    url: string,
    defaultFilename: string
  ): Promise<{ saved: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke("hydrotronics:export-mp4", { url, defaultFilename }),

  onExportProgress: (callback: (percent: number) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: { percent: number }) => {
      callback(data.percent);
    };
    ipcRenderer.on("hydrotronics:export-progress", listener);
    return () => {
      ipcRenderer.removeListener("hydrotronics:export-progress", listener);
    };
  },
});
