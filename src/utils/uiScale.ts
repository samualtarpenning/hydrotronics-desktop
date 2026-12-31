/** Base design size: 1366×768 at scale 1.0. */
export const UI_BASE_WIDTH = 1366;
export const UI_BASE_HEIGHT = 768;
export const UI_SCALE_MIN = 1;
export const UI_SCALE_MAX = 1.5;
export const UI_SCALE_DEBOUNCE_MS = 50;

/**
 * Auto scale: clamp(1.0, min(width/1366, height/768), 1.5).
 * Below the base size the layout stays at 1.0.
 */
export function computeUiScale(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return UI_SCALE_MIN;
  }
  const raw = Math.min(width / UI_BASE_WIDTH, height / UI_BASE_HEIGHT);
  return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, raw));
}

export function applyUiScale(scale: number, root: HTMLElement = document.documentElement): void {
  root.style.setProperty("--s", String(scale));
}
