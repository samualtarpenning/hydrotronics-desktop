import { describe, expect, it, vi } from "vitest";
import { HydrotronicsApiClient } from "../src/services/apiClient";

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe("updates API client", () => {
  it("sends X-Client-Version and hits the updates routes", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      jsonResponse({
        lastCheckedUtc: "2026-12-23T02:05:00Z",
        checkInProgress: false,
        activeJobId: null,
        serverHasInternet: true,
        targets: [],
      })
    );
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.example.test",
      apiKey: "k",
      fetchImpl: mockFetch as unknown as typeof fetch,
      clientVersion: "1.0.0",
    });

    await client.getUpdates();
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.example.test/api/v2/updates");
    expect((init.headers as Record<string, string>)["X-Client-Version"]).toBe("1.0.0");
    expect((init.headers as Record<string, string>)["X-Api-Key"]).toBe("k");
  });

  it("posts install, retry, and cancel to the contract routes", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ jobId: "upd-1", status: "queued" }, 202))
      .mockResolvedValueOnce(jsonResponse({ jobId: "upd-2", retryOf: "upd-1" }, 202))
      .mockResolvedValueOnce(jsonResponse({ jobId: "upd-1", cancelRequested: true }, 202));
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.example.test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await client.installUpdates({ targets: "all", force: true });
    expect(mockFetch.mock.calls[0][0]).toBe("https://api.example.test/api/v2/updates/install");
    expect(JSON.parse(String(mockFetch.mock.calls[0][1].body))).toEqual({ targets: "all", force: true });

    await client.retryUpdateTarget("upd-1", "kiosk");
    expect(mockFetch.mock.calls[1][0]).toBe(
      "https://api.example.test/api/v2/updates/jobs/upd-1/targets/kiosk/retry"
    );

    await client.cancelUpdateJob("upd-1");
    expect(mockFetch.mock.calls[2][0]).toBe("https://api.example.test/api/v2/updates/jobs/upd-1/cancel");
  });

  it("reads update settings from the settings section", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      jsonResponse({
        updates: {
          autoCheck: "weekly",
          installWindow: null,
          autoInstall: false,
          skipWhileActuatorsBusy: true,
          busyPolicy: "wait",
          busyWaitMaxMinutes: 30,
          channel: "stable",
        },
      })
    );
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.example.test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    const settings = await client.getUpdateSettings();
    expect(settings.autoCheck).toBe("weekly");
    expect(mockFetch.mock.calls[0][0]).toBe("https://api.example.test/api/v2/settings");
  });
});
