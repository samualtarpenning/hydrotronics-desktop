import { describe, expect, it } from "vitest";
import {
  applyWindowDrag,
  checkRuleOverlaps,
  computeRuleDailySummary,
  formatDaysSummary,
  formatHmsString,
  hmsToSeconds,
  moveLightsStartKeepingLength,
  normalizeDaysOfWeek,
  offSecondsToRepeatEvery,
  parseFlexibleTime,
  parseHmsString,
  repeatEveryToOffSeconds,
  secondsFromPointer,
  secondsToHms,
  snapSeconds,
  sortRulesByStartTime,
} from "../src/utils/timers";
import { TimerRuleDto } from "../src/types/api";
import { lightsDayLabel, presetToRules, presetsForDevice } from "../src/utils/timerPresets";
import { buildPreviewFromRules, normalizeTimerPreview } from "../src/utils/timerPreview";
import { toTimerRuleWrite } from "../src/utils/timerWrite";
import { extractConflictingRuleIds, mapTimerConflict } from "../src/utils/timerConflict";
import { saveTimerRulesBatch } from "../src/utils/timerBatch";
import { ApiError } from "../src/services/apiClient";
import { validateRuleDraft, hasBlockingCheck } from "../src/utils/timerValidation";

const ALL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function pumpRule(partial: Partial<TimerRuleDto> = {}): TimerRuleDto {
  return {
    id: "r1",
    deviceKind: "pump",
    name: "Day pulse",
    enabled: true,
    mode: "Interval",
    daysOfWeek: [...ALL],
    startTime: null,
    endTime: null,
    desiredOn: null,
    onSeconds: 45,
    offSeconds: 855,
    windowStart: "06:00:00",
    windowEnd: "20:00:00",
    followPhotoperiod: false,
    ...partial,
  };
}

describe("timer utils", () => {
  it("converts repeatEvery <-> offSeconds accurately", () => {
    expect(repeatEveryToOffSeconds(45, 900)).toBe(855);
    expect(offSecondsToRepeatEvery(45, 855)).toBe(900);
    expect(repeatEveryToOffSeconds(30, 2700)).toBe(2670);
    expect(offSecondsToRepeatEvery(30, 2670)).toBe(2700);
    expect(repeatEveryToOffSeconds(60, 60)).toBe(1);
  });

  it("parses and formats hh:mm:ss strings", () => {
    expect(parseHmsString("06:00:00")).toBe(21600);
    expect(parseHmsString("00:15:00")).toBe(900);
    expect(formatHmsString(45)).toBe("00:00:45");
    expect(formatHmsString(72000)).toBe("20:00:00");
    expect(hmsToSeconds(secondsToHms(5025))).toBe(5025);
    expect(parseFlexibleTime("6")).toBe(21600);
    expect(parseFlexibleTime("6:30")).toBe(23400);
    expect(parseFlexibleTime("630")).toBe(23400);
    expect(parseFlexibleTime("06:30:15")).toBe(23415);
  });

  it("normalizes day aliases to full English names", () => {
    expect(normalizeDaysOfWeek(["mon", "Tue", "WEDNESDAY"])).toEqual(["Monday", "Tuesday", "Wednesday"]);
    expect(normalizeDaysOfWeek(null)).toBeNull();
    expect(formatDaysSummary(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])).toBe("Weekdays");
    expect(formatDaysSummary(["Saturday", "Sunday"])).toBe("Weekends");
    expect(formatDaysSummary(["Monday", "Wednesday", "Friday"])).toBe("Mon, Wed, Fri");
  });

  it("treats overlaps as blocking and allows boundary-touching rules", () => {
    const dayPulse = pumpRule();
    const nightPulse = pumpRule({
      id: "r2",
      name: "Night pulse",
      onSeconds: 30,
      offSeconds: 2670,
      windowStart: "20:00:00",
      windowEnd: "06:00:00",
    });

    const okRes = checkRuleOverlaps(dayPulse, [dayPulse, nightPulse]);
    expect(okRes.hasOverlap).toBe(false);

    const overlapping = { ...dayPulse, windowEnd: "20:15:00" };
    const warnRes = checkRuleOverlaps(overlapping, [overlapping, nightPulse]);
    expect(warnRes.hasOverlap).toBe(true);
    expect(warnRes.message).toContain("Overlaps Night pulse 20:00–20:15");
    expect(warnRes.overlappingRuleId).toBe("r2");
  });

  it("sorts rule cards by start time with all-day rules first", () => {
    const night = pumpRule({ id: "n", name: "Night", windowStart: "20:00:00", windowEnd: "06:00:00" });
    const allDay = pumpRule({ id: "a", name: "All day", windowStart: null, windowEnd: null });
    const morning = pumpRule({
      id: "m",
      name: "Morning",
      mode: "Window",
      startTime: "06:00:00",
      endTime: "08:00:00",
      windowStart: null,
      windowEnd: null,
    });
    expect(sortRulesByStartTime([night, morning, allDay]).map((r) => r.id)).toEqual(["a", "m", "n"]);
  });

  it("computes daily pulse summary", () => {
    const summary = computeRuleDailySummary(pumpRule({ daysOfWeek: null }));
    expect(summary.pulses).toBe(56);
    expect(summary.totalOnSeconds).toBe(2520);
    expect(summary.summaryText).toBe("56 pulses · 42 min ON per day");
  });
});

