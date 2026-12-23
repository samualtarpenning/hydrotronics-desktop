import React from "react";
import { AppProvider, useApp } from "./context/AppContext";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { HomeScreen } from "./screens/HomeScreen";
import { TrendsScreen } from "./screens/TrendsScreen";
import { ControlsScreen } from "./screens/ControlsScreen";
import { TimersScreen } from "./screens/TimersScreen";
import { VideoScreen } from "./screens/VideoScreen";
import { AlarmsScreen } from "./screens/AlarmsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SystemScreen } from "./screens/SystemScreen";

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

export const App: React.FC = () => {
  return (
    <AppProvider>
      <div className="app-shell">
        <Sidebar />
        <div className="main-col">
          <Header />
          <main className="main-content">
            <ActiveScreen />
          </main>
        </div>
        <AppToast />
      </div>
    </AppProvider>
  );
};

export default App;
