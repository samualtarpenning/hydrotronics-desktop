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
