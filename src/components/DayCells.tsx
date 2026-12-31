import React from "react";
import { DayCell } from "../utils/homeMetrics";

export const DayCells: React.FC<{ cells: DayCell[] }> = ({ cells }) => {
  const shown = cells.length === 14 ? cells : Array.from({ length: 14 }, (_, i) => cells[i] ?? { date: "", tone: "none" as const, today: i === 13 });
  return (
    <div className="home-bars">
      <div className="home-cells" aria-label="14-day target history">
        {shown.map((cell, i) => (
          <i
            key={`${cell.date}-${i}`}
            className={`${cell.tone === "ok" ? "" : cell.tone === "warn" ? "a" : cell.tone === "crit" ? "bad" : "g"}${
              cell.today ? " today" : ""
            }`}
            title={cell.date || undefined}
          />
        ))}
      </div>
      <div className="home-cells-label">
        <span>14 days</span>
        <span>Today</span>
      </div>
    </div>
  );
};
