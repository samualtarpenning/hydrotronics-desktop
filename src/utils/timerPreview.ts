import {
  DeviceKind,
  TimerDevicePreview,
  TimerPreviewInterval,
  TimerPreviewResponse,
  TimerPreviewSegment,
  TimerRuleDto,
} from "../types/api";
import {
  canonicalTimerDeviceKind,
  formatHm,
  getRuleActiveSpans,
  parseHmsString,
  ruleAppliesOnDate,
} from "./timers";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function timeStringToSeconds(value: string | null | undefined): number {
  if (!value) return 0;
  if (value === "24:00:00" || value === "24:00") return 86400;
  return parseHmsString(value);
}

function intervalToSegment(interval: TimerPreviewInterval, rule?: TimerRuleDto): TimerPreviewSegment | null {
  const startSecond = timeStringToSeconds(interval.startTime);
  const endSecond = timeStringToSeconds(interval.endTime);
  if (endSecond <= startSecond) return null;
  const on = interval.desiredOn !== false;
  const modeRaw = (interval.mode ?? rule?.mode ?? "Window").toString();
  const mode: TimerPreviewSegment["mode"] =
    modeRaw.toLowerCase() === "interval" ? "Interval" : "Window";
  return {
    startSecond,
    endSecond,
    on,
    source: "rule",
    mode,
    ruleId: interval.ruleId,
    ruleName: interval.ruleName,
    label:
      mode === "Window" && on
        ? `ON ${formatHm(startSecond)} – ${formatHm(endSecond === 86400 ? 0 : endSecond)}`
        : undefined,
    onSeconds: rule?.onSeconds ?? undefined,
    offSeconds: rule?.offSeconds ?? undefined,
  };
}

function normalizeSegment(raw: unknown, rule?: TimerRuleDto): TimerPreviewSegment | null {
  const record = asRecord(raw);
  if (!record) return null;
  const startSecond =
    asNumber(record.startSecond) ??
    (asString(record.startTime) ? timeStringToSeconds(asString(record.startTime)) : null);
  const endSecond =
    asNumber(record.endSecond) ??
    (asString(record.endTime) ? timeStringToSeconds(asString(record.endTime)) : null);
  if (startSecond == null || endSecond == null || endSecond <= startSecond) return null;
  const source = (asString(record.source) ?? "rule").toLowerCase();
  const on = record.on === true || record.desiredOn === true || source === "override";
  const modeRaw = asString(record.mode);
  let mode: TimerPreviewSegment["mode"] = "Window";
  if (source === "override") {
    mode = record.on === false || modeRaw === "OverrideOff" ? "OverrideOff" : "OverrideOn";
  } else if ((modeRaw ?? rule?.mode ?? "").toString().toLowerCase() === "interval") {
    mode = "Interval";
  } else if (modeRaw === "OverrideOn" || modeRaw === "OverrideOff") {
    mode = modeRaw;
  }
  return {
    startSecond,
    endSecond,
    on: source === "default" ? false : on || record.on !== false,
    source,
    mode,
    ruleId: asString(record.ruleId) ?? undefined,
    ruleName: asString(record.ruleName) ?? undefined,
    label: asString(record.label) ?? undefined,
    onSeconds: asNumber(record.onSeconds) ?? rule?.onSeconds ?? undefined,
    offSeconds: asNumber(record.offSeconds) ?? rule?.offSeconds ?? undefined,
  };
}

function mergeIntervalBands(segments: TimerPreviewSegment[]): TimerPreviewSegment[] {
  const merged: TimerPreviewSegment[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.ruleId &&
      prev.ruleId === seg.ruleId &&
      prev.mode === seg.mode &&
      prev.on === seg.on &&
      prev.endSecond === seg.startSecond &&
      seg.mode === "Interval"
    ) {
      prev.endSecond = seg.endSecond;
      continue;
    }
    merged.push({ ...seg });
  }
  return merged;
}

