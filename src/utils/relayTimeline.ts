import { ActuatorRunDto } from "../types/api";

export interface RelayInterval {
  from: number;
  to: number;
}

export interface RelayTimeline {
  on: RelayInterval[];
  unknown: RelayInterval[];
  knownAtStart: boolean;
}

interface ParsedRun {
  from: number;
  to: number;
}

function parseRuns(runs: ActuatorRunDto[]): ParsedRun[] {
  return runs
    .map((run) => ({
      from: Date.parse(run.onFromUtc),
      to: Date.parse(run.toUtc),
    }))
    .filter((run) => Number.isFinite(run.from) && Number.isFinite(run.to) && run.to > run.from)
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

function mergeIntervals(intervals: RelayInterval[]): RelayInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.from - b.from);
  const out: RelayInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1];
    const next = sorted[i];
    if (next.from <= last.to) last.to = Math.max(last.to, next.to);
    else out.push({ ...next });
  }
  return out;
}

/**
 * Reconstruct relay ON intervals inside [fromMs, toMs].
 * A run that starts before the range, or a completed run that ends before it,
 * establishes the state at range start. If nothing is known before the first
 * in-range event, the prefix stays unknown instead of being drawn as OFF.
 */
export function buildRelayTimeline(runs: ActuatorRunDto[], fromMs: number, toMs: number): RelayTimeline {
  const parsed = parseRuns(runs);
  const on: RelayInterval[] = [];
  for (const run of parsed) {
    const start = Math.max(fromMs, run.from);
    const end = Math.min(toMs, run.to);
    if (end > start) on.push({ from: start, to: end });
  }
  const mergedOn = mergeIntervals(on);

  const coveringStart = parsed.some((run) => run.from <= fromMs && run.to > fromMs);
  const endedBeforeStart = parsed.some((run) => run.to <= fromMs);
  const knownAtStart = coveringStart || endedBeforeStart;

  const unknown: RelayInterval[] = [];
  if (!knownAtStart) {
    const firstKnown = parsed.find((run) => run.to > fromMs && run.from < toMs);
    const unknownEnd = firstKnown ? Math.min(toMs, Math.max(fromMs, firstKnown.from)) : toMs;
    if (unknownEnd > fromMs) unknown.push({ from: fromMs, to: unknownEnd });
  }

  return { on: mergedOn, unknown, knownAtStart };
}

export function relayIsOnAt(timeline: RelayTimeline, t: number): boolean | null {
  if (timeline.unknown.some((span) => t >= span.from && t < span.to)) return null;
  return timeline.on.some((span) => t >= span.from && t <= span.to);
}

export function lightsOffBands(
  timeline: RelayTimeline,
  fromMs: number,
  toMs: number,
  shadeUntil = toMs
): RelayInterval[] {
  const endLimit = Math.min(toMs, shadeUntil);
  const blocked = mergeIntervals([...timeline.on, ...timeline.unknown]);
  const bands: RelayInterval[] = [];
  let cursor = fromMs;
  for (const span of blocked) {
    const start = Math.max(fromMs, span.from);
    const end = Math.min(endLimit, span.to);
    if (start > cursor && start <= endLimit) bands.push({ from: cursor, to: Math.min(start, endLimit) });
    cursor = Math.max(cursor, end);
    if (cursor >= endLimit) break;
  }
  if (cursor < endLimit) bands.push({ from: cursor, to: endLimit });
  return bands.filter((band) => band.to > band.from);
}

/** History request start: the visible range plus a lookback so the pre-range state can be recovered. */
export function actuatorHistoryLookbackStart(from: Date, rangeMs: number): Date {
  const lookback = Math.max(rangeMs, 7 * 24 * 3_600_000);
  return new Date(from.getTime() - lookback);
}
