import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(tsx|ts|css|html)$/.test(name)) out.push(path);
  }
  return out;
}

const ALLOWED_TENT = [
  /tentName/,
  /\.\/demo\/tent-[\w.-]+/,
];

describe("user-visible garden wording", () => {
  it("does not say tent in renderer copy, labels, or demo display strings", () => {
    const files = [
      ...walk(join(process.cwd(), "src")),
      join(process.cwd(), "index.html"),
      join(process.cwd(), "electron", "main.ts"),
    ];
    const offenders: string[] = [];

    for (const file of files) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, idx) => {
        if (!/tent/i.test(line)) return;
        let remainder = line;
        for (const allowed of ALLOWED_TENT) {
          remainder = remainder.replace(allowed, "");
        }
        if (/\btent\b/i.test(remainder) || /tentName/.test(remainder) || /(?:^|[^a-z])tent-/i.test(remainder)) {
          offenders.push(`${file}:${idx + 1}:${line.trim()}`);
        }
      });
    }

    expect(offenders).toEqual([]);
  });

  it("uses garden in the renamed camera, telemetry, capture, and relay copy", () => {
    const video = readFileSync(join(process.cwd(), "src/screens/VideoScreen.tsx"), "utf8");
    const system = readFileSync(join(process.cwd(), "src/screens/SystemScreen.tsx"), "utf8");
    const settings = readFileSync(join(process.cwd(), "src/screens/SettingsScreen.tsx"), "utf8");
    const demo = readFileSync(join(process.cwd(), "src/utils/demoData.ts"), "utf8");

    expect(video).toContain('alt="Garden camera fullscreen"');
    expect(video).toContain('alt="Live garden camera feed"');
    expect(video).toContain("Garden Cam");
    expect(video).toContain("Garden now");
    expect(video).toContain("GARDEN AT CAPTURE");
    expect(system).toContain('"Garden Relays"');
    expect(settings).toContain('k === "tentName" ? "gardenName"');
    expect(demo).toContain('name: "Garden Relays"');
    expect(demo).toContain("Garden humidity 81% exceeds fruiting target ceiling of 70%");
    expect(demo).toContain('tentName: "Strawberry Garden 1"');
  });
});
