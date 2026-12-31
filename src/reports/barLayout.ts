export interface GroupedBarLayout {
  groupW: number;
  groupLeft: (index: number) => number;
  groupCenter: (index: number) => number;
  inner: number;
  slotW: number;
  gap: number;
}

/** Half-group padding on both ends so the first and last groups stay inside the plot. */
export function groupedBarLayout(
  plotLeft: number,
  plotW: number,
  categories: number,
  slotCount: number
): GroupedBarLayout {
  const count = Math.max(categories, 1);
  const slots = Math.max(slotCount, 1);
  const groupW = plotW / (count + 1);
  const inner = groupW * 0.78;
  const gap = Math.max(1, inner * 0.06);
  const slotW = Math.max(1, (inner - gap * (slots - 1)) / slots);
  return {
    groupW,
    groupLeft: (index) => plotLeft + (index + 0.5) * groupW + (groupW - inner) / 2,
    groupCenter: (index) => plotLeft + (index + 1) * groupW,
    inner,
    slotW,
    gap,
  };
}

export function lastGroupRight(layout: GroupedBarLayout, categories: number): number {
  return layout.groupLeft(Math.max(categories, 1) - 1) + layout.inner;
}
