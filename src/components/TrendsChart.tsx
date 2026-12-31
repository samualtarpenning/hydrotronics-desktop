import React, { useEffect, useRef } from "react";
import { AlertDto, ActuatorRunDto } from "../types/api";
import { SeriesPoint, TREND_METRICS, TrendMetricId, nearestPoint } from "../utils/trends";
import { formatClock, formatMonthDayShort } from "../utils/format";
import { downsampleMinMax, sizeCanvas } from "../utils/downsample";

const LANE_COLORS: Record<string, string> = {
  lights: "#FFD60A",
  pump: "#2E8BFF",
  fan: "#30D158",
  exhaust: "#64D2FF",
};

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

function xFor(t: number, from: number, to: number, left: number, width: number): number {
  if (to <= from) return left;
  return left + ((t - from) / (to - from)) * width;
}

function lightsOffBands(runs: ActuatorRunDto[], from: number, to: number): Array<{ from: number; to: number }> {
  const on = runs
    .map((run) => ({
      from: Date.parse(run.onFromUtc),
      to: Date.parse(run.toUtc),
    }))
    .filter((run) => Number.isFinite(run.from) && Number.isFinite(run.to) && run.to > run.from)
    .sort((a, b) => a.from - b.from);
  if (on.length === 0) return [];
  const bands: Array<{ from: number; to: number }> = [];
  let cursor = from;
  for (const run of on) {
    const start = Math.max(from, run.from);
    const end = Math.min(to, run.to);
    if (start > cursor) bands.push({ from: cursor, to: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < to) bands.push({ from: cursor, to });
  return bands;
}

function yMapper(lo: number, hi: number, top: number, height: number) {
  return (v: number) => top + height * (1 - (v - lo) / (hi - lo || 1));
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
  const sampled = downsampleMinMax(points, Math.max(2, Math.floor(width)));
  ctx.beginPath();
  sampled.forEach((p, i) => {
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

export const TrendsChart: React.FC<{
  from: Date;
  to: Date;
  series: ChartSeries[];
  humidityBand: { low: number; high: number } | null;
  alerts: AlertDto[];
  lanes: RelayLane[];
  compare: boolean;
  timeZone?: string;
}> = ({ from, to, series, humidityBand, alerts, lanes, compare, timeZone }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef<number | null>(null);
  const frameRef = useRef(0);
  const drawRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const draw = () => {
      const cssW = wrap.clientWidth;
      const cssH = wrap.clientHeight;
      const ctx = sizeCanvas(canvas, cssW, cssH);
      if (!ctx || cssW < 8 || cssH < 8) return;

      const fromMs = from.getTime();
      const toMs = to.getTime();
      const ui = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s")) || 1;
      const L = 78 * ui;
      const R = 128 * ui;
      const T = 16 * ui;
      const laneStep = 26 * ui;
      const laneH = 18 * ui;
      const axisH = 24 * ui;
      const laneBlock = Math.max(lanes.length, 1) * laneStep + 10 * ui;
      const laneTop = cssH - axisH - laneBlock;
      const plotW = Math.max(10, cssW - L - R);
      const plotH = Math.max(10, laneTop - T - 12 * ui);
      const lanesBottom = laneTop + Math.max(lanes.length, 1) * laneStep - 6 * ui + laneH;

      const yMaps = {
        humidity: yMapper(TREND_METRICS.humidity.minY, TREND_METRICS.humidity.maxY, T, plotH),
        airTemp: yMapper(TREND_METRICS.airTemp.minY, TREND_METRICS.airTemp.maxY, T, plotH),
        vpd: yMapper(TREND_METRICS.vpd.minY, TREND_METRICS.vpd.maxY, T, plotH),
        airQuality: yMapper(TREND_METRICS.airQuality.minY, TREND_METRICS.airQuality.maxY, T, plotH),
        ph: yMapper(TREND_METRICS.ph.minY, TREND_METRICS.ph.maxY, T, plotH),
      };

      ctx.clearRect(0, 0, cssW, cssH);
      const font = (weight: number, px: number) => `${weight} ${px * ui}px Inter, sans-serif`;
      ctx.font = font(600, 12);

      const lights = lanes.find((lane) => lane.kind === "lights" || /light/i.test(lane.name));
      const offBands = lights ? lightsOffBands(lights.runs, fromMs, toMs) : [];
      ctx.fillStyle = "rgba(120,140,180,0.05)";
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

      ctx.font = font(600, 12);
      for (const v of [10, 20, 30, 40, 50, 60, 70, 80, 90]) {
        const y = yMaps.humidity(v);
        ctx.strokeStyle = "#1C2430";
        ctx.beginPath();
        ctx.moveTo(L, y);
        ctx.lineTo(L + plotW, y);
        ctx.stroke();
        ctx.fillStyle = "#5AC8FA";
        ctx.textAlign = "right";
        ctx.fillText(String(v), L - 9, y + 4);
      }
      ctx.save();
      ctx.translate(15, T + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#5AC8FA";
      ctx.textAlign = "center";
      ctx.fillText("Humidity %", 0, 0);
      ctx.restore();

      ctx.textAlign = "left";
      ctx.fillStyle = "#FF9F0A";
      for (const v of [55, 60, 65, 70, 75, 80, 85, 90]) {
        ctx.fillText(`${v}°`, L + plotW + 9, yMaps.airTemp(v) + 4);
      }
      ctx.save();
      ctx.translate(L + plotW + 50, T + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillText("Air temp °F", 0, 0);
      ctx.restore();

      ctx.fillStyle = "#BF5AF2";
      ctx.textAlign = "left";
      for (const v of [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4]) {
        ctx.fillText(v.toFixed(1), L + plotW + 60, yMaps.vpd(v) + 4);
      }
      ctx.save();
      ctx.translate(L + plotW + 102, T + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillText("VPD kPa", 0, 0);
      ctx.restore();

      for (const s of series) {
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

      for (const alert of alerts) {
        const t = Date.parse(alert.createdAtUtc);
        if (Number.isNaN(t) || t < fromMs || t > toMs) continue;
        const x = xFor(t, fromMs, toMs, L, plotW);
        const color = /crit/i.test(alert.severity) ? "#FF453A" : "#F59F00";
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.4;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x, T + 14);
        ctx.lineTo(x, lanesBottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, T + 1);
        ctx.lineTo(x + 6, T + 7);
        ctx.lineTo(x, T + 13);
        ctx.lineTo(x - 6, T + 7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#0B0F14";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      lanes.forEach((lane, k) => {
        const y = laneTop + k * laneStep;
        const color = LANE_COLORS[lane.kind] ?? "#9BA6B5";
        ctx.fillStyle = "#9BA6B5";
        ctx.font = font(600, 11.5);
        ctx.textAlign = "right";
        ctx.fillText(lane.name, L - 9, y + 14);
        ctx.fillStyle = "#0E131A";
        ctx.strokeStyle = "#1F2630";
        ctx.lineWidth = 1;
        roundRect(ctx, L, y, plotW, laneH, 4);
        ctx.fill();
        ctx.stroke();
        for (const run of lane.runs) {
          const start = Math.max(fromMs, Date.parse(run.onFromUtc));
          const end = Math.min(toMs, Date.parse(run.toUtc));
          if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
          const x0 = xFor(start, fromMs, toMs, L, plotW);
          const x1 = xFor(end, fromMs, toMs, L, plotW);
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

      const hover = hoverRef.current;
      if (hover != null) {
        const hoverX = xFor(hover, fromMs, toMs, L, plotW);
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
        const relayLine = lanes
          .map((lane) => {
            const on = lane.runs.some((run) => {
              const start = Date.parse(run.onFromUtc);
              const end = Date.parse(run.toUtc);
              return hover >= start && hover <= end;
            });
            return `${lane.name} ${on ? "ON" : "OFF"}`;
          })
          .join(" · ");
        const boxW = 250 * ui;
        const boxH = (36 + rows.length * 20 + (relayLine ? 28 : 8)) * ui;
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
        if (relayLine) {
          ctx.strokeStyle = "#1F2630";
          ctx.beginPath();
          ctx.moveTo(boxX + 14 * ui, boxY + boxH - 22 * ui);
          ctx.lineTo(boxX + boxW - 14 * ui, boxY + boxH - 22 * ui);
          ctx.stroke();
          ctx.fillStyle = "#9BA6B5";
          ctx.font = font(500, 11.5);
          ctx.fillText(relayLine, boxX + 14 * ui, boxY + boxH - 8 * ui);
        }
      }
    };

    drawRef.current = draw;
    const schedule = () => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(draw);
    };
    draw();
    const observer = new ResizeObserver(schedule);
    observer.observe(wrap);

    const onMove = (event: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const cssW = wrap.clientWidth;
      const ui = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s")) || 1;
      const L = 78 * ui;
      const R = 128 * ui;
      const plotW = Math.max(10, cssW - L - R);
      const ratio = (event.clientX - rect.left) / rect.width;
      const x = ratio * cssW;
      const clamped = Math.max(L, Math.min(L + plotW, x));
      hoverRef.current = from.getTime() + ((clamped - L) / plotW) * (to.getTime() - from.getTime());
      schedule();
    };
    const onLeave = () => {
      hoverRef.current = null;
      schedule();
    };
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);
    return () => {
      observer.disconnect();
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(frameRef.current);
    };
  }, [from, to, series, humidityBand, alerts, lanes, compare, timeZone]);

  return (
    <div className="trends-plot" ref={wrapRef}>
      <canvas ref={canvasRef} role="img" aria-label="Trend chart" />
    </div>
  );
};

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
