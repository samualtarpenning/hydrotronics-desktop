import React, { useEffect, useMemo, useState } from "react";
import { AppProvider, useApp } from "./context/AppContext";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { HomeScreen } from "./screens/HomeScreen";
import { TrendsScreen } from "./screens/TrendsScreen";
import { ReportsScreen } from "./reports/ReportsScreen";
import { ControlsScreen } from "./screens/ControlsScreen";
import { TimersScreen } from "./screens/TimersScreen";
import { VideoScreen } from "./screens/VideoScreen";
import { AlarmsScreen } from "./screens/AlarmsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SystemScreen } from "./screens/SystemScreen";
import { UpdatesScreen } from "./screens/UpdatesScreen";
import { ConnectionBanner } from "./components/ConnectionBanner";
import { ConnectionAnnouncer } from "./components/ConnectionAnnouncer";
import { HydroSplash } from "./components/loaders/HydroSplash";
import { useUiScale } from "./hooks/useUiScale";
import {
  SPLASH_FADE_MS,
  connectionAttemptResolved,
  splashCanDismiss,
  splashConnectionFailed,
} from "./utils/splash";

const ActiveScreen: React.FC = () => {
  const { screen, configReady, demoMode } = useApp();
  if (!demoMode && !configReady) {
    return null;
  }
  switch (screen) {
    case "home":
      return <HomeScreen />;
    case "trends":
      return <TrendsScreen />;
    case "reports":
      return <ReportsScreen />;
    case "controls":
      return <ControlsScreen />;
    case "timers":
      return <TimersScreen />;
    case "video":
      return <VideoScreen />;
    case "alarms":
      return <AlarmsScreen />;
    case "settings":
      return <SettingsScreen />;
    case "updates":
      return <UpdatesScreen />;
    case "system":
      return <SystemScreen />;
  }
};

const AppToast: React.FC = () => {
  const { toastMessage, dismissToast } = useApp();
  if (!toastMessage) return null;
  return (
    <div className="app-toast" role="alert">
      <div className="app-toast-copy">{toastMessage}</div>
      <button type="button" className="app-toast-dismiss" onClick={dismissToast}>
        Dismiss
      </button>
    </div>
  );
};

const AppShell: React.FC = () => {
  const [, setDetailsTick] = useState(0);
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-col">
        <Header />
        <ConnectionBanner
          onOpenDetails={() => {
            const pill = document.querySelector<HTMLButtonElement>(".conn-pill");
            pill?.click();
            window.setTimeout(() => {
              const details = document.querySelector<HTMLButtonElement>(".conn-details-toggle");
              details?.click();
              setDetailsTick((n) => n + 1);
            }, 0);
          }}
        />
        <main className="main-content">
          <ActiveScreen />
        </main>
      </div>
      <AppToast />
      <ConnectionAnnouncer />
    </div>
  );
};

const RootView: React.FC = () => {
  useUiScale();
  const {
    demoMode,
    configReady,
    liveAttemptSettled,
    signalRState,
    connectionStatus,
    desktopAppVersion,
    retryNow,
    retrying,
  } = useApp();
  const startedAt = useMemo(() => Date.now(), []);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  const resolved = connectionAttemptResolved({
    demoMode,
    configReady,
    liveAttemptSettled,
    liveState: signalRState,
  });
  const connected = connectionStatus === "connected" || signalRState === "Connected";
  const failed = resolved && splashConnectionFailed(connectionStatus, signalRState);

  useEffect(() => {
    if (phase === "gone") return;
    const id = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 50);
    return () => window.clearInterval(id);
  }, [phase, startedAt]);

  useEffect(() => {
    if (phase !== "show") return;
    if (
      splashCanDismiss({
        rendererReady: true,
        connectionResolved: resolved,
        connected,
        elapsedMs,
      })
    ) {
      setPhase("fade");
    }
  }, [phase, resolved, connected, elapsedMs]);

  useEffect(() => {
    if (phase !== "fade") return;
    const id = window.setTimeout(() => setPhase("gone"), SPLASH_FADE_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  const status = !configReady
    ? "Starting system"
    : connected
      ? "Loading sensors"
      : "Connecting to garden controller";

  return (
    <>
      {phase !== "gone" && (
        <HydroSplash
          version={desktopAppVersion}
          status={status}
          failed={failed}
          connectionStatus={connectionStatus}
          retrying={retrying}
          fading={phase === "fade"}
          onRetry={() => {
            void retryNow();
          }}
        />
      )}
      <div className={phase === "show" ? "app-under-splash" : undefined}>
        <AppShell />
      </div>
    </>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <RootView />
    </AppProvider>
  );
};

export default App;
