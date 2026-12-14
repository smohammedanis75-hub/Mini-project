import type {
  DeviceStatus,
  DeviceValidation,
  PinRef,
  PlacedBreadboard,
  PlacedComponent,
  ValidationCheck,
  ValidationGroup,
  ValidationMode,
  ValidationReport,
  Wire,
} from "@/types/components";
import { buildNets, sameNet, pinKey } from "./nets";
import { getHole, holeNodeId, occupiedHoles } from "@/lib/breadboard";
import { solveDcCircuit } from "./dc";

export const ANTENNA_SPECS = ["antenna", "rx-antenna", "directional-antenna", "isotropic-antenna"];
const TRANSMITTER_SPECS = ["rf-transmitter", "lora-transmitter", "rf-generator"];
const STORAGE_SPECS = ["electrolytic", "supercapacitor", "capacitor"];
const SWITCH_SPECS = ["rf-switch", "mosfet-n", "modulator-module"];
const CONTROLLER_SPECS = ["binary-controller", "low-power-mcu"];

export const DEVICE_LABELS: Record<1 | 2 | 3, string> = {
  1: "Device 1 — RF transmitter",
  2: "Device 2 — Backscatter tag",
  3: "Device 3 — Receiver and decoder",
};

type Ref = (c: PlacedComponent | undefined, pinId: string) => PinRef | undefined;
type Checker = (label: string, ok: boolean, detail?: string, severity?: "error" | "warn") => ValidationCheck;

const num = (c: PlacedComponent | undefined, key: string, fallback: number) => {
  const value = Number(c?.props?.[key]);
  return Number.isFinite(value) ? value : fallback;
};

