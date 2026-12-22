import { DayCode, TimerRuleDto } from "../types/api";

export const ALL_DAYS: DayCode[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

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
 */
export function parseHmsString(hms: string | null | undefined): number {
  if (!hms) return 0;
  const parts = hms.split(":").map((p) => Number(p) || 0);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return h * 3600 + m * 60 + s;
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
export function formatDaysSummary(days: DayCode[] | null): string {
  if (!days || days.length === 0 || days.length === 7) return "Every day";
  const set = new Set(days);
  if (
    days.length === 5 &&
    set.has("mon") &&
    set.has("tue") &&
    set.has("wed") &&
    set.has("thu") &&
    set.has("fri")
  ) {
    return "Weekdays";
  }
  if (days.length === 2 && set.has("sat") && set.has("sun")) {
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

function daysOverlap(a: DayCode[] | null, b: DayCode[] | null): boolean {
  const setA = new Set(a && a.length > 0 ? a : ALL_DAYS);
  const listB = b && b.length > 0 ? b : ALL_DAYS;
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
    (r) => r.id !== candidate.id && r.deviceKind === candidate.deviceKind && r.enabled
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
