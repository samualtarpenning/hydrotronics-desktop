import { describe, expect, it } from "vitest";
import { ApiError } from "../src/services/apiClient";
import { TimerRuleDto } from "../src/types/api";
import { saveTimerRulesBatch } from "../src/utils/timerBatch";
import {
  applyCreateDrag,
  axisLabelsForTrack,
  detectLiveOverlap,
  placeNow,
  planPresetPreview,
  popUndo,
  previewFooterCopy,
  pushUndo,
  reconcileTimerConflict,
  remoteTimersNote,
  shouldRefreshOnTimersUpdated,
  snapBackMessage,
  undoToastAlive,
  UNDO_TOAST_MS,
} from "../src/utils/timerCanvas";
import { applyWindowDrag, snapSeconds } from "../src/utils/timers";
import { toTimerRuleWrite } from "../src/utils/timerWrite";

const ALL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function windowRule(partial: Partial<TimerRuleDto> = {}): TimerRuleDto {
  return {
    id: "r1",
    deviceKind: "exhaust",
    name: "Evening vent",
    enabled: true,
    mode: "Window",
    daysOfWeek: [...ALL],
    startTime: "18:00:00",
    endTime: "22:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
    ...partial,
  };
}

describe("v3 snap, move, and resize math", () => {
  it("snaps create drags to 5 minutes and to 1 minute with Shift", () => {
    const coarse = applyCreateDrag({
      anchorSeconds: 9 * 3600 + 2 * 60,
      pointerSeconds: 14 * 3600 + 2 * 60,
    });
    expect(coarse.start).toBe(9 * 3600);
    expect(coarse.end).toBe(14 * 3600);

    const fine = applyCreateDrag({
      anchorSeconds: 9 * 3600 + 2 * 60,
      pointerSeconds: 14 * 3600 + 2 * 60,
      snap: { shift: true },
    });
    expect(fine.start).toBe(9 * 3600 + 2 * 60);
    expect(fine.end).toBe(14 * 3600 + 2 * 60);
    expect(snapSeconds(10 * 3600 + 40, { shift: true })).toBe(10 * 3600 + 60);
  });

  it("moves a window and keeps Lights length when the start edge moves", () => {
    const moved = applyWindowDrag({
      start: 6 * 3600,
      end: 22 * 3600,
      pointerSeconds: 8 * 3600,
      edge: "move",
      grabOffset: 3600,
    });
    expect(moved.start).toBe(7 * 3600);
    expect(moved.end).toBe(23 * 3600);

    const lights = applyWindowDrag({
      start: 6 * 3600,
      end: 22 * 3600,
      pointerSeconds: 7 * 3600,
      edge: "start",
      keepLengthOnStart: true,
    });
    expect(lights.start).toBe(7 * 3600);
    expect(lights.end).toBe(23 * 3600);
  });

  it("resizes an edge and enforces the 15 minute minimum", () => {
    const resized = applyWindowDrag({
      start: 8 * 3600,
      end: 21 * 3600 + 30 * 60,
      pointerSeconds: 21 * 3600 + 32 * 60,
      edge: "end",
    });
    expect(resized.end).toBe(21 * 3600 + 30 * 60);

    const tooShort = applyWindowDrag({
      start: 8 * 3600,
      end: 10 * 3600,
      pointerSeconds: 8 * 3600 + 5 * 60,
      edge: "end",
    });
    expect(tooShort.end - tooShort.start).toBeGreaterThanOrEqual(15 * 60);
  });
});

describe("placeNow clamping and axis collision", () => {
  it("clamps the Now pill inside the track and hides labels within 6 px", () => {
    const placed = placeNow({
      nowSeconds: 22 * 3600 + 15 * 60,
      trackLeft: 0,
      trackRight: 800,
      pillHalfWidth: 48,
      collisionPx: 6,
      labels: [
        { id: "0", hour: 0, left: -16, right: 16 },
        { id: "21", hour: 21, left: 684, right: 716 },
        { id: "24", hour: 24, left: 784, right: 816 },
      ],
    });
    expect(placed.cx).toBeGreaterThanOrEqual(48);
    expect(placed.cx + 48).toBeLessThanOrEqual(784 - 8 + 0.01);
    expect(placed.hiddenIds).not.toContain("24");
    expect(placed.nowX).toBeCloseTo(800 * ((22 * 3600 + 15 * 60) / 86400), 5);
  });

  it("uses 6-hour labels on a narrow canvas and keeps the compact pill clear of them", () => {
    expect(axisLabelsForTrack(500, true).map(([, label]) => label)).toEqual([
      "12 AM",
      "6 AM",
      "12 PM",
      "6 PM",
      "12 AM",
    ]);
    const placed = placeNow({
      nowSeconds: 22 * 3600 + 15 * 60,
      trackLeft: 0,
      trackRight: 420,
      pillHalfWidth: 30,
      narrow: true,
      labels: [
        { id: "0", hour: 0, left: -16, right: 16 },
        { id: "6", hour: 6, left: 89, right: 121 },
        { id: "12", hour: 12, left: 194, right: 226 },
        { id: "18", hour: 18, left: 299, right: 331 },
        { id: "24", hour: 24, left: 404, right: 436 },
      ],
    });
    expect(placed.hiddenIds).toEqual([]);
    expect(placed.cx - 30).toBeGreaterThanOrEqual(331 + 5 - 0.01);
  });
});

