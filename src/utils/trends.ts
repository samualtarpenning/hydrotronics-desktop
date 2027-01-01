import { AlertDto, HistoryPointDto } from "../types/api";
import {
  celsiusToFahrenheit,
  formatZonedTimestamp,
  parseDateTimeLocalInput,
  zonedParts,
} from "./format";

export type TrendRangeId = "1h" | "24h" | "7d" | "30d" | "custom";
export type TrendResolution = "raw" | "hourly" | "daily";
export type TrendMetricId = "humidity" | "airTemp" | "vpd" | "ph" | "airQuality";

export const TREND_RANGE_HOURS: Record<Exclude<TrendRangeId, "custom">, number> = {
  "1h": 1,
  "24h": 24,
  "7d": 168,
  "30d": 720,
};

/** Live GET /api/history accepts bucket=raw|hour|day. Unknown values fall through to hour. */
export const RESOLUTION_BUCKET: Record<TrendResolution, string> = {
  raw: "raw",
  hourly: "hour",
  daily: "day",
};

export function allowedResolutions(range: TrendRangeId, hours: number): TrendResolution[] {
  if (range === "1h" || (range === "custom" && hours <= 1)) return ["raw"];
  if (range === "24h" || (range === "custom" && hours <= 24)) return ["raw", "hourly"];
  if (range === "7d" || (range === "custom" && hours <= 168)) return ["hourly", "daily"];
  return ["hourly", "daily"];
}

export function defaultResolution(range: TrendRangeId, hours: number): TrendResolution {
  if (range === "1h" || (range === "custom" && hours <= 1)) return "raw";
  if (range === "30d" || (range === "custom" && hours > 168)) return "daily";
  return "hourly";
}

export function resolutionDisabledReason(range: TrendRangeId, hours: number, resolution: TrendResolution): string | null {
  if (allowedResolutions(range, hours).includes(resolution)) return null;
  if (resolution === "daily") return "Daily needs a range longer than 24 h";
  if (resolution === "hourly") return "Hourly needs a range longer than 1 h";
  return "Raw is only available for ranges up to 24 h";
}

export interface TrendMetricMeta {
  id: TrendMetricId;
  historyMetric: string;
  label: string;
  unit: string;
  color: string;
  temperature: boolean;
  axis: "left" | "right" | "far" | "none";
  fallbackLow: number;
  fallbackHigh: number;
  minY: number;
  maxY: number;
  digits: number;
}

export const TREND_METRICS: Record<TrendMetricId, TrendMetricMeta> = {
  humidity: {
    id: "humidity",
    historyMetric: "humidity",
    label: "Humidity",
    unit: "%",
    color: "#5AC8FA",
    temperature: false,
    axis: "left",
    fallbackLow: 50,
    fallbackHigh: 70,
    minY: 10,
    maxY: 90,
    digits: 0,
  },
  airTemp: {
    id: "airTemp",
    historyMetric: "temperature",
    label: "Air temp",
    unit: "°F",
    color: "#FF9F0A",
    temperature: true,
    axis: "right",
    fallbackLow: 68,
    fallbackHigh: 75,
    minY: 55,
    maxY: 90,
    digits: 1,
  },
  vpd: {
    id: "vpd",
    historyMetric: "vpd",
    label: "VPD",
    unit: "kPa",
    color: "#BF5AF2",
    temperature: false,
    axis: "far",
    fallbackLow: 0.8,
    fallbackHigh: 1.2,
    minY: 0,
    maxY: 2.6,
    digits: 2,
  },
  ph: {
    id: "ph",
    historyMetric: "ph",
    label: "pH",
    unit: "pH",
    color: "#8A95A6",
    temperature: false,
    axis: "none",
    fallbackLow: 5.5,
    fallbackHigh: 6.0,
    minY: 4.5,
    maxY: 7.5,
    digits: 2,
  },
  airQuality: {
    id: "airQuality",
    historyMetric: "airQuality",
    label: "Air quality",
    unit: "idx",
    color: "#64D2FF",
    temperature: false,
    axis: "none",
    fallbackLow: 0,
    fallbackHigh: 0,
    minY: 0,
    maxY: 100,
    digits: 0,
  },
};

