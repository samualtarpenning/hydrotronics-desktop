import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
} from "../types/api";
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
  DEMO_NOW_TIMERS,
  DEMO_NOW_VIDEO,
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
import { toIsoDate } from "../utils/format";
import { applyDashboardMetrics, mergeReadings } from "../utils/readingsNormalize";
import { sortActuatorsByRelayIndex } from "../utils/actuators";
import {
  ConnectionStatus,
  deriveConnectionStatus,
  HttpFailureKind,
  shouldShowConnectionBanner,
} from "../utils/connectionStatus";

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
  api: HydrotronicsApiClient;
  signalRState: SignalRState;
  liveState: SignalRState;
  latencyMs: number;
  latencyHistory: number[];
  lastClockSyncAt: Date | null;
  serverClock: Date;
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
}

const AppContext = createContext<AppContextValue | null>(null);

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
} {
  const params = new URLSearchParams(window.location.search);
  const demo = params.get("demo") === "1";
  const rawScreen = params.get("screen") as ScreenId | null;
  const validScreens: ScreenId[] = [
    "home",
    "trends",
    "controls",
    "timers",
    "video",
    "alarms",
    "settings",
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
    rawShot === "empty" || rawShot === "preview" || rawShot === "editor" || rawShot === "week"
      ? rawShot
      : demo && screen === "timers"
        ? "empty"
        : null;
  return {
    demo,
    screen,
    videoSubTab,
    conn,
    popover: params.get("popover") === "1",
    details: params.get("details") === "1",
    timersShot,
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

  const [signalRState, setSignalRState] = useState<SignalRState>(
    demoMode ? demoLiveState(init.conn) : "Connecting"
  );
  const [latencyMs, setLatencyMs] = useState<number>(demoShot ? 50 : 84);
  const [latencyHistory, setLatencyHistory] = useState<number[]>(
    demoMode ? (demoShot ? [42, 48, 51, 47, 53, 49, 50, 50] : DEMO_LATENCY_HISTORY) : []
  );
  const [lastClockSyncAt, setLastClockSyncAt] = useState<Date | null>(
    demoMode ? (demoShot ? DEMO_NOW_CONTROLS : DEMO_NOW_TIMERS) : null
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
      ? demoShot
        ? { ...DEMO_SYSTEM_STATUS, version: "4.5.1", serverVersion: "4.5.1" }
        : DEMO_SYSTEM_STATUS
      : { version: "", serverTimeUtc: new Date().toISOString() }
  );
  const [systemTime, setSystemTime] = useState<SystemTimeDto | null>(
    demoMode ? DEMO_SYSTEM_TIME : null
  );
  const [readings, setReadings] = useState<CurrentReadingsDto>(
    demoMode ? DEMO_READINGS : {}
  );
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetricDto[]>([]);
  const [actuators, setActuators] = useState<ActuatorDto[]>(
    demoMode ? (demoTimers?.actuators ?? DEMO_ACTUATORS) : []
  );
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
  const [cameraConfig, setCameraConfig] = useState<CameraConfigDto | null>(
    demoMode ? DEMO_CAMERA_CONFIG : null
  );
  const [stills, setStills] = useState<CameraStillDto[]>(
    demoMode ? DEMO_STILLS : []
  );
  const [alerts, setAlerts] = useState<AlertDto[]>(
    demoMode ? (demoShot ? DEMO_SHOT_ALERTS : DEMO_ALERTS) : []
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
    init.screen === "video" ? DEMO_NOW_VIDEO : demoShot ? DEMO_NOW_CONTROLS : DEMO_NOW_TIMERS;
  const [serverClock, setServerClock] = useState<Date>(demoMode ? demoClock : new Date());

  useEffect(() => {
    if (demoMode) {
      setServerClock(screen === "video" ? DEMO_NOW_VIDEO : demoShot ? DEMO_NOW_CONTROLS : DEMO_NOW_TIMERS);
      return;
    }
    const id = window.setInterval(() => {
      const elapsed = performance.now() - clockAnchorRef.current.perfMs;
      setServerClock(new Date(clockAnchorRef.current.serverMs + elapsed));
    }, 1000);
    return () => window.clearInterval(id);
  }, [demoMode, screen, demoShot]);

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

  const refreshTimers = async () => {
    if (demoMode) return;
    try {
      const [rules, preview] = await Promise.all([
        api.getTimerRules(),
        api.getTimerPreview(toIsoDate(serverClock)),
      ]);
      setTimerRules(rules);
      setTimerPreview(preview);
      setTimersEpoch((n) => n + 1);
    } catch {
      // Handled via connection state
    }
  };

  const refreshCamera = async () => {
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
  };

  const refreshAlerts = async () => {
    if (demoMode) return;
    try {
      const list = await api.getAlerts(false);
      setAlerts(list);
    } catch {
      // Ignore
    }
  };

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
          if (dash.actuators.length > 0) setActuators(sortActuatorsByRelayIndex(dash.actuators));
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
        if (actuatorsRes.status === "fulfilled") setActuators(sortActuatorsByRelayIndex(actuatorsRes.value));
        if (alertsRes.status === "fulfilled") setAlerts(alertsRes.value);
        if (rulesRes.status === "fulfilled") setTimerRules(rulesRes.value);
        if (previewRes.status === "fulfilled") setTimerPreview(previewRes.value);
        if (camCfgRes.status === "fulfilled") setCameraConfig(camCfgRes.value);
        if (stillsRes.status === "fulfilled") setStills(stillsRes.value);
        if (settingsRes.status === "fulfilled") setSettings(settingsRes.value);
        if (setpointsRes.status === "fulfilled") setSetpoints(setpointsRes.value);
        if (calRes.status === "fulfilled") setCalibrations(calRes.value);
      } catch {
        // Live state reflects connectivity
      }
    };

    hydrateRef.current = hydrate;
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
      onReconnected: () => {
        if (!cancelled) void hydrate();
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
    void hub.start();

    return () => {
      cancelled = true;
      hubRef.current = null;
      hydrateRef.current = null;
      void hub.stop();
    };
  }, [demoMode, configReady, api, config.signalrHubUrl, config.apiKey, markConnected]);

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

  const bannerVisible = shouldShowConnectionBanner(
    connectionStatus,
    demoMode && (init.conn === "offline" || init.conn === "unreachable" || init.conn === "auth")
      ? 15_000
      : notConnectedForMs
  );
  const controlsPaused = bannerVisible;

  const activeUnackCount = useMemo(
    () => alerts.filter((a) => !a.acknowledgedAtUtc && !a.clearedAtUtc).length,
    [alerts]
  );

  const value: AppContextValue = {
    demoMode,
    screen,
    setScreen,
    videoSubTab,
    setVideoSubTab,
    selectedStillId,
    setSelectedStillId,
    config,
    configReady,
    api,
    signalRState,
    liveState: signalRState,
    latencyMs,
    latencyHistory,
    lastClockSyncAt,
    serverClock,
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
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
