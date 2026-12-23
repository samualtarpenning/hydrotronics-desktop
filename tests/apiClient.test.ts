import { describe, expect, it, vi } from "vitest";
import { HydrotronicsApiClient } from "../src/services/apiClient";

describe("HydrotronicsApiClient", () => {
  it("attaches X-Api-Key header on requests and hits v2 timers / camera routes", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => [],
      text: async () => "[]",
    });

    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com/",
      apiKey: "test-secret-key",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await client.getTimerRules({ deviceKind: "pump" });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.hydrotronicspro.com/api/v2/timers/rules?deviceKind=pump");
    expect((init.headers as Record<string, string>)["X-Api-Key"]).toBe("test-secret-key");
  });

  it("creates timer rules with deviceKind and full day names, omitting actuatorId", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({
        id: "4d26cb5c-92d7-4385-a586-247ba60a3cfb",
        actuatorId: "55555555-5555-4555-8555-555555555555",
        deviceKind: "lights",
        name: "Daylight",
        enabled: true,
        priority: 1,
        mode: "Window",
        daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
        startTime: "06:00:00",
        endTime: "20:00:00",
        desiredOn: true,
        onSeconds: null,
        offSeconds: null,
        windowStart: null,
        windowEnd: null,
        followPhotoperiod: false,
      }),
      text: async () => "",
    });

    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com/",
      apiKey: "test-secret-key",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const created = await client.createTimerRule({
      actuatorId: "act-lights",
      deviceKind: "lights",
      name: "Daylight",
      enabled: true,
      priority: 1,
      mode: "Window",
      daysOfWeek: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
      startTime: "06:00:00",
      endTime: "20:00:00",
      desiredOn: true,
      onSeconds: null,
      offSeconds: null,
      windowStart: null,
      windowEnd: null,
      followPhotoperiod: false,
    });

    const [, init] = mockFetch.mock.calls[0];
    const body = JSON.parse(String(init.body));
    expect(body.actuatorId).toBeUndefined();
    expect(body.deviceKind).toBe("lights");
    expect(body.daysOfWeek).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(created.daysOfWeek).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
    expect(created.deviceKind).toBe("lights");
  });

  it("builds camera timelapse export URL with query params", () => {
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com",
    });

    const exportUrl = client.getCameraExportUrl({
      from: "2026-12-09T00:00:00Z",
      to: "2026-12-22T23:59:59Z",
      fps: 8,
    });
    expect(exportUrl).toContain("/api/camera/timelapse/export?");
    expect(exportUrl).toContain("fps=8");
  });
});
