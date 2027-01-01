import { ConnectionStatus } from "./connectionStatus";
import { SignalRState } from "../types/api";

export const SPLASH_MIN_MS = 1200;
export const SPLASH_FADE_MS = 300;

export function connectionAttemptResolved(opts: {
  demoMode: boolean;
  configReady: boolean;
  liveAttemptSettled: boolean;
  liveState: SignalRState;
}): boolean {
  if (opts.demoMode) return true;
  if (!opts.configReady) return false;
  if (opts.liveAttemptSettled) return true;
  return opts.liveState === "Connected" || opts.liveState === "Disconnected";
}

export function splashConnectionFailed(status: ConnectionStatus, liveState: SignalRState): boolean {
  if (status === "connected") return false;
  if (status === "connecting" || status === "reconnecting") return false;
  if (liveState === "Connecting" || liveState === "Reconnecting") return false;
  return (
    status === "offline" ||
    status === "authRejected" ||
    status === "serverUnreachable" ||
    liveState === "Disconnected"
  );
}

export function splashCanDismiss(opts: {
  rendererReady: boolean;
  connectionResolved: boolean;
  connected: boolean;
  elapsedMs: number;
}): boolean {
  return (
    opts.rendererReady &&
    opts.connectionResolved &&
    opts.connected &&
    opts.elapsedMs >= SPLASH_MIN_MS
  );
}

export function splashFailureCopy(status: ConnectionStatus): { title: string; detail: string } {
  if (status === "authRejected") {
    return {
      title: "Can't sign in to the garden controller",
      detail: "Check the desktop connection settings and try again.",
    };
  }
  return {
    title: "Can't reach the garden controller",
    detail: "Check the connection and try again.",
  };
}
