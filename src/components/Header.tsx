import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import { formatClock, formatServerVersion } from "../utils/format";
import { CloudIcon } from "./Icons";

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
  const { screen, signalRState, systemStatus, serverClock } = useApp();

  const cfDotClass =
    signalRState === "Connected"
      ? "ok"
      : signalRState === "Connecting" || signalRState === "Reconnecting"
        ? "amber"
        : "offline";

  const cfLabel =
    signalRState === "Connected"
      ? "Connected"
      : signalRState === "Reconnecting"
        ? "Reconnecting"
        : signalRState === "Connecting"
          ? "Connecting"
          : "Disconnected";

  return (
    <header className="top-header">
      <h1 className="header-title">{SCREEN_TITLES[screen]}</h1>
      <div className="header-right">
        <div className="header-pill" title="Cloudflare Tunnel SignalR status">
          <CloudIcon size={15} color="#9BA6B5" />
          <span>Cloudflare</span>
          <span className="ter">·</span>
          <span className={`dot ${cfDotClass}`} />
          <span>{cfLabel}</span>
        </div>

        <div className="header-pill version num">
          {formatServerVersion(systemStatus.serverVersion || systemStatus.version)}
        </div>

        <div className="header-divider" />

        <div className="header-clock num">{formatClock(serverClock)}</div>
      </div>
    </header>
  );
};
