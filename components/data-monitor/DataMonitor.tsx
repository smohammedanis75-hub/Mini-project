"use client";

import React from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useSimulation } from "@/lib/simulation-context";
import { useWorkspace } from "@/lib/simulator-store";
import { formatDbm } from "@/lib/calculations/rf";
import { rxStatus } from "@/simulation/engine";

export function DataMonitor() {
  const { sim, plant, budget, start, pause, reset, ready } = useSimulation();
  const { state, dispatch } = useWorkspace();

  const controller =
    state.workspace.components.find((c) => c.specId === "binary-controller" && c.device === 2) ??
    state.workspace.components.find((c) => c.specId === "binary-controller");

  const sequence = plant.bits;
  const bitRate = plant.bitRateBps;

  const setSequence = (raw: string) => {
    const clean = raw.replace(/[^01]/g, "").slice(0, 32);
    dispatch({ type: "settings", patch: { bitSequence: clean || "10110010" } });
    if (controller) {
      dispatch({ type: "setProps", id: controller.id, patch: { sequence: clean || "10110010" } });
    }
  };

  const setBitRate = (value: number) => {
    const rate = Math.min(500, Math.max(0.5, value));
    dispatch({ type: "settings", patch: { bitRateBps: rate } });
    if (controller) dispatch({ type: "setProps", id: controller.id, patch: { bitRateBps: rate } });
  };

  const toggleRepeat = () => {
    dispatch({ type: "settings", patch: { repeat: !plant.repeat } });
    if (controller) dispatch({ type: "setProps", id: controller.id, patch: { repeat: !plant.repeat } });
  };

  const received = sim.received.padEnd(sequence.length, "·").slice(0, sequence.length);
  const position = Math.min(sim.bitIndex, sequence.length);

  // The panel shows what the engine reports, not a guess from the bit counters.
  const rx = rxStatus(sim, plant);
  const status =
    sim.status === "idle" && sim.rxState === "INITIALISING"
      ? { label: "RECEIVER WAITING", tone: "muted" as const }
      : { label: rx.label, tone: rx.tone };

  const statusColor =
    status.tone === "ok"
      ? "text-ok border-ok/40 bg-ok/5"
      : status.tone === "err"
        ? "text-err border-err/40 bg-err/5"
        : status.tone === "warn"
          ? "text-warn border-warn/40 bg-warn/5"
          : "text-muted border-line bg-panel2/40";

  return (
    <div className="grid gap-3 p-3 lg:grid-cols-[240px_1fr_220px]">
      <div className="space-y-2">
        <label className="block">
          <span className="field-label">Binary sequence</span>
          <input
            className="input mono tracking-[0.2em]"
            value={sequence}
            onChange={(event) => setSequence(event.target.value)}
            maxLength={32}
            spellCheck={false}
          />
        </label>
        <label className="block">
          <span className="field-label">Bit rate (bit/s)</span>
          <input
            className="input"
            type="number"
            min={0.5}
            max={500}
            step={0.5}
            value={bitRate}
            onChange={(event) => setBitRate(Number(event.target.value))}
          />
        </label>
        <label className="flex items-center justify-between rounded border border-line bg-panel2/40 px-2 py-1.5 text-[11.5px]">
          <span>Repeat sequence</span>
          <input type="checkbox" checked={plant.repeat} onChange={toggleRepeat} className="accent-[#22d3ee]" />
        </label>
        <div className="flex gap-1">
          <button
            className="btn btn-primary flex-1"
            onClick={start}
            disabled={sim.status === "running" || !ready}
            title={ready ? undefined : "Fix the validation problems before a run"}
          >
            <Play size={12} /> Start
          </button>
          <button className="btn flex-1" onClick={pause} disabled={sim.status !== "running"}>
            <Pause size={12} /> Pause
          </button>
          <button className="btn" onClick={reset} title="Reset transmission">
            <RotateCcw size={12} />
          </button>
        </div>
        {!controller && (
          <p className="rounded border border-warn/30 bg-warn/5 px-2 py-1.5 text-[10.5px] leading-snug text-warn">
            No Binary Data Controller in the workspace — the sequence is applied from the simulation settings only.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <BitRow
          label="Transmitted"
          value={sequence}
          received={sequence}
          color="text-rf"
          marker={sim.status === "running" || sim.status === "paused" ? position : -1}
        />
        <BitRow
          label="Received"
          value={received}
          received={sequence}
          color="text-ok"
          showErrors
        />
        <div className={`rounded border px-2.5 py-2 text-[11.5px] ${statusColor}`}>
          <div className="font-medium">{status.label}</div>
          <div className="mt-0.5 text-[10px] text-muted">{rx.detail}</div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10.5px] sm:grid-cols-4">
          <Stat label="Current bit" value={sim.currentBit} />
          <Stat label="Position" value={`${position}/${sequence.length}`} />
          <Stat label="Impedance" value={`state ${sim.impedanceState}`} />
          <Stat label="|Γ|" value={Math.abs(sim.gamma).toFixed(3)} />
          <Stat label="Reflected" value={formatDbm(sim.reflectedDbm)} />
          <Stat label="Mod. signal" value={formatDbm(budget.signalDbm)} />
          <Stat label="Errors" value={`${sim.errorBits}/${sim.totalBits}`} />
          <Stat
            label="Success"
            value={sim.totalBits ? `${(100 - (sim.errorBits / sim.totalBits) * 100).toFixed(0)} %` : "—"}
          />
        </div>

        {sim.frames.length > 0 && (
          <div className="rounded border border-line bg-panel2/30 p-2">
            <span className="section-title">Frames</span>
            <div className="mt-1 space-y-0.5">
              {sim.frames.slice(0, 4).map((frame, index) => (
                <div key={`${frame.t}-${index}`} className="mono flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="text-muted">{frame.t.toFixed(1)} s</span>
                  <span className="text-rf">{frame.sent}</span>
                  <span className="text-muted">→</span>
                  <span className={frame.errors === 0 ? "text-ok" : "text-err"}>{frame.received}</span>
                  <span className={frame.errors === 0 ? "text-ok" : "text-err"}>
                    {frame.errors === 0 ? "OK" : `${frame.errors} err`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 rounded border border-line bg-panel2/30 p-2.5">
        <span className="section-title">Modulation state</span>
        <div className="space-y-1 text-[11px]">
          <Line label="Bit 1 →" value={`|Γ| ${Math.abs(plant.gamma1).toFixed(2)}`} />
          <Line label="Bit 0 →" value={`|Γ| ${Math.abs(plant.gamma0).toFixed(2)}`} />
          <Line label="Tag" value={sim.tagActive ? "modulating" : "inactive"} />
          <Line label="Carrier" value={plant.txEnabled ? "on" : "off"} />
          <Line label="Storage" value={`${sim.storageV.toFixed(2)} V`} />
          <Line label="Threshold" value={formatDbm(budget.thresholdDbm)} />
        </div>
        <p className="text-[10px] leading-snug text-muted">
          Device 3 decides each bit from the reflected modulation, not from the strongest received signal.
          Lower the SNR by moving the tag away to watch errors appear.
        </p>
      </div>
    </div>
  );
}

function BitRow({
  label,
  value,
  received,
  color,
  marker = -1,
  showErrors,
}: {
  label: string;
  value: string;
  received: string;
  color: string;
  marker?: number;
  showErrors?: boolean;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="section-title">{label}</span>
        <span className="mono text-[10px] text-muted">{value.replace(/·/g, "")}</span>
      </div>
      <div className="flex flex-wrap gap-1">
        {value.split("").map((bit, index) => {
          const error = showErrors && bit !== "·" && bit !== received[index];
          const isMarker = index === marker;
          return (
            <span
              key={index}
              className={`mono flex h-6 min-w-[22px] items-center justify-center rounded border text-[11px] ${
                error
                  ? "border-err/60 bg-err/15 text-err"
                  : bit === "·"
                    ? "border-line/60 bg-panel2/30 text-muted/50"
                    : `${color} border-line bg-panel2/60`
              } ${isMarker ? "ring-1 ring-rf/70" : ""}`}
            >
              {bit}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 rounded border border-line/60 bg-panel2/30 px-2 py-1">
      <span className="text-muted">{label}</span>
      <span className="mono text-ink">{value}</span>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-muted">{label}</span>
      <span className="mono text-ink">{value}</span>
    </div>
  );
}