export interface SeriesPoint {
  t: number;
  value: number;
}

export interface SeriesStats {
  min: number | null;
  avg: number | null;
  max: number | null;
  inRangePct: number | null;
  count: number;
}

export function historyPointValue(point: HistoryPointDto): number | null {
  const raw = point.average ?? point.value;
  return raw == null || !Number.isFinite(raw) ? null : raw;
}

export function toDisplayValue(value: number, temperature: boolean): number {
  return temperature ? celsiusToFahrenheit(value) : value;
}

export function seriesFromHistory(points: HistoryPointDto[], temperature: boolean): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  for (const point of points) {
    const raw = historyPointValue(point);
    const t = Date.parse(point.timestampUtc);
    if (raw == null || Number.isNaN(t)) continue;
    out.push({ t, value: toDisplayValue(raw, temperature) });
  }
  return out;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Bucket start in the server time zone. Daily buckets start at local midnight. */
export function bucketStartMs(t: number, resolution: TrendResolution, timeZone?: string | null): number {
  const parts = zonedParts(new Date(t), timeZone);
  let hour = parts.hour;
  let minute = parts.minute;
  if (resolution === "daily") {
    hour = "00";
    minute = "00";
  } else if (resolution === "hourly") {
    minute = "00";
  } else {
    minute = pad2(Math.floor(Number(parts.minute) / 5) * 5);
  }
  const stamp = `${parts.year}-${parts.month}-${parts.day}T${hour}:${minute}`;
  return parseDateTimeLocalInput(stamp, timeZone)?.getTime() ?? t;
}

export function nextBucketStartMs(start: number, resolution: TrendResolution, timeZone?: string | null): number {
  if (resolution === "daily") {
    const parts = zonedParts(new Date(start + 36 * 3_600_000), timeZone);
    const nextDay = parseDateTimeLocalInput(`${parts.year}-${parts.month}-${parts.day}T00:00`, timeZone);
    if (nextDay && nextDay.getTime() > start) return nextDay.getTime();
    return start + 24 * 3_600_000;
  }
  const step = resolution === "raw" ? 5 * 60_000 : 3_600_000;
  return start + step;
}

/**
 * Place a bucket sample at the center of the part of its bucket that falls inside the range.
 * A point whose timestamp sits just outside the range is kept when its bucket overlaps the range,
 * which is how the current partial bucket stays visible.
 */
export function placeBucketPoint(
  t: number,
  resolution: TrendResolution,
  timeZone: string | null | undefined,
  fromMs: number,
  toMs: number
): number | null {
  const start = bucketStartMs(t, resolution, timeZone);
  const end = nextBucketStartMs(start, resolution, timeZone);
  const visibleStart = Math.max(start, fromMs);
  const visibleEnd = Math.min(end, toMs);
  if (visibleEnd <= visibleStart) return null;
  return (visibleStart + visibleEnd) / 2;
}

export function placeSeriesBuckets(
  points: SeriesPoint[],
  resolution: TrendResolution,
  timeZone: string | null | undefined,
  fromMs: number,
  toMs: number
): SeriesPoint[] {
  const placed: SeriesPoint[] = [];
  for (const point of points) {
    const t = placeBucketPoint(point.t, resolution, timeZone, fromMs, toMs);
    if (t == null) continue;
    placed.push({ t, value: point.value });
  }
  return placed.sort((a, b) => a.t - b.t);
}

export function computeSeriesStats(
  series: SeriesPoint[],
  low: number,
  high: number
): SeriesStats {
  if (series.length === 0) {
    return { min: null, avg: null, max: null, inRangePct: null, count: 0 };
  }
  let min = series[0].value;
  let max = series[0].value;
  let sum = 0;
  let inRange = 0;
  for (const point of series) {
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
    sum += point.value;
    if (point.value >= low && point.value <= high) inRange += 1;
  }
  return {
    min,
    avg: sum / series.length,
    max,
    inRangePct: (inRange / series.length) * 100,
    count: series.length,
  };
}

