/**
 * Headless verification of the Ambient Lab electrical layer.
 *
 * Runs the real registry, the real net builder, the real DC solver and the real
 * RF plant. Nothing is mocked, and no result is written by hand: every number in
 * docs/VERIFICATION.md came out of this script.
 *
 * Run: npx tsx scripts/verify.ts
 */
import { COMPONENT_SPECS, getSpec } from "@/lib/component-registry";
import { verifyPinMapping, assetFor } from "@/lib/assets/component-assets";
import { buildNets } from "@/simulation/nets";
import { solveDcCircuit } from "@/simulation/dc";
import { validateCircuit } from "@/simulation/validation";
import { derivePlant } from "@/simulation/plant";
import { createSimState, stepSimulation, linkBudget, type SimState } from "@/simulation/engine";
import { createBreadboard } from "@/lib/breadboard/create";
import { planInsertion, getHole, nearestHole } from "@/lib/breadboard";
import { BUILT_IN_PROJECTS, blankProject } from "@/lib/examples";
import type { PlacedBreadboard, PlacedComponent, Wire } from "@/types/components";

let counter = 0;
function part(specId: string, props: Record<string, string | number | boolean> = {}, position: [number, number, number] = [0, 0, 0]): PlacedComponent {
  const spec = getSpec(specId);
  if (!spec) throw new Error(`Unknown spec ${specId}`);
  counter += 1;
  return {
    id: `${specId}-${counter}`,
    specId,
    name: spec.name,
    position,
    rotation: 0,
    device: 0,
    props: { ...spec.defaults, ...props },
  };
}

function wire(a: PlacedComponent | PlacedBreadboard, pa: string, b: PlacedComponent | PlacedBreadboard, pb: string): Wire {
  return {
    id: `w${counter++}`,
    from: { componentId: a.id, pinId: pa },
    to: { componentId: b.id, pinId: pb },
    kind: "analog",
  };
}

interface Case {
  id: string;
  name: string;
  expected: string;
  components: PlacedComponent[];
  wires: Wire[];
  breadboards?: PlacedBreadboard[];
}

const cases: Case[] = [];

function add(testCase: Case) {
  cases.push(testCase);
}

