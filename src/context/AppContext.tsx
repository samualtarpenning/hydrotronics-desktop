import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadCapabilities } from "../api/reportSources";
import {
  ActuatorDto,
  AlertDto,
  CalibrationRecordDto,
  CameraConfigDto,
  CameraStillDto,
  CurrentReadingsDto,
  DashboardMetricDto,
  DesktopConfig,
  ProfileSetpointDto,
  ScreenId,
  SettingsMap,
  SignalRState,
  SystemStatusDto,
  SystemTimeDto,
  TimerPreviewResponse,
  TimerRuleDto,
  DesktopUpdateStatus,
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateSettingsDto,
} from "../types/api";
import { useUpdatesController } from "../updates/useUpdatesController";
import {
  DEMO_NOW_UPDATES_AVAILABLE,
  DEMO_NOW_UPDATES_INSTALLING,
  DEMO_NOW_UPDATES_RESULT,
  DemoUpdatesShot,
  demoUpdatesShotFromParam,
} from "../utils/updateFixtures";
import { ApiRequestOutcome, HydrotronicsApiClient } from "../services/apiClient";
import { HydrotronicsSignalRClient } from "../services/signalrClient";
import {
  DEMO_ACTUATORS,
  DEMO_ALERTS,
  DEMO_CALIBRATIONS,
  DEMO_CAMERA_CONFIG,
  DEMO_LAST_CONNECTED,
  DEMO_LATENCY_HISTORY,
  DEMO_NOW_CONTROLS,
  DEMO_NOW_PENDING,
  DEMO_NOW_TIMEOUT,
  DEMO_NOW_LIVE7D,
  DEMO_NOW_REFRESH,
  DEMO_NOW_TIMERS,
  DEMO_NOW_VIDEO,
  DEMO_PENDING_ACTUATORS,
  DEMO_LIVE7D_ACTUATORS,
  DEMO_LIVE7D_ALERTS,
  DEMO_REFRESH_ACTUATORS,
  DEMO_REFRESH_ALERTS,
  DEMO_REFRESH_METRICS,
  DEMO_REFRESH_READINGS,
  DEMO_TIMEOUT_ACTUATORS,
  DEMO_READINGS,
  DEMO_SETPOINTS,
  DEMO_SETTINGS,
  DEMO_STILLS,
  DEMO_SYSTEM_STATUS,
  DEMO_SYSTEM_TIME,
  DEMO_TIMER_PREVIEW,
  DEMO_TIMER_RULES,
  demoTimersForShot,
  TimersShot,
} from "../utils/demoData";
import { buildPreviewFromRules } from "../utils/timerPreview";
import { resolveServerTimeZone, toIsoDate } from "../utils/format";
import { APP_VERSION, resolveUniversalServerVersion } from "../utils/updates";
import { applyDashboardMetrics, mergeReadings } from "../utils/readingsNormalize";
import { sortActuatorsByRelayIndex } from "../utils/actuators";
import {
  ConnectionStatus,
  deriveConnectionStatus,
  HttpFailureKind,
  shouldShowConnectionBanner,
} from "../utils/connectionStatus";
import { FriendlyError, toFriendlyError } from "../utils/friendlyError";
import {
  RELAY_FLASH_MS,
  RELAY_OPPOSITE_HOLD_MS,
  RELAY_SLOW_MS,
  RELAY_TIMEOUT_MS,
  RelayCommand,
  RelayCommandMap,
  RelayCommandRequest,
  applyTimeoutResync,
  beginRelayCommand as startRelayCommand,
  commandFor,
  dismissRelayError as clearRelayError,
  endRelayFlash,
  failRelayCommand as failRelayCommandState,
  isPendingCommand,
  loseRelayConnection,
  markRelayHttpSuccess as markHttpSuccessState,
  markRelaySlow,
  observeRelayActuator as observeRelayCommand,
  pendingConfirmAnnouncement,
  pendingSlowAnnouncement,
  pendingStartAnnouncement,
  tickRelayOpposite,
} from "../utils/relayCommand";

export type DemoConnectionMode =
  | "connected"
  | "unreachable"
  | "auth"
  | "offline"
  | "reconnecting"
  | "connecting";

