import { ApiError, ApiNetworkError, ApiTimeoutError } from "../services/apiClient";
import { readConflictingRuleIds } from "./timers";

export type ErrorKind =
  | "unreachable"
  | "auth"
  | "conflict"
  | "validation"
  | "offline"
  | "unknown"
  | "confirm_timeout"
  | "confirm_opposite"
  | "confirm_connection_lost"
  | "relay_offline";

export interface FriendlyError {
  kind: ErrorKind;
  message: string;
  code: string;
  at: Date;
  canRetry: boolean;
  conflictingRuleIds?: string[];
}

export interface FriendlyErrorOptions {
  timer?: boolean;
}

export const TIMER_OVERLAP_MESSAGE =
  "This timer overlaps another rule for the same device. Adjust the times or turn the other rule off.";

const ALLOWED_HELD_REASONS = new Set([
  "Interlock active",
  "Fail-safe hold",
  "Held by fail-safe",
  "Held by another override",
  "Pump fail-safe hold",
  "Lights interlock active",
]);

const MESSAGES: Record<ErrorKind, string> = {
  unreachable: "Couldn't reach the controller. Try again.",
  auth: "The server rejected this app's key. Check the API key in Settings.",
  conflict: "The controller couldn't apply this change. It may be held by a fail-safe or another override.",
  validation: "The controller didn't accept that command.",
  offline: "No connection. The command wasn't sent.",
  unknown: "Something went wrong. Try again.",
  confirm_timeout: "The relay didn't confirm the change. Try again.",
  confirm_opposite: "The relay turned the other way. Try again.",
  confirm_connection_lost: "Connection lost before the relay confirmed. Check the relay state, then try again.",
  relay_offline: "The relay node is offline. The change wasn't applied.",
};

function isOfflineNavigator(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function readHeldReason(err: unknown): string | null {
  if (!(err instanceof ApiError) || !err.body) return null;
  try {
    const parsed = JSON.parse(err.body) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const reason = (parsed as { heldReason?: unknown }).heldReason;
    if (typeof reason !== "string") return null;
    const trimmed = reason.trim();
    return ALLOWED_HELD_REASONS.has(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

function classify(err: unknown): { kind: ErrorKind; code: string } {
  if (err instanceof ApiTimeoutError || (err instanceof Error && err.name === "TimeoutError")) {
    return { kind: "unreachable", code: "Timed out" };
  }

  if (err instanceof ApiError) {
    const status = err.status;
    if (status === 401 || status === 403) return { kind: "auth", code: `HTTP ${status}` };
    if (status === 500 || status === 502 || status === 503 || status === 504) {
      return { kind: "unreachable", code: `HTTP ${status}` };
    }
    if (status === 409 || status === 423) return { kind: "conflict", code: `HTTP ${status}` };
    if (status >= 400 && status < 500) return { kind: "validation", code: `HTTP ${status}` };
    return { kind: "unknown", code: `HTTP ${status}` };
  }

  if (
    err instanceof ApiNetworkError ||
    (err instanceof TypeError) ||
    (err instanceof Error && err.name === "NetworkError")
  ) {
    return { kind: "offline", code: "Network error" };
  }

  if (isOfflineNavigator()) {
    return { kind: "offline", code: "Network error" };
  }

  return { kind: "unknown", code: "Network error" };
}

/**
 * Maps a thrown request/command failure to UI-safe copy.
 * Classification uses status codes and error types only — never response body text.
 */
export function toFriendlyError(
  err: unknown,
  at = new Date(),
  options?: FriendlyErrorOptions
): FriendlyError {
  if (err instanceof ApiError || err instanceof Error) {
    console.error("[hydrotronics]", err);
  }

  const { kind, code } = classify(err);
  let message = MESSAGES[kind];
  let conflictingRuleIds: string[] | undefined;
  if (kind === "conflict") {
    if (options?.timer) {
      message = TIMER_OVERLAP_MESSAGE;
      if (err instanceof ApiError) {
        const ids = readConflictingRuleIds(err.body);
        if (ids.length > 0) conflictingRuleIds = ids;
      }
    } else {
      const held = readHeldReason(err);
      if (held) message = `${message} ${held}.`;
    }
  }

  return {
    kind,
    message,
    code,
    at,
    canRetry: kind !== "auth" && kind !== "validation" && !(options?.timer && kind === "conflict"),
    ...(conflictingRuleIds ? { conflictingRuleIds } : {}),
  };
}

export function confirmTimeoutError(at = new Date()): FriendlyError {
  return {
    kind: "confirm_timeout",
    message: MESSAGES.confirm_timeout,
    code: "No confirmation after 8 s",
    at,
    canRetry: true,
  };
}

export function confirmOppositeError(name: string, reportedOn: boolean, at = new Date()): FriendlyError {
  const reported = reportedOn ? "on" : "off";
  const expected = reportedOn ? "off" : "on";
  return {
    kind: "confirm_opposite",
    message: `${name} turned ${reported} instead of ${expected}. Try again.`,
    code: `Relay reported ${reportedOn ? "ON" : "OFF"}`,
    at,
    canRetry: true,
  };
}

export function confirmConnectionLostError(at = new Date()): FriendlyError {
  return {
    kind: "confirm_connection_lost",
    message: MESSAGES.confirm_connection_lost,
    code: "No confirmation · connection lost",
    at,
    canRetry: true,
  };
}

export function relayOfflineError(at = new Date()): FriendlyError {
  return {
    kind: "relay_offline",
    message: MESSAGES.relay_offline,
    code: "Relay node offline",
    at,
    canRetry: true,
  };
}

export function isStackedCommandError(kind: ErrorKind): boolean {
  return (
    kind === "confirm_timeout" ||
    kind === "confirm_opposite" ||
    kind === "confirm_connection_lost" ||
    kind === "relay_offline"
  );
}

export function friendlyErrorReasonWord(code: string): string {
  if (code === "Timed out") return "timed out";
  if (code === "Network error") return "network error";
  const match = /^HTTP (\d+)$/.exec(code);
  if (!match) return "error";
  const status = Number(match[1]);
  if (status === 401 || status === 403) return "sign-in rejected";
  if (status >= 500) return "server error";
  if (status === 409 || status === 423) return "conflict";
  if (status >= 400) return "rejected";
  return "error";
}
