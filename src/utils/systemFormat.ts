import { formatTempF } from "./format";

const ZONE_ABBREV: Record<string, string> = {
  "America/Chicago": "CT",
  "America/New_York": "ET",
  "America/Denver": "MT",
  "America/Phoenix": "MST",
  "America/Los_Angeles": "PT",
  "America/Anchorage": "AKT",
  "Pacific/Honolulu": "HT",
  UTC: "UTC",
  "Etc/UTC": "UTC",
};

export function formatVersionHero(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return "v—";
  const cleaned = raw.trim().split("+")[0].replace(/^v/i, "");
  return cleaned ? `v${cleaned}` : "v—";
}

export function extractBuildMetadata(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const meta = raw.trim().split("+")[1]?.trim();
  return meta ? meta : null;
}

export function hostnameFromUrl(url: string | null | undefined): string {
  if (!url || !url.trim()) return "—";
  try {
    const parsed = new URL(url);
    return parsed.hostname || "—";
  } catch {
    return url.replace(/^https?:\/\//i, "").split("/")[0].split("?")[0] || "—";
  }
}

export function hubPathFromUrl(url: string | null | undefined): string {
  if (!url || !url.trim()) return "/hubs/live";
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    return path || "/hubs/live";
  } catch {
    const stripped = url.replace(/^https?:\/\/[^/]+/i, "").split("?")[0];
    return stripped || "/hubs/live";
  }
}

export function isHttpsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return /^https:\/\//i.test(url);
  }
}

export function formatUptime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(" ");
}

export function resolveUptimeSeconds(status: {
  uptimeSeconds?: number;
  serverUptimeSeconds?: number;
  hostUptimeSeconds?: number;
}): number | undefined {
  return status.uptimeSeconds ?? status.serverUptimeSeconds ?? status.hostUptimeSeconds;
}

export function resolveStartedUtc(
  status: { serverStartedUtc?: string },
  serverClock: Date,
  uptimeSeconds: number | undefined
): Date | null {
  if (status.serverStartedUtc) {
    const parsed = Date.parse(status.serverStartedUtc);
    if (!Number.isNaN(parsed)) return new Date(parsed);
  }
  if (uptimeSeconds != null && Number.isFinite(uptimeSeconds)) {
    return new Date(serverClock.getTime() - uptimeSeconds * 1000);
  }
  return null;
}

function safeTimeZone(timeZone: string | undefined): string | undefined {
  if (!timeZone) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return undefined;
  }
}

export function timeZoneAbbreviation(date: Date, timeZone: string | undefined): string {
  const zone = safeTimeZone(timeZone);
  if (!zone) return "";
  if (ZONE_ABBREV[zone]) return ZONE_ABBREV[zone];
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "shortGeneric",
    }).formatToParts(date);
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (name && name.length <= 5 && !name.includes(" ")) return name;
  } catch {
    // Fall through to the IANA tail.
  }
  const tail = zone.split("/").pop();
  return tail ? tail.replace(/_/g, " ") : "";
}

export function formatUtcOffset(date: Date, timeZone: string | undefined): string {
  const zone = safeTimeZone(timeZone);
  if (!zone) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "shortOffset",
    }).formatToParts(date);
    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    const match = raw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
    if (!match) {
      if (/GMT|UTC/i.test(raw) && !/[+-]/.test(raw)) return "UTC+0";
      return raw.replace(/^GMT/i, "UTC");
    }
    const sign = match[1] === "-" ? "−" : "+";
    const hours = String(Number(match[2]));
    const mins = match[3] && match[3] !== "00" ? `:${match[3]}` : "";
    return `UTC${sign}${hours}${mins}`;
  } catch {
    return "";
  }
}

