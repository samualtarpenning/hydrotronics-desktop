import { describe, expect, it, vi } from "vitest";
import { HydrotronicsApiClient } from "../src/services/apiClient";
import { historyBucketParam } from "../src/utils/historyQuery";
import { RESOLUTION_BUCKET } from "../src/utils/trends";
import { fetchTrendsHistory, trendsLoadError } from "../src/utils/trendsLoad";
import { HistoryPointDto } from "../src/types/api";

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function point(time: string, average: number): HistoryPointDto {
  return { timestampUtc: time, average, value: null, min: average, max: average };
}

describe("history query contract", () => {
  it("maps chart resolutions onto the buckets the live API accepts", () => {
    expect(RESOLUTION_BUCKET).toEqual({ raw: "raw", hourly: "hour", daily: "day" });
    expect(historyBucketParam("hourly")).toBe("hour");
    expect(historyBucketParam("5min")).toBe("raw");
    expect(historyBucketParam("daily")).toBe("day");
  });

  it("sends ISO from/to and a valid bucket, and does not send hours or range", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      jsonResponse({
        points: [{ time: "2026-12-31T01:00:00Z", average: 61, min: 60, max: 62 }],
      })
    );
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    const from = new Date("2026-12-31T00:33:00.000Z");
    const to = new Date("2027-01-01T00:33:00.000Z");
    const points = await client.getHistory("humidity", 24, {
      from,
      to,
      bucket: "hour",
      range: "24h",
    });
    expect(points).toHaveLength(1);
    const url = String(mockFetch.mock.calls[0][0]);
    const parsed = new URL(url);
    expect(parsed.searchParams.get("metric")).toBe("humidity");
    expect(parsed.searchParams.get("bucket")).toBe("hour");
    expect(parsed.searchParams.get("from")).toBe("2026-12-31T00:33:00.000Z");
    expect(parsed.searchParams.get("to")).toBe("2027-01-01T00:33:00.000Z");
    expect(parsed.searchParams.get("hours")).toBeNull();
    expect(parsed.searchParams.get("range")).toBeNull();
    expect(parsed.searchParams.get("pageSize")).toBe("200");
  });

  it("follows history pages until a short page and stops when the server repeats an unpaged series", async () => {
    const page1 = Array.from({ length: 200 }, (_, i) => ({
      time: new Date(Date.UTC(2026, 11, 31, 0, i)).toISOString(),
      average: i,
    }));
    const page2 = [{ time: "2027-01-01T00:00:00.000Z", average: 9 }];
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ points: page1, page: 1, pageSize: 200, total: 201 }))
      .mockResolvedValueOnce(jsonResponse({ points: page2, page: 2, pageSize: 200, total: 201 }));
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    const points = await client.getHistory("temperature", 24, {
      from: new Date("2026-12-31T00:00:00Z"),
      to: new Date("2027-01-01T00:00:00Z"),
      bucket: "raw",
    });
    expect(points).toHaveLength(201);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String(mockFetch.mock.calls[1][0])).toContain("page=2");

    const repeated = vi.fn().mockResolvedValue(jsonResponse({ points: page1 }));
    const unpaged = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com",
      fetchImpl: repeated as unknown as typeof fetch,
    });
    const again = await unpaged.getHistory("humidity", 24, {
      from: new Date("2026-12-31T00:00:00Z"),
      to: new Date("2027-01-01T00:00:00Z"),
      bucket: "hour",
    });
    expect(again).toHaveLength(200);
    expect(repeated).toHaveBeenCalledTimes(2);
  });

  it("pages alerts at 200 so a clamped first page does not hide later alarms", async () => {
    const first = Array.from({ length: 200 }, (_, i) => ({
      id: `a-${i}`,
      severity: "warning",
      message: "high",
      createdAtUtc: "2026-12-31T12:00:00Z",
    }));
    const second = [
      {
        id: "a-200",
        severity: "critical",
        message: "high",
        createdAtUtc: "2026-12-31T13:00:00Z",
      },
    ];
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(first))
      .mockResolvedValueOnce(jsonResponse(second));
    const client = new HydrotronicsApiClient({
      baseUrl: "https://api.hydrotronicspro.com",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    const alerts = await client.getAlerts(false);
    expect(alerts).toHaveLength(201);
    expect(String(mockFetch.mock.calls[0][0])).toContain("pageSize=200");
    expect(String(mockFetch.mock.calls[1][0])).toContain("page=2");
  });
});

describe("independent Trends fetches", () => {
  it("keeps series that loaded when another metric or relay request fails", async () => {
    const api = {
      getHistory: vi.fn(async (metric: string) => {
        if (metric === "airQuality") throw new Error("HTTP 400");
        return [point("2026-12-31T01:00:00.000Z", metric === "vpd" ? 1.1 : 70)];
      }),
      getActuatorHistory: vi.fn(async (id: string) => {
        if (id === "fan") throw new Error("HTTP 500");
        return [
          {
            actuatorId: id,
            onFromUtc: "2026-12-31T02:00:00.000Z",
            toUtc: "2026-12-31T03:00:00.000Z",
          },
        ];
      }),
    };
    const result = await fetchTrendsHistory(api, {
      from: new Date("2026-12-31T00:33:00Z"),
      to: new Date("2027-01-01T00:33:00Z"),
      hours: 24,
      bucket: "hour",
      compare: true,
      actuatorIds: ["lights", "fan"],
    });
    expect(result.history.humidity).toHaveLength(1);
    expect(result.history.airTemp).toHaveLength(1);
    expect(result.history.vpd).toHaveLength(1);
    expect(result.history.airQuality).toBeUndefined();
    expect(result.runs.lights).toHaveLength(1);
    expect(result.runs.fan).toBeUndefined();
    expect(result.failures).toEqual(["Air quality", "relay history"]);
    expect(trendsLoadError(result.failures)).toBe("Could not load Air quality, relay history.");
  });
});
