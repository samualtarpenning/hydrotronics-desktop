import React from "react";
import { useApp, useClock } from "../context/AppContext";
import {
  CameraOutlineIcon,
  ChipIcon,
  ClockIcon,
  CpuIcon,
  DiskIcon,
  DropletIcon,
  GlobeIcon,
  LinkIcon,
  MemoryIcon,
  MonitorIcon,
  RouterIcon,
  SensorBoardIcon,
  ServerIcon,
  UpdateIcon,
  WifiIcon,
} from "../components/Icons";
import { systemChipTarget, targetKind } from "../utils/updates";
import {
  connectionPresentation,
  liveUpdatesLabel,
  liveUpdatesValue,
  remoteAccessPill,
  systemConnectionHeroLabel,
} from "../utils/connectionStatus";
import { ConnectionGlyph } from "../components/ConnectionGlyph";
import { formatClock } from "../utils/format";
import {
  actuatorChipLabel,
  clampPercent,
  cpuHealthPill,
  deriveDiskUsage,
  deriveMemoryUsage,
  diskHealthPill,
  extractBuildMetadata,
  formatAge,
  formatClockParts,
  formatClockWithZone,
  formatCpuTempF,
  formatDatabaseSize,
  formatGb,
  formatLoadAvg,
  formatMonthDay,
  formatPercent,
  formatStartedAt,
  formatUptime,
  formatUtcOffset,
  formatVersionHero,
  HealthPill,
  hostnameFromUrl,
  isHttpsUrl,
  lanCidrFromIp,
  memoryHealthPill,
  ntpPill,
  overallHealthPill,
  phCalibrationPill,
  resolveStartedUtc,
  resolveUptimeSeconds,
  staleMetricsLabel,
  timeSourceLabel,
} from "../utils/systemFormat";
import { ActuatorDto, SystemDeviceDto } from "../types/api";
import { LoadingBoundary } from "../components/loaders/LoadingBoundary";
import { SystemSkeleton } from "../components/loaders/Skeleton";

function HealthBadge({ pill }: { pill: HealthPill | null }) {
  if (!pill) return null;
  return <span className={`sys-pill tone-${pill.tone}`}>{pill.label}</span>;
}

function MetricBar({
  percent,
  fill,
}: {
  percent: number | null | undefined;
  fill: "cpu" | "ok" | "warn" | "critical" | "empty";
}) {
  const width = percent == null ? 0 : clampPercent(percent);
  return (
    <div className="sys-bar">
      <div className={`sys-bar-fill ${fill}`} style={{ width: `${width}%` }} />
    </div>
  );
}

function LatencySparkline({ samples, live }: { samples: number[]; live: boolean }) {
  const last = samples.slice(-8);
  if (last.length === 0) return <span className="sys-spark empty" />;
  const max = Math.max(...last, 1);
  return (
    <span className="sys-spark" aria-hidden="true">
      {last.map((value, i) => (
        <span
          key={`${i}-${value}`}
          className={live && i === last.length - 1 ? "latest" : undefined}
          style={{ height: `${Math.max(3, Math.round((value / max) * 12))}px` }}
        />
      ))}
    </span>
  );
}

function findDevice(
  devices: SystemDeviceDto[] | undefined,
  role: string
): SystemDeviceDto | undefined {
  return devices?.find((d) => d.role === role);
}

function KvRow({ label, value, valueClass }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <div className="sys-kv">
      <span className="sys-kv-label">{label}</span>
      <span className={`sys-kv-value num${valueClass ? ` ${valueClass}` : ""}`}>{value}</span>
    </div>
  );
}

function TopologyRow({
  icon,
  title,
  line2,
  line3,
  pill,
}: {
  icon: React.ReactNode;
  title: string;
  line2: React.ReactNode;
  line3: React.ReactNode;
  pill: React.ReactNode;
}) {
  return (
    <div className="sys-net-row">
      <div className="sys-tile sm">{icon}</div>
      <div className="sys-net-copy">
        <div className="sys-net-title">{title}</div>
        <div className="sys-net-line">{line2}</div>
        <div className="sys-net-line dim">{line3}</div>
      </div>
      {pill}
    </div>
  );
}

