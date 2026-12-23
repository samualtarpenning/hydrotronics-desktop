import { DeviceKind, TimerRuleDto } from "../types/api";
import {
  canonicalTimerDeviceKind,
  findRuleOverlaps,
  formatHmsString,
  getRuleActiveSpans,
  MIN_DRAG_DURATION_SECONDS,
  parseHmsString,
  snapSeconds,
  windowLengthSeconds,
} from "./timers";
import { extractConflictingRuleIds, mapTimerConflict } from "./timerConflict";

export const AXIS_LABELS_WIDE: readonly [number, string][] = [
  [0, "12 AM"],
  [3, "3 AM"],
  [6, "6 AM"],
  [9, "9 AM"],
  [12, "12 PM"],
  [15, "3 PM"],
  [18, "6 PM"],
  [21, "9 PM"],
  [24, "12 AM"],
];

export const AXIS_LABELS_NARROW: readonly [number, string][] = [
  [0, "12 AM"],
  [6, "6 AM"],
  [12, "12 PM"],
  [18, "6 PM"],
  [24, "12 AM"],
];

export const NARROW_TRACK_PX = 560;
export const AXIS_COLLISION_PX = 6;
export const UNDO_TOAST_MS = 6000;
export const DRAG_THRESHOLD_MOUSE = 4;
export const DRAG_THRESHOLD_TOUCH = 8;
export const EDGE_HIT_PX = 12;
export const DRAWER_WIDTH_PX = 356;
export const OVERLAY_DRAWER_MAX_WIDTH = 1180;

export interface AxisLabelBox {
  id: string;
  hour: number;
  left: number;
  right: number;
}

export interface PlaceNowInput {
  nowSeconds: number;
  trackLeft: number;
  trackRight: number;
  pillHalfWidth: number;
  labels?: AxisLabelBox[];
  collisionPx?: number;
  narrow?: boolean;
}

export interface PlaceNowResult {
  nowX: number;
  cx: number;
  pillLeft: number;
  hiddenIds: string[];
}

export function axisLabelsForTrack(trackWidth: number, drawerOpen: boolean): readonly [number, string][] {
  if (drawerOpen || trackWidth < NARROW_TRACK_PX) return AXIS_LABELS_NARROW;
  return AXIS_LABELS_WIDE;
}

export function nowLineX(nowSeconds: number, trackLeft: number, trackWidth: number): number {
  const pct = Math.max(0, Math.min(1, nowSeconds / 86400));
  return trackLeft + pct * trackWidth;
}

/**
 * Clamp the Now pill inside [trackLeft + pillHalfWidth, trackRight - pillHalfWidth]
 * and hide axis labels whose boxes come within `collisionPx` of the pill.
 * On a narrow canvas the compact pill is fitted between 6 PM and 12 AM instead.
 */
export function placeNow(input: PlaceNowInput): PlaceNowResult {
  const trackWidth = Math.max(0, input.trackRight - input.trackLeft);
  const nowX = nowLineX(input.nowSeconds, input.trackLeft, trackWidth);
  const half = Math.max(0, input.pillHalfWidth);
  const minCx = input.trackLeft + half;
  const maxCx = input.trackRight - half;
  let cx = Math.max(minCx, Math.min(maxCx, nowX));

  const labels = input.labels ?? [];
  if (labels.length > 0) {
    const first = labels[0];
    const last = labels[labels.length - 1];
    const minL = first.right + 8;
    const maxR = last.left - 8;
    if (cx - half < minL) cx = minL + half;
    if (cx + half > maxR) cx = maxR - half;
    if (input.narrow) {
      const six = labels.find((l) => l.hour === 18);
      if (six) {
        const minSix = six.right + 5;
        if (cx - half < minSix && minSix + 2 * half <= maxR) cx = minSix + half;
      }
      cx = Math.max(minCx, Math.min(maxCx, cx));
      return { nowX, cx, pillLeft: cx - half, hiddenIds: [] };
    }
  }

  cx = Math.max(minCx, Math.min(maxCx, cx));
  const collision = input.collisionPx ?? AXIS_COLLISION_PX;
  const pillLeft = cx - half;
  const pillRight = cx + half;
  const hiddenIds = labels
    .filter((label) => label.right > pillLeft - collision && label.left < pillRight + collision)
    .map((label) => label.id);

  return { nowX, cx, pillLeft, hiddenIds };
}

