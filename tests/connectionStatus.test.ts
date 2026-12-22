import { describe, expect, it } from "vitest";
import {
  connectionDotColor,
  sidebarFooterPresentation,
  systemConnectionHeroLabel,
  tunnelStatusPill,
} from "../src/utils/connectionStatus";

describe("sidebar SignalR footer state labels", () => {
  it("binds Connected to a green LIVE card with the full SignalR label", () => {
    const footer = sidebarFooterPresentation("Connected", 84);
    expect(footer.dotColor).toBe("#22C55E");
    expect(footer.label).toBe("SignalR · Connected");
    expect(footer.tag).toBe("LIVE");
    expect(footer.detail).toBe("Live updates flowing");
    expect(footer.latencyLabel).toBe("84 ms");
    expect(connectionDotColor("Connected")).toBe("#22C55E");
  });

  it("uses concise Reconnecting / Disconnected labels so the tag has room", () => {
    const retry = sidebarFooterPresentation("Reconnecting", 84);
    expect(retry.dotColor).toBe("#F59E0B");
    expect(retry.label).toBe("Reconnecting…");
    expect(retry.label.includes("SignalR")).toBe(false);
    expect(retry.tag).toBe("RETRY");
    expect(retry.latencyLabel).toBe("— ms");

    const offline = sidebarFooterPresentation("Disconnected", 84);
    expect(offline.dotColor).toBe("#EF4444");
    expect(offline.label).toBe("Disconnected");
    expect(offline.label.includes("SignalR")).toBe(false);
    expect(offline.tag).toBe("OFFLINE");
    expect(offline.latencyLabel).toBe("— ms");
  });

  it("treats first-connect as amber WAIT and never shows a stale latency", () => {
    const connecting = sidebarFooterPresentation("Connecting", 120);
    expect(connecting.dotColor).toBe("#F59E0B");
    expect(connecting.label).toBe("Connecting…");
    expect(connecting.tag).toBe("WAIT");
    expect(connecting.latencyLabel).toBe("— ms");
  });
});

describe("system page SignalR labels", () => {
  it("keeps SignalR Connected on the hero and concise labels otherwise", () => {
    expect(systemConnectionHeroLabel("Connected")).toBe("SignalR Connected");
    expect(systemConnectionHeroLabel("Reconnecting")).toBe("Reconnecting…");
    expect(systemConnectionHeroLabel("Disconnected")).toBe("Disconnected");
  });

  it("maps tunnel pills strictly from SignalR state", () => {
    expect(tunnelStatusPill("Connected").label).toBe("ACTIVE");
    expect(tunnelStatusPill("Reconnecting").label).toBe("PAUSED");
    expect(tunnelStatusPill("Disconnected").label).toBe("OFFLINE");
  });
});
