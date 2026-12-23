import { describe, expect, it } from "vitest";
import {
  canonicalActuatorKind,
  findActuatorByKind,
  isLightsKind,
  resolveActuatorForTimerDevice,
  sortActuatorsByRelayIndex,
} from "../src/utils/actuators";
import { normalizeActuators } from "../src/utils/apiNormalize";
import { ActuatorDto } from "../src/types/api";

const sample: ActuatorDto[] = [
  { id: "fan", kind: "fan", name: "Fans", relayIndex: 2, on: true, mode: "auto" },
  { id: "lights", kind: "light", name: "Lights", relayIndex: 0, on: true, mode: "auto" },
  { id: "exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: false, mode: "auto" },
  { id: "pump", kind: "pump", name: "Pumps", relayIndex: 1, on: false, mode: "auto" },
];

describe("actuator helpers", () => {
  it("treats light and lights as the same lights kind", () => {
    expect(canonicalActuatorKind("light")).toBe("lights");
    expect(canonicalActuatorKind("lights")).toBe("lights");
    expect(isLightsKind("light")).toBe(true);
    expect(findActuatorByKind(sample, "lights")?.id).toBe("lights");
    expect(resolveActuatorForTimerDevice(sample, "lights")?.id).toBe("lights");
  });

  it("orders relays by relayIndex including firmware index 0", () => {
    expect(sortActuatorsByRelayIndex(sample).map((item) => item.relayIndex)).toEqual([0, 1, 2, 3]);
  });

  it("normalizes a four-actuator payload with mixed lights spellings", () => {
    const normalized = normalizeActuators([
      { id: "a", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: false, mode: "auto" },
      { id: "b", kind: "light", name: "Lights", relayIndex: 0, on: true, mode: "auto" },
      { id: "c", kind: "pump", name: "Pumps", relayIndex: 1, on: false, mode: "auto" },
      { id: "d", kind: "fan", name: "Fans", relayIndex: 2, on: true, mode: "manual" },
    ]);
    expect(normalized).toHaveLength(4);
    expect(normalized.map((item) => item.kind)).toEqual(["lights", "pump", "fan", "exhaust"]);
    expect(normalized.map((item) => item.relayIndex)).toEqual([0, 1, 2, 3]);
  });
});
