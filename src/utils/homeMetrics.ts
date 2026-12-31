import { DashboardMetricDto, HistoryPointDto } from "../types/api";
import { celsiusToFahrenheit } from "./format";

export type DayCellTone = "ok" | "warn" | "crit" | "none";

export interface DayCell {
  date: string;
  tone: DayCellTone;
  today: boolean;
}

export interface MetricStatusView {
  status: string;
  chipClass: "ok" | "crit" | "warn" | "fault" | "ter";
  pill: boolean;
  triangle: boolean;
  tileClass: "" | "crit" | "fault";
}

export function dayCellTone(status: string | null | undefined): DayCellTone {
  const raw = (status ?? "").trim().toLowerCase();
  if (!raw || raw === "none" || raw === "unknown" || raw === "offline" || raw === "fault" || raw === "missing") {
    return "none";
  }
  if (raw.includes("crit") || raw === "bad" || raw === "alarm") return "crit";
  if (raw.includes("warn") || raw === "high" || raw === "low" || raw === "amber") return "warn";
  if (raw === "ok" || raw === "normal" || raw === "within" || raw === "good" || raw === "in_range") return "ok";
  return "none";
}

export function cellsFromDashboardDays(
  days: DashboardMetricDto["days"],
  todayIsoDate: string
): DayCell[] {
  const list = Array.isArray(days) ? days.slice(-14) : [];
  const padded: DayCell[] = [];
  const missing = Math.max(0, 14 - list.length);
  for (let i = 0; i < missing; i++) {
    padded.push({ date: "", tone: "none", today: false });
  }
  for (const day of list) {
    const date = (day.date ?? "").slice(0, 10);
    padded.push({
      date,
      tone: dayCellTone(day.status),
      today: Boolean(date) && date === todayIsoDate,
    });
  }
  if (padded.length > 0) padded[padded.length - 1].today = true;
  return padded.slice(-14);
}

function pointValue(point: HistoryPointDto): number | null {
  const raw = point.average ?? point.value;
  return raw == null || !Number.isFinite(raw) ? null : raw;
}

function toneForValue(
  value: number,
  rangeLow: number | null | undefined,
  rangeHigh: number | null | undefined,
  warnLow: number | null | undefined,
  warnHigh: number | null | undefined,
  critLow: number | null | undefined,
  critHigh: number | null | undefined
): DayCellTone {
  if (critLow != null && value < critLow) return "crit";
  if (critHigh != null && value > critHigh) return "crit";
  if (rangeLow != null && value < rangeLow) {
    if (warnLow != null && value >= warnLow) return "warn";
    return "warn";
  }
  if (rangeHigh != null && value > rangeHigh) {
    if (warnHigh != null && value <= warnHigh) return "warn";
    return "warn";
  }
  if (rangeLow == null && rangeHigh == null) return "none";
  return "ok";
}

/** Build 14 day cells from history when the dashboard did not send day status. */
export function cellsFromHistory(
  points: HistoryPointDto[],
  today: Date,
  bounds: {
    rangeLow?: number | null;
    rangeHigh?: number | null;
    warnLow?: number | null;
    warnHigh?: number | null;
    critLow?: number | null;
    critHigh?: number | null;
  }
): DayCell[] {
  const byDay = new Map<string, number[]>();
  for (const point of points) {
    const value = pointValue(point);
    if (value == null) continue;
    const ms = Date.parse(point.timestampUtc);
    if (Number.isNaN(ms)) continue;
    const d = new Date(ms);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const bucket = byDay.get(key) ?? [];
    bucket.push(value);
    byDay.set(key, bucket);
  }

  const cells: DayCell[] = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
    const values = byDay.get(key) ?? [];
    let tone: DayCellTone = "none";
    if (values.length > 0) {
      const tones = values.map((v) =>
        toneForValue(v, bounds.rangeLow, bounds.rangeHigh, bounds.warnLow, bounds.warnHigh, bounds.critLow, bounds.critHigh)
      );
      tone = tones.includes("crit") ? "crit" : tones.includes("warn") ? "warn" : tones.includes("ok") ? "ok" : "none";
    }
    cells.push({ date: key, tone, today: i === 0 });
  }
  return cells;
}

export function sparkValues(
  points: HistoryPointDto[],
  temperature: boolean
): number[] {
  const values: number[] = [];
  for (const point of points) {
    const raw = pointValue(point);
    if (raw == null) continue;
    values.push(temperature ? celsiusToFahrenheit(raw) : raw);
  }
  return values;
}

export function isPhFault(opts: {
  installed: boolean;
  value: number | null | undefined;
  status?: string | null;
  quality?: string | null;
}): boolean {
  if (!opts.installed) return false;
  if (opts.value == null || !Number.isFinite(opts.value)) return true;
  const text = `${opts.status ?? ""} ${opts.quality ?? ""}`.toLowerCase();
  return text.includes("fault") || text.includes("invalid") || text.includes("error");
}

export function metricStatusView(
  metric: DashboardMetricDto | undefined,
  hasValue: boolean,
  fault: boolean
): MetricStatusView {
  if (fault) {
    return { status: "FAULT", chipClass: "fault", pill: true, triangle: false, tileClass: "fault" };
  }
  const raw = metric?.status?.trim();
  if (raw) {
    const lower = raw.toLowerCase();
    if (lower === "ok" || lower === "normal" || lower === "within") {
      return { status: "OK", chipClass: "ok", pill: false, triangle: false, tileClass: "" };
    }
    if (lower.includes("crit")) {
      return { status: "CRITICAL", chipClass: "crit", pill: true, triangle: true, tileClass: "crit" };
    }
    if (lower.includes("warn") || lower === "high" || lower === "low") {
      return { status: raw.toUpperCase(), chipClass: "warn", pill: true, triangle: false, tileClass: "" };
    }
    if (lower.includes("fault")) {
      return { status: "FAULT", chipClass: "fault", pill: true, triangle: false, tileClass: "fault" };
    }
  }
  if (!hasValue) {
    return { status: "—", chipClass: "ter", pill: false, triangle: false, tileClass: "" };
  }
  return { status: "OK", chipClass: "ok", pill: false, triangle: false, tileClass: "" };
}

export function formatTargetLine(
  metric: DashboardMetricDto | undefined,
  fallback: string,
  unit: string,
  temperature = false
): string {
  const low = metric?.rangeLow;
  const high = metric?.rangeHigh;
  const fmt = (v: number) => (temperature ? celsiusToFahrenheit(v).toFixed(0) : String(v));
  if (low != null && high != null && Number.isFinite(low) && Number.isFinite(high)) {
    return `Target ${fmt(low)}–${fmt(high)} ${unit}`;
  }
  if (metric?.target != null && Number.isFinite(metric.target)) {
    return `Target ${fmt(metric.target)} ${unit}`;
  }
  return fallback;
}
