import {
  formatClock,
  formatDateTime,
  formatMonthDayShort,
  formatZonedTimestamp,
  parseDateTimeLocalInput,
  safeTimeZone,
  toIsoDate,
} from "../utils/format";
import { RangeMode, ReportRange } from "./types";

/** Fixture and catalog default. Live reports use the server zone from AppContext. */
export const DEFAULT_TIMEZONE = "America/Chicago";

export function resolveReportTimeZone(timeZone?: string | null): string {
  return safeTimeZone(timeZone) ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function zonedParts(isoUtc: string, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
} {
  const date = new Date(isoUtc);
  const zone = resolveReportTimeZone(timeZone);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday ?? "",
  };
}

export function zonedDateKey(isoUtc: string, timeZone: string): string {
  return toIsoDate(new Date(isoUtc), resolveReportTimeZone(timeZone));
}

export function formatZonedDate(isoUtc: string, timeZone: string): string {
  return new Date(isoUtc).toLocaleDateString("en-US", {
    timeZone: resolveReportTimeZone(timeZone),
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatZonedDateTime(isoUtc: string, timeZone: string): string {
  return formatDateTime(new Date(isoUtc), resolveReportTimeZone(timeZone));
}

export function formatZonedHour(isoUtc: string, timeZone: string): string {
  return formatClock(new Date(isoUtc), false, resolveReportTimeZone(timeZone));
}

export function formatZonedMonthDay(isoUtc: string, timeZone: string): string {
  return formatMonthDayShort(new Date(isoUtc), resolveReportTimeZone(timeZone));
}

export function formatCsvTimestamp(isoUtc: string, timeZone: string): string {
  return formatZonedTimestamp(new Date(isoUtc), resolveReportTimeZone(timeZone));
}

function utcFromZoned(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const stamp = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return parseDateTimeLocalInput(stamp, resolveReportTimeZone(timeZone)) ?? new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
}

export function startOfZonedDay(isoUtc: string, timeZone: string, hour = 0): Date {
  const parts = zonedParts(isoUtc, timeZone);
  return utcFromZoned(parts.year, parts.month, parts.day, hour, 0, timeZone);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** Next midnight in the server zone. Uses noon ± 12 h so DST days stay aligned. */
export function startOfNextZonedDay(isoUtc: string, timeZone: string): Date {
  const noon = startOfZonedDay(isoUtc, timeZone, 12);
  return startOfZonedDay(new Date(noon.getTime() + 24 * 3_600_000).toISOString(), timeZone);
}

export function previousZonedDayStart(isoUtc: string, timeZone: string): Date {
  const noon = startOfZonedDay(isoUtc, timeZone, 12);
  return startOfZonedDay(new Date(noon.getTime() - 24 * 3_600_000).toISOString(), timeZone);
}

export function zonedDayBounds(dayKey: string, timeZone: string): { from: string; to: string } {
  const [year, month, day] = dayKey.split("-").map(Number);
  const from = utcFromZoned(year, month, day, 0, 0, timeZone);
  const to = startOfNextZonedDay(from.toISOString(), timeZone);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function buildRange(
  mode: RangeMode,
  anchorUtc: string,
  timeZone: string,
  customFrom?: string,
  customTo?: string
): ReportRange {
  const zone = resolveReportTimeZone(timeZone);
  if (mode === "custom" && customFrom && customTo) {
    const from = parseDateTimeLocalInput(customFrom, zone) ?? new Date(customFrom);
    const to = parseDateTimeLocalInput(customTo, zone) ?? new Date(customTo);
    return {
      mode,
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), zone)} – ${formatZonedDate(to.toISOString(), zone)}`,
    };
  }
  const start = startOfZonedDay(anchorUtc, zone);
  if (mode === "week") {
    let from = start;
    for (let i = 0; i < 6; i++) from = previousZonedDayStart(from.toISOString(), zone);
    const to = startOfNextZonedDay(start.toISOString(), zone);
    return {
      mode,
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), zone)} – ${formatZonedDate(start.toISOString(), zone)} · week`,
    };
  }
  if (mode === "month") {
    const parts = zonedParts(start.toISOString(), zone);
    const from = utcFromZoned(parts.year, parts.month, 1, 0, 0, zone);
    const nextMonth = parts.month === 12 ? { year: parts.year + 1, month: 1 } : { year: parts.year, month: parts.month + 1 };
    const to = utcFromZoned(nextMonth.year, nextMonth.month, 1, 0, 0, zone);
    return {
      mode,
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), zone)} · month`,
    };
  }
  const to = startOfNextZonedDay(start.toISOString(), zone);
  return {
    mode: "day",
    fromUtc: start.toISOString(),
    toUtc: to.toISOString(),
    label: `${formatZonedDate(start.toISOString(), zone)} · day`,
  };
}

/** Keep a preset from starting in the future, and never query past `now`. */
export function clampRangeToNow(range: ReportRange, nowUtc: string, timeZone: string): ReportRange {
  const zone = resolveReportTimeZone(timeZone);
  const nowMs = new Date(nowUtc).getTime();
  let fromMs = new Date(range.fromUtc).getTime();
  let toMs = new Date(range.toUtc).getTime();
  if (fromMs > nowMs) {
    return buildRange(range.mode === "custom" ? "day" : range.mode, nowUtc, zone);
  }
  if (toMs > nowMs) toMs = nowMs;
  if (toMs <= fromMs) toMs = Math.min(nowMs, fromMs + 60_000);
  return {
    ...range,
    fromUtc: new Date(fromMs).toISOString(),
    toUtc: new Date(toMs).toISOString(),
  };
}

export function canShiftForward(anchorUtc: string, mode: RangeMode, nowUtc: string, timeZone: string): boolean {
  if (mode === "custom") return false;
  const zone = resolveReportTimeZone(timeZone);
  const next = buildRange(mode, shiftAnchor(anchorUtc, mode, 1, zone), zone);
  return new Date(next.fromUtc).getTime() <= new Date(nowUtc).getTime();
}

export function previousRange(range: ReportRange, timeZone: string): ReportRange {
  const zone = resolveReportTimeZone(timeZone);
  if (range.mode === "week") {
    return buildRange("week", previousZonedDayStart(range.fromUtc, zone).toISOString(), zone);
  }
  if (range.mode === "month") {
    const parts = zonedParts(range.fromUtc, zone);
    const prev = parts.month === 1 ? { year: parts.year - 1, month: 12 } : { year: parts.year, month: parts.month - 1 };
    const anchor = utcFromZoned(prev.year, prev.month, 1, 12, 0, zone);
    return buildRange("month", anchor.toISOString(), zone);
  }
  if (range.mode === "custom") {
    const span = new Date(range.toUtc).getTime() - new Date(range.fromUtc).getTime();
    const to = new Date(range.fromUtc);
    const from = new Date(to.getTime() - span);
    return {
      mode: "custom",
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), zone)} – ${formatZonedDate(to.toISOString(), zone)}`,
    };
  }
  return buildRange("day", previousZonedDayStart(range.fromUtc, zone).toISOString(), zone);
}

