import React, { useState } from "react";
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
import { useUiScale } from "./hooks/useUiScale";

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
  useUiScale();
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

export const App: React.FC = () => {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
};

export default App;
