import { describe, expect, it } from "vitest";
import {
  SPLASH_MIN_MS,
  connectionAttemptResolved,
  splashCanDismiss,
  splashConnectionFailed,
  splashFailureCopy,
} from "../src/utils/splash";
import { loaderRingOnly, loaderSlowLabel } from "../src/utils/loaderLabel";

describe("launch splash timing", () => {
  it("waits for the renderer, the connection attempt, a live connection, and 1.2 s", () => {
    expect(
      splashCanDismiss({
        rendererReady: true,
        connectionResolved: true,
        connected: true,
        elapsedMs: SPLASH_MIN_MS,
      })
    ).toBe(true);
    expect(
      splashCanDismiss({
        rendererReady: true,
        connectionResolved: true,
        connected: true,
        elapsedMs: SPLASH_MIN_MS - 1,
      })
    ).toBe(false);
    expect(
      splashCanDismiss({
        rendererReady: true,
        connectionResolved: false,
        connected: false,
        elapsedMs: 4000,
      })
    ).toBe(false);
  });

  it("treats the first live attempt as resolved once it settles or leaves Connecting", () => {
    expect(
      connectionAttemptResolved({
        demoMode: false,
        configReady: true,
        liveAttemptSettled: true,
        liveState: "Disconnected",
      })
    ).toBe(true);
    expect(
      connectionAttemptResolved({
        demoMode: false,
        configReady: false,
        liveAttemptSettled: false,
        liveState: "Connecting",
      })
    ).toBe(false);
  });

  it("keeps a friendly garden-controller error on the splash when the attempt fails", () => {
    expect(splashConnectionFailed("serverUnreachable", "Disconnected")).toBe(true);
    expect(splashFailureCopy("serverUnreachable").title).toBe("Can't reach the garden controller");
    expect(splashFailureCopy("authRejected").title).not.toMatch(/signalr|cloudflare|esp8266|\bpi\b/i);
  });
});

describe("loader presentation helpers", () => {
  it("uses the ring-only variant at 40 px and below", () => {
    expect(loaderRingOnly(40)).toBe(true);
    expect(loaderRingOnly(64)).toBe(false);
    expect(loaderRingOnly(64, "ring")).toBe(true);
  });

  it("builds the slow loading label from the active label", () => {
    expect(loaderSlowLabel("Loading report…")).toBe("Still loading report…");
    expect(loaderSlowLabel("Loading trends…")).toBe("Still loading trends…");
  });
});