export function validateCircuit(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[] = [],
): ValidationReport {
  const nets = buildNets(components, wires, breadboards);
  const groups: ValidationGroup[] = [];
  const devices: DeviceValidation[] = [];

  const all = (ids: string[], device: number) =>
    components.filter((c) => ids.includes(c.specId) && c.device === device);
  const find = (ids: string[], device: number) => all(ids, device)[0];
  const ref: Ref = (c, pinId) => (c ? { componentId: c.id, pinId } : undefined);
  const netted = (r?: PinRef) => (r ? nets.has(pinKey(r)) : false);
  const linked = (a?: PinRef, b?: PinRef) => Boolean(a && b && netted(a) && netted(b) && sameNet(nets, a, b));

  const check: Checker = (label, ok, detail, severity) => ({ label, ok, detail, severity });
  const fault: Checker = (label, ok, detail) => ({
    label,
    ok,
    detail,
    fault: !ok,
  });

  const pushGroup = (title: string, checks: ValidationCheck[], device?: 1 | 2 | 3) => {
    groups.push({ title, checks });
    if (!device) return;
    const blocking = checks.filter((c) => !c.ok && c.severity !== "warn");
    const status: DeviceStatus =
      components.some((c) => c.device === device)
        ? blocking.length === 0
          ? "ready"
          : blocking.some((c) => c.fault)
            ? "error"
            : "incomplete"
        : "absent";
    devices.push({ device, label: DEVICE_LABELS[device], status, failed: blocking.length, checks });
  };

  /* ---------------- DEVICE 1 ---------------- */
  {
    const supply = find(["battery", "dc-source"], 1);
    const sw = find(["switch"], 1);
    const reg = find(["regulator"], 1);
    const tx = find(TRANSMITTER_SPECS, 1);
    const ant = find(ANTENNA_SPECS, 1);
    const gnd = find(["ground"], 1);
    const board1 = breadboards.find((b) => b.device === 1);

    const supplyReachesTx = Boolean(supply && tx && linked(ref(supply, "POS"), ref(tx, "VCC")));
    const swClosed = sw ? sw.props.closed !== false : true;
    const groundsOk = Boolean(
      gnd &&
        supply &&
        tx &&
        linked(ref(supply, "NEG"), ref(gnd, "GND")) &&
        linked(ref(tx, "GND"), ref(gnd, "GND")),
    );
    const freq = num(tx, "frequencyMHz", 0);
    const power = num(tx, "powerDbm", 0);
    const configOk = Boolean(tx && freq >= 100 && freq <= 2600 && power >= -10 && power <= 33);

    pushGroup(
      DEVICE_LABELS[1],
      [
        check("RF transmitter present", Boolean(tx), tx ? `${tx.name} on the bench.` : "Place an RF Carrier Transmitter in Device 1."),
        check(
          "Correct power supply",
          Boolean(supply) && num(supply, "voltage", 0) > 0,
          supply ? undefined : "Add a DC battery or DC voltage source assigned to Device 1.",
        ),
        check(
          "Correct ground reference",
          groundsOk,
          groundsOk ? undefined : "Tie the supply negative and the transmitter GND to the Device 1 ground symbol.",
          "error",
        ),
        check(
          "Power reaches transmitter",
          supplyReachesTx,
          supplyReachesTx ? "Supply, switch and regulator form one continuous path to VCC." : "Wire supply → switch → regulator → transmitter VCC.",
        ),
        check(
          "Transmitter enabled",
          Boolean(tx) && tx?.props.enabled !== false,
          tx?.props.enabled === false ? "Set “Transmission enabled” on the transmitter." : !sw || swClosed ? undefined : "Close the ON/OFF switch.",
        ),
        check(
          "RF output connected to antenna",
          Boolean(tx && ant && linked(ref(tx, "RF_OUT"), ref(ant, "RF"))),
          tx && ant ? undefined : "Wire RF OUT to the transmit antenna RF port.",
        ),
        check(
          "Transmitter configuration valid",
          configOk,
          configOk ? `${freq} MHz at ${power} dBm.` : "Set a carrier between 100 and 2600 MHz and a power between −10 and 33 dBm.",
        ),
        fault(
          "No supply short circuit",
          !(tx && linked(ref(tx, "VCC"), ref(tx, "GND"))),
          "VCC and GND are on one node. Remove the direct link.",
        ),
        check(
          "Device 1 board used",
          Boolean(board1),
          board1 ? `${board1.name} holds the transmitter assembly.` : "Add a breadboard for Device 1.",
          "warn",
        ),
      ],
      1,
    );
  }

  /* ---------------- DEVICE 2 ---------------- */
  {
    const ant = find(ANTENNA_SPECS, 2);
    const rfIn = find(["rf-input"], 2);
    const gnd = find(["ground"], 2);
    const diodes = all(["schottky-diode"], 2);
    const storage = all(STORAGE_SPECS, 2).sort(
      (a, b) => num(b, "capacitance", 0) - num(a, "capacitance", 0),
    )[0];
    const sw = find(SWITCH_SPECS, 2);
    const ctrl = find(CONTROLLER_SPECS, 2);
    const buf = find(["digital-control"], 2);
    const load =
      components.find(
        (c) =>
          c.device === 2 &&
          ["resistor", "pot"].includes(c.specId) &&
          Boolean(sw) &&
          (linked(ref(sw, "LOAD"), ref(c, "A")) || linked(ref(sw, "LOAD"), ref(c, "B"))),
      ) ?? all(["resistor", "pot"], 2)[0];
    const board2 = breadboards.find((b) => b.device === 2);
    const ownTransmitter = find(TRANSMITTER_SPECS, 2);

    const rfFrontEnd = Boolean(ant && rfIn && linked(ref(ant, "RF"), ref(rfIn, "IN")));
    const rectifier = diodes.find((d) => linked(ref(d, "ANODE"), ref(rfIn, "OUT")));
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
    const ctrlSupply = Boolean(ctrl && storage && linked(ref(ctrl, "VCC"), ref(storage, "POS")));
    const directAntenna = Boolean(ctrl && ant && linked(ref(ctrl, "OUT"), ref(ant, "RF")));
    const impedanceChange = Boolean(
      sw &&
        loadOk &&
        (sw.specId === "modulator-module"
          ? Math.abs(num(sw, "gamma1", 0) - num(sw, "gamma0", 0)) > 0.02
          : Math.abs(num(sw, "rHigh", 0) - num(sw, "rLow", 0)) > 1),
    );

    pushGroup(
      DEVICE_LABELS[2],
      [
        check("Receiving antenna present", Boolean(ant), ant ? undefined : "Add an RF receiving antenna assigned to Device 2."),
        check("RF input reaches rectifier", Boolean(rfFrontEnd && rectifier), rfFrontEnd ? undefined : "Wire the antenna RF port to the RF input connector."),
        check("Rectifier correctly connected", Boolean(rectifier && outputDiode), rectifier ? undefined : "Connect a Schottky diode anode to the RF input and its cathode to the storage node."),
        check("Rectified DC reaches storage", dcPath, dcPath ? undefined : "Wire the rectifier cathode to the storage capacitor positive terminal."),
        fault("Storage capacitor polarity correct", storageGrounded, "Connect the storage capacitor negative terminal to Device 2 ground."),
        check("Controller present", Boolean(ctrl), ctrl ? undefined : "Add a Binary Data Controller to Device 2."),
        check("Controller power available", ctrlSupply, ctrlSupply ? "The controller is fed from the storage rail." : "Wire controller VCC to the storage capacitor positive rail."),
        check("Controller output reaches RF switch", controlPath, controlPath ? undefined : "Wire controller OUT → digital control → switch CTRL."),
        check("RF switch connected to impedance network", Boolean(sw && antennaToSwitch && loadOk), !sw ? "Add an RF switch (or N-MOSFET)." : !antennaToSwitch ? "Wire the antenna RF port to switch ANT." : loadOk ? undefined : "Connect a resistor from switch LOAD to ground."),
        check("Impedance network changes reflection state", impedanceChange, impedanceChange ? "The two states give different reflection coefficients." : "Make the two load states differ so the reflection changes."),
        fault("Tag does not generate a carrier", !ownTransmitter, "Device 2 must reflect Device 1's carrier. It must never contain an RF transmitter."),
        check("Device 2 board used", Boolean(board2), board2 ? `${board2.name} holds the tag assembly.` : "Add a breadboard for Device 2.", "warn"),
      ],
      2,
    );
  }

  /* ---------------- DEVICE 3 ---------------- */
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
    const supply = find(["battery", "dc-source"], 3);
    const board3 = breadboards.find((b) => b.device === 3);

    const rfStage = Boolean(ant && rfIn && linked(ref(ant, "RF"), ref(rfIn, "IN")));
    const detector = Boolean(det && rfIn && linked(ref(det, "ANODE"), ref(rfIn, "OUT")));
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
    const conditioning = Boolean(cond && det && linked(ref(cond, "IN"), ref(det, "CATHODE")));
    const comparatorIn = Boolean(comp && cond && linked(ref(comp, "IN_P"), ref(cond, "OUT")));
    const comparatorOut = Boolean(comp && dec && linked(ref(comp, "OUT"), ref(dec, "IN")));
    const display = Boolean(dec && disp && linked(ref(dec, "DATA"), ref(disp, "IN")));
    const powerOk = Boolean(
      supply && comp && dec && disp && linked(ref(supply, "POS"), ref(comp, "VCC")) && linked(ref(supply, "POS"), ref(dec, "VCC")),
    );
    const groundOk = Boolean(gnd && dec && linked(ref(dec, "GND"), ref(gnd, "GND")) && linked(ref(supply, "NEG"), ref(gnd, "GND")));

    pushGroup(
      DEVICE_LABELS[3],
      [
        check("Receiving antenna present", Boolean(ant), ant ? undefined : "Add an RF receiving antenna assigned to Device 3."),
        check("RF input reaches detector", Boolean(rfStage && detector), rfStage ? undefined : "Wire the antenna RF port to the detector RF input."),
        check("Detector connected correctly", detector, detector ? undefined : "Connect a Schottky diode from the RF input output to the detector node."),
        check("RC filter connected", rcFilter, rcFilter ? undefined : "Connect a resistor and a capacitor from the detector node to ground."),
        check("Signal conditioning connected", conditioning, conditioning ? undefined : "Wire the detector node to the signal conditioning input."),
        check("Comparator connected", comparatorIn, comparatorIn ? undefined : "Wire conditioning OUT to comparator IN+."),
        check("Decoder connected", comparatorOut, comparatorOut ? undefined : "Wire comparator OUT to the binary decoder input."),
        check("Output display connected", display, display ? undefined : "Wire decoder DATA to the binary display input."),
        check("Receiver power available", powerOk, powerOk ? undefined : "Power the comparator, decoder and display from the Device 3 supply."),
        fault("Ground reference valid", groundOk, "Tie the Device 3 supply negative and the decoder GND to the Device 3 ground symbol."),
        check("Device 3 board used", Boolean(board3), board3 ? `${board3.name} holds the receiver assembly.` : "Add a breadboard for Device 3.", "warn"),
      ],
      3,
    );
  }

  /* ---------------- DEVICE ASSIGNMENT AND ISOLATION ---------------- */
  const deviceOf = (ref2: PinRef): number => {
    const board = breadboards.find((b) => b.id === ref2.componentId);
    if (board) return board.device;
    return components.find((c) => c.id === ref2.componentId)?.device ?? 0;
  };
  const crossDevice = wires.filter((w) => {
    const a = deviceOf(w.from);
    const b = deviceOf(w.to);
    return a > 0 && b > 0 && a !== b;
  });
  const unassigned = components.filter((c) => c.device === 0);
  const wrongBoard = components.filter((c) => {
    if (!c.mount) return false;
    const board = breadboards.find((b) => b.id === c.mount!.breadboardId);
    return Boolean(board && board.device > 0 && c.device > 0 && board.device !== c.device);
  });
  const mixedBoards = components.filter((c) => {
    if (!c.mount || c.device === 0) return false;
    const board = breadboards.find((b) => b.id === c.mount!.breadboardId);
    return Boolean(board && board.device === 0);
  });

  pushGroup("Device assignment", [
    fault(
      "No wired link between devices",
      crossDevice.length === 0,
      crossDevice.length === 0
        ? "Each device keeps its own wiring. The devices talk only by RF."
        : `${crossDevice.length} wire(s) link two different devices. Remove them: the link between the devices is wireless.`,
    ),
    check(
      "Every component assigned to a device",
      unassigned.length === 0,
      unassigned.length === 0
        ? undefined
        : `${unassigned.length} component(s) are not assigned to Device 1, 2 or 3 and are ignored by the RF model.`,
      "warn",
    ),
    fault(
      "Components sit on their own board",
      wrongBoard.length === 0,
      wrongBoard.length === 0
        ? undefined
        : `${wrongBoard.map((c) => c.name).join(", ")} sits on another device's board. Reassign the part or move it.`,
    ),
    check(
      "Each component board has a device",
      mixedBoards.length === 0,
      mixedBoards.length === 0 ? undefined : "A board without a device holds device parts. Assign the board in its Inspector.",
      "warn",
    ),
  ]);

  /* ---------------- SYSTEM LINK MODEL ---------------- */
  const presentDevices = ([1, 2, 3] as const).filter((device) =>
    components.some((c) => c.device === device),
  );
  const mode: ValidationMode =
    presentDevices.length === 3 ? "system" : presentDevices.length > 0 ? "device-test" : "bench";

  if (mode !== "bench") {
    const tx = find(TRANSMITTER_SPECS, 1);
    const ant1 = find(ANTENNA_SPECS, 1);
    const ant2 = find(ANTENNA_SPECS, 2);
    const ant3 = find(ANTENNA_SPECS, 3);
    const sw = find(SWITCH_SPECS, 2);
    const dec = find(["binary-decoder"], 3);
    const comp = find(["comparator"], 3);
    const harvester = Boolean(find(["rf-input"], 2));

    // In an isolated device test the wireless link is not expected, so these
    // checks explain the missing path without blocking the test.
    const linkSeverity: "warn" | undefined = mode === "system" ? undefined : "warn";

    const systemChecks: ValidationCheck[] = [
      check(
        "Device 1, 2 and 3 are all present",
        presentDevices.length === 3,
        presentDevices.length === 3
          ? undefined
          : `Only Device ${presentDevices.join(", ").replace(/,/g, ", ")} present. This is an isolated device test, not the complete communication system.`,
        presentDevices.length === 3 ? undefined : "warn",
      ),
      check(
        "RF carrier path exists",
        Boolean(tx && ant1 && ant2),
        tx && ant1 && ant2 ? "Transmit antenna → tag antenna." : "Device 1 needs a transmitter and an antenna; Device 2 needs a receiving antenna.",
        linkSeverity,
      ),
      check(
        "Reflected path exists",
        Boolean(ant2 && sw && ant3),
        ant2 && sw && ant3 ? "Tag antenna → receiver antenna." : "Device 2 needs an antenna and an RF switch; Device 3 needs a receiving antenna.",
        linkSeverity,
      ),
      check(
        "Receiver chain available",
        Boolean(comp && dec),
        comp && dec ? undefined : "Device 3 needs a comparator and a decoder before it can decode.",
        linkSeverity,
      ),
      check(
        "Harvesting model available",
        harvester,
        harvester ? undefined : "Device 2 needs an RF input for the harvesting model.",
        "warn",
      ),
    ];
    pushGroup("System link", systemChecks);
  }

  /* ---------------- BREADBOARD SUPPORT ---------------- */
  const breadboardGroup = validateBreadboard(
    components,
    wires,
    breadboards,
    nets,
    check,
    mode === "bench",
  );
  if (breadboardGroup) groups.push(breadboardGroup.group);

  /* ---------------- BENCH DC CIRCUIT ---------------- */
  const benchCircuit = mode === "bench" && components.length > 0;
  let benchGroup: ValidationGroup | null = null;
  if (benchCircuit) {
    const dc = solveDcCircuit(components, wires, breadboards);
    const hasSupply = components.some((c) =>
      ["battery", "dc-source", "esp32", "arduino", "logic-input"].includes(c.specId),
    );
    const hasReturn = components.some((c) => c.specId === "ground");
    const loop = dc.solved && dc.sourceCurrentMa > 0.01;
    const blocksDc = components.some((c) =>
      ["capacitor", "electrolytic", "supercapacitor"].includes(c.specId),
    );
    const shorted = dc.supplyCurrentMa > 1500 || dc.shortCircuits.length > 0;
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

  /* ---------------- READINESS ---------------- */
  const blockingOf = (group: ValidationGroup) =>
    group.checks.filter((c) => !c.ok && c.severity !== "warn");

  // Only a device that is on the bench can block a run; an absent device is
  // reported as "not present" and does not fill the problem list.
  const deviceProblems = devices
    .filter((d) => d.status !== "absent")
    .flatMap((d) => d.checks.filter((c) => !c.ok && c.severity !== "warn"));
  const assignmentProblems = blockingOf(groups.find((g) => g.title === "Device assignment")!);
  const systemProblems = groups.find((g) => g.title === "System link")
    ? blockingOf(groups.find((g) => g.title === "System link")!)
    : [];
  const breadboardProblems = breadboardGroup && mode === "bench" ? blockingOf(breadboardGroup.group) : [];
  const benchProblems = benchGroup ? blockingOf(benchGroup) : [];

  const present = devices.filter((d) => d.status !== "absent");
  const allPresentReady = present.length > 0 && present.every((d) => d.status === "ready");

  let ready: boolean;
  let globalStatus: string;
  let summary: string;

  if (mode === "bench") {
    const benchReady = benchGroup
      ? blockingOf(benchGroup).length === 0
      : breadboardGroup
        ? blockingOf(breadboardGroup.group).length === 0
        : false;
    ready = benchReady && components.length > 0;
    globalStatus = components.length === 0 ? "EMPTY BENCH" : ready ? "READY" : "INCOMPLETE";
    summary =
      components.length === 0
        ? "No circuit on the bench."
        : ready
          ? "The bench circuit passes every check."
          : "The bench circuit has blocking problems.";
  } else {
    ready = allPresentReady && assignmentProblems.length === 0;
    if (mode === "system") {
      globalStatus = ready ? "SYSTEM READY" : "SYSTEM INCOMPLETE";
      summary = ready
        ? "All three devices pass their mandatory checks. The wireless link can run."
        : `Run stays disabled until all three devices pass. ${present.filter((d) => d.status !== "ready").map((d) => `Device ${d.device}: ${d.status}`).join(", ")}.`;
    } else {
      const names = present.map((d) => `Device ${d.device}`).join(", ");
      globalStatus = ready ? "DEVICE TEST READY" : "DEVICE INCOMPLETE";
      summary = ready
        ? `Isolated device test for ${names}. The complete three-device system is not assembled, so no wireless link is modelled.`
        : `${names} must pass before this device test can run.`;
    }
    if (assignmentProblems.length > 0) {
      ready = false;
      globalStatus = mode === "system" ? "SYSTEM ERROR" : "DEVICE ERROR";
    }
  }

  const problems = [
    ...deviceProblems,
    ...assignmentProblems,
    ...systemProblems,
    ...breadboardProblems,
    ...benchProblems,
  ].map((c) => c.detail ?? c.label);

  return {
    groups,
    ready,
    problems,
    devices,
    mode,
    globalStatus,
    summary,
  };
}

