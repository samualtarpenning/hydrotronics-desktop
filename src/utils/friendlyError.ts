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

const UPDATE_CODE_RE = /^UPD_[A-Z0-9_]+$/;

export interface UpdateErrorContext {
  system?: string;
  version?: string | null;
  start?: string | null;
}

const UPDATE_MESSAGES: Record<string, string> = {
  UPD_TARGET_OFFLINE: "{System} is offline — it'll update when it reconnects.",
  UPD_NO_INTERNET: "The server can't reach the internet to download updates.",
  UPD_DOWNLOAD_FAILED: "The download didn't finish. Try again.",
  UPD_CHECKSUM_MISMATCH: "The download didn't verify. Try again.",
  UPD_PUSH_FAILED: "Couldn't send the update to {System}. Try again.",
  UPD_INSTALL_FAILED: "{System} couldn't install the update. Nothing was changed.",
  UPD_HEALTH_FAILED_ROLLED_BACK: "{System} didn't come back after updating. It was rolled back to v{x}.",
  UPD_ROLLBACK_FAILED: "{System} didn't come back and couldn't roll back. Check it in person.",
  UPD_OTA_FAILED: "The update didn't finish. The controller may need its previous version reinstalled.",
  UPD_OTA_UNSUPPORTED: "Remote updates coming soon.",
  UPD_BUSY_ACTUATORS: "Skipped because the pumps were busy. It'll try again next time.",
  UPD_OUTSIDE_WINDOW: "Outside your install window. It'll run at {start}.",
  UPD_JOB_IN_PROGRESS: "An update is already running.",
  UPD_NOTHING_TO_INSTALL: "Everything is up to date.",
  UPD_CANCELLED: "Stopped. The remaining systems weren't updated.",
  UPD_CLIENT_MANAGED: 'This app updates itself. Use "Restart app to finish".',
  UPD_HELPER_UNAVAILABLE: "Something went wrong with the update. Try again.",
  UPD_HELPER_TIMEOUT: "Something went wrong with the update. Try again.",
  UPD_NO_RELEASE_SOURCE: "Something went wrong with the update. Try again.",
  UPD_JOB_NOT_FOUND: "Something went wrong with the update. Try again.",
  UPD_JOB_NOT_CANCELLABLE: "Something went wrong with the update. Try again.",
  UPD_TARGET_NOT_RETRYABLE: "Something went wrong with the update. Try again.",
  UPD_UNKNOWN_TARGET: "Something went wrong with the update. Try again.",
  UPD_INVALID_SETTINGS: "Something went wrong with the update. Try again.",
  UPD_SERVER_NO_RESPONSE: "The server hasn't come back yet. Check that it's powered on, then Retry.",
};

function fillUpdateCopy(template: string, ctx: UpdateErrorContext = {}): string {
  const system = ctx.system?.trim() || "This system";
  const version = ctx.version ? String(ctx.version).replace(/^v/i, "") : "the previous version";
  const start = ctx.start?.trim() || "the next window";
  return template.replaceAll("{System}", system).replaceAll("{x}", version).replaceAll("{start}", start);
}

export function toFriendlyUpdateError(code: string, ctx: UpdateErrorContext = {}): string {
  const template = UPDATE_MESSAGES[code] ?? "The update didn't finish. Try again.";
  return fillUpdateCopy(template, ctx);
}

export function readUpdateErrorCode(err: unknown): string | null {
  if (!(err instanceof ApiError) || !err.body) return null;
  try {
    const parsed = JSON.parse(err.body) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const code = (parsed as { code?: unknown }).code;
    return typeof code === "string" && UPDATE_CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function isUpdatesUnavailableError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 501);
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

  const updateCode = readUpdateErrorCode(err);
  if (updateCode) {
    return {
      kind: updateCode === "UPD_JOB_IN_PROGRESS" || updateCode === "UPD_BUSY_ACTUATORS" ? "conflict" : "unknown",
      message: toFriendlyUpdateError(updateCode),
      code: updateCode,
      at,
      canRetry: updateCode !== "UPD_OTA_UNSUPPORTED" && updateCode !== "UPD_NOTHING_TO_INSTALL",
    };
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