export function rangeWindow(
  range: TrendRangeId,
  now: Date,
  customFrom?: Date | null,
  customTo?: Date | null
): { from: Date; to: Date; hours: number; label: string } {
  if (range === "custom" && customFrom && customTo && customTo.getTime() > customFrom.getTime()) {
    const hours = Math.max(1 / 60, (customTo.getTime() - customFrom.getTime()) / 3_600_000);
    return { from: customFrom, to: customTo, hours, label: "Custom" };
  }
  const hours = range === "custom" ? 24 : TREND_RANGE_HOURS[range];
  const to = now;
  const from = new Date(to.getTime() - hours * 3_600_000);
  const label = range === "1h" ? "Last 1 h" : range === "7d" ? "Last 7 d" : range === "30d" ? "Last 30 d" : "Last 24 h";
  return { from, to, hours, label };
}

export function previousWindow(from: Date, to: Date): { from: Date; to: Date } {
  const span = to.getTime() - from.getTime();
  return { from: new Date(from.getTime() - span), to: new Date(from.getTime()) };
}

export function alertsInRange(alerts: AlertDto[], from: Date, to: Date): AlertDto[] {
  const start = from.getTime();
  const end = to.getTime();
  return alerts
    .filter((alert) => {
      const created = Date.parse(alert.createdAtUtc);
      if (Number.isNaN(created)) return false;
      const cleared = alert.clearedAtUtc ? Date.parse(alert.clearedAtUtc) : end;
      return created <= end && (Number.isNaN(cleared) ? true : cleared >= start);
    })
    .sort((a, b) => Date.parse(b.createdAtUtc) - Date.parse(a.createdAtUtc));
}

export type TrendAxisSide = "left" | "right" | "far";

export interface TrendAxisAssignment {
  id: TrendMetricId;
  side: TrendAxisSide;
}

const AXIS_ORDER: TrendMetricId[] = ["humidity", "airTemp", "vpd", "ph", "airQuality"];
const AXIS_SIDES: TrendAxisSide[] = ["left", "right", "far"];

/**
 * Only selected metrics get an axis. One metric uses the left axis.
 * A third metric is plotted on its own scale and labeled inline, so the two right-hand axes cannot collide.
 */
export function assignTrendAxes(selected: TrendMetricId[]): TrendAxisAssignment[] {
  const ordered = AXIS_ORDER.filter((id) => selected.includes(id));
  return ordered.slice(0, 2).map((id, index) => ({
    id,
    side: ordered.length === 1 ? "left" : AXIS_SIDES[index],
  }));
}

export function nearestPoint(series: SeriesPoint[], t: number): SeriesPoint | null {
  if (series.length === 0) return null;
  let lo = 0;
  let hi = series.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  const right = series[lo];
  const left = series[Math.max(0, lo - 1)];
  return Math.abs(left.t - t) <= Math.abs(right.t - t) ? left : right;
}

export function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function buildTrendsCsv(
  columns: Array<{ label: string; unit: string; series: SeriesPoint[] }>,
  timeZone?: string | null
): string {
  const times = new Set<number>();
  for (const col of columns) {
    for (const point of col.series) times.add(point.t);
  }
  const ordered = Array.from(times).sort((a, b) => a - b);
  const header = ["timestamp", ...columns.map((c) => `${c.label} (${c.unit})`)].map(csvEscape).join(",");
  const maps = columns.map((col) => {
    const map = new Map<number, number>();
    for (const point of col.series) map.set(point.t, point.value);
    return map;
  });
  const rows = ordered.map((t) => {
    const cells = [formatZonedTimestamp(new Date(t), timeZone)];
    for (const map of maps) {
      const value = map.get(t);
      cells.push(value == null ? "" : String(value));
    }
    return cells.map(csvEscape).join(",");
  });
  return [header, ...rows].join("\n");
}

export function formatStat(value: number | null, digits: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function compareDelta(current: number | null, previous: number | null, digits: number): string {
  if (current == null || previous == null) return "—";
  const delta = current - previous;
  const arrow = delta > 0 ? "▲" : delta < 0 ? "▼" : "•";
  return `${arrow} ${Math.abs(delta).toFixed(digits)}`;
}