export function shiftAnchor(anchorUtc: string, mode: RangeMode, direction: -1 | 1, timeZone: string): string {
  const zone = resolveReportTimeZone(timeZone);
  const start = startOfZonedDay(anchorUtc, zone);
  if (mode === "week") {
    let cursor = start;
    for (let i = 0; i < 7; i++) {
      cursor = direction < 0 ? previousZonedDayStart(cursor.toISOString(), zone) : startOfNextZonedDay(cursor.toISOString(), zone);
    }
    return cursor.toISOString();
  }
  if (mode === "month") {
    const parts = zonedParts(start.toISOString(), zone);
    const month = parts.month + direction;
    const year = month < 1 ? parts.year - 1 : month > 12 ? parts.year + 1 : parts.year;
    const wrapped = month < 1 ? 12 : month > 12 ? 1 : month;
    return utcFromZoned(year, wrapped, 1, 12, 0, zone).toISOString();
  }
  return (direction < 0 ? previousZonedDayStart(start.toISOString(), zone) : startOfNextZonedDay(start.toISOString(), zone)).toISOString();
}

export function enumerateDays(fromUtc: string, toUtc: string, timeZone: string): string[] {
  const zone = resolveReportTimeZone(timeZone);
  const keys: string[] = [];
  let cursor = startOfZonedDay(fromUtc, zone);
  const end = new Date(toUtc).getTime();
  while (cursor.getTime() < end) {
    keys.push(zonedDateKey(cursor.toISOString(), zone));
    cursor = startOfNextZonedDay(cursor.toISOString(), zone);
  }
  return keys;
}

export function hoursBetween(fromUtc: string, toUtc: string): number {
  return Math.max(0, (new Date(toUtc).getTime() - new Date(fromUtc).getTime()) / 3_600_000);
}
