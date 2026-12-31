import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import { formatUniversalVersion } from "../utils/format";
import {
  AlarmsIcon,
  ControlsIcon,
  HomeIcon,
  ReportsIcon,
  SettingsIcon,
  SproutIcon,
  SystemIcon,
  TimersIcon,
  TrendsIcon,
  UpdateIcon,
  VideoIcon,
} from "./Icons";

interface NavDef {
  id: ScreenId;
  label: string;
  icon: React.FC<{ size?: number; color?: string }>;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavDef[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "monitor",
    label: "MONITOR",
    items: [
      { id: "home", label: "Home", icon: HomeIcon },
      { id: "trends", label: "Trends", icon: TrendsIcon },
      { id: "reports", label: "Reports", icon: ReportsIcon },
      { id: "video", label: "Video & Time-lapse", icon: VideoIcon },
      { id: "alarms", label: "Alarms", icon: AlarmsIcon },
    ],
  },
  {
    id: "control",
    label: "CONTROL",
    items: [
      { id: "controls", label: "Controls", icon: ControlsIcon },
      { id: "timers", label: "Timers", icon: TimersIcon },
    ],
  },
  {
    id: "system",
    label: "SYSTEM",
    items: [
      { id: "settings", label: "Settings", icon: SettingsIcon },
      { id: "updates", label: "Updates", icon: UpdateIcon },
      { id: "system", label: "System", icon: SystemIcon },
    ],
  },
];

function alarmBadgeLabel(count: number): string {
  return count > 9 ? "9+" : String(count);
}

export const Sidebar: React.FC = () => {
  const {
    screen,
    setScreen,
    activeUnackCount,
    availableUpdateCount,
    universalServerVersion,
  } = useApp();

  return (
    <aside className="sidebar">
      <div className="brand-block">
        <div className="brand-mark">
          <SproutIcon size={21} color="#2F9BFF" />
        </div>
        <div>
          <div className="brand-title">Hydrotronics</div>
          <div className="brand-sub">Desktop · Remote</div>
        </div>
      </div>

      <nav className="nav-list" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="nav-group">
            <div className="nav-section-label">{group.label}</div>
            {group.items.map((item) => {
              const active = screen === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setScreen(item.id)}
                >
                  <Icon size={18} color={active ? "#60A5FA" : "currentColor"} />
                  <span className="nav-item-label">{item.label}</span>
                  {item.id === "alarms" && activeUnackCount > 0 && (
                    <span className="nav-alarm-badge num">
                      {alarmBadgeLabel(activeUnackCount)}
                    </span>
                  )}
                  {item.id === "updates" && availableUpdateCount > 0 && (
                    <span
                      className="nav-update-badge num"
                      aria-label={`${availableUpdateCount} updates available`}
                    >
                      {alarmBadgeLabel(availableUpdateCount)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footnote">
        Hydrotronics · {formatUniversalVersion(universalServerVersion)}
      </div>
    </aside>
  );
};