export function normalizeTimerPreview(
  payload: unknown,
  rules: TimerRuleDto[] = []
): TimerPreviewResponse {
  const record = asRecord(payload) ?? {};
  const date = asString(record.date) ?? "";
  const devicesRaw = Array.isArray(record.devices) ? record.devices : [];
  const devices: TimerDevicePreview[] = devicesRaw.map((item) => {
    const dev = asRecord(item) ?? {};
    const deviceKind = canonicalTimerDeviceKind(asString(dev.deviceKind) ?? "lights");
    const ruleById = new Map(rules.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === deviceKind).map((r) => [r.id, r]));
    const segmentsRaw = Array.isArray(dev.segments) ? dev.segments : null;
    const intervalsRaw = Array.isArray(dev.intervals) ? dev.intervals : null;
    let segments: TimerPreviewSegment[] = [];
    if (segmentsRaw && segmentsRaw.length > 0) {
      segments = segmentsRaw
        .map((seg) => {
          const rec = asRecord(seg);
          const rule = rec ? ruleById.get(asString(rec.ruleId) ?? "") : undefined;
          return normalizeSegment(seg, rule);
        })
        .filter((seg): seg is TimerPreviewSegment => seg != null && seg.source !== "default" && (seg.on !== false || seg.mode === "OverrideOff" || seg.mode === "OverrideOn"));
    } else if (intervalsRaw) {
      const converted = intervalsRaw
        .map((interval) => {
          const rec = asRecord(interval);
          if (!rec) return null;
          const parsed: TimerPreviewInterval = {
            startTime: asString(rec.startTime) ?? "00:00:00",
            endTime: asString(rec.endTime) ?? "00:00:00",
            ruleId: asString(rec.ruleId) ?? undefined,
            ruleName: asString(rec.ruleName) ?? undefined,
            mode: asString(rec.mode) ?? undefined,
            desiredOn: rec.desiredOn !== false,
          };
          if (parsed.desiredOn === false) return null;
          return intervalToSegment(parsed, parsed.ruleId ? ruleById.get(parsed.ruleId) : undefined);
        })
        .filter((seg): seg is TimerPreviewSegment => seg != null);
      segments = mergeIntervalBands(converted);
    }
    return {
      deviceKind,
      actuatorId: asString(dev.actuatorId) ?? undefined,
      intervals: intervalsRaw
        ? intervalsRaw.flatMap((interval) => {
            const rec = asRecord(interval);
            if (!rec) return [];
            const parsed: TimerPreviewInterval = {
              startTime: asString(rec.startTime) ?? "00:00:00",
              endTime: asString(rec.endTime) ?? "00:00:00",
              ruleId: asString(rec.ruleId) ?? undefined,
              ruleName: asString(rec.ruleName) ?? undefined,
              mode: asString(rec.mode) ?? undefined,
              desiredOn: rec.desiredOn !== false,
            };
            return [parsed];
          })
        : undefined,
      segments,
      nextChangeLabel: asString(dev.nextChangeLabel),
      nextChangeAtUtc: asString(dev.nextChangeAtUtc),
    };
  });
  return {
    date,
    timeZone: asString(record.timeZone) ?? undefined,
    devices,
  };
}

export function buildPreviewFromRules(rules: TimerRuleDto[], date: string): TimerPreviewResponse {
  const kinds: DeviceKind[] = ["lights", "pump", "fan", "exhaust"];
  const devices: TimerDevicePreview[] = kinds.map((deviceKind) => {
    const segments: TimerPreviewSegment[] = [];
    for (const rule of rules) {
      if (canonicalTimerDeviceKind(rule.deviceKind) !== deviceKind) continue;
      if (!ruleAppliesOnDate(rule, date)) continue;
      const spans = getRuleActiveSpans(rule);
      for (const span of spans) {
        if (rule.mode === "Window") {
          if (rule.desiredOn === false) continue;
          segments.push({
            startSecond: span.start,
            endSecond: span.end,
            on: true,
            source: "rule",
            mode: "Window",
            ruleId: rule.id,
            ruleName: rule.name,
            label:
              span.start === 0 && span.end >= 86400
                ? "ON all day"
                : `ON ${formatHm(span.start)} – ${formatHm(span.end)}`,
          });
        } else {
          segments.push({
            startSecond: span.start,
            endSecond: span.end,
            on: true,
            source: "rule",
            mode: "Interval",
            ruleId: rule.id,
            ruleName: rule.name,
            onSeconds: rule.onSeconds ?? 45,
            offSeconds: rule.offSeconds ?? 855,
          });
        }
      }
    }
    segments.sort((a, b) => a.startSecond - b.startSecond);
    return { deviceKind, segments };
  });
  return { date, devices };
}

export function overlayManualSegments(
  preview: TimerPreviewResponse,
  manuals: { deviceKind: DeviceKind; on: boolean; startSecond: number; endSecond: number; label?: string }[]
): TimerPreviewResponse {
  return {
    ...preview,
    devices: preview.devices.map((dev) => {
      const extra = manuals.filter((m) => canonicalTimerDeviceKind(m.deviceKind) === dev.deviceKind);
      if (extra.length === 0) return dev;
      return {
        ...dev,
        segments: [
          ...dev.segments,
          ...extra.map((m) => ({
            startSecond: m.startSecond,
            endSecond: m.endSecond,
            on: m.on,
            source: "override" as const,
            mode: (m.on ? "OverrideOn" : "OverrideOff") as TimerPreviewSegment["mode"],
            label: m.label,
          })),
        ],
      };
    }),
  };
}