export interface AppContextValue {
  demoMode: boolean;
  screen: ScreenId;
  setScreen: (s: ScreenId) => void;
  videoSubTab: "live" | "timelapse";
  setVideoSubTab: (t: "live" | "timelapse") => void;
  selectedStillId: string | null;
  setSelectedStillId: (id: string | null) => void;
  config: DesktopConfig;
  configReady: boolean;
  startupHydrated: boolean;
  liveAttemptSettled: boolean;
  api: HydrotronicsApiClient;
  signalRState: SignalRState;
  liveState: SignalRState;
  latencyMs: number;
  latencyHistory: number[];
  lastClockSyncAt: Date | null;
  serverTimeZone: string | undefined;
  systemStatus: SystemStatusDto;
  systemTime: SystemTimeDto | null;
  readings: CurrentReadingsDto;
  dashboardMetrics: DashboardMetricDto[];
  actuators: ActuatorDto[];
  setActuators: React.Dispatch<React.SetStateAction<ActuatorDto[]>>;
  timerRules: TimerRuleDto[];
  setTimerRules: React.Dispatch<React.SetStateAction<TimerRuleDto[]>>;
  timerPreview: TimerPreviewResponse | null;
  setTimerPreview: React.Dispatch<React.SetStateAction<TimerPreviewResponse | null>>;
  timerLoadError: FriendlyError | null;
  clearTimerLoadError: () => void;
  cameraConfig: CameraConfigDto | null;
  stills: CameraStillDto[];
  setStills: React.Dispatch<React.SetStateAction<CameraStillDto[]>>;
  alerts: AlertDto[];
  setAlerts: React.Dispatch<React.SetStateAction<AlertDto[]>>;
  settings: SettingsMap;
  setSettings: React.Dispatch<React.SetStateAction<SettingsMap>>;
  setpoints: ProfileSetpointDto[];
  setSetpoints: React.Dispatch<React.SetStateAction<ProfileSetpointDto[]>>;
  calibrations: CalibrationRecordDto[];
  activeUnackCount: number;
  refreshTimers: () => Promise<void>;
  refreshCamera: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  toastMessage: string | null;
  showToast: (message: string) => void;
  dismissToast: () => void;
  connectionStatus: ConnectionStatus;
  bannerVisible: boolean;
  controlsPaused: boolean;
  lastHttpStatus: number | null;
  lastHttpFailureKind: HttpFailureKind | null;
  lastHttpFailureAt: Date | null;
  lastConnectedAt: Date | null;
  lastUpdateAt: Date | null;
  retryAttempts: number;
  nextRetryAt: Date | null;
  retrying: boolean;
  retryNow: () => Promise<void>;
  demoConnection: DemoConnectionMode;
  demoPopoverOpen: boolean;
  demoDetailsOpen: boolean;
  timersShot: TimersShot | null;
  timersEpoch: number;
  demoRelayShot: "pending" | "timeout" | null;
  relayCommands: RelayCommandMap;
  relayAnnouncement: string;
  beginRelayCommand: (actuator: ActuatorDto, request: RelayCommandRequest) => number;
  markRelayHttpSuccess: (actuatorId: string, commandId: number) => void;
  observeRelayActuator: (actuator: ActuatorDto, commandId?: number) => void;
  failRelayCommand: (actuatorId: string, commandId: number, error: FriendlyError) => void;
  dismissRelayError: (actuatorId: string) => void;
  updatesUnavailable: boolean;
  updateInventory: UpdateInventoryDto | null;
  updateJob: UpdateJobDto | null;
  updateSettings: UpdateSettingsDto;
  updateChecking: boolean;
  updateSettingsSaved: boolean;
  updateSettingsError: string | null;
  desktopUpdate: DesktopUpdateStatus;
  availableUpdateCount: number;
  universalServerVersion: string | null;
  desktopAppVersion: string;
  relayUpdating: boolean;
  focusUpdateTarget: string | null;
  setFocusUpdateTarget: (target: string | null) => void;
  demoUpdatesShot: DemoUpdatesShot;
  checkForUpdates: () => Promise<void>;
  startUpdates: (targets: string[] | "all", force?: boolean) => Promise<void>;
  cancelUpdates: () => Promise<void>;
  retryUpdate: (target: string) => Promise<void>;
  skipUpdate: (target: string) => void;
  saveUpdateSettings: (next: UpdateSettingsDto) => Promise<void>;
  restartDesktopApp: () => Promise<void>;
  laterDesktopApp: () => void;
  installAnyway: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export interface ClockContextValue {
  serverClock: Date;
  nowMs: number;
}

const ClockContext = createContext<ClockContextValue | null>(null);

let peekedClock = new Date();

/** Latest server clock without subscribing a component to 1 Hz ticks. */
export function peekServerClock(): Date {
  return peekedClock;
}

const DEMO_SHOT_ALERTS: AlertDto[] = [
  ...DEMO_ALERTS,
  {
    id: "alert-shot-3",
    severity: "warning",
    category: "crop",
    title: "VPD below fruiting target",
    message: "VPD is under the fruiting floor",
    createdAtUtc: "2026-12-22T18:20:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-shot-4",
    severity: "info",
    category: "camera",
    title: "Evening still pending",
    message: "The evening still has not been stored yet",
    createdAtUtc: "2026-12-22T18:05:00Z",
    acknowledgedAtUtc: null,
  },
];

function parseInitialParams(): {
  demo: boolean;
  screen: ScreenId;
  videoSubTab: "live" | "timelapse";
  conn: DemoConnectionMode;
  popover: boolean;
  details: boolean;
  timersShot: TimersShot | null;
  relayShot: "pending" | "timeout" | null;
  updatesShot: DemoUpdatesShot;
  focusTarget: string | null;
  refreshShot: boolean;
  live7dShot: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  const demo = params.get("demo") === "1";
  const rawScreen = params.get("screen") as ScreenId | null;
  const validScreens: ScreenId[] = [
    "home",
    "trends",
    "reports",
    "controls",
    "timers",
    "video",
    "alarms",
    "settings",
    "updates",
    "system",
  ];
  const screen: ScreenId = rawScreen && validScreens.includes(rawScreen) ? rawScreen : "timers";
  const videoSubTab = params.get("sub") === "timelapse" ? "timelapse" : "live";
  const rawConn = params.get("conn");
  const conn: DemoConnectionMode =
    rawConn === "unreachable" ||
    rawConn === "auth" ||
    rawConn === "offline" ||
    rawConn === "reconnecting" ||
    rawConn === "connecting"
      ? rawConn
      : "connected";
  const rawShot = params.get("shot");
  const timersShot: TimersShot | null =
    rawShot === "empty" ||
    rawShot === "preview" ||
    rawShot === "editor" ||
    rawShot === "week" ||
    rawShot === "canvas" ||
    rawShot === "drag" ||
    rawShot === "inspector" ||
    rawShot === "presets"
      ? rawShot
      : demo && screen === "timers"
        ? "canvas"
        : null;
  return {
    demo,
    screen,
    videoSubTab,
    conn,
    popover: params.get("popover") === "1",
    details: params.get("details") === "1",
    timersShot,
    updatesShot: demoUpdatesShotFromParam(params.get("upd")),
    focusTarget: params.get("target"),
    relayShot:
      params.get("pending") === "1" ? "pending" : params.get("timeout") === "1" ? "timeout" : null,
    refreshShot:
      demo &&
      (params.get("shot") === "refresh" || params.get("shot") === "perf" || params.get("shot") === "live7d"),
    live7dShot: demo && params.get("shot") === "live7d",
  };
}

function demoLiveState(conn: DemoConnectionMode): SignalRState {
  if (conn === "connecting") return "Connecting";
  if (conn === "reconnecting") return "Reconnecting";
  if (conn === "offline" || conn === "unreachable" || conn === "auth") return "Disconnected";
  return "Connected";
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const init = useMemo(parseInitialParams, []);
  const demoMode = init.demo;
  const demoShot = demoMode && init.screen === "controls";
  const demoTimers = demoMode && init.screen === "timers" ? demoTimersForShot(init.timersShot) : null;
  const demoRelayShot = demoMode ? init.relayShot : null;
  const refreshShot = demoMode && init.refreshShot;
  const live7dShot = demoMode && init.live7dShot;

  const [screen, setScreen] = useState<ScreenId>(init.screen);
  const [videoSubTab, setVideoSubTab] = useState<"live" | "timelapse">(init.videoSubTab);
  const [selectedStillId, setSelectedStillId] = useState<string | null>(
    demoMode ? "still-16" : null
  );

  const [config, setConfig] = useState<DesktopConfig>({
    apiBaseUrl: "",
    signalrHubUrl: "/hubs/live",
    cameraStreamUrl: "/api/camera/stream",
    displayApiBaseUrl: "",
    displaySignalrHubUrl: "/hubs/live",
    displayCameraStreamUrl: "/api/camera/stream",
    hasApiKey: false,
  });
  const [configReady, setConfigReady] = useState(demoMode);
  const [startupHydrated, setStartupHydrated] = useState(demoMode);
  const [liveAttemptSettled, setLiveAttemptSettled] = useState(demoMode);
  const [desktopAppVersion, setDesktopAppVersion] = useState(APP_VERSION);

  const [signalRState, setSignalRState] = useState<SignalRState>(
    demoMode ? demoLiveState(init.conn) : "Connecting"
  );
  const [latencyMs, setLatencyMs] = useState<number>(demoShot ? 50 : 84);
  const [latencyHistory, setLatencyHistory] = useState<number[]>(
    demoMode ? (demoShot ? [42, 48, 51, 47, 53, 49, 50, 50] : DEMO_LATENCY_HISTORY) : []
  );
  const [lastClockSyncAt, setLastClockSyncAt] = useState<Date | null>(
    demoMode ? (demoShot ? DEMO_NOW_CONTROLS : refreshShot ? DEMO_NOW_REFRESH : DEMO_NOW_TIMERS) : null
  );

  const [lastHttpStatus, setLastHttpStatus] = useState<number | null>(
    demoMode && init.conn === "unreachable" ? 502 : demoMode && init.conn === "auth" ? 401 : null
  );
  const [lastHttpFailureKind, setLastHttpFailureKind] = useState<HttpFailureKind | null>(
    demoMode && (init.conn === "unreachable" || init.conn === "auth") ? "http" : null
  );
  const [lastHttpFailureAt, setLastHttpFailureAt] = useState<Date | null>(
    demoMode && (init.conn === "unreachable" || init.conn === "auth") ? DEMO_NOW_CONTROLS : null
  );
  const [lastConnectedAt, setLastConnectedAt] = useState<Date | null>(
    demoMode ? (demoShot || init.conn !== "connected" ? DEMO_LAST_CONNECTED : DEMO_NOW_TIMERS) : null
  );
  const [lastUpdateAt, setLastUpdateAt] = useState<Date | null>(
    demoMode ? (init.conn === "connected" ? (demoShot ? DEMO_NOW_CONTROLS : DEMO_NOW_TIMERS) : DEMO_LAST_CONNECTED) : null
  );
  const [liveAuthRejected, setLiveAuthRejected] = useState(demoMode && init.conn === "auth");
  const [liveServerError, setLiveServerError] = useState(false);
  const [navigatorOnline, setNavigatorOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [notConnectedSince, setNotConnectedSince] = useState<number | null>(
    demoMode && init.conn !== "connected" ? Date.now() - 15_000 : demoMode ? null : Date.now()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [retryAttempts, setRetryAttempts] = useState(
    demoMode && init.conn === "unreachable" ? 3 : 0
  );
  const [nextRetryAt, setNextRetryAt] = useState<Date | null>(
    demoMode && init.conn === "unreachable" ? new Date(Date.now() + 8_000) : null
  );
  const [retrying, setRetrying] = useState(false);

  const [systemStatus, setSystemStatus] = useState<SystemStatusDto>(
    demoMode
      ? init.screen === "updates"
        ? {
            ...DEMO_SYSTEM_STATUS,
            version: init.updatesShot === "result" ? "4.6.0" : "4.5.2",
            serverVersion: init.updatesShot === "result" ? "4.6.0" : "4.5.2",
          }
        : demoShot
          ? { ...DEMO_SYSTEM_STATUS, version: "4.5.1", serverVersion: "4.5.1" }
          : refreshShot
            ? {
                ...DEMO_SYSTEM_STATUS,
                version: "4.6.5",
                serverVersion: "4.6.5",
                cpuTempC: 48,
                activeAlertCount: 1,
                serverStartedUtc: "2026-12-26T21:24:00Z",
                uptimeSeconds: 4 * 86400 + 18 * 3600 + 41 * 60,
                lastSensorReadingUtc: "2026-12-31T22:04:48Z",
                hostMetricsCollectedUtc: "2026-12-31T22:04:50Z",
                devices: (DEMO_SYSTEM_STATUS.devices ?? []).map((device) => ({
                  ...device,
                  lastSeenUtc: "2026-12-31T22:04:50Z",
                })),
              }
            : DEMO_SYSTEM_STATUS
      : { version: "", serverTimeUtc: new Date().toISOString() }
  );
  const [systemTime, setSystemTime] = useState<SystemTimeDto | null>(
    demoMode
      ? refreshShot
        ? { ...DEMO_SYSTEM_TIME, utcNow: DEMO_NOW_REFRESH.toISOString(), localNow: "2026-12-31T16:05:00-06:00" }
        : DEMO_SYSTEM_TIME
      : null
  );
  const [readings, setReadings] = useState<CurrentReadingsDto>(
    demoMode ? (refreshShot ? DEMO_REFRESH_READINGS : DEMO_READINGS) : {}
  );
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetricDto[]>(
    refreshShot ? DEMO_REFRESH_METRICS : []
  );
  const [actuators, setActuators] = useState<ActuatorDto[]>(
    demoMode
      ? demoRelayShot === "pending"
        ? DEMO_PENDING_ACTUATORS
        : demoRelayShot === "timeout"
          ? DEMO_TIMEOUT_ACTUATORS
          : live7dShot
            ? DEMO_LIVE7D_ACTUATORS
            : refreshShot
              ? DEMO_REFRESH_ACTUATORS
              : (demoTimers?.actuators ?? DEMO_ACTUATORS)
      : []
  );
  const [relayCommands, setRelayCommands] = useState<RelayCommandMap>(() => {
    if (!demoMode || !demoRelayShot) return {} as RelayCommandMap;
    const now = Date.now();
    if (demoRelayShot === "pending") {
      return {
        "act-lights": {
          ...startRelayCommand(
            DEMO_PENDING_ACTUATORS[0],
            { action: "on", targetOn: true, targetMode: "manual", durationSeconds: 1800 },
            1,
            now
          ),
        },
        "act-fan": {
          ...startRelayCommand(
            DEMO_PENDING_ACTUATORS[2],
            { action: "off", targetOn: false, targetMode: "manual", durationSeconds: 1800 },
            2,
            now - 4_000
          ),
          slow: true,
        },
      };
    }
    return {
      "act-lights": {
        phase: "failed",
        action: "on",
        targetOn: true,
        targetMode: "manual",
        durationSeconds: 1800,
        lastAction: "on",
        prevOn: false,
        prevMode: "manual",
        commandId: 1,
        failedAt: now,
        error: {
          kind: "confirm_timeout",
          message: "The relay didn't confirm the change. Try again.",
          code: "No confirmation after 8 s",
          at: DEMO_NOW_PENDING,
          canRetry: true,
        },
      },
      "act-fan": {
        phase: "confirmed",
        action: "on",
        confirmedOn: true,
        confirmedAt: now,
        commandId: 2,
      },
    };
  });
  const [relayAnnouncement, setRelayAnnouncement] = useState("");
  const relayCommandsRef = useRef<RelayCommandMap>({});
  const relayTimersRef = useRef<Record<string, number[]>>({});
  const commandSeqRef = useRef(demoRelayShot ? 2 : 0);
  const actuatorsRef = useRef<ActuatorDto[]>([]);
  relayCommandsRef.current = relayCommands;
  actuatorsRef.current = actuators;
  const [timerRules, setTimerRules] = useState<TimerRuleDto[]>(
    demoMode ? (demoTimers?.rules ?? DEMO_TIMER_RULES) : []
  );
  const [timerPreview, setTimerPreview] = useState<TimerPreviewResponse | null>(() => {
    if (!demoMode) return null;
    if (demoTimers) {
      return buildPreviewFromRules(demoTimers.rules, "2026-12-22");
    }
    return DEMO_TIMER_PREVIEW;
  });
  const [timersEpoch, setTimersEpoch] = useState(0);
  const [timerLoadError, setTimerLoadError] = useState<FriendlyError | null>(null);
  const [cameraConfig, setCameraConfig] = useState<CameraConfigDto | null>(
    demoMode ? DEMO_CAMERA_CONFIG : null
  );
  const [stills, setStills] = useState<CameraStillDto[]>(
    demoMode ? DEMO_STILLS : []
  );
  const [alerts, setAlerts] = useState<AlertDto[]>(
    demoMode
      ? live7dShot
        ? DEMO_LIVE7D_ALERTS
        : refreshShot
          ? DEMO_REFRESH_ALERTS
          : demoShot
            ? DEMO_SHOT_ALERTS
            : DEMO_ALERTS
      : []
  );
  const [settings, setSettings] = useState<SettingsMap>(demoMode ? DEMO_SETTINGS : {});
  const [setpoints, setSetpoints] = useState<ProfileSetpointDto[]>(
    demoMode ? DEMO_SETPOINTS : []
  );
  const [calibrations, setCalibrations] = useState<CalibrationRecordDto[]>(
    demoMode ? DEMO_CALIBRATIONS : []
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hubRef = useRef<HydrotronicsSignalRClient | null>(null);
  const hydrateRef = useRef<(() => Promise<void>) | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current != null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(null);
  }, []);

  const showToast = useCallback(
    (message: string) => {
      const text = message.trim();
      if (!text) return;
      if (toastTimerRef.current != null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToastMessage(text);
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToastMessage(null);
      }, 6000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current != null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onOnline = () => setNavigatorOnline(true);
    const onOffline = () => setNavigatorOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const markConnected = useCallback((at = new Date()) => {
    setLastConnectedAt(at);
    setLastUpdateAt(at);
    setNotConnectedSince(null);
    setLiveAuthRejected(false);
    setLiveServerError(false);
    setRetryAttempts(0);
    setNextRetryAt(null);
  }, []);

  const applyHttpOutcome = useCallback((outcome: ApiRequestOutcome) => {
    if (outcome.ok) {
      setLastHttpStatus(null);
      setLastHttpFailureKind(null);
      setLastHttpFailureAt(null);
      setLastUpdateAt(new Date());
      setLastConnectedAt(new Date());
      return;
    }
    setLastHttpStatus(outcome.status);
    setLastHttpFailureKind(outcome.kind);
    setLastHttpFailureAt(new Date());
  }, []);

  // Monotonic server-synced clock anchor
  const clockAnchorRef = useRef<{ serverMs: number; perfMs: number }>({
    serverMs: Date.now(),
    perfMs: performance.now(),
  });
  const demoClock =
    init.screen === "updates"
      ? init.updatesShot === "installing"
        ? DEMO_NOW_UPDATES_INSTALLING
        : init.updatesShot === "result"
          ? DEMO_NOW_UPDATES_RESULT
          : DEMO_NOW_UPDATES_AVAILABLE
      : init.screen === "video"
      ? DEMO_NOW_VIDEO
      : demoRelayShot === "pending"
        ? DEMO_NOW_PENDING
        : demoRelayShot === "timeout"
          ? DEMO_NOW_TIMEOUT
          : demoShot
            ? DEMO_NOW_CONTROLS
            : live7dShot
              ? DEMO_NOW_LIVE7D
              : refreshShot
                ? DEMO_NOW_REFRESH
                : DEMO_NOW_TIMERS;
  const [serverClock, setServerClock] = useState<Date>(demoMode ? demoClock : new Date());

  useEffect(() => {
    if (demoMode) {
      setServerClock(
        screen === "updates"
          ? init.updatesShot === "installing"
            ? DEMO_NOW_UPDATES_INSTALLING
            : init.updatesShot === "result"
              ? DEMO_NOW_UPDATES_RESULT
              : DEMO_NOW_UPDATES_AVAILABLE
          : screen === "video"
            ? DEMO_NOW_VIDEO
            : demoRelayShot === "pending"
              ? DEMO_NOW_PENDING
              : demoRelayShot === "timeout"
                ? DEMO_NOW_TIMEOUT
                : demoShot
                  ? DEMO_NOW_CONTROLS
                  : live7dShot
                    ? DEMO_NOW_LIVE7D
                    : refreshShot
                      ? DEMO_NOW_REFRESH
                      : DEMO_NOW_TIMERS
      );
      return;
    }
    const id = window.setInterval(() => {
      const elapsed = performance.now() - clockAnchorRef.current.perfMs;
      setServerClock(new Date(clockAnchorRef.current.serverMs + elapsed));
    }, 1000);
    return () => window.clearInterval(id);
  }, [demoMode, screen, demoShot, demoRelayShot, refreshShot, live7dShot]);

  const syncClock = (isoUtc: string | undefined) => {
    if (!isoUtc || demoMode) return;
    const ms = Date.parse(isoUtc);
    if (!Number.isNaN(ms)) {
      clockAnchorRef.current = { serverMs: ms, perfMs: performance.now() };
      setServerClock(new Date(ms));
      setLastClockSyncAt(new Date(ms));
    }
  };

  // Load config from Electron preload or the Vite .env-backed browser endpoint
  useEffect(() => {
    if (demoMode) {
      setConfigReady(true);
      return;
    }

    let cancelled = false;
    const applyConfig = (cfg: DesktopConfig) => {
      if (cancelled) return;
      setConfig(cfg);
      setConfigReady(true);
    };

    if (window.hydrotronics?.getAppVersion) {
      void window.hydrotronics.getAppVersion().then((version) => {
        if (!cancelled && version) setDesktopAppVersion(version);
      });
    }

    if (window.hydrotronics?.getConfig) {
      void window.hydrotronics.getConfig().then(applyConfig);
      return () => {
        cancelled = true;
      };
    }

    void fetch("/__hydrotronics/config")
      .then(async (res) => {
        if (!res.ok) throw new Error("config unavailable");
        applyConfig((await res.json()) as DesktopConfig);
      })
      .catch(() => {
        applyConfig({
          apiBaseUrl: "",
          signalrHubUrl: "/hubs/live",
          cameraStreamUrl: "/api/camera/stream",
          displayApiBaseUrl: "",
          displaySignalrHubUrl: "/hubs/live",
          displayCameraStreamUrl: "/api/camera/stream",
          hasApiKey: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [demoMode]);

  const api = useMemo(
    () =>
      new HydrotronicsApiClient({
        baseUrl: config.apiBaseUrl,
        apiKey: config.apiKey,
        onLatencyMs: (ms) => {
          setLatencyMs(ms);
          setLatencyHistory((prev) => [...prev, ms].slice(-8));
        },
        onRequestOutcome: applyHttpOutcome,
      }),
    [config.apiBaseUrl, config.apiKey, applyHttpOutcome]
  );

  const updates = useUpdatesController({
    demoMode,
    demoShot: init.updatesShot,
    api,
    configReady,
  });
  const updatesRef = useRef(updates);
  updatesRef.current = updates;

  const clearRelayTimers = useCallback((actuatorId: string) => {
    const timers = relayTimersRef.current[actuatorId];
    if (!timers) return;
    for (const id of timers) window.clearTimeout(id);
    delete relayTimersRef.current[actuatorId];
  }, []);

  const scheduleRelayTimer = useCallback((actuatorId: string, fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    relayTimersRef.current[actuatorId] = [...(relayTimersRef.current[actuatorId] ?? []), id];
    return id;
  }, []);

  const writeRelayCommand = useCallback((actuatorId: string, next: RelayCommand) => {
    const updated = { ...relayCommandsRef.current, [actuatorId]: next };
    relayCommandsRef.current = updated;
    setRelayCommands(updated);
  }, []);

  const announceForCommand = useCallback((actuator: ActuatorDto | undefined, command: RelayCommand, previous: RelayCommand) => {
    if (!actuator) return;
    if (command.phase === "pending" && previous.phase !== "pending") {
      setRelayAnnouncement(pendingStartAnnouncement(actuator.name, command));
      return;
    }
    if (command.phase === "pending" && command.slow && previous.phase === "pending" && !previous.slow) {
      setRelayAnnouncement(pendingSlowAnnouncement(actuator.name, command));
      return;
    }
    if (command.phase === "confirmed" && previous.phase !== "confirmed") {
      setRelayAnnouncement(pendingConfirmAnnouncement(actuator.name, command));
    }
  }, []);

  const armPendingTimers = useCallback(
    (actuatorId: string, commandId: number) => {
      if (demoRelayShot) return;
      clearRelayTimers(actuatorId);
      scheduleRelayTimer(actuatorId, () => {
        const current = commandFor(relayCommandsRef.current, actuatorId);
        if (!isPendingCommand(current) || current.commandId !== commandId) return;
        const next = markRelaySlow(current, commandId);
        writeRelayCommand(actuatorId, next);
        const actuator = actuatorsRef.current.find((item) => item.id === actuatorId);
        announceForCommand(actuator, next, current);
      }, RELAY_SLOW_MS);
      scheduleRelayTimer(actuatorId, () => {
        void (async () => {
          const current = commandFor(relayCommandsRef.current, actuatorId);
          if (!isPendingCommand(current) || current.commandId !== commandId) return;
          let snapshot = actuatorsRef.current.find((item) => item.id === actuatorId);
          if (!demoMode) {
            try {
              const list = await api.getActuators();
              setActuators(sortActuatorsByRelayIndex(list));
              snapshot = list.find((item) => item.id === actuatorId) ?? snapshot;
            } catch {
              // Keep the last known snapshot for the timeout decision.
            }
          }
          const latest = commandFor(relayCommandsRef.current, actuatorId);
          if (!isPendingCommand(latest) || latest.commandId !== commandId) return;
          const next = applyTimeoutResync(latest, snapshot, Date.now());
          writeRelayCommand(actuatorId, next);
          const actuator = snapshot ?? actuatorsRef.current.find((item) => item.id === actuatorId);
          announceForCommand(actuator, next, latest);
          if (next.phase === "confirmed") {
            scheduleRelayTimer(actuatorId, () => {
              writeRelayCommand(actuatorId, endRelayFlash(commandFor(relayCommandsRef.current, actuatorId), commandId));
            }, RELAY_FLASH_MS);
          }
        })();
      }, RELAY_TIMEOUT_MS);
    },
    [
      announceForCommand,
      api,
      clearRelayTimers,
      demoMode,
      demoRelayShot,
      scheduleRelayTimer,
      writeRelayCommand,
    ]
  );

  const beginRelayCommand = useCallback(
    (actuator: ActuatorDto, request: RelayCommandRequest) => {
      const commandId = ++commandSeqRef.current;
      const previous = commandFor(relayCommandsRef.current, actuator.id);
      const next = startRelayCommand(actuator, request, commandId, Date.now());
      writeRelayCommand(actuator.id, next);
      announceForCommand(actuator, next, previous);
      armPendingTimers(actuator.id, commandId);
      return commandId;
    },
    [announceForCommand, armPendingTimers, writeRelayCommand]
  );

  const markRelayHttpSuccess = useCallback(
    (actuatorId: string, commandId: number) => {
      const current = commandFor(relayCommandsRef.current, actuatorId);
      writeRelayCommand(actuatorId, markHttpSuccessState(current, commandId));
    },
    [writeRelayCommand]
  );

  const observeRelayActuator = useCallback(
    (actuator: ActuatorDto, commandId?: number) => {
      const current = commandFor(relayCommandsRef.current, actuator.id);
      if (commandId != null && current.phase !== "idle" && current.commandId !== commandId) return;
      const next = observeRelayCommand(current, actuator, Date.now());
      if (next === current) return;
      writeRelayCommand(actuator.id, next);
      announceForCommand(actuator, next, current);
      if (next.phase === "pending" && next.oppositeSince != null && current.phase === "pending" && current.oppositeSince == null) {
        scheduleRelayTimer(actuator.id, () => {
          const latest = commandFor(relayCommandsRef.current, actuator.id);
          const live = actuatorsRef.current.find((item) => item.id === actuator.id) ?? actuator;
          const ticked = tickRelayOpposite(latest, live, Date.now());
          if (ticked === latest) return;
          writeRelayCommand(actuator.id, ticked);
          announceForCommand(live, ticked, latest);
          if (ticked.phase !== "pending") clearRelayTimers(actuator.id);
        }, RELAY_OPPOSITE_HOLD_MS);
      }
      if (next.phase === "confirmed") {
        clearRelayTimers(actuator.id);
        scheduleRelayTimer(actuator.id, () => {
          writeRelayCommand(actuator.id, endRelayFlash(commandFor(relayCommandsRef.current, actuator.id), next.commandId));
        }, RELAY_FLASH_MS);
      }
      if (next.phase === "failed") {
        clearRelayTimers(actuator.id);
      }
    },
    [announceForCommand, clearRelayTimers, scheduleRelayTimer, writeRelayCommand]
  );

  const failRelayCommand = useCallback(
    (actuatorId: string, commandId: number, error: FriendlyError) => {
      const current = commandFor(relayCommandsRef.current, actuatorId);
      if (!isPendingCommand(current) || current.commandId !== commandId) return;
      const next = failRelayCommandState(current, error, Date.now());
      writeRelayCommand(actuatorId, next);
      clearRelayTimers(actuatorId);
    },
    [clearRelayTimers, writeRelayCommand]
  );

  const dismissRelayError = useCallback(
    (actuatorId: string) => {
      const current = commandFor(relayCommandsRef.current, actuatorId);
      writeRelayCommand(actuatorId, clearRelayError(current));
    },
    [writeRelayCommand]
  );

  const serverClockRef = useRef(serverClock);
  serverClockRef.current = serverClock;

  const refreshTimers = useCallback(async () => {
    if (demoMode) return;
    try {
      const [rules, preview] = await Promise.all([
        api.getTimerRules(),
        api.getTimerPreview(toIsoDate(serverClockRef.current)),
      ]);
      setTimerRules(rules);
      setTimerPreview(preview);
      setTimersEpoch((n) => n + 1);
      setTimerLoadError(null);
    } catch (error) {
      setTimerLoadError(toFriendlyError(error, new Date(), { timer: true }));
    }
  }, [api, demoMode]);

  const refreshCamera = useCallback(async () => {
    if (demoMode) return;
    try {
      const [cfg, list] = await Promise.all([
        api.getCameraConfig(),
        api.getCameraStills({ limit: 120 }),
      ]);
      setCameraConfig(cfg);
      setStills(list);
    } catch {
      // Handled via connection state
    }
  }, [api, demoMode]);

  const refreshAlerts = useCallback(async () => {
    if (demoMode) return;
    try {
      const list = await api.getAlerts(false);
      setAlerts(list);
    } catch {
      // Ignore
    }
  }, [api, demoMode]);

  const clearTimerLoadError = useCallback(() => setTimerLoadError(null), []);

  // Initial data hydration & live connection (no HTTP polling for readings!)
  useEffect(() => {
    if (demoMode || !configReady) return;

    let cancelled = false;
    const hydrate = async () => {
      try {
        const [
          dashRes,
          statusRes,
          timeRes,
          readingsRes,
          actuatorsRes,
          alertsRes,
          rulesRes,
          previewRes,
          camCfgRes,
          stillsRes,
          settingsRes,
          setpointsRes,
          calRes,
        ] = await Promise.allSettled([
          api.getDashboard(),
          api.getSystemStatus(),
          api.getSystemTime(),
          api.getCurrentReadings(),
          api.getActuators(),
          api.getAlerts(false),
          api.getTimerRules(),
          api.getTimerPreview(toIsoDate(new Date())),
          api.getCameraConfig(),
          api.getCameraStills({ limit: 120 }),
          api.getSettings(),
          api.getProfileSetpoints(),
          api.getCalibrations(),
        ]);

        if (cancelled) return;
        if (dashRes.status === "fulfilled") {
          const dash = dashRes.value;
          setDashboardMetrics(dash.metrics);
          if (dash.serverVersion) {
            setSystemStatus((prev) => ({
              ...prev,
              version: dash.serverVersion ?? prev.version,
              serverVersion: dash.serverVersion ?? prev.serverVersion,
            }));
          }
          if (dash.time) {
            setSystemTime(dash.time);
            syncClock(dash.time.utcNow);
          }
          if (dash.readings.length > 0) {
            setReadings((prev) => applyDashboardMetrics(mergeReadings(prev, dash.readings), dash.metrics));
          } else if (dash.metrics.length > 0) {
            setReadings((prev) => applyDashboardMetrics(prev, dash.metrics));
          }
          if (dash.actuators.length > 0) {
            const list = sortActuatorsByRelayIndex(dash.actuators);
            setActuators(list);
            for (const actuator of list) observeRelayActuator(actuator);
          }
          if (dash.activeAlerts.length > 0) setAlerts(dash.activeAlerts);
        }
        if (statusRes.status === "fulfilled") {
          setSystemStatus((prev) => ({
            ...statusRes.value,
            version: statusRes.value.version || prev.version,
            serverVersion: statusRes.value.serverVersion || prev.serverVersion,
          }));
          syncClock(statusRes.value.serverTimeUtc);
        }
        if (timeRes.status === "fulfilled") {
          setSystemTime(timeRes.value);
          syncClock(timeRes.value.utcNow);
        }
        if (readingsRes.status === "fulfilled") {
          setReadings((prev) => mergeReadings(prev, readingsRes.value));
        }
        if (actuatorsRes.status === "fulfilled") {
          const list = sortActuatorsByRelayIndex(actuatorsRes.value);
          setActuators(list);
          for (const actuator of list) observeRelayActuator(actuator);
        }
        if (alertsRes.status === "fulfilled") setAlerts(alertsRes.value);
        if (rulesRes.status === "fulfilled") {
          setTimerRules(rulesRes.value);
        } else {
          setTimerLoadError(toFriendlyError(rulesRes.reason, new Date(), { timer: true }));
        }
        if (previewRes.status === "fulfilled") {
          setTimerPreview(previewRes.value);
        } else if (rulesRes.status === "fulfilled") {
          setTimerLoadError(toFriendlyError(previewRes.reason, new Date(), { timer: true }));
        }
        if (rulesRes.status === "fulfilled" && previewRes.status === "fulfilled") {
          setTimerLoadError(null);
        }
        if (camCfgRes.status === "fulfilled") setCameraConfig(camCfgRes.value);
        if (stillsRes.status === "fulfilled") setStills(stillsRes.value);
        if (settingsRes.status === "fulfilled") setSettings(settingsRes.value);
        if (setpointsRes.status === "fulfilled") setSetpoints(setpointsRes.value);
        if (calRes.status === "fulfilled") setCalibrations(calRes.value);
      } catch {
        // Live state reflects connectivity
      } finally {
        if (!cancelled) setStartupHydrated(true);
      }
    };

    hydrateRef.current = hydrate;
    void loadCapabilities(api, true);
    void hydrate();

    const hub = new HydrotronicsSignalRClient(config.signalrHubUrl, config.apiKey, {
      onStateChange: (state) => {
        if (cancelled) return;
        setSignalRState(state);
        if (state === "Connected") {
          markConnected();
        } else {
          setNotConnectedSince((prev) => prev ?? Date.now());
        }
      },
      onAuthRejected: () => {
        if (!cancelled) setLiveAuthRejected(true);
      },
      onServerError: () => {
        if (!cancelled) setLiveServerError(true);
      },
      onRetryScheduled: ({ attempts, nextRetryInMs }) => {
        if (cancelled) return;
        setRetryAttempts(attempts);
        setNextRetryAt(new Date(Date.now() + nextRetryInMs));
      },
      onReadingsReceived: (payload) => {
        if (cancelled) return;
        setReadings((prev) => mergeReadings(prev, payload));
        setLastUpdateAt(new Date());
      },
      onActuatorStateChanged: (updated) => {
        if (cancelled) return;
        setActuators((prev) => {
          const idx = prev.findIndex(
            (a) => a.id === updated.id || a.relayIndex === updated.relayIndex
          );
          if (idx === -1) return sortActuatorsByRelayIndex([...prev, updated]);
          const copy = [...prev];
          copy[idx] = updated;
          return sortActuatorsByRelayIndex(copy);
        });
        observeRelayActuator(updated);
        setLastUpdateAt(new Date());
      },
      onAlertRaised: (alert) => {
        if (cancelled) return;
        setAlerts((prev) => {
          const idx = prev.findIndex((item) => item.id === alert.id);
          if (idx === -1) return [alert, ...prev];
          const copy = [...prev];
          copy[idx] = alert;
          return copy;
        });
      },
      onTimersUpdated: () => {
        if (!cancelled) {
          setTimersEpoch((n) => n + 1);
          void refreshTimers();
        }
      },
      onUpdateProgress: (progress) => {
        if (!cancelled) updatesRef.current.onUpdateProgress(progress);
      },
      onUpdateJobCompleted: (event) => {
        if (!cancelled) updatesRef.current.onUpdateJobCompleted(event);
      },
      onUpdatesAvailable: () => {
        if (!cancelled) updatesRef.current.onUpdatesAvailable();
      },
      onReconnected: () => {
        if (!cancelled) {
          void loadCapabilities(api, true);
          void hydrate();
          void updatesRef.current.resyncUpdatesAfterReconnect();
        }
      },
      onCameraStillCaptured: (still) => {
        if (cancelled) return;
        setStills((prev) => {
          if (prev.some((s) => s.id === still.id)) return prev;
          return [...prev, still];
        });
        setCameraConfig((prev) =>
          prev
            ? {
                ...prev,
                lastCapturedAtUtc: still.capturedAtUtc,
                totalStills: prev.totalStills + 1,
              }
            : prev
        );
      },
      onTimeUpdated: (t) => {
        if (cancelled) return;
        setSystemTime(t);
        syncClock(t.utcNow);
      },
      onSystemStatusUpdated: (st) => {
        if (cancelled) return;
        setSystemStatus(st);
        syncClock(st.serverTimeUtc);
      },
    });

    hubRef.current = hub;
    void hub.start().finally(() => {
      if (!cancelled) setLiveAttemptSettled(true);
    });

    return () => {
      cancelled = true;
      hubRef.current = null;
      hydrateRef.current = null;
      void hub.stop();
    };
  }, [demoMode, configReady, api, config.signalrHubUrl, config.apiKey, markConnected, observeRelayActuator]);

  const retryNow = useCallback(async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      if (demoMode) {
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        return;
      }
      if (hubRef.current) {
        await hubRef.current.restart();
      }
      if (hydrateRef.current) {
        await hydrateRef.current();
      } else {
        await api.getSystemStatus();
      }
    } catch {
      // Pill state reflects the result
    } finally {
      setRetrying(false);
    }
  }, [api, demoMode, retrying]);

  const notConnectedForMs =
    signalRState === "Connected" || notConnectedSince == null ? 0 : Math.max(0, nowMs - notConnectedSince);

  const connectionStatus = deriveConnectionStatus({
    liveState: signalRState,
    lastHttpStatus,
    lastHttpFailureKind,
    liveAuthRejected,
    liveServerError,
    navigatorOnline: demoMode && init.conn === "offline" ? false : navigatorOnline,
    notConnectedForMs:
      demoMode && (init.conn === "offline" || init.conn === "unreachable" || init.conn === "auth")
        ? Math.max(notConnectedForMs, 15_000)
        : notConnectedForMs,
  });

  const universalServerVersion = resolveUniversalServerVersion({
    serverVersion: systemStatus.serverVersion,
    statusVersion: systemStatus.version,
    inventory: updates.updateInventory,
    connected: connectionStatus === "connected",
    localVersion: APP_VERSION,
  });

  const bannerVisible = shouldShowConnectionBanner(
    connectionStatus,
    demoMode && (init.conn === "offline" || init.conn === "unreachable" || init.conn === "auth")
      ? 15_000
      : notConnectedForMs
  );
  const controlsPaused = bannerVisible;

  useEffect(() => {
    if (demoRelayShot) return;
    const liveDropped = signalRState === "Disconnected" || signalRState === "Reconnecting";
    if (!bannerVisible && !liveDropped) return;
    const now = Date.now();
    const prev = relayCommandsRef.current;
    let changed = false;
    const next: RelayCommandMap = { ...prev };
    for (const [actuatorId, command] of Object.entries(prev)) {
      if (command.phase !== "pending") continue;
      next[actuatorId] = loseRelayConnection(command, now);
      clearRelayTimers(actuatorId);
      changed = true;
    }
    if (!changed) return;
    relayCommandsRef.current = next;
    setRelayCommands(next);
  }, [bannerVisible, clearRelayTimers, demoRelayShot, signalRState]);

  useEffect(() => {
    return () => {
      for (const actuatorId of Object.keys(relayTimersRef.current)) {
        clearRelayTimers(actuatorId);
      }
    };
  }, [clearRelayTimers]);

  const activeUnackCount = useMemo(
    () => alerts.filter((a) => !a.acknowledgedAtUtc && !a.clearedAtUtc).length,
    [alerts]
  );

  const serverTimeZone = resolveServerTimeZone(systemTime, systemStatus);
  const value = useMemo<AppContextValue>(
    () => ({
      demoMode,
      screen,
      setScreen,
      videoSubTab,
      setVideoSubTab,
      selectedStillId,
      setSelectedStillId,
      config,
      configReady,
      startupHydrated,
      liveAttemptSettled,
      api,
      signalRState,
      liveState: signalRState,
      latencyMs,
      latencyHistory,
      lastClockSyncAt,
      serverTimeZone,
      systemStatus,
      systemTime,
      readings,
      dashboardMetrics,
      actuators,
      setActuators,
      timerRules,
      setTimerRules,
      timerPreview,
      setTimerPreview,
      timerLoadError,
      clearTimerLoadError,
      cameraConfig,
      stills,
      setStills,
      alerts,
      setAlerts,
      settings,
      setSettings,
      setpoints,
      setSetpoints,
      calibrations,
      activeUnackCount,
      refreshTimers,
      refreshCamera,
      refreshAlerts,
      toastMessage,
      showToast,
      dismissToast,
      connectionStatus,
      bannerVisible,
      controlsPaused,
      lastHttpStatus,
      lastHttpFailureKind,
      lastHttpFailureAt,
      lastConnectedAt,
      lastUpdateAt,
      retryAttempts,
      nextRetryAt,
      retrying,
      retryNow,
      demoConnection: init.conn,
      demoPopoverOpen: init.popover,
      demoDetailsOpen: init.details,
      timersShot: init.timersShot,
      timersEpoch,
      demoRelayShot,
      relayCommands,
      relayAnnouncement,
      beginRelayCommand,
      markRelayHttpSuccess,
      observeRelayActuator,
      failRelayCommand,
      dismissRelayError,
      updatesUnavailable: updates.updatesUnavailable,
      updateInventory: updates.updateInventory,
      updateJob: updates.updateJob,
      updateSettings: updates.updateSettings,
      updateChecking: updates.updateChecking,
      updateSettingsSaved: updates.updateSettingsSaved,
      updateSettingsError: updates.updateSettingsError,
      desktopUpdate: updates.desktopUpdate,
      availableUpdateCount: updates.availableUpdateCount,
      universalServerVersion,
      desktopAppVersion,
      relayUpdating: updates.relayUpdating,
      focusUpdateTarget: updates.focusUpdateTarget ?? init.focusTarget,
      setFocusUpdateTarget: updates.setFocusUpdateTarget,
      demoUpdatesShot: init.updatesShot,
      checkForUpdates: updates.checkForUpdates,
      startUpdates: updates.startUpdates,
      cancelUpdates: updates.cancelUpdates,
      retryUpdate: updates.retryUpdate,
      skipUpdate: updates.skipUpdate,
      saveUpdateSettings: updates.saveUpdateSettings,
      restartDesktopApp: updates.restartDesktopApp,
      laterDesktopApp: updates.laterDesktopApp,
      installAnyway: updates.installAnyway,
    }),
    [
      demoMode,
      screen,
      videoSubTab,
      selectedStillId,
      config,
      configReady,
      startupHydrated,
      liveAttemptSettled,
      api,
      signalRState,
      latencyMs,
      latencyHistory,
      lastClockSyncAt,
      serverTimeZone,
      systemStatus,
      systemTime,
      readings,
      dashboardMetrics,
      actuators,
      timerRules,
      timerPreview,
      timerLoadError,
      clearTimerLoadError,
      cameraConfig,
      stills,
      alerts,
      settings,
      setpoints,
      calibrations,
      activeUnackCount,
      refreshTimers,
      refreshCamera,
      refreshAlerts,
      toastMessage,
      showToast,
      dismissToast,
      connectionStatus,
      bannerVisible,
      controlsPaused,
      lastHttpStatus,
      lastHttpFailureKind,
      lastHttpFailureAt,
      lastConnectedAt,
      lastUpdateAt,
      retryAttempts,
      nextRetryAt,
      retrying,
      retryNow,
      init.conn,
      init.popover,
      init.details,
      init.timersShot,
      init.focusTarget,
      init.updatesShot,
      timersEpoch,
      demoRelayShot,
      relayCommands,
      relayAnnouncement,
      beginRelayCommand,
      markRelayHttpSuccess,
      observeRelayActuator,
      failRelayCommand,
      dismissRelayError,
      updates,
      universalServerVersion,
      desktopAppVersion,
    ]
  );

  peekedClock = serverClock;
  const clockValue = useMemo<ClockContextValue>(() => ({ serverClock, nowMs }), [serverClock, nowMs]);

  return (
    <ClockContext.Provider value={clockValue}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </ClockContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function useClock(): ClockContextValue {
  const ctx = useContext(ClockContext);
  if (!ctx) throw new Error("useClock must be used inside AppProvider");
  return ctx;
}
