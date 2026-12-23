import { describe, expect, it } from "vitest";
import {
  CONNECTION_HYSTERESIS_MS,
  ConnectionSnapshot,
  bannerCopy,
  connectionPresentation,
  deriveConnectionStatus,
  liveUpdatesLabel,
  liveUpdatesValue,
  remoteAccessPill,
  shouldShowConnectionBanner,
  systemConnectionHeroLabel,
} from "../src/utils/connectionStatus";

function snap(overrides: Partial<ConnectionSnapshot> = {}): ConnectionSnapshot {
  return {
    liveState: "Connected",
    lastHttpStatus: null,
    lastHttpFailureKind: null,
    liveAuthRejected: false,
    liveServerError: false,
    navigatorOnline: true,
    notConnectedForMs: 0,
    ...overrides,
  };
}

describe("connection-state reducer", () => {
  it("returns connected when live updates are flowing and the last request succeeded", () => {
    expect(deriveConnectionStatus(snap())).toBe("connected");
    expect(connectionPresentation("connected").pillLabel).toBe("Connected");
  });

  it("prioritizes auth rejection over every other failure", () => {
    expect(deriveConnectionStatus(snap({ lastHttpStatus: 401, liveState: "Connected" }))).toBe(
      "authRejected"
    );
    expect(deriveConnectionStatus(snap({ lastHttpStatus: 403 }))).toBe("authRejected");
    expect(deriveConnectionStatus(snap({ liveAuthRejected: true, lastHttpStatus: 502 }))).toBe(
      "authRejected"
    );
    expect(connectionPresentation("authRejected").pillLabel).toBe("Sign-in rejected");
  });

  it("maps 5xx, timeouts, and live server errors to serverUnreachable", () => {
    expect(deriveConnectionStatus(snap({ lastHttpStatus: 502 }))).toBe("serverUnreachable");
    expect(deriveConnectionStatus(snap({ lastHttpStatus: 503, liveState: "Disconnected" }))).toBe(
      "serverUnreachable"
    );
    expect(
      deriveConnectionStatus(snap({ lastHttpFailureKind: "timeout", lastHttpStatus: null }))
    ).toBe("serverUnreachable");
    expect(deriveConnectionStatus(snap({ liveServerError: true }))).toBe("serverUnreachable");
    expect(connectionPresentation("serverUnreachable").pillLabel).toBe("Server unreachable");
  });

  it("treats a network failure while online as server unreachable", () => {
    expect(
      deriveConnectionStatus(
        snap({ lastHttpFailureKind: "network", navigatorOnline: true, liveState: "Disconnected" })
      )
    ).toBe("serverUnreachable");
  });

  it("goes offline when the browser is offline or live updates stay down", () => {
    expect(deriveConnectionStatus(snap({ navigatorOnline: false }))).toBe("offline");
    expect(deriveConnectionStatus(snap({ liveState: "Disconnected" }))).toBe("offline");
    expect(
      deriveConnectionStatus(
        snap({ liveState: "Reconnecting", notConnectedForMs: CONNECTION_HYSTERESIS_MS + 1 })
      )
    ).toBe("offline");
  });

  it("shows connecting and reconnecting immediately before the 10 s hysteresis", () => {
    expect(deriveConnectionStatus(snap({ liveState: "Connecting", notConnectedForMs: 2_000 }))).toBe(
      "connecting"
    );
    expect(
      deriveConnectionStatus(snap({ liveState: "Reconnecting", notConnectedForMs: 2_000 }))
    ).toBe("reconnecting");
    expect(connectionPresentation("reconnecting").pillLabel).toBe("Reconnecting…");
    expect(connectionPresentation("connecting").pillLabel).toBe("Connecting…");
  });

  it("shows the banner only for persistent problems", () => {
    expect(shouldShowConnectionBanner("connected", 0)).toBe(false);
    expect(shouldShowConnectionBanner("reconnecting", 4_000)).toBe(false);
    expect(shouldShowConnectionBanner("connecting", 4_000)).toBe(false);
    expect(shouldShowConnectionBanner("offline", 4_000)).toBe(false);
    expect(shouldShowConnectionBanner("offline", 10_000)).toBe(true);
    expect(shouldShowConnectionBanner("authRejected", 0)).toBe(true);
    expect(shouldShowConnectionBanner("serverUnreachable", 0)).toBe(true);
  });

  it("uses the same hero words as the header pill and never names a transport", () => {
    expect(systemConnectionHeroLabel("connected")).toBe("Connected");
    expect(systemConnectionHeroLabel("offline")).toBe("Offline");
    expect(liveUpdatesValue("connected")).toBe("Flowing");
    expect(liveUpdatesValue("reconnecting")).toBe("Paused");
    expect(liveUpdatesValue("offline")).toBe("Stopped");
    expect(liveUpdatesLabel("connected")).toBe("Connected");
    expect(remoteAccessPill("connected").label).toBe("ACTIVE");
    expect(remoteAccessPill("reconnecting").label).toBe("PAUSED");
    expect(remoteAccessPill("serverUnreachable").label).toBe("OFFLINE");
    expect(bannerCopy("serverUnreachable", "6:52 PM")).toEqual({
      title: "Server unreachable",
      message: "Controls paused · last known 6:52 PM",
    });

    const visible = [
      connectionPresentation("connected").pillLabel,
      connectionPresentation("authRejected").pillLabel,
      systemConnectionHeroLabel("connected"),
      liveUpdatesLabel("reconnecting"),
    ].join(" ");
    expect(visible.toLowerCase()).not.toMatch(/signalr|cloudflare|tunnel|hub/);
  });
});
