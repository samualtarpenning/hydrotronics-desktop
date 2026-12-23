import {
  DayCode,
  DeviceKind,
  TimerDevicePreview,
  TimerPreviewResponse,
  TimerPreviewSegment,
  TimerRuleDto,
  TimerRuleWriteRequest,
} from "../types/api";
import { canonicalDeviceKind } from "./actuators";

export const ALL_DAYS: DayCode[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const SERVER_DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export type ServerDayName = (typeof SERVER_DAY_NAMES)[number];

const DAY_NAME_BY_CODE: Record<DayCode, ServerDayName> = {
  sun: "Sunday",
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
};

const DAY_CODE_BY_TOKEN: Record<string, DayCode> = {
  sunday: "sun",
  sun: "sun",
  monday: "mon",
  mon: "mon",
  tuesday: "tue",
  tue: "tue",
  wednesday: "wed",
  wed: "wed",
  thursday: "thu",
  thu: "thu",
  friday: "fri",
  fri: "fri",
  saturday: "sat",
  sat: "sat",
};

export const DAY_LABELS: Record<DayCode, string> = {
  mon: "M",
  tue: "T",
  wed: "W",
  thu: "T",
  fri: "F",
  sat: "S",
  sun: "S",
};

export interface HmsParts {
  hours: number;
  minutes: number;
  seconds: number;
}

/**
 * Converts total seconds (0..86399) to { hours, minutes, seconds }.
 */
export function secondsToHms(totalSeconds: number): HmsParts {
  const clamped = Math.max(0, Math.min(86399, Math.floor(totalSeconds)));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return { hours, minutes, seconds };
}

/**
 * Converts { hours, minutes, seconds } to total seconds.
 */
export function hmsToSeconds(parts: HmsParts): number {
  return (
    Math.max(0, Math.floor(parts.hours)) * 3600 +
    Math.max(0, Math.floor(parts.minutes)) * 60 +
    Math.max(0, Math.floor(parts.seconds))
  );
}

/**
 * Parses "HH:mm:ss" (or "HH:mm") into seconds since midnight.
 * "24:00:00" is the exclusive end of the local day (86400).
 */
export function parseHmsString(hms: string | null | undefined): number {
  if (!hms) return 0;
  const parts = hms.split(":").map((p) => Number(p) || 0);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return Math.max(0, Math.min(86400, h * 3600 + m * 60 + s));
}

export function toUiDayCode(day: string | null | undefined): DayCode | null {
  if (!day) return null;
  return DAY_CODE_BY_TOKEN[day.trim().toLowerCase()] ?? null;
}

export function toServerDayName(day: string | null | undefined): ServerDayName | null {
  const code = toUiDayCode(day);
  return code ? DAY_NAME_BY_CODE[code] : null;
}

export function toUiDaysOfWeek(days: unknown): DayCode[] | null {
  if (days == null) return null;
  if (!Array.isArray(days)) return null;
  const mapped = days
    .map((day) => (typeof day === "string" ? toUiDayCode(day) : null))
    .filter((day): day is DayCode => day != null);
  if (mapped.length === 0) return null;
  return ALL_DAYS.filter((day) => mapped.includes(day));
}

/** Full English names required by live v4.5.2 (`Monday`, not `mon`). */
export function toServerDaysOfWeek(days: unknown): string[] | null {
  const uiDays = toUiDaysOfWeek(days);
  if (!uiDays || uiDays.length === 0) return null;
  return uiDays.map((day) => DAY_NAME_BY_CODE[day]);
}

/**
 * Formats seconds into "HH:mm:ss".
 */
export function formatHmsString(totalSeconds: number): string {
  const { hours, minutes, seconds } = secondsToHms(totalSeconds);
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}

/**
 * Converts UI "Repeat every" (total cycle seconds) and "ON duration" (onSeconds)
 * into backend offSeconds = repeatEvery - onSeconds.
 */
export function repeatEveryToOffSeconds(onSeconds: number, repeatEverySeconds: number): number {
  return Math.max(1, repeatEverySeconds - onSeconds);
}

/**
 * Converts backend onSeconds + offSeconds back into UI "Repeat every" seconds.
 */
export function offSecondsToRepeatEvery(onSeconds: number, offSeconds: number): number {
  return Math.max(1, onSeconds + offSeconds);
}

/**
 * Summarizes selected days into "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri".
 */
export function formatDaysSummary(days: DayCode[] | string[] | null): string {
  const normalized = toUiDaysOfWeek(days);
  if (!normalized || normalized.length === 0 || normalized.length === 7) return "Every day";
  const set = new Set(normalized);
  if (
    normalized.length === 5 &&
    set.has("mon") &&
    set.has("tue") &&
    set.has("wed") &&
    set.has("thu") &&
    set.has("fri")
  ) {
    return "Weekdays";
  }
  if (normalized.length === 2 && set.has("sat") && set.has("sun")) {
    return "Weekends";
  }
  const names: Record<DayCode, string> = {
    mon: "Mon",
    tue: "Tue",
    wed: "Wed",
    thu: "Thu",
    fri: "Fri",
    sat: "Sat",
    sun: "Sun",
  };
  return ALL_DAYS.filter((d) => set.has(d)).map((d) => names[d]).join(", ");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

function normalizeMode(value: unknown): "Window" | "Interval" {
  return String(value ?? "").toLowerCase() === "interval" ? "Interval" : "Window";
}

function previewModeFromSource(
  source: string | null | undefined,
  on: boolean
): TimerPreviewSegment["mode"] {
  const token = (source ?? "").trim().toLowerCase();
  if (token === "overrideon" || token === "manualon" || token === "override_on") return "OverrideOn";
  if (token === "overrideoff" || token === "manualoff" || token === "override_off") return "OverrideOff";
  if (token.includes("override") || token.includes("manual")) {
    return on ? "OverrideOn" : "OverrideOff";
  }
  if (token === "interval") return "Interval";
  return "Window";
}

export function normalizeTimerRule(raw: unknown): TimerRuleDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asString(record.id);
  const deviceKind = canonicalDeviceKind(asString(record.deviceKind) ?? asString(record.kind));
  if (!id || !deviceKind) return null;
  const mode = normalizeMode(record.mode);
  return {
    id,
    actuatorId: asString(record.actuatorId),
    deviceKind,
    name: asString(record.name) ?? "Rule",
    enabled: record.enabled !== false,
    priority: asNumber(record.priority) ?? 0,
    mode,
    daysOfWeek: toUiDaysOfWeek(record.daysOfWeek),
    startTime: asString(record.startTime),
    endTime: asString(record.endTime),
    desiredOn: asBoolean(record.desiredOn),
    onSeconds: asNumber(record.onSeconds),
    offSeconds: asNumber(record.offSeconds),
    windowStart: asString(record.windowStart),
    windowEnd: asString(record.windowEnd),
    followPhotoperiod: record.followPhotoperiod === true,
  };
}

export function normalizeTimerRules(payload: unknown): TimerRuleDto[] {
  if (!Array.isArray(payload)) return [];
  return payload.map(normalizeTimerRule).filter((rule): rule is TimerRuleDto => rule != null);
}

/**
 * Builds the live v4.5.2 write body: deviceKind, full day names, no actuatorId.
 */
export function toTimerRuleWriteRequest(
  rule: Omit<TimerRuleDto, "id"> | TimerRuleDto
): TimerRuleWriteRequest {
  const deviceKind = canonicalDeviceKind(rule.deviceKind) ?? "pump";
  const mode = normalizeMode(rule.mode);
  const body: TimerRuleWriteRequest = {
    deviceKind,
    name: rule.name.trim() || "Rule",
    enabled: rule.enabled,
    priority: rule.priority,
    mode,
    daysOfWeek: toServerDaysOfWeek(rule.daysOfWeek),
    followPhotoperiod: rule.followPhotoperiod === true,
  };

  if (mode === "Window") {
    body.startTime = rule.startTime;
    body.endTime = rule.endTime;
    body.desiredOn = rule.desiredOn !== false;
  } else {
    body.onSeconds = Math.max(1, rule.onSeconds ?? 45);
    body.offSeconds = Math.max(1, rule.offSeconds ?? 855);
    body.windowStart = rule.windowStart;
    body.windowEnd = rule.windowEnd;
    body.desiredOn = null;
  }

  return body;
}

function segmentBounds(record: Record<string, unknown>): { startSecond: number; endSecond: number } | null {
  const startSecond = asNumber(record.startSecond);
  const endSecond = asNumber(record.endSecond);
  if (startSecond != null && endSecond != null && endSecond > startSecond) {
    return {
      startSecond: Math.max(0, Math.min(86400, startSecond)),
      endSecond: Math.max(0, Math.min(86400, endSecond)),
    };
  }
  const startTime = asString(record.startTime);
  const endTime = asString(record.endTime);
  if (!startTime || !endTime) return null;
  const start = parseHmsString(startTime);
  const end = parseHmsString(endTime);
  if (end <= start) return null;
  return { startSecond: start, endSecond: end };
}

function normalizePreviewSegment(raw: unknown): TimerPreviewSegment | null {
  const record = asRecord(raw);
  if (!record) return null;
  const bounds = segmentBounds(record);
  if (!bounds) return null;
  const on =
    asBoolean(record.on) ??
    asBoolean(record.desiredOn) ??
    (previewModeFromSource(asString(record.mode) ?? asString(record.source), true) !== "OverrideOff");
  const source = asString(record.source) ?? asString(record.mode) ?? undefined;
  const mode = previewModeFromSource(asString(record.mode) ?? asString(record.source), on);
  const ruleName = asString(record.ruleName) ?? asString(record.label) ?? undefined;
  return {
    startSecond: bounds.startSecond,
    endSecond: bounds.endSecond,
    on: mode === "OverrideOff" ? false : on,
    mode,
    source,
    ruleId: asString(record.ruleId) ?? undefined,
    ruleName,
    label: asString(record.label) ?? ruleName,
    onSeconds: asNumber(record.onSeconds) ?? undefined,
    offSeconds: asNumber(record.offSeconds) ?? undefined,
  };
}

function normalizePreviewDevice(raw: unknown): TimerDevicePreview | null {
  const record = asRecord(raw);
  if (!record) return null;
  const deviceKind = canonicalDeviceKind(asString(record.deviceKind) ?? asString(record.kind));
  if (!deviceKind) return null;
  const rawSegments = Array.isArray(record.segments)
    ? record.segments
    : Array.isArray(record.intervals)
      ? record.intervals
      : [];
  return {
    deviceKind,
    actuatorId: asString(record.actuatorId) ?? undefined,
    segments: rawSegments
      .map(normalizePreviewSegment)
      .filter((segment): segment is TimerPreviewSegment => segment != null),
    nextChangeAtUtc: asString(record.nextChangeAtUtc),
    nextChangeLabel: asString(record.nextChangeLabel),
  };
}

/** Accepts live `intervals[]` and upcoming `segments[]`, returning one internal model. */
export function normalizeTimerPreview(payload: unknown): TimerPreviewResponse {
  const record = asRecord(payload) ?? {};
  const devices = Array.isArray(record.devices)
    ? record.devices
        .map(normalizePreviewDevice)
        .filter((device): device is TimerDevicePreview => device != null)
    : [];
  return {
    date: asString(record.date) ?? "",
    timeZone: asString(record.timeZone) ?? undefined,
    devices,
  };
}

export function readConflictingRuleIds(body: string | undefined | null): string[] {
  if (!body) return [];
  try {
    const parsed = JSON.parse(body) as unknown;
    const record = asRecord(parsed);
    if (!record) return [];
    const raw = record.conflictingRuleIds ?? record.ConflictingRuleIds;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((id) => (typeof id === "string" ? id.trim() : ""))
      .filter((id) => id.length > 0);
  } catch {
    return [];
  }
}

export function sameDeviceKind(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = canonicalDeviceKind(a);
  const right = canonicalDeviceKind(b);
  return left != null && left === right;
}

export function deviceKindOrFallback(kind: string | null | undefined, fallback: DeviceKind = "pump"): DeviceKind {
  return canonicalDeviceKind(kind) ?? fallback;
}

export interface TimeSpan {
  start: number;
  end: number;
}

/**
 * Expands a rule's active window into 1 or 2 [start, end] spans within [0, 86400].
 * Midnight-crossing windows (e.g. 20:00:00 - 06:00:00) split into [20:00, 24:00] and [00:00, 06:00].
 */
export function getRuleActiveSpans(rule: TimerRuleDto): TimeSpan[] {
  const startStr = rule.mode === "Window" ? rule.startTime : rule.windowStart;
  const endStr = rule.mode === "Window" ? rule.endTime : rule.windowEnd;

  if (!startStr || !endStr) {
    return [{ start: 0, end: 86400 }];
  }

  const start = parseHmsString(startStr);
  const end = parseHmsString(endStr);

  if (start === end) {
    return [{ start: 0, end: 86400 }];
  }
  if (start < end) {
    return [{ start, end }];
  }
  // Crosses midnight
  return [
    { start, end: 86400 },
    { start: 0, end },
  ];
}

function daysOverlap(a: DayCode[] | string[] | null, b: DayCode[] | string[] | null): boolean {
  const left = toUiDaysOfWeek(a);
  const right = toUiDaysOfWeek(b);
  const setA = new Set(left && left.length > 0 ? left : ALL_DAYS);
  const listB = right && right.length > 0 ? right : ALL_DAYS;
  return listB.some((d) => setA.has(d));
}

export interface OverlapResult {
  hasOverlap: boolean;
  message: string;
  overlappingRuleName?: string;
}

/**
 * Checks whether a candidate rule overlaps any other enabled rule on the same device.
 * Overlaps are advisory (amber warning) and do not block saving.
 */
export function checkRuleOverlaps(
  candidate: TimerRuleDto,
  siblingRules: TimerRuleDto[]
): OverlapResult {
  const others = siblingRules.filter(
    (r) => r.id !== candidate.id && sameDeviceKind(r.deviceKind, candidate.deviceKind) && r.enabled
  );

  if (others.length === 0) {
    return { hasOverlap: false, message: "Overlap check · No other enabled rules" };
  }

  const candidateSpans = getRuleActiveSpans(candidate);

  for (const other of others) {
    if (!daysOverlap(candidate.daysOfWeek, other.daysOfWeek)) continue;
    const otherSpans = getRuleActiveSpans(other);

    for (const cs of candidateSpans) {
      for (const os of otherSpans) {
        const overlapStart = Math.max(cs.start, os.start);
        const overlapEnd = Math.min(cs.end, os.end);
        if (overlapStart < overlapEnd) {
          const fmt = (sec: number) => formatHmsString(sec === 86400 ? 0 : sec).slice(0, 5);
          if (other.mode === "Window" && overlapStart === cs.start && overlapEnd === cs.end) {
            return {
              hasOverlap: true,
              overlappingRuleName: other.name,
              message: `Covered by ${other.name} window`,
            };
          }
          return {
            hasOverlap: true,
            overlappingRuleName: other.name,
            message: `Overlaps ${other.name} ${fmt(overlapStart)}–${fmt(overlapEnd)}`,
          };
        }
      }
    }
  }

  const firstName = others[0].name;
  const suffix = others.length === 1 ? `with ${firstName}` : `with ${others.length} rules`;
  return {
    hasOverlap: false,
    message: `Overlap check · No overlap ${suffix}`,
  };
}

/**
 * Computes pulse count and total ON duration per day for a rule preview header.
 */
export function computeRuleDailySummary(rule: TimerRuleDto): {
  pulses: number;
  totalOnSeconds: number;
  summaryText: string;
} {
  const spans = getRuleActiveSpans(rule);
  const activeWindowSeconds = spans.reduce((acc, s) => acc + (s.end - s.start), 0);

  if (rule.mode === "Window") {
    const mins = Math.round(activeWindowSeconds / 60);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    const durText = hrs > 0 ? (remMins > 0 ? `${hrs} h ${remMins} min` : `${hrs} h`) : `${mins} min`;
    return {
      pulses: 1,
      totalOnSeconds: activeWindowSeconds,
      summaryText: `1 window · ${durText} ON per day`,
    };
  }

  const onSec = Math.max(1, rule.onSeconds ?? 45);
  const offSec = Math.max(1, rule.offSeconds ?? 855);
  const cycle = onSec + offSec;
  const pulses = Math.floor(activeWindowSeconds / cycle);
  const totalOnSeconds = pulses * onSec;
  const totalMins = Math.round(totalOnSeconds / 60);
  const onText =
    totalMins >= 60
      ? `${Math.floor(totalMins / 60)} h ${totalMins % 60} min`
      : totalMins > 0
        ? `${totalMins} min`
        : `${totalOnSeconds} s`;

  return {
    pulses,
    totalOnSeconds,
    summaryText: `${pulses} pulses · ${onText} ON per day`,
  };
}
