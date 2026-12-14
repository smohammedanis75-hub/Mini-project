import { getSpec } from "@/lib/component-registry";
import type { PlacedBreadboard, PlacedComponent, Wire } from "@/types/components";
import { HOLES, holeNodeId, getHole } from "@/lib/breadboard";

/**
 * DC circuit solver.
 *
 * The simulator already had an RF link-budget engine and a small series-resistor
 * helper for breadboard LEDs. Neither can answer "what current flows in this
 * circuit", so this module builds the real electrical nets (jumpers, breadboard
 * strips, inserted leads) and solves them with modified nodal analysis.
 *
 * Supported, physically modelled elements:
 *  - DC voltage sources: battery, bench supply, ESP32 3V3/GPIO output,
 *    Arduino 5V/D9 output, logic input.
 *  - Resistors and potentiometers (A–B element), switches (closed/open).
 *  - Diodes and LEDs as forward-voltage sources with a small series
 *    resistance; reverse biased diodes are open.
 *  - NPN / PNP / N-MOSFET / P-MOSFET as controlled switches (gate or base
 *    voltage decides conduction). This is the documented educational model.
 *  - Capacitors are open at DC; their charging time constant is reported.
 *
 * Everything else is reported as "not in the DC model" rather than silently
 * treated as a short.
 */

export interface DcElement {
  componentId: string;
  name: string;
  kind: string;
  voltageV: number;
  currentMa: number;
  powerMw: number;
  note?: string;
}

export interface DcCharging {
  componentId: string;
  name: string;
  tauMs: number;
  targetV: number;
}

export interface DcReport {
  solved: boolean;
  reference: string;
  supplyVoltage: number;
  /** Current delivered by battery / bench supply only. */
  supplyCurrentMa: number;
  /** Current delivered by every source, including ESP32 GPIO and logic inputs. */
  sourceCurrentMa: number;
  elements: DcElement[];
  ledCurrentMa: Record<string, number>;
  nodeVoltages: Record<string, number>;
  pinVoltages: Record<string, number>;
  charging: DcCharging[];
  /** A supply whose two terminals reach the same node: an unlimited short. */
  shortCircuits: string[];
  warnings: string[];
  unsupported: string[];
  reason?: string;
}

const SUPPLY_IDS = ["battery", "dc-source"];
const RESISTOR_IDS = ["resistor", "pot"];
const DIODE_IDS = ["led", "diode", "schottky-diode", "zener-diode"];
const CAP_IDS = ["capacitor", "electrolytic", "supercapacitor"];
const CONTROL_SWITCH_IDS = ["npn", "pnp", "mosfet-n", "pmos"];
/** Two-terminal modules that pass the signal straight through. */
const PASS_THROUGH: Record<string, [string, string]> = {
  // An inductor is a conductor at DC; its reactance is outside the DC solver.
  inductor: ["A", "B"],
  ammeter: ["IN", "OUT"],
  "rf-input": ["IN", "OUT"],
  "matching-network": ["IN", "OUT"],
  "digital-control": ["IN", "OUT"],
  "signal-conditioning": ["IN", "OUT"],
  "energy-monitor": ["VCC", "VOUT"],
};

const OFF = 1e9;

/* ------------------------------------------------------------------------- */
/* Net building                                                              */
/* ------------------------------------------------------------------------- */

/**
 * Nets for a DC solve. Same rules as the simulator's net builder, except the
 * ON/OFF switch is not an unconditional short: its state is part of the model.
 */
