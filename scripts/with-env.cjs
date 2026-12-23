const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const HYDROTRONICS_ENV_KEYS = [
  "HYDROTRONICS_API_BASE_URL",
  "HYDROTRONICS_API_KEY",
  "HYDROTRONICS_SIGNALR_HUB_URL",
  "HYDROTRONICS_CAMERA_STREAM_URL",
];

function trimEnvValue(value) {
  if (value == null) return "";
  return String(value).replace(/\r/g, "").trim();
}

function applyEnvFile(filePath, lockedKeys) {
  if (!fs.existsSync(filePath)) return;
  const parsed = dotenv.parse(fs.readFileSync(filePath));
  for (const [key, raw] of Object.entries(parsed)) {
    if (lockedKeys.has(key)) continue;
    process.env[key] = trimEnvValue(raw);
  }
}

function loadEnv() {
  const lockedKeys = new Set(
    Object.keys(process.env).filter((key) => process.env[key] !== undefined)
  );
  const dirs = [process.cwd()];
  for (const dir of dirs) {
    applyEnvFile(path.join(dir, ".env"), lockedKeys);
    applyEnvFile(path.join(dir, ".env.local"), lockedKeys);
  }
  for (const key of HYDROTRONICS_ENV_KEYS) {
    if (typeof process.env[key] === "string") {
      process.env[key] = trimEnvValue(process.env[key]);
    }
  }
}

loadEnv();

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/with-env.cjs <command> [...args]");
  process.exit(1);
}

const child = spawn(args[0], args.slice(1), {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
