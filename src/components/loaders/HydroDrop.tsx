import React, { useId } from "react";

const MARK_PATH =
  "M32 4 C32.00 17.31 42.25 15.26 50.01 28.20 A21 21 0 1 1 13.99 28.20 C21.75 15.26 32.00 17.31 32 4 Z";
const CUT_PATH = "M46.25 26.91 L43.45 22.76 L17.75 40.09 L20.55 44.24 Z";

export const HydroDrop: React.FC<{ ghost?: boolean }> = ({ ghost = false }) => {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <mask id={`${uid}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#000" />
          <path d={MARK_PATH} fill="#fff" />
          <path d={CUT_PATH} fill="#000" />
        </mask>
        <linearGradient id={`${uid}g`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2E8BFF" />
          <stop offset="1" stopColor="#26D0B5" />
        </linearGradient>
      </defs>
      <rect
        width="64"
        height="64"
        fill={ghost ? "#1B2A3D" : `url(#${uid}g)`}
        mask={`url(#${uid}m)`}
      />
    </svg>
  );
};
