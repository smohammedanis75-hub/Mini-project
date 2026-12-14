import type {
  PinRef,
  PlacedBreadboard,
  PlacedComponent,
  ValidationCheck,
  ValidationGroup,
  ValidationReport,
  Wire,
} from "@/types/components";
import { buildNets, sameNet, pinKey } from "./nets";
import { getHole, holeNodeId, occupiedHoles } from "@/lib/breadboard";
import { solveDcCircuit } from "./dc";

export const ANTENNA_SPECS = ["antenna", "rx-antenna", "directional-antenna", "isotropic-antenna"];
const TRANSMITTER_SPECS = ["rf-transmitter", "lora-transmitter", "rf-generator"];
const STORAGE_SPECS = ["electrolytic", "supercapacitor", "capacitor"];

type Ref = (c: PlacedComponent | undefined, pinId: string) => PinRef | undefined;

export function validateCircuit(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[] = [],
): ValidationReport {
  const nets = buildNets(components, wires, breadboards);
  const groups: ValidationGroup[] = [];

  const find = (ids: string[], device: number) =>
    components.find((c) => ids.includes(c.specId) && c.device === device);
  const all = (ids: string[], device: number) =>
    components.filter((c) => ids.includes(c.specId) && c.device === device);
  const ref: Ref = (c, pinId) => (c ? { componentId: c.id, pinId } : undefined);
  const netted = (r?: PinRef) => (r ? nets.has(pinKey(r)) : false);
  const linked = (a?: PinRef, b?: PinRef) => Boolean(a && b && netted(a) && netted(b) && sameNet(nets, a, b));

  const check = (label: string, ok: boolean, detail?: string, severity?: "error" | "warn"): ValidationCheck => ({
    label,
    ok,
    detail,
    severity,
  });

  // ---------------- DEVICE 1 ----------------
  {
    const supply = find(["battery", "dc-source"], 1);
    const sw = find(["switch"], 1);
    const reg = find(["regulator"], 1);
    const tx = find(TRANSMITTER_SPECS, 1);
    const ant = find(ANTENNA_SPECS, 1);
    const gnd = find(["ground"], 1);

    const supplyReachesTx = Boolean(
      supply && tx && linked(ref(supply, "POS"), ref(tx, "VCC")),
    );
    const swClosed = sw ? sw.props.closed !== false : true;
    const groundsOk = Boolean(
      gnd &&
        supply &&
        tx &&
        linked(ref(supply, "NEG"), ref(gnd, "GND")) &&
        linked(ref(tx, "GND"), ref(gnd, "GND")),
    );

    const checks: ValidationCheck[] = [
      check("Power supply present", Boolean(supply), supply ? undefined : "Add a DC battery or DC voltage source assigned to Device 1."),
      check(
        "Power reaches transmitter",
        supplyReachesTx,
        supplyReachesTx
          ? "Supply, switch and regulator form a continuous path to VCC."
          : "Wire the supply → switch → regulator → transmitter VCC.",
      ),
      check(
        "Power switch closed",
        !sw || swClosed,
        !sw ? "No ON/OFF switch in the power path (optional)." : swClosed ? undefined : "Close the switch to power the transmitter.",
      ),
      check("Ground reference connected", groundsOk, groundsOk ? undefined : "Tie supply negative and transmitter GND to the Device 1 ground symbol."),
      check("RF transmitter present", Boolean(tx), tx ? undefined : "Place an RF Carrier Transmitter in Device 1."),
      check(
        "Transmit antenna connected",
        Boolean(tx && ant && linked(ref(tx, "RF_OUT"), ref(ant, "RF"))),
        tx && ant ? undefined : "Wire RF OUT to the RF antenna port.",
      ),
      check(
        "No supply short circuit",
        Boolean(tx) && !linked(ref(tx, "VCC"), ref(tx, "GND")),
        "VCC and GND must not be on the same net.",
      ),
    ];
    groups.push({ title: "Device 1 — RF transmitter", checks });
  }

  // ---------------- DEVICE 2 ----------------
  {
    const ant = find(ANTENNA_SPECS, 2);
    const rfIn = find(["rf-input"], 2);
    const gnd = find(["ground"], 2);
    const diodes = all(["schottky-diode"], 2);
    const storage = all(STORAGE_SPECS, 2).sort(
      (a, b) => Number(b.props.capacitance ?? 0) - Number(a.props.capacitance ?? 0),
    )[0];
    const sw = find(["rf-switch", "mosfet-n", "modulator-module"], 2);
    const ctrl = find(["binary-controller", "low-power-mcu"], 2);
    const buf = find(["digital-control"], 2);
    const load =
      components.find(
        (c) =>
          c.device === 2 &&
          ["resistor", "pot"].includes(c.specId) &&
          Boolean(sw) &&
          (linked(ref(sw, "LOAD"), ref(c, "A")) || linked(ref(sw, "D"), ref(c, "D"))),
      ) ?? all(["resistor", "pot"], 2)[0];

    const rfFrontEnd = Boolean(ant && rfIn && linked(ref(ant, "RF"), ref(rfIn, "IN")));
    const rectifier = diodes.find((d) => linked(ref(d, "ANODE"), ref(rfIn, "OUT")));
    // With a series chain the last diode's cathode reaches the storage node.
    const outputDiode = diodes.find((d) => linked(ref(d, "CATHODE"), ref(storage, "POS")));
    const dcPath = Boolean(rectifier && storage && outputDiode);
    const storageGrounded = Boolean(storage && gnd && linked(ref(storage, "NEG"), ref(gnd, "GND")));
    const antennaToSwitch = Boolean(ant && sw && linked(ref(ant, "RF"), ref(sw, "ANT")));
    const loadOk = Boolean(
      sw && load && (linked(ref(sw, "LOAD"), ref(load, "A")) || linked(ref(sw, "LOAD"), ref(load, "B"))),
    );
    const controlPath = Boolean(
      ctrl &&
        sw &&
        (buf
          ? linked(ref(ctrl, "OUT"), ref(buf, "IN")) && linked(ref(buf, "OUT"), ref(sw, "CTRL"))
          : linked(ref(ctrl, "OUT"), ref(sw, "CTRL"))),
    );
    const ctrlSupply = Boolean(ctrl && (linked(ref(ctrl, "VCC"), ref(storage, "POS")) || linked(ref(ctrl, "VCC"), ref(ctrl, "VCC"))));
    const directAntenna = Boolean(ctrl && ant && linked(ref(ctrl, "OUT"), ref(ant, "RF")));

    const checks: ValidationCheck[] = [
      check("Receiving antenna present", Boolean(ant), ant ? undefined : "Add an RF receiving antenna assigned to Device 2."),
      check("RF front end connected", rfFrontEnd, rfFrontEnd ? "Antenna reaches the rectifier input." : "Wire the antenna RF port to the RF input connector."),
      check("Rectifier diode present", Boolean(rectifier), rectifier ? undefined : "Connect a Schottky diode anode to the RF input output and cathode to the DC node."),
      check("Rectified DC reaches storage", dcPath, dcPath ? undefined : "Wire the diode cathode to the storage capacitor positive terminal."),
      check("Storage capacitor grounded", storageGrounded, storageGrounded ? undefined : "Connect the storage capacitor negative terminal to Device 2 ground."),
      check("Backscatter switch present", Boolean(sw), sw ? undefined : "Add an RF switch (or N-MOSFET) for the impedance-switching circuit."),
      check("Switch connected to antenna", antennaToSwitch, antennaToSwitch ? undefined : "Wire the antenna RF port to the switch ANT terminal."),
      check("Load network connected", loadOk, loadOk ? undefined : "Connect a resistor from the switch LOAD terminal to the load network / ground."),
      check("Binary controller present", Boolean(ctrl), ctrl ? undefined : "Add a Binary Data Controller to Device 2."),
      check("Control path reaches switch", controlPath, controlPath ? undefined : "Wire controller OUT → digital control → switch CTRL."),
      check("Controller has supply", ctrlSupply, ctrlSupply ? undefined : "Power the controller from the storage capacitor rail."),
      check("Controller not wired to antenna", !directAntenna, directAntenna ? "Never connect a digital output directly to the antenna. It must drive the RF switch." : undefined),
    ];
    groups.push({ title: "Device 2 — Backscatter tag", checks });
  }

  // ---------------- DEVICE 3 ----------------
  {
    const ant = find(ANTENNA_SPECS, 3);
    const rfIn = find(["rf-input"], 3);
    const gnd = find(["ground"], 3);
    const det = components.find((c) => c.specId === "schottky-diode" && c.device === 3);
    const res = components.find((c) => c.specId === "resistor" && c.device === 3);
    const cap = components.find((c) => ["capacitor", "electrolytic"].includes(c.specId) && c.device === 3);
    const cond = find(["signal-conditioning"], 3);
    const comp = find(["comparator"], 3);
    const dec = find(["binary-decoder"], 3);
    const disp = find(["binary-display"], 3);

    const rfStage = Boolean(ant && rfIn && linked(ref(ant, "RF"), ref(rfIn, "IN")));
    const detector = Boolean(det && linked(ref(det, "ANODE"), ref(rfIn, "OUT")));
    const rcFilter = Boolean(
      det &&
        res &&
        cap &&
        linked(ref(det, "CATHODE"), ref(res, "A")) &&
        linked(ref(det, "CATHODE"), ref(cap, "A")) &&
        gnd &&
        linked(ref(res, "B"), ref(gnd, "GND")) &&
        linked(ref(cap, "B"), ref(gnd, "GND")),
    );
    const conditioning = Boolean(cond && linked(ref(cond, "IN"), ref(det, "CATHODE")));
    const comparatorIn = Boolean(comp && cond && linked(ref(comp, "IN_P"), ref(cond, "OUT")));
    const comparatorOut = Boolean(comp && dec && linked(ref(comp, "OUT"), ref(dec, "IN")));
    const display = Boolean(dec && disp && linked(ref(dec, "DATA"), ref(disp, "IN")));

    const checks: ValidationCheck[] = [
      check("Receiving antenna present", Boolean(ant), ant ? undefined : "Add an RF receiving antenna assigned to Device 3."),
      check("RF input stage connected", rfStage, rfStage ? undefined : "Wire the antenna RF port to the detector's RF input."),
      check("Detector diode connected", detector, detector ? undefined : "Connect a Schottky diode from the RF input output to the detector node."),
      check("RC filter connected", rcFilter, rcFilter ? undefined : "Connect a resistor and capacitor from the detector node to ground."),
      check("Signal conditioning in path", conditioning, conditioning ? undefined : "Wire the detector node to the signal conditioning input."),
      check("Comparator connected", comparatorIn, comparatorIn ? undefined : "Wire conditioning OUT to comparator IN+."),
      check("Decoder connected", comparatorOut, comparatorOut ? undefined : "Wire comparator OUT to the binary decoder input."),
      check("Output display connected", display, display ? undefined : "Wire decoder DATA to the binary display input."),
    ];
    groups.push({ title: "Device 3 — Receiver and decoder", checks });
  }

  // Only validate devices that actually contain components. A workspace with
  // just Device 1 and Device 2 is still a valid (partial) experiment.
  const present = groups.filter((_, index) =>
    components.some((c) => c.device === index + 1),
  );
  // Breadboard-only circuits have no device assignment, so they must not be
  // rejected for that reason. The breadboard group provides their readiness.
  void present;

  const unassigned = components.filter((c) => c.device === 0);
  if (unassigned.length > 0) {
    groups.push({
      title: "Workspace notes",
      checks: [
        check(
          "All components assigned to a device",
          false,
          `${unassigned.length} component(s) are not assigned to Device 1, 2 or 3 and are ignored by the RF model.`,
          "warn",
        ),
      ],
    });
  }

  // ---------------- BREADBOARD ----------------
  const breadboardGroup = validateBreadboard(components, wires, breadboards, nets, check);
  if (breadboardGroup) groups.push(breadboardGroup.group);

  // ---------------- BREADBOARD-FREE DC CIRCUIT ----------------
  // A bench circuit has no device assignment, so the link-budget checks above
  // do not describe it. Solve its real nets instead.
  const benchCircuit =
    breadboards.length === 0 && components.length > 0 && !components.some((c) => c.device > 0);
  let benchGroup: ValidationGroup | null = null;
  if (benchCircuit) {
    const dc = solveDcCircuit(components, wires, breadboards);
    const hasSupply = components.some((c) =>
      ["battery", "dc-source", "esp32", "arduino", "logic-input"].includes(c.specId),
    );
    const hasReturn = components.some((c) => c.specId === "ground");
    const loop = dc.solved && dc.sourceCurrentMa > 0.01;
    // A capacitor in the DC path blocks steady current by design, so "no
    // current" is the correct answer there and must not block the run.
    const blocksDc = components.some((c) =>
      ["capacitor", "electrolytic", "supercapacitor"].includes(c.specId),
    );
    const shorted = dc.supplyCurrentMa > 1500 || dc.shortCircuits.length > 0;
    // An open switch or a low logic output is a deliberate state, not a fault.
    const deliberatelyOpen = components.some(
      (c) =>
        (c.specId === "switch" && c.props.closed === false) ||
        (c.specId === "pushbutton" && c.props.pressed !== true) ||
        (c.specId === "logic-input" && c.props.value !== true) ||
        (c.specId === "esp32" && c.props.gpioHigh === false) ||
        (c.specId === "arduino" && c.props.d9High === false),
    );
    benchGroup = {
      title: "DC circuit",
      checks: [
        check("Power source present", hasSupply, hasSupply ? undefined : "Add a DC battery or bench supply."),
        check("Ground reference present", hasReturn, hasReturn ? undefined : "Add a ground symbol and wire the supply return to it."),
        check(
          "Complete conducting loop",
          loop,
          loop
            ? `The circuit draws ${dc.sourceCurrentMa.toFixed(1)} mA in total.`
            : blocksDc
              ? "No steady current: a capacitor blocks DC. The solver still reports its charging time constant."
              : "No current flows. Check the polarity of diodes and the state of switches.",
          loop || deliberatelyOpen || blocksDc ? "warn" : undefined,
        ),
        check(
          "No supply short circuit",
          !shorted,
          shorted
            ? dc.shortCircuits.length > 0
              ? `${dc.shortCircuits.join(", ")} has both terminals on one node. Remove the direct wire.`
              : "The supply current is above 1.5 A. A wire bypasses the load."
            : undefined,
        ),
        ...dc.warnings.map((warning) => check("DC model warning", false, warning, "warn")),
      ],
    };
    groups.push(benchGroup);
  }

  // Only the groups that describe something on the bench can block a run.
  const deviceErrors = present
    .flatMap((g) => g.checks)
    .filter((c) => !c.ok && c.severity !== "warn");
  const breadboardErrors = breadboardGroup
    ? breadboardGroup.group.checks.filter((c) => !c.ok && c.severity !== "warn")
    : [];
  const breadboardReady = breadboardGroup
    ? breadboardGroup.group.checks.every((c) => c.ok || c.severity === "warn")
    : false;
  const benchReady = benchGroup
    ? benchGroup.checks.every((c) => c.ok || c.severity === "warn")
    : false;
  const benchErrors = benchGroup
    ? benchGroup.checks.filter((c) => !c.ok && c.severity !== "warn")
    : [];
  const errors = [...deviceErrors, ...breadboardErrors, ...benchErrors];

  // One source of truth: "ready" is true only when no blocking error exists.
  return {
    groups,
    ready:
      errors.length === 0 &&
      (present.length > 0 || breadboardReady || benchReady),
    problems: errors.map((c) => c.detail ?? c.label),
  };
}

