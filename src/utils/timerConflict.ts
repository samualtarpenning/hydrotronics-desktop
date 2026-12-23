import { ApiError } from "../services/apiClient";
import { FriendlyError, toFriendlyError } from "./friendlyError";
import { TimerRuleDto } from "../types/api";
import { formatHm } from "./timers";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export interface TimerConflictInfo {
  conflictingRuleIds: string[];
  message: string;
}

function parseBody(err: unknown): Record<string, unknown> | null {
  if (!(err instanceof ApiError) || !err.body) return null;
  try {
    const parsed = JSON.parse(err.body) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function extractConflictingRuleIds(err: unknown): string[] {
  const body = parseBody(err);
  if (!body) return [];
  const direct = body.conflictingRuleIds;
  if (Array.isArray(direct)) {
    return direct.filter((id): id is string => typeof id === "string" && id.length > 0);
  }
  const ids = new Set<string>();
  const detail = typeof body.detail === "string" ? body.detail : "";
  for (const match of detail.match(UUID_RE) ?? []) ids.add(match);
  const errors = body.errors;
  if (errors && typeof errors === "object") {
    const text = JSON.stringify(errors);
    for (const match of text.match(UUID_RE) ?? []) ids.add(match);
  }
  return [...ids];
}

export function overlapCopy(ruleName: string, startLabel: string, endLabel: string): string {
  return `Overlaps ${ruleName} ${startLabel}–${endLabel}. Shorten one rule or turn one off.`;
}

export function mapTimerConflict(
  err: unknown,
  rules: TimerRuleDto[] = []
): TimerConflictInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const ids = extractConflictingRuleIds(err);
  const named = ids
    .map((id) => rules.find((r) => r.id === id))
    .filter((r): r is TimerRuleDto => r != null);
  if (named.length > 0) {
    const rule = named[0];
    const start = rule.mode === "Window" ? rule.startTime : rule.windowStart;
    const end = rule.mode === "Window" ? rule.endTime : rule.windowEnd;
    const startLabel = start ? start.slice(0, 5) : "00:00";
    const endLabel = end ? end.slice(0, 5) : "24:00";
    return {
      conflictingRuleIds: ids,
      message: overlapCopy(rule.name, startLabel, endLabel),
    };
  }
  if (ids.length > 0) {
    return {
      conflictingRuleIds: ids,
      message: "Overlaps another rule on this device. Shorten one rule or turn one off.",
    };
  }
  return {
    conflictingRuleIds: [],
    message: "Overlaps another rule on this device. Shorten one rule or turn one off.",
  };
}

export function toFriendlyTimerError(err: unknown, rules: TimerRuleDto[] = [], at = new Date()): FriendlyError {
  const conflict = mapTimerConflict(err, rules);
  if (conflict) {
    return {
      kind: "conflict",
      message: conflict.message,
      code: "HTTP 409",
      at,
      canRetry: false,
    };
  }
  const friendly = toFriendlyError(err, at);
  if (friendly.kind === "unknown" || friendly.kind === "validation") {
    return { ...friendly, message: "Couldn't save the rule. Try again." };
  }
  if (friendly.kind === "unreachable" || friendly.kind === "offline") {
    return { ...friendly, message: "Couldn't reach the controller. Try again." };
  }
  return friendly;
}

export function formatOverlapRange(start: number, end: number): string {
  return `${formatHm(start)}–${formatHm(end)}`;
}
