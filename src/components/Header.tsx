import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import { formatClock, formatServerVersion } from "../utils/format";
import { ConnectionIndicator } from "./ConnectionIndicator";

const SCREEN_TITLES: Record<ScreenId, string> = {
  home: "Home",
  trends: "Trends",
  controls: "Controls",
  timers: "Timers",
  video: "Video & Time-lapse",
  alarms: "Alarms",
  settings: "Settings",
  system: "System",
};

export const Header: React.FC = () => {
  const { screen, systemStatus, serverClock } = useApp();

  return (
    <header className="top-header">
      <h1 className="header-title">{SCREEN_TITLES[screen]}</h1>
      <div className="header-right">
        <ConnectionIndicator />

        <div className="header-pill version num">
          {formatServerVersion(systemStatus.serverVersion || systemStatus.version)}
        </div>

        <div className="header-divider" />

        <div className="header-clock num">{formatClock(serverClock)}</div>
      </div>
    </header>
  );
};
