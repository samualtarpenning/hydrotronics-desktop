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
import { HydrotronicsApiClient } from "../services/apiClient";
import { HydrotronicsSignalRClient } from "../services/signalrClient";
import {
  DEMO_ACTUATORS,
  DEMO_ALERTS,
  DEMO_CALIBRATIONS,
  DEMO_CAMERA_CONFIG,
  DEMO_LATENCY_HISTORY,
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
} from "../utils/demoData";
import { toIsoDate } from "../utils/format";
import { applyDashboardMetrics, mergeReadings } from "../utils/readingsNormalize";
import { sortActuatorsByRelayIndex } from "../utils/actuators";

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
}

const AppContext = createContext<AppContextValue | null>(null);

function parseInitialParams(): {
  demo: boolean;
  screen: ScreenId;
  videoSubTab: "live" | "timelapse";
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
  return { demo, screen, videoSubTab };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const init = useMemo(parseInitialParams, []);
  const demoMode = init.demo;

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
    demoMode ? "Connected" : "Connecting"
  );
  const [latencyMs, setLatencyMs] = useState<number>(84);
  const [latencyHistory, setLatencyHistory] = useState<number[]>(
    demoMode ? DEMO_LATENCY_HISTORY : []
  );
  const [lastClockSyncAt, setLastClockSyncAt] = useState<Date | null>(
    demoMode ? DEMO_NOW_TIMERS : null
  );

  const [systemStatus, setSystemStatus] = useState<SystemStatusDto>(
    demoMode
      ? DEMO_SYSTEM_STATUS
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
    demoMode ? DEMO_ACTUATORS : []
  );
  const [timerRules, setTimerRules] = useState<TimerRuleDto[]>(
    demoMode ? DEMO_TIMER_RULES : []
  );
  const [timerPreview, setTimerPreview] = useState<TimerPreviewResponse | null>(
    demoMode ? DEMO_TIMER_PREVIEW : null
  );
  const [cameraConfig, setCameraConfig] = useState<CameraConfigDto | null>(
    demoMode ? DEMO_CAMERA_CONFIG : null
  );
  const [stills, setStills] = useState<CameraStillDto[]>(
    demoMode ? DEMO_STILLS : []
  );
  const [alerts, setAlerts] = useState<AlertDto[]>(demoMode ? DEMO_ALERTS : []);
  const [settings, setSettings] = useState<SettingsMap>(demoMode ? DEMO_SETTINGS : {});
  const [setpoints, setSetpoints] = useState<ProfileSetpointDto[]>(
    demoMode ? DEMO_SETPOINTS : []
  );
  const [calibrations, setCalibrations] = useState<CalibrationRecordDto[]>(
    demoMode ? DEMO_CALIBRATIONS : []
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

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

  // Monotonic server-synced clock anchor
  const clockAnchorRef = useRef<{ serverMs: number; perfMs: number }>({
    serverMs: Date.now(),
    perfMs: performance.now(),
  });
  const [serverClock, setServerClock] = useState<Date>(
    demoMode
      ? init.screen === "video"
        ? DEMO_NOW_VIDEO
        : DEMO_NOW_TIMERS
      : new Date()
  );

  useEffect(() => {
    if (demoMode) {
      setServerClock(screen === "video" ? DEMO_NOW_VIDEO : DEMO_NOW_TIMERS);
      return;
    }
    const id = window.setInterval(() => {
      const elapsed = performance.now() - clockAnchorRef.current.perfMs;
      setServerClock(new Date(clockAnchorRef.current.serverMs + elapsed));
    }, 1000);
    return () => window.clearInterval(id);
  }, [demoMode, screen]);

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
      }),
    [config.apiBaseUrl, config.apiKey]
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

  // Initial data hydration & SignalR connection (no HTTP polling for readings!)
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
        // SignalR state reflects connectivity
      }
    };

    void hydrate();

    const hub = new HydrotronicsSignalRClient(config.signalrHubUrl, config.apiKey, {
      onStateChange: (state) => {
        if (!cancelled) setSignalRState(state);
      },
      onReadingsReceived: (payload) => {
        if (!cancelled) setReadings((prev) => mergeReadings(prev, payload));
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
        if (!cancelled) void refreshTimers();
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

    void hub.start();

    return () => {
      cancelled = true;
      void hub.stop();
    };
  }, [demoMode, configReady, api, config.signalrHubUrl, config.apiKey]);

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
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
