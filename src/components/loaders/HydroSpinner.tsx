import React, { useId } from "react";

export interface HydroSpinnerProps {
  size?: number;
  tone?: "brand" | "white";
  className?: string;
}

export const HydroSpinner: React.FC<HydroSpinnerProps> = ({
  size = 18,
  tone = "brand",
  className,
}) => {
  const uid = useId().replace(/:/g, "");
  const stroke = 12;
  const radius = 50 - stroke;
  const circumference = 2 * Math.PI * radius;
  const strokePaint = tone === "white" ? "#FFFFFF" : `url(#${uid})`;

  return (
    <span
      className={`hl spin${tone === "white" ? " tone-white" : ""}${className ? ` ${className}` : ""}`}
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
            stroke={strokePaint}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${circumference * 0.28} ${circumference}`}
            transform="rotate(-90 50 50)"
          />
        </g>
      </svg>
    </span>
  );
};