describe("preset data and stage/system selection", () => {
  it("offers confirmed lights windows by growth stage", () => {
    expect(lightsDayLabel("propagation")).toBe("14 h · 06:00–20:00");
    expect(lightsDayLabel("fruiting")).toBe("16 h · 06:00–22:00");
    const fruiting = presetsForDevice({ deviceKind: "lights", stage: "fruiting", gardenSystem: null });
    expect(fruiting[0].rules[0]).toMatchObject({ startTime: "06:00:00", endTime: "22:00:00" });
    const propagation = presetsForDevice({ deviceKind: "lights", stage: "propagation", gardenSystem: null });
    expect(propagation[0].rules[0]).toMatchObject({ startTime: "06:00:00", endTime: "20:00:00" });
  });

  it("hides pump presets until a garden system is chosen and uses confirmed NFT values", () => {
    expect(presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: null })).toEqual([]);
    const nft = presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: "nft" });
    expect(nft).toHaveLength(1);
    expect(nft[0].title).toContain("840 s on / 30 s off");
    const rules = presetToRules(nft[0], "pump");
    expect(rules[0]).toMatchObject({
      mode: "Interval",
      onSeconds: 840,
      offSeconds: 30,
      windowStart: null,
      windowEnd: null,
    });
  });

  it("selects ebb and drip presets by stage and labels propagation as vegetative values", () => {
    const ebbFruit = presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: "ebb" })[0];
    expect(ebbFruit.rules[0]).toMatchObject({ onSeconds: 600, offSeconds: 10200, windowStart: "06:00:00", windowEnd: "21:00:00" });
    const ebbVeg = presetsForDevice({ deviceKind: "pump", stage: "vegetative", gardenSystem: "ebb" })[0];
    expect(ebbVeg.rules[0]).toMatchObject({ onSeconds: 600, offSeconds: 17400 });
    const dripProp = presetsForDevice({ deviceKind: "pump", stage: "propagation", gardenSystem: "drip" })[0];
    expect(dripProp.vegetativeValues).toBe(true);
    expect(dripProp.rules[0]).toMatchObject({ onSeconds: 180, offSeconds: 8820 });
    const dripFruit = presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: "drip" })[0];
    expect(dripFruit.rules[0]).toMatchObject({ onSeconds: 180, offSeconds: 5820 });
  });

  it("includes fan night-pulse pair and disables exhaust smart sensor preset", () => {
    const fans = presetsForDevice({ deviceKind: "fan", stage: "fruiting", gardenSystem: null });
    expect(fans[0].rules[0]).toMatchObject({ startTime: "00:00:00", endTime: "24:00:00" });
    expect(fans[1].rules).toHaveLength(2);
    const exhaust = presetsForDevice({ deviceKind: "exhaust", stage: "fruiting", gardenSystem: null });
    expect(exhaust[1].disabled).toBe(true);
    expect(exhaust[1].disabledBadge).toBe("NEEDS BACKEND SUPPORT");
  });
});

