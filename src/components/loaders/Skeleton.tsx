import React from "react";

export const Skeleton: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  pill?: boolean;
}> = ({ className, style, pill }) => (
  <span className={`sk${pill ? " pill" : ""}${className ? ` ${className}` : ""}`} style={style} />
);

const KpiSkeleton: React.FC = () => (
  <section className="card skc lkpi">
    <Skeleton style={{ width: "55%", height: "calc(9px * var(--s))" }} />
    <Skeleton style={{ width: "42%", height: "calc(26px * var(--s))" }} />
    <Skeleton style={{ width: "72%", height: "calc(9px * var(--s))" }} />
  </section>
);

export const HomeSkeleton: React.FC = () => (
  <div className="home-page sk-page" aria-hidden="true">
    <div className="home-metrics">
      {Array.from({ length: 4 }).map((_, i) => (
        <section key={i} className="card skc home-metric">
          <Skeleton style={{ width: "40%", height: "calc(10px * var(--s))" }} />
          <Skeleton style={{ width: "48%", height: "calc(28px * var(--s))", marginTop: "calc(12px * var(--s))" }} />
          <Skeleton style={{ width: "70%", height: "calc(9px * var(--s))", marginTop: "calc(10px * var(--s))" }} />
          <Skeleton style={{ width: "100%", height: "calc(42px * var(--s))", marginTop: "calc(12px * var(--s))" }} />
          <div className="sk-daycells">
            {Array.from({ length: 14 }).map((__, j) => (
              <Skeleton key={j} />
            ))}
          </div>
        </section>
      ))}
    </div>
    <div className="home-secondary">
      {Array.from({ length: 4 }).map((_, i) => (
        <section key={i} className="card skc home-sec">
          <Skeleton style={{ width: "50%", height: "calc(10px * var(--s))" }} />
          <Skeleton style={{ width: "36%", height: "calc(22px * var(--s))", marginTop: "calc(10px * var(--s))" }} />
          <Skeleton style={{ width: "64%", height: "calc(9px * var(--s))", marginTop: "calc(8px * var(--s))" }} />
        </section>
      ))}
    </div>
    <section className="card skc home-relays">
      <Skeleton style={{ width: "28%", height: "calc(14px * var(--s))" }} />
      <div className="home-relay-grid" style={{ marginTop: "calc(14px * var(--s))" }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="home-relay">
            <Skeleton style={{ width: "55%", height: "calc(12px * var(--s))" }} />
            <Skeleton style={{ width: "30%", height: "calc(22px * var(--s))", marginTop: "calc(12px * var(--s))" }} />
            <Skeleton style={{ width: "70%", height: "calc(9px * var(--s))", marginTop: "calc(10px * var(--s))" }} />
          </div>
        ))}
      </div>
    </section>
  </div>
);

export const TrendsSkeleton: React.FC = () => (
  <div className="trends-page sk-page" aria-hidden="true">
    <div className="trends-bar">
      <Skeleton pill style={{ width: "calc(220px * var(--s))", height: "calc(32px * var(--s))" }} />
      <Skeleton pill style={{ width: "calc(180px * var(--s))", height: "calc(32px * var(--s))" }} />
      <span className="trends-grow" />
      <Skeleton pill style={{ width: "calc(110px * var(--s))", height: "calc(32px * var(--s))" }} />
    </div>
    <div className="trends-chips">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} pill style={{ width: "calc(88px * var(--s))", height: "calc(28px * var(--s))" }} />
      ))}
    </div>
    <div className="trends-main">
      <section className="card skc trends-chart-card">
        <Skeleton style={{ width: "42%", height: "calc(12px * var(--s))" }} />
        <Skeleton style={{ width: "100%", flex: 1, minHeight: "calc(240px * var(--s))", marginTop: "calc(14px * var(--s))" }} />
      </section>
      <div className="trends-side">
        <section className="card skc trends-panel">
          <Skeleton style={{ width: "46%", height: "calc(13px * var(--s))" }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} style={{ width: "100%", height: "calc(28px * var(--s))", marginTop: "calc(10px * var(--s))" }} />
          ))}
        </section>
        <section className="card skc trends-panel">
          <Skeleton style={{ width: "58%", height: "calc(13px * var(--s))" }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} style={{ width: "100%", height: "calc(16px * var(--s))", marginTop: "calc(10px * var(--s))" }} />
          ))}
        </section>
      </div>
    </div>
  </div>
);

