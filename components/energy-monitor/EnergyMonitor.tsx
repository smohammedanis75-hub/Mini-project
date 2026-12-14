"use client";

import React from "react";
import { TriangleAlert } from "lucide-react";
import { useSimulation } from "@/lib/simulation-context";
import { LineChart } from "@/components/ui/LineChart";
import { dbmToW, formatEnergy, formatPower } from "@/lib/calculations/rf";
import { rectifierEfficiency } from "@/lib/calculations/energy";

export function EnergyMonitor() {
  const { sim, plant, budget } = useSimulation();
  const samples = sim.samples.slice(-240);

  const harvester = plant.harvester;
  // Without an incident carrier there is no RF power to rectify, so the
  // harvester output is exactly zero, not a very small number.
  const efficiency =
    harvester.present && sim.carrierPresent
      ? rectifierEfficiency(budget.incidentDbm, harvester.thresholdDbm, harvester.maxEfficiency)
      : 0;
  const harvestedW = sim.carrierPresent ? dbmToW(budget.incidentDbm) * efficiency : 0;
  const controllerW = sim.tagActive ? harvester.controllerCurrentUa * 1e-6 * sim.storageV : 0;
  const switchingW = sim.tagActive ? (plant.bitRateBps * harvester.switchingEnergyPj) / 1e12 : 0;
  const leakageW = harvester.leakageUa * 1e-6 * sim.storageV;
  const consumedW = controllerW + switchingW + leakageW;
  const netW = harvestedW - consumedW;

  return (
    <div className="space-y-3 p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        <Tile label="RF at tag" value={formatPower(dbmToW(budget.incidentDbm))} hint="received carrier" />
        <Tile label="Rectifier η" value={`${(efficiency * 100).toFixed(1)} %`} hint={`${harvester.thresholdDbm} dBm turn-on`} />
        <Tile label="DC harvested" value={formatPower(harvestedW)} tone="harvest" hint="rectified" />
        <Tile label="Storage" value={`${sim.storageV.toFixed(2)} V`} tone="harvest" hint={`${harvester.capacitanceF.toExponential(1)} F`} />
        <Tile label="Stored energy" value={formatEnergy(sim.storageEnergyJ)} hint="½ C V²" />
        <Tile label="Controller" value={formatPower(controllerW)} hint={`${harvester.controllerCurrentUa} µA`} />
        <Tile label="Switching" value={formatPower(switchingW)} hint={`${plant.bitRateBps} bit/s`} />
        <Tile
          label="Net balance"
          value={formatPower(Math.abs(netW))}
          tone={netW >= 0 ? "ok" : "err"}
          hint={netW >= 0 ? "charging" : "discharging"}
        />
      </div>

      {!sim.carrierPresent && (
        <div className="flex items-start gap-2 rounded border border-warn/30 bg-warn/5 px-3 py-2 text-[11.5px] text-warn">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            No carrier: Device 1 sends no RF, so the tag harvests 0 µW. The storage capacitor now only
            discharges through its leakage and the controller load.
          </span>
        </div>
      )}

      {plant.mode === "harvesting" && sim.carrierPresent && netW < 0 && (
        <div className="flex items-start gap-2 rounded border border-warn/30 bg-warn/5 px-3 py-2 text-[11.5px] text-warn">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            Energy deficit: consumption ({formatPower(consumedW)}) exceeds harvested power (
            {formatPower(harvestedW)}). The storage voltage will fall until the controller browns out at{" "}
            {harvester.minOperatingV.toFixed(2)} V. Move the tag closer to the transmitter, raise the carrier
            power, or reduce the switching rate.
          </span>
        </div>
      )}

      {plant.mode === "lowpower" && (
        <div className="rounded border border-line bg-panel2/40 px-3 py-2 text-[11.5px] text-muted">
          Low-power mode: the tag runs from a small external cell modelled as a {sim.storageV.toFixed(1)} V rail.
          Consumption is still reported so the tag&apos;s energy cost is visible.
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded border border-line bg-panel2/30 p-2.5">
          <span className="section-title">Storage capacitor voltage</span>
          <LineChart
            height={118}
            unit="V"
            series={[{ label: "V_storage", color: "#a855f7", values: samples.map((s) => s.storageV) }]}
            reference={{ value: harvester.minOperatingV, label: "min operating", color: "#f59e0b" }}
          />
        </div>
        <div className="rounded border border-line bg-panel2/30 p-2.5">
          <span className="section-title">Power balance (µW)</span>
          <LineChart
            height={118}
            unit="µW"
            series={[
              { label: "Harvested", color: "#a855f7", values: samples.map((s) => s.harvestedUw) },
              { label: "Consumed", color: "#f59e0b", values: samples.map((s) => s.consumedUw) },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ok" | "err" | "harvest";
}) {
  const color = tone === "ok" ? "text-ok" : tone === "err" ? "text-err" : tone === "harvest" ? "text-harvest" : "text-ink";
  return (
    <div className="rounded border border-line bg-panel2/40 px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wide text-muted">{label}</div>
      <div className={`mono mt-0.5 text-[13px] ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[9.5px] text-muted/80">{hint}</div>}
    </div>
  );
}