describe("live overlap, snap-back, and 409 reconciliation", () => {
  it("detects a live overlap zone and snap-back copy", () => {
    const evening = windowRule();
    const dragged = windowRule({
      id: "moving",
      name: "Afternoon vent",
      startTime: "16:30:00",
      endTime: "18:30:00",
    });
    const hit = detectLiveOverlap(dragged, [evening, dragged]);
    expect(hit.hasOverlap).toBe(true);
    expect(hit.ruleName).toBe("Evening vent");
    expect(hit.start).toBe(18 * 3600);
    expect(hit.end).toBe(18 * 3600 + 30 * 60);
    expect(hit.message).toContain("release to cancel");
    expect(snapBackMessage("Evening vent")).toBe("Not moved: overlaps Evening vent");
  });

  it("restores previous rules after a 409 and names the conflicting rule", () => {
    const previous = [windowRule({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" })];
    const err = new ApiError(
      409,
      "Conflict",
      JSON.stringify({
        title: "Conflict",
        status: 409,
        conflictingRuleIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
      })
    );
    const recon = reconcileTimerConflict({ previousRules: previous, error: err, action: "move" });
    expect(recon.rules).toHaveLength(1);
    expect(recon.rules[0].startTime).toBe("18:00:00");
    expect(recon.goToRuleId).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(recon.message).toContain("Evening vent");
  });
});

describe("undo stack", () => {
  it("keeps a 6 s toast window and pops the last snapshot for Ctrl+Z", () => {
    const first = [windowRule({ id: "a" })];
    const second = [windowRule({ id: "b" })];
    let stack = pushUndo([], { label: "Moved Lights rule", snapshot: first, at: 1_000 });
    stack = pushUndo(stack, { label: "Resized Fans rule", snapshot: second, at: 2_000 });
    const popped = popUndo(stack);
    expect(popped.entry?.label).toBe("Resized Fans rule");
    expect(popped.stack).toHaveLength(1);
    expect(UNDO_TOAST_MS).toBe(6000);
    expect(undoToastAlive(1_000, 1_000 + 5_999)).toBe(true);
    expect(undoToastAlive(1_000, 1_000 + 6_000)).toBe(false);
  });
});

describe("preset preview dimming", () => {
  it("dims replaced rules, labels Replacing, and draws Preview on top", () => {
    const existing = windowRule({
      id: "pump-day",
      deviceKind: "pump",
      name: "Day pump",
      startTime: "08:00:00",
      endTime: "18:00:00",
    });
    const preview = windowRule({
      id: "preset-pump-nft-0",
      deviceKind: "pump",
      name: "Continuous film",
      mode: "Interval",
      startTime: null,
      endTime: null,
      onSeconds: 840,
      offSeconds: 30,
    });
    const plan = planPresetPreview({
      deviceKind: "pump",
      existingRules: [existing],
      previewRules: [preview],
    });
    expect(plan.dimmedIds).toEqual(["pump-day"]);
    expect(plan.replacingLabels[0].label).toBe("Replacing 8:00 AM – 6:00 PM");
    expect(plan.previewRules[0].name).toBe("Continuous film");
    expect(previewFooterCopy("Continuous film", "Pumps", 1)).toBe(
      "Continuous film on Pumps · replaces 1 existing rule"
    );
  });
});

describe("batch dryRun, Apply, and TimersUpdated", () => {
  it("validates with dryRun then applies with replaceExisting devices", async () => {
    const calls: { dryRun: boolean; replaceExisting: string }[] = [];
    const api = {
      batchTimerRules: async (request: { dryRun: boolean; replaceExisting: string }) => {
        calls.push({ dryRun: request.dryRun, replaceExisting: request.replaceExisting });
        return { created: [windowRule({ id: "new" })], updated: [], deleted: [], dryRun: request.dryRun };
      },
      getTimerRules: async () => [],
      createTimerRule: async () => windowRule({ id: "created" }),
      updateTimerRule: async () => windowRule(),
      deleteTimerRule: async () => undefined,
    };
    await saveTimerRulesBatch(api, {
      rules: [toTimerRuleWrite(windowRule({ deviceKind: "pump", name: "Continuous film" }))],
      replaceExisting: "devices",
      dryRun: true,
    });
    await saveTimerRulesBatch(api, {
      rules: [toTimerRuleWrite(windowRule({ deviceKind: "pump", name: "Continuous film" }))],
      replaceExisting: "devices",
      dryRun: false,
    });
    expect(calls).toEqual([
      { dryRun: true, replaceExisting: "devices" },
      { dryRun: false, replaceExisting: "devices" },
    ]);
  });

  it("refreshes on TimersUpdated and keeps a quiet note when a draft is open", () => {
    expect(shouldRefreshOnTimersUpdated()).toBe(true);
    expect(remoteTimersNote(true)).toBe("Updated from another device");
    expect(remoteTimersNote(false)).toBeNull();
  });
});
