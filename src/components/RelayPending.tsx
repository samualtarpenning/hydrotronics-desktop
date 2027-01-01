import React from "react";
import { HydroSpinner } from "./loaders/HydroSpinner";

export const RelaySpinner: React.FC<{ size: number }> = ({ size }) => <HydroSpinner size={size} />;

export const RelayHourglass: React.FC<{ size: number }> = ({ size }) => (
  <span className="relay-hourglass" style={{ width: size, height: size }} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 3.5h11M6.5 20.5h11" />
      <path d="M8 3.5v3.2c0 2.2 4 3.6 4 5.3s-4 3.1-4 5.3v3.2" />
      <path d="M16 3.5v3.2c0 2.2-4 3.6-4 5.3s4 3.1 4 5.3v3.2" />
    </svg>
  </span>
);

export const RelayBusyGlyph: React.FC<{ size: number }> = ({ size }) => (
  <>
    <span className="relay-busy-motion">
      <HydroSpinner size={Math.max(size, 16)} />
    </span>
    <span className="relay-busy-reduced">
      <HydroSpinner size={Math.max(size, 16)} />
    </span>
  </>
);

export const RelayProgressLine: React.FC<{ thin?: boolean }> = ({ thin = false }) => (
  <div className={`relay-progress-line${thin ? " thin" : ""}`} aria-hidden="true">
    <i />
  </div>
);

export const PendingChip: React.FC<{ label: string; flash?: boolean }> = ({ label, flash = false }) => (
  <span className={`badge pend${flash ? " flashOn" : ""}`}>
    <RelayBusyGlyph size={11} />
    {label}
  </span>
);