export function formatTimerClock(totalSeconds: number): string {
  const wrapped = ((Math.round(totalSeconds) % 86400) + 86400) % 86400;
  const hours24 = Math.floor(wrapped / 3600);
  const minutes = Math.floor((wrapped % 3600) / 60);
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function formatRangeClock(start: number, end: number): string {
  const endLabel = end >= 86400 ? "12:00 AM" : formatTimerClock(end);
  return `${formatTimerClock(start)} – ${endLabel}`;
}

export function ruleWindowBounds(rule: TimerRuleDto): { start: number; end: number } {
  if (rule.mode === "Window") {
    const start = parseHmsString(rule.startTime);
    let end = parseHmsString(rule.endTime);
    if (rule.endTime === "24:00:00" || rule.endTime === "24:00") end = 86400;
    if (!rule.startTime && !rule.endTime) return { start: 0, end: 86400 };
    return { start, end: end === 0 && start > 0 ? 86400 : end };
  }
  if (!rule.windowStart || !rule.windowEnd) return { start: 0, end: 86400 };
  const start = parseHmsString(rule.windowStart);
  let end = parseHmsString(rule.windowEnd);
  if (rule.windowEnd === "24:00:00" || rule.windowEnd === "24:00") end = 86400;
  return { start, end: end === 0 && start > 0 ? 86400 : end };
}

export function applyRuleBounds(rule: TimerRuleDto, start: number, end: number): TimerRuleDto {
  const startH = formatHmsString(start);
  const endH = end >= 86400 ? "24:00:00" : formatHmsString(end);
  if (rule.mode === "Window") {
    return { ...rule, startTime: startH, endTime: endH };
  }
  if (start === 0 && end >= 86400) {
    return { ...rule, windowStart: null, windowEnd: null };
  }
  return { ...rule, windowStart: startH, windowEnd: endH };
}

export function durationLabel(start: number, end: number): string {
  const seconds = windowLengthSeconds(start, end === 0 ? 86400 : end) || (end >= 86400 ? 86400 : 0);
  if (seconds >= 86400) return "24 h";
  const hours = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  if (hours > 0 && mins === 0) return `${hours} h`;
  if (hours > 0) return `${hours} h ${mins} m`;
  return `${mins} min`;
}

export function ruleBlockTimeLabel(rule: TimerRuleDto): string {
  if (rule.mode === "Interval") {
    const on = rule.onSeconds ?? 0;
    const off = rule.offSeconds ?? 0;
    const allDay = !rule.windowStart || !rule.windowEnd;
    return `${on} s on / ${off} s off · ${allDay ? "All day" : formatRangeClock(parseHmsString(rule.windowStart), parseHmsString(rule.windowEnd) || 86400)}`;
  }
  const { start, end } = ruleWindowBounds(rule);
  if (start === 0 && end >= 86400) return "On all day";
  const hours = windowLengthSeconds(start, end === 86400 ? 0 : end) / 3600;
  const hourText = Number.isInteger(hours) ? `${hours} h` : `${Math.round(hours * 10) / 10} h`;
  if (rule.deviceKind === "lights") return `${formatRangeClock(start, end)} · ${hourText}`;
  return formatRangeClock(start, end);
}

export function nextFiveMinuteMark(nowSeconds: number): number {
  const snapped = Math.ceil((nowSeconds + 1) / 300) * 300;
  return Math.min(86400 - 3600, snapped);
}

export interface CreateDragResult {
  start: number;
  end: number;
}

export function applyCreateDrag(args: {
  anchorSeconds: number;
  pointerSeconds: number;
  snap?: { alt?: boolean; shift?: boolean };
  minDuration?: number;
}): CreateDragResult {
  const minDuration = args.minDuration ?? MIN_DRAG_DURATION_SECONDS;
  let start = snapSeconds(args.anchorSeconds, args.snap);
  let end = snapSeconds(args.pointerSeconds, args.snap);
  if (end < start) {
    const tmp = start;
    start = end;
    end = tmp;
  }
  if (end - start < minDuration) {
    end = Math.min(86400, start + minDuration);
    if (end - start < minDuration) start = Math.max(0, end - minDuration);
  }
  if (end === start) end = Math.min(86400, start + minDuration);
  return { start, end };
}

export interface LiveOverlap {
  hasOverlap: boolean;
  ruleId?: string;
  ruleName?: string;
  start?: number;
  end?: number;
  message?: string;
}

export function detectLiveOverlap(candidate: TimerRuleDto, siblings: TimerRuleDto[]): LiveOverlap {
  const hits = findRuleOverlaps(candidate, siblings);
  if (hits.length === 0) return { hasOverlap: false };
  const hit = hits[0];
  return {
    hasOverlap: true,
    ruleId: hit.ruleId,
    ruleName: hit.ruleName,
    start: hit.start,
    end: hit.end,
    message: `Overlaps ${hit.ruleName} (${formatRangeClock(hit.start, hit.end)}) · release to cancel`,
  };
}

export function snapBackMessage(ruleName: string, action: "move" | "resize" | "create" = "move"): string {
  if (action === "create") return `Not created: overlaps ${ruleName}`;
  if (action === "resize") return `Not resized: overlaps ${ruleName}`;
  return `Not moved: overlaps ${ruleName}`;
}

export interface ConflictReconciliation {
  rules: TimerRuleDto[];
  message: string;
  goToRuleId: string | null;
}

export function reconcileTimerConflict(args: {
  previousRules: TimerRuleDto[];
  error: unknown;
  action?: "move" | "resize" | "create" | "save";
}): ConflictReconciliation {
  const mapped = mapTimerConflict(args.error, args.previousRules);
  const ids = mapped?.conflictingRuleIds ?? extractConflictingRuleIds(args.error);
  const named = ids.map((id) => args.previousRules.find((r) => r.id === id)).find(Boolean);
  const name = named?.name ?? "another rule";
  return {
    rules: args.previousRules.map((r) => ({ ...r, daysOfWeek: r.daysOfWeek ? [...r.daysOfWeek] : null })),
    message: snapBackMessage(name, args.action === "resize" ? "resize" : args.action === "create" ? "create" : "move"),
    goToRuleId: named?.id ?? ids[0] ?? null,
  };
}

export interface UndoEntry<T> {
  label: string;
  snapshot: T;
  at: number;
}

export function pushUndo<T>(stack: UndoEntry<T>[], entry: UndoEntry<T>, limit = 20): UndoEntry<T>[] {
  return [...stack, entry].slice(-limit);
}

export function popUndo<T>(stack: UndoEntry<T>[]): { stack: UndoEntry<T>[]; entry: UndoEntry<T> | null } {
  if (stack.length === 0) return { stack, entry: null };
  const entry = stack[stack.length - 1];
  return { stack: stack.slice(0, -1), entry };
}

export function undoToastAlive(shownAt: number, now: number, ttl = UNDO_TOAST_MS): boolean {
  return now - shownAt < ttl;
}

export interface PresetPreviewPlan {
  deviceKind: DeviceKind;
  replaced: TimerRuleDto[];
  dimmedIds: string[];
  replacingLabels: { ruleId: string; label: string }[];
  previewRules: TimerRuleDto[];
}

export function planPresetPreview(args: {
  deviceKind: DeviceKind;
  existingRules: TimerRuleDto[];
  previewRules: TimerRuleDto[];
}): PresetPreviewPlan {
  const replaced = args.existingRules.filter(
    (rule) => canonicalTimerDeviceKind(rule.deviceKind) === args.deviceKind
  );
  return {
    deviceKind: args.deviceKind,
    replaced,
    dimmedIds: replaced.map((r) => r.id),
    replacingLabels: replaced.map((rule) => {
      const { start, end } = ruleWindowBounds(rule);
      const range = start === 0 && end >= 86400 ? "All day" : formatRangeClock(start, end);
      return { ruleId: rule.id, label: `Replacing ${range}` };
    }),
    previewRules: args.previewRules,
  };
}

export function previewFooterCopy(presetName: string, deviceLabel: string, replaceCount: number): string {
  const noun = replaceCount === 1 ? "rule" : "rules";
  return `${presetName} on ${deviceLabel} · replaces ${replaceCount} existing ${noun}`;
}

export function remoteTimersNote(draftOpen: boolean): string | null {
  return draftOpen ? "Updated from another device" : null;
}

export function shouldRefreshOnTimersUpdated(): boolean {
  return true;
}

export function ruleCountLabel(count: number, linked: boolean): string {
  if (linked) return "Linked to Lights";
  if (count === 0) return "No rules";
  if (count === 1) return "1 rule";
  return `${count} rules`;
}

export function overrideChipLabel(remainingSeconds: number | null | undefined, untilAuto?: boolean): string {
  if (untilAuto || remainingSeconds == null) return "Manual";
  if (remainingSeconds >= 3600 && remainingSeconds % 3600 === 0) {
    const hours = remainingSeconds / 3600;
    return hours === 1 ? "Manual · 1 h left" : `Manual · ${hours} h left`;
  }
  if (remainingSeconds > 3600) {
    const hours = Math.floor(remainingSeconds / 3600);
    const mins = Math.round((remainingSeconds % 3600) / 60);
    return mins ? `Manual · ${hours} h ${mins} min left` : `Manual · ${hours} h left`;
  }
  const mins = Math.max(1, Math.round(remainingSeconds / 60));
  return mins === 60 ? "Manual · 1 h left" : `Manual · ${mins} min left`;
}

export function clampTooltipCenter(cx: number, halfWidth: number, trackLeft: number, trackRight: number): number {
  return Math.max(trackLeft + halfWidth, Math.min(trackRight - halfWidth, cx));
}

export function spanList(rule: TimerRuleDto): { start: number; end: number }[] {
  return getRuleActiveSpans(rule);
}
