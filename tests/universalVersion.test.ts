import { describe, expect, it } from "vitest";
import {
  displayCurrentUpdateVersion,
  resolveUniversalServerVersion,
  serverApiCurrentVersion,
} from "../src/utils/updates";
import { DEMO_UPDATE_INVENTORY_AVAILABLE } from "../src/utils/updateFixtures";

describe("universal server version", () => {
  it("prefers dashboard/status serverVersion, then the server-api inventory version", () => {
    expect(
      resolveUniversalServerVersion({
        serverVersion: "4.6.0",
        statusVersion: "4.5.2",
        inventory: DEMO_UPDATE_INVENTORY_AVAILABLE,
        connected: true,
        localVersion: "1.0.0",
      })
    ).toBe("4.6.0");

    expect(
      resolveUniversalServerVersion({
        serverVersion: null,
        statusVersion: "4.5.2",
        inventory: DEMO_UPDATE_INVENTORY_AVAILABLE,
        connected: true,
        localVersion: "1.0.0",
      })
    ).toBe("4.5.2");

    expect(serverApiCurrentVersion(DEMO_UPDATE_INVENTORY_AVAILABLE)).toBe("4.5.2");
    expect(
      resolveUniversalServerVersion({
        serverVersion: "",
        statusVersion: null,
        inventory: DEMO_UPDATE_INVENTORY_AVAILABLE,
        connected: true,
        localVersion: "1.0.0",
      })
    ).toBe("4.5.2");
  });

  it("falls back to the local version only when disconnected or unknown", () => {
    expect(
      resolveUniversalServerVersion({
        serverVersion: null,
        statusVersion: "",
        inventory: null,
        connected: false,
        localVersion: "1.0.0",
      })
    ).toBe("1.0.0");

    expect(
      resolveUniversalServerVersion({
        serverVersion: null,
        statusVersion: null,
        inventory: null,
        connected: true,
        localVersion: "1.0.0",
      })
    ).toBeNull();
  });

  it("shows the universal server version as the current Updates version", () => {
    expect(displayCurrentUpdateVersion("4.6.0", "1.0.0")).toBe("v4.6.0");
    expect(displayCurrentUpdateVersion("4.6.0", "80617f4")).toBe("v4.6.0");
    expect(displayCurrentUpdateVersion(null, "2.3.1")).toBe("v2.3.1");
    expect(displayCurrentUpdateVersion(null, null)).toBe("—");
  });
});