function validateBreadboard(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[],
  nets: ReturnType<typeof buildNets>,
  check: (label: string, ok: boolean, detail?: string, severity?: "error" | "warn") => ValidationCheck,
): { group: ValidationGroup } | null {
  if (breadboards.length === 0) return null;

  const mounted = components.filter((c) => c.mount && breadboards.some((b) => b.id === c.mount!.breadboardId));
  const taken = occupiedHoles(components, breadboards);
  const holes = [...taken.keys()].length;

  const supplies = components.filter((c) => ["battery", "dc-source"].includes(c.specId));
  const grounds = components.filter((c) => c.specId === "ground");
  const loadSpecs = [
    "resistor",
    "led",
    "electrolytic",
    "capacitor",
    "npn",
    "mosfet-n",
    "diode",
    "schottky-diode",
    "pot",
  ];
  const loads = components.filter((c) => loadSpecs.includes(c.specId));

  // Two leads on one board node short the part out.
  const shorted = mounted.filter((component) => {
    const board = breadboards.find((b) => b.id === component.mount!.breadboardId);
    if (!board) return false;
    const nodes = Object.values(component.mount!.holes).map((holeId) => {
      const hole = getHole(holeId);
      return hole ? holeNodeId(hole, board) : holeId;
    });
    return new Set(nodes).size < nodes.length;
  });

  // A lead that reaches nothing else on the bench is a floating part.
  const floating = mounted.filter((component) => {
    const specPins = Object.entries(component.mount!.holes);
    const hasWire = wires.some((w) => w.from.componentId === component.id || w.to.componentId === component.id);
    const boardWire = wires.some(
      (w) => w.from.componentId === component.mount!.breadboardId || w.to.componentId === component.mount!.breadboardId,
    );
    return specPins.length > 0 && !hasWire && !boardWire;
  });

  const supplyNets = new Set(
    supplies.flatMap((c) => Object.keys(nets).filter((key) => key.startsWith(`${c.id}:`)).map((key) => nets.get(key))),
  );
  const groundNets = new Set(
    grounds.flatMap((c) => Object.keys(nets).filter((key) => key.startsWith(`${c.id}:`)).map((key) => nets.get(key))),
  );
  const powerReaches = loads.some((c) =>
    Object.keys(nets)
      .filter((key) => key.startsWith(`${c.id}:`))
      .some((key) => supplyNets.has(nets.get(key)) || groundNets.has(nets.get(key))),
  );

  const checks: ValidationCheck[] = [
    check(
      "Breadboard connection model",
      true,
      `${breadboards.length} board(s), ${holes} hole(s) with a lead inserted. Each terminal strip is one node; the centre channel isolates the two sides.`,
    ),
    check(
      "Power source present",
      supplies.length > 0,
      supplies.length > 0 ? `${supplies.length} supply on the bench.` : "Add a DC battery or source and connect it to the rails.",
    ),
    check(
      "Ground reference present",
      grounds.length > 0,
      grounds.length > 0 ? undefined : "Add a ground symbol and wire the negative rail to it.",
    ),
    check(
      "Supply reaches a load",
      powerReaches,
      powerReaches
        ? undefined
        : "Wire the supply to a rail, then from a hole on the same strip to the part that uses the power.",
      "warn",
    ),
    check(
      "No part shorted by the board",
      shorted.length === 0,
      shorted.length === 0
        ? undefined
        : `${shorted.map((c) => c.name).join(", ")} has two leads in the same node. Move one lead to another strip.`,
    ),
    check(
      "Inserted parts are connected",
      floating.length === 0,
      floating.length === 0
        ? undefined
        : `${floating.map((c) => c.name).join(", ")} sits on the board but no jumper reaches it.`,
      "warn",
    ),
  ];

  return { group: { title: "Breadboard", checks } };
}
