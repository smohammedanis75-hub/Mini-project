import { getSpec } from "@/lib/component-registry";
import type { PlacedBreadboard, PlacedComponent, Project, SimSettings, Wire } from "@/types/components";
import { DEFAULT_SETTINGS } from "@/simulation/plant";
import { createBreadboard } from "@/lib/breadboard/create";
import { RAIL_POINTS, getHole, holeWorld, planInsertion } from "@/lib/breadboard";

function comp(
  id: string,
  specId: string,
  device: 0 | 1 | 2 | 3,
  position: [number, number, number],
  props: Record<string, string | number | boolean> = {},
): PlacedComponent {
  const spec = getSpec(specId);
  if (!spec) throw new Error(`Unknown component spec: ${specId}`);
  return {
    id,
    specId,
    name: spec.name,
    position,
    rotation: 0,
    device,
    props: { ...spec.defaults, ...props },
  };
}

function wire(a: string, pa: string, b: string, pb: string): Wire {
  return {
    id: `w-${a}-${pa}-${b}-${pb}`,
    from: { componentId: a, pinId: pa },
    to: { componentId: b, pinId: pb },
    kind: "analog",
  };
}

/** Resolve wire kinds from the registry so colours match the pin domains. */
function wires(list: Wire[], components: PlacedComponent[]): Wire[] {
  const byId = new Map(components.map((c) => [c.id, c]));
  return list.map((w) => {
    const from = byId.get(w.from.componentId);
    const to = byId.get(w.to.componentId);
    const pinA = from ? getSpec(from.specId)?.pins.find((p) => p.id === w.from.pinId) : undefined;
    const pinB = to ? getSpec(to.specId)?.pins.find((p) => p.id === w.to.pinId) : undefined;
    return { ...w, kind: (pinA?.type ?? pinB?.type ?? "analog") as Wire["kind"] };
  });
}

