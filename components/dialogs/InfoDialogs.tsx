"use client";

import React from "react";
import { Check, Info, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useWorkspace } from "@/lib/simulator-store";
import { useSimulation } from "@/lib/simulation-context";
import { getSpec } from "@/lib/component-registry";
import { PIN_COLOR } from "@/lib/connection-system";

export function HelpDialog() {
  const { dispatch } = useWorkspace();
  return (
    <Modal
      title="Simulator guide"
      subtitle="A quick tour of the workbench, wiring system and simulation engine."
      onClose={() => dispatch({ type: "dialog", kind: null })}
      width="max-w-2xl"
      footer={
        <button className="btn btn-primary" onClick={() => dispatch({ type: "dialog", kind: null })}>
          Got it
        </button>
      }
    >
      <div className="space-y-3">
        <Step n={1} title="Place a component">
          Pick a part in the left library, then click the workbench. Components snap to a 0.5 m grid and are
          assigned to the nearest device zone (1, 2 or 3). Change the assignment in the properties panel.
        </Step>
        <Step n={2} title="Connect pins">
          Click any pin to start a wire, then click a compatible pin to finish it. Pin colours show the domain:
          red = power, grey = ground, cyan = RF, green = digital, amber = analog. Incompatible connections are
          rejected with a reason.
        </Step>
        <Step n={3} title="Configure and validate">
          Edit values in the right panel (frequency, power, loads, bit sequence, capacitance). Press the
          validation chip in the toolbar to see exactly which connection is missing.
        </Step>
        <Step n={4} title="Run the simulation">
          Use Run in the bottom panel. Switch between Controls, Signal, Energy, Data and Log. Move the antennas
          to change the link budget — the physics recomputes from their 3D positions.
        </Step>
        <div className="rounded border border-line bg-panel2/40 p-3 text-[11.5px] text-muted">
          <div className="mb-1 font-medium text-ink">Workbench controls</div>
          <div className="grid grid-cols-2 gap-1">
            <span>Left drag — orbit camera</span>
            <span>Right drag — pan</span>
            <span>Wheel — zoom</span>
            <span>Drag component — move</span>
            <span>Double-click module — internals</span>
            <span>Delete — remove selection</span>
            <span>Esc — cancel wiring / placement</span>
            <span>Ctrl+Z / Ctrl+Shift+Z — undo / redo</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-rf/40 bg-rf/10 text-[11px] text-rf">
        {n}
      </span>
      <div>
        <div className="text-[12.5px] font-semibold text-ink">{title}</div>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{children}</p>
      </div>
    </div>
  );
}

