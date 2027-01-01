import React, { useEffect, useState } from "react";
import { HydroLoader } from "./HydroLoader";
import { LOADER_SLOW_MS, loaderSlowLabel } from "../../utils/loaderLabel";

export interface HydroLoaderCardProps {
  label?: string;
  size?: number;
  slowAfterMs?: number;
}

export const HydroLoaderCard: React.FC<HydroLoaderCardProps> = ({
  label = "Loading report…",
  size = 96,
  slowAfterMs = LOADER_SLOW_MS,
}) => {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    const id = window.setTimeout(() => setSlow(true), slowAfterMs);
    return () => window.clearTimeout(id);
  }, [label, slowAfterMs]);

  const text = slow ? loaderSlowLabel(label) : label.replace(/[.…]+$/u, "");
  const showDots = !slow;

  return (
    <div className="hl-card" role="status" aria-live="polite">
      <HydroLoader size={size} />
      <div className="hl-label">
        {text}
        {showDots && (
          <span className="dots" aria-hidden="true">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        )}
        {slow ? "…" : null}
      </div>
    </div>
  );
};
