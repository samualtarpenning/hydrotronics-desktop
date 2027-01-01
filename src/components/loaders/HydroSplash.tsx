import React, { useEffect } from "react";
import { HydroDrop } from "./HydroDrop";
import { splashFailureCopy } from "../../utils/splash";
import { ConnectionStatus } from "../../utils/connectionStatus";

export interface HydroSplashProps {
  version: string;
  status: string;
  failed?: boolean;
  connectionStatus?: ConnectionStatus;
  retrying?: boolean;
  fading?: boolean;
  onRetry?: () => void;
}

export const HydroSplash: React.FC<HydroSplashProps> = ({
  version,
  status,
  failed = false,
  connectionStatus = "offline",
  retrying = false,
  fading = false,
  onRetry,
}) => {
  useEffect(() => {
    window.hydrotronics?.splashPainted?.();
  }, []);

  const failure = splashFailureCopy(connectionStatus);
  const label = status.replace(/[.…]+$/u, "");

  return (
    <div className={`hydro-splash${fading ? " fading" : ""}${failed ? " failed" : ""}`} role="status" aria-live="polite">
      <div className="hydro-splash-halo" />
      <div className="hydro-splash-ring">
        <svg viewBox="0 0 408 408" aria-hidden="true">
          <defs>
            <linearGradient id="splash-arc" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#2E8BFF" />
              <stop offset="1" stopColor="#26D0B5" />
            </linearGradient>
          </defs>
          <circle className="trk" cx="204" cy="204" r="184" />
          <g className="arc">
            <circle
              cx="204"
              cy="204"
              r="184"
              fill="none"
              stroke="url(#splash-arc)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 184 * 0.27} ${2 * Math.PI * 184}`}
              transform="rotate(-90 204 204)"
            />
          </g>
        </svg>
      </div>
      <div className="hydro-splash-drop">
        <span className="gh">
          <HydroDrop ghost />
        </span>
        <span className="lq">
          <HydroDrop />
        </span>
      </div>
      <img className="hydro-splash-wm" src="./brand/hydrotronics-wordmark.svg" alt="" />
      {failed ? (
        <div className="hydro-splash-fail">
          <div className="hydro-splash-status">{failure.title}</div>
          <div className="hydro-splash-detail">{failure.detail}</div>
          <button type="button" className="hydro-splash-retry" onClick={onRetry} disabled={retrying}>
            {retrying ? "Retrying…" : "Retry"}
          </button>
        </div>
      ) : (
        <div className="hydro-splash-status">
          {label}
          <span className="dots" aria-hidden="true">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </div>
      )}
      <div className="hydro-splash-ver num">Hydrotronics · v{version.replace(/^v/i, "")}</div>
    </div>
  );
};
