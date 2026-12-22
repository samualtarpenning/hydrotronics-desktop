import React from "react";
import { useApp } from "../context/AppContext";
import { ScreenId } from "../types/api";
import { sidebarFooterPresentation } from "../utils/connectionStatus";
import {
  AlarmsIcon,
  CloudOutlineIcon,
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
      { id: "system", label: "System", icon: SystemIcon },
    ],
  },
];

function alarmBadgeLabel(count: number): string {
  return count > 9 ? "9+" : String(count);
}

export const Sidebar: React.FC = () => {
  const { screen, setScreen, activeUnackCount, signalRState, latencyMs } = useApp();
  const footer = sidebarFooterPresentation(signalRState, latencyMs);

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
                    <span className="nav-alarm-badge num">{alarmBadgeLabel(activeUnackCount)}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <button
        type="button"
        className={`sidebar-conn-card tone-${footer.tone}`}
        role="status"
        onClick={() => setScreen("system")}
        aria-label={`${footer.label}. ${footer.detail}. via Cloudflare Tunnel ${footer.latencyLabel}`}
      >
        <div className="sidebar-conn-row1">
          <span
            className="sidebar-conn-dot"
            style={{ background: footer.dotColor, boxShadow: `0 0 0 3px ${footer.dotColor}47` }}
          />
          <span className={`sidebar-conn-label${footer.compactLabel ? " compact" : ""}`}>
            {footer.label}
          </span>
          <span className="sidebar-conn-tag">{footer.tag}</span>
        </div>
        <div className="sidebar-conn-row2">{footer.detail}</div>
        <div className="sidebar-conn-divider" />
        <div className="sidebar-conn-row3">
          <CloudOutlineIcon size={14} color="#7A8596" />
          <span>via Cloudflare Tunnel</span>
          <span className="sidebar-conn-latency num">{footer.latencyLabel}</span>
        </div>
      </button>
    </aside>
  );
};
