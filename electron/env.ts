import * as dotenv from "dotenv";
import * as fs from "fs";
import * as path from "path";

export const HYDROTRONICS_ENV_KEYS = [
  "HYDROTRONICS_API_BASE_URL",
  "HYDROTRONICS_API_KEY",
  "HYDROTRONICS_SIGNALR_HUB_URL",
  "HYDROTRONICS_CAMERA_STREAM_URL",
] as const;

export type HydrotronicsEnvKey = (typeof HYDROTRONICS_ENV_KEYS)[number];

export const DEFAULT_API_BASE_URL = "https://api.hydrotronicspro.com";

export interface HydrotronicsEnvConfig {
  apiBaseUrl: string;
  apiKey: string;
  signalrHubUrl: string;
  cameraStreamUrl: string;
}

export interface LoadHydrotronicsEnvOptions {
  cwd?: string;
  extraDirs?: Array<string | undefined | null>;
  env?: NodeJS.ProcessEnv;
}

export function trimEnvValue(value: string | undefined | null): string {
  if (value == null) return "";
  return String(value).replace(/\r/g, "").trim();
}

function uniqueDirs(dirs: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const dir of dirs) {
    if (!dir) continue;
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(resolved);
  }
  return result;
}

function applyEnvFile(
  filePath: string,
  env: NodeJS.ProcessEnv,
  lockedKeys: Set<string>
): void {
  if (!fs.existsSync(filePath)) return;
  const parsed = dotenv.parse(fs.readFileSync(filePath));
  for (const [key, raw] of Object.entries(parsed)) {
    if (lockedKeys.has(key)) continue;
    env[key] = trimEnvValue(raw);
  }
}

export function hydrotronicsEnvSearchDirs(
  options: LoadHydrotronicsEnvOptions = {}
): string[] {
  return uniqueDirs([
    options.cwd ?? process.cwd(),
    ...(options.extraDirs ?? []),
  ]);
}

export function loadHydrotronicsEnv(
  options: LoadHydrotronicsEnvOptions = {}
): HydrotronicsEnvConfig {
  const env = options.env ?? process.env;
  const lockedKeys = new Set<string>();
  for (const key of Object.keys(env)) {
    if (env[key] !== undefined) {
      lockedKeys.add(key);
    }
  }

  for (const dir of hydrotronicsEnvSearchDirs(options)) {
    applyEnvFile(path.join(dir, ".env"), env, lockedKeys);
    applyEnvFile(path.join(dir, ".env.local"), env, lockedKeys);
  }

  for (const key of HYDROTRONICS_ENV_KEYS) {
    if (typeof env[key] === "string") {
      env[key] = trimEnvValue(env[key]);
    }
  }

  return getHydrotronicsConfig(env);
}

export function getHydrotronicsConfig(
  env: NodeJS.ProcessEnv = process.env
): HydrotronicsEnvConfig {
  const apiBaseUrl = (
    trimEnvValue(env.HYDROTRONICS_API_BASE_URL) || DEFAULT_API_BASE_URL
  ).replace(/\/+$/, "");
  const apiKey = trimEnvValue(env.HYDROTRONICS_API_KEY);
  const signalrHubUrl =
    trimEnvValue(env.HYDROTRONICS_SIGNALR_HUB_URL) || `${apiBaseUrl}/hubs/live`;
  const cameraStreamUrl =
    trimEnvValue(env.HYDROTRONICS_CAMERA_STREAM_URL) ||
    `${apiBaseUrl}/api/camera/stream`;
  return { apiBaseUrl, apiKey, signalrHubUrl, cameraStreamUrl };
}

export function electronEnvSearchDirs(): string[] {
  const dirs: string[] = [];
  try {
    // Present only when running inside Electron.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require("electron") as { app?: { getAppPath?: () => string } };
    const appPath = electron.app?.getAppPath?.();
    if (appPath) dirs.push(appPath);
  } catch {
    // Vite, Vitest, and plain Node do not load Electron.
  }
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (typeof resourcesPath === "string" && resourcesPath) {
    dirs.push(resourcesPath);
  }
  if (process.execPath) {
    dirs.push(path.dirname(process.execPath));
  }
  return uniqueDirs(dirs);
}
