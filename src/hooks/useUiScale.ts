import { useEffect, useState } from "react";
import {
  UI_SCALE_DEBOUNCE_MS,
  applyUiScale,
  computeUiScale,
} from "../utils/uiScale";

function readWindowScale(): number {
  if (typeof window === "undefined") return 1;
  return computeUiScale(window.innerWidth, window.innerHeight);
}

/** Sets --s on :root from the window size and updates it on resize. */
export function useUiScale(): number {
  const [scale, setScale] = useState(readWindowScale);

  useEffect(() => {
    let timer = 0;
    const apply = () => {
      const next = readWindowScale();
      applyUiScale(next);
      setScale(next);
    };
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(apply, UI_SCALE_DEBOUNCE_MS);
    };
    apply();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, []);

  return scale;
}
