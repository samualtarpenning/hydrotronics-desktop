import { describe, expect, it } from "vitest";
import {
  checkRuleOverlaps,
  computeRuleDailySummary,
  formatDaysSummary,
  formatHmsString,
  hmsToSeconds,
  normalizeTimerPreview,
  normalizeTimerRule,
  offSecondsToRepeatEvery,
  parseHmsString,
  readConflictingRuleIds,
  repeatEveryToOffSeconds,
  secondsToHms,
  toServerDayName,
  toServerDaysOfWeek,
  toTimerRuleWriteRequest,
  toUiDayCode,
  toUiDaysOfWeek,
} from "../src/utils/timers";
import { TimerRuleDto } from "../src/types/api";
import {
  canonicalActuatorKind,
  canonicalDeviceKind,
  resolveActuatorForTimerDevice,
} from "../src/utils/actuators";
import { ActuatorDto } from "../src/types/api";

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
    expect(formatDaysSummary(["Monday", "Wednesday", "Friday"])).toBe("Mon, Wed, Fri");
  });
});

describe("timer day mapping", () => {
  it("maps UI day codes to full English names the live server accepts", () => {
    expect(toServerDayName("mon")).toBe("Monday");
    expect(toServerDayName("tue")).toBe("Tuesday");
    expect(toServerDayName("sun")).toBe("Sunday");
    expect(toServerDaysOfWeek(["mon", "tue", "wed", "thu", "fri", "sat", "sun"])).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(toServerDaysOfWeek(["mon", "wed"])).toEqual(["Monday", "Wednesday"]);
  });

  it("maps server full names back to UI day codes", () => {
    expect(toUiDayCode("Monday")).toBe("mon");
    expect(toUiDayCode("SUNDAY")).toBe("sun");
    expect(toUiDaysOfWeek(["Sunday", "Monday", "Friday"])).toEqual(["mon", "fri", "sun"]);
  });
});

