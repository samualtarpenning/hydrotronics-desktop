import { SeriesPoint } from "./trends";

/**
 * Min/max downsample per pixel column. Keeps spikes that a stride sample would drop.
 * Returns the original series when it already fits in the available columns.
 */
export function downsampleMinMax(points: SeriesPoint[], columns: number): SeriesPoint[] {
  const cols = Math.max(1, Math.floor(columns));
  if (points.length <= cols * 2) return points;
  const from = points[0].t;
  const to = points[points.length - 1].t;
  const span = Math.max(1, to - from);
  const buckets: Array<{ min: SeriesPoint; max: SeriesPoint } | null> = Array.from({ length: cols }, () => null);

  for (const point of points) {
    const idx = Math.min(cols - 1, Math.max(0, Math.floor(((point.t - from) / span) * cols)));
    const bucket = buckets[idx];
    if (!bucket) {
      buckets[idx] = { min: point, max: point };
      continue;
    }
    if (point.value < bucket.min.value) bucket.min = point;
    if (point.value > bucket.max.value) bucket.max = point;
  }

  const out: SeriesPoint[] = [];
  for (const bucket of buckets) {
    if (!bucket) continue;
    if (bucket.min.t <= bucket.max.t) {
      out.push(bucket.min);
      if (bucket.max !== bucket.min) out.push(bucket.max);
    } else {
      out.push(bucket.max);
      if (bucket.max !== bucket.min) out.push(bucket.min);
    }
  }
  return out;
}

export function canvasPixelRatio(): number {
  if (typeof window === "undefined") return 1;
  const dpr = window.devicePixelRatio || 1;
  const scale = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s")) || 1;
  return dpr * scale;
}

export function sizeCanvas(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number): CanvasRenderingContext2D | null {
  const ratio = canvasPixelRatio();
  const width = Math.max(1, Math.round(cssWidth * ratio));
  const height = Math.max(1, Math.round(cssHeight * ratio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}
