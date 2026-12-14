"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Grid, Line, OrbitControls, Text } from "@react-three/drei";
import { X } from "lucide-react";
import * as THREE from "three";
import { useWorkspace } from "@/lib/simulator-store";
import { getSpec } from "@/lib/component-registry";
import { ALL_PROJECTS } from "@/lib/examples";
import { ComponentModel } from "./models";
import { BreadboardsLayer, ComponentsLayer, RFVisualization, WiresLayer } from "./scene-parts";
import { createBreadboard } from "@/lib/breadboard/create";

const SNAP = 0.5;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

const ZONES = [
  { id: 1, x: -9.6, label: "DEVICE 1", sub: "RF TRANSMITTER", color: "#6d28d9" },
  { id: 2, x: 0, label: "DEVICE 2", sub: "BACKSCATTER TAG", color: "#0d9488" },
  { id: 3, x: 9.6, label: "DEVICE 3", sub: "RF RECEIVER", color: "#15803d" },
] as const;

export const DEVICE_ZONES = ZONES;

/* Light engineering environment: white bench, soft shadows, light grid. */
const SCENE_BG = "#eef1f7";
const BENCH_BG = "#fbfcfe";

export function Workbench() {
  const dragRef = useRef<{ id: string } | null>(null);
  const { state, dispatch } = useWorkspace();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dispatch({ type: "placeMode", specId: null });
        dispatch({ type: "startWire", pin: null });
        dispatch({ type: "select", selection: null });
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        const target = event.target as HTMLElement;
        if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
        if (state.selection) dispatch({ type: "dialog", kind: "delete" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, state.selection]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eef1f7]">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [0, 12, 17], fov: 42, near: 0.1, far: 220 }}
        gl={{ antialias: true }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.32;
        }}
      >
        <color attach="background" args={[SCENE_BG]} />
        <fog attach="fog" args={[SCENE_BG, 44, 100]} />
        {/* three-point studio lighting: soft ambient, warm key, cool fill, rim */}
        <ambientLight intensity={0.85} />
        <hemisphereLight args={["#ffffff", "#d7dcea", 0.9]} />
        <directionalLight
          position={[8, 15, 9]}
          intensity={2.1}
          color="#fffaf2"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0005}
          shadow-camera-left={-18}
          shadow-camera-right={18}
          shadow-camera-top={14}
          shadow-camera-bottom={-14}
        />
        <directionalLight position={[-11, 7, 6]} intensity={0.55} color="#dbe7f7" />
        <directionalLight position={[0, 5, -13]} intensity={0.45} color="#e3e8f2" />
        <Table />
        <BackgroundRenderKeepAlive />
        <DeviceZones />
        <BreadboardsLayer dragRef={dragRef} />
        <ComponentsLayer dragRef={dragRef} />
        <WiresLayer />
        <RFVisualization />
        <PlacementGhost />
        <DragController dragRef={dragRef} />
        <SceneControls />
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          minDistance={2.5}
          maxDistance={70}
          maxPolarAngle={Math.PI / 2.03}
        />
      </Canvas>
      <HintBar />
      <EmptyState />
    </div>
  );
}

/**
 * Browsers stop requestAnimationFrame in background tabs, which leaves the
 * WebGL buffer showing a stale or empty frame. This keeps a cheap redraw going
 * so the bench still shows its current state when the tab is not focused.
 */
function BackgroundRenderKeepAlive() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) gl.render(scene, camera);
    }, 900);
    return () => window.clearInterval(id);
  }, [gl, scene, camera]);
  return null;
}