function validateBreadboard(
  components: PlacedComponent[],
  wires: Wire[],
  breadboards: PlacedBreadboard[],
  nets: ReturnType<typeof buildNets>,
  check: Checker,
  strict: boolean,
): { group: ValidationGroup } | null {
  if (breadboards.length === 0) return null;

  const severity: "warn" | undefined = strict ? undefined : "warn";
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

  const shorted = mounted.filter((component) => {
    const board = breadboards.find((b) => b.id === component.mount!.breadboardId);
    if (!board) return false;
    const nodes = Object.values(component.mount!.holes).map((holeId) => {
      const hole = getHole(holeId);
      return hole ? holeNodeId(hole, board) : holeId;
    });
    return new Set(nodes).size < nodes.length;
  });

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
      `${breadboards.length} independent board(s), ${holes} hole(s) with a lead inserted. Each board has its own nodes: holes with the same label on two boards are not connected.`,
    ),
    check(
      "Power source present",
      supplies.length > 0,
      supplies.length > 0 ? `${supplies.length} supply on the bench.` : "Add a DC battery or source and connect it to the rails.",
      severity,
    ),
    check(
      "Ground reference present",
      grounds.length > 0,
      grounds.length > 0 ? undefined : "Add a ground symbol and wire the negative rail to it.",
      severity,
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
      severity,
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
