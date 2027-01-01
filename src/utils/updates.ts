import {
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateJobTargetDto,
  UpdateSettingsDto,
  UpdateStage,
  UpdateTargetDto,
} from "../types/api";

export const APP_VERSION = "1.1.0";

export const DEFAULT_UPDATE_SETTINGS: UpdateSettingsDto = {
  autoCheck: "daily",
  installWindow: { start: "02:00", end: "04:00", timeZone: "America/Chicago" },
  autoInstall: false,
  skipWhileActuatorsBusy: true,
  busyPolicy: "wait",
  busyWaitMaxMinutes: 30,
  channel: "stable",
};

const INSTALL_RANK: Record<string, number> = {
  sensor: 1,
  relay: 2,
  camera: 3,
  kiosk: 4,
  timers: 5,
  server: 6,
  desktop: 7,
};

export function targetKind(target: string): string {
  if (target === "server-api" || target === "server") return "server";
  if (target === "timers-service" || target === "timers") return "timers";
  if (target === "kiosk") return "kiosk";
  if (target === "camera") return "camera";
  if (target === "desktop") return "desktop";
  if (target.startsWith("relay-esp:") || target === "relay") return "relay";
  if (target.startsWith("sensor-esp:") || target === "sensor") return "sensor";
  return target;
}

export function friendlySystemName(target: string, displayName?: string | null): string {
  switch (targetKind(target)) {
    case "server":
      return "Server";
    case "timers":
      return "Timers service";
    case "kiosk":
      return "Touchscreen kiosk";
    case "camera":
      return "Camera";
    case "relay":
      return "Relay controller";
    case "sensor":
      return "Sensor controller";
    case "desktop":
      return "This desktop app";
    default:
      return displayName?.trim() || "System";
  }
}

export function isCommitSha(version: string | null | undefined): boolean {
  if (!version) return false;
  const cleaned = version.trim().replace(/^v/i, "");
  return /^[0-9a-f]{7,40}$/i.test(cleaned) && !cleaned.includes(".");
}

export function formatUpdateVersion(version: string | null | undefined): string {
  if (version == null || !String(version).trim()) return "Version unknown";
  const raw = String(version).trim();
  if (isCommitSha(raw)) return raw.replace(/^v/i, "").slice(0, 7);
  const cleaned = raw.replace(/^v/i, "");
  return `v${cleaned}`;
}

export function formatUpdateSize(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatUpdateClock(isoOrDate: string | Date, timeZone = "America/Chicago"): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  });
}

export function formatReleaseDate(iso: string, timeZone = "America/Chicago"): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  });
}

export function parseReleaseNotes(notes: string | null | undefined): string[] {
  if (!notes || !notes.trim()) return [];
  return notes
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*#]+\s*/, "").trim())
    .filter((line) => line.length > 0 && !/^v?\d/.test(line))
    .slice(0, 5);
}

export function isUnsupportedTarget(target: UpdateTargetDto): boolean {
  return target.blockedReason === "UPD_OTA_UNSUPPORTED";
}

export function isDesktopTarget(target: string): boolean {
  return targetKind(target) === "desktop";
}

const UPDATES_CENTER_KINDS = new Set(["server", "timers", "kiosk", "desktop"]);

export function isUpdatesCenterTarget(target: string): boolean {
  return UPDATES_CENTER_KINDS.has(targetKind(target));
}

export function updatesCenterTargets<T extends { target: string }>(targets: T[] | null | undefined): T[] {
  return (targets ?? []).filter((item) => isUpdatesCenterTarget(item.target));
}

export function isInstallableUpdate(target: UpdateTargetDto): boolean {
  if (!isUpdatesCenterTarget(target.target)) return false;
  if (isUnsupportedTarget(target)) return false;
  if (target.updateState !== "available") return false;
  if (isDesktopTarget(target.target)) return true;
  return target.managedByServer !== false;
}

export function availableUpdateCount(
  inventory: UpdateInventoryDto | null,
  desktopReadyToRestart = false
): number {
  if (!inventory) return 0;
  return updatesCenterTargets(inventory.targets).filter((target) => {
    if (!isInstallableUpdate(target)) return false;
    if (isDesktopTarget(target.target) && desktopReadyToRestart) return false;
    return true;
  }).length;
}