function Table() {
  const { state, dispatch, addComponentFromSpec, toast } = useWorkspace();

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (state.pendingSpecId) {
      const position: [number, number, number] = [snap(event.point.x), 0, snap(event.point.z)];
      // A focused device owns every new part, so assemblies never mix by accident.
      const zone = position[0] < -4.8 ? 1 : position[0] < 4.8 ? 2 : 3;
      const device: 1 | 2 | 3 = state.focusDevice || zone;
      addComponentFromSpec(state.pendingSpecId, position, device);
      const spec = getSpec(state.pendingSpecId);
      toast(
        `${spec?.name ?? "Component"} placed in Device ${device}${
          state.focusDevice ? " (focused device)" : ""
        }.`,
      );
      return;
    }
    dispatch({ type: "select", selection: null });
  };

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} receiveShadow onClick={handleClick}>
        <planeGeometry args={[28, 16]} />
        <meshStandardMaterial color={BENCH_BG} roughness={0.94} metalness={0.02} />
      </mesh>
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[28.6, 0.44, 16.6]} />
        <meshStandardMaterial color="#e6e9f1" roughness={0.9} metalness={0.05} />
      </mesh>
      <Grid
        position={[0, 0.002, 0]}
        args={[28, 16]}
        cellSize={0.5}
        cellThickness={0.6}
        cellColor="#d3dae7"
        sectionSize={2}
        sectionThickness={1.1}
        sectionColor="#b9c4d6"
        fadeDistance={52}
        fadeStrength={1.1}
      />
    </group>
  );
}

function DeviceZones() {
  const { state } = useWorkspace();
  // Zones describe the three-device RF layout. A bench circuit has no device
  // assignment, so the ground markings would only add noise.
  const used = state.workspace.components.some((component) => component.device > 0);
  if (!used) return null;
  const focused = state.focusDevice;
  return (
    <group>
      {ZONES.map((zone) => {
        const dim = focused > 0 && focused !== zone.id;
        return (
        <group key={zone.id}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[zone.x, 0.004, 0]}>
            <planeGeometry args={[8, 6]} />
            <meshBasicMaterial
              color={zone.color}
              transparent
              opacity={dim ? 0.015 : focused === zone.id ? 0.09 : 0.05}
              depthWrite={false}
            />
          </mesh>
          <Line
            points={[
              [zone.x - 4, 0.012, -3],
              [zone.x + 4, 0.012, -3],
              [zone.x + 4, 0.012, 3],
              [zone.x - 4, 0.012, 3],
              [zone.x - 4, 0.012, -3],
            ]}
            color={zone.color}
            lineWidth={1}
            transparent
            opacity={dim ? 0.15 : 0.45}
          />
          <Text
            position={[zone.x, 0.05, -3.35]}
            anchorX="center"
            anchorY="middle"
            textAlign="center"
            fontSize={0.18}
            lineHeight={1.55}
            color={zone.color}
            fillOpacity={dim ? 0.35 : 0.85}
            material-toneMapped={false}
          >
            {`${zone.label} — ${zone.sub}`}
          </Text>
        </group>
        );
      })}
    </group>
  );
}

function DragController({ dragRef }: { dragRef: React.MutableRefObject<{ id: string } | null> }) {
  const { camera, raycaster, pointer, controls } = useThree();
  const { state, dispatch } = useWorkspace();
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const last = useRef<[number, number, number] | null>(null);
  const began = useRef(false);

  useFrame(() => {
    const id = dragRef.current?.id;
    if (!id) {
      last.current = null;
      began.current = false;
      return;
    }
    raycaster.setFromCamera(pointer, camera);
    if (!raycaster.ray.intersectPlane(plane, hit)) return;
    const position: [number, number, number] = [snap(hit.x), 0, snap(hit.z)];
    if (last.current && last.current[0] === position[0] && last.current[2] === position[2]) return;
    if (!began.current) {
      dispatch({ type: "beginDrag" });
      began.current = true;
    }
    last.current = position;
    const isBoard = state.workspace.breadboards?.some((b) => b.id === id);
    if (isBoard) dispatch({ type: "moveBreadboard", id, position });
    else dispatch({ type: "move", id, position });
  });

  useEffect(() => {
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      const c = controls as { enabled: boolean } | null;
      if (c) c.enabled = true;
    };
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [controls, dragRef]);

  return null;
}

