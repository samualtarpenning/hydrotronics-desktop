import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import {
  AlarmsIcon,
  ControlsIcon,
  HomeIcon,
  SettingsIcon,
  SproutIcon,
  SystemIcon,
  TimersIcon,
  TrendsIcon,
  VideoIcon,
} from "./Icons";

interface NavDef {
  id: ScreenId;
  label: string;
  icon: React.FC<{ size?: number; color?: string }>;
}

const NAV_ITEMS: NavDef[] = [
  { id: "home", label: "Home", icon: HomeIcon },
  { id: "trends", label: "Trends", icon: TrendsIcon },
  { id: "controls", label: "Controls", icon: ControlsIcon },
  { id: "timers", label: "Timers", icon: TimersIcon },
  { id: "video", label: "Video & Time-lapse", icon: VideoIcon },
  { id: "alarms", label: "Alarms", icon: AlarmsIcon },
  { id: "settings", label: "Settings", icon: SettingsIcon },
  { id: "system", label: "System", icon: SystemIcon },
];

export const Sidebar: React.FC = () => {
  const { screen, setScreen, activeUnackCount, signalRState } = useApp();
  const isOnline = signalRState === "Connected";

  return (
    <aside className="sidebar">
      <div className="brand-block">
        <div className="brand-mark">
          <SproutIcon size={20} color="#2F9BFF" />
        </div>
        <div>
          <div className="brand-title">Hydrotronics</div>
          <div className="brand-sub">Desktop · Remote</div>
        </div>
      </div>

      <div className="nav-section-label">MONITOR</div>

      <nav className="nav-list" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const active = screen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item${active ? " active" : ""}`}
              onClick={() => setScreen(item.id)}
            >
              <Icon size={20} color={active ? "#2F9BFF" : "#9BA6B5"} />
              <span className="nav-item-label">{item.label}</span>
              {item.id === "alarms" && activeUnackCount > 0 && (
                <span className="nav-alarm-badge num">{activeUnackCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <span
          className={`dot ${
            isOnline
              ? "ok"
              : signalRState === "Reconnecting" || signalRState === "Connecting"
                ? "amber"
                : "off"
          }`}
        />
        <span>
          {isOnline
            ? "Server online"
            : signalRState === "Reconnecting" || signalRState === "Connecting"
              ? "Reconnecting…"
              : "Server offline"}
        </span>
      </div>
    </aside>
  );
};
