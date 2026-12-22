import { SignalRState } from "../types/api";

export type ConnectionTone = "connected" | "retry" | "offline";

export interface SidebarFooterPresentation {
  tone: ConnectionTone;
  dotColor: "#22C55E" | "#F59E0B" | "#EF4444";
  label: string;
  tag: "LIVE" | "RETRY" | "WAIT" | "OFFLINE";
  detail: string;
  latencyLabel: string;
  compactLabel: boolean;
}

export function connectionTone(state: SignalRState): ConnectionTone {
  if (state === "Connected") return "connected";
  if (state === "Connecting" || state === "Reconnecting") return "retry";
  return "offline";
}

export function connectionDotColor(state: SignalRState): SidebarFooterPresentation["dotColor"] {
  const tone = connectionTone(state);
  if (tone === "connected") return "#22C55E";
  if (tone === "retry") return "#F59E0B";
  return "#EF4444";
}

/**
 * Sidebar footer copy. Connected keeps the full "SignalR · Connected" label.
 * Reconnecting / Connecting / Disconnected drop the "SignalR · " prefix so the
 * right-side RETRY / WAIT / OFFLINE tag has room inside the 248 px rail.
 */
export function sidebarFooterPresentation(
  state: SignalRState,
  latencyMs: number | null | undefined
): SidebarFooterPresentation {
  const live = state === "Connected";
  const latencyLabel =
    live && latencyMs != null && Number.isFinite(latencyMs) ? `${Math.round(latencyMs)} ms` : "— ms";

  if (state === "Connected") {
    return {
      tone: "connected",
      dotColor: "#22C55E",
      label: "SignalR · Connected",
      tag: "LIVE",
      detail: "Live updates flowing",
      latencyLabel,
      compactLabel: false,
    };
  }

  if (state === "Reconnecting") {
    return {
      tone: "retry",
      dotColor: "#F59E0B",
      label: "Reconnecting…",
      tag: "RETRY",
      detail: "Live updates paused · retrying",
      latencyLabel: "— ms",
      compactLabel: true,
    };
  }

  if (state === "Connecting") {
    return {
      tone: "retry",
      dotColor: "#F59E0B",
      label: "Connecting…",
      tag: "WAIT",
      detail: "Opening live connection",
      latencyLabel: "— ms",
      compactLabel: true,
    };
  }

  return {
    tone: "offline",
    dotColor: "#EF4444",
    label: "Disconnected",
    tag: "OFFLINE",
    detail: "Live updates stopped",
    latencyLabel: "— ms",
    compactLabel: true,
  };
}

/** System page Connection hero. Connected keeps the SignalR prefix. */
export function systemConnectionHeroLabel(state: SignalRState): string {
  if (state === "Connected") return "SignalR Connected";
  if (state === "Reconnecting") return "Reconnecting…";
  if (state === "Connecting") return "Connecting…";
  return "Disconnected";
}

export function tunnelStatusPill(state: SignalRState): {
  label: "ACTIVE" | "PAUSED" | "OFFLINE";
  tone: ConnectionTone;
} {
  if (state === "Connected") return { label: "ACTIVE", tone: "connected" };
  if (state === "Connecting" || state === "Reconnecting") return { label: "PAUSED", tone: "retry" };
  return { label: "OFFLINE", tone: "offline" };
}

export function signalRHubServiceLabel(state: SignalRState): string {
  if (state === "Connected") return "Connected";
  if (state === "Reconnecting") return "Reconnecting…";
  if (state === "Connecting") return "Connecting…";
  return "Disconnected";
}
