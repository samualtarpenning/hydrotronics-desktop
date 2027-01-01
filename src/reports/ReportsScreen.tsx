import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import { formatDateTimeLocalInput } from "../utils/format";
import { REPORT_BY_ID, REPORT_CATALOG, REPORT_GROUPS, isReportId } from "./catalog";
import { buildReportView, liveAvailability } from "./definitions";
import { downloadCsv, toCsv } from "./display";
import {
  CATEGORY_FILTERS,
  RELAY_FILTERS,
  SEVERITY_FILTERS,
  reportFilterSpec,
  reportSupports,
} from "./filters";
import { buildReportFixtureBundle, REPORT_FIXTURE_NOW } from "./fixtures";
import { loadCapabilities } from "../api/reportSources";
import { ReportChart } from "./ReportChart";
import { ReportForms } from "./ReportForms";
import { ReportTable } from "./ReportTable";
import { LoadingBoundary } from "../components/loaders/LoadingBoundary";
import { ReportsLibrarySkeleton, ReportViewerSkeleton } from "../components/loaders/Skeleton";
import { BusyButton } from "../components/loaders/BusyButton";
import { REPORT_LOAD_TIMEOUT_MS, withTimeout } from "./loadTimeout";
import { emptyBundle, loadLiveBundle } from "./reportsClient";
import { buildRange, canShiftForward, clampRangeToNow, previousRange, resolveReportTimeZone, shiftAnchor } from "./time";
import { PhaseFilter, RangeMode, ReportBundle, ReportFilters, ReportId } from "./types";
import "./reports.css";

type LibraryFilter = "all" | "available" | "needs-data";

