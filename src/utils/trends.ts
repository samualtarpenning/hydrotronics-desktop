import { AlertDto, HistoryPointDto } from "../types/api";
import { celsiusToFahrenheit, formatZonedTimestamp } from "./format";

export type TrendRangeId = "1h" | "24h" | "7d" | "30d" | "custom";
export type TrendResolution = "raw" | "hourly" | "daily";
export type TrendMetricId = "humidity" | "airTemp" | "vpd" | "ph" | "airQuality";

export const TREND_RANGE_HOURS: Record<Exclude<TrendRangeId, "custom">, number> = {
  "1h": 1,
  "24h": 24,
  "7d": 168,
  "30d": 720,
};

export const RESOLUTION_BUCKET: Record<TrendResolution, string> = {
  raw: "5min",
  hourly: "hour",
  daily: "day",
};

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

/** Only selected metrics get an axis. A single selected metric uses the left axis. */
export function assignTrendAxes(selected: TrendMetricId[]): TrendAxisAssignment[] {
  const ordered = AXIS_ORDER.filter((id) => selected.includes(id));
  return ordered.slice(0, 3).map((id, index) => ({
    id,
    side: ordered.length === 1 ? "left" : AXIS_SIDES[index],
  }));
}

export function nearestPoint(series: SeriesPoint[], t: number): SeriesPoint | null {
  if (series.length === 0) return null;
  let best = series[0];
  let bestDist = Math.abs(series[0].t - t);
  for (const point of series) {
    const dist = Math.abs(point.t - t);
    if (dist < bestDist) {
      best = point;
      bestDist = dist;
    }
  }
  return best;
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
