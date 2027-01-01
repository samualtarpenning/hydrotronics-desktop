import React, { memo, useEffect, useRef } from "react";
import { AlertDto, ActuatorRunDto } from "../types/api";
import {
  SeriesPoint,
  TREND_METRICS,
  TrendMetricId,
  assignTrendAxes,
  nearestPoint,
} from "../utils/trends";
import { formatClock, formatMonthDayShort } from "../utils/format";
import { downsampleMinMax, sizeCanvas } from "../utils/downsample";
import {
  AlertCluster,
  alertMarkerColor,
  clusterAlertsByBuckets,
  criticalGuideClusters,
  groupAlertNames,
} from "../utils/trendAlarms";
import { RelayTimeline, buildRelayTimeline, lightsOffBands, relayIsOnAt } from "../utils/relayTimeline";
import { relayDisplayName } from "../utils/actuators";

const LANE_COLORS: Record<string, string> = {
  lights: "#FFD60A",
  pump: "#2E8BFF",
  fan: "#30D158",
  exhaust: "#64D2FF",
};

export const trendsChartPerf = { staticDraws: 0, hoverDraws: 0, mounts: 0 };

export interface ChartSeries {
  id: TrendMetricId;
  points: SeriesPoint[];
  previous?: SeriesPoint[];
}

export interface RelayLane {
  id: string;
  name: string;
  kind: string;
  runs: ActuatorRunDto[];
}

interface ChartLayout {
  left: number;
  right: number;
  plotW: number;
  plotH: number;
  top: number;
  lanesBottom: number;
  laneTop: number;
  laneStep: number;
  laneH: number;
  cssW: number;
  cssH: number;
  ui: number;
  fromMs: number;
  toMs: number;
}

interface PreparedLane {
  lane: RelayLane;
  timeline: RelayTimeline;
}

interface PreparedChart {
  layout: ChartLayout;
  yMaps: Record<TrendMetricId, (v: number) => number>;
  timelines: PreparedLane[];
  clusters: AlertCluster[];
  clusterByBucket: Map<number, AlertCluster>;
  bucketCount: number;
  sampled: Array<{ id: TrendMetricId; points: SeriesPoint[]; previous?: SeriesPoint[] }>;
}

function xFor(t: number, from: number, to: number, left: number, width: number): number {
  if (to <= from) return left;
  return left + ((t - from) / (to - from)) * width;
}

function yMapper(lo: number, hi: number, top: number, height: number) {
  return (v: number) => top + height * (1 - (v - lo) / (hi - lo || 1));
}

function axisTicks(id: TrendMetricId): number[] {
  const meta = TREND_METRICS[id];
  if (id === "humidity") return [10, 20, 30, 40, 50, 60, 70, 80, 90];
  if (id === "airTemp") return [55, 60, 65, 70, 75, 80, 85, 90];
  if (id === "vpd") return [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4];
  const ticks: number[] = [];
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    ticks.push(meta.minY + ((meta.maxY - meta.minY) * i) / steps);
  }
  return ticks;
}

function tickLabel(id: TrendMetricId, value: number): string {
  if (id === "airTemp") return `${value}°`;
  if (id === "vpd" || id === "ph") return value.toFixed(1);
  return String(Math.round(value));
}

function axisTitle(id: TrendMetricId): string {
  const meta = TREND_METRICS[id];
  if (id === "airTemp") return "Air temp °F";
  if (id === "humidity") return "Humidity %";
  if (id === "vpd") return "VPD kPa";
  return `${meta.label} ${meta.unit}`;
}

