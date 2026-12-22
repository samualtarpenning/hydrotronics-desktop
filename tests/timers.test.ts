import { describe, expect, it } from "vitest";
import {
  checkRuleOverlaps,
  computeRuleDailySummary,
  formatDaysSummary,
  formatHmsString,
  hmsToSeconds,
  offSecondsToRepeatEvery,
  parseHmsString,
  repeatEveryToOffSeconds,
  secondsToHms,
} from "../src/utils/timers";
import { TimerRuleDto } from "../src/types/api";

describe("timer utils", () => {
  it("converts repeatEvery <-> offSeconds accurately", () => {
    // 45s ON every 15 min (900s) -> offSeconds = 855
    expect(repeatEveryToOffSeconds(45, 900)).toBe(855);
    expect(offSecondsToRepeatEvery(45, 855)).toBe(900);

    // 30s ON every 45 min (2700s) -> offSeconds = 2670
    expect(repeatEveryToOffSeconds(30, 2700)).toBe(2670);
    expect(offSecondsToRepeatEvery(30, 2670)).toBe(2700);

    // Clamps offSeconds to at least 1
    expect(repeatEveryToOffSeconds(60, 60)).toBe(1);
  });

  it("parses and formats hh:mm:ss strings", () => {
    expect(parseHmsString("06:00:00")).toBe(21600);
    expect(parseHmsString("00:15:00")).toBe(900);
    expect(formatHmsString(45)).toBe("00:00:45");
    expect(formatHmsString(72000)).toBe("20:00:00");
    expect(hmsToSeconds(secondsToHms(5025))).toBe(5025);
  });

  it("detects non-overlapping and overlapping rules including midnight-crossing windows", () => {
    const dayPulse: TimerRuleDto = {
      id: "r1",
      actuatorId: "act-pump",
      deviceKind: "pump",
      name: "Day pulse",
      enabled: true,
      priority: 1,
      mode: "Interval",
      daysOfWeek: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
      startTime: null,
      endTime: null,
      desiredOn: true,
      onSeconds: 45,
      offSeconds: 855,
      windowStart: "06:00:00",
      windowEnd: "20:00:00",
      followPhotoperiod: false,
    };

    const nightPulse: TimerRuleDto = {
      ...dayPulse,
      id: "r2",
      name: "Night pulse",
      priority: 2,
      onSeconds: 30,
      offSeconds: 2670,
      windowStart: "20:00:00",
      windowEnd: "06:00:00",
    };

    const okRes = checkRuleOverlaps(dayPulse, [dayPulse, nightPulse]);
    expect(okRes.hasOverlap).toBe(false);
    expect(okRes.message).toContain("No overlap with Night pulse");

    const overlapping = { ...dayPulse, windowEnd: "20:15:00" };
    const warnRes = checkRuleOverlaps(overlapping, [overlapping, nightPulse]);
    expect(warnRes.hasOverlap).toBe(true);
    expect(warnRes.message).toContain("Overlaps Night pulse 20:00–20:15");
  });

  it("computes daily pulse summary", () => {
    const dayPulse: TimerRuleDto = {
      id: "r1",
      actuatorId: "act-pump",
      deviceKind: "pump",
      name: "Day pulse",
      enabled: true,
      priority: 1,
      mode: "Interval",
      daysOfWeek: null,
      startTime: null,
      endTime: null,
      desiredOn: true,
      onSeconds: 45,
      offSeconds: 855,
      windowStart: "06:00:00",
      windowEnd: "20:00:00",
      followPhotoperiod: false,
    };
    const summary = computeRuleDailySummary(dayPulse);
    expect(summary.pulses).toBe(56);
    expect(summary.totalOnSeconds).toBe(2520);
    expect(summary.summaryText).toBe("56 pulses · 42 min ON per day");
  });

  it("formats day summaries", () => {
    expect(formatDaysSummary(null)).toBe("Every day");
    expect(formatDaysSummary(["mon", "tue", "wed", "thu", "fri"])).toBe("Weekdays");
    expect(formatDaysSummary(["sat", "sun"])).toBe("Weekends");
    expect(formatDaysSummary(["mon", "wed", "fri"])).toBe("Mon, Wed, Fri");
  });
});
