export const LOADER_SLOW_MS = 8000;
export const LOADER_DELAY_MS = 200;
export const LOADER_MIN_VISIBLE_MS = 400;

export function loaderSlowLabel(label: string): string {
  const trimmed = label.replace(/[.…]+$/u, "").trim();
  if (/^loading\b/i.test(trimmed)) {
    return `Still loading ${trimmed.replace(/^loading\s+/i, "")}…`;
  }
  return `Still loading ${trimmed}…`;
}

export function loaderRingOnly(size: number, variant?: "drop" | "ring"): boolean {
  return variant === "ring" || size <= 40;
}
