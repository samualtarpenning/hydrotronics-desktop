import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_API_BASE_URL,
  getHydrotronicsConfig,
  loadHydrotronicsEnv,
  trimEnvValue,
} from "../electron/env";

const ENV_KEYS = [
  "HYDROTRONICS_API_BASE_URL",
  "HYDROTRONICS_API_KEY",
  "HYDROTRONICS_SIGNALR_HUB_URL",
  "HYDROTRONICS_CAMERA_STREAM_URL",
] as const;

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "hydrotronics-env-"));
}

describe("Hydrotronics .env loader", () => {
  const original = new Map<string, string | undefined>();
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const previous = original.get(key);
      if (previous === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous;
      }
    }
    original.clear();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function isolateEnv(): void {
    for (const key of ENV_KEYS) {
      original.set(key, process.env[key]);
      delete process.env[key];
    }
  }

  it("trims whitespace and CR characters from loaded values", () => {
    isolateEnv();
    expect(trimEnvValue("  secret-key\r\n")).toBe("secret-key");

    const dir = makeTempDir();
    tempDirs.push(dir);
    fs.writeFileSync(
      path.join(dir, ".env"),
      [
        "HYDROTRONICS_API_BASE_URL=  https://api.example.test/  \r",
        "HYDROTRONICS_API_KEY=  test-key\r",
        "HYDROTRONICS_SIGNALR_HUB_URL=  https://api.example.test/hubs/live \r",
        "HYDROTRONICS_CAMERA_STREAM_URL=  https://api.example.test/api/camera/stream\r",
        "",
      ].join("\n")
    );

    const cfg = loadHydrotronicsEnv({ cwd: dir, extraDirs: [] });
    expect(cfg.apiBaseUrl).toBe("https://api.example.test");
    expect(cfg.apiKey).toBe("test-key");
    expect(cfg.signalrHubUrl).toBe("https://api.example.test/hubs/live");
    expect(cfg.cameraStreamUrl).toBe("https://api.example.test/api/camera/stream");
  });

  it("lets .env.local override .env and keeps explicit shell env vars", () => {
    isolateEnv();
    const dir = makeTempDir();
    tempDirs.push(dir);
    fs.writeFileSync(
      path.join(dir, ".env"),
      "HYDROTRONICS_API_KEY=from-env\nHYDROTRONICS_API_BASE_URL=https://from-env.test\n"
    );
    fs.writeFileSync(
      path.join(dir, ".env.local"),
      "HYDROTRONICS_API_KEY=from-local\n"
    );
    process.env.HYDROTRONICS_API_BASE_URL = "https://from-shell.test";

    const cfg = loadHydrotronicsEnv({ cwd: dir, extraDirs: [] });
    expect(cfg.apiKey).toBe("from-local");
    expect(cfg.apiBaseUrl).toBe("https://from-shell.test");
  });

  it("defaults SignalR and camera URLs from HYDROTRONICS_API_BASE_URL", () => {
    isolateEnv();
    const cfg = getHydrotronicsConfig({
      HYDROTRONICS_API_BASE_URL: "https://api.example.test/",
    });
    expect(cfg.apiBaseUrl).toBe("https://api.example.test");
    expect(cfg.signalrHubUrl).toBe("https://api.example.test/hubs/live");
    expect(cfg.cameraStreamUrl).toBe("https://api.example.test/api/camera/stream");
    expect(getHydrotronicsConfig({}).apiBaseUrl).toBe(DEFAULT_API_BASE_URL);
  });
});