function readReportParam(): ReportId | null {
  const raw = new URLSearchParams(window.location.search).get("report");
  return isReportId(raw) ? raw : null;
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export const ReportsScreen: React.FC = () => {
  const { demoMode, api, serverTimeZone, systemTime, showToast } = useApp();
  const { serverClock } = useClock();
  const timezone = resolveReportTimeZone(serverTimeZone);
  const nowUtc = demoMode ? REPORT_FIXTURE_NOW : (systemTime?.utcNow ?? serverClock.toISOString());
  const [retryToken, setRetryToken] = useState(0);
  const nowRef = useRef(nowUtc);
  nowRef.current = nowUtc;
  const initialReport = readReportParam();
  const [reportId, setReportId] = useState<ReportId | null>(initialReport);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [mode, setMode] = useState<RangeMode>(
    initialReport === "R01" || initialReport === "R09" || initialReport === "R14" ? "day" : initialReport ? "week" : "day"
  );
  const [anchorUtc, setAnchorUtc] = useState(nowUtc);
  const anchoredToServer = useRef(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [phase, setPhase] = useState<PhaseFilter>("all");
  const [metrics, setMetrics] = useState<string[]>(["temperature", "humidity", "vpd"]);
  const [relays, setRelays] = useState<string[]>(RELAY_FILTERS.map((item) => item.id));
  const [severities, setSeverities] = useState<string[]>(SEVERITY_FILTERS.map((item) => item.id));
  const [categories, setCategories] = useState<string[]>(CATEGORY_FILTERS.map((item) => item.id));
  const [devices, setDevices] = useState<string[]>([]);
  const [comparePrevious, setComparePrevious] = useState(true);
  const [bundle, setBundle] = useState<ReportBundle | null>(demoMode ? buildReportFixtureBundle() : null);
  const [previousBundle, setPreviousBundle] = useState<ReportBundle | null>(demoMode ? buildReportFixtureBundle() : null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!demoMode);
  const [showSchedule, setShowSchedule] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);

  const range = useMemo(() => {
    const built = buildRange(mode, anchorUtc, timezone, customFrom || undefined, customTo || undefined);
    return clampRangeToNow(built, nowRef.current, timezone);
  }, [mode, anchorUtc, timezone, customFrom, customTo]);
  const canGoForward = canShiftForward(anchorUtc, mode, nowUtc, timezone);

  const filters: ReportFilters = useMemo(
    () => ({
      phase,
      metrics,
      comparePrevious: Boolean(reportId && reportSupports(reportId, "compare") && comparePrevious),
      relays,
      severities,
      categories,
      devices,
    }),
    [phase, metrics, comparePrevious, relays, severities, categories, devices, reportId]
  );

  useEffect(() => {
    if (demoMode || anchoredToServer.current || !systemTime?.utcNow) return;
    anchoredToServer.current = true;
    setAnchorUtc(systemTime.utcNow);
  }, [demoMode, systemTime?.utcNow]);

  useEffect(() => {
    if (demoMode) return;
    void loadCapabilities(api);
  }, [demoMode, api]);

  useEffect(() => {
    if (demoMode) {
      const fixture = { ...buildReportFixtureBundle(), timezone, nowUtc };
      setBundle(fixture);
      setPreviousBundle(fixture);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const generation = retryToken;
    setLoading(true);
    setLoadError(null);
    const prev = previousRange(range, timezone);
    const loadedAt = nowRef.current;
    const jobs = [loadLiveBundle(api, range.fromUtc, range.toUtc, loadedAt, timezone)];
    if (filters.comparePrevious) {
      jobs.push(loadLiveBundle(api, prev.fromUtc, prev.toUtc, loadedAt, timezone));
    }
    void withTimeout(Promise.all(jobs), REPORT_LOAD_TIMEOUT_MS, "Timed out loading live report data")
      .then(([next, previous]) => {
        if (!cancelled) {
          setBundle(next);
          setPreviousBundle(previous ?? next);
          setLoadError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setBundle(emptyBundle(loadedAt, timezone));
          setPreviousBundle(null);
          setLoadError(error instanceof Error ? error.message : "Could not load report data");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    void generation;
  }, [demoMode, api, range.fromUtc, range.toUtc, timezone, filters.comparePrevious, retryToken]);

  const availabilityOf = (id: ReportId) => liveAvailability(id, bundle);

  const visible = REPORT_CATALOG.filter((entry) => {
    const hay = `${entry.id} ${entry.title} ${entry.libraryNote} ${entry.missing ?? ""}`.toLowerCase();
    if (query && !hay.includes(query.toLowerCase())) return false;
    const availability = availabilityOf(entry.id);
    if (filter === "available") return availability === "available";
    if (filter === "needs-data") return availability === "needs-data";
    return true;
  });

  const availableCount = REPORT_CATALOG.filter((entry) => availabilityOf(entry.id) === "available").length;
  const needsCount = REPORT_CATALOG.length - availableCount;

  const view = useMemo(() => {
    if (!reportId || !bundle) return null;
    return buildReportView(reportId, bundle, range, filters, previousBundle);
  }, [reportId, bundle, previousBundle, range, filters]);

  const openReport = (id: ReportId) => {
    setReportId(id);
    const entry = REPORT_BY_ID[id];
    setMode(entry.id === "R01" || entry.id === "R09" || entry.id === "R14" ? "day" : "week");
    const spec = reportFilterSpec(id);
    if (spec.metrics) setMetrics(spec.metrics.map((item) => item.id));
    setDevices([]);
    const url = new URL(window.location.href);
    url.searchParams.set("report", id);
    window.history.replaceState({}, "", url);
  };

  const closeReport = () => {
    setReportId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("report");
    window.history.replaceState({}, "", url);
  };

  if (!reportId) {
    return (
      <div className="rpt-page">
        <div className="rpt-bar">
          <label className="rpt-search">
            <span className="rpt-search-ico" aria-hidden>
              ⌕
            </span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search reports…"
              aria-label="Search reports"
            />
          </label>
          <div className="rpt-chips">
            <button type="button" className={`rpt-chip${filter === "all" ? " sel" : ""}`} onClick={() => setFilter("all")}>
              All <b>{REPORT_CATALOG.length}</b>
            </button>
            <button
              type="button"
              className={`rpt-chip${filter === "available" ? " sel" : ""}`}
              onClick={() => setFilter("available")}
            >
              <i className="ok" />
              Available now <b>{availableCount}</b>
            </button>
            <button
              type="button"
              className={`rpt-chip${filter === "needs-data" ? " sel" : ""}`}
              onClick={() => setFilter("needs-data")}
            >
              <i className="nd" />
              Needs data <b>{needsCount}</b>
            </button>
          </div>
          <span className="rpt-grow" />
          <button type="button" className="rpt-sched" onClick={() => setShowSchedule((value) => !value)}>
            Scheduled reports <span>· 0 active</span>
          </button>
        </div>
        {showSchedule && (
          <section className="card rpt-sched-panel">
            <h3>Scheduled reports</h3>
            <p>Scheduled delivery needs backend work. No report jobs can be saved until the API supports them.</p>
          </section>
        )}
        {loading ? (
          <LoadingBoundary state="loading" skeleton={<ReportsLibrarySkeleton />} label="Loading reports…" overlay={false}>
            {null}
          </LoadingBoundary>
        ) : (
        <div className="rpt-lib">
          {(["left", "right"] as const).map((column) => (
            <div key={column} className="rpt-col">
              {REPORT_GROUPS.filter((group) => group.column === column).map((group) => {
                const reports = group.reports.filter((entry) => visible.some((item) => item.id === entry.id));
                if (reports.length === 0) return null;
                const avail = reports.filter((entry) => availabilityOf(entry.id) === "available").length;
                return (
                  <section key={group.id} className="card rpt-grp">
                    <h3>
                      {group.label}
                      <small>
                        {avail} of {reports.length} available now
                      </small>
                    </h3>
                    {reports.map((entry) => {
                      const availability = availabilityOf(entry.id);
                      const ok = availability === "available";
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={`rpt-row${ok ? "" : " nd"}`}
                          onClick={() => openReport(entry.id)}
                        >
                          <span className="id num">{entry.id}</span>
                          <span className="nm">{entry.title}</span>
                          <span className="why">{ok ? entry.libraryNote : entry.missing}</span>
                          <span className={`av ${ok ? "ok" : "nd"}`}>
                            <i />
                            {ok ? "Available now" : "Needs data"}
                          </span>
                        </button>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          ))}
        </div>
        )}
      </div>
    );
  }

  const entry = REPORT_BY_ID[reportId];
  const availability = availabilityOf(reportId);
  const spec = reportFilterSpec(reportId);
  const needsData = Boolean(view?.empty);
  const deviceOptions = (bundle?.devices ?? []).map((device) => ({ id: device.id, label: device.name }));

  return (
    <div className="rpt-page">
      <div className="rpt-vbar">
        <button type="button" className="rpt-back" onClick={closeReport}>
          ‹ All reports
        </button>
        <div className="rpt-vtitle">
          <span className="k">
            {entry.groupLabel} · {entry.id}
          </span>
          <h2>
            {entry.title}{" "}
            <span className={`av ${availability === "available" ? "ok" : "nd"}`}>
              <i />
              {availability === "available" ? "Available now" : "Needs data"}
            </span>
          </h2>
        </div>
        <span className="rpt-grow" />
        <div className="rpt-datenav">
          <button type="button" onClick={() => setAnchorUtc(shiftAnchor(anchorUtc, mode, -1, timezone))}>
            ‹
          </button>
          <span className="num">{range.label}</span>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => setAnchorUtc(shiftAnchor(anchorUtc, mode, 1, timezone))}
          >
            ›
          </button>
        </div>
        <div className="rpt-seg">
          {(["day", "week", "month", "custom"] as RangeMode[]).map((item) => (
            <button
              key={item}
              type="button"
              className={mode === item ? "sel" : ""}
              onClick={() => {
                setMode(item);
                if (item === "custom" && !customFrom) {
                  setCustomFrom(formatDateTimeLocalInput(new Date(range.fromUtc), timezone));
                  setCustomTo(formatDateTimeLocalInput(new Date(range.toUtc), timezone));
                }
              }}
            >
              {item === "custom" ? "Custom…" : item === "day" ? "Day" : item === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>

      {loadError && !loading && (
        <div className="rpt-status bad">
          {loadError}{" "}
          <button type="button" className="rpt-retry" onClick={() => setRetryToken((value) => value + 1)}>
            Retry
          </button>
        </div>
      )}

      {loading && (
        <LoadingBoundary
          state="loading"
          skeleton={<ReportViewerSkeleton />}
          label="Loading report…"
        >
          {null}
        </LoadingBoundary>
      )}

      {!loading && view && (
        <div className="rpt-vmain">
          <div className="rpt-vleft">
            {needsData && view.empty ? (
              <section className="rpt-empty-wrap">
                <div className="card rpt-empty">
                  <h3>{view.empty.heading}</h3>
                  <p className="will">{view.empty.willShow}</p>
                  <p className="missing">{view.empty.missing}</p>
                  <p>{view.empty.detail}</p>
                </div>
              </section>
            ) : (
              <>
                {view.limitation && <div className="rpt-limit">{view.limitation}</div>}
                <div className="rpt-kpis">
                  {view.kpis.map((item) => (
                    <section key={item.label} className="card rpt-kpi">
                      <small>{item.label}</small>
                      <b className={`num ${item.tone ?? ""}`}>
                        {item.value}
                        {item.unit ? <em>{item.unit}</em> : null}
                      </b>
                      <span>{item.hint}</span>
                    </section>
                  ))}
                </div>
                <section className="card rpt-chart">
                  <div className="h">
                    <h3>{view.chart.title}</h3>
                    <div className="legend">
                      {view.chart.legend.map((item) => (
                        <span key={item.label}>
                          <i className={item.kind} style={{ background: item.color, borderColor: item.color }} />
                          {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="plot">
                    <ReportChart chart={view.chart} />
                  </div>
                </section>
                <ReportTable key={view.id} table={view.table} />
                <ReportForms
                  reportId={reportId!}
                  api={api}
                  demoMode={demoMode}
                  wattage={
                    bundle?.wattage
                      ? {
                          lights: bundle.wattage.lights,
                          pump: bundle.wattage.pump,
                          fan: bundle.wattage.fan,
                          exhaust: bundle.wattage.exhaust,
                        }
                      : null
                  }
                  onSaved={() => setRetryToken((value) => value + 1)}
                />
              </>
            )}
          </div>
          <div className="rpt-vside">
            <section className="card rpt-side">
              <h3>Filters</h3>
              <label>
                Date range
                <div className="inp num">{range.label}</div>
              </label>
              {mode === "custom" && (
                <div className="two">
                  <label>
                    From
                    <input type="datetime-local" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
                  </label>
                  <label>
                    To
                    <input type="datetime-local" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
                  </label>
                </div>
              )}
              {spec.kinds.includes("phase") && (
                <label>
                  Phase
                  <div className="seg3">
                    {(["all", "day", "night"] as PhaseFilter[]).map((item) => (
                      <button key={item} type="button" className={phase === item ? "sel" : ""} onClick={() => setPhase(item)}>
                        {item === "all" ? "All" : item === "day" ? "Day" : "Night"}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("metrics") && spec.metrics && (
                <label>
                  Metrics
                  <div className="rpt-filter-chips">
                    {spec.metrics.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={metrics.includes(item.id) ? "sel" : ""}
                        onClick={() => setMetrics((current) => toggleValue(current, item.id))}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("relays") && (
                <label>
                  Relays
                  <div className="rpt-filter-chips">
                    {RELAY_FILTERS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={relays.includes(item.id) ? "sel" : ""}
                        onClick={() => setRelays((current) => toggleValue(current, item.id))}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("severity") && (
                <label>
                  Severity
                  <div className="rpt-filter-chips">
                    {SEVERITY_FILTERS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={severities.includes(item.id) ? "sel" : ""}
                        onClick={() => setSeverities((current) => toggleValue(current, item.id))}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("category") && (
                <label>
                  Category
                  <div className="rpt-filter-chips">
                    {CATEGORY_FILTERS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={categories.includes(item.id) ? "sel" : ""}
                        onClick={() => setCategories((current) => toggleValue(current, item.id))}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("devices") && (
                <label>
                  Devices
                  <div className="rpt-filter-chips">
                    {(deviceOptions.length ? deviceOptions : [{ id: "all", label: "All devices" }]).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={devices.length === 0 || devices.includes(item.id) ? "sel" : ""}
                        onClick={() =>
                          setDevices((current) => {
                            if (item.id === "all") return [];
                            const base = current.length ? current : deviceOptions.map((device) => device.id);
                            return toggleValue(base, item.id);
                          })
                        }
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </label>
              )}
              {spec.kinds.includes("compare") && (
                <label className="tog">
                  <span>Compare with previous {mode === "week" ? "week" : "day"}</span>
                  <button
                    type="button"
                    className={`sw${comparePrevious ? " on" : ""}`}
                    aria-pressed={comparePrevious}
                    onClick={() => setComparePrevious((value) => !value)}
                  />
                </label>
              )}
            </section>
            <section className="card rpt-side">
              <h3>Export</h3>
              <div className="exp">
                <button type="button" disabled title={needsData ? "There's no data yet" : "PDF export needs backend work"}>
                  Export PDF
                </button>
                <BusyButton
                  type="button"
                  disabled={needsData}
                  busy={exporting}
                  busyLabel="Exporting CSV…"
                  saved={exported}
                  savedLabel="Exported"
                  title={needsData ? "There's no data yet" : "Export CSV from the values on this report"}
                  onClick={() => {
                    if (!view || needsData || exporting) return;
                    setExporting(true);
                    setExported(false);
                    window.setTimeout(() => {
                      downloadCsv(`${entry.id}-${entry.title.replace(/\s+/g, "-").toLowerCase()}.csv`, toCsv(view.csvHeaders, view.csvRows));
                      showToast("CSV exported from the values on this report.");
                      setExporting(false);
                      setExported(true);
                      window.setTimeout(() => setExported(false), 1500);
                    }, 350);
                  }}
                >
                  Export CSV
                </BusyButton>
              </div>
              <p className="note">
                {needsData
                  ? "There's no data yet. CSV and PDF stay disabled until this report has recorded values."
                  : "CSV uses the recorded values on this report. PDF export needs backend work."}
              </p>
            </section>
            <section className="card rpt-side">
              <h3>
                Schedule report <small>Weekly PDF</small>
              </h3>
              <div className="two">
                <label>
                  Repeat
                  <div className="inp">Weekly</div>
                </label>
                <label>
                  Day
                  <div className="inp">Monday</div>
                </label>
              </div>
              <div className="two">
                <label>
                  Time
                  <div className="inp num">7:00 AM</div>
                </label>
                <label>
                  Format
                  <div className="seg3">
                    <span className="sel">PDF</span>
                    <span>CSV</span>
                  </div>
                </label>
              </div>
              <label>
                Covers
                <div className="inp">Previous 7 days</div>
              </label>
              <button
                type="button"
                className="primary"
                disabled={needsData}
                title={needsData ? "There's no data yet" : "Scheduled delivery needs backend work"}
                onClick={() => showToast("Scheduled delivery needs backend work.")}
              >
                Save schedule
              </button>
              <p className="note">Scheduled delivery needs backend work.</p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