function PlacementGhost() {
  const { state } = useWorkspace();
  const { camera, raycaster, pointer } = useThree();
  const group = useRef<THREE.Group>(null);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const spec = state.pendingSpecId ? getSpec(state.pendingSpecId) : undefined;

  useFrame(() => {
    if (!spec || !group.current) return;
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(plane, hit)) {
      group.current.position.set(snap(hit.x), 0, snap(hit.z));
    }
  });

  if (!spec) return null;
  return (
    <group ref={group}>
      <ComponentModel spec={spec} ghost />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.45, 0.55, 32]} />
        <meshBasicMaterial color="#6d28d9" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

function SceneControls() {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;
  const { state } = useWorkspace();

  useEffect(() => {
    if (!controls) return;
    const command = state.camera;
    const focus = state.focusDevice;
    const components = focus
      ? state.workspace.components.filter((c) => c.device === focus)
      : state.workspace.components;
    const allBoards = state.workspace.breadboards ?? [];
    const boards = focus ? allBoards.filter((b) => b.device === focus || b.device === 0) : allBoards;
    const zone = ZONES.find((z) => z.id === focus);
    const xs = [
      ...components.map((c) => c.position[0]),
      ...boards.flatMap((b) => [b.position[0] - 3.4, b.position[0] + 3.4]),
    ];
    const zs = [
      ...components.map((c) => c.position[2]),
      ...boards.flatMap((b) => [b.position[2] - 1.2, b.position[2] + 1.2]),
    ];
    const minX = xs.length ? Math.min(...xs) : zone ? zone.x - 4 : -6;
    const maxX = xs.length ? Math.max(...xs) : zone ? zone.x + 4 : 6;
    const minZ = zs.length ? Math.min(...zs) : -4;
    const maxZ = zs.length ? Math.max(...zs) : 4;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    // A breadboard project fills less of the bench, so frame it closer than a
    // three-device RF layout and keep the board readable straight away.
    const hasBoard = boards.length > 0;
    const span = Math.max(maxX - minX, hasBoard ? 6.4 : 8, (maxZ - minZ) * 1.5);
    const target = controls.target;

    if (command.type === "fit" || command.type === "focus") {
      const tight = hasBoard ? 7.6 : 10;
      const distance =
        command.type === "focus" && focus
          ? Math.max(6.2, span * 1.05)
          : Math.max(tight, span * (hasBoard ? 0.98 : 1.15));
      camera.position.set(cx + distance * 0.16, distance * 0.6, cz + distance * 0.74);
      target.set(cx, 0.35, cz);
    } else if (command.type === "top") {
      camera.position.set(cx, Math.max(hasBoard ? 9 : 13, span * 1.02), cz + 0.01);
      // A camera that looks straight down has no natural roll: pin the up axis
      // to -z so the board stays square on screen instead of turning at random.
      camera.up.set(0, 0, -1);
      target.set(cx, 0, cz);
    } else if (command.type === "perspective") {
      camera.position.set(cx + 1.2, 11, cz + 15);
      target.set(cx, 0.4, cz);
    } else if (command.type === "iso") {
      const distance = Math.max(hasBoard ? 7.4 : 10.5, span * 1.02);
      camera.position.set(cx + distance * 0.7, distance * 0.62, cz + distance * 0.7);
      target.set(cx, 0.3, cz);
    } else if (command.type === "front") {
      const distance = Math.max(hasBoard ? 7 : 10, span * 0.98);
      camera.position.set(cx, distance * 0.4, cz + distance);
      target.set(cx, 0.3, cz);
    } else if (command.type === "side") {
      const distance = Math.max(hasBoard ? 7 : 10, span * 0.98);
      camera.position.set(cx + distance, distance * 0.4, cz + 0.01);
      target.set(cx, 0.3, cz);
    } else {
      const direction = new THREE.Vector3().subVectors(camera.position, target);
      const factor = command.type === "zoom-in" ? 0.78 : 1.28;
      camera.position.copy(target.clone().add(direction.multiplyScalar(factor)));
    }
    if (command.type !== "top") camera.up.set(0, 1, 0);
    camera.updateProjectionMatrix();
    controls.update();
    // The controls object appears one frame after the canvas, so the framing
    // command must also run when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.camera.nonce, controls]);

  return null;
}

function HintBar() {
  const { state, dispatch } = useWorkspace();
  const spec = state.pendingSpecId ? getSpec(state.pendingSpecId) : undefined;

  let hint = "Drag components to move · Click a pin to start a wire · Double-click a module to inspect it";
  if (spec) hint = `Placing ${spec.name} — click the workbench to drop it (grid 0.5 m) · Esc to cancel`;
  else if (state.wireStart) hint = "Click a compatible pin to finish the wire · Esc to cancel";

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 border-t border-line/60 bg-bg/70 px-4 py-2 text-[11px] text-muted backdrop-blur-sm">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full ${spec || state.wireStart ? "bg-rf" : "bg-muted/50"}`} />
        <span>{hint}</span>
      </div>
      <div className="hidden items-center gap-3 sm:flex">
        {(["power", "ground", "rf", "digital", "analog"] as const).map((type) => (
          <span key={type} className="flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                background:
                  type === "power"
                    ? "#d1372f"
                    : type === "ground"
                      ? "#6b7683"
                      : type === "rf"
                        ? "#2fb4c9"
                        : type === "digital"
                          ? "#2f9e57"
                          : "#d8a13a",
              }}
            />
            {type}
          </span>
        ))}
        {(state.pendingSpecId || state.wireStart) && (
          <button
            className="pointer-events-auto ml-2 rounded border border-line px-2 py-0.5 text-[10px] text-ink hover:border-rf/50"
            onClick={() => {
              dispatch({ type: "placeMode", specId: null });
              dispatch({ type: "startWire", pin: null });
            }}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Empty-bench hint.
 *
 * It is a hint, not a gate: it disappears as soon as a part is placed, as soon
 * as placement or wiring starts, and when the user dismisses it. The card never
 * covers the bench centre where the first part is dropped.
 */
function EmptyState() {
  const { state, dispatch } = useWorkspace();
  const [dismissed, setDismissed] = React.useState(false);

  const empty =
    state.workspace.components.length === 0 && (state.workspace.breadboards?.length ?? 0) === 0;
  const busy = Boolean(state.pendingSpecId) || Boolean(state.wireStart);

  React.useEffect(() => {
    if (!empty) setDismissed(false);
  }, [empty]);

  if (!empty || busy || dismissed) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg border border-line bg-panel/95 px-3.5 py-2.5 shadow-panel backdrop-blur">
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold text-ink">Empty workbench</div>
          <p className="mt-0.5 text-[11px] leading-snug text-muted">
            Pick a part from the library and click the bench to place it, or load the three-device
            backscatter project.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              className="btn btn-primary text-[11px]"
              onClick={() => {
                dispatch({ type: "leftOpen", open: true });
                dispatch({ type: "bottomOpen", open: false });
                setDismissed(true);
              }}
            >
              Open component library
            </button>
            <button
              className="btn text-[11px]"
              onClick={() => {
                const project = ALL_PROJECTS.find((p) => p.featured) ?? ALL_PROJECTS[0];
                dispatch({ type: "load", project });
              }}
            >
              Load three-device demo
            </button>
          </div>
        </div>
        <button
          className="shrink-0 rounded p-0.5 text-muted hover:text-ink"
          aria-label="Dismiss empty workbench hint"
          title="Dismiss"
          onClick={() => setDismissed(true)}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
