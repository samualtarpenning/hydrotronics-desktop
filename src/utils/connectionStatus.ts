import { SignalRState } from "../types/api";

export type ConnectionStatus =
  | "connected"
  | "connecting"
  | "reconnecting"
  | "offline"
  | "authRejected"
  | "serverUnreachable";

export type HttpFailureKind = "http" | "network" | "timeout";

export const CONNECTION_HYSTERESIS_MS = 10_000;

export interface ConnectionSnapshot {
  liveState: SignalRState;
  lastHttpStatus: number | null;
  lastHttpFailureKind: HttpFailureKind | null;
  liveAuthRejected: boolean;
  liveServerError: boolean;
  navigatorOnline: boolean;
  notConnectedForMs: number;
}

export interface ConnectionPresentation {
  status: ConnectionStatus;
  pillLabel: string;
  popoverTitle: string;
  glyph: "check" | "sync" | "offline" | "lock" | "alert";
  tone: "ok" | "retry" | "bad";
  glyphColor: string;
  labelColor: string;
}

export function deriveConnectionStatus(snapshot: ConnectionSnapshot): ConnectionStatus {
  if (
    snapshot.lastHttpStatus === 401 ||
    snapshot.lastHttpStatus === 403 ||
    snapshot.liveAuthRejected
  ) {
    return "authRejected";
  }

  const serverHttp =
    snapshot.lastHttpStatus === 500 ||
    snapshot.lastHttpStatus === 502 ||
    snapshot.lastHttpStatus === 503 ||
    snapshot.lastHttpStatus === 504;
  if (
    serverHttp ||
    snapshot.lastHttpFailureKind === "timeout" ||
    snapshot.liveServerError ||
    (snapshot.lastHttpFailureKind === "network" && snapshot.navigatorOnline)
  ) {
    return "serverUnreachable";
  }

  if (
    !snapshot.navigatorOnline ||
    snapshot.liveState === "Disconnected" ||
    (snapshot.liveState !== "Connected" && snapshot.notConnectedForMs > CONNECTION_HYSTERESIS_MS)
  ) {
    return "offline";
  }

  if (snapshot.liveState === "Reconnecting") return "reconnecting";
  if (snapshot.liveState === "Connecting") return "connecting";
  return "connected";
}

export function shouldShowConnectionBanner(
  status: ConnectionStatus,
  notConnectedForMs: number
): boolean {
  if (status === "authRejected" || status === "serverUnreachable") return true;
  if (status === "offline" && notConnectedForMs >= CONNECTION_HYSTERESIS_MS) return true;
  return false;
}

export function connectionPresentation(status: ConnectionStatus): ConnectionPresentation {
  switch (status) {
    case "connected":
      return {
        status,
        pillLabel: "Connected",
        popoverTitle: "Connected",
        glyph: "check",
        tone: "ok",
        glyphColor: "#30D158",
        labelColor: "#F5F7FA",
      };
    case "connecting":
      return {
        status,
        pillLabel: "Connecting…",
        popoverTitle: "Connecting…",
        glyph: "sync",
        tone: "retry",
        glyphColor: "#FF9F0A",
        labelColor: "#FFB84D",
      };
    case "reconnecting":
      return {
        status,
        pillLabel: "Reconnecting…",
        popoverTitle: "Reconnecting…",
        glyph: "sync",
        tone: "retry",
        glyphColor: "#FF9F0A",
        labelColor: "#FFB84D",
      };
    case "offline":
      return {
        status,
        pillLabel: "Offline",
        popoverTitle: "Offline",
        glyph: "offline",
        tone: "bad",
        glyphColor: "#FF453A",
        labelColor: "#FF7A72",
      };
    case "authRejected":
      return {
        status,
        pillLabel: "Sign-in rejected",
        popoverTitle: "Sign-in rejected",
        glyph: "lock",
        tone: "bad",
        glyphColor: "#FF453A",
        labelColor: "#FF7A72",
      };
    case "serverUnreachable":
      return {
        status,
        pillLabel: "Server unreachable",
        popoverTitle: "Server unreachable",
        glyph: "alert",
        tone: "bad",
        glyphColor: "#FF453A",
        labelColor: "#FF7A72",
      };
  }
}

export function connectionExplanation(
  status: ConnectionStatus,
  lastKnownLabel: string | null
): string {
  const lastKnown = lastKnownLabel
    ? `Showing last known values from ${lastKnownLabel}.`
    : "No data received yet.";

  switch (status) {
    case "connected":
      return "Live updates are flowing from the grow server.";
    case "connecting":
      return "Connecting to the grow server…";
    case "reconnecting":
      return lastKnownLabel
        ? `Lost the live connection to the grow server. Retrying automatically. ${lastKnown}`
        : "Lost the live connection to the grow server. Retrying automatically. No data received yet.";
    case "offline":
      return lastKnownLabel ? `No connection. ${lastKnown}` : "No connection. No data received yet.";
    case "authRejected":
      return "The server rejected this app's key. Check the API key in Settings.";
    case "serverUnreachable":
      return lastKnownLabel
        ? `Couldn't reach the grow server. It may be restarting. ${lastKnown}`
        : "Couldn't reach the grow server. It may be restarting. No data received yet.";
  }
}

export function bannerCopy(
  status: ConnectionStatus,
  lastKnownLabel: string | null
): { title: string; message: string } | null {
  const lastKnown = lastKnownLabel ?? "—";
  if (status === "offline") {
    return { title: "Offline", message: `Controls paused · last known ${lastKnown}` };
  }
  if (status === "authRejected") {
    return { title: "Sign-in rejected", message: "Check the API key in Settings · Controls paused" };
  }
  if (status === "serverUnreachable") {
    return { title: "Server unreachable", message: `Controls paused · last known ${lastKnown}` };
  }
  return null;
}

export function disabledControlTooltip(status: ConnectionStatus): string {
  if (status === "authRejected") return "Unavailable while sign-in is rejected";
  if (status === "offline") return "Unavailable while the app is offline";
  return "Unavailable while the server is unreachable";
}

export function liveUpdatesValue(status: ConnectionStatus): "Flowing" | "Paused" | "Stopped" {
  if (status === "connected") return "Flowing";
  if (status === "connecting" || status === "reconnecting") return "Paused";
  return "Stopped";
}

export function liveUpdatesLabel(status: ConnectionStatus): string {
  if (status === "connected") return "Connected";
  if (status === "reconnecting") return "Reconnecting…";
  if (status === "connecting") return "Connecting…";
  return "Disconnected";
}

export function remoteAccessPill(status: ConnectionStatus): {
  label: "ACTIVE" | "PAUSED" | "OFFLINE";
  tone: "connected" | "retry" | "offline";
} {
  if (status === "connected") return { label: "ACTIVE", tone: "connected" };
  if (status === "connecting" || status === "reconnecting") return { label: "PAUSED", tone: "retry" };
  return { label: "OFFLINE", tone: "offline" };
}

export function systemConnectionHeroLabel(status: ConnectionStatus): string {
  return connectionPresentation(status).pillLabel;
}

export function announcementForStatus(status: ConnectionStatus, bannerVisible: boolean): string {
  const label = connectionPresentation(status).pillLabel;
  if (bannerVisible && (status === "offline" || status === "authRejected" || status === "serverUnreachable")) {
    return `Connection: ${label}. Controls paused.`;
  }
  return `Connection: ${label}`;
}