function UpdateAvailableChip({
  kind,
  onOpen,
}: {
  kind: "server" | "timers" | "kiosk" | "camera" | "relay" | "sensor";
  onOpen: (target: string) => void;
}) {
  const { updateInventory } = useApp();
  const match = systemChipTarget(updateInventory, kind);
  if (!match) return null;
  return (
    <button
      type="button"
      className="sys-update-chip"
      onClick={() => onOpen(targetKind(match.target))}
    >
      <UpdateIcon size={11} />
      Update available
    </button>
  );
}

export const SystemScreen: React.FC = () => {
  const {
    connectionStatus,
    lastConnectedAt,
    systemStatus,
    systemTime,
    latencyMs,
    latencyHistory,
    lastClockSyncAt,
    actuators,
    config,
    cameraConfig,
    readings,
    calibrations,
    settings,
    setScreen,
    setFocusUpdateTarget,
    universalServerVersion,
    desktopAppVersion,
    demoMode,
    startupHydrated,
  } = useApp();
  const { serverClock } = useClock();

  const openUpdates = (target: string) => {
    setFocusUpdateTarget(target);
    setScreen("updates");
  };

  const connected = connectionStatus === "connected";
  const presentation = connectionPresentation(connectionStatus);
  const [addressDetailsOpen, setAddressDetailsOpen] = React.useState(false);
  const timezone = systemTime?.timezone ?? systemStatus.timezone ?? systemStatus.time?.timezone;
  const hostIp = systemStatus.ipAddresses?.[0];
  const stale = systemStatus.hostMetricsStale === true;
  const staleLabel = stale ? staleMetricsLabel(systemStatus.hostMetricsCollectedUtc, serverClock) : null;
  const hostMeta = staleLabel ?? hostIp ?? "—";

  const displayApiBaseUrl = config.displayApiBaseUrl || config.apiBaseUrl;
  const endpointHost =
    hostnameFromUrl(displayApiBaseUrl) !== "—"
      ? hostnameFromUrl(displayApiBaseUrl)
      : typeof settings.network?.cloudflareHostname === "string"
        ? settings.network.cloudflareHostname
        : "—";
  const tlsActive = isHttpsUrl(displayApiBaseUrl);

  const versionHero = formatVersionHero(universalServerVersion);
  const buildMeta = extractBuildMetadata(universalServerVersion || systemStatus.serverVersion || systemStatus.version);
  const healthPill = overallHealthPill(systemStatus.overallHealth);
  const uptimeSeconds = resolveUptimeSeconds(systemStatus);
  const started = resolveStartedUtc(systemStatus, serverClock, uptimeSeconds);
  const alertCount = systemStatus.activeAlertCount ?? 0;

  const ntp = ntpPill({
    ntpEnabled: systemTime?.ntpEnabled,
    ntpSynced: systemTime?.ntpSynced,
    clockSynced: systemStatus.clockSynced,
  });
  const clockParts = formatClockParts(serverClock, timezone);
  const offset = formatUtcOffset(serverClock, timezone);

  const cpuPill = cpuHealthPill(systemStatus.cpuTempC, systemStatus.cpuThrottled);
  const mem = deriveMemoryUsage(systemStatus.memoryTotalMb, systemStatus.memoryUsedPercent);
  const memPill = memoryHealthPill(systemStatus.memoryUsedPercent);
  const disk = deriveDiskUsage(systemStatus.diskFreeGb, systemStatus.diskUsedPercent);
  const diskPill = diskHealthPill(systemStatus.diskUsedPercent, systemStatus.filesystemReadOnly);
  const dbSize = formatDatabaseSize(systemStatus.databaseSizeMb);

  const relayDevice = findDevice(systemStatus.devices, "relay");
  const sensorDevice = findDevice(systemStatus.devices, "sensor");
  const cameraDevice = findDevice(systemStatus.devices, "camera");
  const relayOnline = relayDevice?.online ?? systemStatus.esp8266Online;
  const sensorOnline = sensorDevice?.online;
  const heartbeatAge = formatAge(relayDevice?.lastSeenUtc, serverClock);
  const pollAge = formatAge(sensorDevice?.lastSeenUtc ?? systemStatus.lastSensorReadingUtc, serverClock);
  const timersHealthy = systemStatus.timersServiceHealthy;
  const timersPort =
    typeof settings.timers?.servicePort === "number" ? settings.timers.servicePort : 8081;

  const phCal = calibrations.find((c) => /pH/i.test(c.sensor));
  const phValue = readings.ph;
  const phFault = phCal?.status !== "not_installed" && (phValue == null || !Number.isFinite(phValue));
  const phPill = phFault ? { label: "FAULT", tone: "none" as const } : phCalibrationPill(phCal?.status);

  const sortedActuators = [...actuators].sort((a, b) => a.relayIndex - b.relayIndex);

  const hardwareOnlineFlags = [
    relayOnline,
    sensorOnline,
    phCal ? phCal.status !== "not_installed" : undefined,
    cameraConfig ? cameraConfig.enabled : undefined,
  ];
  const knownHardware = hardwareOnlineFlags.filter((v) => v !== undefined);
  const onlineHardware = knownHardware.filter(Boolean).length;
  const relaysOnline = systemStatus.relaysOnline;
  const relaysTotal = systemStatus.relaysTotal;

  const lanLabel =
    lanCidrFromIp(hostIp) ??
    (typeof settings.network?.localLanSubnet === "string" ? settings.network.localLanSubnet : null);

  const remoteAccess = remoteAccessPill(connectionStatus);
  const services = systemStatus.services ?? [];

  const cpuBarFill =
    systemStatus.cpuLoadPercent == null ? "empty" : "cpu";
  const memBarFill =
    mem == null ? "empty" : memPill?.tone === "critical" ? "critical" : memPill?.tone === "warn" ? "warn" : "ok";
  const diskBarFill =
    disk == null ? "empty" : diskPill?.tone === "critical" ? "critical" : diskPill?.tone === "warn" ? "warn" : "ok";

  if (!demoMode && !startupHydrated) {
    return (
      <LoadingBoundary state="loading" skeleton={<SystemSkeleton />} label="Loading system…" overlay={false}>
        {null}
      </LoadingBoundary>
    );
  }

  return (
    <div className="system-page">
      <div className="system-row overview">
        <section className="card sys-card">
          <header className="sys-card-head">
            <LinkIcon size={16} color="#7A8596" />
            <span>CONNECTION</span>
            <span className="sys-card-meta">Remote</span>
          </header>
          <div className="sys-hero-row">
            <ConnectionGlyph presentation={presentation} size={18} spinning />
            <div
              className={`sys-hero-title tone-${
                presentation.tone === "ok" ? "connected" : presentation.tone === "retry" ? "retry" : "offline"
              }`}
            >
              {systemConnectionHeroLabel(connectionStatus)}
            </div>
          </div>
          {!connected && <div className="sys-last-known">Last known</div>}
          <KvRow label="Live updates" value={liveUpdatesValue(connectionStatus)} />
          {!connected && lastConnectedAt && (
            <KvRow label="Last connected" value={formatClock(lastConnectedAt, false, timezone)} />
          )}
          <div className="sys-kv">
            <span className="sys-kv-label">Latency</span>
            <span className="sys-latency-value">
              <LatencySparkline samples={latencyHistory} live={connected} />
              <span className="sys-kv-value num">
                {connected ? `${Math.round(latencyMs)}` : "—"}
                <span className="sys-unit"> ms</span>
              </span>
            </span>
          </div>
          <button
            type="button"
            className="sys-details-toggle"
            onClick={() => setAddressDetailsOpen((v) => !v)}
          >
            Details ›
          </button>
          {addressDetailsOpen && <KvRow label="Server address" value={endpointHost} />}
        </section>

        <section className="card sys-card">
          <header className="sys-card-head">
            <ServerIcon size={16} color="#7A8596" />
            <span>SERVER RUNTIME</span>
            <UpdateAvailableChip kind="server" onOpen={openUpdates} />
            <HealthBadge pill={healthPill} />
          </header>
          <div className="sys-hero-row runtime">
            <div className="sys-hero-title num">{versionHero}</div>
            {buildMeta && <span className="sys-build-chip">build {buildMeta}</span>}
          </div>
          <KvRow label="Desktop app" value={`v${desktopAppVersion.replace(/^v/i, "")}`} />
          <KvRow label="Uptime" value={formatUptime(uptimeSeconds)} />
          <KvRow label="Started" value={formatStartedAt(started, timezone)} />
          <button
            type="button"
            className="sys-kv sys-kv-btn"
            onClick={() => setScreen("alarms")}
          >
            <span className="sys-kv-label">Active alerts</span>
            <span className={`sys-kv-value num${alertCount > 0 ? " amber-alert" : " muted"}`}>
              {alertCount > 0 ? `${alertCount} unacknowledged` : "None"}
            </span>
          </button>
        </section>

        <section className="card sys-card">
          <header className="sys-card-head">
            <ClockIcon size={16} color="#7A8596" />
            <span>CLOCK &amp; NTP SYNC</span>
            <HealthBadge pill={ntp} />
          </header>
          <div className="sys-hero-row clock">
            <div className="sys-hero-title num">{clockParts.time}</div>
            <span className="sys-clock-unit">
              {clockParts.meridiem}
              {clockParts.zone ? ` ${clockParts.zone}` : ""}
            </span>
          </div>
          <KvRow
            label="Timezone"
            value={timezone ? `${timezone}${offset ? ` · ${offset}` : ""}` : "—"}
          />
          <KvRow label="Time source" value={timeSourceLabel(systemTime?.ntpEnabled)} />
          <KvRow
            label="Last sync"
            value={
              lastClockSyncAt
                ? `${formatClockWithZone(lastClockSyncAt, timezone, false)} · via TimeUpdated`
                : "—"
            }
          />
        </section>
      </div>

      <div className="system-row telemetry">
        <section className={`card sys-card${stale ? " stale" : ""}`}>
          <header className="sys-card-head">
            <CpuIcon size={16} color="#7A8596" />
            <span>CPU · SERVER</span>
            <span className="sys-card-meta num">{hostMeta}</span>
          </header>
          <div className="sys-metric-row">
            <div className="sys-metric-value num">
              {formatCpuTempF(systemStatus.cpuTempC)}
              {systemStatus.cpuTempC != null && <span className="sys-metric-unit">°F</span>}
            </div>
            <HealthBadge pill={cpuPill} />
          </div>
          <MetricBar percent={systemStatus.cpuLoadPercent} fill={cpuBarFill} />
          <div className="sys-metric-foot">
            <span>
              Load{" "}
              <strong className="num">
                {systemStatus.cpuLoadPercent != null ? `${Math.round(systemStatus.cpuLoadPercent)}%` : "—"}
              </strong>
            </span>
            <span>
              Load avg 1m <strong className="num">{formatLoadAvg(systemStatus.load1m)}</strong>
            </span>
          </div>
        </section>

        <section className={`card sys-card${stale ? " stale" : ""}`}>
          <header className="sys-card-head">
            <MemoryIcon size={16} color="#7A8596" />
            <span>MEMORY · SERVER</span>
            <span className="sys-card-meta num">{hostMeta}</span>
          </header>
          <div className="sys-metric-row">
            <div className="sys-metric-value num">
              {mem ? formatGb(mem.usedGb, 2) : "—"}
              <span className="sys-metric-total">
                {mem ? ` / ${formatGb(mem.totalGb, 2)} GB` : ""}
              </span>
            </div>
            <HealthBadge pill={memPill} />
          </div>
          <MetricBar percent={mem?.usedPercent} fill={memBarFill} />
          <div className="sys-metric-foot">
            <span>
              Used <strong className="num">{mem ? formatPercent(mem.usedPercent) : "—"}</strong>
            </span>
            <span>
              Free <strong className="num">{mem ? `${formatGb(mem.freeGb, 2)} GB` : "—"}</strong>
            </span>
          </div>
        </section>

        <section className={`card sys-card${stale ? " stale" : ""}`}>
          <header className="sys-card-head">
            <DiskIcon size={16} color="#7A8596" />
            <span>DISK · SERVER</span>
            <span className="sys-card-meta num">{hostMeta}</span>
          </header>
          <div className="sys-metric-row">
            <div className="sys-metric-value num">
              {disk ? formatGb(disk.usedGb, 1) : "—"}
              <span className="sys-metric-total">
                {disk ? ` / ${formatGb(disk.totalGb, 1)} GB` : ""}
              </span>
            </div>
            <HealthBadge pill={diskPill} />
          </div>
          <MetricBar percent={disk?.usedPercent} fill={diskBarFill} />
          <div className="sys-metric-foot">
            <span>
              Used <strong className="num">{disk ? formatPercent(disk.usedPercent) : "—"}</strong>
            </span>
            <span>
              Free{" "}
              <strong className="num">{disk ? `${formatGb(disk.freeGb, 1)} GB` : "—"}</strong>
              {dbSize ? ` · DB ${dbSize}` : ""}
            </span>
          </div>
        </section>
      </div>

      <div className="system-row lower">
        <section className="card sys-panel">
          <header className="sys-panel-head">
            <h2>Hardware &amp; devices</h2>
            <span className="sys-panel-meta">
              {knownHardware.length > 0
                ? `${onlineHardware} of ${knownHardware.length} online`
                : "Status not available"}
              {relaysOnline != null && relaysTotal != null
                ? ` · ${relaysOnline} of ${relaysTotal} relays online`
                : ""}
            </span>
          </header>

          <div className="sys-device relay">
            <div className="sys-device-main">
              <div className="sys-tile">
                <ChipIcon size={18} color="#9BA6B5" />
              </div>
              <div className="sys-device-body">
                <div className="sys-device-title-row">
                  <div className="sys-device-name">4-Relay Controller</div>
                  <UpdateAvailableChip kind="relay" onOpen={openUpdates} />
                  {relayOnline == null ? (
                    <span className="sys-pill tone-none">NO STATUS</span>
                  ) : (
                    <span className={`sys-pill ${relayOnline ? "tone-ok" : "tone-critical"}`}>
                      {relayOnline ? "ONLINE" : "OFFLINE"}
                    </span>
                  )}
                </div>
                <div className="sys-device-sub">
                  {[
                    relayDevice?.name ?? "Garden Relays",
                    heartbeatAge ? `heartbeat ${heartbeatAge}` : null,
                    timersHealthy == null
                      ? null
                      : timersHealthy
                        ? "TimersService healthy"
                        : "TimersService check",
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Status not available"}
                </div>
              </div>
            </div>
            <div className="sys-relay-chips">
              {sortedActuators.length === 0 && (
                <span className="sys-muted">Relay state not available</span>
              )}
              {sortedActuators.map((a: ActuatorDto) => {
                const offline = a.online === false || relayOnline === false;
                const mode = String(a.mode).toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
                return (
                  <span
                    key={a.id}
                    className={`sys-relay-chip${offline ? " offline" : a.on ? " on" : " off"}`}
                  >
                    {actuatorChipLabel(String(a.kind), a.name)}{" "}
                    {offline ? "OFFLINE" : a.on ? "ON" : "OFF"}
                    {!offline && <em className={mode === "MANUAL" ? "manual" : "auto"}>{mode}</em>}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="sys-device">
            <div className="sys-tile">
              <SensorBoardIcon size={18} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Sensor Board</div>
                <UpdateAvailableChip kind="sensor" onOpen={openUpdates} />
                {sensorOnline == null ? (
                  <span className="sys-pill tone-none">NO STATUS</span>
                ) : (
                  <span className={`sys-pill ${sensorOnline ? "tone-ok" : "tone-critical"}`}>
                    {sensorOnline ? "ONLINE" : "OFFLINE"}
                  </span>
                )}
              </div>
              <div className="sys-device-sub">
                {[
                  sensorDevice?.ipAddress,
                  "DHT22 + MQ135",
                  pollAge ? `polled ${pollAge}` : null,
                  sensorDevice?.wifiSignalDbm != null
                    ? `${sensorDevice.wifiSignalDbm < 0 ? "−" : ""}${Math.abs(sensorDevice.wifiSignalDbm)} dBm`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Status not available"}
              </div>
            </div>
          </div>

          <div className="sys-device">
            <div className="sys-tile">
              <DropletIcon size={18} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Atlas EZO pH Probe</div>
                <span className={`sys-pill tone-${phPill.tone}`}>{phPill.label}</span>
              </div>
              <div className="sys-device-sub">
                Live{" "}
                <strong className="num">
                  {phFault ? "Fault" : phValue != null ? `${phValue.toFixed(2)} pH` : "—"}
                </strong>
                {phCal?.lastCalibratedAtUtc
                  ? ` · calibrated ${formatMonthDay(phCal.lastCalibratedAtUtc, timezone)}`
                  : ""}
                {phCal?.dueAtUtc ? ` · due ${formatMonthDay(phCal.dueAtUtc, timezone)}` : ""}
              </div>
            </div>
          </div>

          <div className="sys-device">
            <div className="sys-tile">
              <CameraOutlineIcon size={18} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Camera · live stream</div>
                <UpdateAvailableChip kind="camera" onOpen={openUpdates} />
                {cameraConfig ? (
                  <span className={`sys-pill ${cameraConfig.enabled ? "tone-stream" : "tone-none"}`}>
                    {cameraConfig.enabled ? "STREAM READY" : "DISABLED"}
                  </span>
                ) : (
                  <span className="sys-pill tone-none">NO STATUS</span>
                )}
              </div>
              <div className="sys-device-sub">
                {cameraConfig
                  ? [
                      cameraDevice?.ipAddress,
                      cameraConfig.streamWidth && cameraConfig.streamHeight
                        ? `${cameraConfig.streamWidth}×${cameraConfig.streamHeight}`
                        : null,
                      cameraConfig.streamFps != null ? `${cameraConfig.streamFps} fps` : null,
                      `${cameraConfig.totalStills} stills saved`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Status not available"}
              </div>
            </div>
          </div>
        </section>

        <section className="card sys-panel sys-topology">
          <header className="sys-panel-head">
            <h2>Network &amp; topology</h2>
            <span className="sys-panel-meta">{lanLabel ? `LAN ${lanLabel}` : "LAN not available"}</span>
          </header>

          <div className="sys-net-rows">
          <TopologyRow
            icon={<GlobeIcon size={16} color="#9BA6B5" />}
            title="Remote access"
            line2={
              <span className={tlsActive ? "tls-ok" : undefined}>
                {tlsActive ? "Secure connection · TLS active" : "Secure connection · TLS not available"}
              </span>
            }
            line3={addressDetailsOpen ? endpointHost : ""}
            pill={
              <span className={`sys-pill tone-${remoteAccess.tone === "connected" ? "ok" : remoteAccess.tone === "retry" ? "warn" : "critical"}`}>
                {remoteAccess.label}
              </span>
            }
          />

          <TopologyRow
            icon={<WifiIcon size={16} color="#9BA6B5" />}
            title="Server uplink"
            line2={[hostIp, systemStatus.wifiSsid].filter(Boolean).join(" · ") || "Status not available"}
            line3={
              systemStatus.wifiSignalDbm != null
                ? `2.4 GHz station · ${systemStatus.wifiSignalDbm < 0 ? "−" : ""}${Math.abs(systemStatus.wifiSignalDbm)} dBm`
                : hostIp
                  ? "Signal not available"
                  : "Status not available"
            }
            pill={
              hostIp || systemStatus.wifiSsid ? (
                <span className="sys-pill tone-ok">CONNECTED</span>
              ) : (
                <span className="sys-pill tone-none">NO STATUS</span>
              )
            }
          />

          <TopologyRow
            icon={<RouterIcon size={16} color="#9BA6B5" />}
            title="Local controller AP"
            line2="hydrotronics · 2.4 GHz · WPA2"
            line3="Client count not available"
            pill={<span className="sys-pill tone-none">ON AIR</span>}
          />

          <TopologyRow
            icon={<MonitorIcon size={16} color="#9BA6B5" />}
            title="Touchscreen kiosk"
            line2="800×480 display · local LAN"
            line3="Status not available"
            pill={
              <>
                <UpdateAvailableChip kind="kiosk" onOpen={openUpdates} />
                <span className="sys-pill tone-none">NO STATUS</span>
              </>
            }
          />
          </div>

          <div className="sys-services">
            <div className="sys-services-label">SERVICES</div>
            <div className="sys-services-line">
              {services.length > 0
                ? services.map((svc) => {
                    const running = svc.status === "running";
                    const degraded = svc.status === "degraded";
                    const dot = running ? "ok" : degraded ? "warn" : "critical";
                    const statusWord = running
                      ? "Healthy"
                      : degraded
                        ? "Degraded"
                        : svc.status === "stopped"
                          ? "Stopped"
                          : svc.status;
                    const port = /timer/i.test(svc.name) ? ` · :${timersPort}` : "";
                    return (
                      <span key={svc.name} className="sys-service">
                        <span className={`sys-svc-dot ${dot}`} />
                        {svc.name} · {statusWord}
                        {port}
                      </span>
                    );
                  })
                : (
                  <span className="sys-service">
                    <span className={`sys-svc-dot ${timersHealthy === false ? "warn" : timersHealthy ? "ok" : "none"}`} />
                    TimersService ·{" "}
                    {timersHealthy == null ? "Status not available" : timersHealthy ? "Healthy" : "Check"} · :
                    {timersPort}
                    <UpdateAvailableChip kind="timers" onOpen={openUpdates} />
                  </span>
                )}
              <span className="sys-service">
                <span
                  className={`sys-svc-dot ${
                    connectionStatus === "connected"
                      ? "live"
                      : connectionStatus === "connecting" || connectionStatus === "reconnecting"
                        ? "warn"
                        : "critical"
                  }`}
                />
                Live updates · {liveUpdatesLabel(connectionStatus)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
