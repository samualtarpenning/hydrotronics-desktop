import React from "react";
import { useApp } from "../context/AppContext";
import {
  CameraOutlineIcon,
  ChipIcon,
  ClockIcon,
  CloudOutlineIcon,
  CpuIcon,
  DiskIcon,
  DropletIcon,
  LinkIcon,
  MemoryIcon,
  MonitorIcon,
  RouterIcon,
  SensorBoardIcon,
  ServerIcon,
  WifiIcon,
} from "../components/Icons";
import {
  connectionDotColor,
  connectionTone,
  signalRHubServiceLabel,
  systemConnectionHeroLabel,
  tunnelStatusPill,
} from "../utils/connectionStatus";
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
  hubPathFromUrl,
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

export const SystemScreen: React.FC = () => {
  const {
    signalRState,
    systemStatus,
    systemTime,
    serverClock,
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
  } = useApp();

  const connected = signalRState === "Connected";
  const tone = connectionTone(signalRState);
  const timezone = systemTime?.timezone ?? systemStatus.timezone ?? systemStatus.time?.timezone;
  const hostIp = systemStatus.ipAddresses?.[0];
  const stale = systemStatus.hostMetricsStale === true;
  const staleLabel = stale ? staleMetricsLabel(systemStatus.hostMetricsCollectedUtc, serverClock) : null;
  const hostMeta = staleLabel ?? hostIp ?? "—";

  const displayApiBaseUrl = config.displayApiBaseUrl || config.apiBaseUrl;
  const displaySignalrHubUrl = config.displaySignalrHubUrl || config.signalrHubUrl;
  const endpointHost =
    hostnameFromUrl(displayApiBaseUrl) !== "—"
      ? hostnameFromUrl(displayApiBaseUrl)
      : typeof settings.network?.cloudflareHostname === "string"
        ? settings.network.cloudflareHostname
        : "—";
  const hubPath = hubPathFromUrl(displaySignalrHubUrl);
  const tlsActive = isHttpsUrl(displayApiBaseUrl);

  const versionHero = formatVersionHero(systemStatus.version);
  const buildMeta = extractBuildMetadata(systemStatus.version);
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
  const phPill = phCalibrationPill(phCal?.status);
  const phValue = readings.ph;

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

  const tunnel = tunnelStatusPill(signalRState);
  const services = systemStatus.services ?? [];

  const cpuBarFill =
    systemStatus.cpuLoadPercent == null ? "empty" : "cpu";
  const memBarFill =
    mem == null ? "empty" : memPill?.tone === "critical" ? "critical" : memPill?.tone === "warn" ? "warn" : "ok";
  const diskBarFill =
    disk == null ? "empty" : diskPill?.tone === "critical" ? "critical" : diskPill?.tone === "warn" ? "warn" : "ok";

  return (
    <div className="system-page">
      <div className="system-row overview">
        <section className="card sys-card">
          <header className="sys-card-head">
            <LinkIcon size={16} color="#7A8596" />
            <span>CONNECTION</span>
            <span className="sys-card-meta">Remote · Cloudflare</span>
          </header>
          <div className="sys-hero-row">
            <span
              className="sys-hero-dot"
              style={{
                background: connectionDotColor(signalRState),
                boxShadow: `0 0 0 3px ${connectionDotColor(signalRState)}47`,
              }}
            />
            <div className={`sys-hero-title tone-${tone}`}>{systemConnectionHeroLabel(signalRState)}</div>
          </div>
          {!connected && <div className="sys-last-known">Last known</div>}
          <KvRow label="Live hub" value={hubPath} />
          <KvRow label="Endpoint" value={endpointHost} />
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
        </section>

        <section className="card sys-card">
          <header className="sys-card-head">
            <ServerIcon size={16} color="#7A8596" />
            <span>SERVER RUNTIME</span>
            <HealthBadge pill={healthPill} />
          </header>
          <div className="sys-hero-row runtime">
            <div className="sys-hero-title num">{versionHero}</div>
            {buildMeta && <span className="sys-build-chip">build {buildMeta}</span>}
          </div>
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
            <span>CPU · SERVER PI</span>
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
            <span>MEMORY · SERVER PI</span>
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
            <span>DISK · SERVER PI</span>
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
                  <div className="sys-device-name">ESP8266 4-Relay Controller</div>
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
                    relayDevice?.name ?? "Tent Relays",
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
                <div className="sys-device-name">ESP8266 Sensor Board</div>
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
                  {phValue != null ? `${phValue.toFixed(2)} pH` : "—"}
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
                <div className="sys-device-name">Camera Pi · mediamtx + rpicam</div>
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

        <section className="card sys-panel">
          <header className="sys-panel-head">
            <h2>Network &amp; topology</h2>
            <span className="sys-panel-meta">{lanLabel ? `LAN ${lanLabel}` : "LAN not available"}</span>
          </header>

          <div className="sys-net-row">
            <div className="sys-tile sm">
              <CloudOutlineIcon size={16} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Remote tunnel</div>
                <span className={`sys-pill tone-${tunnel.tone === "connected" ? "ok" : tunnel.tone === "retry" ? "warn" : "critical"}`}>
                  {tunnel.label}
                </span>
              </div>
              <div className="sys-device-sub">
                Cloudflare ·{" "}
                <span className={tlsActive ? "tls-ok" : undefined}>
                  {tlsActive ? "TLS active" : "TLS not available"}
                </span>
              </div>
              <div className="sys-device-sub dim">{endpointHost}</div>
            </div>
          </div>

          <div className="sys-net-row">
            <div className="sys-tile sm">
              <WifiIcon size={16} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Server Pi uplink</div>
                {hostIp || systemStatus.wifiSsid ? (
                  <span className="sys-pill tone-ok">CONNECTED</span>
                ) : (
                  <span className="sys-pill tone-none">NO STATUS</span>
                )}
              </div>
              <div className="sys-device-sub">
                {[hostIp, systemStatus.wifiSsid].filter(Boolean).join(" · ") || "Status not available"}
              </div>
              <div className="sys-device-sub dim">
                {systemStatus.wifiSignalDbm != null
                  ? `2.4 GHz station · ${systemStatus.wifiSignalDbm < 0 ? "−" : ""}${Math.abs(systemStatus.wifiSignalDbm)} dBm`
                  : hostIp
                    ? "Signal not available"
                    : "Status not available"}
              </div>
            </div>
          </div>

          <div className="sys-net-row">
            <div className="sys-tile sm">
              <RouterIcon size={16} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Local controller AP</div>
                <span className="sys-pill tone-none">ON AIR</span>
              </div>
              <div className="sys-device-sub">hydrotronics · 2.4 GHz · WPA2</div>
              <div className="sys-device-sub dim">Client count not available</div>
            </div>
          </div>

          <div className="sys-net-row">
            <div className="sys-tile sm">
              <MonitorIcon size={16} color="#9BA6B5" />
            </div>
            <div className="sys-device-body">
              <div className="sys-device-title-row">
                <div className="sys-device-name">Touchscreen kiosk</div>
                <span className="sys-pill tone-none">NO STATUS</span>
              </div>
              <div className="sys-device-sub">800×480 display · local LAN</div>
              <div className="sys-device-sub dim">Status not available</div>
            </div>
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
                  </span>
                )}
              <span className="sys-service">
                <span
                  className={`sys-svc-dot ${
                    signalRState === "Connected" ? "hub" : tone === "retry" ? "warn" : "critical"
                  }`}
                />
                SignalR hub · {signalRHubServiceLabel(signalRState)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
