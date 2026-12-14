"use client";

import React, { useEffect, useState } from "react";
import { Boxes, CheckCircle2, Info, RotateCw, Trash2, TriangleAlert, Zap } from "lucide-react";
import { getSpec } from "@/lib/component-registry";
import { useWorkspace } from "@/lib/simulator-store";
import { useSimulation } from "@/lib/simulation-context";
import { PIN_COLOR, WIRE_INSULATION, JUMPER_COLOURS } from "@/lib/connection-system";
import {
  HOLE_COUNT,
  RAIL_HOLE_COUNT,
  TERMINAL_HOLE_COUNT,
  boardStats,
  describeHole,
  getHole,
  holeNodeId,
  holesOnSameNode,
} from "@/lib/breadboard";
import { formatDbm, formatPower } from "@/lib/calculations/rf";
import { buildNets, netOf, sameNet } from "@/simulation/nets";
import { boardPinTable } from "@/lib/board-pins";
import { PartInfo } from "@/components/parts/PartInfo";
import type { FieldDef } from "@/types/components";

export function PropertiesPanel() {
  const { state, dispatch } = useWorkspace();
  const { validation, budget, plant, sim } = useSimulation();
  const selection = state.selection;
  const [draft, setDraft] = useState<Record<string, string | number | boolean> | null>(null);

  const component =
    selection?.type === "component"
      ? state.workspace.components.find((c) => c.id === selection.id)
      : undefined;
  const spec = component ? getSpec(component.specId) : undefined;
  const wire = selection?.type === "wire" ? state.workspace.wires.find((w) => w.id === selection.id) : undefined;

  useEffect(() => {
    setDraft(null);
  }, [selection?.id]);

  const boards = state.workspace.breadboards ?? [];

  if (wire) {
    const endLabel = (ref: { componentId: string; pinId: string }) => {
      const board = boards.find((b) => b.id === ref.componentId);
      if (board) {
        const hole = getHole(ref.pinId);
        return {
          name: hole ? `${board.name} · ${hole.id}` : board.name,
          detail: hole ? `${hole.kind === "rail" ? "Rail" : `Row ${hole.row}`} · ${describeHole(hole)}` : ref.pinId,
          hole: hole?.id,
        };
      }
      const c = state.workspace.components.find((x) => x.id === ref.componentId);
      const pin = c ? getSpec(c.specId)?.pins.find((p) => p.id === ref.pinId) : undefined;
      return { name: c?.name ?? "?", detail: pin?.label ?? ref.pinId, hole: undefined };
    };
    const a = endLabel(wire.from);
    const b = endLabel(wire.to);
    const nets = buildNets(state.workspace.components, state.workspace.wires, boards);
    const linked = sameNet(nets, wire.from, wire.to);
    return (
      <div className="space-y-4 p-3">
        <div>
          <span className="section-title">Connection</span>
          <h3 className="mt-1 text-[13px] font-semibold text-ink">Jumper wire</h3>
          <p className="mt-0.5 text-[11px] text-muted">
            Insulated lead between two points. It joins their nodes in the simulation.
          </p>
        </div>
        <div className="space-y-2 rounded-md border border-line bg-panel2/50 p-3 text-[12px]">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: wire.color ?? PIN_COLOR[wire.kind] }} />
            <span className="text-muted">From</span>
            <span className="min-w-0 truncate text-ink">{a.name}</span>
            <span className="mono ml-auto shrink-0 text-[10px] text-muted">{a.hole ?? a.detail}</span>
          </div>
          <div className="text-[10px] text-muted">{a.hole ? a.detail : null}</div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: wire.color ?? PIN_COLOR[wire.kind] }} />
            <span className="text-muted">To</span>
            <span className="min-w-0 truncate text-ink">{b.name}</span>
            <span className="mono ml-auto shrink-0 text-[10px] text-muted">{b.hole ?? b.detail}</span>
          </div>
          <div className="text-[10px] text-muted">{b.hole ? b.detail : null}</div>
        </div>

        <div
          className={`rounded border p-2 text-[11px] ${
            linked ? "border-ok/30 bg-ok/5 text-ok" : "border-warn/30 bg-warn/5 text-warn"
          }`}
        >
          {linked
            ? "Both ends sit on one electrical node, so the jumper carries current."
            : "The two ends are not on one node. Check the connection."}
        </div>

        <div>
          <span className="section-title">Wire colour</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {Object.entries(JUMPER_COLOURS).map(([name, hex]) => (
              <button
                key={name}
                title={name}
                aria-label={name}
                className={`h-6 w-6 rounded-full border ${(wire.color ?? WIRE_INSULATION[wire.kind]) === hex ? "border-rf ring-2 ring-rf/30" : "border-line"}`}
                style={{ background: hex }}
                onClick={() => dispatch({ type: "setWireColor", id: wire.id, color: hex })}
              />
            ))}
            <button
              className="btn px-2 py-0.5 text-[10px]"
              onClick={() => dispatch({ type: "setWireColor", id: wire.id, color: undefined })}
            >
              By type
            </button>
          </div>
        </div>

        <button
          className="btn btn-danger w-full"
          onClick={() => dispatch({ type: "dialog", kind: "delete" })}
        >
          <Trash2 size={13} /> Delete connection
        </button>
      </div>
    );
  }

  if (selection?.type === "breadboard") {
    const board = boards.find((b) => b.id === selection.id);
    if (!board) return null;
    const stats = boardStats(board, state.workspace.components);
    const inserted = state.workspace.components.filter((c) => c.mount?.breadboardId === board.id);
    const jumpers = state.workspace.wires.filter(
      (w) => w.from.componentId === board.id || w.to.componentId === board.id,
    );
    const boardSelected = state.showInternalConnections;
    return (
      <div className="space-y-4 p-3">
        <div>
          <span className="section-title">Prototyping</span>
          <h2 className="mt-1 text-[14px] font-semibold text-ink">{board.name}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-muted">
            830-point solderless breadboard — 630 terminal points and 200 rail points on a 2.54 mm pitch.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
            <Stat label="Holes" value={String(HOLE_COUNT)} />
            <Stat label="Nodes" value={String(stats.nodes)} />
            <Stat label="Terminals" value={String(TERMINAL_HOLE_COUNT)} />
            <Stat label="Rail points" value={String(RAIL_HOLE_COUNT)} />
            <Stat label="Occupied" value={String(stats.occupied)} />
            <Stat label="Free" value={String(HOLE_COUNT - stats.occupied)} />
          </div>
        </div>

        <div className="rounded border border-line bg-panel2/40 p-2.5 text-[11px] leading-relaxed text-muted">
          Five holes of one terminal strip (A–E or F–J) share one node. The centre channel keeps the two
          sides apart. Each power rail is {board.splitRails ? "split into two nodes" : "one continuous node"}.
        </div>

        <button
          className={`btn w-full ${boardSelected ? "border-rf/50 text-rf" : ""}`}
          onClick={() => dispatch({ type: "internalConnections", show: !boardSelected })}
        >
          {boardSelected ? "Hide internal connections" : "Show internal connections"}
        </button>

        <div>
          <span className="section-title">Device assignment</span>
          <div className="mt-1.5 flex gap-1">
            {[0, 1, 2, 3].map((device) => (
              <button
                key={device}
                className={`flex-1 rounded border px-2 py-1 text-[11px] ${
                  board.device === device
                    ? "border-rf/60 bg-rf/10 text-rf"
                    : "border-line text-muted hover:text-ink"
                }`}
                onClick={() =>
                  dispatch({
                    type: "updateBreadboard",
                    id: board.id,
                    patch: { device: device as 0 | 1 | 2 | 3 },
                  })
                }
              >
                {device === 0 ? "None" : `Dev ${device}`}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-muted">
            The board&apos;s power and ground rails stay independent from every other board.
          </p>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded border border-line bg-panel2/40 px-2 py-1.5">
          <span className="text-[11.5px] text-ink">Split power rails</span>
          <input
            type="checkbox"
            checked={board.splitRails}
            onChange={(event) =>
              dispatch({ type: "updateBreadboard", id: board.id, patch: { splitRails: event.target.checked } })
            }
          />
        </label>

        <div>
          <span className="section-title">Inserted parts ({inserted.length})</span>
          <div className="mt-1.5 space-y-1">
            {inserted.length === 0 && (
              <p className="text-[11px] text-muted">
                Drag a part from the library, then click a hole to push its leads in.
              </p>
            )}
            {inserted.map((component) => (
              <button
                key={component.id}
                className="flex w-full items-center justify-between gap-2 rounded border border-line/70 bg-panel2/40 px-2 py-1.5 text-left hover:border-rf/40"
                onClick={() => dispatch({ type: "select", selection: { type: "component", id: component.id } })}
              >
                <span className="truncate text-[11px] text-ink">{component.name}</span>
                <span className="mono shrink-0 text-[10px] text-muted">
                  {Object.values(component.mount?.holes ?? {}).join(" ")}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-muted">Jumpers on this board: {jumpers.length}</div>

        <div className="flex gap-1.5">
          <button
            className="btn flex-1"
            disabled={inserted.length > 0}
            title={inserted.length > 0 ? "Remove the parts before you turn the board" : "Turn the board 90°"}
            onClick={() =>
              dispatch({
                type: "updateBreadboard",
                id: board.id,
                patch: { rotation: (board.rotation + Math.PI / 2) % (Math.PI * 2) },
              })
            }
          >
            <RotateCw size={13} /> Rotate
          </button>
          <button
            className="btn btn-danger flex-1"
            onClick={() => dispatch({ type: "deleteBreadboard", id: board.id })}
          >
            <Trash2 size={13} /> Delete
          </button>
        </div>
      </div>
    );
  }

  if (selection?.type === "hole") {
    const [boardId, holeId] = [selection.id.slice(0, selection.id.indexOf(":")), selection.id.slice(selection.id.indexOf(":") + 1)];
    const board = boards.find((b) => b.id === boardId);
    const hole = getHole(holeId);
    if (!board || !hole) return null;
    const node = holeNodeId(hole, board);
    const group = holesOnSameNode(hole, board);
    const leads = state.workspace.components.flatMap((c) =>
      c.mount?.breadboardId === board.id
        ? Object.entries(c.mount.holes)
            .filter(([, id]) => group.some((h) => h.id === id))
            .map(([pinId]) => ({ componentId: c.id, name: c.name, pinId }))
        : [],
    );
    const localWires = state.workspace.wires.filter((w) => {
      const ends = [w.from, w.to];
      return ends.some((ref) => ref.componentId === board.id && group.some((h) => h.id === ref.pinId));
    });
    return (
      <div className="space-y-4 p-3">
        <div>
          <span className="section-title">Breadboard hole</span>
          <h2 className="mt-1 text-[14px] font-semibold text-ink">{hole.id}</h2>
          <p className="mt-0.5 text-[11px] text-muted">{describeHole(hole)}</p>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <Stat label="Row" value={hole.row} />
          <Stat label="Column" value={String(hole.column)} />
          <Stat label="Type" value={hole.kind === "rail" ? "Power rail" : "Terminal strip"} />
          <Stat label="Node size" value={String(group.length)} />
        </div>
        <div className="rounded border border-line bg-panel2/40 p-2.5 text-[11px]">
          <div className="text-muted">Electrical node</div>
          <div className="mono mt-0.5 break-all text-[10.5px] text-rf">{node}</div>
          <div className="mt-1 text-muted">Connected holes</div>
          <div className="mono mt-0.5 text-[10.5px] leading-relaxed text-ink">{group.map((h) => h.id).join("  ")}</div>
        </div>
        <div>
          <span className="section-title">Leads in this node</span>
          <div className="mt-1 space-y-1 text-[11px]">
            {leads.length === 0 ? (
              <p className="text-muted">No component lead in this node.</p>
            ) : (
              leads.map((lead) => (
                <div key={`${lead.componentId}-${lead.pinId}`} className="text-ink">
                  {lead.name} <span className="mono text-[10px] text-muted">pin {lead.pinId}</span>
                </div>
              ))
            )}
            {localWires.map((w) => {
              const fromHere =
                w.from.componentId === board.id && group.some((h) => h.id === w.from.pinId);
              const other = fromHere ? w.to : w.from;
              const otherBoard = boards.find((b) => b.id === other.componentId);
              const otherComponent = state.workspace.components.find((c) => c.id === other.componentId);
              const otherPin = otherComponent
                ? getSpec(otherComponent.specId)?.pins.find((p) => p.id === other.pinId)
                : undefined;
              const label = otherBoard
                ? `${otherBoard.name} ${other.pinId}`
                : `${otherComponent?.name ?? "?"} ${otherPin?.label ?? other.pinId}`;
              return (
                <div key={w.id} className="flex justify-between gap-2 text-ink">
                  <span className="text-muted">Jumper to</span>
                  <span className="min-w-0 truncate text-right">{label}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="rounded border border-line bg-panel2/40 p-2.5 text-[10.5px] leading-relaxed text-muted">
          Node voltage is not solved for DC circuits. The link budget and the harvested power are computed
          from the RF model; the LED current is solved from this node graph.
        </div>
        <button
          className="btn w-full"
          onClick={() =>
            dispatch({ type: "startWire", pin: { componentId: board.id, pinId: hole.id } })
          }
        >
          Start a jumper from {hole.id}
        </button>
      </div>
    );
  }

  if (component && spec) {
    const values = draft ?? component.props;
    const connectedPins = new Set<string>();
    state.workspace.wires.forEach((w) => {
      if (w.from.componentId === component.id) connectedPins.add(w.from.pinId);
      if (w.to.componentId === component.id) connectedPins.add(w.to.pinId);
    });
    const nets = buildNets(state.workspace.components, state.workspace.wires, boards);
    const header = boardPinTable(spec.id);

    const commit = (key: string, value: string | number | boolean) => {
      setDraft({ ...(draft ?? {}), [key]: value });
    };

    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-line px-3 py-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                {spec.kind === "module" ? <Boxes size={13} className="text-harvest" /> : <Zap size={13} className="text-rf" />}
                <span className="mono text-[9.5px] uppercase tracking-wide text-muted">{spec.category}</span>
              </div>
              <h2 className="mt-1 text-[14px] font-semibold text-ink">{component.name}</h2>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">{spec.short}</p>
            </div>
            <button className="btn-icon" onClick={() => dispatch({ type: "dialog", kind: "module", payload: component.id })} title="Component information">
              <Info size={14} />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            <span className="chip">{spec.kind === "module" ? "Prebuilt module" : "Individual component"}</span>
            <span className="chip mono">{component.id.split("-").slice(-1)[0]}</span>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
          {header && (
            <div className="rounded border border-line bg-panel2/40 p-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{header.model}</span>
                <span className="mono text-[10px] text-muted">{header.pins.length} header pins</span>
              </div>
              <p className="mt-1 text-[10.5px] leading-snug text-muted">
                The 3D model shows the printed pin names of this board. Only the pins listed below are
                wired into the simulation.
              </p>
              <details className="mt-1.5">
                <summary className="cursor-pointer text-[10.5px] text-rf">Show pin names and functions</summary>
                <div className="mt-1.5 max-h-44 space-y-0.5 overflow-y-auto pr-1">
                  {header.pins.map((pin, index) => (
                    <div key={`${pin.name}-${index}`} className="flex justify-between gap-2 text-[10px]">
                      <span className="mono shrink-0 text-ink">{pin.name}</span>
                      <span className="truncate text-right text-muted">{pin.fn}</span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}

          <PartInfo specId={component.specId} />

          <div>
            <span className="section-title">Assigned device</span>
            <div className="mt-1.5 flex gap-1">
              {[0, 1, 2, 3].map((device) => (
                <button
                  key={device}
                  className={`flex-1 rounded border px-2 py-1 text-[11px] ${
                    component.device === device
                      ? "border-rf/60 bg-rf/10 text-rf"
                      : "border-line text-muted hover:text-ink"
                  }`}
                  onClick={() =>
                    dispatch({ type: "setDevice", id: component.id, device: device as 0 | 1 | 2 | 3 })
                  }
                >
                  {device === 0 ? "None" : `Dev ${device}`}
                </button>
              ))}
            </div>
            <div className="mt-1.5 rounded border border-line/70 bg-panel2/30 px-2 py-1 text-[10.5px] text-muted">
              {component.mount
                ? `On ${boards.find((b) => b.id === component.mount!.breadboardId)?.name ?? "a board"} · ${Object.values(component.mount.holes).join(" / ")}`
                : "Not inserted in a board. Drop it on a hole to push its leads in."}
            </div>
          </div>

          {spec.fields.length > 0 && (
            <div className="space-y-2.5">
              <span className="section-title">Properties</span>
              {spec.fields.map((field) => (
                <FieldRow
                  key={field.key}
                  field={field}
                  value={values[field.key] ?? spec.defaults[field.key] ?? ""}
                  onChange={(value) => commit(field.key, value)}
                />
              ))}
              <div className="flex items-center gap-2 pt-1">
                <button
                  className="btn btn-primary flex-1"
                  disabled={!draft}
                  onClick={() => {
                    if (!draft) return;
                    dispatch({ type: "setProps", id: component.id, patch: draft });
                    setDraft(null);
                  }}
                >
                  Apply changes
                </button>
                <button
                  className="btn"
                  disabled={!draft}
                  onClick={() => setDraft(null)}
                  title="Discard staged edits"
                >
                  Revert
                </button>
              </div>
              <button
                className="w-full text-left text-[11px] text-muted hover:text-ink"
                onClick={() => {
                  dispatch({ type: "setProps", id: component.id, patch: { ...spec.defaults } });
                  setDraft(null);
                }}
              >
                Reset to default values
              </button>
            </div>
          )}

          <div>
            <span className="section-title">Pins ({spec.pins.length})</span>
            <div className="mt-1.5 space-y-1">
              {spec.pins.map((pin) => {
                const connected = connectedPins.has(pin.id);
                return (
                  <button
                    key={pin.id}
                    className="flex w-full items-center justify-between gap-2 rounded border border-line/70 bg-panel2/40 px-2 py-1.5 text-left hover:border-rf/40"
                    onClick={() => {
                      dispatch({ type: "startWire", pin: { componentId: component.id, pinId: pin.id } });
                    }}
                    title={pin.description}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: PIN_COLOR[pin.type] }} />
                      <span className="mono text-[11px] text-ink">{pin.label}</span>
                      <span className="text-[10px] text-muted">{pin.type}</span>
                    </span>
                    <span className={`text-[10px] ${connected ? "text-ok" : "text-warn"}`}>
                      {connected ? "wired" : "open"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="section-title">Electrical nodes</span>
            <div className="mt-1.5 space-y-0.5">
              {spec.pins.map((pin) => {
                const net = netOf(nets, { componentId: component.id, pinId: pin.id });
                return (
                  <div key={pin.id} className="flex justify-between gap-2 text-[10.5px]">
                    <span className="mono text-ink">{pin.label}</span>
                    <span className={`mono truncate ${net ? "text-muted" : "text-warn"}`}>
                      {net ? net.replace(/^[^:]+:/, "") : "not connected"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {component.mount && (
            <div className="rounded border border-rf/30 bg-rf/5 p-2.5 text-[11px]">
              <div className="flex items-center gap-1.5 font-medium text-rf">
                <CheckCircle2 size={12} /> Inserted in a breadboard
              </div>
              <div className="mt-1 space-y-0.5 text-muted">
                {Object.entries(component.mount.holes).map(([pinId, holeId]) => (
                  <div key={pinId} className="flex justify-between gap-2">
                    <span className="text-ink">
                      {spec.pins.find((p) => p.id === pinId)?.label ?? pinId}
                    </span>
                    <span className="mono">{holeId}</span>
                  </div>
                ))}
              </div>
              <button
                className="btn mt-2 w-full text-[11px]"
                onClick={() => dispatch({ type: "mount", id: component.id, mount: null })}
              >
                Remove leads from board
              </button>
            </div>
          )}

          <div>
            <span className="section-title">How it works</span>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{spec.info.fn}</p>
            <ul className="mt-2 space-y-1">
              {spec.info.specs.slice(0, 3).map((line) => (
                <li key={line} className="flex gap-1.5 text-[11px] text-muted">
                  <span className="text-rf">·</span>
                  {line}
                </li>
              ))}
            </ul>
            <button
              className="btn mt-2 w-full"
              onClick={() => dispatch({ type: "dialog", kind: "module", payload: component.id })}
            >
              Learn how it works
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 border-t border-line p-2">
          <button className="btn flex-1" onClick={() => dispatch({ type: "rotate", id: component.id })}>
            <RotateCw size={13} /> Rotate
          </button>
          <button
            className="btn btn-danger flex-1"
            onClick={() => dispatch({ type: "dialog", kind: "delete" })}
          >
            <Trash2 size={13} /> Delete
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 overflow-y-auto p-3">
      <div>
        <span className="section-title">Workspace</span>
        <h2 className="mt-1 text-[14px] font-semibold text-ink">{state.workspace.name}</h2>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
          <Stat label="Components" value={String(state.workspace.components.length)} />
          <Stat label="Wires" value={String(state.workspace.wires.length)} />
          <Stat label="Breadboards" value={String(boards.length)} />
          <Stat label="Inserted" value={String(state.workspace.components.filter((c) => c.mount).length)} />
          <Stat label="Devices" value={`${new Set(state.workspace.components.filter((c) => c.device > 0).map((c) => c.device)).size}/3`} />
          <Stat label="Mode" value={plant.mode === "harvesting" ? "Harvest" : "Low power"} />
        </div>
      </div>

      <div>
        <span className="section-title">Validation</span>
        <div
          className={`mt-1.5 rounded border p-2 text-[11.5px] ${
            validation.ready ? "border-ok/30 bg-ok/5 text-ok" : "border-warn/30 bg-warn/5 text-warn"
          }`}
        >
          <div className="flex items-center gap-1.5 font-medium">
            {validation.ready ? <CheckCircle2 size={13} /> : <TriangleAlert size={13} />}
            {validation.globalStatus}
          </div>
          <p className="mt-1 text-[10.5px] leading-snug text-muted">{validation.summary}</p>
          <div className="mt-1.5 space-y-1">
            {validation.devices.map((device) => (
              <div key={device.device} className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-muted">Device {device.device}</span>
                <span
                  className={
                    device.status === "ready"
                      ? "mono text-ok"
                      : device.status === "error"
                        ? "mono text-err"
                        : device.status === "absent"
                          ? "mono text-muted"
                          : "mono text-warn"
                  }
                >
                  {device.status === "absent" ? "not present" : device.status}
                </span>
              </div>
            ))}
          </div>
          {!validation.ready && (
            <ul className="mt-1.5 space-y-1 text-[10.5px] leading-snug text-muted">
              {validation.problems.slice(0, 3).map((problem) => (
                <li key={problem}>· {problem}</li>
              ))}
            </ul>
          )}
          <button
            className="btn mt-2 w-full text-[11px]"
            onClick={() => dispatch({ type: "dialog", kind: "validation" })}
          >
            Open validation report
          </button>
        </div>
      </div>

      <div>
        <span className="section-title">Live link budget</span>
        <div className="mt-1.5 space-y-1 text-[11px]">
          <Row label="Incident at tag" value={formatDbm(budget.incidentDbm)} />
          <Row label="Direct at receiver" value={formatDbm(budget.directDbm)} />
          <Row label="Reflected (state 1)" value={formatDbm(budget.reflected1Dbm)} />
          <Row label="Modulation signal" value={formatDbm(budget.signalDbm)} />
          <Row label="Noise + interference" value={formatDbm(budget.noiseDbm)} />
          <Row label="SNR" value={`${budget.snrDb.toFixed(1)} dB`} tone={budget.snrDb > 10 ? "ok" : "warn"} />
          <Row label="Harvested now" value={formatPower(sim.harvestedW)} tone="harvest" />
        </div>
      </div>

      <div className="rounded border border-line bg-panel2/40 p-2.5 text-[11px] leading-relaxed text-muted">
        Select a component or wire in the workbench to inspect its pins, properties and simulation role.
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-panel2/40 px-2 py-1.5">
      <div className="text-[9.5px] uppercase tracking-wide text-muted">{label}</div>
      <div className="mono text-[12px] text-ink">{value}</div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "harvest" }) {
  const color =
    tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "harvest" ? "text-harvest" : "text-ink";
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted">{label}</span>
      <span className={`mono ${color}`}>{value}</span>
    </div>
  );
}

function FieldRow({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: string | number | boolean;
  onChange: (value: string | number | boolean) => void;
}) {
  if (field.type === "boolean") {
    return (
      <label className="flex cursor-pointer items-center justify-between gap-2 rounded border border-line bg-panel2/40 px-2 py-1.5">
        <span className="text-[11.5px] text-ink">{field.label}</span>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
          className="accent-[#22d3ee]"
        />
      </label>
    );
  }

  return (
    <label className="block">
      <span className="field-label">
        {field.label}
        {field.unit ? <span className="ml-1 normal-case text-muted/70">({field.unit})</span> : null}
      </span>
      {field.type === "select" ? (
        <select className="input" value={String(value)} onChange={(event) => onChange(event.target.value)}>
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="input"
          type={field.type === "number" ? "number" : "text"}
          value={String(value)}
          min={field.min}
          max={field.max}
          step={field.step ?? "any"}
          onChange={(event) =>
            onChange(field.type === "number" ? Number(event.target.value) : event.target.value)
          }
        />
      )}
      {field.help && <span className="mt-1 block text-[10px] leading-snug text-muted/80">{field.help}</span>}
    </label>
  );
}
