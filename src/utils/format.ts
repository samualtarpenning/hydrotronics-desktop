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

/**
 * Formats a Date into 12-hour time like "12:28 PM".
 */
export function formatClock(date: Date, includeSeconds = false): string {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: true,
  });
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
export function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * Formats a date group label like "TODAY · DEC 22", "YESTERDAY · DEC 21", "SUN · DEC 20".
 */
export function formatDayGroupLabel(date: Date, now: Date): string {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const monthDay = date
    .toLocaleDateString("en-US", { month: "short", day: "numeric" })
    .toUpperCase();
  if (diffDays === 0) return `TODAY · ${monthDay}`;
  if (diffDays === 1) return `YESTERDAY · ${monthDay}`;
  const weekday = date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  return `${weekday} · ${monthDay}`;
}

/**
 * Formats a YYYY-MM-DD local date string.
 */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