describe("timer kind normalization and actuator resolution", () => {
  const liveActuators: ActuatorDto[] = [
    {
      id: "039e1207-35d6-47b7-991f-ae19134862e7",
      kind: "light",
      name: "Lights",
      relayIndex: 0,
      on: true,
      mode: "auto",
    },
    {
      id: "e8226bef-00f6-459c-a8b7-14b8df35d0a8",
      kind: "pump",
      name: "Pumps",
      relayIndex: 1,
      on: false,
      mode: "auto",
    },
    {
      id: "652fa4e5-d426-4c20-ad24-e4045664bb78",
      kind: "fan",
      name: "Fans",
      relayIndex: 2,
      on: true,
      mode: "auto",
    },
    {
      id: "c7a924c4-5133-4f54-b30c-b36995e9ece0",
      kind: "exhaust",
      name: "Exhaust",
      relayIndex: 3,
      on: false,
      mode: "auto",
    },
  ];

  it("treats light and lights as the same timer device", () => {
    expect(canonicalActuatorKind("light")).toBe("lights");
    expect(canonicalDeviceKind("light")).toBe("lights");
    expect(canonicalDeviceKind("lights")).toBe("lights");
    const rule = normalizeTimerRule({
      id: "rule-1",
      deviceKind: "light",
      name: "Daylight",
      enabled: true,
      priority: 1,
      mode: "Window",
      daysOfWeek: ["Monday"],
      startTime: "06:00:00",
      endTime: "20:00:00",
      desiredOn: true,
    });
    expect(rule?.deviceKind).toBe("lights");
    expect(rule?.daysOfWeek).toEqual(["mon"]);
  });

  it("resolves the live lights actuator by kind light or relayIndex 0", () => {
    expect(resolveActuatorForTimerDevice(liveActuators, "lights")?.id).toBe(
      "039e1207-35d6-47b7-991f-ae19134862e7"
    );
    expect(resolveActuatorForTimerDevice(liveActuators, "light")?.relayIndex).toBe(0);

    const unlabeled: ActuatorDto[] = [
      { id: "relay-0", kind: "relay", name: "Relay 0", relayIndex: 0, on: false, mode: "auto" },
    ];
    expect(resolveActuatorForTimerDevice(unlabeled, "lights")?.id).toBe("relay-0");
  });

  it("omits actuatorId on writes and sends deviceKind with full day names", () => {
    const payload = toTimerRuleWriteRequest({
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
    expect(payload).not.toHaveProperty("actuatorId");
    expect(payload.deviceKind).toBe("lights");
    expect(payload.daysOfWeek).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
    expect(JSON.stringify(payload)).not.toContain("act-lights");
    expect(JSON.stringify(payload)).not.toContain('"mon"');
  });
});

describe("timer preview shapes", () => {
  it("normalizes live intervals with startTime/endTime into internal segments", () => {
    const preview = normalizeTimerPreview({
      date: "2026-12-22",
      timeZone: "America/Chicago",
      devices: [
        {
          deviceKind: "light",
          actuatorId: "55555555-5555-4555-8555-555555555555",
          intervals: [
            {
              startTime: "06:00:00",
              endTime: "22:00:00",
              ruleId: "4d26cb5c-92d7-4385-a586-247ba60a3cfb",
              ruleName: "Lights day",
              mode: "Window",
              desiredOn: true,
            },
            {
              startTime: "22:00:00",
              endTime: "24:00:00",
              ruleId: "eca7de9d-0000-4000-8000-000000000000",
              ruleName: "Lights night off",
              mode: "Window",
              desiredOn: false,
            },
          ],
        },
      ],
    });

    expect(preview.devices[0].deviceKind).toBe("lights");
    expect(preview.devices[0].segments).toEqual([
      expect.objectContaining({
        startSecond: 6 * 3600,
        endSecond: 22 * 3600,
        on: true,
        mode: "Window",
        ruleName: "Lights day",
      }),
      expect.objectContaining({
        startSecond: 22 * 3600,
        endSecond: 86400,
        on: false,
        mode: "Window",
        ruleName: "Lights night off",
      }),
    ]);
  });

  it("normalizes upcoming segments with startSecond/endSecond/on/source", () => {
    const preview = normalizeTimerPreview({
      date: "2026-12-22",
      devices: [
        {
          deviceKind: "pump",
          segments: [
            {
              startSecond: 21600,
              endSecond: 21645,
              on: true,
              source: "Interval",
              ruleId: "e55a6ba1-4a25-4d9e-a667-fbadb7f43f22",
              ruleName: "Pump day pulses",
            },
            {
              startSecond: 21645,
              endSecond: 22500,
              on: false,
              source: "Interval",
              ruleId: "e55a6ba1-4a25-4d9e-a667-fbadb7f43f22",
              ruleName: "Pump day pulses",
            },
          ],
        },
      ],
    });

    expect(preview.devices[0].segments).toEqual([
      expect.objectContaining({
        startSecond: 21600,
        endSecond: 21645,
        on: true,
        mode: "Interval",
        source: "Interval",
        ruleName: "Pump day pulses",
      }),
      expect.objectContaining({
        startSecond: 21645,
        endSecond: 22500,
        on: false,
        mode: "Interval",
      }),
    ]);
  });
});

describe("timer conflict ids", () => {
  it("reads conflictingRuleIds when the 409 body includes them", () => {
    expect(
      readConflictingRuleIds(
        JSON.stringify({
          type: "https://tools.ietf.org/html/rfc9110#section-15.5.10",
          title: "Conflict",
          status: 409,
          detail: "Rule 'Pump overlap' overlaps 1 existing rule(s) on pump: Pump day pulses (e55a6ba1-...).",
          conflictingRuleIds: ["e55a6ba1-4a25-4d9e-a667-fbadb7f43f22"],
        })
      )
    ).toEqual(["e55a6ba1-4a25-4d9e-a667-fbadb7f43f22"]);
    expect(readConflictingRuleIds('{"title":"Conflict","status":409}')).toEqual([]);
  });
});