/* ---------------- Circuit A: basic LED ---------------- */
{
  const bat = part("battery", { voltage: 9 });
  const res = part("resistor", { resistance: 330 });
  const led = part("led", { vf: 2 });
  const gnd = part("ground");
  add({
    id: "A",
    name: "Battery + resistor + LED",
    expected: "LED forward biased, about 21 mA",
    components: [bat, res, led, gnd],
    wires: [
      wire(bat, "POS", res, "A"),
      wire(res, "B", led, "ANODE"),
      wire(led, "CATHODE", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit B: switch-controlled LED ---------------- */
{
  const bat = part("battery", { voltage: 9 });
  const sw = part("switch", { closed: true });
  const res = part("resistor", { resistance: 470 });
  const led = part("led", { vf: 2 });
  const gnd = part("ground");
  add({
    id: "B",
    name: "Switch-controlled LED",
    expected: "Switch closed: LED on, about 15 mA. Switch open: 0 mA",
    components: [bat, sw, res, led, gnd],
    wires: [
      wire(bat, "POS", sw, "IN"),
      wire(sw, "OUT", res, "A"),
      wire(res, "B", led, "ANODE"),
      wire(led, "CATHODE", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit C: two LEDs ---------------- */
{
  const bat = part("battery", { voltage: 9 });
  const r1 = part("resistor", { resistance: 330 });
  const r2 = part("resistor", { resistance: 330 });
  const l1 = part("led", { vf: 2 });
  const l2 = part("led", { vf: 2 });
  const gnd = part("ground");
  add({
    id: "C",
    name: "Two LEDs, one resistor each",
    expected: "Both LEDs lit, about 21 mA each",
    components: [bat, r1, r2, l1, l2, gnd],
    wires: [
      wire(bat, "POS", r1, "A"),
      wire(bat, "POS", r2, "A"),
      wire(r1, "B", l1, "ANODE"),
      wire(r2, "B", l2, "ANODE"),
      wire(l1, "CATHODE", gnd, "GND"),
      wire(l2, "CATHODE", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit D: series resistors ---------------- */
{
  const src = part("dc-source", { voltage: 10 });
  const r1 = part("resistor", { resistance: 100 });
  const r2 = part("resistor", { resistance: 200 });
  const r3 = part("resistor", { resistance: 300 });
  const gnd = part("ground");
  add({
    id: "D",
    name: "Three resistors in series",
    expected: "R_total 600 ohm, about 16.7 mA",
    components: [src, r1, r2, r3, gnd],
    wires: [
      wire(src, "POS", r1, "A"),
      wire(r1, "B", r2, "A"),
      wire(r2, "B", r3, "A"),
      wire(r3, "B", src, "NEG"),
      wire(src, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit E: parallel resistors ---------------- */
{
  const src = part("dc-source", { voltage: 10 });
  const r1 = part("resistor", { resistance: 200 });
  const r2 = part("resistor", { resistance: 200 });
  const gnd = part("ground");
  add({
    id: "E",
    name: "Two resistors in parallel",
    expected: "R_total 100 ohm, about 100 mA",
    components: [src, r1, r2, gnd],
    wires: [
      wire(src, "POS", r1, "A"),
      wire(src, "POS", r2, "A"),
      wire(r1, "B", src, "NEG"),
      wire(r2, "B", src, "NEG"),
      wire(src, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit F: capacitor charging ---------------- */
{
  const src = part("dc-source", { voltage: 5 });
  const res = part("resistor", { resistance: 10000 });
  const cap = part("capacitor", { capacitance: 1e-5 });
  const gnd = part("ground");
  add({
    id: "F",
    name: "Capacitor charging through a resistor",
    expected: "Capacitor blocks DC: about 0 mA, tau = 0.1 s",
    components: [src, res, cap, gnd],
    wires: [
      wire(src, "POS", res, "A"),
      wire(res, "B", cap, "A"),
      wire(cap, "B", src, "NEG"),
      wire(src, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit G: transistor switching ---------------- */
{
  const bat = part("battery", { voltage: 9 });
  const load = part("resistor", { resistance: 470 });
  const base = part("resistor", { resistance: 10000 });
  const q = part("npn");
  const gnd = part("ground");
  add({
    id: "G",
    name: "NPN transistor switching a resistor load",
    expected: "Base driven through 10k: collector draws current through the 470 ohm load",
    components: [bat, load, base, q, gnd],
    wires: [
      wire(bat, "POS", load, "A"),
      wire(load, "B", q, "C"),
      wire(bat, "POS", base, "A"),
      wire(base, "B", q, "B"),
      wire(q, "E", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit H: ESP32 GPIO LED ---------------- */
{
  const esp = part("esp32", { gpioHigh: true, gpioVoltage: 3.3 });
  const res = part("resistor", { resistance: 220 });
  const led = part("led", { vf: 2 });
  const gnd = part("ground");
  add({
    id: "H",
    name: "ESP32 GPIO4 driving an LED",
    expected: "GPIO4 high: about 5.9 mA through the LED",
    components: [esp, res, led, gnd],
    wires: [
      wire(esp, "GPIO4", res, "A"),
      wire(res, "B", led, "ANODE"),
      wire(led, "CATHODE", gnd, "GND"),
      wire(esp, "GND", gnd, "GND"),
    ],
  });
}

/* ---------------- Circuit I: breadboard LED ---------------- */
{
  const board = createBreadboard([0, 0, 0]);
  const bat = part("battery", { voltage: 9 });
  const gnd = part("ground");
  const resSpec = getSpec("resistor")!;
  const ledSpec = getSpec("led")!;
  const anchor1 = nearestHole(board, [-1.4, 0.1, 0.3])!;
  const plan1 = planInsertion(resSpec, board, [-1.4, 0.1, 0.3]);
  const anchor2 = nearestHole(board, [1.0, 0.1, 0.3])!;
  const plan2 = planInsertion(ledSpec, board, [1.0, 0.1, 0.3]);
  const res = { ...part("resistor", { resistance: 330 }, plan1.position ?? [0, 0, 0]), mount: plan1.holes ? { breadboardId: board.id, holes: plan1.holes } : undefined };
  const led = { ...part("led", { vf: 2 }, plan2.position ?? [0, 0, 0]), mount: plan2.holes ? { breadboardId: board.id, holes: plan2.holes } : undefined };
  const resHoles = Object.values(plan1.holes ?? {});
  const ledHoles = Object.values(plan2.holes ?? {});
  add({
    id: "I",
    name: "Breadboard: resistor + LED inserted and wired",
    expected: "Same current as circuit A, plus the breadboard node topology",
    components: [bat, gnd, res, led],
    breadboards: [board],
    wires: [
      wire(bat, "POS", board, String(resHoles[0])),
      wire(board, String(resHoles[1]), board, String(ledHoles[0])),
      wire(board, String(ledHoles[1]), gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
  void anchor1;
  void anchor2;
}

/* ---------------- Circuit J: user-created divider + LED ---------------- */
{
  const bat = part("battery", { voltage: 9 });
  const pot = part("pot", { resistance: 10000, wiper: 0.5 });
  const res = part("resistor", { resistance: 330 });
  const led = part("led", { vf: 2 });
  const gnd = part("ground");
  add({
    id: "J",
    name: "User circuit: potentiometer divider driving an LED",
    expected: "Upper leg 5 kΩ: the supply draws about 0.9 mA; the wiper branch is not solved yet",
    components: [bat, pot, res, led, gnd],
    wires: [
      wire(bat, "POS", pot, "A"),
      wire(pot, "B", gnd, "GND"),
      wire(pot, "W", res, "A"),
      wire(res, "B", led, "ANODE"),
      wire(led, "CATHODE", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}

function holeX(column: number): number {
  // 2.54 mm pitch in board units; the board is centred on its origin.
  const pitch = 2.54 / 25.4;
  return (column - 31) * pitch;
}

/* ---------------- fault cases ---------------- */
const faultCases: Case[] = [];
{
  const bat = part("battery", { voltage: 9 });
  const res = part("resistor", { resistance: 330 });
  const led = part("led", { vf: 2 });
  const gnd = part("ground");
  faultCases.push({
    id: "X1",
    name: "LED reversed",
    expected: "Rejected: LED reverse biased, no current",
    components: [bat, res, led, gnd],
    wires: [
      wire(bat, "POS", res, "A"),
      wire(res, "B", led, "CATHODE"),
      wire(led, "ANODE", gnd, "GND"),
      wire(bat, "NEG", gnd, "GND"),
    ],
  });
}
{
  const bat = part("battery", { voltage: 9 });
  const gnd = part("ground");
  faultCases.push({
    id: "X2",
    name: "Supply shorted",
    expected: "Rejected: POS and NEG on one node",
    components: [bat, gnd],
    wires: [wire(bat, "POS", bat, "NEG"), wire(bat, "NEG", gnd, "GND")],
  });
}
{
  const bat = part("battery", { voltage: 9 });
  const res = part("resistor", { resistance: 330 });
  const led = part("led", { vf: 2 });
  faultCases.push({
    id: "X3",
    name: "Open circuit (no return path)",
    expected: "Rejected: no current flows, no ground reference",
    components: [bat, res, led],
    wires: [wire(bat, "POS", res, "A"), wire(res, "B", led, "ANODE")],
  });
}

/* ---------------- run ---------------- */
function runCase(testCase: Case) {
  const dc = solveDcCircuit(testCase.components, testCase.wires, testCase.breadboards ?? []);
  const report = validateCircuit(testCase.components, testCase.wires, testCase.breadboards ?? []);
  const nets = buildNets(testCase.components, testCase.wires, testCase.breadboards ?? []);
  const ledEntries = Object.entries(dc.ledCurrentMa).map(([id, mA]) => {
    const comp = testCase.components.find((c) => c.id === id);
    return `${comp?.name ?? id} ${mA.toFixed(2)} mA`;
  });
  return { dc, report, netCount: new Set(nets.values()).size, ledEntries };
}

const lines: string[] = [];
lines.push("# Ambient Lab verification\n");
lines.push(`Generated ${new Date().toISOString()} by \`scripts/verify.ts\`.\n`);

lines.push("## Pin and asset audit\n");
let pinProblems: string[] = [];
for (const spec of COMPONENT_SPECS) pinProblems = pinProblems.concat(verifyPinMapping(spec));
const withGlb = COMPONENT_SPECS.filter((s) => assetFor(s.id).model.file).length;
const withSupplier = COMPONENT_SPECS.filter((s) => assetFor(s.id).suppliers.length > 0).length;
const full = COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "full").length;
const partial = COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "partial").length;
const visual = COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "visual").length;
lines.push(`- Components in the registry: **${COMPONENT_SPECS.length}**`);
lines.push(`- Pin mapping problems: **${pinProblems.length}**${pinProblems.length ? ` — ${pinProblems.join("; ")}` : ""}`);
lines.push(`- Components with a shipped GLB asset: **${withGlb}**`);
lines.push(`- Components with a manufacturer part number and supplier links: **${withSupplier}**`);
lines.push(`- Electrical support: full **${full}**, partial **${partial}**, visual only **${visual}**\n`);

lines.push("## Selected circuits, solved headlessly\n");
lines.push("| # | Circuit | Components | Nets | Supply current | LED current | Validation ready | Result |");
lines.push("|---|---|---|---|---|---|---|---|");
const details: string[] = [];

for (const testCase of [...cases, ...faultCases]) {
  const { dc, report, netCount, ledEntries } = runCase(testCase);
  const result = dc.solved ? (dc.sourceCurrentMa > 0.001 ? "current flows" : "no current") : "not solved";
  lines.push(
    `| ${testCase.id} | ${testCase.name} | ${testCase.components.map((c) => c.name).join(", ")} | ${netCount} | ${
      dc.sourceCurrentMa.toFixed(2)
    } mA | ${ledEntries.join(", ") || "—"} | ${report.ready ? "yes" : "no"} | ${result} |`,
  );
  details.push(
    `### ${testCase.id} — ${testCase.name}\n\n- Expected: ${testCase.expected}\n- Solved: ${dc.solved}, supply current ${dc.sourceCurrentMa.toFixed(
      2,
    )} mA, source current ${dc.sourceCurrentMa.toFixed(2)} mA\n- LED currents: ${ledEntries.join(", ") || "none"}\n- Charging: ${
      dc.charging.map((c) => `${c.name} tau ${(c.tauMs / 1000).toFixed(3)} s`).join(", ") || "none"
    }\n- Validation ready: ${report.ready}\n- Validation problems: ${report.problems.join("; ") || "none"}\n- Warnings: ${dc.warnings.join("; ") || "none"}\n- Unsupported parts: ${dc.unsupported.join("; ") || "none"}\n`,
  );
}

lines.push("\n## Case detail\n");
lines.push(...details);

/* ---------------- breadboard insertion ---------------- */
lines.push("## Breadboard insertion\n");
const board = createBreadboard([0, 0, 0]);
const insertable = COMPONENT_SPECS.filter((spec) => spec.pins.length > 0 && spec.pins.length <= 4);
let inserted = 0;
const insertionFailures: string[] = [];
for (const spec of insertable) {
  const plan = planInsertion(spec, board, [-1.4, 0.1, 0.3]);
  if (plan.ok && plan.holes) inserted += 1;
  else insertionFailures.push(`${spec.id}: ${plan.error ?? "no plan"}`);
}
lines.push(`- Parts with 1–4 pins tested against an 830-point board: **${insertable.length}**`);
lines.push(`- Insertion plans accepted: **${inserted}**`);
lines.push(`- Refused: ${insertionFailures.length ? insertionFailures.join("; ") : "none"}\n`);

/* ---------------- backscatter ---------------- */
lines.push("## Ambient backscatter project\n");
const featured = BUILT_IN_PROJECTS.find((p) => p.featured) ?? BUILT_IN_PROJECTS[0];
const projectReport = validateCircuit(featured.components, featured.wires, featured.breadboards ?? []);
const plant = derivePlant(featured.components, featured.wires, featured.settings, featured.breadboards ?? []);
const budget = linkBudget(plant);
let sim: SimState = { ...createSimState(plant), status: "running" };
for (let i = 0; i < 4000 && sim.status === "running"; i += 1) sim = stepSimulation(sim, plant, 0.005);
const lastFrame = sim.frames[0];
lines.push(`- Project: **${featured.name}**`);
lines.push(`- Components: ${featured.components.length}, wires: ${featured.wires.length}`);
lines.push(`- Validation ready: **${projectReport.ready}**, problems: ${projectReport.problems.length}`);
lines.push(
  `- Link: incident ${budget.incidentDbm.toFixed(1)} dBm, direct ${budget.directDbm.toFixed(
    1,
  )} dBm, reflected ${budget.reflected0Dbm.toFixed(1)} / ${budget.reflected1Dbm.toFixed(1)} dBm, SNR ${budget.snrDb.toFixed(1)} dB`,
);
lines.push(`- Transmitted bits: ${plant.bits}`);
lines.push(`- Last frame: sent ${lastFrame?.sent ?? "—"}, received ${lastFrame?.received ?? "—"}, errors ${lastFrame?.errors ?? "—"}`);
lines.push(`- Simulated bits: ${sim.totalBits}, error bits: ${sim.errorBits}, storage ${sim.storageV.toFixed(2)} V\n`);

/* ---------------- blank project ---------------- */
const blank = blankProject();
lines.push("## Blank project\n");
lines.push(`- Components: ${blank.components.length}, wires: ${blank.wires.length}`);
lines.push(`- Validation on an empty bench: ready=${validateCircuit(blank.components, blank.wires).ready}\n`);

const output = lines.join("\n");
console.log(output);
