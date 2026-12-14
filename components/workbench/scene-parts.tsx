"use client";

import React, { useMemo, useRef, useState } from "react";
import { Html, Line } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { useWorkspace } from "@/lib/simulator-store";
import { useSimulation } from "@/lib/simulation-context";
import { getSpec } from "@/lib/component-registry";
import { checkConnection, PIN_COLOR, WIRE_INSULATION } from "@/lib/connection-system";
import { footprint, laneHeight, routeWires, type RouterBox } from "@/lib/wire-routing";
import { jumperLane, routeJumpers, type JumperInput } from "@/lib/wire-routing/jumpers";
import type { PinDef, PlacedBreadboard, PlacedComponent, Wire } from "@/types/components";
import { ComponentModel } from "./models";
import { BreadboardModel } from "./models/breadboard";
import {
  BOARD_DEPTH,
  BOARD_TOP,
  BOARD_WIDTH,
  describeHole,
  getHole,
  holeNodeId,
  holeWorld,
  holesOnSameNode,
  occupiedHoles,
  planInsertion,
} from "@/lib/breadboard";

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function pinWorld(component: PlacedComponent, pin: PinDef): THREE.Vector3 {
  const v = new THREE.Vector3(...pin.offset);
  v.applyAxisAngle(Y_AXIS, component.rotation);
  v.add(new THREE.Vector3(...component.position));
  return v;
}

/**
 * Resolve any wire endpoint. A pin belongs either to a component or to a hole
 * of a breadboard; holes are addressed as pins of the board itself.
 */
export function endpointWorld(
  ref: { componentId: string; pinId: string },
  components: PlacedComponent[],
  boards: PlacedBreadboard[],
): THREE.Vector3 | null {
  const board = boards.find((b) => b.id === ref.componentId);
  if (board) {
    const hole = getHole(ref.pinId);
    if (!hole) return null;
    return new THREE.Vector3(...holeWorld(board, hole, BOARD_TOP + 0.035));
  }
  const component = components.find((c) => c.id === ref.componentId);
  if (!component) return null;
  const pin = getSpec(component.specId)?.pins.find((p) => p.id === ref.pinId);
  if (!pin) return null;
  return pinWorld(component, pin);
}