describe("timeline normalization", () => {
  it("reads live v4.5.2 intervals with startTime/endTime", () => {
    const preview = normalizeTimerPreview({
      date: "2026-12-22",
      devices: [
        {
          deviceKind: "light",
          intervals: [
            {
              startTime: "06:00:00",
              endTime: "22:00:00",
              ruleId: "r-lights",
              ruleName: "Daylight",
              mode: "Window",
              desiredOn: true,
            },
          ],
        },
      ],
    });
    expect(preview.devices[0].deviceKind).toBe("lights");
    expect(preview.devices[0].segments[0]).toMatchObject({
      startSecond: 21600,
      endSecond: 79200,
      mode: "Window",
    });
  });

  it("reads upcoming segments[] including overrides", () => {
    const preview = normalizeTimerPreview({
      date: "2026-12-22",
      devices: [
        {
          deviceKind: "fan",
          segments: [
            { startSecond: 0, endSecond: 70200, on: true, source: "rule", ruleId: "fan-1", ruleName: "On all day" },
            { startSecond: 70200, endSecond: 86400, on: true, source: "override" },
            { startSecond: 0, endSecond: 100, on: false, source: "default" },
          ],
        },
      ],
    });
    const segs = preview.devices[0].segments;
    expect(segs.some((s) => s.source === "override" && s.mode === "OverrideOn")).toBe(true);
    expect(segs.some((s) => s.source === "default")).toBe(false);
    expect(segs[0].startSecond).toBe(0);
  });

  it("builds a client preview from rules when the batch endpoint is missing", () => {
    const preview = buildPreviewFromRules(
      [
        pumpRule({
          id: "film",
          name: "Continuous film",
          onSeconds: 840,
          offSeconds: 30,
          windowStart: null,
          windowEnd: null,
        }),
      ],
      "2026-12-22"
    );
    const pump = preview.devices.find((d) => d.deviceKind === "pump");
    expect(pump?.segments[0]).toMatchObject({ startSecond: 0, endSecond: 86400, mode: "Interval", onSeconds: 840 });
  });
});

describe("5-minute snap and drag math", () => {
  it("snaps to 5 minutes by default, 1 minute with Shift, 1 second with Alt", () => {
    expect(snapSeconds(7 * 3600 + 2 * 60 + 20)).toBe(7 * 3600);
    expect(snapSeconds(7 * 3600 + 3 * 60)).toBe(7 * 3600 + 5 * 60);
    expect(snapSeconds(7 * 3600 + 2 * 60 + 20, { shift: true })).toBe(7 * 3600 + 2 * 60);
    expect(snapSeconds(7 * 3600 + 2 * 60 + 20, { alt: true })).toBe(7 * 3600 + 2 * 60 + 20);
  });

  it("maps pointer x to seconds and keeps lights length when dragging the start", () => {
    expect(secondsFromPointer(150, 100, 200)).toBe(21600);
    const moved = moveLightsStartKeepingLength(6 * 3600, 22 * 3600, 7 * 3600);
    expect(moved.start).toBe(7 * 3600);
    expect(moved.end).toBe(23 * 3600);
    const resized = applyWindowDrag({
      start: 6 * 3600,
      end: 22 * 3600,
      pointerSeconds: 21 * 3600 + 40,
      edge: "end",
    });
    expect(resized.end).toBe(21 * 3600);
    const shifted = applyWindowDrag({
      start: 6 * 3600,
      end: 10 * 3600,
      pointerSeconds: 8 * 3600,
      edge: "move",
      grabOffset: 3600,
    });
    expect(shifted.start).toBe(7 * 3600);
    expect(shifted.end).toBe(11 * 3600);
  });
});

describe("write payload compatibility", () => {
  it("sends full day names, deviceKind, and omits actuatorId and priority", () => {
    const body = toTimerRuleWrite(
      pumpRule({
        actuatorId: "act-pump",
        daysOfWeek: ["Monday", "Tuesday"],
        deviceKind: "pump",
      })
    );
    expect(body.daysOfWeek).toEqual(["Monday", "Tuesday"]);
    expect(body.deviceKind).toBe("pump");
    expect(body).not.toHaveProperty("actuatorId");
    expect(body).not.toHaveProperty("priority");
    const lights = toTimerRuleWrite({
      ...pumpRule(),
      deviceKind: "lights",
      mode: "Window",
      startTime: "06:00:00",
      endTime: "22:00:00",
      desiredOn: true,
    });
    expect(lights.deviceKind).toBe("lights");
    expect(lights.desiredOn).toBe(true);
  });
});

