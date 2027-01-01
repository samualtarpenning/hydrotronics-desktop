import React, { useState } from "react";
import {
  changeStage,
  createDose,
  createHarvest,
  CropStage,
  DoseKind,
  RelayWattage,
  saveRelayWattage,
  validateDoseInput,
  validateHarvestInput,
  validateStageInput,
  validateWattage,
} from "../api/reportSources";
import { HydrotronicsApiClient } from "../services/apiClient";
import { ReportId } from "./types";

const STAGES: CropStage[] = ["propagation", "vegetative", "flowering", "fruiting", "dormant"];
const DOSE_KINDS: Array<{ id: DoseKind; label: string }> = [
  { id: "nutrientA", label: "Nutrient A" },
  { id: "nutrientB", label: "Nutrient B" },
  { id: "phUp", label: "pH up" },
  { id: "phDown", label: "pH down" },
  { id: "other", label: "Other" },
];

export const ReportForms: React.FC<{
  reportId: ReportId;
  api: HydrotronicsApiClient;
  demoMode: boolean;
  wattage: RelayWattage | null;
  onSaved: () => void;
}> = ({ reportId, api, demoMode, wattage, onSaved }) => {
  if (demoMode) return null;
  if (reportId === "R24") return <StageForm api={api} onSaved={onSaved} />;
  if (reportId === "R27") return <DoseForm api={api} onSaved={onSaved} />;
  if (reportId === "R28" || reportId === "R29") return <HarvestForm api={api} onSaved={onSaved} />;
  if (reportId === "R17") return <WattageForm api={api} initial={wattage} onSaved={onSaved} />;
  return null;
};

function StageForm({ api, onSaved }: { api: HydrotronicsApiClient; onSaved: () => void }) {
  const [stage, setStage] = useState<CropStage>("fruiting");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card rpt-side rpt-form">
      <h3>Change stage</h3>
      <label>
        Stage
        <select value={stage} onChange={(event) => setStage(event.target.value as CropStage)}>
          {STAGES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label>
        Note
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      {error && <p className="rpt-form-error">{error}</p>}
      <button
        type="button"
        className="primary"
        onClick={() => {
          const problem = validateStageInput(stage);
          if (problem) {
            setError(problem);
            return;
          }
          void changeStage(api, { stage, startedAt: new Date().toISOString(), note: note || undefined })
            .then(() => {
              setError(null);
              onSaved();
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not change stage"));
        }}
      >
        Change stage
      </button>
    </section>
  );
}

function DoseForm({ api, onSaved }: { api: HydrotronicsApiClient; onSaved: () => void }) {
  const [kind, setKind] = useState<DoseKind>("nutrientA");
  const [amount, setAmount] = useState("10");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card rpt-side rpt-form">
      <h3>Log dose</h3>
      <label>
        Type
        <select value={kind} onChange={(event) => setKind(event.target.value as DoseKind)}>
          {DOSE_KINDS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Amount (mL)
        <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
      </label>
      <label>
        Note
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      {error && <p className="rpt-form-error">{error}</p>}
      <button
        type="button"
        className="primary"
        onClick={() => {
          const amountMl = Number(amount);
          const problem = validateDoseInput({ kind, amountMl });
          if (problem) {
            setError(problem);
            return;
          }
          void createDose(api, { ts: new Date().toISOString(), kind, amountMl, note: note || undefined })
            .then(() => {
              setError(null);
              onSaved();
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save dose"));
        }}
      >
        Log dose
      </button>
    </section>
  );
}

function HarvestForm({ api, onSaved }: { api: HydrotronicsApiClient; onSaved: () => void }) {
  const [date, setDate] = useState("");
  const [grams, setGrams] = useState("");
  const [count, setCount] = useState("");
  const [grade, setGrade] = useState<"A" | "B" | "cull">("A");
  const [error, setError] = useState<string | null>(null);
  const gramsNumber = Number(grams);
  const oz = Number.isFinite(gramsNumber) ? (gramsNumber / 28.349523125).toFixed(1) : "—";
  return (
    <section className="card rpt-side rpt-form">
      <h3>Log harvest</h3>
      <label>
        Date
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label>
        Weight (g)
        <input value={grams} onChange={(event) => setGrams(event.target.value)} inputMode="decimal" />
      </label>
      <p className="rpt-form-hint">{oz} oz</p>
      <label>
        Berries
        <input value={count} onChange={(event) => setCount(event.target.value)} inputMode="numeric" />
      </label>
      <label>
        Grade
        <select value={grade} onChange={(event) => setGrade(event.target.value as "A" | "B" | "cull")}>
          <option value="A">A</option>
          <option value="B">B</option>
          <option value="cull">cull</option>
        </select>
      </label>
      {error && <p className="rpt-form-error">{error}</p>}
      <button
        type="button"
        className="primary"
        onClick={() => {
          const weightGrams = Number(grams);
          const berryCount = count.trim() ? Number(count) : undefined;
          const problem = validateHarvestInput({ date, weightGrams, count: berryCount, grade });
          if (problem) {
            setError(problem);
            return;
          }
          void createHarvest(api, { date, weightGrams, count: berryCount, grade })
            .then(() => {
              setError(null);
              onSaved();
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save harvest"));
        }}
      >
        Log harvest
      </button>
    </section>
  );
}

function WattageForm({
  api,
  initial,
  onSaved,
}: {
  api: HydrotronicsApiClient;
  initial: RelayWattage | null;
  onSaved: () => void;
}) {
  const [lights, setLights] = useState(initial?.lights?.toString() ?? "");
  const [pump, setPump] = useState(initial?.pump?.toString() ?? "");
  const [fan, setFan] = useState(initial?.fan?.toString() ?? "");
  const [exhaust, setExhaust] = useState(initial?.exhaust?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const read = (value: string) => (value.trim() ? Number(value) : null);
  return (
    <section className="card rpt-side rpt-form">
      <h3>Relay wattage</h3>
      {(
        [
          ["Lights", lights, setLights],
          ["Pump", pump, setPump],
          ["Fan", fan, setFan],
          ["Exhaust", exhaust, setExhaust],
        ] as const
      ).map(([label, value, setter]) => (
        <label key={label}>
          {label} (W)
          <input value={value} onChange={(event) => setter(event.target.value)} inputMode="decimal" />
        </label>
      ))}
      {error && <p className="rpt-form-error">{error}</p>}
      <button
        type="button"
        className="primary"
        onClick={() => {
          const watts = { lights: read(lights), pump: read(pump), fan: read(fan), exhaust: read(exhaust) };
          const problem = validateWattage(watts);
          if (problem) {
            setError(problem);
            return;
          }
          void saveRelayWattage(api, watts)
            .then(() => {
              setError(null);
              onSaved();
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save wattage"));
        }}
      >
        Save wattage
      </button>
    </section>
  );
}
