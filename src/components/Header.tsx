import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import { formatClock, formatUniversalVersion } from "../utils/format";
import { ConnectionIndicator } from "./ConnectionIndicator";

const SCREEN_TITLES: Record<ScreenId, string> = {
  home: "Home",
  trends: "Trends",
  reports: "Reports",
  controls: "Controls",
  timers: "Timers",
  video: "Video & Time-lapse",
  alarms: "Alarms",
  settings: "Settings",
  updates: "Updates",
  system: "System",
};

export const Header: React.FC = () => {
  const { screen, serverClock, serverTimeZone, availableUpdateCount, universalServerVersion, setScreen } = useApp();
  const versionLabel = formatUniversalVersion(universalServerVersion);
  const serverVersionLabel = `Server version ${versionLabel}`;
  const updateWord = availableUpdateCount === 1 ? "update" : "updates";

  return (
    <header className="top-header">
      <h1 className="header-title">{SCREEN_TITLES[screen]}</h1>
      <div className="header-right">
        <ConnectionIndicator />

        {availableUpdateCount > 0 ? (
          <button
            type="button"
            className="header-pill version num has-updates"
            aria-label={`${serverVersionLabel}, ${availableUpdateCount} ${updateWord} available. Open Updates`}
            title={serverVersionLabel}
            onClick={() => setScreen("updates")}
          >
            <span>{versionLabel}</span>
            <span className="upd-dot" />
            <span className="upd-count">
              {availableUpdateCount} {updateWord}
            </span>
          </button>
        ) : (
          <div className="header-pill version num" title={serverVersionLabel} aria-label={serverVersionLabel}>
            {versionLabel}
          </div>
        )}

        <div className="header-divider" />

        <div className="header-clock num">{formatClock(serverClock, false, serverTimeZone)}</div>
      </div>
    </header>
  );
};
