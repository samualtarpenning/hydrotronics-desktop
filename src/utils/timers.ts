import { DayCode, DeviceKind, TimerRuleDto } from "../types/api";
import { canonicalActuatorKind } from "./actuators";

export const ALL_DAYS: DayCode[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const WEEKDAYS: DayCode[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
export const WEEKENDS: DayCode[] = ["Saturday", "Sunday"];

export const DAY_LABELS: Record<DayCode, string> = {
  Monday: "M",
  Tuesday: "T",
  Wednesday: "W",
  Thursday: "T",
  Friday: "F",
  Saturday: "S",
  Sunday: "S",
};

const DAY_ALIASES: Record<string, DayCode> = {
  monday: "Monday",
  mon: "Monday",
  tuesday: "Tuesday",
  tue: "Tuesday",
  tues: "Tuesday",
  wednesday: "Wednesday",
  wed: "Wednesday",
  thursday: "Thursday",
  thu: "Thursday",
  thur: "Thursday",
  thurs: "Thursday",
  friday: "Friday",
  fri: "Friday",
  saturday: "Saturday",
  sat: "Saturday",
  sunday: "Sunday",
  sun: "Sunday",
};

export function normalizeDayName(value: string | null | undefined): DayCode | null {
  if (!value) return null;
  return DAY_ALIASES[value.trim().toLowerCase()] ?? null;
}

/** Accepts full names or abbreviations; returns Monday-first full names, or null for every day. */
export function normalizeDaysOfWeek(days: unknown): DayCode[] | null {
  if (days == null) return null;
  if (!Array.isArray(days) || days.length === 0) return null;
  const set = new Set<DayCode>();
  for (const item of days) {
    if (typeof item !== "string") continue;
    const day = normalizeDayName(item);
    if (day) set.add(day);
  }
  if (set.size === 0 || set.size === 7) return null;
  return ALL_DAYS.filter((d) => set.has(d));
}

export function toFullDayNames(days: DayCode[] | string[] | null | undefined): DayCode[] | null {
  return normalizeDaysOfWeek(days ?? null);
}

export function canonicalTimerDeviceKind(kind: string | null | undefined): DeviceKind {
  const normalized = canonicalActuatorKind(kind);
  if (normalized === "pump" || normalized === "fan" || normalized === "exhaust") return normalized;
  return "lights";
}

export interface HmsParts {
  hours: number;
  minutes: number;
  seconds: number;
}

export function secondsToHms(totalSeconds: number): HmsParts {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return { hours, minutes, seconds };
}

export function hmsToSeconds(parts: HmsParts): number {
  return (
    Math.max(0, Math.floor(parts.hours)) * 3600 +
    Math.max(0, Math.floor(parts.minutes)) * 60 +
    Math.max(0, Math.floor(parts.seconds))
  );
}

export function parseHmsString(hms: string | null | undefined): number {
  if (!hms) return 0;
  const parts = hms.split(":").map((p) => Number(p) || 0);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return h * 3600 + m * 60 + s;
}

export function formatHmsString(totalSeconds: number): string {
  if (totalSeconds >= 86400) return "24:00:00";
  const { hours, minutes, seconds } = secondsToHms(totalSeconds);
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatHm(totalSeconds: number): string {
  if (totalSeconds >= 86400) return "24:00";
  const { hours, minutes } = secondsToHms(totalSeconds);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Accepts "6", "6:30", "630", "06:30:15" and returns seconds, or null if invalid.
 */
export function parseFlexibleTime(text: string): number | null {
  const raw = text.trim();
  if (!raw) return null;
  if (/^\d{1,2}$/.test(raw)) {
    const h = Number(raw);
    if (h > 24) return null;
    return h === 24 ? 86400 : h * 3600;
  }
  if (/^\d{3,4}$/.test(raw)) {
    const padded = raw.padStart(4, "0");
    const h = Number(padded.slice(0, 2));
    const m = Number(padded.slice(2));
    if (h > 23 || m > 59) return null;
    return h * 3600 + m * 60;
  }
  if (/^\d{5,6}$/.test(raw)) {
    const padded = raw.padStart(6, "0");
    const h = Number(padded.slice(0, 2));
    const m = Number(padded.slice(2, 4));
    const s = Number(padded.slice(4));
    if (h > 23 || m > 59 || s > 59) return null;
    return h * 3600 + m * 60 + s;
  }
  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(raw);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = match[3] != null ? Number(match[3]) : 0;
  if (h === 24 && m === 0 && s === 0) return 86400;
  if (h > 23 || m > 59 || s > 59) return null;
  return h * 3600 + m * 60 + s;
}

export function repeatEveryToOffSeconds(onSeconds: number, repeatEverySeconds: number): number {
  return Math.max(1, repeatEverySeconds - onSeconds);
}

export function offSecondsToRepeatEvery(onSeconds: number, offSeconds: number): number {
  return Math.max(1, onSeconds + offSeconds);
}

export function formatDaysSummary(days: DayCode[] | string[] | null): string {
  const normalized = normalizeDaysOfWeek(days);
  if (!normalized || normalized.length === 0 || normalized.length === 7) return "Every day";
  const set = new Set(normalized);
  if (WEEKDAYS.every((d) => set.has(d)) && normalized.length === 5) return "Weekdays";
  if (WEEKENDS.every((d) => set.has(d)) && normalized.length === 2) return "Weekends";
  const names: Record<DayCode, string> = {
    Monday: "Mon",
    Tuesday: "Tue",
    Wednesday: "Wed",
    Thursday: "Thu",
    Friday: "Fri",
    Saturday: "Sat",
    Sunday: "Sun",
  };
  return ALL_DAYS.filter((d) => set.has(d)).map((d) => names[d]).join(", ");
}

export interface TimeSpan {
  start: number;
  end: number;
}

export function windowLengthSeconds(start: number, end: number): number {
  if (start === end) return 0;
  if (end > start) return end - start;
  return 86400 - start + end;
}

export function getRuleActiveSpans(rule: TimerRuleDto): TimeSpan[] {
  const startStr = rule.mode === "Window" ? rule.startTime : rule.windowStart;
  const endStr = rule.mode === "Window" ? rule.endTime : rule.windowEnd;

  if (!startStr || !endStr) {
    return [{ start: 0, end: 86400 }];
  }

  const start = parseHmsString(startStr);
  let end = parseHmsString(endStr);
  if (endStr === "24:00:00" || endStr === "24:00") end = 86400;

  if (start === end) {
    return [{ start: 0, end: 86400 }];
  }
  if (start < end) {
    return [{ start, end }];
  }
  return [
    { start, end: 86400 },
    { start: 0, end },
  ];
}

export function ruleStartSeconds(rule: TimerRuleDto): number {
  if (rule.mode === "Window") return parseHmsString(rule.startTime);
  if (!rule.windowStart) return 0;
  return parseHmsString(rule.windowStart);
}

export function sortRulesByStartTime(rules: TimerRuleDto[]): TimerRuleDto[] {
  return [...rules].sort((a, b) => {
    const delta = ruleStartSeconds(a) - ruleStartSeconds(b);
    if (delta !== 0) return delta;
    return a.name.localeCompare(b.name);
  });
}

function daysOverlap(a: DayCode[] | string[] | null, b: DayCode[] | string[] | null): boolean {
  const setA = new Set(normalizeDaysOfWeek(a) ?? ALL_DAYS);
  const listB = normalizeDaysOfWeek(b) ?? ALL_DAYS;
  return listB.some((d) => setA.has(d));
}

export interface OverlapHit {
  ruleId: string;
  ruleName: string;
  start: number;
  end: number;
}

export interface OverlapResult {
  hasOverlap: boolean;
  message: string;
  overlappingRuleName?: string;
  overlappingRuleId?: string;
  overlapStart?: number;
  overlapEnd?: number;
  hits: OverlapHit[];
}

export function findRuleOverlaps(candidate: TimerRuleDto, siblingRules: TimerRuleDto[]): OverlapHit[] {
  const others = siblingRules.filter(
    (r) =>
      r.id !== candidate.id &&
      canonicalTimerDeviceKind(r.deviceKind) === canonicalTimerDeviceKind(candidate.deviceKind) &&
      r.enabled
  );
  const hits: OverlapHit[] = [];
  if (!candidate.enabled) return hits;
  const candidateSpans = getRuleActiveSpans(candidate);
  for (const other of others) {
    if (!daysOverlap(candidate.daysOfWeek, other.daysOfWeek)) continue;
    const otherSpans = getRuleActiveSpans(other);
    for (const cs of candidateSpans) {
      for (const os of otherSpans) {
        const overlapStart = Math.max(cs.start, os.start);
        const overlapEnd = Math.min(cs.end, os.end);
        if (overlapStart < overlapEnd) {
          hits.push({
            ruleId: other.id,
            ruleName: other.name,
            start: overlapStart,
            end: overlapEnd,
          });
        }
      }
    }
  }
  return hits;
}

/**
 * Overlaps are blocking conflicts. Rules that meet exactly at a boundary do not overlap.
 */
export function checkRuleOverlaps(candidate: TimerRuleDto, siblingRules: TimerRuleDto[]): OverlapResult {
  const others = siblingRules.filter(
    (r) =>
      r.id !== candidate.id &&
      canonicalTimerDeviceKind(r.deviceKind) === canonicalTimerDeviceKind(candidate.deviceKind) &&
      r.enabled
  );
  const hits = findRuleOverlaps(candidate, siblingRules);
  if (hits.length > 0) {
    const hit = hits[0];
    return {
      hasOverlap: true,
      overlappingRuleName: hit.ruleName,
      overlappingRuleId: hit.ruleId,
      overlapStart: hit.start,
      overlapEnd: hit.end,
      hits,
      message: `Overlaps ${hit.ruleName} ${formatHm(hit.start)}–${formatHm(hit.end)}. Shorten one rule or turn one off.`,
    };
  }
  if (others.length === 0) {
    return { hasOverlap: false, message: "No other enabled rules on this device.", hits: [] };
  }
  const firstName = others[0].name;
  return {
    hasOverlap: false,
    overlappingRuleName: firstName,
    message:
      others.length === 1
        ? `No overlap with ${firstName}. The two rules meet at a boundary or run on different days.`
        : `No overlap with ${others.length} rules.`,
    hits: [],
  };
}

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
  let pulses = 0;
  for (const span of spans) {
    const len = span.end - span.start;
    pulses += Math.floor(len / cycle);
    const rem = len % cycle;
    if (rem > 0) pulses += 1;
  }
  const totalOnSeconds = Math.min(activeWindowSeconds, pulses * onSec);
  if (offSec <= 60 && onSec >= 300) {
    const onMins = Math.round(totalOnSeconds / 60);
    const hrs = Math.floor(onMins / 60);
    const rem = onMins % 60;
    const onText = hrs > 0 ? (rem > 0 ? `${hrs} h ${rem} min` : `${hrs} h`) : `${onMins} min`;
    return {
      pulses,
      totalOnSeconds,
      summaryText: `Near-continuous · ${onText} ON per day`,
    };
  }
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

export function formatDurationShort(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} s`;
  if (totalSeconds % 3600 === 0) return `${totalSeconds / 3600} h`;
  if (totalSeconds % 60 === 0) {
    const mins = totalSeconds / 60;
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const { hours, minutes, seconds } = secondsToHms(totalSeconds);
  if (hours > 0) return `${hours} h ${minutes} min ${seconds} s`;
  if (minutes > 0) return `${minutes} min ${seconds} s`;
  return `${seconds} s`;
}

export function ruleSentenceSummary(rule: TimerRuleDto): string {
  const days = formatDaysSummary(rule.daysOfWeek) === "Every day" ? "Daily" : formatDaysSummary(rule.daysOfWeek);
  if (rule.mode === "Interval") {
    const on = rule.onSeconds ?? 0;
    const off = rule.offSeconds ?? 0;
    const window =
      !rule.windowStart || !rule.windowEnd
        ? "all day"
        : `${formatHm(parseHmsString(rule.windowStart))}–${formatHm(parseHmsString(rule.windowEnd))}`;
    return `ON ${formatDurationShort(on)} / OFF ${formatDurationShort(off)} · ${window} · ${days}`;
  }
  return `ON ${formatHm(parseHmsString(rule.startTime))}–${formatHm(parseHmsString(rule.endTime))} · ${days}`;
}

/** v3 snap: 5 min default, Shift = 1 min, Alt = 1 s (no snap). */
export function snapSeconds(
  seconds: number,
  options?: { alt?: boolean; shift?: boolean }
): number {
  const step = options?.alt ? 1 : options?.shift ? 60 : 300;
  const snapped = Math.round(seconds / step) * step;
  return Math.max(0, Math.min(86400, snapped));
}

export const MIN_DRAG_DURATION_SECONDS = 15 * 60;

export function secondsFromPointer(clientX: number, trackLeft: number, trackWidth: number): number {
  if (trackWidth <= 0) return 0;
  const pct = Math.max(0, Math.min(1, (clientX - trackLeft) / trackWidth));
  return pct * 86400;
}

export type DragEdge = "start" | "end" | "move";

export interface WindowDragResult {
  start: number;
  end: number;
}

/**
 * Drag math for a window. Lights start-edge drags keep the day length and move the end with the start.
 */
export function applyWindowDrag(args: {
  start: number;
  end: number;
  pointerSeconds: number;
  edge: DragEdge;
  snap?: { alt?: boolean; shift?: boolean };
  keepLengthOnStart?: boolean;
  grabOffset?: number;
}): WindowDragResult {
  const snapped = snapSeconds(args.pointerSeconds, args.snap);
  const length = windowLengthSeconds(args.start, args.end) || 3600;

  if (args.edge === "start") {
    if (args.keepLengthOnStart) {
      const start = snapped % 86400;
      const end = (start + length) % 86400;
      return { start, end: end === 0 && length === 86400 ? 86400 : end };
    }
    let start = Math.min(snapped, 86399);
    const end = args.end === 0 ? 86400 : args.end;
    if (end > start && end - start < MIN_DRAG_DURATION_SECONDS) {
      start = Math.max(0, end - MIN_DRAG_DURATION_SECONDS);
    }
    return { start, end: args.end };
  }

  if (args.edge === "end") {
    let end = snapped === 0 ? 86400 : snapped;
    if (end > args.start && end - args.start < MIN_DRAG_DURATION_SECONDS) {
      end = Math.min(86400, args.start + MIN_DRAG_DURATION_SECONDS);
    }
    return { start: args.start, end };
  }

  const offset = args.grabOffset ?? 0;
  let start = snapSeconds(args.pointerSeconds - offset, args.snap) % 86400;
  let end = (start + length) % 86400;
  if (length === 86400) {
    start = 0;
    end = 86400;
  }
  return { start, end };
}

export function moveLightsStartKeepingLength(start: number, end: number, nextStart: number): WindowDragResult {
  return applyWindowDrag({
    start,
    end,
    pointerSeconds: nextStart,
    edge: "start",
    keepLengthOnStart: true,
  });
}

export function photoperiodHours(start: number, end: number): number {
  return windowLengthSeconds(start, end) / 3600;
}

export function weekdayFromIsoDate(date: string): DayCode {
  const [y, m, d] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  const idx = utc.getUTCDay(); // 0 Sunday
  const map: DayCode[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return map[idx] ?? "Monday";
}

export function ruleAppliesOnDate(rule: TimerRuleDto, date: string): boolean {
  if (!rule.enabled) return false;
  const days = normalizeDaysOfWeek(rule.daysOfWeek);
  if (!days) return true;
  return days.includes(weekdayFromIsoDate(date));
}

export function emptyRuleDraft(deviceKind: DeviceKind, startSeconds = 8 * 3600, mode: "Window" | "Interval" = "Window"): TimerRuleDto {
  const start = formatHmsString(startSeconds);
  const end = formatHmsString(Math.min(86400, startSeconds + 3600) === 86400 ? 86400 : startSeconds + 3600);
  return {
    id: `draft-${Date.now()}`,
    deviceKind,
    name: mode === "Interval" ? "New interval" : "New window",
    enabled: true,
    mode,
    daysOfWeek: [...ALL_DAYS],
    startTime: mode === "Window" ? start : null,
    endTime: mode === "Window" ? (end === "24:00:00" ? "23:59:59" : end) : null,
    desiredOn: mode === "Window" ? true : null,
    onSeconds: mode === "Interval" ? 45 : null,
    offSeconds: mode === "Interval" ? 855 : null,
    windowStart: mode === "Interval" ? start : null,
    windowEnd: mode === "Interval" ? (end === "24:00:00" ? "23:59:59" : end) : null,
    followPhotoperiod: false,
  };
}

export function cloneRule(rule: TimerRuleDto): TimerRuleDto {
  return {
    ...rule,
    daysOfWeek: rule.daysOfWeek ? [...rule.daysOfWeek] : null,
  };
}

export function rulesEqual(a: TimerRuleDto | null, b: TimerRuleDto | null): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify(normalizeComparable(a)) === JSON.stringify(normalizeComparable(b));
}

function normalizeComparable(rule: TimerRuleDto) {
  return {
    name: rule.name,
    enabled: rule.enabled,
    mode: rule.mode,
    daysOfWeek: normalizeDaysOfWeek(rule.daysOfWeek),
    startTime: rule.startTime,
    endTime: rule.endTime,
    onSeconds: rule.onSeconds,
    offSeconds: rule.offSeconds,
    windowStart: rule.windowStart,
    windowEnd: rule.windowEnd,
    followPhotoperiod: rule.followPhotoperiod,
    deviceKind: canonicalTimerDeviceKind(rule.deviceKind),
  };
}

const RULE_ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Reads conflicting rule ids from a 409 ProblemDetails body. */
export function readConflictingRuleIds(body: string | undefined | null): string[] {
  if (!body) return [];
  try {
    const parsed = JSON.parse(body) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const ids = (parsed as { conflictingRuleIds?: unknown }).conflictingRuleIds;
      if (Array.isArray(ids)) {
        return ids.filter((id): id is string => typeof id === "string" && id.length > 0);
      }
    }
  } catch {
    // Fall through to UUID scan of the raw body.
  }
  return [...new Set(body.match(RULE_ID_RE) ?? [])];
}