export const ReportsLibrarySkeleton: React.FC = () => (
  <div className="rpt-page sk-page" aria-hidden="true">
    <div className="rpt-bar">
      <Skeleton style={{ width: "calc(360px * var(--s))", height: "calc(42px * var(--s))", borderRadius: "calc(12px * var(--s))" }} />
      <Skeleton pill style={{ width: "calc(90px * var(--s))", height: "calc(38px * var(--s))" }} />
      <Skeleton pill style={{ width: "calc(140px * var(--s))", height: "calc(38px * var(--s))" }} />
      <Skeleton pill style={{ width: "calc(120px * var(--s))", height: "calc(38px * var(--s))" }} />
    </div>
    <div className="rpt-lib">
      {(["left", "right"] as const).map((column) => (
        <div key={column} className="rpt-col">
          {Array.from({ length: 3 }).map((_, i) => (
            <section key={i} className="card skc rpt-grp">
              <Skeleton style={{ width: "40%", height: "calc(14px * var(--s))", marginBottom: "calc(12px * var(--s))" }} />
              {Array.from({ length: 4 }).map((__, j) => (
                <div key={j} className="sk-rpt-row">
                  <Skeleton style={{ width: "calc(36px * var(--s))", height: "calc(12px * var(--s))" }} />
                  <Skeleton style={{ width: "70%", height: "calc(12px * var(--s))" }} />
                  <Skeleton pill style={{ width: "calc(92px * var(--s))", height: "calc(18px * var(--s))" }} />
                </div>
              ))}
            </section>
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const ReportViewerSkeleton: React.FC = () => (
  <div className="lmain" aria-hidden="true">
    <div className="lleft">
      <div className="lkpis">
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
      </div>
      <section className="card skc lchart">
        <div className="hd">
          <Skeleton style={{ width: "calc(300px * var(--s))", height: "calc(14px * var(--s))" }} />
          <Skeleton pill style={{ width: "calc(220px * var(--s))", height: "calc(12px * var(--s))" }} />
        </div>
        <div className="hm">
          <div className="yl">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} />
            ))}
          </div>
          <div className="grid">
            {Array.from({ length: 24 * 7 }).map((_, i) => (
              <Skeleton key={i} />
            ))}
          </div>
          <div />
          <div className="xl">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} />
            ))}
          </div>
        </div>
      </section>
      <section className="card skc ltable">
        <Skeleton style={{ width: "calc(180px * var(--s))", height: "calc(14px * var(--s))", marginBottom: "calc(4px * var(--s))" }} />
        <div className="lrow h">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} />
          ))}
        </div>
        {Array.from({ length: 3 }).map((_, r) => (
          <div key={r} className="lrow">
            {Array.from({ length: 7 }).map((__, i) => (
              <Skeleton key={i} />
            ))}
          </div>
        ))}
      </section>
    </div>
    <div className="lside">
      <section className="card skc sp">
        <Skeleton style={{ width: "30%", height: "calc(14px * var(--s))" }} />
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="lfield">
            <Skeleton style={{ width: "28%", height: "calc(8px * var(--s))" }} />
            <Skeleton className="inp" />
          </div>
        ))}
      </section>
      <section className="card skc sp">
        <Skeleton style={{ width: "26%", height: "calc(14px * var(--s))" }} />
        <div className="lfield" style={{ flexDirection: "row", gap: "calc(10px * var(--s))" }}>
          <Skeleton className="inp" style={{ flex: 1 }} />
          <Skeleton className="inp" style={{ flex: 1 }} />
        </div>
      </section>
      <section className="card skc sp" style={{ flex: 1 }}>
        <Skeleton style={{ width: "44%", height: "calc(14px * var(--s))" }} />
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="lfield">
            <Skeleton style={{ width: "24%", height: "calc(8px * var(--s))" }} />
            <Skeleton className="inp" />
          </div>
        ))}
        <Skeleton style={{ height: "calc(36px * var(--s))", marginTop: "calc(16px * var(--s))", borderRadius: "calc(10px * var(--s))" }} />
      </section>
    </div>
  </div>
);

export const SystemSkeleton: React.FC = () => (
  <div className="system-page sk-page" aria-hidden="true">
    <div className="system-row overview">
      {Array.from({ length: 3 }).map((_, i) => (
        <section key={i} className="card sys-card skc">
          <Skeleton style={{ width: "40%", height: "calc(11px * var(--s))" }} />
          <Skeleton style={{ width: "62%", height: "calc(28px * var(--s))", marginTop: "calc(16px * var(--s))" }} />
          <Skeleton style={{ width: "80%", height: "calc(10px * var(--s))", marginTop: "calc(14px * var(--s))" }} />
          <Skeleton style={{ width: "70%", height: "calc(10px * var(--s))", marginTop: "calc(8px * var(--s))" }} />
        </section>
      ))}
    </div>
    <div className="system-row metrics">
      {Array.from({ length: 3 }).map((_, i) => (
        <section key={i} className="card sys-card skc">
          <Skeleton style={{ width: "36%", height: "calc(11px * var(--s))" }} />
          <Skeleton style={{ width: "44%", height: "calc(26px * var(--s))", marginTop: "calc(14px * var(--s))" }} />
          <Skeleton pill style={{ width: "100%", height: "calc(8px * var(--s))", marginTop: "calc(16px * var(--s))" }} />
        </section>
      ))}
    </div>
    <section className="card sys-card skc">
      <Skeleton style={{ width: "24%", height: "calc(13px * var(--s))" }} />
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="sk-sys-device">
          <Skeleton style={{ width: "calc(36px * var(--s))", height: "calc(36px * var(--s))", borderRadius: "calc(10px * var(--s))" }} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ width: "40%", height: "calc(12px * var(--s))" }} />
            <Skeleton style={{ width: "70%", height: "calc(10px * var(--s))", marginTop: "calc(8px * var(--s))" }} />
          </div>
        </div>
      ))}
    </section>
  </div>
);

export const ControlsSkeleton: React.FC = () => (
  <div
    className="controls-grid sk-page"
    style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}
    aria-hidden="true"
  >
    {Array.from({ length: 4 }).map((_, i) => (
      <section key={i} className="card skc" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <Skeleton style={{ width: "42%", height: "calc(16px * var(--s))" }} />
          <Skeleton pill style={{ width: "calc(72px * var(--s))", height: "calc(22px * var(--s))" }} />
        </div>
        <Skeleton style={{ width: "100%", height: "calc(40px * var(--s))", borderRadius: "calc(10px * var(--s))" }} />
        <Skeleton style={{ width: "100%", height: "calc(40px * var(--s))", borderRadius: "calc(10px * var(--s))" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
          {Array.from({ length: 4 }).map((__, j) => (
            <Skeleton key={j} style={{ height: "calc(38px * var(--s))", borderRadius: "calc(9px * var(--s))" }} />
          ))}
        </div>
      </section>
    ))}
  </div>
);