describe("409 conflict mapping", () => {
  it("reads conflictingRuleIds from ProblemDetails and maps friendly overlap copy", () => {
    const err = new ApiError(
      409,
      "Conflict",
      JSON.stringify({
        title: "Conflict",
        status: 409,
        detail: "Rule overlaps",
        conflictingRuleIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
      })
    );
    expect(extractConflictingRuleIds(err)).toEqual(["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]);
    const mapped = mapTimerConflict(err, [
      pumpRule({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        name: "Night pulse",
        mode: "Window",
        startTime: "20:00:00",
        endTime: "22:00:00",
      }),
    ]);
    expect(mapped?.message).toContain("Overlaps Night pulse 20:00–22:00");
  });

  it("extracts rule ids from the live v4.5.2 overlap detail string", () => {
    const err = new ApiError(
      409,
      "Conflict",
      JSON.stringify({
        title: "Conflict",
        status: 409,
        detail: "Rule 'Pump overlap' overlaps 1 existing rule(s) on pump: Pump day pulses (e55a6ba1-4a25-4d9e-a667-fbadb7f43f22).",
      })
    );
    expect(extractConflictingRuleIds(err)).toEqual(["e55a6ba1-4a25-4d9e-a667-fbadb7f43f22"]);
  });
});

describe("batch endpoint and live-server fallback", () => {
  it("uses POST batch when the upcoming backend is present", async () => {
    const calls: string[] = [];
    const api = {
      batchTimerRules: async () => {
        calls.push("batch");
        return { created: [pumpRule({ id: "new" })], updated: [], deleted: [], dryRun: true };
      },
      getTimerRules: async () => [],
      createTimerRule: async () => pumpRule({ id: "created" }),
      updateTimerRule: async () => pumpRule(),
      deleteTimerRule: async () => undefined,
    };
    const result = await saveTimerRulesBatch(api, {
      rules: [toTimerRuleWrite(pumpRule())],
      replaceExisting: "none",
      dryRun: true,
    });
    expect(calls).toEqual(["batch"]);
    expect(result.dryRun).toBe(true);
  });

  it("falls back to client-side dry run and sequential writes on 404/405", async () => {
    const created: string[] = [];
    const api = {
      batchTimerRules: async () => {
        throw new ApiError(405, "HTTP 405");
      },
      getTimerRules: async () => [],
      createTimerRule: async (rule: { name: string }) => {
        created.push(rule.name);
        return pumpRule({ id: `id-${created.length}`, name: rule.name });
      },
      updateTimerRule: async () => pumpRule(),
      deleteTimerRule: async () => undefined,
    };
    const dry = await saveTimerRulesBatch(
      api,
      { rules: [toTimerRuleWrite(pumpRule({ name: "Continuous film" }))], replaceExisting: "none", dryRun: true },
      []
    );
    expect(dry.dryRun).toBe(true);
    expect(created).toEqual([]);

    const saved = await saveTimerRulesBatch(
      api,
      { rules: [toTimerRuleWrite(pumpRule({ name: "Continuous film" }))], replaceExisting: "none", dryRun: false },
      []
    );
    expect(created).toEqual(["Continuous film"]);
    expect(saved.created).toHaveLength(1);
  });

  it("blocks save when a draft overlaps another enabled rule", () => {
    const film = pumpRule({
      id: "film",
      name: "Continuous film",
      onSeconds: 840,
      offSeconds: 30,
      windowStart: null,
      windowEnd: null,
    });
    const night = pumpRule({
      id: "night",
      name: "Night pulse",
      mode: "Window",
      startTime: "20:00:00",
      endTime: "22:00:00",
      windowStart: null,
      windowEnd: null,
    });
    const checks = validateRuleDraft({
      draft: film,
      siblings: [film, night],
      gardenSystem: "nft",
      stage: "fruiting",
    });
    expect(hasBlockingCheck(checks)).toBe(true);
    expect(checks.some((c) => c.message.includes("Overlaps Night pulse"))).toBe(true);
  });
});
