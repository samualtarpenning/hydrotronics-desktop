import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  clampHistoryRange,
  clampRangeToEarliest,
  commandSourceLabel,
  createDose,
  fetchHarvests,
  fetchStageHistory,
  loadCapabilities,
  mapCommand,
  mapDose,
  mapHarvest,
  mapRssi,
  mapRuleHistory,
  mapStage,
  parseCapabilities,
  parsePage,
  REPORT_SOURCE_FIXTURES,
  resetReportSourceCache,
  ruleResultLabel,
  sourceEarliest,
  validateDoseInput,
  validateHarvestInput,
  validateWattage,
} from "../src/api/reportSources";

const api = {
  buildUrl: (path: string) => `https://example.test${path}`,
  buildHeaders: () => ({ Accept: "application/json", "X-Api-Key": "test" }),
};

describe("report source contract", () => {
  beforeEach(() => {
    resetReportSourceCache();
    vi.unstubAllGlobals();
  });

  it("reads reportSources and ignores extra capability fields", () => {
    const parsed = parseCapabilities(REPORT_SOURCE_FIXTURES.capabilities);
    expect(parsed.reportSources).toContain("harvests");
    expect(parsed.olderServer).toBe(false);
    expect(sourceEarliest(parsed, "actuatorCommands")).toBe("2026-12-28T06:00:00.000Z");
    expect(sourceEarliest(parsed, "ruleHistory")).toBeNull();
  });

  it("falls back when capabilities omit the sources list", () => {
    const parsed = parseCapabilities({ reportSources: ["rssiHistory"] });
    expect(parsed.reportSources).toEqual(["rssiHistory"]);
    expect(parsed.sources).toEqual([]);
    expect(sourceEarliest(parsed, "rssiHistory")).toBeNull();
  });

  it("clamps a range forward to the source earliest timestamp", () => {
    const clamped = clampRangeToEarliest("2026-12-20T00:00:00.000Z", "2026-12-31T00:00:00.000Z", "2026-12-28T06:00:00.000Z");
    expect(clamped.fromUtc).toBe("2026-12-28T06:00:00.000Z");
  });

  it("treats a missing capabilities endpoint as no sources", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 404,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({}),
      })
    );
    const caps = await loadCapabilities(api, true);
    expect(caps.olderServer).toBe(true);
    expect(caps.reportSources).toEqual([]);
  });

  it("caches capabilities so a second call does not refetch", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => REPORT_SOURCE_FIXTURES.capabilities,
    });
    vi.stubGlobal("fetch", fetchMock);
    await loadCapabilities(api, true);
    await loadCapabilities(api);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clamps a history window to 366 days and never past now", () => {
    const range = clampHistoryRange("2024-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "2026-12-31T18:00:00.000Z");
    expect(range.toUtc).toBe("2026-12-31T18:00:00.000Z");
    expect(Date.parse(range.toUtc) - Date.parse(range.fromUtc)).toBe(366 * 24 * 3_600_000);
  });

  it("parses the real report DTOs, including numeric ids", () => {
    const command = mapCommand(REPORT_SOURCE_FIXTURES.commands.items[0] as unknown as Record<string, unknown>);
    expect(command?.id).toBe("12");
    expect(command?.source).toBe("timer");
    expect(command?.deviceId).toBe("22222222-2222-4222-8222-222222222222");
    expect(mapCommand({ ...(REPORT_SOURCE_FIXTURES.commands.items[1] as object), source: "alarm" } as Record<string, unknown>)).toBeNull();
    expect(commandSourceLabel("manual")).toBe("Manual");
    expect(commandSourceLabel("system")).toBe("System");

    const skipped = mapRuleHistory(REPORT_SOURCE_FIXTURES.rules.items[1] as unknown as Record<string, unknown>);
    expect(skipped?.result).toBe("skipped");
    expect(ruleResultLabel(skipped!.result, skipped!.reason)).toBe("Skipped: condition false");

    const rssi = mapRssi(REPORT_SOURCE_FIXTURES.rssi.items[0] as unknown as Record<string, unknown>);
    expect(rssi?.deviceName).toBe("Garden sensors");
    expect(rssi?.rssiDbm).toBe(-62);

    const stage = mapStage(REPORT_SOURCE_FIXTURES.stages.items[0] as unknown as Record<string, unknown>);
    expect(stage?.id).toBe("2");
    expect(stage?.stage).toBe("flowering");

    const dose = mapDose(REPORT_SOURCE_FIXTURES.doses.items[0] as unknown as Record<string, unknown>);
    expect(dose?.kind).toBe("phDown");
    expect(dose?.source).toBe("manual");
    expect(dose?.phBefore).toBe(6.4);

    const harvest = mapHarvest(REPORT_SOURCE_FIXTURES.harvests.items[0] as unknown as Record<string, unknown>);
    expect(harvest?.weightGrams).toBe(120.5);
    expect(harvest?.date).toBe("2026-12-30");

    const page = parsePage(REPORT_SOURCE_FIXTURES.harvests, mapHarvest);
    expect(page.total).toBe(1);
    expect(page.items[0]?.weightGrams).toBe(120.5);
  });

  it("follows harvest pages until total is covered", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const page = new URL(url).searchParams.get("page");
      const body =
        page === "1"
          ? { items: [REPORT_SOURCE_FIXTURES.harvests.items[0]], total: 2, page: 1, pageSize: 500 }
          : {
              items: [{ id: 2, date: "2026-12-31", weightGrams: 180, grade: "B" }],
              total: 2,
              page: 2,
              pageSize: 500,
            };
      return {
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => body,
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const rows = await fetchHarvests(api, "2026-12-25T06:00:00.000Z", "2027-01-01T00:16:00.000Z");
    expect(rows).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("validates dose, harvest, and wattage entry", () => {
    expect(validateDoseInput({ kind: "nutrientA", amountMl: 12 })).toBeNull();
    expect(validateDoseInput({ kind: "nutrientA", amountMl: 0 })).toMatch(/mL/);
    expect(validateHarvestInput({ date: "2026-12-30", weightGrams: 0, grade: "A" })).toBeNull();
    expect(validateHarvestInput({ date: "2026-12-30", weightGrams: 240, grade: "A" })).toBeNull();
    expect(validateHarvestInput({ date: "Dec 30", weightGrams: 240 })).toMatch(/date/);
    expect(validateWattage({ lights: 120, pump: 40, fan: 18, exhaust: 22 })).toBeNull();
    expect(validateWattage({ lights: 9000, pump: 40, fan: 18, exhaust: 22 })).toMatch(/5000/);
  });

  it("requests stage history with the report range", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => REPORT_SOURCE_FIXTURES.stages,
    });
    vi.stubGlobal("fetch", fetchMock);
    await fetchStageHistory(api, "2026-12-01T06:00:00.000Z", "2026-12-31T06:00:00.000Z");
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/api/stages/history?");
    expect(url).toContain("from=");
    expect(url).toContain("to=");
    expect(url).toContain("pageSize=500");
  });

  it("posts a dose without a source field", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => REPORT_SOURCE_FIXTURES.doses.items[0],
    });
    vi.stubGlobal("fetch", fetchMock);
    await createDose(api, { ts: "2026-12-30T15:00:00.000Z", kind: "phDown", amountMl: 2.5 });
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.source).toBeUndefined();
    expect(body.kind).toBe("phDown");
    expect(body.amountMl).toBe(2.5);
  });
});
