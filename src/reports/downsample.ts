/** Min/max per pixel column. Keeps spikes that a stride sample would drop. */
export function downsampleMinMax(
  values: Array<number | null>,
  pixelColumns: number
): Array<number | null> {
  if (pixelColumns < 2 || values.length <= pixelColumns) return values;
  const out: Array<number | null> = [];
  const bucket = values.length / pixelColumns;
  for (let column = 0; column < pixelColumns; column++) {
    const start = Math.floor(column * bucket);
    const end = Math.max(start + 1, Math.floor((column + 1) * bucket));
    let min: number | null = null;
    let max: number | null = null;
    let sawNull = false;
    for (let i = start; i < end && i < values.length; i++) {
      const value = values[i];
      if (value === null || value === undefined || Number.isNaN(value)) {
        sawNull = true;
        continue;
      }
      min = min === null ? value : Math.min(min, value);
      max = max === null ? value : Math.max(max, value);
    }
    if (min === null || max === null) {
      out.push(null);
      continue;
    }
    out.push(min);
    if (max !== min) out.push(max);
    else if (sawNull) out.push(null);
  }
  return out;
}

export function downsampleAligned(
  series: Array<Array<number | null>>,
  pixelColumns: number
): { xs: number[]; ys: Array<Array<number | null>> } {
  const length = Math.max(0, ...series.map((row) => row.length));
  if (pixelColumns < 2 || length <= pixelColumns) {
    return {
      xs: Array.from({ length }, (_, index) => index),
      ys: series.map((row) => row.slice()),
    };
  }

  const indices: number[] = [];
  const bucket = length / pixelColumns;
  for (let column = 0; column < pixelColumns; column++) {
    const start = Math.floor(column * bucket);
    const end = Math.max(start + 1, Math.floor((column + 1) * bucket));
    let minIndex = start;
    let maxIndex = start;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let sawValue = false;
    for (let i = start; i < end && i < length; i++) {
      for (const row of series) {
        const value = row[i];
        if (value === null || value === undefined || Number.isNaN(value)) continue;
        sawValue = true;
        if (value < min) {
          min = value;
          minIndex = i;
        }
        if (value > max) {
          max = value;
          maxIndex = i;
        }
      }
    }
    if (!sawValue) {
      indices.push(start);
      continue;
    }
    const first = Math.min(minIndex, maxIndex);
    const second = Math.max(minIndex, maxIndex);
    indices.push(first);
    if (second !== first) indices.push(second);
  }

  return {
    xs: indices,
    ys: series.map((row) => indices.map((index) => row[index] ?? null)),
  };
}

export function readUiScale(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--s").trim();
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return 1;
}

export function canvasPixelRatio(): number {
  const dpr = window.devicePixelRatio || 1;
  return dpr * readUiScale();
}