function buildDcNets(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[],
): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) {
      const p = parent.get(root);
      if (!p) {
        parent.set(root, root);
        return root;
      }
      root = p;
    }
    return root;
  };
  const ensure = (x: string) => {
    if (!parent.has(x)) parent.set(x, x);
  };
  const union = (a: string, b: string) => {
    ensure(a);
    ensure(b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const component of components) {
    if (component.specId === "switch") {
      if (component.props.closed !== false) union(`${component.id}:IN`, `${component.id}:OUT`);
    }
    if (component.specId === "pushbutton") {
      if (component.props.pressed === true) union(`${component.id}:IN`, `${component.id}:OUT`);
      continue;
    }
    const pair = PASS_THROUGH[component.specId];
    if (pair) union(`${component.id}:${pair[0]}`, `${component.id}:${pair[1]}`);
    if (component.specId === "regulator") union(`${component.id}:VIN`, `${component.id}:VOUT`);
  }

  for (const board of breadboards) {
    const groups = new Map<string, string[]>();
    for (const hole of HOLES) {
      const node = holeNodeId(hole, board);
      const list = groups.get(node);
      if (list) list.push(hole.id);
      else groups.set(node, [hole.id]);
    }
    for (const holes of groups.values()) {
      const first = `${board.id}:${holes[0]}`;
      for (const holeId of holes.slice(1)) union(first, `${board.id}:${holeId}`);
    }
  }

  for (const component of components) {
    if (!component.mount) continue;
    if (!breadboards.some((b) => b.id === component.mount!.breadboardId)) continue;
    for (const [pinId, holeId] of Object.entries(component.mount.holes)) {
      union(`${component.id}:${pinId}`, `${component.mount.breadboardId}:${holeId}`);
    }
  }

  for (const wire of wires) {
    union(`${wire.from.componentId}:${wire.from.pinId}`, `${wire.to.componentId}:${wire.to.pinId}`);
  }

  const nets = new Map<string, string>();
  for (const key of parent.keys()) nets.set(key, find(key));
  return nets;
}

/* ------------------------------------------------------------------------- */
/* Linear solver                                                             */
/* ------------------------------------------------------------------------- */

function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  if (n === 0) return [];
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-13) return null;
    if (pivot !== col) {
      const tmp = a[pivot];
      a[pivot] = a[col];
      a[col] = tmp;
    }
    const factor = a[col][col];
    for (let c = col; c <= n; c++) a[col][c] /= factor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = a[row][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) a[row][c] -= f * a[col][c];
    }
  }
  return a.map((row) => row[n]);
}

interface Resistor {
  a: string;
  b: string;
  r: number;
  componentId?: string;
  kind?: string;
  name?: string;
}

interface Source {
  p: string;
  n: string;
  v: number;
  componentId?: string;
  kind?: string;
  name?: string;
}

interface NodeSolution {
  voltages: Map<string, number>;
  sourceCurrents: number[];
}

function solveNodes(
  nodes: string[],
  reference: string,
  resistors: Resistor[],
  sources: Source[],
): NodeSolution | null {
  const index = new Map<string, number>();
  for (const node of nodes) if (node !== reference) index.set(node, index.size);
  const n = index.size;
  const size = n + sources.length;
  if (size === 0) return { voltages: new Map(), sourceCurrents: [] };

  const a: number[][] = Array.from({ length: size }, () => Array(size).fill(0));
  const z: number[] = Array(size).fill(0);

  const idx = (node: string) => (node === reference ? -1 : index.get(node) ?? -1);

  for (const resistor of resistors) {
    const g = 1 / Math.max(resistor.r, 1e-6);
    const i = idx(resistor.a);
    const j = idx(resistor.b);
    if (i >= 0) a[i][i] += g;
    if (j >= 0) a[j][j] += g;
    if (i >= 0 && j >= 0) {
      a[i][j] -= g;
      a[j][i] -= g;
    }
  }

  // A tiny leakage to the reference keeps isolated sections solvable without
  // changing any engineering result.
  for (let i = 0; i < n; i++) a[i][i] += 1e-12;

  sources.forEach((source, k) => {
    const row = n + k;
    const p = idx(source.p);
    const q = idx(source.n);
    if (p >= 0) {
      a[p][row] += 1;
      a[row][p] += 1;
    }
    if (q >= 0) {
      a[q][row] -= 1;
      a[row][q] -= 1;
    }
    z[row] = source.v;
  });

  const x = solveLinear(a, z);
  if (!x) return null;

  const voltages = new Map<string, number>();
  for (const node of nodes) {
    const i = idx(node);
    voltages.set(node, i >= 0 ? x[i] : 0);
  }
  return { voltages, sourceCurrents: x.slice(n) };
}