function buildDevice1(p: string): { components: PlacedComponent[]; wires: Wire[] } {
  const components = [
    comp(`${p}-bat`, "battery", 1, [-9, 0, -2.2], { voltage: 9 }),
    comp(`${p}-sw`, "switch", 1, [-9, 0, -1.0], { closed: true }),
    comp(`${p}-reg`, "regulator", 1, [-9, 0, 0.2], { outputVoltage: 3.3 }),
    comp(`${p}-tx`, "rf-transmitter", 1, [-7.4, 0, 1.6], { frequencyMHz: 915, powerDbm: 20, mode: "cw", enabled: true }),
    comp(`${p}-ant`, "antenna", 1, [-5.3, 0, 1.6], { gainDbi: 2, centerFreqMHz: 915 }),
    comp(`${p}-gnd`, "ground", 1, [-9, 0, 2.2]),
  ];
  const w = wires(
    [
      wire(`${p}-bat`, "POS", `${p}-sw`, "IN"),
      wire(`${p}-sw`, "OUT", `${p}-reg`, "VIN"),
      wire(`${p}-reg`, "VOUT", `${p}-tx`, "VCC"),
      wire(`${p}-bat`, "NEG", `${p}-gnd`, "GND"),
      wire(`${p}-tx`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-tx`, "RF_OUT", `${p}-ant`, "RF"),
    ],
    components,
  );
  return { components, wires: w };
}

function buildDevice2(p: string): { components: PlacedComponent[]; wires: Wire[] } {
  const components = [
    comp(`${p}-ant`, "rx-antenna", 2, [-2.6, 0, -2.0], { gainDbi: 1.5 }),
    comp(`${p}-rfin`, "rf-input", 2, [-1.4, 0, -0.9]),
    comp(`${p}-d1`, "schottky-diode", 2, [-0.2, 0, -0.9], { vf: 0.15 }),
    comp(`${p}-d2`, "schottky-diode", 2, [1.0, 0, -0.9], { vf: 0.15 }),
    comp(`${p}-store`, "electrolytic", 2, [2.4, 0, -2.1], { capacitance: 1e-4, voltageRating: 5.5 }),
    comp(`${p}-bleed`, "resistor", 2, [2.4, 0, -0.7], { resistance: 470000 }),
    comp(`${p}-gnd`, "ground", 2, [0.4, 0, 0.5]),
    comp(`${p}-ctrl`, "binary-controller", 2, [-2.6, 0, 1.5], { sequence: "10110010", bitRateBps: 10, repeat: true }),
    comp(`${p}-buf`, "digital-control", 2, [-0.6, 0, 2.4]),
    comp(`${p}-sw`, "rf-switch", 2, [1.4, 0, 1.5], { rLow: 10, rHigh: 500 }),
    comp(`${p}-load`, "resistor", 2, [3.0, 0, 2.4], { resistance: 10 }),
    comp(`${p}-volt`, "voltmeter", 2, [3.2, 0, 0.6]),
  ];
  const w = wires(
    [
      wire(`${p}-ant`, "RF", `${p}-rfin`, "IN"),
      wire(`${p}-rfin`, "OUT", `${p}-d1`, "ANODE"),
      wire(`${p}-d1`, "CATHODE", `${p}-d2`, "ANODE"),
      wire(`${p}-d2`, "CATHODE", `${p}-store`, "POS"),
      wire(`${p}-store`, "POS", `${p}-bleed`, "A"),
      wire(`${p}-bleed`, "B", `${p}-gnd`, "GND"),
      wire(`${p}-store`, "NEG", `${p}-gnd`, "GND"),
      wire(`${p}-ant`, "RF", `${p}-sw`, "ANT"),
      wire(`${p}-sw`, "LOAD", `${p}-load`, "A"),
      wire(`${p}-load`, "B", `${p}-gnd`, "GND"),
      wire(`${p}-ctrl`, "OUT", `${p}-buf`, "IN"),
      wire(`${p}-buf`, "OUT", `${p}-sw`, "CTRL"),
      wire(`${p}-ctrl`, "VCC", `${p}-store`, "POS"),
      wire(`${p}-ctrl`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-buf`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-sw`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-rfin`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-volt`, "POS", `${p}-store`, "POS"),
      wire(`${p}-volt`, "NEG", `${p}-gnd`, "GND"),
    ],
    components,
  );
  return { components, wires: w };
}

function buildDevice3(p: string): { components: PlacedComponent[]; wires: Wire[] } {
  const components = [
    comp(`${p}-ant`, "rx-antenna", 3, [5.2, 0, -2.0], { gainDbi: 2 }),
    comp(`${p}-rfin`, "rf-input", 3, [6.4, 0, -0.9]),
    comp(`${p}-det`, "schottky-diode", 3, [7.6, 0, -0.9], { vf: 0.15 }),
    comp(`${p}-res`, "resistor", 3, [8.8, 0, -2.0], { resistance: 100000 }),
    comp(`${p}-cap`, "capacitor", 3, [8.8, 0, -0.4], { capacitance: 1e-7 }),
    comp(`${p}-cond`, "signal-conditioning", 3, [10.0, 0, -0.9], { gainDb: 20, cutoffHz: 200 }),
    comp(`${p}-comp`, "comparator", 3, [10.4, 0, 0.5], { thresholdMv: 20 }),
    comp(`${p}-dec`, "binary-decoder", 3, [8.8, 0, 1.7]),
    comp(`${p}-disp`, "binary-display", 3, [6.8, 0, 2.3]),
    comp(`${p}-gnd`, "ground", 3, [11.4, 0, 1.6]),
    comp(`${p}-supply`, "dc-source", 3, [12.2, 0, -2.2], { voltage: 5 }),
  ];
  const w = wires(
    [
      wire(`${p}-ant`, "RF", `${p}-rfin`, "IN"),
      wire(`${p}-rfin`, "OUT", `${p}-det`, "ANODE"),
      wire(`${p}-det`, "CATHODE", `${p}-res`, "A"),
      wire(`${p}-res`, "B", `${p}-gnd`, "GND"),
      wire(`${p}-det`, "CATHODE", `${p}-cap`, "A"),
      wire(`${p}-cap`, "B", `${p}-gnd`, "GND"),
      wire(`${p}-det`, "CATHODE", `${p}-cond`, "IN"),
      wire(`${p}-cond`, "OUT", `${p}-comp`, "IN_P"),
      wire(`${p}-comp`, "OUT", `${p}-dec`, "IN"),
      wire(`${p}-dec`, "DATA", `${p}-disp`, "IN"),
      wire(`${p}-rfin`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-cond`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-comp`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-dec`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-disp`, "GND", `${p}-gnd`, "GND"),
      wire(`${p}-supply`, "NEG", `${p}-gnd`, "GND"),
      wire(`${p}-supply`, "POS", `${p}-comp`, "VCC"),
      wire(`${p}-supply`, "POS", `${p}-dec`, "VCC"),
      wire(`${p}-supply`, "POS", `${p}-disp`, "VCC"),
    ],
    components,
  );
  return { components, wires: w };
}

function settings(overrides: Partial<SimSettings>): SimSettings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function makeProject(
  id: string,
  name: string,
  description: string,
  difficulty: Project["difficulty"],
  parts: { components: PlacedComponent[]; wires: Wire[] },
  sim: SimSettings,
  extra: Partial<Project> = {},
): Project {
  return {
    id,
    name,
    description,
    difficulty,
    components: parts.components,
    wires: parts.wires,
    settings: sim,
    createdAt: 0,
    updatedAt: 0,
    example: true,
    ...extra,
  };
}

const d1 = buildDevice1("d1");
const d2 = buildDevice2("d2");
const d3 = buildDevice3("d3");

export const EXAMPLE_PROJECTS: Project[] = [
  makeProject(
    "example-rf-transmission",
    "Basic RF Transmission",
    "Device 1 only: battery, switch, regulator, 915 MHz carrier transmitter and antenna. Watch the carrier leave the antenna and read its strength.",
    "Beginner",
    { components: [...d1.components, comp("p1-rssi", "rssi-meter", 1, [-4.0, 0, 0.6])], wires: [] },
    settings({ device2Mode: "lowpower", bitRateBps: 10 }),
    { previewHint: "Device 1 — carrier source" },
  ),
  makeProject(
    "example-harvesting",
    "RF Energy Harvesting Demonstration",
    "Device 1 illuminates the tag. Device 2 rectifies the incoming carrier with two Schottky diodes, stores the DC in a capacitor and reports the balance.",
    "Intermediate",
    { components: [...d1.components, ...d2.components], wires: [] },
    settings({ device2Mode: "harvesting", storageInitialVoltage: 2.4 }),
    { previewHint: "Two-device harvesting link" },
  ),
  makeProject(
    "example-backscatter",
    "Basic Backscatter Modulation",
    "Device 2 changes the antenna load with its RF switch while the controller streams 10110010. Observe the reflection coefficient and the reflected carrier change.",
    "Intermediate",
    { components: [...d1.components, ...d2.components], wires: [] },
    settings({ device2Mode: "lowpower", repeat: true }),
    { previewHint: "Impedance switching" },
  ),
];

// Rebuild wires with correct kinds and merge per-project wire lists.
function mergeWires(p: Project, extra: Wire[] = []): Project {
  const byId = new Map(p.components.map((c) => [c.id, c]));
  return { ...p, wires: wires([...p.wires, ...extra], [...byId.values()]) };
}

const DEVICE_PARTS: Record<string, { components: PlacedComponent[]; wires: Wire[] }> = {
  d1,
  d2,
  d3,
};

/* ------------------------------------------------------------------------- */
/* Breadboard projects: parts are pushed into holes, jumpers join the strips */
/* ------------------------------------------------------------------------- */

interface BoardBuild {
  board: PlacedBreadboard;
  components: PlacedComponent[];
  wires: Wire[];
}

/** Insert a part with the same snapping code the workbench uses. If the first hole would short the part out, the next free column is tried, so the example always starts from an electrically valid placement. */
function insertPart(
  build: BoardBuild,
  component: PlacedComponent,
  anchorHoleId: string,
): boolean {
  const spec = getSpec(component.specId);
  const hole = getHole(anchorHoleId);
  if (!spec || !hole) return false;

  const taken = new Set(
    build.components.flatMap((c) => Object.values(c.mount?.holes ?? {})),
  );

  for (let shift = 0; shift < 6; shift++) {
    const candidate = getHole(`${hole.row}${hole.column + shift}`);
    if (!candidate) break;
    const plan = planInsertion(spec, build.board, holeWorld(build.board, candidate));
    if (!plan.ok) continue;
    const ids = Object.values(plan.holes!);
    if (ids.some((id) => taken.has(id))) continue;
    const nodes = new Set(
      ids.map((id) => {
        const h = getHole(id)!;
        return `${build.board.id}:${h.kind}-${h.kind === "terminal" ? h.column : h.rail}-${h.kind === "terminal" ? h.row : ""}`;
      }),
    );
    if (nodes.size < ids.length) continue;
    component.position = plan.position!;
    component.rotation = plan.rotation!;
    component.mount = { breadboardId: build.board.id, holes: plan.holes! };
    build.components.push(component);
    return true;
  }
  return false;
}

/** Hole that holds a given pin of an inserted part. */
function pinHole(component: PlacedComponent, pinId: string): string {
  return component.mount?.holes[pinId] ?? "";
}

/** Nearest power-rail point to a terminal column. The four rails have 50 points across the 63 terminal columns, so the points sit half a column to the left; a short vertical tap must use the point that is really below the lead. */
function railNear(column: number, sign: "+" | "-", layer: "T" | "B"): string {
  const point = Math.max(1, Math.min(RAIL_POINTS, Math.round(column - 6.5)));
  return `${sign}${layer}${point}`;
}

function jumper(
  build: BoardBuild,
  a: [string, string],
  b: [string, string],
  colour: string,
  role: Wire["kind"] = "analog",
) {
  build.wires.push({
    id: `w-${build.board.id}-${a[0]}${a[1]}-${b[0]}${b[1]}-${build.wires.length}`,
    from: { componentId: a[0], pinId: a[1] },
    to: { componentId: b[0], pinId: b[1] },
    kind: role,
    color: colour,
  });
}

/** Insulation colours, chosen by electrical role. */
const RED = "#d1372f"; // positive supply
const BLACK = "#1c2127"; // ground
const YELLOW = "#e8e83c"; // yellow signal
const BLUE = "#2f6fd0"; // analog signal
const CYAN = "#2fb4c9"; // RF signal
const GREEN = "#2f9e57"; // digital signal

function ledProject(): Project {
  const board = { ...createBreadboard([0.4, 0, 0.4], "LED breadboard"), id: "bb-led" };
  const build: BoardBuild = { board, components: [], wires: [] };
  const battery = comp("led-bat", "battery", 0, [-4.4, 0, -2.0], { voltage: 9 });
  const gnd = comp("led-gnd", "ground", 0, [-4.4, 0, 2.4]);
  const resistor = comp("led-r1", "resistor", 0, [0, 0, 0], { resistance: 330 });
  const led = comp("led-d1", "led", 0, [0, 0, 0], { vf: 2, currentMa: 20 });

  build.components.push(battery, gnd);
  // Resistor across four holes of row E, LED across the centre channel one row
  // below it: resistor end and LED anode sit in the same column.
  insertPart(build, resistor, "E10");
  insertPart(build, led, "F14");

  jumper(build, [battery.id, "POS"], [board.id, "+T2"], RED, "power");
  jumper(build, [battery.id, "NEG"], [gnd.id, "GND"], BLACK, "ground");
  jumper(build, [gnd.id, "GND"], [board.id, "-B4"], BLACK, "ground");
  jumper(build, [board.id, pinHole(resistor, "A")], [board.id, railNear(10, "+", "T")], RED, "power");
  jumper(build, [board.id, pinHole(resistor, "B")], [board.id, pinHole(led, "ANODE")], BLUE, "analog");
  jumper(build, [board.id, pinHole(led, "CATHODE")], [board.id, railNear(16, "-", "B")], BLACK, "ground");

  return {
    id: "example-breadboard-led",
    name: "Breadboard LED Circuit",
    description:
      "Power comes in on the left end of the rails. The resistor sits across row E from E10 to E14, the LED is one row below from F14 to F16, and a short U of wire joins the two strips across the centre channel. The cathode returns to the bottom rail with one vertical wire, so the whole loop is three short jumpers.",
    difficulty: "Beginner",
    components: build.components,
    wires: build.wires,
    breadboards: [board],
    settings: settings({}),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "Breadboard — LED and resistor",
  };
}

function rcProject(): Project {
  const board = { ...createBreadboard([0.4, 0, 0.4], "RC breadboard"), id: "bb-rc" };
  const build: BoardBuild = { board, components: [], wires: [] };
  const supply = comp("rc-supply", "dc-source", 0, [-4.4, 0, -2.0], { voltage: 5 });
  const gnd = comp("rc-gnd", "ground", 0, [-4.4, 0, 2.4]);
  const resistor = comp("rc-r1", "resistor", 0, [0, 0, 0], { resistance: 10000 });
  const capacitor = comp("rc-c1", "capacitor", 0, [0, 0, 0], { capacitance: 1e-6 });

  build.components.push(supply, gnd);
  // Resistor on row E, capacitor on row F directly below its free end.
  insertPart(build, resistor, "E12");
  insertPart(build, capacitor, "F16");

  jumper(build, [supply.id, "POS"], [board.id, "+T4"], RED, "power");
  jumper(build, [supply.id, "NEG"], [gnd.id, "GND"], BLACK, "ground");
  jumper(build, [gnd.id, "GND"], [board.id, "-B4"], BLACK, "ground");
  jumper(build, [board.id, pinHole(resistor, "A")], [board.id, railNear(12, "+", "T")], RED, "power");
  jumper(build, [board.id, pinHole(resistor, "B")], [board.id, pinHole(capacitor, "A")], BLUE, "analog");
  jumper(build, [board.id, pinHole(capacitor, "B")], [board.id, railNear(18, "-", "B")], BLACK, "ground");

  return {
    id: "example-breadboard-rc",
    name: "Breadboard RC Charging",
    description:
      "A 5 V source charges a 10 kΩ / 1 µF network through the board. The resistor runs along row E from E12 to E16, the capacitor starts directly beneath its right-hand lead at F16, and the return wire drops straight into the bottom rail.",
    difficulty: "Beginner",
    components: build.components,
    wires: build.wires,
    breadboards: [board],
    settings: settings({}),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "Breadboard — resistor and capacitor",
  };
}

function backscatterPrototype(): Project {
  const board = { ...createBreadboard([0.4, 0, 1.0], "Backscatter tag board"), id: "bb-tag" };
  const build: BoardBuild = { board, components: [], wires: [] };

  // Bench parts sit outside the board outline: the RF front end on the left,
  // the controller behind the board, and the switch with its meter on the right.
  const ant = comp("proto-ant", "rx-antenna", 2, [-5.2, 0, 0.6], { gainDbi: 1.5 });
  const rfIn = comp("proto-rfin", "rf-input", 2, [-3.9, 0, 0.6]);
  const ctrl = comp("proto-ctrl", "binary-controller", 2, [-5.2, 0, 2.9], {
    sequence: "10110010",
    bitRateBps: 10,
    repeat: true,
    activeCurrentUa: 2,
    minVoltage: 1.8,
  });
  const buf = comp("proto-buf", "digital-control", 2, [-3.1, 0, 3.1]);
  const sw = comp("proto-sw", "rf-switch", 2, [4.7, 0, 0.9], { rLow: 10, rHigh: 500, switchingEnergyPj: 12 });
  const volt = comp("proto-volt", "voltmeter", 2, [4.7, 0, 2.6]);
  const gnd = comp("proto-gnd", "ground", 2, [-3.9, 0, -1.3]);
  // Bench assist supply. It holds the storage rail at 3 V so the tag also runs
  // with the carrier off; remove the two jumpers to test harvesting alone.
  const supply = comp("proto-supply", "dc-source", 2, [-5.2, 0, -0.9], { voltage: 3 });

  const d1 = comp("proto-d1", "schottky-diode", 2, [0, 0, 0], { vf: 0.15 });
  const d2 = comp("proto-d2", "schottky-diode", 2, [0, 0, 0], { vf: 0.15 });
  const store = comp("proto-c1", "electrolytic", 2, [0, 0, 0], { capacitance: 1e-4, voltageRating: 5.5 });
  const bleed = comp("proto-r1", "resistor", 2, [0, 0, 0], { resistance: 470000 });
  const load = comp("proto-rload", "resistor", 2, [0, 0, 0], { resistance: 10 });

  build.components.push(ant, rfIn, ctrl, buf, sw, volt, gnd, supply);

  // Section layout on the board: rectifier chain along row E (columns 5-15),
  // storage and bleeder in rows F/G under the DC node, switched load in row H.
  insertPart(build, d1, "E5");
  insertPart(build, d2, "E11");
  insertPart(build, store, "F15");
  insertPart(build, bleed, "G15");
  insertPart(build, load, "H25");

  const hole = (component: PlacedComponent, pinId: string) => [board.id, pinHole(component, pinId)] as [string, string];

  // Section A/B - RF input, Schottky rectifier and energy storage.
  jumper(build, [ant.id, "RF"], [rfIn.id, "IN"], CYAN, "rf");
  jumper(build, [rfIn.id, "OUT"], hole(d1, "ANODE"), CYAN, "rf");
  jumper(build, hole(d1, "CATHODE"), hole(d2, "ANODE"), BLUE, "analog");
  jumper(build, hole(d2, "CATHODE"), hole(store, "POS"), RED, "power");
  jumper(build, hole(store, "NEG"), [board.id, railNear(17, "-", "B")], BLACK, "ground");
  jumper(build, hole(bleed, "B"), [board.id, railNear(19, "-", "B")], BLACK, "ground");
  jumper(build, hole(store, "POS"), [board.id, railNear(15, "+", "B")], RED, "power");

  // Section C - controller and its driver stage, powered from the DC rail.
  jumper(build, hole(store, "POS"), [ctrl.id, "VCC"], RED, "power");
  jumper(build, [ctrl.id, "OUT"], [buf.id, "IN"], GREEN, "digital");
  jumper(build, [buf.id, "OUT"], [sw.id, "CTRL"], GREEN, "digital");

  // Section D - impedance switching: the antenna feeds the switch, the switch
  // terminates it in the 10 ohm load (state 0) or in the open state (state 1).
  jumper(build, [ant.id, "RF"], [sw.id, "ANT"], CYAN, "rf");
  jumper(build, [sw.id, "LOAD"], hole(load, "A"), CYAN, "rf");
  jumper(build, hole(load, "B"), [board.id, railNear(29, "-", "B")], BLACK, "ground");

  // Section E - ground, rail supply, storage voltage monitoring.
  jumper(build, [gnd.id, "GND"], [board.id, "-B6"], BLACK, "ground");
  jumper(build, [rfIn.id, "GND"], [board.id, "-B4"], BLACK, "ground");
  jumper(build, [sw.id, "GND"], [board.id, "-B9"], BLACK, "ground");
  jumper(build, [buf.id, "GND"], [board.id, "-B11"], BLACK, "ground");
  jumper(build, [ctrl.id, "GND"], [board.id, "-B13"], BLACK, "ground");
  jumper(build, [supply.id, "POS"], [board.id, "+B6"], RED, "power");
  jumper(build, [supply.id, "NEG"], [board.id, "-B7"], BLACK, "ground");
  jumper(build, hole(store, "POS"), [volt.id, "POS"], BLUE, "analog");
  jumper(build, [volt.id, "NEG"], [board.id, "-B21"], BLACK, "ground");

  return {
    id: "example-breadboard-backscatter",
    name: "Breadboard Backscatter Prototype",
    description:
      "The complete Device 2 tag on one board. Left: antenna and RF input. Row E: two Schottky diodes rectify the carrier. Rows F/G: the storage capacitor and bleeder hold the DC rail, monitored by the voltmeter. Behind the board: the binary controller drives a buffer, which drives the RF switch. The switch terminates the antenna in a 10 ohm load or leaves it near open, so the reflection changes with each bit. A 3 V bench supply can hold the rail when the carrier is off; remove it to test harvesting alone.",
    difficulty: "Advanced",
    components: build.components,
    wires: build.wires,
    breadboards: [board],
    settings: settings({ device2Mode: "harvesting", storageInitialVoltage: 2.6, bitSequence: "10110010", bitRateBps: 10, repeat: true }),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "Breadboard — complete backscatter tag",
  };
}

/* ------------------------------------------------------------------------- */
/* Bench circuit examples: real nets solved by the DC engine                 */
/* ------------------------------------------------------------------------- */

function esp32LedProject(): Project {
  const esp = comp("esp32-mcu", "esp32", 0, [-2.6, 0, -1.2], { gpioHigh: true });
  const resistor = comp("esp32-r1", "resistor", 0, [0.4, 0, -1.2], { resistance: 220 });
  const led = comp("esp32-led", "led", 0, [2.2, 0, -1.2], { vf: 2 });
  const gnd = comp("esp32-gnd", "ground", 0, [2.2, 0, 1.4]);
  return {
    id: "example-esp32-led",
    name: "ESP32 GPIO-Controlled LED",
    description:
      "GPIO4 drives a 220 Ω resistor and an LED. Set GPIO4 high in the Inspector to forward bias the LED, or low to turn it off. The DC solver reads the real GPIO voltage, the resistor and the LED forward drop.",
    difficulty: "Beginner",
    components: [esp, resistor, led, gnd],
    wires: wires(
      [
        wire("esp32-mcu", "GPIO4", "esp32-r1", "A"),
        wire("esp32-r1", "B", "esp32-led", "ANODE"),
        wire("esp32-led", "CATHODE", "esp32-gnd", "GND"),
        wire("esp32-mcu", "GND", "esp32-gnd", "GND"),
      ],
      [esp, resistor, led, gnd],
    ),
    settings: settings({}),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "GPIO4 → 220 Ω → LED",
  };
}

function switchLedProject(): Project {
  const battery = comp("swl-bat", "battery", 0, [-3.2, 0, -1.0], { voltage: 9 });
  const sw = comp("swl-sw", "switch", 0, [-1.6, 0, -1.0], { closed: true });
  const resistor = comp("swl-r1", "resistor", 0, [0.6, 0, -1.0], { resistance: 330 });
  const led = comp("swl-led", "led", 0, [2.4, 0, -1.0], { vf: 2 });
  const gnd = comp("swl-gnd", "ground", 0, [1.4, 0, 1.4]);
  return {
    id: "example-switch-led",
    name: "Switch-Controlled LED",
    description:
      "A 9 V battery, an ON/OFF switch, a 330 Ω resistor and an LED in one series loop. Open the switch in the Inspector: the solver reports zero current and the LED goes dark.",
    difficulty: "Beginner",
    components: [battery, sw, resistor, led, gnd],
    wires: wires(
      [
        wire("swl-bat", "POS", "swl-sw", "IN"),
        wire("swl-sw", "OUT", "swl-r1", "A"),
        wire("swl-r1", "B", "swl-led", "ANODE"),
        wire("swl-led", "CATHODE", "swl-gnd", "GND"),
        wire("swl-bat", "NEG", "swl-gnd", "GND"),
      ],
      [battery, sw, resistor, led, gnd],
    ),
    settings: settings({}),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "Battery → switch → 330 Ω → LED",
  };
}

function transistorSwitchProject(): Project {
  const battery = comp("npn-bat", "battery", 0, [-3.4, 0, -1.0], { voltage: 9 });
  const logic = comp("npn-logic", "logic-input", 0, [-3.4, 0, 1.2], { value: true });
  const baseResistor = comp("npn-rb", "resistor", 0, [-1.4, 0, 1.2], { resistance: 10000 });
  const load = comp("npn-load", "resistor", 0, [-1.0, 0, -1.0], { resistance: 470 });
  const npn = comp("npn-q1", "npn", 0, [1.2, 0, -0.2], { hfe: 100 });
  const gnd = comp("npn-gnd", "ground", 0, [1.2, 0, 1.6]);
  return {
    id: "example-transistor-switch",
    name: "Transistor Switching",
    description:
      "An NPN transistor switches a 470 Ω load from a 9 V supply. The logic input drives the base through a 10 kΩ resistor. Set the input low in the Inspector: the collector current stops.",
    difficulty: "Intermediate",
    components: [battery, logic, baseResistor, load, npn, gnd],
    wires: wires(
      [
        wire("npn-bat", "POS", "npn-load", "A"),
        wire("npn-load", "B", "npn-q1", "C"),
        wire("npn-q1", "E", "npn-gnd", "GND"),
        wire("npn-bat", "NEG", "npn-gnd", "GND"),
        wire("npn-logic", "OUT", "npn-rb", "A"),
        wire("npn-rb", "B", "npn-q1", "B"),
        wire("npn-logic", "GND", "npn-gnd", "GND"),
      ],
      [battery, logic, baseResistor, load, npn, gnd],
    ),
    settings: settings({}),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    previewHint: "NPN low-side switch",
  };
}

/* ------------------------------------------------------------------------- */
/* Three independent device boards: the full ambient backscatter system       */
/* ------------------------------------------------------------------------- */

/**
 * One board per device. The three boards share no wire and no node: each board
 * carries its own part of the circuit, and the devices talk only through their
 * antennas.
 */
function threeDeviceSystem(): Project {
  const boards: PlacedBreadboard[] = [
    { ...createBreadboard([-9.6, 0, 0.8], "Device 1 board", 1), id: "bb-d1" },
    { ...createBreadboard([0, 0, 0.8], "Device 2 board", 2), id: "bb-d2" },
    { ...createBreadboard([9.6, 0, 0.8], "Device 3 board", 3), id: "bb-d3" },
  ];
  const builds: Record<1 | 2 | 3, BoardBuild> = {
    1: { board: boards[0], components: [], wires: [] },
    2: { board: boards[1], components: [], wires: [] },
    3: { board: boards[2], components: [], wires: [] },
  };

  /** Wire endpoint: the hole that holds the lead, or the pin itself on the bench. */
  const end = (build: BoardBuild, component: PlacedComponent, pinId: string): [string, string] => {
    const hole = component.mount?.holes[pinId];
    return hole ? [build.board.id, hole] : [component.id, pinId];
  };

  const join = (
    build: BoardBuild,
    a: PlacedComponent,
    pa: string,
    b: PlacedComponent,
    pb: string,
    colour: string,
    role: Wire["kind"] = "analog",
  ) => {
    const [idA, pinA] = end(build, a, pa);
    const [idB, pinB] = end(build, b, pb);
    jumper(build, [idA, pinA], [idB, pinB], colour, role);
  };

  const toHole = (
    build: BoardBuild,
    a: PlacedComponent,
    pa: string,
    holeId: string,
    colour: string,
    role: Wire["kind"] = "analog",
  ) => {
    const [idA, pinA] = end(build, a, pa);
    jumper(build, [idA, pinA], [build.board.id, holeId], colour, role);
  };

  const rail = (column: number, sign: "+" | "-", layer: "T" | "B") =>
    railNear(column, sign, layer);

  /* ------------------------------ DEVICE 1 ------------------------------ */
  {
    const build = builds[1];
    const battery = comp("sys1-bat", "battery", 1, [0, 0, 0], { voltage: 9 });
    const sw = comp("sys1-sw", "switch", 1, [0, 0, 0], { closed: true });
    const reg = comp("sys1-reg", "regulator", 1, [0, 0, 0], { outputVoltage: 3.3 });
    const tx = comp("sys1-tx", "rf-transmitter", 1, [0, 0, 0], {
      frequencyMHz: 915,
      powerDbm: 20,
      mode: "cw",
      enabled: true,
    });
    const ant = comp("sys1-ant", "antenna", 1, [-5.9, 0, -1.7], { gainDbi: 2, centerFreqMHz: 915 });
    const gnd = comp("sys1-gnd", "ground", 1, [-12.4, 0, 2.6]);

    build.components.push(ant, gnd);
    for (const [part, anchor] of [
      [battery, "E5"],
      [sw, "E18"],
      [reg, "E32"],
      [tx, "E46"],
    ] as [PlacedComponent, string][]) {
      insertPart(build, part, anchor);
    }

    // Power chain, short and left to right: supply rail → switch → regulator → transmitter.
    toHole(build, battery, "POS", rail(5, "+", "T"), RED, "power");
    toHole(build, sw, "IN", rail(18, "+", "T"), RED, "power");
    join(build, sw, "OUT", reg, "VIN", RED, "power");
    join(build, reg, "VOUT", tx, "VCC", RED, "power");
    toHole(build, battery, "NEG", rail(6, "-", "B"), BLACK, "ground");
    toHole(build, gnd, "GND", rail(4, "-", "B"), BLACK, "ground");
    toHole(build, reg, "GND", rail(12, "-", "B"), BLACK, "ground");
    toHole(build, tx, "GND", rail(20, "-", "B"), BLACK, "ground");
    join(build, tx, "RF_OUT", ant, "RF", CYAN, "rf");
  }

  /* ------------------------------ DEVICE 2 ------------------------------ */
  {
    const build = builds[2];
    const ant = comp("sys2-ant", "rx-antenna", 2, [-4.4, 0, -1.7], { gainDbi: 1.5 });
    const rfIn = comp("sys2-rfin", "rf-input", 2, [0, 0, 0]);
    const d1d = comp("sys2-d1", "schottky-diode", 2, [0, 0, 0], { vf: 0.15 });
    const d2d = comp("sys2-d2", "schottky-diode", 2, [0, 0, 0], { vf: 0.15 });
    const store = comp("sys2-store", "electrolytic", 2, [0, 0, 0], { capacitance: 1e-4, voltageRating: 5.5 });
    const bleed = comp("sys2-bleed", "resistor", 2, [0, 0, 0], { resistance: 470000 });
    const load = comp("sys2-load", "resistor", 2, [0, 0, 0], { resistance: 10 });
    const ctrl = comp("sys2-ctrl", "binary-controller", 2, [0, 0, 0], {
      sequence: "10110010",
      bitRateBps: 10,
      repeat: true,
      activeCurrentUa: 2,
      minVoltage: 1.8,
    });
    const sw = comp("sys2-sw", "rf-switch", 2, [-1.0, 0, 1.95], { rLow: 10, rHigh: 500 });
    const buf = comp("sys2-buf", "digital-control", 2, [1.4, 0, 1.95]);
    const volt = comp("sys2-volt", "voltmeter", 2, [3.2, 0, 1.95]);
    const gnd = comp("sys2-gnd", "ground", 2, [-3.3, 0, 1.95]);

    build.components.push(ant, sw, buf, volt, gnd);
    for (const [part, anchor] of [
      [rfIn, "E6"],
      [d1d, "E16"],
      [d2d, "E28"],
      [store, "F20"],
      [bleed, "G26"],
      [load, "H36"],
      [ctrl, "E44"],
    ] as [PlacedComponent, string][]) {
      insertPart(build, part, anchor);
    }

    // RF front end and rectifier: antenna → RF input → two Schottky diodes → storage.
    join(build, ant, "RF", rfIn, "IN", CYAN, "rf");
    join(build, rfIn, "OUT", d1d, "ANODE", CYAN, "rf");
    join(build, d1d, "CATHODE", d2d, "ANODE", BLUE, "analog");
    join(build, d2d, "CATHODE", store, "POS", RED, "power");
    join(build, store, "POS", bleed, "A", BLUE, "analog");
    join(build, store, "POS", ctrl, "VCC", RED, "power");

    // Backscatter network: the antenna load is switched between 10 Ω and 500 Ω.
    join(build, ant, "RF", sw, "ANT", CYAN, "rf");
    join(build, sw, "LOAD", load, "A", CYAN, "rf");
    join(build, ctrl, "OUT", buf, "IN", GREEN, "digital");
    join(build, buf, "OUT", sw, "CTRL", GREEN, "digital");

    // Ground distribution over the board's bottom rail.
    toHole(build, gnd, "GND", rail(5, "-", "B"), BLACK, "ground");
    toHole(build, rfIn, "GND", rail(8, "-", "B"), BLACK, "ground");
    toHole(build, store, "NEG", rail(20, "-", "B"), BLACK, "ground");
    toHole(build, bleed, "B", rail(26, "-", "B"), BLACK, "ground");
    toHole(build, load, "B", rail(34, "-", "B"), BLACK, "ground");
    toHole(build, ctrl, "GND", rail(41, "-", "B"), BLACK, "ground");
    toHole(build, sw, "GND", rail(46, "-", "B"), BLACK, "ground");
    toHole(build, buf, "GND", rail(50, "-", "B"), BLACK, "ground");
    join(build, store, "POS", volt, "POS", BLUE, "analog");
    join(build, volt, "NEG", gnd, "GND", BLACK, "ground");
  }

  /* ------------------------------ DEVICE 3 ------------------------------ */
  {
    const build = builds[3];
    const ant = comp("sys3-ant", "rx-antenna", 3, [6.4, 0, -1.7], { gainDbi: 2 });
    const rfIn = comp("sys3-rfin", "rf-input", 3, [0, 0, 0]);
    const det = comp("sys3-det", "schottky-diode", 3, [0, 0, 0], { vf: 0.15 });
    const res = comp("sys3-r1", "resistor", 3, [0, 0, 0], { resistance: 100000 });
    const cap = comp("sys3-c1", "capacitor", 3, [0, 0, 0], { capacitance: 1e-7 });
    const cond = comp("sys3-cond", "signal-conditioning", 3, [7.4, 0, 2.7], { gainDb: 20, cutoffHz: 200 });
    const cmp = comp("sys3-cmp", "comparator", 3, [8.9, 0, 2.7], { thresholdMv: 20 });
    const dec = comp("sys3-dec", "binary-decoder", 3, [10.4, 0, 2.7]);
    const disp = comp("sys3-disp", "binary-display", 3, [11.9, 0, 2.7]);
    const supply = comp("sys3-supply", "dc-source", 3, [13.4, 0, 2.9], { voltage: 5 });
    const gnd = comp("sys3-gnd", "ground", 3, [13.4, 0, 4.1]);

    build.components.push(ant, cond, cmp, dec, disp, supply, gnd);
    for (const [part, anchor] of [
      [rfIn, "E6"],
      [det, "E16"],
      [res, "G14"],
      [cap, "F22"],
    ] as [PlacedComponent, string][]) {
      insertPart(build, part, anchor);
    }

    join(build, ant, "RF", rfIn, "IN", CYAN, "rf");
    join(build, rfIn, "OUT", det, "ANODE", CYAN, "rf");
    join(build, det, "CATHODE", res, "A", BLUE, "analog");
    join(build, det, "CATHODE", cap, "A", BLUE, "analog");
    join(build, det, "CATHODE", cond, "IN", BLUE, "analog");
    join(build, cond, "OUT", cmp, "IN_P", BLUE, "analog");
    join(build, cmp, "OUT", dec, "IN", GREEN, "digital");
    join(build, dec, "DATA", disp, "IN", GREEN, "digital");

    toHole(build, gnd, "GND", rail(5, "-", "B"), BLACK, "ground");
    toHole(build, rfIn, "GND", rail(8, "-", "B"), BLACK, "ground");
    toHole(build, res, "B", rail(14, "-", "B"), BLACK, "ground");
    toHole(build, cap, "B", rail(22, "-", "B"), BLACK, "ground");
    join(build, cond, "GND", gnd, "GND", BLACK, "ground");
    join(build, cmp, "GND", gnd, "GND", BLACK, "ground");
    join(build, dec, "GND", gnd, "GND", BLACK, "ground");
    join(build, disp, "GND", gnd, "GND", BLACK, "ground");
    join(build, supply, "NEG", gnd, "GND", BLACK, "ground");
    join(build, supply, "POS", cmp, "VCC", RED, "power");
    join(build, supply, "POS", dec, "VCC", RED, "power");
    join(build, supply, "POS", disp, "VCC", RED, "power");
  }

  const components = [...builds[1].components, ...builds[2].components, ...builds[3].components];
  return {
    id: "ambient-backscatter-three-device",
    name: "Three-Device Ambient Backscatter Communication",
    description:
      "The complete system on three separate breadboards. Board 1: battery, switch, regulator, 915 MHz carrier transmitter and antenna. Board 2: rectifier, storage, controller and RF switch that modulate the reflection. Board 3: detector, RC filter, conditioning, comparator, decoder and display. No wire joins the boards: the devices communicate only by RF.",
    difficulty: "Advanced",
    components,
    wires: [...builds[1].wires, ...builds[2].wires, ...builds[3].wires],
    breadboards: boards,
    settings: settings({
      device2Mode: "harvesting",
      storageInitialVoltage: 2.6,
      bitSequence: "10110010",
      bitRateBps: 10,
      repeat: true,
    }),
    createdAt: 0,
    updatedAt: 0,
    example: true,
    featured: true,
    previewHint: "Three boards · wireless link",
  };
}

export const BREADBOARD_PROJECTS: Project[] = [ledProject(), rcProject(), backscatterPrototype(), threeDeviceSystem()];

export const CIRCUIT_PROJECTS: Project[] = [esp32LedProject(), switchLedProject(), transistorSwitchProject()];

export const BUILT_IN_PROJECTS: Project[] = EXAMPLE_PROJECTS.map((p) => {
  const prefixes = new Set(
    p.components
      .map((c) => c.id.split("-")[0])
      .filter((pre) => pre === "d1" || pre === "d2" || pre === "d3"),
  );
  const all = [...prefixes].flatMap((pre) => DEVICE_PARTS[pre].wires);
  const extra: Wire[] =
    p.id === "example-rf-transmission"
      ? [wire("d1-ant", "RF", "p1-rssi", "RF_IN"), wire("p1-rssi", "GND", "d1-gnd", "GND")]
      : [];
  return mergeWires({ ...p, wires: [] }, [...all, ...extra]);
});

export function getExample(id: string): Project | undefined {
  return ALL_PROJECTS.find((p) => p.id === id);
}

export const ALL_PROJECTS: Project[] = [...BUILT_IN_PROJECTS, ...BREADBOARD_PROJECTS, ...CIRCUIT_PROJECTS];

export function blankProject(): Project {
  return {
    id: `project-${Date.now()}`,
    name: "Untitled project",
    description: "New workspace",
    difficulty: "Beginner",
    components: [],
    wires: [],
    breadboards: [],
    settings: settings({}),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}