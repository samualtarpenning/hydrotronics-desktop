import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { toFriendlyError } from "../utils/friendlyError";
import { BusyButton } from "../components/loaders/BusyButton";

type SettingsTab =
  | "general"
  | "camera"
  | "airQuality"
  | "timers"
  | "network"
  | "systemTime"
  | "profiles"
  | "calibration";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "camera", label: "Camera" },
  { id: "airQuality", label: "Air Quality" },
  { id: "timers", label: "Timers" },
  { id: "network", label: "Network" },
  { id: "systemTime", label: "System Time" },
  { id: "profiles", label: "Profiles" },
  { id: "calibration", label: "Calibration" },
];

export const SettingsScreen: React.FC = () => {
  const { demoMode, api, settings, setSettings, systemTime, setpoints, setSetpoints, calibrations } =
    useApp();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [ntpEnabled, setNtpEnabled] = useState<boolean>(systemTime?.ntpEnabled ?? true);
  const [timezone, setTimezone] = useState<string>(systemTime?.timezone ?? "America/Chicago");
  const [manualUtc, setManualUtc] = useState<string>(systemTime?.utcNow ?? "");

  const saveSection = async (section: string) => {
    setSavedNotice(null);
    setSaveError(null);
    setSaving(true);
    setSaved(false);
    const payload = settings[section] ?? {};
    try {
      if (!demoMode) {
        await api.updateSettingsSection(section, payload);
      }
      setSavedNotice(`Saved ${section} settings`);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (error) {
      setSaveError(toFriendlyError(error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateField = (section: string, key: string, value: unknown) => {
    setSettings((prev) => ({
      ...prev,
      [section]: {
        ...(prev[section] ?? {}),
        [key]: value,
      },
    }));
    setSavedNotice(null);
  };

  const saveSystemTime = async () => {
    setSavedNotice(null);
    setSaveError(null);
    try {
      if (!demoMode) {
        await api.updateSystemTime({
          ntpEnabled,
          timezone,
          ...(ntpEnabled ? {} : { utcNow: manualUtc }),
        });
      }
      setSavedNotice("Saved system time configuration");
    } catch (error) {
      setSaveError(toFriendlyError(error).message);
    }
  };

  const isJsonSection = ["general", "camera", "airQuality", "timers", "network"].includes(activeTab);
  const sectionData = settings[activeTab] ?? {};

  return (
    <div style={{ display: "flex", gap: 16, height: "100%" }}>
      {/* Settings Section Menu */}
      <aside className="card" style={{ width: 210, minWidth: 210, padding: 10, display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setActiveTab(t.id);
              setSavedNotice(null);
            }}
            style={{
              height: 40,
              padding: "0 12px",
              borderRadius: 9,
              textAlign: "left",
              fontSize: 14,
              fontWeight: activeTab === t.id ? 600 : 500,
              color: activeTab === t.id ? "#F5F7FA" : "#9BA6B5",
              background: activeTab === t.id ? "#0F2340" : "transparent",
              border: activeTab === t.id ? "1px solid #0A84FF" : "1px solid transparent",
            }}
          >
            {t.label}
          </button>
        ))}
      </aside>

      {/* Active Settings Pane */}
      <section className="card" style={{ flex: 1, padding: 20, overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600 }}>
            {TABS.find((t) => t.id === activeTab)?.label}
          </h2>
          {savedNotice && <span className="ok" style={{ fontSize: 13, fontWeight: 600 }}>✓ {savedNotice}</span>}
          {saveError && <span className="danger" style={{ fontSize: 13, fontWeight: 600 }}>{saveError}</span>}
        </div>

        {isJsonSection && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 540 }}>
            {Object.entries(sectionData).map(([k, v]) => {
              const isSecret = /key|password|token|secret/i.test(k);
              return (
                <div key={k} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label className="sec" style={{ fontSize: 13, fontWeight: 500 }}>
                    {k === "cloudflareHostname" ? "Server hostname" : k === "tentName" ? "gardenName" : k}
                  </label>
                  {typeof v === "boolean" ? (
                    <button
                      type="button"
                      className={`toggle-switch ${v ? "on" : "off"}`}
                      onClick={() => updateField(activeTab, k, !v)}
                    >
                      <span className="thumb" />
                    </button>
                  ) : (
                    <input
                      type={isSecret ? "password" : "text"}
                      readOnly={isSecret}
                      value={isSecret ? "••••••••" : String(v ?? "")}
                      placeholder={isSecret ? "Saved" : ""}
                      onChange={(e) => {
                        if (isSecret) return;
                        const parsed = typeof v === "number" ? Number(e.target.value) : e.target.value;
                        updateField(activeTab, k, parsed);
                      }}
                      className="well"
                      style={{ height: 40, padding: "0 12px", fontSize: 14, color: "#F5F7FA", outline: "none" }}
                    />
                  )}
                </div>
              );
            })}

            {activeTab === "network" && (
              <div className="ter" style={{ fontSize: 12 }}>
                Desktop connection settings and the API key are loaded from your local <code>.env</code> file and are never displayed in plain text.
              </div>
            )}

            <div style={{ marginTop: 8 }}>
              <BusyButton
                type="button"
                className="primary"
                style={{ height: 40, padding: "0 20px", fontSize: 14 }}
                busy={saving}
                busyLabel="Saving…"
                saved={saved}
                savedLabel="Saved"
                onClick={() => void saveSection(activeTab)}
              >
                Save {TABS.find((t) => t.id === activeTab)?.label}
              </BusyButton>
            </div>
          </div>
        )}

        {activeTab === "systemTime" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 480 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Automatic NTP time sync</div>
                <div className="ter" style={{ fontSize: 12 }}>
                  Keeps server and kiosk clocks synchronized automatically
                </div>
              </div>
              <button
                type="button"
                className={`toggle-switch ${ntpEnabled ? "on" : "off"}`}
                onClick={() => setNtpEnabled((n) => !n)}
              >
                <span className="thumb" />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label className="sec" style={{ fontSize: 13 }}>Timezone</label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="well"
                style={{ height: 40, padding: "0 12px", fontSize: 14 }}
              />
            </div>

            {!ntpEnabled && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label className="sec" style={{ fontSize: 13 }}>Manual UTC timestamp (ISO-8601)</label>
                <input
                  type="text"
                  value={manualUtc}
                  onChange={(e) => setManualUtc(e.target.value)}
                  className="well num"
                  style={{ height: 40, padding: "0 12px", fontSize: 14 }}
                />
              </div>
            )}

            <div>
              <button
                type="button"
                className="primary"
                style={{ height: 40, padding: "0 20px", fontSize: 14 }}
                onClick={() => void saveSystemTime()}
              >
                Apply system time
              </button>
            </div>
          </div>
        )}

        {activeTab === "profiles" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {setpoints.map((sp) => (
              <div
                key={sp.id}
                className="well"
                style={{ padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {sp.label}{" "}
                    {!sp.active && (
                      <span className="badge auto" style={{ marginLeft: 8 }}>Not installed</span>
                    )}
                  </div>
                  <div className="ter num" style={{ fontSize: 12, marginTop: 3 }}>
                    Target {sp.target ?? "—"} {sp.unit} · Range {sp.rangeLow ?? "—"}–{sp.rangeHigh ?? "—"} {sp.unit}
                    {sp.basis ? ` · ${sp.basis}` : ""}
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  disabled={!sp.active}
                  value={sp.target ?? ""}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSetpoints((prev) =>
                      prev.map((p) => (p.id === sp.id ? { ...p, target: val } : p))
                    );
                  }}
                  className="well num"
                  style={{ width: 90, height: 34, padding: "0 10px", textAlign: "right" }}
                />
              </div>
            ))}
          </div>
        )}

        {activeTab === "calibration" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {calibrations.map((c) => (
              <div
                key={c.id}
                className="well"
                style={{ padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{c.sensor}</div>
                  <div className="ter" style={{ fontSize: 12, marginTop: 3 }}>{c.notes}</div>
                </div>
                <span
                  className={`badge ${
                    c.status === "ok" ? "ok" : c.status === "due" || c.status === "overdue" ? "warn" : "auto"
                  }`}
                >
                  {c.status.replace("_", " ").toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
