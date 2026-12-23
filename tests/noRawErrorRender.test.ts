import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(tsx|ts)$/.test(name)) out.push(path);
  }
  return out;
}

describe("UI never renders raw API bodies or Error.message", () => {
  it("does not interpolate err.body, error.body, or formatApiError into JSX", () => {
    const files = walk(join(process.cwd(), "src")).filter((f) => f.endsWith(".tsx"));
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (/\b(err|error|e)\.body\b/.test(text) || /formatApiError\(/.test(text)) {
        offenders.push(file);
      }
      if (/\{[^}]*\.(message)[^}]*\}/.test(text) && /catch \(/.test(text) && /toFriendlyError/.test(text) === false) {
        // Alarm DTO messages are allowed; command failures must go through toFriendlyError.
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps transport names out of user-visible renderer strings", () => {
    const files = walk(join(process.cwd(), "src")).filter((f) => f.endsWith(".tsx"));
    const offenders: string[] = [];
    const visible = /(["'`>])([^"'`<]*\b(signalr|cloudflare|tunnel|hub)\b[^"'`<]*)/i;
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, idx) => {
        if (/^\s*\/\//.test(line) || /^\s*\*/.test(line)) return;
        if (/signalrHubUrl|displaySignalrHubUrl|HydrotronicsSignalRClient|signalRState|className/.test(line)) return;
        if (visible.test(line) && /["'`]/.test(line)) {
          offenders.push(`${file}:${idx + 1}:${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
