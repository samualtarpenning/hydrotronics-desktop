import { describe, expect, it } from "vitest";
import { computeUiScale } from "../src/utils/uiScale";

describe("computeUiScale", () => {
  it("is 1.0 at the 1366×768 base", () => {
    expect(computeUiScale(1366, 768)).toBe(1);
  });

  it("scales to 1.406 at 1920×1080", () => {
    expect(computeUiScale(1920, 1080)).toBeCloseTo(1.406, 3);
  });

  it("caps at 1.5 on large displays", () => {
    expect(computeUiScale(2560, 1440)).toBe(1.5);
  });

  it("stays at 1.0 below the base size", () => {
    expect(computeUiScale(1280, 720)).toBe(1);
  });
});
