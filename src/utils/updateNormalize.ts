import {
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateJobListItemDto,
  UpdateJobTargetDto,
  UpdateProgressDto,
  UpdateStage,
  UpdateState,
  UpdateTargetDto,
} from "../types/api";
import { friendlySystemName } from "./updates";
import { normalizeStage } from "./updateJobReducer";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

const STATES = new Set<string>([
  "up-to-date",
  "available",
  "updating",
  "failed",
  "rolled-back",
  "blocked",
  "unknown",
]);

function normalizeState(value: unknown): UpdateState {
  return typeof value === "string" && STATES.has(value) ? (value as UpdateState) : "unknown";
}

export function normalizeUpdateTarget(value: unknown): UpdateTargetDto | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const target = asString(rec.target);
  if (!target) return null;
  return {
    target,
    displayName: friendlySystemName(target, asString(rec.displayName)),
    installMethod: asString(rec.installMethod) ?? undefined,
    currentVersion: rec.currentVersion == null ? null : asString(rec.currentVersion),
    availableVersion: rec.availableVersion == null ? null : asString(rec.availableVersion),
    releaseNotes: rec.releaseNotes == null ? null : asString(rec.releaseNotes),
    releaseUrl: rec.releaseUrl == null ? null : asString(rec.releaseUrl),
    releasedUtc: rec.releasedUtc == null ? null : asString(rec.releasedUtc),
    sizeBytes: asNumber(rec.sizeBytes),
    sha256: rec.sha256 == null ? null : asString(rec.sha256),
    restartRequired: asBool(rec.restartRequired, true),
    online: asBool(rec.online, true),
    lastCheckedUtc: rec.lastCheckedUtc == null ? null : asString(rec.lastCheckedUtc),
    updateState: normalizeState(rec.updateState),
    blockedReason: rec.blockedReason == null ? null : asString(rec.blockedReason),
    managedByServer: rec.managedByServer !== false && target !== "desktop",
  };
}

export function normalizeUpdateInventory(value: unknown): UpdateInventoryDto {
  const rec = asRecord(value) ?? {};
  const rawTargets = Array.isArray(rec.targets)
    ? rec.targets
    : Array.isArray(rec.systems)
      ? rec.systems
      : [];
  return {
    lastCheckedUtc: rec.lastCheckedUtc == null ? null : asString(rec.lastCheckedUtc),
    checkInProgress: asBool(rec.checkInProgress) || asBool(rec.checking),
    activeJobId: rec.activeJobId == null ? null : asString(rec.activeJobId),
    serverHasInternet: rec.serverHasInternet !== false,
    targets: rawTargets.map(normalizeUpdateTarget).filter((item): item is UpdateTargetDto => Boolean(item)),
  };
}

function normalizeJobTarget(value: unknown, index: number): UpdateJobTargetDto | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const target = asString(rec.target);
  if (!target) return null;
  return {
    target,
    order: asNumber(rec.order) ?? index + 1,
    fromVersion: rec.fromVersion == null ? null : asString(rec.fromVersion),
    toVersion: rec.toVersion == null ? null : asString(rec.toVersion),
    stage: normalizeStage(asString(rec.stage) ?? "queued"),
    percent: asNumber(rec.percent),
    message: rec.message == null ? null : asString(rec.message),
    errorCode: rec.errorCode == null ? null : asString(rec.errorCode),
    attempts: asNumber(rec.attempts) ?? undefined,
    startedUtc: rec.startedUtc == null ? null : asString(rec.startedUtc),
    finishedUtc: rec.finishedUtc == null ? null : asString(rec.finishedUtc),
    rolledBackTo: rec.rolledBackTo == null ? null : asString(rec.rolledBackTo),
    seq: asNumber(rec.seq) ?? undefined,
  };
}

export function normalizeUpdateJob(value: unknown): UpdateJobDto | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const jobId = asString(rec.jobId);
  if (!jobId) return null;
  const statusRaw = asString(rec.status) ?? "running";
  const status =
    statusRaw === "queued" ||
    statusRaw === "running" ||
    statusRaw === "succeeded" ||
    statusRaw === "partial" ||
    statusRaw === "failed" ||
    statusRaw === "cancelled"
      ? statusRaw
      : "running";
  const targets = Array.isArray(rec.targets)
    ? rec.targets
        .map((item, index) => normalizeJobTarget(item, index))
        .filter((item): item is UpdateJobTargetDto => Boolean(item))
        .sort((a, b) => a.order - b.order)
    : [];
  return {
    jobId,
    kind: asString(rec.kind) ?? undefined,
    status,
    trigger: asString(rec.trigger) ?? undefined,
    force: asBool(rec.force),
    createdUtc: asString(rec.createdUtc) ?? undefined,
    startedUtc: rec.startedUtc == null ? null : asString(rec.startedUtc),
    finishedUtc: rec.finishedUtc == null ? null : asString(rec.finishedUtc),
    cancelRequested: asBool(rec.cancelRequested),
    seq: asNumber(rec.seq) ?? undefined,
    targets,
  };
}

export function normalizeUpdateJobList(value: unknown): UpdateJobListItemDto[] {
  const rec = asRecord(value);
  const jobs = rec && Array.isArray(rec.jobs) ? rec.jobs : Array.isArray(value) ? value : [];
  const out: UpdateJobListItemDto[] = [];
  for (const item of jobs) {
    const row = asRecord(item);
    const jobId = row ? asString(row.jobId) : null;
    if (!row || !jobId) continue;
    out.push({
      jobId,
      kind: asString(row.kind) ?? undefined,
      status: (asString(row.status) as UpdateJobListItemDto["status"]) ?? "succeeded",
      trigger: asString(row.trigger) ?? undefined,
      createdUtc: asString(row.createdUtc) ?? undefined,
      finishedUtc: row.finishedUtc == null ? null : asString(row.finishedUtc),
    });
  }
  return out;
}

export function normalizeUpdateProgress(value: unknown): UpdateProgressDto | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const jobId = asString(rec.jobId);
  const target = asString(rec.target);
  if (!jobId || !target) return null;
  const errorRec = asRecord(rec.error);
  return {
    jobId,
    target,
    stage: (asString(rec.stage) ?? "queued") as UpdateStage,
    percent: asNumber(rec.percent),
    error: errorRec && asString(errorRec.code) ? { code: asString(errorRec.code)!, message: asString(errorRec.message) ?? undefined } : null,
    seq: asNumber(rec.seq) ?? 0,
    timestampUtc: asString(rec.timestampUtc) ?? new Date().toISOString(),
  };
}
