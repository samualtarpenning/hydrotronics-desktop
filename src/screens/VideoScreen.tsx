import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import { CameraStillDto } from "../types/api";
import {
  formatBytes,
  formatClock,
  formatDayGroupLabel,
  formatShortDate,
  formatTempF,
} from "../utils/format";
import { toFriendlyError } from "../utils/friendlyError";
import {
  CameraIcon,
  DownloadIcon,
  ExpandIcon,
  MoonIcon,
  NextFrameIcon,
  PauseIcon,
  PlayIcon,
  PrevFrameIcon,
  SignalBarsIcon,
  SunIcon,
} from "../components/Icons";

type DateRange = "7d" | "14d" | "30d" | "All";
type SlotFilter = "All" | "morning" | "evening";
type SpeedMult = 1 | 2 | 4 | 8;

export const VideoScreen: React.FC = () => {
  const {
    demoMode,
    api,
    config,
    signalRState,
    latencyMs,
    serverTimeZone,
    readings,
    actuators,
    cameraConfig,
    stills,
    setStills,
    videoSubTab,
    setVideoSubTab,
    selectedStillId,
    setSelectedStillId,
  } = useApp();
  const { serverClock } = useClock();

  const [fullscreen, setFullscreen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // Time-lapse controls
  const [dateRange, setDateRange] = useState<DateRange>("14d");
  const [slotFilter, setSlotFilter] = useState<SlotFilter>("All");
  const [playing, setPlaying] = useState<boolean>(demoMode); // Show Pause icon in demo render matching mockup
  const [speed, setSpeed] = useState<SpeedMult>(1);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const lightsActuator = actuators.find((a) => a.kind === "lights" || a.kind === "light");

  // Filtered stills for Time-lapse
  const filteredStills = useMemo(() => {
    const sorted = [...stills].sort(
      (a, b) => Date.parse(a.capturedAtUtc) - Date.parse(b.capturedAtUtc)
    );
    const nowMs = serverClock.getTime();
    const daysLimit =
      dateRange === "7d" ? 7 : dateRange === "14d" ? 14 : dateRange === "30d" ? 30 : null;

    return sorted.filter((s) => {
      if (slotFilter !== "All" && s.slot !== slotFilter) return false;
      if (daysLimit !== null) {
        const ageDays = (nowMs - Date.parse(s.capturedAtUtc)) / 86_400_000;
        if (ageDays > daysLimit + 0.6) return false;
      }
      return true;
    });
  }, [stills, dateRange, slotFilter, serverClock]);

  const playableStills = useMemo(
    () => filteredStills.filter((s) => !s.missed),
    [filteredStills]
  );

  const currentIdx = useMemo(() => {
    if (filteredStills.length === 0) return -1;
    if (selectedStillId) {
      const found = filteredStills.findIndex((s) => s.id === selectedStillId);
      if (found !== -1) return found;
    }
    return filteredStills.length - 1;
  }, [filteredStills, selectedStillId]);

  const currentFrame = currentIdx >= 0 ? filteredStills[currentIdx] : null;
  const missedCount = useMemo(
    () => filteredStills.filter((s) => s.missed).length,
    [filteredStills]
  );

  // Recent stills grouped by day (newest first) for Live Video right rail
  const groupedRecentStills = useMemo(() => {
    const newestFirst = [...stills]
      .filter((s) => !s.missed)
      .sort((a, b) => Date.parse(b.capturedAtUtc) - Date.parse(a.capturedAtUtc))
      .slice(0, 12);

    const groups: { label: string; items: CameraStillDto[] }[] = [];
    for (const s of newestFirst) {
      const d = new Date(s.capturedAtUtc);
      const lbl = formatDayGroupLabel(d, serverClock);
      const existing = groups.find((g) => g.label === lbl);
      if (existing) existing.items.push(s);
      else groups.push({ label: lbl, items: [s] });
    }
    return groups;
  }, [stills, serverClock]);

  // Playback timer (skip in demo mode so static render stays on Frame 16)
  useEffect(() => {
    if (demoMode || !playing || videoSubTab !== "timelapse" || playableStills.length <= 1) {
      return;
    }
    const fps = speed * 2;
    const id = window.setInterval(() => {
      const nextIdx = filteredStills.findIndex(
        (s, idx) => idx > currentIdx && !s.missed
      );
      if (nextIdx === -1) {
        setPlaying(false);
      } else {
        setSelectedStillId(filteredStills[nextIdx].id);
      }
    }, Math.round(1000 / fps));
    return () => window.clearInterval(id);
  }, [demoMode, playing, videoSubTab, speed, currentIdx, filteredStills, playableStills.length]);

  // Keyboard shortcuts for Time-lapse & Fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fullscreen) {
        setFullscreen(false);
        return;
      }
      if (videoSubTab !== "timelapse") return;
      if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepFrame(1);
      } else if (e.key === "Home" && playableStills.length > 0) {
        setSelectedStillId(playableStills[0].id);
      } else if (e.key === "End" && playableStills.length > 0) {
        setSelectedStillId(playableStills[playableStills.length - 1].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, videoSubTab, currentIdx, filteredStills, playableStills]);

  // Listen for MP4 export progress from Electron main process
  useEffect(() => {
    if (!window.hydrotronics?.onExportProgress) return;
    return window.hydrotronics.onExportProgress((pct) => {
      setExportProgress(pct >= 100 ? null : pct);
    });
  }, []);

  const stepFrame = (delta: -1 | 1) => {
    if (filteredStills.length === 0) return;
    let i = currentIdx + delta;
    while (i >= 0 && i < filteredStills.length && filteredStills[i].missed) {
      i += delta;
    }
    if (i >= 0 && i < filteredStills.length) {
      setSelectedStillId(filteredStills[i].id);
    }
  };

  const handleCaptureStill = async () => {
    if (capturing) return;
    setCapturing(true);
    setCaptureError(null);
    try {
      if (demoMode) {
        const fake: CameraStillDto = {
          id: `still-manual-${Date.now()}`,
          capturedAtUtc: serverClock.toISOString(),
          slot: "manual",
          imageUrl: "./demo/tent-live.jpg",
          sizeBytes: 405 * 1024,
          width: 1280,
          height: 720,
          tempC: readings.airTempC,
          humidityPct: readings.humidityPct,
          vpdKpa: readings.vpdKpa,
          ph: readings.ph,
          lightsOn: lightsActuator?.on ?? true,
        };
        setStills((prev) => [...prev, fake]);
        return;
      }
      const captured = await api.captureCameraSnapshot();
      setStills((prev) => (prev.some((s) => s.id === captured.id) ? prev : [...prev, captured]));
    } catch (error) {
      setCaptureError(toFriendlyError(error).message);
    } finally {
      setCapturing(false);
    }
  };

  const handleExportMp4 = async () => {
    if (filteredStills.length === 0) return;
    setExportError(null);
    const from = filteredStills[0].capturedAtUtc;
    const to = filteredStills[filteredStills.length - 1].capturedAtUtc;
    const url = api.getCameraExportUrl({ from, to, fps: 8 });

    if (window.hydrotronics?.exportMp4) {
      setExportProgress(5);
      const res = await window.hydrotronics.exportMp4(url, "hydrotronics-timelapse.mp4");
      setExportProgress(null);
      if (res.error) setExportError(res.error);
    } else {
      window.open(url, "_blank");
    }
  };

  const resolveImageSrc = (still: CameraStillDto) => {
    if (still.imageUrl.startsWith("./") || still.imageUrl.startsWith("http")) {
      return still.imageUrl;
    }
    return api.buildUrl(still.imageUrl);
  };

  const scrubToClientX = (clientX: number) => {
    if (!scrubberRef.current || filteredStills.length === 0) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(ratio * (filteredStills.length - 1));
    const target = filteredStills[idx];
    if (target && !target.missed) {
      setSelectedStillId(target.id);
    }
  };

  const latencyColor =
    latencyMs < 250 ? "#30D158" : latencyMs <= 800 ? "#FF9F0A" : "#FF453A";

  const liveStreamSrc = demoMode
    ? "./demo/tent-live.jpg"
    : config.cameraStreamUrl || api.buildUrl(cameraConfig?.proxyStreamUrl || "/api/camera/stream");

  // Fullscreen overlay modal
  if (fullscreen) {
    const imgSrc =
      videoSubTab === "live"
        ? liveStreamSrc
        : currentFrame
          ? resolveImageSrc(currentFrame)
          : "";
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "#05070A",
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <img
          src={imgSrc}
          alt="Garden camera fullscreen"
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
        />
        <button
          type="button"
          className="elev"
          onClick={() => setFullscreen(false)}
          style={{
            position: "absolute",
            top: 20,
            right: 24,
            height: 44,
            padding: "0 18px",
            fontSize: 14,
          }}
        >
          Exit full screen (Esc)
        </button>
      </div>
    );
  }

  // ==================== LIVE VIDEO VIEW ====================
  if (videoSubTab === "live") {
    const newestStillId = groupedRecentStills[0]?.items[0]?.id;
    const humHigh = (readings.humidityPct ?? 0) > 70;

    return (
      <div style={{ display: "flex", gap: 16, height: "100%" }}>
        {/* Left Main Column (704px+) */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Switcher + Stream Health Chips */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="seg" style={{ width: 320, height: 48 }}>
              <button
                type="button"
                className="seg-btn sel"
                onClick={() => setVideoSubTab("live")}
              >
                Live Video
              </button>
              <button
                type="button"
                className="seg-btn"
                onClick={() => setVideoSubTab("timelapse")}
              >
                Time-lapse
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="header-pill" style={{ height: 34, fontSize: 13 }}>
                <span className={`dot ${signalRState === "Connected" && !streamError ? "ok" : "amber"}`} />
                <span className="sec" style={{ fontWeight: 500 }}>Stream</span>
                <span>{signalRState === "Connected" && !streamError ? "Healthy" : "Reconnecting"}</span>
              </div>
              <div className="header-pill num" style={{ height: 34, fontSize: 13 }}>
                <span className="sec" style={{ fontWeight: 500 }}>Latency</span>
                <span style={{ color: latencyColor === "#30D158" ? "#F5F7FA" : latencyColor }}>
                  {latencyMs} ms
                </span>
              </div>
            </div>
          </div>

          {/* 16:9 Live Video Viewport */}
          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "16 / 9",
              maxHeight: 400,
              borderRadius: 14,
              overflow: "hidden",
              background: "#05070A",
              border: "1px solid #232B36",
            }}
          >
            {signalRState === "Disconnected" && !demoMode ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  color: "#9BA6B5",
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 600 }}>
                  Can&apos;t reach the grow server
                </div>
                <button
                  type="button"
                  className="elev"
                  style={{ height: 36, padding: "0 16px", fontSize: 13 }}
                  onClick={() => setStreamError(false)}
                >
                  Retry
                </button>
              </div>
            ) : (
              <img
                src={liveStreamSrc}
                alt="Live garden camera feed"
                onError={() => setStreamError(true)}
                onLoad={() => setStreamError(false)}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            )}

            {/* Top-left LIVE pill */}
            <div
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                height: 28,
                padding: "0 11px",
                borderRadius: 8,
                background: "rgba(10, 13, 18, 0.78)",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 0.5,
              }}
            >
              <span className="dot offline" />
              LIVE
            </div>

            {/* Top-right source badge */}
            <div
              style={{
                position: "absolute",
                top: 12,
                right: 12,
                height: 28,
                padding: "0 11px",
                borderRadius: 8,
                background: "rgba(10, 13, 18, 0.78)",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12,
                fontWeight: 500,
                color: "#E5EAF2",
              }}
            >
              Garden Cam
            </div>

            {/* Bottom-left Updated timestamp */}
            <div
              className="num"
              style={{
                position: "absolute",
                bottom: 12,
                left: 12,
                height: 28,
                padding: "0 11px",
                borderRadius: 8,
                background: "rgba(10, 13, 18, 0.78)",
                border: "1px solid rgba(255,255,255,0.1)",
                display: "inline-flex",
                alignItems: "center",
                fontSize: 12,
                fontWeight: 500,
                color: "#D6DDE7",
              }}
            >
              Updated {formatClock(serverClock, true, serverTimeZone)}
            </div>

            {/* Bottom-right Fullscreen button */}
            <button
              type="button"
              aria-label="Full screen"
              onClick={() => setFullscreen(true)}
              style={{
                position: "absolute",
                bottom: 12,
                right: 12,
                width: 38,
                height: 38,
                borderRadius: 9,
                background: "rgba(10, 13, 18, 0.8)",
                border: "1px solid rgba(255,255,255,0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#F5F7FA",
              }}
            >
              <ExpandIcon size={17} />
            </button>
          </div>

          {/* Garden now Telemetry & Actions Card */}
          <section className="card" style={{ padding: "14px 18px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <h2 style={{ fontSize: 16, fontWeight: 600 }}>Garden now</h2>
                <span className="ter num" style={{ fontSize: 12 }}>
                  Updated {formatClock(serverClock, false, serverTimeZone)}
                </span>
              </div>

              <button
                type="button"
                className="primary"
                disabled={capturing}
                onClick={() => void handleCaptureStill()}
                style={{
                  height: 42,
                  padding: "0 18px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 14,
                }}
              >
                <CameraIcon size={16} color="#FFFFFF" />
                {capturing ? "Capturing…" : "Capture still"}
              </button>
            </div>
            {captureError && (
              <div className="danger" role="alert" style={{ fontSize: 13, fontWeight: 600, marginTop: 8 }}>
                {captureError}
              </div>
            )}

            {/* 5 Metric Columns */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                marginTop: 10,
                paddingBottom: 12,
                borderBottom: "1px solid #1E2631",
              }}
            >
              {/* Air temp */}
              <div style={{ paddingRight: 12, borderRight: "1px solid #1E2631" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <span className="sec">Air temp</span>
                  <span className="dot ok" style={{ width: 6, height: 6 }} />
                  <span className="ok" style={{ fontWeight: 600, fontSize: 11 }}>OK</span>
                </div>
                <div className="num" style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>
                  {formatTempF(readings.airTempC)}
                  <span className="sec" style={{ fontSize: 14, fontWeight: 500, marginLeft: 3 }}>°F</span>
                </div>
              </div>

              {/* Humidity */}
              <div style={{ padding: "0 12px", borderRight: "1px solid #1E2631" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                  <span className="sec">Humidity</span>
                  {humHigh ? (
                    <span className="amber" style={{ fontWeight: 700, fontSize: 11 }}>▲ HIGH</span>
                  ) : (
                    <>
                      <span className="dot ok" style={{ width: 6, height: 6 }} />
                      <span className="ok" style={{ fontWeight: 600, fontSize: 11 }}>OK</span>
                    </>
                  )}
                </div>
                <div
                  className={`num ${humHigh ? "amber" : ""}`}
                  style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}
                >
                  {readings.humidityPct !== null && readings.humidityPct !== undefined
                    ? Math.round(readings.humidityPct)
                    : "—"}
                  <span className="sec" style={{ fontSize: 14, fontWeight: 500, marginLeft: 3 }}>%</span>
                </div>
              </div>

              {/* VPD */}
              <div style={{ padding: "0 12px", borderRight: "1px solid #1E2631" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <span className="sec">VPD</span>
                  <span className="dot ok" style={{ width: 6, height: 6 }} />
                  <span className="ok" style={{ fontWeight: 600, fontSize: 11 }}>OK</span>
                </div>
                <div className="num" style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>
                  {readings.vpdKpa !== null && readings.vpdKpa !== undefined
                    ? readings.vpdKpa.toFixed(2)
                    : "—"}
                  <span className="sec" style={{ fontSize: 14, fontWeight: 500, marginLeft: 3 }}>kPa</span>
                </div>
              </div>

              {/* pH */}
              <div style={{ padding: "0 12px", borderRight: "1px solid #1E2631" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <span className="sec">pH</span>
                  <span className="dot ok" style={{ width: 6, height: 6 }} />
                  <span className="ok" style={{ fontWeight: 600, fontSize: 11 }}>OK</span>
                </div>
                <div className="num" style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>
                  {readings.ph !== null && readings.ph !== undefined
                    ? readings.ph.toFixed(1)
                    : "—"}
                  <span className="sec" style={{ fontSize: 14, fontWeight: 500, marginLeft: 3 }}>pH</span>
                </div>
              </div>

              {/* Lights */}
              <div style={{ paddingLeft: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <span className="sec">Lights</span>
                  <span className="ter" style={{ fontSize: 10, fontWeight: 600 }}>
                    {lightsActuator?.mode?.toUpperCase() || "AUTO"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 8 }}>
                  <span className={`dot ${lightsActuator?.on ? "on" : "off"}`} />
                  <span style={{ fontSize: 20, fontWeight: 600 }}>
                    {lightsActuator?.on ? "On" : "Off"}
                  </span>
                </div>
              </div>
            </div>

            {/* Health Row */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1.2fr 0.9fr 1.4fr 1.1fr",
                gap: 10,
                paddingTop: 10,
              }}
            >
              <div>
                <div className="ter" style={{ fontSize: 11 }}>Stream format</div>
                <div className="num" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 600, marginTop: 3 }}>
                  <span className="dot ok" />
                  {cameraConfig?.streamWidth ?? 1280}×{cameraConfig?.streamHeight ?? 720} ·{" "}
                  {cameraConfig?.streamFps ?? 10} fps
                </div>
              </div>

              <div>
                <div className="ter" style={{ fontSize: 11 }}>Latency</div>
                <div className="num" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 600, marginTop: 3 }}>
                  <SignalBarsIcon size={14} color={latencyColor} />
                  {latencyMs} ms
                </div>
              </div>

              <div>
                <div className="ter" style={{ fontSize: 11 }}>Last still</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 600, marginTop: 3 }}>
                  Today · 6:00 PM · Evening
                </div>
              </div>

              <div>
                <div className="ter" style={{ fontSize: 11 }}>Next still</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 600, marginTop: 3 }}>
                  Tomorrow · 6:00 AM
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Rail: Recent stills (264px) */}
        <aside
          className="card"
          style={{
            width: 264,
            minWidth: 264,
            padding: 14,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 12 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600 }}>Recent stills</h3>
            <span className="ter" style={{ fontSize: 12 }}>2 per day</span>
          </div>

          <div className="recent-stills-scroll" style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
            {groupedRecentStills.map((group) => (
              <div key={group.label} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div
                  className="ter"
                  style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.6 }}
                >
                  {group.label}
                </div>
                {group.items.map((still) => {
                  const isNewest = still.id === newestStillId;
                  const dt = new Date(still.capturedAtUtc);
                  const isEvening = still.slot === "evening";
                  return (
                    <button
                      key={still.id}
                      type="button"
                      onClick={() => {
                        setSelectedStillId(still.id);
                        setVideoSubTab("timelapse");
                      }}
                      style={{
                        height: 74,
                        padding: 6,
                        borderRadius: 10,
                        background: isNewest ? "#0F2340" : "#0D1117",
                        border: isNewest ? "1.5px solid #0A84FF" : "1px solid #232B36",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        textAlign: "left",
                      }}
                    >
                      <img
                        src={resolveImageSrc(still)}
                        alt={`${still.slot} still`}
                        style={{
                          width: 108,
                          height: 60,
                          borderRadius: 7,
                          objectFit: "cover",
                          flex: "none",
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#F5F7FA" }}>
                          {isEvening ? "Evening" : still.slot === "morning" ? "Morning" : "Manual"}
                        </div>
                        <div
                          className="sec num"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: 12,
                            marginTop: 4,
                          }}
                        >
                          {isEvening ? (
                            <MoonIcon size={12} color="#9BA6B5" />
                          ) : (
                            <SunIcon size={12} color="#9BA6B5" />
                          )}
                          {formatClock(dt, false, serverTimeZone)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div
            style={{
              borderTop: "1px solid #1E2631",
              paddingTop: 10,
              marginTop: 8,
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              color: "#7A8596",
            }}
          >
            <span className="num">{cameraConfig?.totalStills ?? stills.length} stills saved</span>
            <span>Stored on server</span>
          </div>
        </aside>
      </div>
    );
  }

  // ==================== TIME-LAPSE VIEW ====================
  const frameDate = currentFrame ? new Date(currentFrame.capturedAtUtc) : serverClock;
  const frameIsEvening = currentFrame?.slot === "evening";
  const firstDate = filteredStills[0] ? new Date(filteredStills[0].capturedAtUtc) : serverClock;
  const lastDate =
    filteredStills.length > 0
      ? new Date(filteredStills[filteredStills.length - 1].capturedAtUtc)
      : serverClock;
  const rangeLabel = `${firstDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${lastDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;

  const progressPct =
    filteredStills.length > 1 ? (Math.max(0, currentIdx) / (filteredStills.length - 1)) * 100 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, height: "100%" }}>
      {/* Top Filter Row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div className="seg" style={{ width: 320, height: 48 }}>
          <button
            type="button"
            className="seg-btn"
            onClick={() => setVideoSubTab("live")}
          >
            Live Video
          </button>
          <button
            type="button"
            className="seg-btn sel"
            onClick={() => setVideoSubTab("timelapse")}
          >
            Time-lapse
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="seg" style={{ height: 44 }}>
            {(["7d", "14d", "30d", "All"] as DateRange[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`seg-btn num ${dateRange === r ? "sel" : ""}`}
                style={{ padding: "0 13px", fontSize: 13 }}
                onClick={() => setDateRange(r)}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="seg" style={{ height: 44 }}>
            <button
              type="button"
              className={`seg-btn ${slotFilter === "All" ? "sel" : ""}`}
              style={{ padding: "0 14px", fontSize: 13 }}
              onClick={() => setSlotFilter("All")}
            >
              All
            </button>
            <button
              type="button"
              className={`seg-btn ${slotFilter === "morning" ? "sel" : ""}`}
              style={{ padding: "0 14px", fontSize: 13 }}
              onClick={() => setSlotFilter("morning")}
            >
              <SunIcon size={14} />
              Morning
            </button>
            <button
              type="button"
              className={`seg-btn ${slotFilter === "evening" ? "sel" : ""}`}
              style={{ padding: "0 14px", fontSize: 13 }}
              onClick={() => setSlotFilter("evening")}
            >
              <MoonIcon size={13} />
              Evening
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Split: Viewer+Controls+Scrubber (flex 1) + Frame Details (280px) */}
      <div style={{ display: "flex", gap: 16, flex: 1, minHeight: 0 }}>
        {/* Left Column */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Frame Viewer (16:9) */}
          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "16 / 9",
              maxHeight: 386,
              borderRadius: 14,
              overflow: "hidden",
              background: "#05070A",
              border: "1px solid #232B36",
            }}
          >
            {currentFrame ? (
              <img
                src={resolveImageSrc(currentFrame)}
                alt="Time-lapse frame"
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  color: "#9BA6B5",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 600 }}>No stills yet</div>
                <div style={{ fontSize: 13 }}>
                  The first capture is at 6:00 AM / 6:00 PM
                </div>
              </div>
            )}

            {/* Top-left TIME-LAPSE pill */}
            <div
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                height: 28,
                padding: "0 11px",
                borderRadius: 8,
                background: "rgba(10, 13, 18, 0.78)",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "inline-flex",
                alignItems: "center",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 0.6,
              }}
            >
              TIME-LAPSE
            </div>

            {/* Top-right Frame counter */}
            <div
              className="num"
              style={{
                position: "absolute",
                top: 12,
                right: 12,
                height: 28,
                padding: "0 11px",
                borderRadius: 8,
                background: "rgba(10, 13, 18, 0.78)",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "inline-flex",
                alignItems: "center",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              Frame {Math.max(0, currentIdx + 1)} of {filteredStills.length}
            </div>

            {/* Bottom-left date/time/slot */}
            {currentFrame && (
              <div
                className="num"
                style={{
                  position: "absolute",
                  bottom: 12,
                  left: 12,
                  height: 30,
                  padding: "0 12px",
                  borderRadius: 8,
                  background: "rgba(10, 13, 18, 0.82)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {frameIsEvening ? <MoonIcon size={12} color="#D6DDE7" /> : <SunIcon size={13} color="#D6DDE7" />}
                {formatShortDate(frameDate, serverTimeZone)} · {formatClock(frameDate, false, serverTimeZone)} ·{" "}
                {frameIsEvening ? "Evening" : "Morning"}
              </div>
            )}

            {/* Bottom-right Expand */}
            <button
              type="button"
              aria-label="Full screen"
              onClick={() => setFullscreen(true)}
              style={{
                position: "absolute",
                bottom: 12,
                right: 12,
                width: 38,
                height: 38,
                borderRadius: 9,
                background: "rgba(10, 13, 18, 0.8)",
                border: "1px solid rgba(255,255,255,0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#F5F7FA",
              }}
            >
              <ExpandIcon size={17} />
            </button>
          </div>

          {/* Playback Controls Row */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 54 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                aria-label="Previous frame"
                className="elev"
                disabled={playableStills.length <= 1}
                onClick={() => stepFrame(-1)}
                style={{ width: 54, height: 52, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <PrevFrameIcon size={18} />
              </button>

              <button
                type="button"
                aria-label={playing ? "Pause" : "Play"}
                className="primary"
                disabled={playableStills.length <= 1}
                onClick={() => {
                  if (!playing && currentIdx >= filteredStills.length - 1 && playableStills.length > 0) {
                    setSelectedStillId(playableStills[0].id);
                  }
                  setPlaying((p) => !p);
                }}
                style={{ width: 70, height: 52, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
              </button>

              <button
                type="button"
                aria-label="Next frame"
                className="elev"
                disabled={playableStills.length <= 1}
                onClick={() => stepFrame(1)}
                style={{ width: 54, height: 52, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <NextFrameIcon size={18} />
              </button>

              <span className="sec num" style={{ fontSize: 14, marginLeft: 8 }}>
                Frame <strong style={{ color: "#F5F7FA" }}>{Math.max(0, currentIdx + 1)}</strong> /{" "}
                {filteredStills.length}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="sec" style={{ fontSize: 13 }}>Speed</span>
              <div className="seg" style={{ height: 44 }}>
                {([1, 2, 4, 8] as SpeedMult[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    className={`seg-btn num ${speed === sp ? "sel" : ""}`}
                    style={{ width: 48, padding: 0, fontSize: 13 }}
                    onClick={() => setSpeed(sp)}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Timeline Scrubber Card */}
          <section className="card" style={{ padding: "14px 18px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Timeline · {rangeLabel}</span>
              <span className="ter num" style={{ fontSize: 12 }}>
                2 captures per day{missedCount > 0 ? ` · ${missedCount} missed` : ""}
              </span>
            </div>

            {/* Scrubber Track */}
            <div
              ref={scrubberRef}
              onMouseDown={(e) => {
                setDragging(true);
                scrubToClientX(e.clientX);
              }}
              onMouseMove={(e) => {
                if (dragging) scrubToClientX(e.clientX);
              }}
              onMouseUp={() => setDragging(false)}
              onMouseLeave={() => setDragging(false)}
              style={{
                position: "relative",
                height: 36,
                display: "flex",
                alignItems: "center",
                cursor: "pointer",
                margin: "6px 6px 0",
              }}
            >
              {/* Recessed bar */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  height: 6,
                  borderRadius: 999,
                  background: "#0D1117",
                  border: "1px solid #232B36",
                }}
              />
              {/* Progress fill */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  width: `${progressPct}%`,
                  height: 6,
                  borderRadius: 999,
                  background: "#0A84FF",
                }}
              />

              {/* Capture Dots */}
              {filteredStills.map((s, idx) => {
                const pct =
                  filteredStills.length > 1 ? (idx / (filteredStills.length - 1)) * 100 : 0;
                const isSelected = idx === currentIdx;
                if (isSelected) return null;
                return (
                  <span
                    key={s.id}
                    title={
                      s.missed
                        ? `Missed capture · ${formatShortDate(new Date(s.capturedAtUtc), serverTimeZone)}`
                        : `${formatShortDate(new Date(s.capturedAtUtc), serverTimeZone)} · ${formatClock(new Date(s.capturedAtUtc), false, serverTimeZone)}`
                    }
                    style={{
                      position: "absolute",
                      left: `${pct}%`,
                      transform: "translateX(-50%)",
                      width: s.missed ? 12 : 10,
                      height: s.missed ? 12 : 10,
                      borderRadius: "50%",
                      background: s.missed
                        ? "#0D1117"
                        : s.slot === "morning"
                          ? "#F5F7FA"
                          : "#5F6D80",
                      border: s.missed ? "2px solid #FF9F0A" : "2px solid #121821",
                    }}
                  />
                );
              })}

              {/* Playhead Thumb */}
              <div
                style={{
                  position: "absolute",
                  left: `${progressPct}%`,
                  transform: "translateX(-50%)",
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  background: "#F5F7FA",
                  border: "3px solid #0A84FF",
                  zIndex: 3,
                }}
              />
            </div>

            {/* Day Labels */}
            <div
              className="num"
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11,
                color: "#7A8596",
                margin: "0 4px",
              }}
            >
              {["Dec 9", "Dec 11", "Dec 13", "Dec 15", "Dec 17", "Dec 19", "Dec 21"].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            {/* Legend */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#9BA6B5", marginTop: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#F5F7FA" }} />
                  Morning
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#5F6D80" }} />
                  Evening
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px solid #FF9F0A" }} />
                  Missed capture
                </span>
              </div>
              <span className="ter">Drag to scrub · arrow keys step frames</span>
            </div>
          </section>
        </div>

        {/* Right Column: Frame Details Card (280px) */}
        <aside
          className="card"
          style={{
            width: 280,
            minWidth: 280,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h3 style={{ fontSize: 16, fontWeight: 600 }}>Frame details</h3>
              <span className="ter num" style={{ fontSize: 12 }}>
                {Math.max(0, currentIdx + 1)} of {filteredStills.length}
              </span>
            </div>

            <div style={{ marginTop: 18, paddingBottom: 16, borderBottom: "1px solid #1E2631" }}>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{formatShortDate(frameDate, serverTimeZone)}</div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                <span className="sec num" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14 }}>
                  {frameIsEvening ? <MoonIcon size={13} color="#9BA6B5" /> : <SunIcon size={14} color="#9BA6B5" />}
                  {formatClock(frameDate, false, serverTimeZone)}
                </span>
                <span className="badge auto" style={{ height: 24, fontSize: 11 }}>
                  {frameIsEvening ? "Evening" : "Morning"}
                </span>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <div className="ter" style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.7, marginBottom: 10 }}>
                GARDEN AT CAPTURE
              </div>

              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: "1px solid #1E2631" }}>
                  <span className="sec" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <span className="dot" style={{ background: "#FF9F0A" }} />
                    Air temp
                  </span>
                  <span className="num" style={{ fontSize: 21, fontWeight: 600 }}>
                    {formatTempF(currentFrame?.tempC)}
                    <span className="sec" style={{ fontSize: 12, marginLeft: 3 }}>°F</span>
                  </span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: "1px solid #1E2631" }}>
                  <span className="sec" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <span className="dot" style={{ background: "#32ADE6" }} />
                    Humidity
                  </span>
                  <span className="num" style={{ fontSize: 21, fontWeight: 600 }}>
                    {currentFrame?.humidityPct !== null && currentFrame?.humidityPct !== undefined
                      ? Math.round(currentFrame.humidityPct)
                      : "—"}
                    <span className="sec" style={{ fontSize: 12, marginLeft: 3 }}>%</span>
                  </span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: "1px solid #1E2631" }}>
                  <span className="sec" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <span className="dot" style={{ background: "#BF5AF2" }} />
                    pH
                  </span>
                  <span className="num" style={{ fontSize: 21, fontWeight: 600 }}>
                    {currentFrame?.ph !== null && currentFrame?.ph !== undefined
                      ? currentFrame.ph.toFixed(1)
                      : "—"}
                    <span className="sec" style={{ fontSize: 12, marginLeft: 3 }}>pH</span>
                  </span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: "1px solid #1E2631" }}>
                  <span className="sec" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                    <span className="dot on" />
                    Lights
                  </span>
                  <span style={{ fontSize: 16, fontWeight: 600 }}>
                    {currentFrame?.lightsOn === false ? "Off" : "On"}
                  </span>
                </div>
              </div>

              <div
                className="ter num"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  marginTop: 14,
                }}
              >
                <span>
                  {currentFrame?.width ?? 1280}×{currentFrame?.height ?? 720} · JPEG
                </span>
                <span>{formatBytes(currentFrame?.sizeBytes ?? 412 * 1024)}</span>
              </div>
            </div>
          </div>

          {/* Export MP4 Footer */}
          <div>
            <div className="ter num" style={{ fontSize: 12, textAlign: "center", marginBottom: 10 }}>
              {filteredStills.length} frames in this range · MP4 · 1280×720
            </div>

            {exportError && (
              <div className="danger" style={{ fontSize: 12, textAlign: "center", marginBottom: 8 }}>
                {exportError}
              </div>
            )}

            <button
              type="button"
              className="elev"
              disabled={
                filteredStills.length === 0 ||
                exportProgress !== null ||
                cameraConfig?.mp4ExportAvailable === false
              }
              onClick={() => void handleExportMp4()}
              style={{
                width: "100%",
                height: 50,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontSize: 14,
              }}
            >
              <DownloadIcon size={16} />
              {cameraConfig?.mp4ExportAvailable === false
                ? "Export not available on server"
                : exportProgress !== null
                  ? `Exporting… ${exportProgress}%`
                  : "Export MP4"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