export function formatClockParts(
  date: Date,
  timeZone: string | undefined
): { time: string; meridiem: string; zone: string } {
  const zone = safeTimeZone(timeZone);
  const opts: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    ...(zone ? { timeZone: zone } : {}),
  };
  const formatted = date.toLocaleTimeString("en-US", opts);
  const match = formatted.match(/^(\d{1,2}:\d{2}:\d{2})\s*([AP]M)$/i);
  return {
    time: match?.[1] ?? formatted,
    meridiem: (match?.[2] ?? "").toUpperCase(),
    zone: timeZoneAbbreviation(date, timeZone),
  };
}

export function formatClockWithZone(
  date: Date,
  timeZone: string | undefined,
  includeSeconds = true
): string {
  const zone = safeTimeZone(timeZone);
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: true,
    ...(zone ? { timeZone: zone } : {}),
  });
  const abbr = timeZoneAbbreviation(date, timeZone);
  return abbr ? `${time} ${abbr}` : time;
}

export function formatStartedAt(date: Date | null, timeZone: string | undefined): string {
  if (!date) return "—";
  const zone = safeTimeZone(timeZone);
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(zone ? { timeZone: zone } : {}),
  });
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    ...(zone ? { timeZone: zone } : {}),
  });
  const abbr = timeZoneAbbreviation(date, timeZone);
  return abbr ? `${day} · ${time} ${abbr}` : `${day} · ${time}`;
}

export function formatMonthDay(iso: string | null | undefined, timeZone: string | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const zone = safeTimeZone(timeZone);
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(zone ? { timeZone: zone } : {}),
  });
}

