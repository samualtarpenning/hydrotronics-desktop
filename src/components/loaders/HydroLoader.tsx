import React, { useId } from "react";
import { HydroDrop } from "./HydroDrop";
import { loaderRingOnly } from "../../utils/loaderLabel";

export interface HydroLoaderProps {
  size?: number;
  variant?: "drop" | "ring";
  className?: string;
}

export const HydroLoader: React.FC<HydroLoaderProps> = ({
  size = 96,
  variant,
  className,
}) => {
  const uid = useId().replace(/:/g, "");
  const ringOnly = loaderRingOnly(size, variant);
  const stroke = Math.max(2, size * 0.045);
  const radius = 50 - stroke * 1.6;
  const circumference = 2 * Math.PI * radius;
  const dropSize = size * 0.5;

  return (
    <span
      className={`hl${ringOnly ? " ring-only" : ""}${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100">
        <defs>
          <linearGradient id={uid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2E8BFF" />
            <stop offset="1" stopColor="#26D0B5" />
          </linearGradient>
        </defs>
        <circle className="trk" cx="50" cy="50" r={radius} strokeWidth={stroke} />
        <g className="arc">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={`url(#${uid})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference * 0.27} ${circumference}`}
            transform="rotate(-90 50 50)"
          />
        </g>
      </svg>
      {!ringOnly && (
        <span className="drp" style={{ width: dropSize, height: dropSize }}>
          <span className="gh">
            <HydroDrop ghost />
          </span>
          <span className="lq">
            <HydroDrop />
          </span>
        </span>
      )}
    </span>
  );
};
