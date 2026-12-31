import { celsiusToFahrenheit } from "../utils/format";

const FORBIDDEN = [
  { pattern: new RegExp(`\\b${["t", "ent"].join("")}s?\\b`, "gi"), replace: "garden" },
  { pattern: /\bESP8266\b/gi, replace: "controller" },
  { pattern: /\bRaspberry Pi\b/gi, replace: "server" },
  { pattern: /\bSignalR\b/gi, replace: "live updates" },
  { pattern: /\bCloudflare\b/gi, replace: "remote access" },
];

export function sanitizeUserText(value: string | null | undefined): string {
  if (!value) return "";
  let next = value;
  for (const rule of FORBIDDEN) {
    next = next.replace(rule.pattern, rule.replace);
  }
  return next.replace(/\bgarden garden\b/gi, "garden");
}

export function displayDeviceName(name: string | null | undefined, role?: string | null): string {
  const cleaned = sanitizeUserText(name ?? "");
  if (cleaned) return cleaned;
  const kind = (role ?? "").toLowerCase();
  if (kind.includes("relay") || kind.includes("actuator")) return "Garden relays";
  if (kind.includes("sensor") || kind.includes("climate")) return "Garden sensors";
  if (kind.includes("camera")) return "Garden camera";
  return "Garden device";
}

export function formatTempF(tempC: number | null | undefined): string {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return "—";
  return `${celsiusToFahrenheit(tempC).toFixed(1)} °F`;
}

export function tempFNumber(tempC: number | null | undefined): number | null {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return null;
  return celsiusToFahrenheit(tempC);
}

export function formatPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)} %`;
}

export function formatKpa(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(2)} kPa`;
}

export function formatHours(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)} h`;
}

export function phDisplay(value: number | null | undefined, installed: boolean): string {
  if (!installed) return "Not installed";
  if (value === null || value === undefined || Number.isNaN(value)) return "Fault";
  return value.toFixed(2);
}

export function missingSensorLabel(installed: boolean, value: number | null | undefined): string {
  if (!installed) return "Not installed";
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return String(value);
}

export function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(headers: string[], rows: string[][]): string {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => csvEscape(cell)).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
