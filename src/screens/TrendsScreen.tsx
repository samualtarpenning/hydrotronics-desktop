import React, { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import { HistoryPointDto } from "../types/api";
import { DEMO_HISTORY } from "../utils/demoData";
import { celsiusToFahrenheit } from "../utils/format";

type MetricKey = "airTempC" | "humidityPct" | "vpdKpa" | "ph";

const METRIC_META: Record<
  MetricKey,
  {
    label: string;
    unit: string;
    color: string;
    minY: number;
    maxY: number;
    ticks: number[];
    bandLow: number;
    bandHigh: number;
    transform?: (v: number) => number;
  }
> = {
  airTempC: {
    label: "Air temp",
    unit: "°F",
    color: "#FF9F0A",
    minY: 55,
    maxY: 85,
    ticks: [55, 65, 75, 85],
    bandLow: 65,
    bandHigh: 75,
    transform: celsiusToFahrenheit,
  },
  humidityPct: {
    label: "Humidity",
    unit: "%",
    color: "#32ADE6",
    minY: 10,
    maxY: 90,
    ticks: [10, 30, 50, 70, 90],
    bandLow: 50,
    bandHigh: 70,
  },
  vpdKpa: {
    label: "VPD",
    unit: "kPa",
    color: "#30D158",
    minY: 0,
    maxY: 1.6,
    ticks: [0, 0.4, 0.8, 1.2, 1.6],
    bandLow: 0.5,
    bandHigh: 1.1,
  },
  ph: {
    label: "pH",
    unit: "pH",
    color: "#BF5AF2",
    minY: 4.5,
    maxY: 7.5,
    ticks: [4.5, 5.5, 6.5, 7.5],
    bandLow: 5.5,
    bandHigh: 6.2,
  },
};

export const TrendsScreen: React.FC = () => {
  const { demoMode, api } = useApp();
  const [metric, setMetric] = useState<MetricKey>("humidityPct");
  const [hours, setHours] = useState<number>(24);
  const [points, setPoints] = useState<HistoryPointDto[]>(DEMO_HISTORY.humidityPct);

  useEffect(() => {
    if (demoMode) {
      setPoints(DEMO_HISTORY[metric] ?? []);
      return;
    }
    let cancelled = false;
    void api
      .getHistory(metric, hours)
      .then((res) => {
        if (!cancelled) setPoints(res);
      })
      .catch(() => {
        if (!cancelled) setPoints([]);
      });
    return () => {
      cancelled = true;
    };
  }, [demoMode, api, metric, hours]);

  const meta = METRIC_META[metric];
  const width = 920;
  const height = 340;
  const padL = 52;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yFor = (val: number) => {
    const clamped = Math.max(meta.minY, Math.min(meta.maxY, val));
    const ratio = (clamped - meta.minY) / (meta.maxY - meta.minY);
    return padT + plotH * (1 - ratio);
  };

  const validPoints = points
    .map((p, i) => {
      const raw = p.average ?? p.value;
      if (raw === null || raw === undefined) return null;
      const val = meta.transform ? meta.transform(raw) : raw;
      const x =
        points.length > 1
          ? padL + (i / (points.length - 1)) * plotW
          : padL + plotW / 2;
      return { x, y: yFor(val), val, ts: p.timestampUtc };
    })
    .filter((p): p is { x: number; y: number; val: number; ts: string } => p !== null);

  const polyline = validPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const bandTop = yFor(meta.bandHigh);
  const bandBottom = yFor(meta.bandLow);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div className="seg" style={{ height: 44 }}>
          {(Object.keys(METRIC_META) as MetricKey[]).map((k) => (
            <button
              key={k}
              type="button"
              className={`seg-btn ${metric === k ? "sel" : ""}`}
              onClick={() => setMetric(k)}
            >
              {METRIC_META[k].label}
            </button>
          ))}
        </div>

        <div className="seg" style={{ height: 44 }}>
          {[6, 12, 24, 72].map((h) => (
            <button
              key={h}
              type="button"
              className={`seg-btn num ${hours === h ? "sel" : ""}`}
              onClick={() => setHours(h)}
            >
              {h}h
            </button>
          ))}
        </div>
      </div>

      <section className="card" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>
              {meta.label} ({meta.unit}) · Last {hours} hours
            </h2>
            <div className="ter num" style={{ fontSize: 12, marginTop: 2 }}>
              Target band {meta.bandLow}–{meta.bandHigh} {meta.unit} · {validPoints.length} samples
            </div>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto" }}>
          {/* Target Band */}
          <rect
            x={padL}
            y={bandTop}
            width={plotW}
            height={Math.max(2, bandBottom - bandTop)}
            fill="rgba(48, 209, 88, 0.12)"
          />

          {/* Horizontal Grid + Ticks */}
          {meta.ticks.map((t) => {
            const y = yFor(t);
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#1E2631" strokeWidth="1" />
                <text x={padL - 10} y={y + 4} textAnchor="end" fill="#7A8596" fontSize="11">
                  {t}
                </text>
              </g>
            );
          })}

          {/* Series Path */}
          {validPoints.length > 1 && (
            <polyline
              fill="none"
              stroke={meta.color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />
          )}

          {validPoints.map((p, idx) => (
            <circle key={idx} cx={p.x} cy={p.y} r="3" fill={meta.color} />
          ))}
        </svg>
      </section>
    </div>
  );
};
