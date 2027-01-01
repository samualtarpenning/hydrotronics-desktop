/**
 * Converts Celsius to Fahrenheit.
 */
export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

/**
 * Formats a temperature stored in °C as °F with 1 decimal place.
 */
export function formatTempF(tempC: number | null | undefined): string {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC)) {
    return "—";
  }
  return celsiusToFahrenheit(tempC).toFixed(1);
}

/**
 * Strips build metadata (e.g. "+abc1234" git SHA) from a semantic version string
 * and ensures a clean "vX.Y.Z" prefix.
 */
export function formatServerVersion(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "Server v—";
  const cleaned = raw.trim().split("+")[0].replace(/^v/i, "");
  return `Server v${cleaned}`;
}

/** User-visible universal version, e.g. "v4.6.0". Unknown values render as "v—". */
export function formatUniversalVersion(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "v—";
  const cleaned = raw.trim().split("+")[0].replace(/^v/i, "");
  return cleaned ? `v${cleaned}` : "v—";
}

const zoneCache = new Map<string, string | undefined>();
const partsFormatters = new Map<string, Intl.DateTimeFormat>();
const parseCache = new Map<string, number>();

function formatterKey(timeZone?: string): string {
  return timeZone ?? "";
}

function partsFormatter(timeZone?: string): Intl.DateTimeFormat {
  const key = formatterKey(timeZone);
  const cached = partsFormatters.get(key);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    ...(timeZone ? { timeZone } : {}),
  });
  partsFormatters.set(key, created);
  return created;
}

/** Valid IANA zone, or undefined so callers fall back to the machine zone. */
export function safeTimeZone(timeZone?: string | null): string | undefined {
  if (!timeZone || !timeZone.trim()) return undefined;
  const raw = timeZone.trim();
  if (zoneCache.has(raw)) return zoneCache.get(raw);
  try {
    partsFormatter(raw).format(new Date());
    zoneCache.set(raw, raw);
    return raw;
  } catch {
    zoneCache.set(raw, undefined);
    return undefined;
  }
}

export function resolveServerTimeZone(
  systemTime?: { timezone?: string | null } | null,
  systemStatus?: { timezone?: string | null; time?: { timezone?: string | null } | null } | null
): string | undefined {
  return (
    safeTimeZone(systemTime?.timezone) ??
    safeTimeZone(systemStatus?.timezone) ??
    safeTimeZone(systemStatus?.time?.timezone)
  );
}

function zoneOpts(timeZone?: string | null): { timeZone?: string } {
  const zone = safeTimeZone(timeZone);
  return zone ? { timeZone: zone } : {};
}

/**
 * Formats a Date into 12-hour time like "12:28 PM".
 * Uses the server time zone when one is known; otherwise the machine zone.
 */
export function formatClock(date: Date, includeSeconds = false, timeZone?: string | null): string {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: true,
    ...zoneOpts(timeZone),
  });
}

/** Date and time in the server zone, e.g. "Dec 31, 2026, 4:05 PM". */
export function formatDateTime(date: Date, timeZone?: string | null): string {
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    ...zoneOpts(timeZone),
  });
}

/** Month, day, and clock in the server zone, e.g. "Dec 30 1:13 PM". */
export function formatMonthDayClock(date: Date, timeZone?: string | null): string {
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...zoneOpts(timeZone),
  });
  return `${day} ${formatClock(date, false, timeZone)}`;
}

/** Short month/day in the server zone, e.g. "Dec 31". */
export function formatMonthDayShort(date: Date, timeZone?: string | null): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...zoneOpts(timeZone),
  });
}

export function zonedParts(date: Date, timeZone?: string | null): Record<string, string> {
  const parts = partsFormatter(safeTimeZone(timeZone)).formatToParts(date);
  const out: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") out[part.type] = part.value;
  }
  return out;
}

/** CSV timestamp in the server zone, e.g. "2026-12-31T16:05:00-06:00". */
export function formatZonedTimestamp(date: Date, timeZone?: string | null): string {
  const zone = safeTimeZone(timeZone);
  const parts = zonedParts(date, zone);
  const stamp = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  if (!zone) {
    const offsetMin = -date.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const abs = Math.abs(offsetMin);
    return `${stamp}${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  }
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "shortOffset",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  const match = offset?.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
  if (!match) return `${stamp}Z`;
  return `${stamp}${match[1]}${match[2].padStart(2, "0")}:${(match[3] ?? "00").padStart(2, "0")}`;
}

/** Value for datetime-local inputs, in the server zone. */
export function formatDateTimeLocalInput(date: Date, timeZone?: string | null): string {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function zonedClockParts(
  date: Date,
  timeZone?: string | null
): { hours: number; minutes: number; seconds: number } {
  const parts = zonedParts(date, timeZone);
  return {
    hours: Number(parts.hour),
    minutes: Number(parts.minute),
    seconds: Number(parts.second),
  };
}

/** Interpret a datetime-local value as a wall time in the server zone. */
export function parseDateTimeLocalInput(value: string, timeZone?: string | null): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const zone = safeTimeZone(timeZone);
  if (!zone) {
    const local = new Date(value);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const cacheKey = `${zone}|${value}`;
  const cached = parseCache.get(cacheKey);
  if (cached != null) return new Date(cached);
  const wanted = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    0
  );
  let utc = wanted;
  for (let i = 0; i < 3; i++) {
    const parts = zonedParts(new Date(utc), zone);
    const shown = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    utc += wanted - shown;
  }
  parseCache.set(cacheKey, utc);
  return new Date(utc);
}

/** Relative age such as "4 min ago" for connection meta. */
export function formatRelativeAge(from: Date, now: Date): string {
  const deltaMs = Math.max(0, now.getTime() - from.getTime());
  const minutes = Math.round(deltaMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return "1 hour ago";
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/**
 * Formats bytes into human-readable KB / MB.
 */
export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Formats a short date like "Tue, Dec 22".
 */
export function formatShortDate(date: Date, timeZone?: string | null): string {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...zoneOpts(timeZone),
  });
}

/**
 * Formats a date group label like "TODAY · DEC 22", "YESTERDAY · DEC 21", "SUN · DEC 20".
 */
export function formatDayGroupLabel(date: Date, now: Date, timeZone?: string | null): string {
  const dayKey = (d: Date) => toIsoDate(d, timeZone);
  const diffDays = Math.round(
    (Date.parse(`${dayKey(now)}T00:00:00Z`) - Date.parse(`${dayKey(date)}T00:00:00Z`)) / 86_400_000
  );
  const monthDay = date
    .toLocaleDateString("en-US", { month: "short", day: "numeric", ...zoneOpts(timeZone) })
    .toUpperCase();
  if (diffDays === 0) return `TODAY · ${monthDay}`;
  if (diffDays === 1) return `YESTERDAY · ${monthDay}`;
  const weekday = date.toLocaleDateString("en-US", { weekday: "short", ...zoneOpts(timeZone) }).toUpperCase();
  return `${weekday} · ${monthDay}`;
}

/**
 * Formats a YYYY-MM-DD local date string.
 */
export function toIsoDate(date: Date, timeZone?: string | null): string {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}
