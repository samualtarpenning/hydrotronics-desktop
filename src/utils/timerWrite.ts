import { TimerRuleDto, TimerRuleWrite } from "../types/api";
import { canonicalTimerDeviceKind, normalizeDaysOfWeek } from "./timers";

/** Serializes a rule for the live v4.5.2 server: full day names, deviceKind, no actuatorId, no priority. */
export function toTimerRuleWrite(rule: TimerRuleDto | TimerRuleWrite): TimerRuleWrite {
  const deviceKind = canonicalTimerDeviceKind(rule.deviceKind);
  const daysOfWeek = normalizeDaysOfWeek(rule.daysOfWeek);
  const body: TimerRuleWrite = {
    deviceKind,
    name: rule.name.trim() || "Rule",
    enabled: rule.enabled !== false,
    mode: rule.mode === "Interval" ? "Interval" : "Window",
    daysOfWeek,
    followPhotoperiod: rule.followPhotoperiod === true,
  };
  if ("id" in rule && rule.id && !String(rule.id).startsWith("draft-") && !String(rule.id).startsWith("preset-")) {
    body.id = rule.id;
  }
  if (body.mode === "Window") {
    body.startTime = rule.startTime ?? "06:00:00";
    body.endTime = rule.endTime ?? "22:00:00";
    body.desiredOn = rule.desiredOn !== false;
  } else {
    body.onSeconds = Math.max(1, rule.onSeconds ?? 1);
    body.offSeconds = Math.max(1, rule.offSeconds ?? 1);
    const start = rule.windowStart ?? null;
    const end = rule.windowEnd ?? null;
    if (start && end) {
      body.windowStart = start;
      body.windowEnd = end;
    } else {
      body.windowStart = null;
      body.windowEnd = null;
    }
  }
  return body;
}

export function normalizeTimerRule(raw: unknown): TimerRuleDto | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id : null;
  if (!id) return null;
  const mode = String(record.mode ?? "Window").toLowerCase() === "interval" ? "Interval" : "Window";
  return {
    id,
    actuatorId: typeof record.actuatorId === "string" ? record.actuatorId : undefined,
    deviceKind: canonicalTimerDeviceKind(typeof record.deviceKind === "string" ? record.deviceKind : "lights"),
    name: typeof record.name === "string" ? record.name : "Rule",
    enabled: record.enabled !== false,
    priority: typeof record.priority === "number" ? record.priority : 0,
    mode,
    daysOfWeek: normalizeDaysOfWeek(record.daysOfWeek),
    startTime: typeof record.startTime === "string" ? record.startTime : null,
    endTime: typeof record.endTime === "string" ? record.endTime : null,
    desiredOn: typeof record.desiredOn === "boolean" ? record.desiredOn : mode === "Window" ? true : null,
    onSeconds: typeof record.onSeconds === "number" ? record.onSeconds : null,
    offSeconds: typeof record.offSeconds === "number" ? record.offSeconds : null,
    windowStart: typeof record.windowStart === "string" ? record.windowStart : null,
    windowEnd: typeof record.windowEnd === "string" ? record.windowEnd : null,
    followPhotoperiod: record.followPhotoperiod === true,
  };
}

export function normalizeTimerRules(payload: unknown): TimerRuleDto[] {
  if (!Array.isArray(payload)) return [];
  return payload.map(normalizeTimerRule).filter((item): item is TimerRuleDto => item != null);
}
