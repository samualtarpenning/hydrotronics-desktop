import React, { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { groupedBarLayout } from "./barLayout";
import { canvasPixelRatio, downsampleAligned } from "./downsample";
import { ChartSeries, ReportChartModel } from "./types";

function sizeCanvas(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number): CanvasRenderingContext2D | null {
  const ratio = canvasPixelRatio();
  canvas.width = Math.max(1, Math.round(cssWidth * ratio));
  canvas.height = Math.max(1, Math.round(cssHeight * ratio));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

function heatColor(value: number, heat: NonNullable<ReportChartModel["heat"]>): string {
  if (heat.scale === "range") {
    const pct = Math.max(0, Math.min(100, value));
    if (pct >= 90) return "#30D158";
    if (pct >= 75) return "#FFD60A";
    if (pct >= 50) return "#FF9F0A";
    return "#FF453A";
  }
  const t = (value - heat.min) / (heat.max - heat.min || 1);
  return `rgba(255, 159, 10, ${0.15 + t * 0.75})`;
}

function drawHeatmap(canvas: HTMLCanvasElement, chart: ReportChartModel): void {
  const heat = chart.heat;
  if (!heat) return;
  const cssWidth = canvas.clientWidth || 640;
  const cssHeight = canvas.clientHeight || 240;
  const ctx = sizeCanvas(canvas, cssWidth, cssHeight);
  if (!ctx) return;
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  const left = 72;
  const top = 18;
  const plotW = Math.max(1, cssWidth - left - 8);
  const plotH = Math.max(1, cssHeight - top - 8);
  const cellW = plotW / Math.max(heat.cols.length, 1);
  const cellH = plotH / Math.max(heat.rows.length, 1);
  ctx.font = "11px Inter, sans-serif";
  ctx.fillStyle = "#7A8596";
  heat.cols.forEach((col, index) => {
    if (heat.cols.length > 16 && index % 3 !== 0) return;
    ctx.fillText(col, left + index * cellW, 12);
  });
  heat.rows.forEach((row, rowIndex) => {
    ctx.fillStyle = "#7A8596";
    ctx.fillText(row, 4, top + rowIndex * cellH + cellH * 0.7);
    heat.cols.forEach((_, colIndex) => {
      const cell = heat.cells.find((item) => item.row === rowIndex && item.col === colIndex);
      const value = cell?.value;
      const blank = value === null || value === undefined;
      ctx.fillStyle = blank ? "#0B1016" : heatColor(value, heat);
      ctx.fillRect(left + colIndex * cellW + 1, top + rowIndex * cellH + 1, Math.max(1, cellW - 2), Math.max(1, cellH - 2));
      if (blank) {
        ctx.strokeStyle = "#243040";
        ctx.strokeRect(left + colIndex * cellW + 1.5, top + rowIndex * cellH + 1.5, Math.max(1, cellW - 3), Math.max(1, cellH - 3));
      }
    });
  });
}

function drawTimeline(canvas: HTMLCanvasElement, chart: ReportChartModel): void {
  const lanes = chart.lanes ?? [];
  const cssWidth = canvas.clientWidth || 640;
  const cssHeight = canvas.clientHeight || 240;
  const ctx = sizeCanvas(canvas, cssWidth, cssHeight);
  if (!ctx) return;
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  const left = 78;
  const rowH = Math.max(22, (cssHeight - 8) / Math.max(lanes.length, 1));
  ctx.font = "12px Inter, sans-serif";
  lanes.forEach((lane, index) => {
    const y = 8 + index * rowH;
    ctx.fillStyle = "#C3CCD8";
    ctx.fillText(lane.label, 4, y + 14);
    ctx.fillStyle = "#0D1117";
    ctx.fillRect(left, y + 4, cssWidth - left - 8, 14);
    for (const segment of lane.segments) {
      ctx.fillStyle = segment.color;
      const x = left + segment.start * (cssWidth - left - 8);
      const w = Math.max(1, (segment.end - segment.start) * (cssWidth - left - 8));
      ctx.fillRect(x, y + 5, w, 12);
    }
  });
}

function drawScatter(canvas: HTMLCanvasElement, chart: ReportChartModel): void {
  const points = chart.scatter ?? [];
  const cssWidth = canvas.clientWidth || 640;
  const cssHeight = canvas.clientHeight || 240;
  const ctx = sizeCanvas(canvas, cssWidth, cssHeight);
  if (!ctx) return;
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  if (points.length === 0) return;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const left = 36;
  const top = 12;
  const plotW = cssWidth - left - 12;
  const plotH = cssHeight - top - 24;
  ctx.fillStyle = "#30D158";
  for (const point of points) {
    const x = left + ((point.x - minX) / (maxX - minX || 1)) * plotW;
    const y = top + plotH * (1 - (point.y - minY) / (maxY - minY || 1));
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function pairedBarSlots(series: ChartSeries[]): Array<{ series: ChartSeries; previous: boolean }> {
  const current = series.filter((item) => !item.previous && !item.id.endsWith("-prev"));
  const previous = new Map(
    series.filter((item) => item.previous || item.id.endsWith("-prev")).map((item) => [item.id.replace(/-prev$/, ""), item])
  );
  const slots: Array<{ series: ChartSeries; previous: boolean }> = [];
  for (const item of current) {
    slots.push({ series: item, previous: false });
    const match = previous.get(item.id);
    if (match) slots.push({ series: match, previous: true });
  }
  return slots;
}

function drawBars(canvas: HTMLCanvasElement, chart: ReportChartModel): void {
  const cssWidth = canvas.clientWidth || 640;
  const cssHeight = canvas.clientHeight || 240;
  const ctx = sizeCanvas(canvas, cssWidth, cssHeight);
  if (!ctx) return;
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  const leftAxis = chart.leftAxis ?? { min: 0, max: 1, ticks: [0, 1], unit: "" };
  const left = 48;
  const right = 12;
  const top = 12;
  const bottom = 36;
  const plotW = Math.max(1, cssWidth - left - right);
  const plotH = Math.max(1, cssHeight - top - bottom);
  const categories = Math.max(chart.labels.length, ...chart.series.map((series) => series.values.length), 1);
  const slots = pairedBarSlots(chart.series);
  const layout = groupedBarLayout(left, plotW, categories, slots.length);
  const yMin = leftAxis.min;
  const yMax = leftAxis.max === yMin ? yMin + 1 : leftAxis.max;

  ctx.strokeStyle = "#1C2430";
  ctx.fillStyle = "#7A8596";
  ctx.font = "11px Inter, sans-serif";
  ctx.textAlign = "right";
  for (const tick of leftAxis.ticks) {
    const y = top + plotH * (1 - (tick - yMin) / (yMax - yMin));
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + plotW, y);
    ctx.stroke();
    ctx.fillText(String(tick), left - 6, y + 4);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, plotW, plotH);
  ctx.clip();
  slots.forEach((slot, slotIndex) => {
    ctx.fillStyle = slot.series.color;
    ctx.globalAlpha = slot.previous ? 0.35 : 1;
    for (let index = 0; index < categories; index++) {
      const value = slot.series.values[index];
      if (value === null || value === undefined || Number.isNaN(value)) continue;
      const x = layout.groupLeft(index) + slotIndex * (layout.slotW + layout.gap);
      const clamped = Math.max(yMin, Math.min(yMax, value));
      const y = top + plotH * (1 - (clamped - yMin) / (yMax - yMin));
      const zeroY = top + plotH * (1 - (Math.max(yMin, Math.min(yMax, 0)) - yMin) / (yMax - yMin));
      const barTop = Math.min(y, zeroY);
      const barH = Math.max(1, Math.abs(zeroY - y));
      if (slot.previous) {
        ctx.strokeStyle = slot.series.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 0.5, barTop + 0.5, Math.max(1, layout.slotW - 1), Math.max(1, barH - 1));
        ctx.fillRect(x, barTop, layout.slotW, barH);
      } else {
        ctx.fillRect(x, barTop, layout.slotW, barH);
      }
    }
  });
  ctx.restore();
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#C3CCD8";
  ctx.textAlign = "center";
  chart.labels.forEach((label, index) => {
    if (chart.labels.length > 14 && index % 2 !== 0) return;
    ctx.fillText(label, layout.groupCenter(index), cssHeight - 12);
  });
}

function paintBands(u: uPlot, chart: ReportChartModel): void {
  const ctx = u.ctx;
  const { top, height } = u.bbox;
  ctx.save();
  for (const range of chart.nightRanges ?? []) {
    const x0 = u.valToPos(range.fromIndex, "x", true);
    const x1 = u.valToPos(range.toIndex, "x", true);
    ctx.fillStyle = "rgba(120,140,180,0.08)";
    ctx.fillRect(Math.min(x0, x1), top, Math.abs(x1 - x0), height);
  }
  for (const band of chart.bands ?? []) {
    const scale = band.axis === "right" ? "y2" : "y";
    const yHigh = u.valToPos(band.high, scale, true);
    const yLow = u.valToPos(band.low, scale, true);
    const x0 = u.valToPos(band.fromIndex, "x", true);
    const x1 = u.valToPos(band.toIndex, "x", true);
    ctx.fillStyle = band.color;
    ctx.fillRect(Math.min(x0, x1), Math.min(yHigh, yLow), Math.abs(x1 - x0), Math.abs(yLow - yHigh));
  }
  for (const marker of chart.markers ?? []) {
    const x = u.valToPos(marker.index, "x", true);
    ctx.fillStyle = marker.color;
    ctx.beginPath();
    ctx.moveTo(x, top + 2);
    ctx.lineTo(x + 6, top + 8);
    ctx.lineTo(x, top + 14);
    ctx.lineTo(x - 6, top + 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const ReportChart: React.FC<{ chart: ReportChartModel }> = ({ chart }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const destroyPlot = () => {
      plotRef.current?.destroy();
      plotRef.current = null;
    };

    const draw = () => {
      destroyPlot();
      if (chart.kind === "empty") return;
      const cssWidth = Math.max(320, host.clientWidth);
      const cssHeight = Math.max(220, host.clientHeight);

      if (chart.kind === "heatmap" || chart.kind === "timeline" || chart.kind === "scatter" || chart.kind === "bar") {
        const canvas = canvasRef.current;
        if (!canvas) return;
        if (chart.kind === "heatmap") drawHeatmap(canvas, chart);
        if (chart.kind === "timeline") drawTimeline(canvas, chart);
        if (chart.kind === "scatter") drawScatter(canvas, chart);
        if (chart.kind === "bar") drawBars(canvas, chart);
        return;
      }

      uPlot.pxRatio = canvasPixelRatio();
      const pixelColumns = Math.max(2, Math.floor(cssWidth));
      const sampled = downsampleAligned(
        chart.series.map((series) => series.values),
        pixelColumns
      );
      const left = chart.leftAxis ?? { min: 0, max: 1, ticks: [0, 1], unit: "" };
      const data: uPlot.AlignedData = [sampled.xs, ...sampled.ys];
      const opts: uPlot.Options = {
        width: cssWidth,
        height: cssHeight,
        legend: { show: false },
        cursor: { drag: { x: false, y: false } },
        scales: {
          x: { time: false },
          y: { range: () => [left.min, left.max] },
          ...(chart.rightAxis ? { y2: { range: () => [chart.rightAxis!.min, chart.rightAxis!.max] } } : {}),
        },
        axes: [
          {
            stroke: "#7A8596",
            grid: { stroke: "#1C2430" },
            values: (_u, splits) =>
              splits.map((value) => chart.labels[Math.round(value)] ?? String(Math.round(value))),
          },
          {
            scale: "y",
            stroke: "#FF9F0A",
            grid: { stroke: "#1C2430" },
            splits: () => left.ticks,
          },
          ...(chart.rightAxis
            ? [
                {
                  scale: "y2",
                  side: 1 as const,
                  stroke: "#5AC8FA",
                  grid: { show: false },
                  splits: () => chart.rightAxis!.ticks,
                },
              ]
            : []),
        ],
        series: [
          {},
          ...chart.series.map((series) => ({
            label: series.label,
            stroke: series.color,
            width: 2,
            dash: series.dash ? [8, 6] : undefined,
            scale: series.axis === "right" ? "y2" : "y",
            points: { show: false },
          })),
        ],
        hooks: {
          drawClear: [(u) => paintBands(u, chart)],
        },
      };
      plotRef.current = new uPlot(opts, data, host);
    };

    draw();
    const observer = new ResizeObserver(() => draw());
    observer.observe(host);
    return () => {
      observer.disconnect();
      destroyPlot();
    };
  }, [chart]);

  if (chart.kind === "empty") {
    return <div className="rpt-empty-chart">No chart until the missing data arrives.</div>;
  }

  const canvasKind = chart.kind === "heatmap" || chart.kind === "timeline" || chart.kind === "scatter" || chart.kind === "bar";
  return (
    <div className="rpt-chart-host" ref={hostRef}>
      {canvasKind ? <canvas ref={canvasRef} className="rpt-canvas" /> : null}
    </div>
  );
};
