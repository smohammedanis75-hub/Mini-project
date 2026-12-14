import { ALL_PROJECTS } from "@/lib/examples";
import { validateCircuit } from "@/simulation/validation";
import { derivePlant } from "@/simulation/plant";
import { buildNets } from "@/simulation/nets";
import { createSimState, stepSimulation, type SimState } from "@/simulation/engine";
import { getHole } from "@/lib/breadboard";
import { getSpec } from "@/lib/component-registry";

/**
 * Checks the three-board project through the real registry, net builder,
 * validator, plant and engine. It is a diagnostic, not a test double.
 */

const project = ALL_PROJECTS.find((p) => p.id === "ambient-backscatter-three-device");
if (!project) throw new Error("Three-device project missing");

const boards = project.breadboards ?? [];
const components = project.components;
const wires = project.wires;

console.log("PROJECT", project.name);
console.log("components", components.length, "wires", wires.length, "boards", boards.length);

const boardOf = (id: string) => boards.find((b) => b.id === id);
const deviceOf = (ref: { componentId: string; pinId: string }) =>
  boardOf(ref.componentId)?.device ?? components.find((c) => c.id === ref.componentId)?.device ?? 0;

for (const board of boards) {
  const mounted = components.filter((c) => c.mount?.breadboardId === board.id);
  console.log(
    `  board ${board.id} device ${board.device} "${board.name}" mounted ${mounted.length}:`,
    mounted.map((c) => c.name).join(", ") || "(none)",
  );
}

const unmountedSmall = components.filter(
  (c) => !c.mount && (getSpec(c.specId)?.pins.length ?? 0) > 0 && ["schottky-diode", "electrolytic", "capacitor", "resistor", "rf-input"].includes(c.specId),
);
if (unmountedSmall.length) {
  console.log("  NOT INSERTED:", unmountedSmall.map((c) => `${c.name} (${c.specId})`).join(", "));
}

const cross = wires.filter((w) => {
  const a = deviceOf(w.from);
  const b = deviceOf(w.to);
  return a > 0 && b > 0 && a !== b;
});
console.log("cross-device wires", cross.length);

const nets = buildNets(components, wires, boards);
const localNets = new Set([...nets.values()]);
console.log("nets", localNets.size);

// Two boards must not share a node even when the hole labels match.
const nodeOwners = new Map<string, Set<string>>();
for (const board of boards) {
  for (const holeId of ["E10", "F10", "-B10", "+T10", "-B4"]) {
    if (!getHole(holeId)) continue;
    const net = nets.get(`${board.id}:${holeId}`);
    if (!net) continue;
    const set = nodeOwners.get(net) ?? new Set<string>();
    set.add(board.id);
    nodeOwners.set(net, set);
  }
}
const shared = [...nodeOwners.entries()].filter(([, owners]) => owners.size > 1);
console.log("shared nets between boards", shared.length);

const report = validateCircuit(components, wires, boards);
console.log("mode", report.mode, "| ready", report.ready, "|", report.globalStatus);
console.log("summary:", report.summary);
for (const device of report.devices) {
  console.log(`  Device ${device.device}: ${device.status} (${device.failed} failed)`);
  for (const check of device.checks.filter((c) => !c.ok && c.severity !== "warn")) {
    console.log(`     FAIL ${check.label} — ${check.detail ?? ""}`);
  }
}
for (const group of report.groups.filter((g) => !g.title.startsWith("Device"))) {
  const failed = group.checks.filter((c) => !c.ok && c.severity !== "warn");
  console.log(`  ${group.title}: ${failed.length === 0 ? "ok" : failed.map((c) => `${c.label} — ${c.detail ?? ""}`).join(" | ")}`);
}

const plant = derivePlant(components, wires, project.settings, boards);
console.log(
  "plant tx", plant.txEnabled, "| harvesting", plant.harvester.present, "| receiver", plant.receiver.present,
  "| gamma", plant.gamma0.toFixed(2), plant.gamma1.toFixed(2),
  "| distances", Object.values(plant.distances).map((d) => d.toFixed(2)).join("/"),
);
console.log("issues", plant.issues);

// Run the real engine for 30 simulated seconds from the loaded state.
let sim: SimState = { ...createSimState(plant), status: "running" };
const states: string[] = [];
let sawData = false;
for (let i = 0; i < 300; i++) {
  sim = stepSimulation(sim, plant, 0.1);
  if (states[states.length - 1] !== sim.rxState) states.push(sim.rxState);
  if (sim.rxState === "DATA_RECEIVED") sawData = true;
}
console.log("rx states:", states.join(" → "));
console.log("frames", sim.frames.length, "last", sim.frames[0] ? `${sim.frames[0].sent} → ${sim.frames[0].received} (${sim.frames[0].errors} err)` : "none");
console.log("storage", sim.storageV.toFixed(2), "V | harvested", (sim.harvestedW * 1e6).toFixed(1), "µW | tag", sim.tagActive, "| data", sawData ? "decoded" : "NOT DECODED");

if (!report.ready) process.exitCode = 1;
if (!sawData) process.exitCode = 1;
if (cross.length > 0) process.exitCode = 1;

/* ---------------- failure tests ---------------- */

type Outcome = { ok: boolean; label: string; detail: string };
const outcomes: Outcome[] = [];
const record = (label: string, ok: boolean, detail: string) => {
  outcomes.push({ label, ok, detail });
};