export function formatAge(iso: string | null | undefined, now: Date): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const deltaSec = Math.max(0, Math.round((now.getTime() - ms) / 1000));
  if (deltaSec < 60) return `${deltaSec} s ago`;
  const minutes = Math.round(deltaSec / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} d ago`;
}

export function formatGb(value: number | null | undefined, digits: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatLoadAvg(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(2);
}

export function formatCpuTempF(tempC: number | null | undefined): string {
  const formatted = formatTempF(tempC);
  return formatted === "—" ? "—" : formatted;
}

export type HealthTone = "ok" | "warn" | "critical" | "none";

export interface HealthPill {
  label: string;
  tone: HealthTone;
}

export function cpuHealthPill(
  tempC: number | null | undefined,
  throttled?: boolean
): HealthPill | null {
  if (throttled) return { label: "THROTTLED", tone: "warn" };
  if (tempC == null || !Number.isFinite(tempC)) return null;
  const f = (tempC * 9) / 5 + 32;
  if (f >= 158) return { label: "HOT", tone: "critical" };
  if (f >= 140) return { label: "WARM", tone: "warn" };
  return { label: "OK", tone: "ok" };
}

export function memoryHealthPill(usedPercent: number | null | undefined): HealthPill | null {
  if (usedPercent == null || !Number.isFinite(usedPercent)) return null;
  if (usedPercent > 90) return { label: "CRITICAL", tone: "critical" };
  if (usedPercent >= 75) return { label: "HIGH", tone: "warn" };
  return { label: "OK", tone: "ok" };
}

export function diskHealthPill(
  usedPercent: number | null | undefined,
  readOnly?: boolean
): HealthPill | null {
  if (readOnly) return { label: "READ-ONLY", tone: "critical" };
  if (usedPercent == null || !Number.isFinite(usedPercent)) return null;
  if (usedPercent > 90) return { label: "CRITICAL", tone: "critical" };
  if (usedPercent >= 80) return { label: "HIGH", tone: "warn" };
  return { label: "OK", tone: "ok" };
}

export function overallHealthPill(
  health: string | null | undefined
): HealthPill | null {
  if (!health) return null;
  const key = health.toLowerCase();
  if (key === "ok" || key === "healthy") return { label: "HEALTHY", tone: "ok" };
  if (key === "warning" || key === "warn") return { label: "WARNING", tone: "warn" };
  if (key === "critical") return { label: "CRITICAL", tone: "critical" };
  return { label: health.toUpperCase(), tone: "none" };
}

export interface MemoryUsage {
  usedGb: number;
  totalGb: number;
  freeGb: number;
  usedPercent: number;
}

export function deriveMemoryUsage(
  totalMb: number | null | undefined,
  usedPercent: number | null | undefined
): MemoryUsage | null {
  if (totalMb == null || usedPercent == null) return null;
  if (!Number.isFinite(totalMb) || !Number.isFinite(usedPercent) || totalMb <= 0) return null;
  const totalGb = totalMb / 1024;
  const usedGb = (totalMb * usedPercent) / 100 / 1024;
  return {
    usedGb,
    totalGb,
    freeGb: Math.max(0, totalGb - usedGb),
    usedPercent,
  };
}

export interface DiskUsage {
  usedGb: number;
  totalGb: number;
  freeGb: number;
  usedPercent: number;
}

export function deriveDiskUsage(
  freeGb: number | null | undefined,
  usedPercent: number | null | undefined
): DiskUsage | null {
  if (freeGb == null || usedPercent == null) return null;
  if (!Number.isFinite(freeGb) || !Number.isFinite(usedPercent)) return null;
  if (usedPercent >= 100) {
    return { usedGb: freeGb, totalGb: freeGb, freeGb: 0, usedPercent };
  }
  const remaining = 1 - usedPercent / 100;
  if (remaining <= 0) return null;
  const totalGb = freeGb / remaining;
  return {
    usedGb: Math.max(0, totalGb - freeGb),
    totalGb,
    freeGb,
    usedPercent,
  };
}

export function formatDatabaseSize(sizeMb: number | null | undefined): string | null {
  if (sizeMb == null || !Number.isFinite(sizeMb)) return null;
  if (sizeMb >= 1024) return `${(sizeMb / 1024).toFixed(1)} GB`;
  return `${sizeMb.toFixed(1)} MB`;
}

export function lanCidrFromIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

export function ntpPill(opts: {
  ntpEnabled?: boolean;
  ntpSynced?: boolean;
  clockSynced?: boolean;
}): HealthPill {
  if (opts.ntpEnabled === false) return { label: "MANUAL", tone: "none" };
  if (opts.ntpSynced === true || (opts.ntpSynced == null && opts.clockSynced === true)) {
    return { label: "NTP SYNCED", tone: "ok" };
  }
  if (opts.ntpEnabled === true && opts.ntpSynced === false) {
    return { label: "NTP NOT SYNCED", tone: "warn" };
  }
  if (opts.clockSynced === false) return { label: "NTP NOT SYNCED", tone: "warn" };
  if (opts.ntpEnabled === true) return { label: "NTP SYNCED", tone: "ok" };
  return { label: "MANUAL", tone: "none" };
}

export function timeSourceLabel(ntpEnabled: boolean | undefined): string {
  if (ntpEnabled === false) return "Manual";
  if (ntpEnabled === true) return "NTP · automatic sync on";
  return "—";
}

export function staleMetricsLabel(
  collectedUtc: string | undefined,
  now: Date
): string | null {
  const age = formatAge(collectedUtc, now);
  if (!age) return "Stale";
  return `Stale · updated ${age}`;
}

export function actuatorChipLabel(kind: string, name: string): string {
  switch (kind) {
    case "light":
    case "lights":
      return "Lights";
    case "pump":
      return "Pump";
    case "fan":
      return "Fan";
    case "exhaust":
      return "Exhaust";
    default:
      return name.replace(/s$/, "") || name;
  }
}

export function phCalibrationPill(
  status: "ok" | "due" | "overdue" | "not_installed" | string | undefined
): HealthPill {
  if (status === "ok") return { label: "OK", tone: "ok" };
  if (status === "due") return { label: "CAL DUE", tone: "warn" };
  if (status === "overdue") return { label: "CAL OVERDUE", tone: "critical" };
  return { label: "NOT INSTALLED", tone: "none" };
}

export function clampPercent(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}
