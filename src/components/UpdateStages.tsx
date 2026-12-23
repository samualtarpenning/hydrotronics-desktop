import React from "react";
import { CheckCircleIcon, HourglassIcon } from "./Icons";
import { STEPPER_STAGES, stepperIndex } from "../utils/updates";

export const UpdateStages: React.FC<{
  stage: string;
  percent: number | null;
}> = ({ stage, percent }) => {
  const current = stepperIndex(stage);
  const stages = STEPPER_STAGES.filter(
    (item) => item.id !== "waiting-safe-state" || stage === "waiting-safe-state"
  );
  const finished = stage === "done" || stage === "succeeded";

  return (
    <div className="upd-stages" aria-hidden="true">
      {stages.map((item, i) => {
        const idx = stepperIndex(item.id);
        const past = current > idx || finished;
        const now = current === idx;
        let label = item.label;
        if (now && item.id === "downloading" && percent != null) label = `Downloading ${Math.round(percent)}%`;
        if (now && item.id === "installing" && percent != null) label = `Installing ${Math.round(percent)}%`;
        return (
          <React.Fragment key={item.id}>
            {i > 0 && <span className={`upd-stgline${past || now ? " past" : ""}`} />}
            <span className={`upd-stg${past ? " past" : ""}${now ? " now" : ""}${item.id === "waiting-safe-state" ? " wait" : ""}`}>
              <span className="m">
                {past ? <CheckCircleIcon size={10} /> : now && item.id === "waiting-safe-state" ? <HourglassIcon size={10} /> : now ? <span className="upd-spin" /> : null}
              </span>
              {label}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
};