function strokeSeries(
  ctx: CanvasRenderingContext2D,
  points: SeriesPoint[],
  from: number,
  to: number,
  left: number,
  width: number,
  yFor: (v: number) => number,
  color: string,
  lineWidth: number,
  dashed: boolean
) {
  if (points.length < 2) return;
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = xFor(p.t, from, to, left, width);
    const y = yFor(p.value);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([6, 5]);
  else ctx.setLineDash([]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function hatchRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(154,166,181,0.45)";
  ctx.lineWidth = 1;
  for (let px = x - h; px < x + w + h; px += 6) {
    ctx.beginPath();
    ctx.moveTo(px, y + h);
    ctx.lineTo(px + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

function sameBand(
  a: { low: number; high: number } | null,
  b: { low: number; high: number } | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.low === b.low && a.high === b.high;
}

export function trendsChartPropsEqual(
  prev: TrendsChartProps,
  next: TrendsChartProps
): boolean {
  return (
    prev.from.getTime() === next.from.getTime() &&
    prev.to.getTime() === next.to.getTime() &&
    prev.series === next.series &&
    prev.alerts === next.alerts &&
    prev.lanes === next.lanes &&
    prev.compare === next.compare &&
    prev.timeZone === next.timeZone &&
    prev.resolution === next.resolution &&
    sameBand(prev.humidityBand, next.humidityBand)
  );
}

export interface TrendsChartProps {
  from: Date;
  to: Date;
  series: ChartSeries[];
  humidityBand: { low: number; high: number } | null;
  alerts: AlertDto[];
  lanes: RelayLane[];
  compare: boolean;
  timeZone?: string;
  resolution?: "raw" | "hourly" | "daily";
}

const TrendsChartInner: React.FC<TrendsChartProps> = ({
  from,
  to,
  series,
  humidityBand,
  alerts,
  lanes,
  compare,
  timeZone,
  resolution = "hourly",
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef<number | null>(null);
  const frameRef = useRef(0);
  const hoverFrameRef = useRef(0);
  const layoutRef = useRef<ChartLayout>({
    left: 78,
    right: 128,
    plotW: 10,
    plotH: 10,
    top: 16,
    lanesBottom: 10,
    laneTop: 10,
    laneStep: 26,
    laneH: 18,
    cssW: 10,
    cssH: 10,
    ui: 1,
    fromMs: 0,
    toMs: 1,
  });
  const preparedRef = useRef<PreparedChart | null>(null);

  useEffect(() => {
    trendsChartPerf.mounts += 1;
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const drawStatic = () => {
      const cssW = wrap.clientWidth;
      const cssH = wrap.clientHeight;
      const ctx = sizeCanvas(canvas, cssW, cssH);
      if (!ctx || cssW < 8 || cssH < 8) return;
      trendsChartPerf.staticDraws += 1;

      const fromMs = from.getTime();
      const toMs = to.getTime();
      const ui = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s")) || 1;
      const axes = assignTrendAxes(series.map((item) => item.id));
      const leftAxis = axes.find((axis) => axis.side === "left");
      const rightAxis = axes.find((axis) => axis.side === "right");
      const L = 78 * ui;
      const R = rightAxis ? 78 * ui : 28 * ui;
      const T = 16 * ui;
      const laneStep = 26 * ui;
      const laneH = 18 * ui;
      const axisH = 24 * ui;
      const laneBlock = Math.max(lanes.length, 1) * laneStep + 10 * ui;
      const laneTop = cssH - axisH - laneBlock;
      const plotW = Math.max(10, cssW - L - R);
      const plotH = Math.max(10, laneTop - T - 12 * ui);
      const lanesBottom = laneTop + Math.max(lanes.length, 1) * laneStep - 6 * ui + laneH;
      const layout: ChartLayout = {
        left: L,
        right: R,
        plotW,
        plotH,
        top: T,
        lanesBottom,
        laneTop,
        laneStep,
        laneH,
        cssW,
        cssH,
        ui,
        fromMs,
        toMs,
      };
      layoutRef.current = layout;

      const yMaps: Record<TrendMetricId, (v: number) => number> = {
        humidity: yMapper(TREND_METRICS.humidity.minY, TREND_METRICS.humidity.maxY, T, plotH),
        airTemp: yMapper(TREND_METRICS.airTemp.minY, TREND_METRICS.airTemp.maxY, T, plotH),
        vpd: yMapper(TREND_METRICS.vpd.minY, TREND_METRICS.vpd.maxY, T, plotH),
        airQuality: yMapper(TREND_METRICS.airQuality.minY, TREND_METRICS.airQuality.maxY, T, plotH),
        ph: yMapper(TREND_METRICS.ph.minY, TREND_METRICS.ph.maxY, T, plotH),
      };

      ctx.clearRect(0, 0, cssW, cssH);
      const font = (weight: number, px: number) => `${weight} ${px * ui}px Inter, sans-serif`;
      ctx.font = font(600, 12);

      const timelines = lanes.map((lane) => ({
        lane,
        timeline: buildRelayTimeline(lane.runs, fromMs, toMs),
      }));
      const lights = timelines.find(
        (item) => item.lane.kind === "lights" || /light/i.test(item.lane.name) || /light/i.test(item.lane.id)
      );
      const lastLightsEvent = lights
        ? Math.max(
            fromMs,
            ...lights.lane.runs.flatMap((run) => [Date.parse(run.onFromUtc), Date.parse(run.toUtc)]).filter(Number.isFinite)
          )
        : fromMs;
      const offBands = lights ? lightsOffBands(lights.timeline, fromMs, toMs, lastLightsEvent) : [];
      ctx.fillStyle = "rgba(120,140,180,0.08)";
      for (const band of offBands) {
        const x0 = xFor(band.from, fromMs, toMs, L, plotW);
        const x1 = xFor(band.to, fromMs, toMs, L, plotW);
        ctx.fillRect(x0, T, Math.max(0, x1 - x0), lanesBottom - T);
      }

      const humidity = series.find((s) => s.id === "humidity");
      if (humidity && humidityBand) {
        const yHigh = yMaps.humidity(humidityBand.high);
        const yLow = yMaps.humidity(humidityBand.low);
        ctx.fillStyle = "rgba(48,209,88,0.10)";
        ctx.fillRect(L, yHigh, plotW, Math.max(1, yLow - yHigh));
        ctx.strokeStyle = "rgba(48,209,88,.35)";
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.moveTo(L, yHigh);
        ctx.lineTo(L + plotW, yHigh);
        ctx.moveTo(L, yLow);
        ctx.lineTo(L + plotW, yLow);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#3DDC84";
        ctx.font = font(600, 11.5);
        ctx.fillText(`Humidity target ${humidityBand.low}–${humidityBand.high} %`, L + 8, yHigh + 15);
      }

      const drawAxis = (id: TrendMetricId, side: "left" | "right" | "far") => {
        const meta = TREND_METRICS[id];
        const ticks = axisTicks(id);
        ctx.font = font(600, 12);
        ctx.fillStyle = meta.color;
        if (side === "left") {
          for (const v of ticks) {
            const y = yMaps[id](v);
            ctx.strokeStyle = "#1C2430";
            ctx.beginPath();
            ctx.moveTo(L, y);
            ctx.lineTo(L + plotW, y);
            ctx.stroke();
            ctx.fillStyle = meta.color;
            ctx.textAlign = "right";
            ctx.fillText(tickLabel(id, v), L - 9, y + 4);
          }
          ctx.save();
          ctx.translate(15, T + plotH / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.fillStyle = meta.color;
          ctx.textAlign = "center";
          ctx.fillText(axisTitle(id), 0, 0);
          ctx.restore();
          return;
        }
        const labelX = L + plotW + 10;
        const titleX = L + plotW + 52;
        ctx.textAlign = "left";
        for (const v of ticks) {
          ctx.fillText(tickLabel(id, v), labelX, yMaps[id](v) + 4);
        }
        ctx.save();
        ctx.translate(titleX, T + plotH / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "center";
        ctx.fillText(axisTitle(id), 0, 0);
        ctx.restore();
      };

      if (leftAxis) drawAxis(leftAxis.id, "left");
      if (rightAxis) drawAxis(rightAxis.id, "right");

      const sampled = series.map((s) => ({
        id: s.id,
        points: downsampleMinMax(s.points, Math.max(2, Math.floor(plotW))),
        previous: s.previous ? downsampleMinMax(s.previous, Math.max(2, Math.floor(plotW))) : undefined,
      }));

      for (const s of sampled) {
        const meta = TREND_METRICS[s.id];
        const yFor = yMaps[s.id];
        if (compare && s.previous && s.previous.length > 1) {
          const shifted = s.previous.map((p) => ({ ...p, t: p.t + (toMs - fromMs) }));
          ctx.globalAlpha = 0.45;
          strokeSeries(ctx, shifted, fromMs, toMs, L, plotW, yFor, meta.color, 1.8, true);
          ctx.globalAlpha = 1;
        }
        strokeSeries(ctx, s.points, fromMs, toMs, L, plotW, yFor, meta.color, s.id === "humidity" ? 2.6 : 2.2, false);
      }

      const bucketMs = resolution === "raw" ? 5 * 60_000 : resolution === "daily" ? 24 * 3_600_000 : 3_600_000;
      const bucketCount = Math.max(1, Math.min(Math.floor(plotW), Math.ceil((toMs - fromMs) / bucketMs)));
      const clusters = clusterAlertsByBuckets(alerts, fromMs, toMs, bucketCount);
      const clusterByBucket = new Map(clusters.map((cluster) => [cluster.bucket, cluster]));
      const guides = criticalGuideClusters(clusters, 10);
      const guideBuckets = new Set(guides.map((cluster) => cluster.bucket));

      let lastBadgeRight = -Infinity;
      for (const cluster of clusters) {
        const x = xFor(cluster.t, fromMs, toMs, L, plotW);
        const color = alertMarkerColor(cluster.severity);
        if (guideBuckets.has(cluster.bucket)) {
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, T + 12 * ui);
          ctx.lineTo(x, lanesBottom);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, T);
        ctx.lineTo(x, T + 8 * ui);
        ctx.stroke();
        if (cluster.count > 1) {
          const label = cluster.count > 99 ? "99+" : String(cluster.count);
          ctx.font = font(700, 9);
          const badgeW = Math.max(12 * ui, ctx.measureText(label).width + 6 * ui);
          const badgeH = 11 * ui;
          const badgeX = Math.min(L + plotW - badgeW, Math.max(L, x - badgeW / 2));
          if (badgeX >= lastBadgeRight + 2 * ui) {
            ctx.fillStyle = color;
            roundRect(ctx, badgeX, T + 9 * ui, badgeW, badgeH, 3);
            ctx.fill();
            ctx.fillStyle = "#0B0F14";
            ctx.textAlign = "center";
            ctx.fillText(label, badgeX + badgeW / 2, T + 17.5 * ui);
            lastBadgeRight = badgeX + badgeW;
          }
        }
      }

      timelines.forEach(({ lane, timeline }, k) => {
        const y = laneTop + k * laneStep;
        const color = LANE_COLORS[lane.kind] ?? "#9BA6B5";
        const label = relayDisplayName(lane.kind, lane.id, lane.name);
        ctx.fillStyle = "#9BA6B5";
        ctx.font = font(600, 11.5);
        ctx.textAlign = "right";
        ctx.fillText(label, L - 9, y + 14);
        ctx.fillStyle = "#0E131A";
        ctx.strokeStyle = "#1F2630";
        ctx.lineWidth = 1;
        roundRect(ctx, L, y, plotW, laneH, 4);
        ctx.fill();
        ctx.stroke();
        for (const span of timeline.unknown) {
          const x0 = xFor(span.from, fromMs, toMs, L, plotW);
          const x1 = xFor(span.to, fromMs, toMs, L, plotW);
          hatchRect(ctx, x0, y + 1, Math.max(2, x1 - x0), laneH - 2);
        }
        if (timeline.unknown.length > 0 && timeline.on.length === 0 && !timeline.knownAtStart) {
          ctx.fillStyle = "#7A8596";
          ctx.font = font(600, 10);
          ctx.textAlign = "left";
          ctx.fillText("No history", L + 8, y + 13);
        }
        for (const span of timeline.on) {
          const x0 = xFor(span.from, fromMs, toMs, L, plotW);
          const x1 = xFor(span.to, fromMs, toMs, L, plotW);
          ctx.globalAlpha = lane.kind === "pump" ? 0.95 : 0.55;
          ctx.fillStyle = color;
          roundRect(ctx, x0, y + 3, Math.max(2, x1 - x0), laneH - 6, 3);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      });

      ctx.fillStyle = "#7A8596";
      ctx.font = font(500, 12);
      ctx.textAlign = "center";
      for (let i = 0; i < 7; i++) {
        const t = fromMs + ((toMs - fromMs) * i) / 6;
        const labelDate = new Date(t);
        const label =
          toMs - fromMs > 36 * 3_600_000
            ? formatMonthDayShort(labelDate, timeZone)
            : formatClock(labelDate, false, timeZone);
        ctx.fillText(label, xFor(t, fromMs, toMs, L, plotW), cssH - 6 * ui);
      }

      preparedRef.current = { layout, yMaps, timelines, clusters, clusterByBucket, bucketCount, sampled };
      drawHover();
    };

    const drawHover = () => {
      const hoverCanvas = hoverCanvasRef.current;
      const prepared = preparedRef.current;
      if (!hoverCanvas || !prepared) return;
      const { layout, yMaps, timelines, clusterByBucket, bucketCount } = prepared;
      const ctx = sizeCanvas(hoverCanvas, layout.cssW, layout.cssH);
      if (!ctx) return;
      trendsChartPerf.hoverDraws += 1;
      ctx.clearRect(0, 0, layout.cssW, layout.cssH);
      const hover = hoverRef.current;
      if (hover == null) return;

      const { left: L, plotW, top: T, lanesBottom, ui, fromMs, toMs } = layout;
      const font = (weight: number, px: number) => `${weight} ${px * ui}px Inter, sans-serif`;
      const hoverX = xFor(hover, fromMs, toMs, L, plotW);
      const span = Math.max(1, toMs - fromMs);
      const bucket = Math.min(bucketCount - 1, Math.max(0, Math.floor(((hover - fromMs) / span) * bucketCount)));
      const hoverCluster = clusterByBucket.get(bucket) ?? null;
      if (hoverCluster) {
        const x = xFor(hoverCluster.t, fromMs, toMs, L, plotW);
        ctx.strokeStyle = alertMarkerColor(hoverCluster.severity);
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, T + 12 * ui);
        ctx.lineTo(x, lanesBottom);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = "rgba(230,236,243,0.6)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hoverX, T);
      ctx.lineTo(hoverX, lanesBottom);
      ctx.stroke();
      for (const s of series) {
        const point = nearestPoint(s.points, hover);
        if (!point) continue;
        ctx.beginPath();
        ctx.arc(hoverX, yMaps[s.id](point.value), 5, 0, Math.PI * 2);
        ctx.fillStyle = TREND_METRICS[s.id].color;
        ctx.fill();
        ctx.strokeStyle = "#0B0F14";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      const rows = series.map((s) => {
        const point = nearestPoint(s.points, hover);
        const meta = TREND_METRICS[s.id];
        return {
          label: meta.label,
          color: meta.color,
          value: point ? `${point.value.toFixed(meta.digits)} ${meta.unit}` : "—",
        };
      });
      const alarmRows = hoverCluster ? groupAlertNames(hoverCluster.alerts).slice(0, 4) : [];
      const relayLine = timelines
        .map(({ lane, timeline }) => {
          const state = relayIsOnAt(timeline, hover);
          const label = relayDisplayName(lane.kind, lane.id, lane.name);
          if (state == null) return `${label} No history`;
          return `${label} ${state ? "ON" : "OFF"}`;
        })
        .join(" · ");
      const boxW = 270 * ui;
      const boxH =
        (36 + rows.length * 20 + (alarmRows.length ? 8 + alarmRows.length * 16 : 0) + (relayLine ? 28 : 8)) * ui;
      let boxX = hoverX - boxW - 16 * ui;
      if (boxX < L) boxX = hoverX + 16 * ui;
      const boxY = T + 24 * ui;
      ctx.fillStyle = "rgba(13,17,23,0.96)";
      ctx.strokeStyle = "#3B4657";
      ctx.lineWidth = 1;
      roundRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#F5F7FA";
      ctx.font = font(700, 14);
      ctx.textAlign = "left";
      ctx.fillText(formatClock(new Date(hover), false, timeZone), boxX + 14 * ui, boxY + 22 * ui);
      rows.forEach((row, i) => {
        const y = boxY + (44 + i * 20) * ui;
        ctx.beginPath();
        ctx.arc(boxX + 20 * ui, y - 4 * ui, 4.5 * ui, 0, Math.PI * 2);
        ctx.fillStyle = row.color;
        ctx.fill();
        ctx.fillStyle = "#C3CCD8";
        ctx.font = font(500, 13);
        ctx.fillText(row.label, boxX + 32 * ui, y);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = font(700, 13.5);
        ctx.textAlign = "right";
        ctx.fillText(row.value, boxX + boxW - 14 * ui, y);
        ctx.textAlign = "left";
      });
      alarmRows.forEach((row, i) => {
        const y = boxY + (44 + rows.length * 20 + 14 + i * 16) * ui;
        ctx.fillStyle = alertMarkerColor(row.severity);
        ctx.font = font(600, 11.5);
        ctx.textAlign = "left";
        const text = row.count > 1 ? `${row.name} ×${row.count}` : row.name;
        ctx.fillText(text, boxX + 14 * ui, y);
      });
      if (relayLine) {
        ctx.strokeStyle = "#1F2630";
        ctx.beginPath();
        ctx.moveTo(boxX + 14 * ui, boxY + boxH - 22 * ui);
        ctx.lineTo(boxX + boxW - 14 * ui, boxY + boxH - 22 * ui);
        ctx.stroke();
        ctx.fillStyle = "#9BA6B5";
        ctx.font = font(500, 11.5);
        ctx.textAlign = "left";
        ctx.fillText(relayLine, boxX + 14 * ui, boxY + boxH - 8 * ui);
      }
    };

    const scheduleStatic = () => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(drawStatic);
    };
    const scheduleHover = () => {
      if (hoverFrameRef.current) return;
      hoverFrameRef.current = requestAnimationFrame(() => {
        hoverFrameRef.current = 0;
        drawHover();
      });
    };

    drawStatic();
    const observer = new ResizeObserver(scheduleStatic);
    observer.observe(wrap);

    const onMove = (event: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cssW = wrap.clientWidth;
      const { left, plotW, fromMs, toMs } = layoutRef.current;
      const ratio = (event.clientX - rect.left) / rect.width;
      const x = ratio * cssW;
      const clamped = Math.max(left, Math.min(left + plotW, x));
      hoverRef.current = fromMs + ((clamped - left) / plotW) * (toMs - fromMs);
      scheduleHover();
    };
    const onLeave = () => {
      hoverRef.current = null;
      scheduleHover();
    };
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      observer.disconnect();
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(frameRef.current);
      cancelAnimationFrame(hoverFrameRef.current);
    };
  }, [from, to, series, humidityBand, alerts, lanes, compare, timeZone, resolution]);

  return (
    <div className="trends-plot" ref={wrapRef}>
      <canvas ref={canvasRef} role="img" aria-label="Trend chart" />
      <canvas ref={hoverCanvasRef} className="trends-plot-hover" aria-hidden="true" />
    </div>
  );
};

export const TrendsChart = memo(TrendsChartInner, trendsChartPropsEqual);

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
