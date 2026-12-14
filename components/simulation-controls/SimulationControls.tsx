"use client";

import React from "react";
import { Pause, Play, RotateCcw, Square, StepForward, Zap } from "lucide-react";
import { useSimulation } from "@/lib/simulation-context";
import { useWorkspace } from "@/lib/simulator-store";
import { formatEnergy, formatPower } from "@/lib/calculations/rf";
import { rxStatus } from "@/simulation/engine";
import type { SimSettings } from "@/types/components";

const SPEEDS = [0.5, 1, 2, 5];

export function SimulationControls() {
  const { sim, start, pause, stop, reset, step, plant, budget, ready } = useSimulation();
  const { state, dispatch } = useWorkspace();
  const settings = state.workspace.settings;

  const rx = rxStatus(sim, plant);

  const patch = (value: Partial<SimSettings>) => dispatch({ type: "settings", patch: value });

  // The carrier switch writes the real "enabled" property of the Device 1
  // transmitter, so switching it off runs the same code path as editing the
  // part. It is how signal loss is tested during a run.
  const transmitter = state.workspace.components.find(
    (c) => c.device === 1 && ["rf-transmitter", "lora-transmitter", "rf-generator"].includes(c.specId),
  );
  const carrierOn = transmitter?.props.enabled !== false;

  return (
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            className="btn btn-primary"
            onClick={start}
            disabled={sim.status === "running" || !ready}
            title={ready ? undefined : "RUN is disabled until every device passes validation"}
          >
            <Play size={13} /> Run
          </button>
          <button className="btn" onClick={pause} disabled={sim.status !== "running"}>
            <Pause size={13} /> Pause
          </button>
          <button className="btn" onClick={stop} disabled={sim.status === "idle"}>
            <Square size={13} /> Stop
          </button>
          <button className="btn" onClick={step} title="Advance one bit interval">
            <StepForward size={13} /> Step
          </button>
          <button className="btn" onClick={reset}>
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        <span
          className={`chip mono ${
            sim.status === "running"
              ? "border-ok/40 text-ok"
              : sim.status === "paused"
                ? "border-warn/40 text-warn"
                : "border-line"
          }`}
        >
          {sim.status.toUpperCase()} · {sim.time.toFixed(1)} s
        </span>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wide text-muted">Speed</span>
          <select
            className="input w-[74px] py-1 text-[11px]"
            value={settings.speed}
            onChange={(event) => patch({ speed: Number(event.target.value) })}
          >
            {SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {speed}x
              </option>
            ))}
          </select>
        </div>

        <button
          className={`btn px-2 py-1 text-[11px] ${
            carrierOn ? "border-ok/40 text-ok" : "border-err/40 text-err"
          }`}
          disabled={!transmitter}
          title={
            transmitter
              ? "Switch the Device 1 carrier on or off through the transmitter's enabled property"
              : "No transmitter in Device 1"
          }
          onClick={() =>
            transmitter &&
            dispatch({
              type: "setProps",
              id: transmitter.id,
              patch: { enabled: !carrierOn },
            })
          }
        >
          {carrierOn ? "Carrier ON" : "Carrier OFF"}
        </button>

        <div className="flex rounded-md border border-line p-0.5">
          {[
            { value: "lowpower" as const, label: "Low power supply" },
            { value: "harvesting" as const, label: "RF harvesting" },
          ].map((option) => (
            <button
              key={option.value}
              className={`rounded px-2 py-1 text-[11px] transition-colors ${
                settings.device2Mode === option.value ? "bg-harvest/20 text-harvest" : "text-muted hover:text-ink"
              }`}
              onClick={() => patch({ device2Mode: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px]">
          <Metric label="Harvested" value={formatPower(sim.harvestedW)} tone="harvest" />
          <Metric label="Storage" value={`${sim.storageV.toFixed(2)} V`} tone="harvest" />
          <Metric label="Stored" value={formatEnergy(sim.storageEnergyJ)} tone="harvest" />
          <Metric label="SNR" value={`${budget.snrDb.toFixed(1)} dB`} tone={budget.snrDb > 10 ? "ok" : "warn"} />
          <Metric
            label="Carrier"
            value={sim.carrierPresent ? "present" : "none"}
            tone={sim.carrierPresent ? "ok" : "warn"}
          />
          <Metric
            label="Tag"
            value={
              sim.status === "idle" || sim.status === "stopped"
                ? "idle"
                : !sim.carrierPresent
                  ? "no carrier"
                  : sim.tagActive
                    ? "active"
                    : "browned out"
            }
            tone={
              sim.status === "idle" || sim.status === "stopped"
                ? undefined
                : !sim.carrierPresent
                  ? "warn"
                  : sim.tagActive
                    ? "ok"
                    : "err"
            }
          />
          <Metric
            label="Receiver"
            value={rx.label.split(" — ")[0]}
            tone={rx.tone === "ok" ? "ok" : rx.tone === "err" ? "err" : rx.tone === "warn" ? "warn" : undefined}
          />
          {!ready && (
            <span className="chip border-warn/40 text-warn" title="RUN stays disabled until the whole system passes">
              Validation required
            </span>
          )}
        </div>
      </div>

      <details className="rounded border border-line bg-panel2/30 px-2 py-1.5">
        <summary className="cursor-pointer select-none text-[10.5px] uppercase tracking-wide text-muted">
          Model parameters — link budget, detector and harvester assumptions
        </summary>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Param
            label="Tx frequency"
            unit="MHz"
            value={plant.freqHz / 1e6}
            onChange={() => undefined}
            readOnly
          />
          <Param
            label="Tx power"
            unit="dBm"
            value={plant.txPowerDbm}
            onChange={() => undefined}
            readOnly
          />
          <Param
            label="Harvester efficiency"
            unit="ratio"
            step={0.01}
            value={settings.harvesterEfficiency}
            onChange={(value) => patch({ harvesterEfficiency: value })}
          />
          <Param
            label="Harvester turn-on"
            unit="dBm"
            value={settings.harvesterThresholdDbm}
            onChange={(value) => patch({ harvesterThresholdDbm: value })}
          />
          <Param
            label="Detection threshold"
            unit="dBm"
            value={settings.thresholdDbm}
            onChange={(value) => patch({ thresholdDbm: value })}
          />
          <Param
            label="Noise figure"
            unit="dB"
            value={settings.noiseFigureDb}
            onChange={(value) => patch({ noiseFigureDb: value })}
          />
          <Param
            label="Receiver bandwidth"
            unit="Hz"
            step={500}
            value={settings.bandwidthHz}
            onChange={(value) => patch({ bandwidthHz: value })}
          />
          <Param
            label="Direct carrier rejection"
            unit="dB"
            value={settings.directRejectionDb}
            onChange={(value) => patch({ directRejectionDb: value })}
          />
          <Param
            label="Storage initial voltage"
            unit="V"
            step={0.1}
            value={settings.storageInitialVoltage}
            onChange={(value) => patch({ storageInitialVoltage: value })}
          />
          <Param
            label="Obstacle attenuation"
            unit="dB"
            value={settings.obstacleAttenuationDb}
            onChange={(value) => patch({ obstacleAttenuationDb: value })}
          />
          <label className="flex items-center justify-between gap-2 rounded border border-line bg-bg px-2 py-1">
            <span className="text-[10px] uppercase tracking-wide text-muted">Obstacle in path</span>
            <input
              type="checkbox"
              checked={settings.obstacleEnabled}
              onChange={(event) => patch({ obstacleEnabled: event.target.checked })}
              className="accent-[#22d3ee]"
            />
          </label>
          <div className="flex items-center gap-1 rounded border border-line bg-bg px-2 py-1 text-[10.5px] text-muted">
            <Zap size={11} className="text-harvest" />
            {plant.mode === "harvesting" ? "Batteryless tag model" : "External cell model"}
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-muted">
          Frequency and power come from the RF transmitter component. Distances are measured from the
          antenna positions in 3D. Reflection coefficients come from the two load resistances of the RF
          switch. All values are simplified educational approximations.
        </p>
      </details>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "err" | "harvest" }) {
  const color =
    tone === "ok"
      ? "text-ok"
      : tone === "warn"
        ? "text-warn"
        : tone === "err"
          ? "text-err"
          : tone === "harvest"
            ? "text-harvest"
            : "text-ink";
  return (
    <span className="flex items-baseline gap-1">
      <span className="text-[9px] uppercase tracking-wide text-muted">{label}</span>
      <span className={`mono text-[11px] ${color}`}>{value}</span>
    </span>
  );
}

function Param({
  label,
  unit,
  value,
  onChange,
  step = 1,
  readOnly,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  readOnly?: boolean;
}) {
  return (
    <label className="rounded border border-line bg-bg px-2 py-1">
      <span className="block text-[9px] uppercase tracking-wide text-muted">
        {label} <span className="normal-case text-muted/60">({unit})</span>
      </span>
      <input
        className="mono w-full bg-transparent text-[11.5px] text-ink outline-none disabled:opacity-60"
        type="number"
        step={step}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
