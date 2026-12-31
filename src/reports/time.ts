import { RangeMode, ReportRange } from "./types";

export const DEFAULT_TIMEZONE = "America/Chicago";

export function zonedParts(isoUtc: string, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
} {
  const date = new Date(isoUtc);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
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
  const parts = zonedParts(isoUtc, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function formatZonedDate(isoUtc: string, timeZone: string): string {
  return new Date(isoUtc).toLocaleDateString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatZonedDateTime(isoUtc: string, timeZone: string): string {
  return new Date(isoUtc).toLocaleString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatZonedHour(isoUtc: string, timeZone: string): string {
  return new Date(isoUtc).toLocaleTimeString("en-US", {
    timeZone,
    hour: "numeric",
    hour12: true,
  });
}

function utcFromZoned(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const parts = zonedParts(guess.toISOString(), timeZone);
  const wanted = Date.UTC(year, month - 1, day, hour, minute, 0);
  const got = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  return new Date(guess.getTime() + (wanted - got));
}

export function startOfZonedDay(isoUtc: string, timeZone: string, hour = 0): Date {
  const parts = zonedParts(isoUtc, timeZone);
  return utcFromZoned(parts.year, parts.month, parts.day, hour, 0, timeZone);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function photoperiodStart(isoUtc: string, timeZone: string): Date {
  const parts = zonedParts(isoUtc, timeZone);
  const startHour = 6;
  if (parts.hour < startHour) {
    const previous = addDays(utcFromZoned(parts.year, parts.month, parts.day, startHour, 0, timeZone), -1);
    return previous;
  }
  return utcFromZoned(parts.year, parts.month, parts.day, startHour, 0, timeZone);
}

export function buildRange(
  mode: RangeMode,
  anchorUtc: string,
  timeZone: string,
  customFrom?: string,
  customTo?: string
): ReportRange {
  if (mode === "custom" && customFrom && customTo) {
    const from = new Date(customFrom);
    const to = new Date(customTo);
    return {
      mode,
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), timeZone)} – ${formatZonedDate(to.toISOString(), timeZone)}`,
    };
  }
  const start = photoperiodStart(anchorUtc, timeZone);
  if (mode === "week") {
    const from = addDays(start, -6);
    const to = addDays(start, 1);
    return {
      mode,
      fromUtc: from.toISOString(),
      toUtc: to.toISOString(),
      label: `${formatZonedDate(from.toISOString(), timeZone)} – ${formatZonedDate(start.toISOString(), timeZone)} · week`,
    };
  }
  const to = addDays(start, 1);
  return {
    mode: "day",
    fromUtc: start.toISOString(),
    toUtc: to.toISOString(),
    label: `${formatZonedDate(start.toISOString(), timeZone)} · day`,
  };
}

export function shiftAnchor(anchorUtc: string, mode: RangeMode, direction: -1 | 1, timeZone: string): string {
  const start = photoperiodStart(anchorUtc, timeZone);
  const days = mode === "week" ? 7 : 1;
  return addDays(start, direction * days).toISOString();
}

export function enumerateDays(fromUtc: string, toUtc: string, timeZone: string): string[] {
  const keys: string[] = [];
  let cursor = photoperiodStart(fromUtc, timeZone);
  const end = new Date(toUtc).getTime();
  while (cursor.getTime() < end) {
    keys.push(zonedDateKey(cursor.toISOString(), timeZone));
    cursor = addDays(cursor, 1);
  }
  return keys;
}

export function hoursBetween(fromUtc: string, toUtc: string): number {
  return Math.max(0, (new Date(toUtc).getTime() - new Date(fromUtc).getTime()) / 3_600_000);
}
