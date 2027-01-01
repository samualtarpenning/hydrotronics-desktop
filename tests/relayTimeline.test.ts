import { describe, expect, it } from "vitest";
import { ActuatorRunDto } from "../src/types/api";
import {
  actuatorHistoryLookbackStart,
  buildRelayTimeline,
  lightsOffBands,
  relayIsOnAt,
} from "../src/utils/relayTimeline";

const from = Date.parse("2026-12-24T23:58:00Z");
const to = Date.parse("2026-12-31T23:58:00Z");

function run(onFromUtc: string, toUtc: string): ActuatorRunDto {
  return { actuatorId: "act-lights", actuatorKind: "lights", onFromUtc, toUtc };
}

describe("relay state at range start", () => {
  it("keeps a relay ON at the start when a run began before the range", () => {
    const timeline = buildRelayTimeline(
      [run("2026-12-24T20:00:00Z", "2026-12-25T04:00:00Z")],
      from,
      to
    );
    expect(timeline.knownAtStart).toBe(true);
    expect(timeline.unknown).toHaveLength(0);
    expect(relayIsOnAt(timeline, from + 60_000)).toBe(true);
    expect(timeline.on[0]?.from).toBe(from);
  });

  it("treats the relay as OFF at the start after the last pre-range run ends", () => {
    const timeline = buildRelayTimeline(
      [
        run("2026-12-24T12:00:00Z", "2026-12-24T22:00:00Z"),
        run("2026-12-31T12:00:00Z", "2026-12-31T22:00:00Z"),
      ],
      from,
      to
    );
    expect(timeline.knownAtStart).toBe(true);
    expect(relayIsOnAt(timeline, from + 60_000)).toBe(false);
    expect(relayIsOnAt(timeline, Date.parse("2026-12-31T16:00:00Z"))).toBe(true);
    const off = lightsOffBands(timeline, from, to);
    expect(off.some((band) => band.from === from)).toBe(true);
  });

  it("marks the prefix as unknown when sparse events start only near the end", () => {
    const sparse: ActuatorRunDto[] = [
      run("2026-12-31T18:00:00Z", "2026-12-31T22:00:00Z"),
      run("2026-12-31T22:30:00Z", "2026-12-31T23:10:00Z"),
    ];
    const timeline = buildRelayTimeline(sparse, from, to);
    expect(timeline.knownAtStart).toBe(false);
    expect(timeline.unknown[0]?.from).toBe(from);
    expect(timeline.unknown[0]?.to).toBe(Date.parse("2026-12-31T18:00:00Z"));
    expect(relayIsOnAt(timeline, from + 3_600_000)).toBeNull();
    expect(relayIsOnAt(timeline, Date.parse("2026-12-31T19:00:00Z"))).toBe(true);
  });

  it("looks back before the visible range so the prior event can be fetched", () => {
    const start = actuatorHistoryLookbackStart(new Date(from), to - from);
    expect(start.getTime()).toBeLessThan(from);
    expect(from - start.getTime()).toBeGreaterThanOrEqual(7 * 24 * 3_600_000);
  });
});
