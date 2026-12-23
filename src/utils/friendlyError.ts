import { ApiError, ApiNetworkError, ApiTimeoutError } from "../services/apiClient";

export type ErrorKind = "unreachable" | "auth" | "conflict" | "validation" | "offline" | "unknown";

export interface FriendlyError {
  kind: ErrorKind;
  message: string;
  code: string;
  at: Date;
  canRetry: boolean;
}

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
export function toFriendlyError(err: unknown, at = new Date()): FriendlyError {
  if (err instanceof ApiError || err instanceof Error) {
    console.error("[hydrotronics]", err);
  }

  const { kind, code } = classify(err);
  let message = MESSAGES[kind];
  if (kind === "conflict") {
    const held = readHeldReason(err);
    if (held) message = `${message} ${held}.`;
  }

  return {
    kind,
    message,
    code,
    at,
    canRetry: kind !== "auth" && kind !== "validation",
  };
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