export function ValidationDialog() {
  const { dispatch } = useWorkspace();
  const { validation } = useSimulation();

  return (
    <Modal
      title="Circuit validation"
      subtitle="Every device is checked against the wiring needed for a meaningful simulation."
      onClose={() => dispatch({ type: "dialog", kind: null })}
      width="max-w-2xl"
      footer={
        <button className="btn btn-primary" onClick={() => dispatch({ type: "dialog", kind: null })}>
          Close
        </button>
      }
    >
      <div
        className={`mb-3 rounded border px-3 py-2 text-[12px] ${
          validation.ready
            ? "border-ok/40 bg-ok/5 text-ok"
            : "border-warn/40 bg-warn/5 text-warn"
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          {validation.ready ? <Check size={14} /> : <Info size={14} />}
          {validation.globalStatus}
        </div>
        <p className="mt-1 text-[11px] text-muted">{validation.summary}</p>
        {!validation.ready && validation.problems.length > 0 && (
          <ul className="mt-1.5 space-y-1 text-[11px] text-muted">
            {validation.problems.slice(0, 8).map((problem) => (
              <li key={problem}>· {problem}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="mb-4 grid gap-1.5 sm:grid-cols-3">
        {validation.devices.map((device) => {
          const tone =
            device.status === "ready"
              ? "border-ok/40 bg-ok/5 text-ok"
              : device.status === "error"
                ? "border-err/40 bg-err/5 text-err"
                : device.status === "absent"
                  ? "border-line bg-panel2/40 text-muted"
                  : "border-warn/40 bg-warn/5 text-warn";
          return (
            <div key={device.device} className={`rounded border px-2.5 py-1.5 text-[11px] ${tone}`}>
              <div className="font-semibold">Device {device.device}</div>
              <div className="mono text-[10px] uppercase tracking-wide">
                {device.status === "absent" ? "Not present" : device.status}
              </div>
              {device.status !== "ready" && device.status !== "absent" && (
                <div className="mt-0.5 text-[10px] text-muted">{device.failed} check(s) fail</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-4">
        {validation.groups.map((group) => (
          <div key={group.title}>
            <div className="section-title mb-1.5">{group.title}</div>
            <div className="space-y-1">
              {group.checks.map((check) => (
                <div
                  key={check.label}
                  className="flex items-start justify-between gap-3 rounded border border-line/70 bg-panel2/30 px-2.5 py-1.5"
                >
                  <div className="flex items-start gap-2">
                    {check.ok ? (
                      <Check size={13} className="mt-0.5 text-ok" />
                    ) : (
                      <X size={13} className="mt-0.5 text-err" />
                    )}
                    <div>
                      <div className="text-[11.5px] text-ink">{check.label}</div>
                      {check.detail && (
                        <div className={`text-[10.5px] ${check.ok ? "text-muted" : "text-warn"}`}>{check.detail}</div>
                      )}
                    </div>
                  </div>
                  <span className={`mono shrink-0 text-[10px] ${check.ok ? "text-ok" : "text-err"}`}>
                    {check.ok ? "PASS" : "FAIL"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 text-[10.5px] leading-relaxed text-muted">
        Validation checks electrical intent, not laboratory correctness. RF ports must stay on RF ports; a
        digital output must drive the switch control, never the antenna.
      </p>
    </Modal>
  );
}

export function ModuleInfoDialog() {
  const { state, dispatch } = useWorkspace();
  const component = state.workspace.components.find((c) => c.id === state.dialog.payload);
  const spec = component ? getSpec(component.specId) : undefined;

  if (!component || !spec) return null;

  return (
    <Modal
      title={spec.name}
      subtitle={`${spec.category} · ${spec.kind === "module" ? "prebuilt module" : "individual component"}`}
      onClose={() => dispatch({ type: "dialog", kind: null })}
      width="max-w-3xl"
      footer={
        <button className="btn btn-primary" onClick={() => dispatch({ type: "dialog", kind: null })}>
          Close
        </button>
      }
    >
      <div className="space-y-4">
        <section>
          <div className="section-title mb-1">Purpose</div>
          <p className="text-[12px] leading-relaxed text-muted">{spec.info.fn}</p>
        </section>

        {spec.info.blocks && spec.info.blocks.length > 0 && (
          <section>
            <div className="section-title mb-1.5">Internal functional blocks</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {spec.info.blocks.map((block, index) => (
                <React.Fragment key={block}>
                  <span className="rounded border border-harvest/30 bg-harvest/10 px-2 py-1 text-[10.5px] text-harvest">
                    {block}
                  </span>
                  {index < spec.info.blocks!.length - 1 && <span className="text-muted">→</span>}
                </React.Fragment>
              ))}
            </div>
            <p className="mt-1.5 text-[10.5px] text-muted">
              The module&apos;s internals are fixed. The discrete circuits in Device 2 and Device 3 are the parts you
              actually build and wire.
            </p>
          </section>
        )}

        <section>
          <div className="section-title mb-1.5">Pins</div>
          <div className="overflow-hidden rounded border border-line">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-panel2/60 text-[10px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-2 py-1.5">Pin</th>
                  <th className="px-2 py-1.5">Type</th>
                  <th className="px-2 py-1.5">Direction</th>
                  <th className="px-2 py-1.5">Function</th>
                </tr>
              </thead>
              <tbody>
                {spec.pins.map((pin) => (
                  <tr key={pin.id} className="border-t border-line/60">
                    <td className="px-2 py-1.5">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: PIN_COLOR[pin.type] }} />
                        <span className="mono text-ink">{pin.label}</span>
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-muted">{pin.type}</td>
                    <td className="px-2 py-1.5 text-muted">{pin.direction}</td>
                    <td className="px-2 py-1.5 text-muted">{pin.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <section>
            <div className="section-title mb-1">Specifications</div>
            <ul className="space-y-1">
              {spec.info.specs.map((line) => (
                <li key={line} className="flex gap-1.5 text-[11px] text-muted">
                  <span className="text-rf">·</span>
                  {line}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <div className="section-title mb-1">Common mistakes</div>
            <ul className="space-y-1">
              {spec.info.mistakes.map((line) => (
                <li key={line} className="flex gap-1.5 text-[11px] text-muted">
                  <span className="text-warn">·</span>
                  {line}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section>
          <div className="section-title mb-1">Connection instructions</div>
          <p className="text-[11.5px] leading-relaxed text-muted">{spec.info.connections}</p>
        </section>

        <section>
          <div className="section-title mb-1">Simulation behaviour</div>
          <p className="text-[11.5px] leading-relaxed text-muted">{spec.info.simulation}</p>
        </section>

        <section className="rounded border border-rf/20 bg-rf/5 p-3">
          <div className="section-title mb-1 text-rf">How it works</div>
          <p className="text-[11.5px] leading-relaxed text-ink/90">{spec.info.learn}</p>
        </section>
      </div>
    </Modal>
  );
}