export function serverInstallableTargets(inventory: UpdateInventoryDto | null): UpdateTargetDto[] {
  if (!inventory) return [];
  return updatesCenterTargets(inventory.targets).filter(
    (target) => isInstallableUpdate(target) && !isDesktopTarget(target.target)
  );
}

export function sortInstallOrder(targets: string[]): string[] {
  return [...targets].sort((a, b) => {
    const rankA = INSTALL_RANK[targetKind(a)] ?? 50;
    const rankB = INSTALL_RANK[targetKind(b)] ?? 50;
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b);
  });
}

export function isTerminalStage(stage: string | null | undefined): boolean {
  return (
    stage === "done" ||
    stage === "succeeded" ||
    stage === "failed" ||
    stage === "rolled-back" ||
    stage === "skipped"
  );
}

export function isActiveStage(stage: string | null | undefined): boolean {
  return Boolean(stage) && !isTerminalStage(stage) && stage !== "queued";
}

export const STEPPER_STAGES: { id: UpdateStage | "waiting-safe-state"; label: string }[] = [
  { id: "downloading", label: "Downloading" },
  { id: "verifying", label: "Verifying" },
  { id: "waiting-safe-state", label: "Waiting for pumps to finish" },
  { id: "installing", label: "Installing" },
  { id: "restarting", label: "Restarting" },
];

export function isLegacyHealthCheckStage(stage: string | null | undefined): boolean {
  return stage === "health-check" || stage === "health_check";
}

export function displayStepperStage(stage: string): string {
  if (stage === "pushing") return "installing";
  if (isLegacyHealthCheckStage(stage)) return "restarting";
  return stage;
}

export function stepperIndex(stage: string): number {
  const mapped = displayStepperStage(stage);
  return STEPPER_STAGES.findIndex((s) => s.id === mapped);
}

export function stageChipLabel(stage: string, percent: number | null | undefined): string {
  switch (stage) {
    case "queued":
      return "Queued";
    case "downloading":
      return percent != null ? `Downloading ${Math.round(percent)}%` : "Downloading";
    case "verifying":
      return "Verifying";
    case "pushing":
      return percent != null ? `Installing ${Math.round(percent)}%` : "Installing";
    case "waiting-safe-state":
      return "Waiting for pumps to finish";
    case "installing":
      return percent != null ? `Installing ${Math.round(percent)}%` : "Installing";
    case "restarting":
    case "health-check":
    case "health_check":
      return "Restarting";
    case "done":
      return "Done";
    case "failed":
      return "Failed";
    case "rolled-back":
      return "Rolled back";
    case "skipped":
      return "Skipped";
    default:
      return "Updating";
  }
}

export function overallJobProgress(job: UpdateJobDto | null): number {
  const targets = updatesCenterTargets(job?.targets);
  if (!job || targets.length === 0) return 0;
  const weights: Record<string, number> = {
    queued: 0,
    downloading: 0.25,
    verifying: 0.4,
    "waiting-safe-state": 0.45,
    pushing: 0.55,
    installing: 0.7,
    restarting: 0.9,
    "health-check": 0.95,
    health_check: 0.95,
    done: 1,
    failed: 1,
    "rolled-back": 1,
    skipped: 1,
  };
  const total = targets.reduce((sum, target) => {
    const base = weights[target.stage] ?? 0;
    if ((target.stage === "downloading" || target.stage === "installing" || target.stage === "pushing") && target.percent != null) {
      const start = target.stage === "downloading" ? 0.05 : 0.55;
      const span = target.stage === "downloading" ? 0.3 : 0.25;
      return sum + start + (Math.max(0, Math.min(100, target.percent)) / 100) * span;
    }
    return sum + base;
  }, 0);
  return Math.round((total / targets.length) * 100);
}

export function jobIsRunning(job: UpdateJobDto | null): boolean {
  return job?.status === "queued" || job?.status === "running";
}

export function currentJobTarget(job: UpdateJobDto | null): UpdateJobTargetDto | null {
  if (!job) return null;
  return updatesCenterTargets(job.targets).find((target) => isActiveStage(target.stage)) ?? null;
}