export function ComponentsLayer({ dragRef }: { dragRef: React.MutableRefObject<{ id: string } | null> }) {
  const { state, dispatch, toast } = useWorkspace();
  const { ledCurrentMa } = useSimulation();
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const [hovered, setHovered] = useState<{ componentId: string; pinId: string } | null>(null);

  const handlePointerDown = (event: ThreeEvent<PointerEvent>, component: PlacedComponent) => {
    event.stopPropagation();
    dragRef.current = { id: component.id };
    if (controls) controls.enabled = false;
    dispatch({ type: "select", selection: { type: "component", id: component.id } });
  };

  const handlePinClick = (
    event: ThreeEvent<MouseEvent>,
    component: PlacedComponent,
    pin: PinDef,
    spec: ReturnType<typeof getSpec>,
  ) => {
    event.stopPropagation();
    if (!spec) return;

    const start = state.wireStart;
    if (!start) {
      dispatch({ type: "startWire", pin: { componentId: component.id, pinId: pin.id } });
      dispatch({ type: "select", selection: { type: "component", id: component.id } });
      toast(`${pin.label} selected. Click a compatible pin to create the connection.`);
      return;
    }

    if (start.componentId === component.id && start.pinId === pin.id) {
      dispatch({ type: "startWire", pin: null });
      toast("Wire cancelled.");
      return;
    }

    // The other end may be a breadboard hole: a jumper from a hole to a pin.
    const startBoard = (state.workspace.breadboards ?? []).find((b) => b.id === start.componentId);
    if (startBoard) {
      const hole = getHole(start.pinId);
      if (!hole) {
        dispatch({ type: "startWire", pin: null });
        return;
      }
      if (pin.type === "rf") {
        toast("RF ports join only RF ports. A breadboard jumper cannot carry the carrier.", "error");
        dispatch({ type: "startWire", pin: null });
        return;
      }
      const duplicate = state.workspace.wires.some(
        (w) =>
          (w.from.componentId === start.componentId && w.from.pinId === start.pinId && w.to.componentId === component.id && w.to.pinId === pin.id) ||
          (w.to.componentId === start.componentId && w.to.pinId === start.pinId && w.from.componentId === component.id && w.from.pinId === pin.id),
      );
      if (duplicate) {
        toast("A jumper already connects these two points.", "warn");
        dispatch({ type: "startWire", pin: null });
        return;
      }
      const id = `wire-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      dispatch({
        type: "addWire",
        wire: { id, from: start, to: { componentId: component.id, pinId: pin.id }, kind: pin.type },
      });
      dispatch({ type: "select", selection: { type: "wire", id } });
      return;
    }

    const fromComponent = state.workspace.components.find((c) => c.id === start.componentId);
    const fromSpec = fromComponent ? getSpec(fromComponent.specId) : undefined;
    const fromPin = fromSpec?.pins.find((p) => p.id === start.pinId);
    if (!fromComponent || !fromSpec || !fromPin) {
      dispatch({ type: "startWire", pin: null });
      return;
    }

    const result = checkConnection(
      { spec: fromSpec, pin: fromPin, componentId: fromComponent.id },
      { spec, pin, componentId: component.id },
    );
    if (!result.ok) {
      toast(result.message, "error");
      dispatch({ type: "startWire", pin: null });
      return;
    }

    const duplicate = state.workspace.wires.some(
      (w) =>
        (w.from.componentId === start.componentId &&
          w.from.pinId === start.pinId &&
          w.to.componentId === component.id &&
          w.to.pinId === pin.id) ||
        (w.to.componentId === start.componentId &&
          w.to.pinId === start.pinId &&
          w.from.componentId === component.id &&
          w.from.pinId === pin.id),
    );
    if (duplicate) {
      toast("These two pins are already connected.", "warn");
      dispatch({ type: "startWire", pin: null });
      return;
    }

    const id = `wire-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    dispatch({
      type: "addWire",
      wire: { id, from: start, to: { componentId: component.id, pinId: pin.id }, kind: pin.type },
    });
    dispatch({ type: "select", selection: { type: "wire", id } });
  };

  return (
    <group>
      {state.workspace.components.map((component) => {
        const spec = getSpec(component.specId);
        if (!spec) return null;
        const selected = state.selection?.type === "component" && state.selection.id === component.id;
        const [w] = spec.model.size;
        const isWireStartComp = state.wireStart?.componentId === component.id;

        return (
          <group
            key={component.id}
            position={component.position}
            rotation={[0, component.rotation, 0]}
            onPointerDown={(e) => handlePointerDown(e, component)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (spec.kind === "module") {
                dispatch({ type: "dialog", kind: "module", payload: component.id });
              }
            }}
          >
            <ComponentModel spec={spec} pinsActive={selected} props={component.props} />
            {spec.id === "led" && (ledCurrentMa[component.id] ?? 0) > 0.2 && (
              <group position={[0, 0.3, 0]} raycast={() => null}>
                <mesh raycast={() => null}>
                  <sphereGeometry args={[0.055, 12, 10]} />
                  <meshBasicMaterial
                    color="#ff8a80"
                    transparent
                    opacity={Math.min(0.85, 0.3 + (ledCurrentMa[component.id] ?? 0) / 25)}
                    depthWrite={false}
                  />
                </mesh>
                <pointLight
                  color="#ff6b6b"
                  intensity={Math.min(2.4, (ledCurrentMa[component.id] ?? 0) / 8)}
                  distance={2.2}
                />
              </group>
            )}
            {selected && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
                <ringGeometry args={[Math.max(w * 0.7, 0.45), Math.max(w * 0.75, 0.5), 40]} />
                <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} side={THREE.DoubleSide} />
              </mesh>
            )}
            {isWireStartComp && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                <ringGeometry args={[Math.max(w * 0.8, 0.55), Math.max(w * 0.85, 0.6), 40]} />
                <meshBasicMaterial color="#22c55e" transparent opacity={0.7} side={THREE.DoubleSide} />
              </mesh>
            )}

            {spec.pins.map((pin) => {
              const isStart = state.wireStart?.componentId === component.id && state.wireStart.pinId === pin.id;
              const isHovered = hovered?.componentId === component.id && hovered.pinId === pin.id;
              return (
                <group key={pin.id} position={pin.offset}>
                  {/* metallic terminal post: the wire ends on this, not on the body */}
                  <mesh position={[0, 0.026, 0]} castShadow>
                    <cylinderGeometry args={[0.02, 0.02, 0.052, 12]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.3} />
                  </mesh>
                  {/* small insulation-collar ring marks the net without a glowing ball */}
                  <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
                    <ringGeometry args={[0.02, 0.03, 16]} />
                    <meshStandardMaterial
                      color={isStart ? "#22c55e" : PIN_COLOR[pin.type]}
                      emissive={isStart ? "#22c55e" : PIN_COLOR[pin.type]}
                      emissiveIntensity={isHovered || isStart ? 1.1 : 0.12}
                      metalness={0.3}
                      roughness={0.5}
                    />
                  </mesh>
                  <mesh
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      setHovered({ componentId: component.id, pinId: pin.id });
                    }}
                    onPointerOut={(e) => {
                      e.stopPropagation();
                      setHovered(null);
                    }}
                    onClick={(e) => handlePinClick(e, component, pin, spec)}
                  >
                    <sphereGeometry args={[0.075, 10, 8]} />
                    <meshStandardMaterial transparent opacity={0} depthWrite={false} />
                  </mesh>
                  {isHovered && (
                    <Html center distanceFactor={9} position={[0, 0.24, 0]} style={{ pointerEvents: "none" }}>
                      <div className="whitespace-nowrap rounded border border-line bg-bg/95 px-2 py-1 text-[10px] leading-tight text-ink shadow-lg">
                        <div className="font-semibold">{pin.label}</div>
                        <div className="text-muted">{pin.description}</div>
                        <div className="mono mt-0.5 text-[9px] text-rf">
                          {pin.type.toUpperCase()} · {pin.direction}
                        </div>
                      </div>
                    </Html>
                  )}
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

/** Insulated hookup wire drawn as a tube along the routed polyline. */
function WireMesh({
  points,
  color,
  selected,
  onClick,
}: {
  points: THREE.Vector3[];
  color: string;
  selected: boolean;
  onClick: (event: ThreeEvent<MouseEvent>) => void;
}) {
  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(points, false, "centripetal", 0.5),
    [points],
  );
  const segments = useMemo(
    () => Math.min(260, Math.max(16, Math.round(curve.getLength() * 9))),
    [curve],
  );
  const geometry = useMemo(
    () => new THREE.TubeGeometry(curve, segments, selected ? 0.019 : 0.013, 7, false),
    [curve, segments, selected],
  );
  // Invisible wider tube: a 1.3 cm wire is too thin to hit with the mouse.
  // It stops short of both pins so the pin click targets stay reachable.
  const pickGeometry = useMemo(() => {
    const samples = curve.getPoints(48);
    const total = curve.getLength();
    const trimmed = samples.filter((_, index) => {
      const along = (index / (samples.length - 1)) * total;
      return along > 0.16 && along < total - 0.16;
    });
    if (trimmed.length < 2) return null;
    const pickCurve = new THREE.CatmullRomCurve3(trimmed, false, "centripetal", 0.5);
    return new THREE.TubeGeometry(pickCurve, Math.max(12, Math.round(segments / 2)), 0.06, 5, false);
  }, [curve, segments]);

  // short shrink-sleeve where the wire meets the terminal
  const ends = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    const first = points[0];
    const second = points[1] ?? first;
    const last = points[points.length - 1];
    const beforeLast = points[points.length - 2] ?? last;
    const d1 = first.clone().sub(second).normalize();
    const d2 = last.clone().sub(beforeLast).normalize();
    return [
      {
        at: first.clone().add(second.clone().sub(first).normalize().multiplyScalar(0.055)),
        quaternion: new THREE.Quaternion().setFromUnitVectors(up, d1),
      },
      {
        at: last.clone().add(beforeLast.clone().sub(last).normalize().multiplyScalar(0.055)),
        quaternion: new THREE.Quaternion().setFromUnitVectors(up, d2),
      },
    ];
  }, [points]);

  return (
    <group>
      <mesh geometry={geometry} castShadow raycast={() => null}>
        <meshStandardMaterial
          color={selected ? "#f8fafc" : color}
          roughness={0.55}
          metalness={0.16}
          emissive={color}
          emissiveIntensity={selected ? 0.45 : 0.04}
        />
      </mesh>
      {pickGeometry && (
        <mesh geometry={pickGeometry} onClick={onClick}>
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {ends.map((end, index) => (
        <mesh key={index} position={end.at} quaternion={end.quaternion} raycast={() => null}>
          <cylinderGeometry args={[0.032, 0.032, 0.07, 10]} />
          <meshStandardMaterial color="#0e1218" roughness={0.6} metalness={0.12} />
        </mesh>
      ))}
    </group>
  );
}

export function WiresLayer() {
  const { state, dispatch } = useWorkspace();

  const boxes: RouterBox[] = useMemo(() => {
    const parts = state.workspace.components.flatMap((component) => {
      const spec = getSpec(component.specId);
      if (!spec) return [];
      const tall = spec.model.shape === "antenna" || spec.model.size[1] >= 0.55;
      return [footprint(component.id, component.position, component.rotation, spec.model.size, tall)];
    });
    // A bench wire never crosses the breadboard: jumpers are routed separately,
    // so the body of a board is a hard obstacle for every other wire.
    const boards = (state.workspace.breadboards ?? []).map((board) =>
      footprint(board.id, board.position, board.rotation, [BOARD_WIDTH, 0.2, BOARD_DEPTH], true),
    );
    return [...parts, ...boards];
  }, [state.workspace.components, state.workspace.breadboards]);

  const routes = useMemo(() => {
    const components = state.workspace.components;
    const boards = state.workspace.breadboards ?? [];
    const inputs: Array<{
      a: THREE.Vector3;
      b: THREE.Vector3;
      lane: number;
      fromId: string;
      toId: string;
    }> = [];
    const inputIndex = new Map<number, number>();

    // Free space around the leads of inserted parts, in board coordinates. A
    // jumper prefers the lane and the elbow that do not run across a part.
    const obstaclesByBoard = new Map<string, Array<[number, number]>>();
    for (const key of occupiedHoles(components, boards).keys()) {
      const split = key.indexOf(":");
      const boardId = key.slice(0, split);
      const hole = getHole(key.slice(split + 1));
      if (!hole) continue;
      const list = obstaclesByBoard.get(boardId) ?? [];
      list.push([hole.x, hole.z]);
      obstaclesByBoard.set(boardId, list);
    }

    const jumpers: JumperInput[] = [];
    const jumperIndex = new Map<number, number>();

    state.workspace.wires.forEach((wire, wireIndex) => {
      const a = endpointWorld(wire.from, components, boards);
      const b = endpointWorld(wire.to, components, boards);
      if (!a || !b) return;
      const board =
        boards.find((entry) => entry.id === wire.from.componentId) ??
        boards.find((entry) => entry.id === wire.to.componentId);
      if (board) {
        // Short orthogonal jumper in the local frame of the board.
        jumperIndex.set(wireIndex, jumpers.length);
        jumpers.push({
          a,
          b,
          board,
          lane: jumperLane(jumpers.length),
          obstacles: obstaclesByBoard.get(board.id) ?? [],
        });
        return;
      }
      inputIndex.set(wireIndex, inputs.length);
      inputs.push({
        a,
        b,
        // a wire keeps its lane for as long as it exists, so parallel runs
        // never swap above each other while the circuit changes
        lane: laneHeight(wireIndex),
        fromId: wire.from.componentId,
        toId: wire.to.componentId,
      });
    });

    const result = routeWires(inputs, boxes);
    const jumperResult = routeJumpers(jumpers);
    return state.workspace.wires.map((wire, wireIndex) => {
      const input = inputIndex.get(wireIndex);
      if (input !== undefined) {
        return { wire, points: result.get(input)?.points ?? null };
      }
      const jumper = jumperIndex.get(wireIndex);
      return { wire, points: jumper === undefined ? null : jumperResult.get(jumper) ?? null };
    });
  }, [state.workspace.wires, state.workspace.components, state.workspace.breadboards, boxes]);

  return (
    <group>
      {routes.map(({ wire, points }) => {
        if (!points || points.length < 2) return null;
        const selected = state.selection?.type === "wire" && state.selection.id === wire.id;
        return (
          <WireMesh
            key={wire.id}
            points={points}
            color={wire.color ?? WIRE_INSULATION[wire.kind]}
            selected={selected}
            onClick={(event) => {
              event.stopPropagation();
              dispatch({ type: "select", selection: { type: "wire", id: wire.id } });
            }}
          />
        );
      })}
    </group>
  );
}

/* ------------------------------------------------------------------------- */
/* Breadboards: holes, insertion, jumpers and the teaching overlay            */
/* ------------------------------------------------------------------------- */


/** Device identity above each board, so the three assemblies are never confused. */
const BOARD_LABELS: Record<number, { label: string; color: string }> = {
  1: { label: "DEVICE 1 — RF TRANSMITTER", color: "#6d28d9" },
  2: { label: "DEVICE 2 — BACKSCATTER TAG", color: "#0d9488" },
  3: { label: "DEVICE 3 — RF RECEIVER", color: "#15803d" },
};

function BoardLabel({ board }: { board: PlacedBreadboard }) {
  const info = BOARD_LABELS[board.device];
  return (
    <Html position={[0, 1.05, 0]} center distanceFactor={22} style={{ pointerEvents: "none" }}>
      <div
        className="whitespace-nowrap rounded-full border bg-white/90 px-2.5 py-[3px] text-[9px] font-semibold tracking-[0.14em] shadow"
        style={{
          borderColor: info ? `${info.color}66` : "#94a3b8",
          color: info?.color ?? "#475569",
        }}
      >
        {info?.label ?? board.name}
      </div>
    </Html>
  );
}

export function BreadboardsLayer({
  dragRef,
}: {
  dragRef: React.MutableRefObject<{ id: string } | null>;
}) {
  const { state, dispatch, addComponentFromSpec, toast } = useWorkspace();
  const [hover, setHover] = useState<{ boardId: string; holeId: string } | null>(null);
  const boards = state.workspace.breadboards ?? [];
  const components = state.workspace.components;
  const pendingSpec = state.pendingSpecId ? getSpec(state.pendingSpecId) : undefined;

  const occupied = useMemo(() => occupiedHoles(components, boards), [components, boards]);

  const highlighted = useMemo<Record<string, string[]>>(() => {
    if (state.showInternalConnections) return {};

    // Selecting a part lights the holes its leads sit in; selecting a wire
    // lights the holes at both of its ends.
    if (state.selection?.type === "component") {
      const component = components.find((c) => c.id === state.selection!.id);
      if (component?.mount) {
        return { [component.mount.breadboardId]: Object.values(component.mount.holes) };
      }
    }
    if (state.selection?.type === "wire") {
      const wire = state.workspace.wires.find((w) => w.id === state.selection!.id);
      if (wire) {
        const out: Record<string, string[]> = {};
        for (const ref of [wire.from, wire.to]) {
          if (boards.some((b) => b.id === ref.componentId) && getHole(ref.pinId)) {
            (out[ref.componentId] ??= []).push(ref.pinId);
          }
        }
        if (Object.keys(out).length > 0) return out;
      }
    }

    const target =
      hover ? { boardId: hover.boardId, holeId: hover.holeId } :
      state.selection?.type === "hole"
        ? { boardId: state.selection.id.split(":")[0], holeId: state.selection.id.slice(state.selection.id.indexOf(":") + 1) }
        : null;
    if (!target) return {};
    const board = boards.find((b) => b.id === target.boardId);
    const hole = getHole(target.holeId);
    if (!board || !hole) return {};
    return { [board.id]: holesOnSameNode(hole, board).map((h) => h.id) };
  }, [hover, state.selection, state.showInternalConnections, boards, components, state.workspace.wires]);

  const hoveredHole = hover ? getHole(hover.holeId) : undefined;
  const hoveredBoard = hover ? boards.find((b) => b.id === hover.boardId) : undefined;

  const pinTypeOf = (ref: { componentId: string; pinId: string }) => {
    const component = components.find((c) => c.id === ref.componentId);
    if (!component) return undefined;
    return getSpec(component.specId)?.pins.find((p) => p.id === ref.pinId)?.type;
  };

  const insert = (board: PlacedBreadboard, holeId: string) => {
    if (!pendingSpec) return false;
    const hole = getHole(holeId);
    if (!hole) return false;
    const plan = planInsertion(pendingSpec, board, holeWorld(board, hole));
    if (!plan.ok) {
      toast(plan.error ?? "This part does not fit here.", "warn");
      return true;
    }
    const blocked = Object.values(plan.holes!).filter((id) => occupied.has(`${board.id}:${id}`));
    if (blocked.length > 0) {
      toast(`Holes ${blocked.join(", ")} already hold a lead. Choose a free strip.`, "warn");
      return true;
    }
    // A part pushed into a device board belongs to that device.
    const device = board.device || (board.position[0] < -4.8 ? 1 : board.position[0] < 4.8 ? 2 : 3);
    addComponentFromSpec(pendingSpec.id, plan.position!, device, {
      mount: { breadboardId: board.id, holes: plan.holes! },
      rotation: plan.rotation!,
    });
    dispatch({ type: "placeMode", specId: null });
    for (const warning of plan.warnings) toast(warning, "warn");
    toast(`${pendingSpec.name} inserted at ${Object.values(plan.holes!).slice(0, 2).join(" / ")}.`);
    return true;
  };

  const handleHoleClick = (board: PlacedBreadboard, holeId: string) => {
    if (insert(board, holeId)) return;
    const hole = getHole(holeId);
    if (!hole) return;

    const start = state.wireStart;
    if (!start) {
      dispatch({ type: "startWire", pin: { componentId: board.id, pinId: holeId } });
      dispatch({ type: "select", selection: { type: "hole", id: `${board.id}:${holeId}` } });
      toast(`${describeHole(hole)} selected. Click another hole or a pin to run a jumper.`);
      return;
    }

    if (start.componentId === board.id && start.pinId === holeId) {
      dispatch({ type: "startWire", pin: null });
      toast("Jumper cancelled.");
      return;
    }

    const startBoard = boards.find((b) => b.id === start.componentId);
    if (startBoard) {
      const startHole = getHole(start.pinId);
      if (startHole && startBoard.id === board.id) {
        if (holeNodeId(startHole, board) === holeNodeId(hole, board)) {
          toast("These holes are already the same node, so a jumper between them does nothing.", "warn");
          dispatch({ type: "startWire", pin: null });
          return;
        }
      }
    }

    const otherType = startBoard ? undefined : pinTypeOf(start);
    if (otherType === "rf") {
      toast("RF ports join only RF ports. A breadboard jumper cannot carry the carrier.", "error");
      dispatch({ type: "startWire", pin: null });
      return;
    }

    const duplicate = state.workspace.wires.some(
      (w) =>
        (w.from.componentId === start.componentId && w.from.pinId === start.pinId && w.to.componentId === board.id && w.to.pinId === holeId) ||
        (w.to.componentId === start.componentId && w.to.pinId === start.pinId && w.from.componentId === board.id && w.from.pinId === holeId),
    );
    if (duplicate) {
      toast("A jumper already connects these two points.", "warn");
      dispatch({ type: "startWire", pin: null });
      return;
    }

    const kind = otherType ?? "analog";
    const id = `wire-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    dispatch({
      type: "addWire",
      wire: { id, from: start, to: { componentId: board.id, pinId: holeId }, kind },
    });
    dispatch({ type: "select", selection: { type: "wire", id } });
  };

  const preview = useMemo(() => {
    if (!pendingSpec || !hover) return null;
    const board = boards.find((b) => b.id === hover.boardId);
    const hole = getHole(hover.holeId);
    if (!board || !hole) return null;
    const plan = planInsertion(pendingSpec, board, holeWorld(board, hole));
    return plan.ok ? plan : null;
  }, [pendingSpec, hover, boards]);

  if (boards.length === 0) return null;

  return (
    <group>
      {boards.map((board) => {
        const selected = state.selection?.type === "breadboard" && state.selection.id === board.id;
        const boardOccupied = [...occupied.keys()]
          .filter((key) => key.startsWith(`${board.id}:`))
          .map((key) => key.slice(board.id.length + 1));
        return (
          <group key={board.id} position={board.position} rotation={[0, board.rotation, 0]}>
            <BoardLabel board={board} />
            <group
              onPointerDown={(event) => {
                event.stopPropagation();
                dragRef.current = { id: board.id };
                dispatch({ type: "select", selection: { type: "breadboard", id: board.id } });
              }}
            >
              <BreadboardModel
                board={{ ...board, position: [0, 0, 0] }}
                highlight={highlighted[board.id] ?? []}
                occupied={boardOccupied}
                showInternal={state.showInternalConnections}
                onHoleOver={(holeId) => {
                  setHover(holeId ? { boardId: board.id, holeId } : null);
                }}
                onHoleClick={(holeId) => handleHoleClick(board, holeId)}
              />
            </group>
            {selected && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} raycast={() => null}>
                <ringGeometry args={[3.4, 3.5, 64]} />
                <meshBasicMaterial color="#22d3ee" transparent opacity={0.5} side={THREE.DoubleSide} />
              </mesh>
            )}

            {/* leads of inserted parts, drawn from the pin into the hole */}
            {components
              .filter((c) => c.mount?.breadboardId === board.id)
              .flatMap((component) => {
                const spec = getSpec(component.specId);
                if (!spec) return [];
                return Object.entries(component.mount!.holes).map(([pinId, holeId]) => {
                  const pin = spec.pins.find((p) => p.id === pinId);
                  const hole = getHole(holeId);
                  if (!pin || !hole) return null;
                  const pinPos = pinWorld(component, pin);
                  const target = new THREE.Vector3(...holeWorld(board, hole, BOARD_TOP + 0.02));
                  const start = pinPos.clone();
                  const mid = start.clone().lerp(target, 0.5);
                  mid.y = Math.max(start.y, target.y) + 0.02;
                  const curve = new THREE.QuadraticBezierCurve3(start, mid, target);
                  return (
                    <mesh key={`${component.id}-${pinId}`} raycast={() => null}>
                      <tubeGeometry args={[curve, 12, 0.008, 5, false]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.3} />
                    </mesh>
                  );
                });
              })}
          </group>
        );
      })}

      {hoveredHole && hoveredBoard && (
        <Html
          position={[
            hoveredBoard.position[0] + hoveredHole.x * Math.cos(hoveredBoard.rotation) + hoveredHole.z * Math.sin(hoveredBoard.rotation),
            BOARD_TOP + 0.35,
            hoveredBoard.position[2] - hoveredHole.x * Math.sin(hoveredBoard.rotation) + hoveredHole.z * Math.cos(hoveredBoard.rotation),
          ]}
          center
          distanceFactor={8}
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded border border-line bg-bg/95 px-2 py-1 text-[10px] leading-tight text-ink shadow-lg">
            <div className="font-semibold">{describeHole(hoveredHole)}</div>
            <div className="mono text-[9px] text-rf">
              node {holeNodeId(hoveredHole, hoveredBoard).split(":").slice(-1)[0]}
            </div>
            <div className="text-[9px] text-muted">
              {hoveredHole.kind === "rail" ? "Power rail — check the split" : "Connected to the other holes of this strip"}
            </div>
          </div>
        </Html>
      )}

      {preview && (
        <group position={preview.position} rotation={[0, preview.rotation ?? 0, 0]}>
          {pendingSpec && <ComponentModel spec={pendingSpec} ghost />}
        </group>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------------- */
/* Wireless visualisation: directional RF wavefronts travelling device-to-device */
/* ------------------------------------------------------------------------- */

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

type Point3 = [number, number, number];

/**
 * Thin curved wavefront bands that travel from one antenna to another.
 * Nothing expands into a globe: the arcs stay inside the path corridor and
 * fade in and out along it.
 */
function WavefrontPath({
  from,
  to,
  color,
  active,
  strength,
  phase,
  count = 4,
}: {
  from: Point3;
  to: Point3;
  color: string;
  active: boolean;
  strength: number;
  /** 0..1 travel phase derived from the simulation clock, so pausing freezes it. */
  phase: number;
  count?: number;
}) {
  const { center, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    const len = Math.max(0.001, direction.length());
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction.normalize());
    return { center: a.clone().add(b).multiplyScalar(0.5), quaternion: quat, length: len };
  }, [from, to]);

  const arc = Math.PI * 0.78;

  return (
    <group position={center} quaternion={quaternion}>
      {Array.from({ length: count }).map((_, i) => {
        const p = (phase + i / count) % 1;
        const opacity = active ? Math.pow(Math.sin(Math.PI * p), 1.4) * 0.5 * strength : 0;
        return (
          <mesh
            key={i}
            position={[0, 0, (p - 0.5) * length]}
            scale={0.72 + p * 0.62}
            rotation={[0, 0, Math.PI / 2 - arc / 2]}
            renderOrder={4}
          >
            <torusGeometry args={[1.0, 0.013, 5, 48, arc]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={opacity}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** Soft glow that marks the receiving antenna and flashes on each decoded frame. */
function ReceiverIndicator({
  position,
  active,
  color,
  time,
  lastFrameAt,
  pulseOk,
}: {
  position: Point3;
  active: boolean;
  color: string;
  time: number;
  lastFrameAt: number | null;
  pulseOk: boolean;
}) {
  const elapsed = lastFrameAt === null ? Infinity : time - lastFrameAt;
  const pulsing = elapsed >= 0 && elapsed < 0.9;
  const progress = pulsing ? elapsed / 0.9 : 1;
  const glowOpacity = active ? 0.18 + Math.sin(time * 2.4) * 0.06 : 0;

  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]} renderOrder={3}>
        <ringGeometry args={[0.14, 0.26, 32]} />
        <meshBasicMaterial color={color} transparent opacity={glowOpacity} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.58, 0]}
        renderOrder={5}
        visible={pulsing}
        scale={0.5 + progress * 2.2}
      >
        <ringGeometry args={[0.3, 0.36, 40]} />
        <meshBasicMaterial
          color={pulseOk ? "#22c55e" : "#f97316"}
          transparent
          opacity={(1 - progress) * 0.8}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

export function RFVisualization() {
  const { state } = useWorkspace();
  const { sim, plant, budget } = useSimulation();

  const antenna = (device: number) =>
    state.workspace.components.find(
      (c) =>
        c.device === device &&
        ["antenna", "rx-antenna", "directional-antenna", "isotropic-antenna"].includes(c.specId),
    );

  const a1 = antenna(1);
  const a2 = antenna(2);
  const a3 = antenna(3);

  const p1: Point3 | null = a1 ? [a1.position[0], 1.15, a1.position[2]] : null;
  const p2: Point3 | null = a2 ? [a2.position[0], 1.0, a2.position[2]] : null;
  const p3: Point3 | null = a3 ? [a3.position[0], 1.0, a3.position[2]] : null;

  const running = sim.status === "running";
  const paused = sim.status === "paused";
  const txOn = plant.txEnabled && (running || paused);
  const speed = state.workspace.settings.speed;
  const tagActive = txOn && sim.tagActive;

  // Visual weight follows the simulated link budget, not a fixed decoration.
  const incidentStrength = clamp01((budget.incidentDbm + 60) / 42);
  const gammaSpan = Math.max(1e-3, Math.abs(plant.gamma1) - Math.abs(plant.gamma0));
  const gammaRatio = clamp01((Math.abs(sim.gamma) - Math.abs(plant.gamma0)) / gammaSpan);
  const reflectedStrength =
    clamp01((budget.signalDbm + 95) / 45) * (0.35 + 0.65 * gammaRatio);

  const directPoints = useMemo(() => {
    if (!p1 || !p3) return null;
    const mid = new THREE.Vector3((p1[0] + p3[0]) / 2, 2.6, (p1[2] + p3[2]) / 2);
    return new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(...p1),
      mid,
      new THREE.Vector3(...p3),
    ).getPoints(28);
  }, [p1?.[0], p2?.[2], p3?.[0], p3?.[2]]);

  const lastFrame = sim.frames[sim.frames.length - 1];
  const pulseOk = lastFrame ? lastFrame.errors === 0 : true;
  const decoded = sim.received.slice(-plant.bits.length);

  return (
    <group>
      {p1 && p2 && txOn && (
        <WavefrontPath
          from={p1}
          to={p2}
          color="#38bdf8"
          active={txOn}
          strength={0.45 + incidentStrength * 0.55}
          phase={(sim.time * 0.62) % 1}
        />
      )}
      {p2 && p3 && (
        <WavefrontPath
          from={p2}
          to={p3}
          color="#a855f7"
          active={tagActive}
          strength={0.25 + reflectedStrength * 0.75}
          phase={(sim.time * 0.86) % 1}
          count={5}
        />
      )}

      {directPoints && txOn && (
        <Line
          points={directPoints}
          color="#5f7f93"
          lineWidth={1}
          dashed
          dashSize={0.3}
          gapSize={0.26}
          transparent
          opacity={0.22}
        />
      )}

      {p3 && (
        <ReceiverIndicator
          position={p3}
          active={running || paused}
          color="#22c55e"
          time={sim.time}
          lastFrameAt={lastFrame ? lastFrame.t : null}
          pulseOk={pulseOk}
        />
      )}

      {p2 && (running || paused) && (
        <Html position={[p2[0], 2.75, p2[2]]} center distanceFactor={18} style={{ pointerEvents: "none" }}>
          <div className="mono flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-2 py-[3px] text-[9px] tracking-[0.14em] text-white/85 backdrop-blur-[2px]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: sim.impedanceState === 1 ? "#22d3ee" : "#a855f7" }}
            />
            BIT {sim.currentBit}
            <span className="text-white/40">|Γ| {Math.abs(sim.gamma).toFixed(2)}</span>
          </div>
        </Html>
      )}
      {p3 && (running || paused) && (
        <Html position={[p3[0], 2.75, p3[2]]} center distanceFactor={18} style={{ pointerEvents: "none" }}>
          <div
            className="mono flex items-center gap-1.5 rounded-full border border-white/10 bg-black/55 px-2 py-[3px] text-[9px] tracking-[0.14em] backdrop-blur-[2px]"
            style={{ color: pulseOk ? "#4ade80" : "#fb923c" }}
          >
            RX {decoded.padEnd(plant.bits.length, "·")}
          </div>
        </Html>
      )}
    </group>
  );
}
