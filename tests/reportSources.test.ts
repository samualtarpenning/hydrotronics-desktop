import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  clampHistoryRange,
  fetchHarvests,
  loadCapabilities,
  parseCapabilities,
  parsePage,
  REPORT_SOURCE_FIXTURES,
  resetReportSourceCache,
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

  it("parses paged harvest fixtures and drops incomplete rows", () => {
    const page = parsePage(REPORT_SOURCE_FIXTURES.harvests, (row) => {
      if (typeof row.id !== "string" || typeof row.weightGrams !== "number") return null;
      return { id: row.id, weightGrams: row.weightGrams };
    });
    expect(page.total).toBe(1);
    expect(page.items[0]?.weightGrams).toBe(240);
  });

  it("follows harvest pages until total is covered", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      const page = new URL(url).searchParams.get("page");
      const body =
        page === "1"
          ? { items: [REPORT_SOURCE_FIXTURES.harvests.items[0]], total: 2, page: 1, pageSize: 500 }
          : {
              items: [{ id: "y2", date: "2026-12-31", weightGrams: 180, grade: "B" }],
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
    expect(validateHarvestInput({ date: "2026-12-30", weightGrams: 240, grade: "A" })).toBeNull();
    expect(validateHarvestInput({ date: "Dec 30", weightGrams: 240 })).toMatch(/date/);
    expect(validateWattage({ lights: 120, pump: 40, fan: 18, exhaust: 22 })).toBeNull();
    expect(validateWattage({ lights: 9000, pump: 40, fan: 18, exhaust: 22 })).toMatch(/5000/);
  });
});