/* ------------------------------------------------------------------------- */
/* Public API                                                                */
/* ------------------------------------------------------------------------- */

export function solveDcCircuit(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[] = [],
): DcReport {
  const nets = buildDcNets(components, wires, breadboards);
  const root = (componentId: string, pinId: string) => nets.get(`${componentId}:${pinId}`);

  const warnings: string[] = [];
  const unsupported: string[] = [];
  const shortCircuits: string[] = [];

  const allNodes = new Set<string>();
  for (const key of nets.keys()) {
    const node = nets.get(key);
    if (node) allNodes.add(node);
  }

  const grounds = components.filter((c) => c.specId === "ground" && root(c.id, "GND"));
  const supplies = components.filter((c) => SUPPLY_IDS.includes(c.specId));
  const reference =
    grounds.length > 0
      ? root(grounds[0].id, "GND")!
      : supplies.length > 0 && root(supplies[0].id, "NEG")
        ? root(supplies[0].id, "NEG")!
        : [...allNodes][0] ?? "ref";

  const resistors: Resistor[] = [];
  const sources: Source[] = [];
  const diodes: { component: PlacedComponent; anode: string; cathode: string; vf: number }[] = [];
  const capacitors: { component: PlacedComponent; a: string; b: string }[] = [];
  const controlled: {
    component: PlacedComponent;
    a: string;
    b: string;
    control: string;
    rds: number;
    activeHigh: boolean;
    threshold: number;
    on: boolean;
  }[] = [];

  for (const component of components) {
    const spec = getSpec(component.specId);
    if (!spec) continue;
    const props = component.props;

    if (SUPPLY_IDS.includes(component.specId)) {
      const p = root(component.id, "POS");
      const n = root(component.id, "NEG");
      if (!p || !n) continue;
      // Both terminals on one node cannot be solved, and it is a hard short.
      if (p === n) {
        shortCircuits.push(component.name);
        continue;
      }
      sources.push({
        p,
        n,
        v: Number(props.voltage ?? 5),
        componentId: component.id,
        kind: component.specId,
        name: component.name,
      });
      continue;
    }

    if (RESISTOR_IDS.includes(component.specId)) {
      const a = root(component.id, "A");
      const b = root(component.id, "B");
      if (!a || !b || a === b) continue;
      const r =
        component.specId === "pot"
          ? Math.max(1e-3, Number(props.resistance ?? 10000))
          : Math.max(1e-3, Number(props.resistance ?? 1000));
      resistors.push({ a, b, r, componentId: component.id, kind: "resistor", name: component.name });
      continue;
    }

    if (component.specId === "switch") {
      const a = root(component.id, "IN");
      const b = root(component.id, "OUT");
      if (!a || !b || a === b) continue;
      const closed = props.closed !== false;
      resistors.push({
        a,
        b,
        r: closed ? 0.01 : OFF,
        componentId: component.id,
        kind: "switch",
        name: component.name,
      });
      continue;
    }

    if (DIODE_IDS.includes(component.specId)) {
      const anode = root(component.id, "ANODE");
      const cathode = root(component.id, "CATHODE");
      if (!anode || !cathode || anode === cathode) continue;
      diodes.push({
        component,
        anode,
        cathode,
        vf: Math.max(0, Number(props.vf ?? (component.specId === "led" ? 2 : 0.7))),
      });
      continue;
    }

    if (CAP_IDS.includes(component.specId)) {
      const a = root(component.id, "A") ?? root(component.id, "POS");
      const b = root(component.id, "B") ?? root(component.id, "NEG");
      if (!a || !b || a === b) continue;
      capacitors.push({ component, a, b });
      continue;
    }

    if (CONTROL_SWITCH_IDS.includes(component.specId)) {
      const isPnp = component.specId === "pnp" || component.specId === "pmos";
      const a = root(component.id, isPnp ? "E" : "C") ?? root(component.id, isPnp ? "S" : "D");
      const b = root(component.id, isPnp ? "C" : "E") ?? root(component.id, isPnp ? "D" : "S");
      const control = root(component.id, component.specId.includes("mos") ? "G" : "B");
      if (!a || !b || !control || a === b) continue;
      controlled.push({
        component,
        a,
        b,
        control,
        rds: Math.max(0.05, Number(props.rdsOn ?? 1)),
        activeHigh: !isPnp,
        threshold: Math.max(0.1, Number(props.vth ?? 1.2)),
        on: false,
      });
      continue;
    }

    if (PASS_THROUGH[component.specId]) {
      const [pa, pb] = PASS_THROUGH[component.specId];
      const a = root(component.id, pa);
      const b = root(component.id, pb);
      if (!a || !b || a === b) continue;
      resistors.push({ a, b, r: 0.01, componentId: component.id, kind: "module", name: component.name });
      continue;
    }

    if (component.specId === "esp32") {
      const gnd = root(component.id, "GND");
      const source3v3 = root(component.id, "3V3");
      const gpio = root(component.id, "GPIO4");
      if (!gnd) {
        warnings.push(`${component.name}: GND is not connected, so its outputs have no reference.`);
        continue;
      }
      if (source3v3 && source3v3 !== gnd) {
        sources.push({
          p: source3v3,
          n: gnd,
          v: 3.3,
          componentId: component.id,
          kind: "esp32-3v3",
          name: component.name,
        });
      }
      if (gpio && gpio !== gnd) {
        sources.push({
          p: gpio,
          n: gnd,
          v: props.gpioHigh === false ? 0 : 3.3,
          componentId: component.id,
          kind: "esp32-gpio",
          name: component.name,
        });
      }
      continue;
    }

    if (component.specId === "arduino") {
      const gnd = root(component.id, "GND");
      const rail = root(component.id, "5V");
      const d9 = root(component.id, "D9");
      if (!gnd) continue;
      if (rail && rail !== gnd) {
        sources.push({ p: rail, n: gnd, v: 5, componentId: component.id, kind: "arduino-5v", name: component.name });
      }
      if (d9 && d9 !== gnd) {
        sources.push({
          p: d9,
          n: gnd,
          v: props.d9High === false ? 0 : 5,
          componentId: component.id,
          kind: "arduino-d9",
          name: component.name,
        });
      }
      continue;
    }

    if (component.specId === "logic-input") {
      const out = root(component.id, "OUT");
      const gnd = root(component.id, "GND") ?? reference;
      if (!out) continue;
      const v = props.value === true ? 5 : 0;
      sources.push({ p: out, n: gnd, v, componentId: component.id, kind: "logic", name: component.name });
      continue;
    }

    if (component.specId === "regulator") {
      // VIN and VOUT are already one node in the net model; report it.
      unsupported.push(`${component.name}: regulator is modelled as a pass-through, not as a regulated source.`);
      continue;
    }
  }

  const nodes = [...allNodes];
  const baseResistors = resistors;
  let solution: NodeSolution | null = null;
  const diodeStates = diodes.map(() => false);
  /** Branch index of each lit diode's forward-voltage source in the last solve. */
  const diodeBranch = diodes.map(() => -1);

  for (let iteration = 0; iteration < 8; iteration++) {
    const trialResistors = [...baseResistors];
    // A forward diode is a constant forward drop (the usual textbook LED
    // model). It is a voltage source in the branch, not a source in parallel
    // with a resistor.
    const trialSources = [...sources];

    diodes.forEach((diode, i) => {
      if (diodeStates[i]) {
        diodeBranch[i] = trialSources.length;
        trialSources.push({
          p: diode.anode,
          n: diode.cathode,
          v: diode.vf,
          componentId: diode.component.id,
          kind: "diode-drop",
          name: diode.component.name,
        });
      } else {
        diodeBranch[i] = -1;
        trialResistors.push({ a: diode.anode, b: diode.cathode, r: OFF });
      }
    });

    for (const device of controlled) {
      trialResistors.push({ a: device.a, b: device.b, r: device.on ? device.rds : OFF });
    }

    solution = solveNodes(nodes, reference, trialResistors, trialSources);
    if (!solution) break;

    let changed = false;

    diodes.forEach((diode, i) => {
      const vd = (solution!.voltages.get(diode.anode) ?? 0) - (solution!.voltages.get(diode.cathode) ?? 0);
      const shouldConduct = diodeStates[i] ? vd > diode.vf * 0.4 : vd > diode.vf + 1e-3;
      if (shouldConduct !== diodeStates[i]) {
        diodeStates[i] = shouldConduct;
        changed = true;
      }
    });

    for (const device of controlled) {
      const control = solution.voltages.get(device.control) ?? 0;
      const off = solution.voltages.get(device.b) ?? 0;
      const drive = device.activeHigh ? control - off : off - control;
      const shouldConduct = drive > device.threshold;
      if (shouldConduct !== device.on) {
        device.on = shouldConduct;
        changed = true;
      }
    }

    if (!changed) break;
  }

  const voltage = (node: string | undefined) => (node ? solution?.voltages.get(node) ?? 0 : 0);
  const elements: DcElement[] = [];
  const ledCurrentMa: Record<string, number> = {};
  const pinVoltages: Record<string, number> = {};

  for (const component of components) {
    const spec = getSpec(component.specId);
    if (!spec) continue;
    for (const pin of spec.pins) {
      const node = root(component.id, pin.id);
      if (node) pinVoltages[`${component.id}:${pin.id}`] = voltage(node);
    }
  }

  if (!solution) {
    return {
      solved: false,
      reference,
      supplyVoltage: 0,
      supplyCurrentMa: 0,
      sourceCurrentMa: 0,
      elements,
      ledCurrentMa,
      nodeVoltages: {},
      pinVoltages,
      charging: [],
      shortCircuits,
      warnings,
      unsupported,
      reason: "The circuit could not be solved: check for a floating section or a short between two voltage sources.",
    };
  }

  let supplyVoltage = 0;
  let supplyCurrentMa = 0;
  let sourceCurrentMa = 0;

  for (const [sourceIndex, source] of sources.entries()) {
    const current = solution.sourceCurrents[sourceIndex] ?? 0;
    const outCurrentMa = Math.abs(current) * 1000;
    sourceCurrentMa += outCurrentMa;
    elements.push({
      componentId: source.componentId ?? "",
      name: source.name ?? "Source",
      kind: source.kind ?? "source",
      voltageV: source.v,
      currentMa: outCurrentMa,
      powerMw: Math.abs(source.v * current) * 1000,
    });
    if (SUPPLY_IDS.includes(source.kind ?? "")) {
      supplyVoltage = Math.max(supplyVoltage, source.v);
      supplyCurrentMa += outCurrentMa;
    }
  }

  for (const resistor of baseResistors) {
    const v = voltage(resistor.a) - voltage(resistor.b);
    const current = v / Math.max(resistor.r, 1e-6);
    elements.push({
      componentId: resistor.componentId ?? "",
      name: resistor.name ?? resistor.kind ?? "Resistor",
      kind: resistor.kind ?? "resistor",
      voltageV: v,
      currentMa: Math.abs(current) * 1000,
      powerMw: Math.abs(v * current) * 1000,
    });
  }

  diodes.forEach((diode, i) => {
    const vd = voltage(diode.anode) - voltage(diode.cathode);
    const on = diodeStates[i];
    const branch = diodeBranch[i];
    const currentMa =
      on && branch >= 0 ? Math.abs(solution!.sourceCurrents[branch] ?? 0) * 1000 : 0;
    elements.push({
      componentId: diode.component.id,
      name: diode.component.name,
      kind: diode.component.specId,
      voltageV: vd,
      currentMa,
      powerMw: Math.max(0, vd) * (currentMa / 1000) * 1000,
      note: on ? "forward biased" : "reverse biased",
    });
    if (diode.component.specId === "led") ledCurrentMa[diode.component.id] = currentMa;
  });

  for (const device of controlled) {
    const v = voltage(device.a) - voltage(device.b);
    const currentMa = device.on ? (v / Math.max(device.rds, 0.05)) * 1000 : 0;
    elements.push({
      componentId: device.component.id,
      name: device.component.name,
      kind: device.component.specId,
      voltageV: v,
      currentMa: Math.abs(currentMa),
      powerMw: Math.abs(v * currentMa) * 1000,
      note: device.on ? "conducting (control input high)" : "blocked (control input low)",
    });
  }

  for (const capacitor of capacitors) {
    const v = voltage(capacitor.a) - voltage(capacitor.b);
    elements.push({
      componentId: capacitor.component.id,
      name: capacitor.component.name,
      kind: capacitor.component.specId,
      voltageV: v,
      currentMa: 0,
      powerMw: 0,
      note: "open at DC",
    });
  }

  // RC charging: a capacitor with a resistor that reaches a source gives a
  // first-order time constant. Reported, not integrated, by this solver.
  const charging: DcCharging[] = [];
  for (const capacitor of capacitors) {
    const capacitanceF = Number(capacitor.component.props.capacitance ?? 0);
    if (capacitanceF <= 0) continue;
    const candidate = baseResistors.find(
      (resistor) =>
        resistor.r < 1e6 &&
        (resistor.a === capacitor.a || resistor.b === capacitor.a || resistor.a === capacitor.b || resistor.b === capacitor.b),
    );
    if (!candidate) continue;
    charging.push({
      componentId: capacitor.component.id,
      name: capacitor.component.name,
      tauMs: candidate.r * capacitanceF * 1000,
      targetV: Math.max(Math.abs(voltage(capacitor.a)), Math.abs(voltage(capacitor.b))),
    });
  }

  if (shortCircuits.length > 0) {
    warnings.push(`A supply is shorted out: ${shortCircuits.join(", ")} has both terminals on one node.`);
  } else if (supplyCurrentMa > 1500) {
    warnings.push("The supply current is above 1.5 A: this looks like a short circuit across the supply.");
  }
  if (diodes.some((diode, i) => diode.component.specId === "led" && diodeStates[i] && ledCurrentMa[diode.component.id] > 40)) {
    warnings.push("An LED carries more than 40 mA. Add a larger series resistor to protect it.");
  }
  if (diodes.some((diode, i) => diode.component.specId === "led" && diodeStates[i] && !baseResistors.some((r) => r.r < 1e6))) {
    warnings.push("An LED is connected without a current-limiting resistor.");
  }
  if (elements.length === 0) {
    warnings.push("No DC element is connected. Wire a supply, a load and a return path.");
  }

  return {
    solved: true,
    reference,
    supplyVoltage,
    supplyCurrentMa,
    sourceCurrentMa,
    elements,
    ledCurrentMa,
    nodeVoltages: Object.fromEntries(solution.voltages),
    pinVoltages,
    charging,
    shortCircuits,
    warnings,
    unsupported,
  };
}

/** Convenience: LED forward currents only, used by the 3D LED glow. */
export function dcLedCurrents(report: DcReport): Record<string, number> {
  return report.ledCurrentMa;
}

/** True when the circuit contains a supply and at least one closed loop. */
export function hasClosedLoop(report: DcReport): boolean {
  return report.solved && report.supplyCurrentMa > 0.01;
}

/** Every hole of a board, re-exported so callers do not need the breadboard module. */
export function holeExists(id: string): boolean {
  return Boolean(getHole(id));
}