export function relayControllerUpdating(job: UpdateJobDto | null): boolean {
  if (!jobIsRunning(job) || !job) return false;
  return job.targets.some(
    (target) => targetKind(target.target) === "relay" && isActiveStage(target.stage)
  );
}

export function settingsFromUnknown(raw: unknown): UpdateSettingsDto {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const autoCheck =
    src.autoCheck === "off" || src.autoCheck === "hourly" || src.autoCheck === "weekly" || src.autoCheck === "daily"
      ? src.autoCheck
      : DEFAULT_UPDATE_SETTINGS.autoCheck;
  let installWindow = DEFAULT_UPDATE_SETTINGS.installWindow;
  if (src.installWindow === null) installWindow = null;
  else if (src.installWindow && typeof src.installWindow === "object") {
    const win = src.installWindow as Record<string, unknown>;
    installWindow = {
      start: typeof win.start === "string" ? win.start : "02:00",
      end: typeof win.end === "string" ? win.end : "04:00",
      timeZone: typeof win.timeZone === "string" ? win.timeZone : "America/Chicago",
    };
  }
  const busyPolicy =
    src.busyPolicy === "skip" || src.busyPolicy === "proceed" || src.busyPolicy === "wait"
      ? src.busyPolicy
      : DEFAULT_UPDATE_SETTINGS.busyPolicy;
  return {
    autoCheck,
    installWindow,
    autoInstall: src.autoInstall === true,
    skipWhileActuatorsBusy: src.skipWhileActuatorsBusy !== false,
    busyPolicy,
    busyWaitMaxMinutes:
      typeof src.busyWaitMaxMinutes === "number" && src.busyWaitMaxMinutes > 0
        ? src.busyWaitMaxMinutes
        : 30,
    channel: "stable",
  };
}

export function formatWindowTime(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!match) return hhmm;
  const hours = Number(match[1]);
  const minutes = match[2];
  const meridiem = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${meridiem}`;
}

export function safetyNotesForTargets(targets: string[]): string[] {
  const kinds = new Set(targets.map(targetKind));
  const notes: string[] = [];
  if (kinds.has("relay")) {
    notes.push(
      "While the relay controller updates, the pump turns off and the other relays go to their safe state. Your schedules resume automatically when it's back."
    );
  }
  if (kinds.has("server") || kinds.has("timers")) {
    notes.push("Timers resume automatically after the restart.");
  }
  if (kinds.has("server")) {
    notes.push("The server restarts last. The app reconnects automatically, usually within a minute.");
  }
  return notes;
}

export function systemChipTarget(
  inventory: UpdateInventoryDto | null,
  kind: "server" | "timers" | "kiosk" | "camera" | "relay" | "sensor" | "desktop"
): UpdateTargetDto | null {
  if (!inventory) return null;
  if (!UPDATES_CENTER_KINDS.has(kind)) return null;
  return (
    inventory.targets.find((target) => targetKind(target.target) === kind && isInstallableUpdate(target)) ??
    null
  );
}

function nonemptyVersion(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

export function serverApiCurrentVersion(inventory: UpdateInventoryDto | null | undefined): string | null {
  const match = inventory?.targets.find((target) => targetKind(target.target) === "server");
  return nonemptyVersion(match?.currentVersion ?? null);
}

export function resolveUniversalServerVersion(opts: {
  serverVersion?: string | null;
  statusVersion?: string | null;
  inventory?: UpdateInventoryDto | null;
  connected?: boolean;
  localVersion?: string | null;
}): string | null {
  const live =
    nonemptyVersion(opts.serverVersion) ??
    nonemptyVersion(opts.statusVersion) ??
    serverApiCurrentVersion(opts.inventory);
  if (live) return live;
  if (opts.connected === false) return nonemptyVersion(opts.localVersion);
  return null;
}

/** Current version for one Updates row. Never substitutes another component's version. */
export function displayCurrentUpdateVersion(version?: string | null): string {
  const chosen = nonemptyVersion(version);
  if (!chosen) return "Installed version unknown";
  return formatUpdateVersion(chosen);
}