/** Wire endpoint that a mounted lead reaches: the hole, not the pin. */
const leadEnd = (componentId: string, pinId: string) => {
  const component = components.find((c) => c.id === componentId);
  const hole = component?.mount?.holes[pinId];
  return hole ? { componentId: component!.mount!.breadboardId, pinId: hole } : { componentId, pinId };
};
const touches = (wire: { from: { componentId: string; pinId: string }; to: { componentId: string; pinId: string } }, end: { componentId: string; pinId: string }) =>
  (wire.from.componentId === end.componentId && wire.from.pinId === end.pinId) ||
  (wire.to.componentId === end.componentId && wire.to.pinId === end.pinId);

// TEST 2 - transmitter power wire removed.
{
  const powerEnd = leadEnd("sys1-bat", "POS");
  const wiresWithoutPower = wires.filter((w) => !touches(w, powerEnd));
  const r = validateCircuit(components, wiresWithoutPower, boards);
  const p = derivePlant(components, wiresWithoutPower, project.settings, boards);
  const s = stepSimulation({ ...createSimState(p), status: "running" }, p, 0.5);
  record(
    "Device 1 power removed",
    !r.ready && r.devices[0].status !== "ready" && !s.carrierPresent && s.harvestedW === 0,
    `ready=${r.ready} d1=${r.devices[0].status} carrier=${s.carrierPresent} harvested=${s.harvestedW}`,
  );
}

// TEST 3 - controller disabled: the tag cannot modulate.
{
  const broken = components.map((c) =>
    c.id === "sys2-ctrl" ? { ...c, props: { ...c.props, minVoltage: 3.6 } } : c,
  );
  const p = derivePlant(broken, wires, { ...project.settings, storageInitialVoltage: 0.2 }, boards);
  let s: SimState = { ...createSimState(p), status: "running" };
  for (let i = 0; i < 30; i++) s = stepSimulation(s, p, 0.1);
  const quiet = s.frames.length === 0 && !s.modulating;
  record(
    "Tag browned out",
    quiet && (s.rxState === "CARRIER_DETECTED" || s.rxState === "WAITING_FOR_CARRIER"),
    `rx=${s.rxState} modulating=${s.modulating} frames=${s.frames.length}`,
  );
}

// TEST 4 - detector removed: no decoded output.
{
  const rfEnd = leadEnd("sys3-rfin", "OUT");
  const broken = wires.filter((w) => !touches(w, rfEnd));
  const r = validateCircuit(components, broken, boards);
  const p = derivePlant(components, broken, project.settings, boards);
  let s: SimState = { ...createSimState(p), status: "running" };
  for (let i = 0; i < 30; i++) s = stepSimulation(s, p, 0.1);
  record(
    "Device 3 detector disconnected",
    !r.ready && r.devices[2].status !== "ready" && s.frames.length === 0,
    `ready=${r.ready} d3=${r.devices[2].status} removed=${wires.length - broken.length} end=${rfEnd.componentId}:${rfEnd.pinId} receiver=${p.receiver.present} frames=${s.frames.length} rx=${s.rxState}`,
  );
}

// TEST 6 - carrier removed while running.
{
  let s: SimState = { ...createSimState(plant), status: "running" };
  for (let i = 0; i < 100; i++) s = stepSimulation(s, plant, 0.1);
  const decodedBefore = s.frames.length > 0;
  const offComponents = components.map((c) =>
    c.id === "sys1-tx" ? { ...c, props: { ...c.props, enabled: false } } : c,
  );
  const offPlant = derivePlant(offComponents, wires, project.settings, boards);
  let lost = false;
  let drained: SimState = s;
  for (let i = 0; i < 40; i++) {
    drained = stepSimulation(drained, offPlant, 0.1);
    if (drained.rxState === "SIGNAL_LOST") lost = true;
  }
  record(
    "Carrier lost mid-run",
    decodedBefore && lost && drained.received === "" && drained.harvestedW === 0,
    `decodedBefore=${decodedBefore} lost=${lost} rx=${drained.rxState} received='${drained.received}' harvested=${drained.harvestedW}`,
  );
}

// TEST 7 - board isolation: a battery on board 1 never feeds board 2 or 3.
{
  const batteryNets = new Set(
    Object.keys(nets).filter((key) => key.startsWith("sys1-bat:")).map((key) => nets.get(key)),
  );
  const leaked = components
    .filter((c) => (c.device === 2 || c.device === 3) && c.id !== "sys2-ctrl")
    .filter((c) =>
      Object.keys(nets)
        .filter((key) => key.startsWith(`${c.id}:`))
        .some((key) => batteryNets.has(nets.get(key))),
    );
  record("Boards stay electrically separate", leaked.length === 0, `${leaked.length} part(s) share the Device 1 supply`);
}

// TEST 8 - save and load round trip.
{
  const text = JSON.stringify(project);
  const loaded = JSON.parse(text) as typeof project;
  const boardsOk =
    (loaded.breadboards ?? []).length === 3 &&
    (loaded.breadboards ?? []).every((b, i) => b.device === boards[i].device);
  const r = validateCircuit(loaded.components, loaded.wires, loaded.breadboards ?? []);
  record(
    "Save and load keeps the architecture",
    boardsOk && r.ready && loaded.components.every((c, i) => c.device === components[i].device),
    `boards=${loaded.breadboards?.length} devices=${loaded.components.map((c) => c.device).join("")}`,
  );
}

console.log("\nFAILURE TESTS");
for (const outcome of outcomes) {
  console.log(`  ${outcome.ok ? "PASS" : "FAIL"} ${outcome.label} — ${outcome.detail}`);
  if (!outcome.ok) process.exitCode = 1;
}
