import type { PlacedBreadboard, PlacedComponent, SimSettings, Wire } from "@/types/components";
import { reflectionCoefficient } from "@/lib/calculations/rf";
import { ANTENNA_SPECS, validateCircuit } from "./validation";
import { buildNets, sameNet } from "./nets";

export interface Plant {
  freqHz: number;
  txPowerDbm: number;
  txEnabled: boolean;
  txSourceName: string;
  advancedMode: boolean;
  gains: { tx: number; tag: number; rx: number };
  distances: { d12: number; d23: number; d13: number };
  obstacleLossDb: number;
  gamma0: number;
  gamma1: number;
  harvester: {
    present: boolean;
    maxEfficiency: number;
    thresholdDbm: number;
    capacitanceF: number;
    maxVoltage: number;
    storageInitialV: number;
    minOperatingV: number;
    controllerCurrentUa: number;
    switchingEnergyPj: number;
    leakageUa: number;
    /** An external supply wired across the storage rail, 0 when there is none. */
    externalSupplyV: number;
  };
  receiver: {
    present: boolean;
    thresholdDbm: number;
    noiseFigureDb: number;
    bandwidthHz: number;
    directRejectionDb: number;
    slicingMarginDb: number;
  };
  bits: string;
  bitRateBps: number;
  repeat: boolean;
  mode: "lowpower" | "harvesting";
  ready: boolean;
  issues: string[];
}

const TRANSMITTERS = ["rf-transmitter", "lora-transmitter", "rf-generator"];

function num(c: PlacedComponent | undefined, key: string, fallback: number): number {
  const v = c?.props?.[key];
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pick<T extends PlacedComponent>(list: T[], ids: string[]): T | undefined {
  return list.find((c) => ids.includes(c.specId));
}

/** One workbench unit represents 0.35 m, so the 28-unit bench is a ~10 m lab. */
export const METERS_PER_UNIT = 0.35;

function distance(a: PlacedComponent | undefined, b: PlacedComponent | undefined, fallback: number): number {
  if (!a || !b) return fallback;
  const [ax, , az] = a.position;
  const [bx, , bz] = b.position;
  return Math.max(0.25, Math.hypot(ax - bx, az - bz) * METERS_PER_UNIT);
}

function centroid(list: PlacedComponent[], fallback: [number, number, number]): [number, number, number] {
  if (!list.length) return fallback;
  const x = list.reduce((s, c) => s + c.position[0], 0) / list.length;
  const z = list.reduce((s, c) => s + c.position[2], 0) / list.length;
  return [x, 0, z];
}

export function derivePlant(
  components: PlacedComponent[],
  wires: Wire[],
  settings: SimSettings,
  breadboards: PlacedBreadboard[] = [],
): Plant {
  const issues: string[] = [];
  const report = validateCircuit(components, wires, breadboards);
  // The RF model reads the real netlist, so a part only takes part when a wire
  // or a breadboard hole really reaches it.
  const nets = buildNets(components, wires, breadboards);
  const linked = (
    a: PlacedComponent | undefined,
    pinA: string,
    b: PlacedComponent | undefined,
    pinB: string,
  ) =>
    Boolean(
      a &&
        b &&
        sameNet(nets, { componentId: a.id, pinId: pinA }, { componentId: b.id, pinId: pinB }),
    );

  const antennas = components.filter((c) => ANTENNA_SPECS.includes(c.specId));
  const ant = (device: number) => antennas.find((c) => c.device === device);
  const pos = (device: number) =>
    ant(device)?.position ?? centroid(components.filter((c) => c.device === device), [0, 0, 0]);

  const tx =
    components.find((c) => TRANSMITTERS.includes(c.specId) && c.device === 1) ??
    pick(components, TRANSMITTERS);

  const freqMHz = tx ? num(tx, "frequencyMHz", settings.frequencyMHz) : settings.frequencyMHz;
  const powerDbm = tx ? num(tx, "powerDbm", settings.txPowerDbm) : settings.txPowerDbm;

  // A transmitter radiates only when it is enabled, its supply really reaches
  // VCC, its ground is connected and the antenna sits on RF OUT.
  const supply1 = components.find(
    (c) => c.device === 1 && ["battery", "dc-source"].includes(c.specId),
  );
  const ground1 = components.find((c) => c.device === 1 && c.specId === "ground");
  const txPowered = Boolean(
    tx &&
      supply1 &&
      num(supply1, "voltage", 0) > 0 &&
      linked(supply1, "POS", tx, "VCC") &&
      ground1 &&
      linked(tx, "GND", ground1, "GND"),
  );
  const txAntenna = Boolean(ant(1) && linked(tx, "RF_OUT", ant(1), "RF"));
  const txEnabled = Boolean(tx && tx.props.enabled !== false && txPowered && txAntenna);
  if (tx && !txPowered) {
    issues.push("Device 1 does not power the transmitter: check the supply, switch, regulator and ground.");
  }
  if (tx && !txAntenna) {
    issues.push("The transmit antenna is not connected to RF OUT, so no carrier leaves Device 1.");
  }
  const advancedMode = tx?.props.mode === "lora" || tx?.specId === "lora-transmitter";
  if (advancedMode) {
    issues.push("LoRa backscatter mode is experimental; the decoder still uses the OOK model.");
  }

  const gain = (c: PlacedComponent | undefined, fallback: number) => (c ? num(c, "gainDbi", fallback) : fallback);
  const p1 = pos(1);
  const p2 = pos(2);
  const p3 = pos(3);
  const d = (a: [number, number, number], b: [number, number, number]) =>
    Math.max(0.25, Math.hypot(a[0] - b[0], a[2] - b[2]) * METERS_PER_UNIT);

  const d12 = distance(ant(1), ant(2), 1.6);
  const d23 = distance(ant(2), ant(3), 2.2);
  const d13 = distance(ant(1), ant(3), d(p1, p3));

  const sw = components.find((c) => c.specId === "rf-switch" && c.device === 2);
  const mod = components.find((c) => c.specId === "modulator-module" && c.device === 2);
  const mosfet = components.find((c) => c.specId === "mosfet-n" && c.device === 2);
  // State 0 is the load that is really wired to the switch LOAD terminal.
  const wiredLoad = components.find(
    (c) =>
      c.device === 2 &&
      ["resistor", "pot"].includes(c.specId) &&
      (linked(sw, "LOAD", c, "A") || linked(sw, "LOAD", c, "B")),
  );

  let gamma0 = 0;
  let gamma1 = 0;
  if (sw) {
    gamma0 = reflectionCoefficient(wiredLoad ? num(wiredLoad, "resistance", 10) : num(sw, "rLow", 10));
    gamma1 = reflectionCoefficient(num(sw, "rHigh", 200));
  } else if (mod) {
    gamma0 = num(mod, "gamma0", 0.2);
    gamma1 = num(mod, "gamma1", 0.75);
  } else if (mosfet) {
    gamma0 = reflectionCoefficient(num(mosfet, "rdsOn", 2.5));
    gamma1 = 0.95;
  } else {
    issues.push("No backscatter switch in Device 2 — the tag cannot modulate the carrier.");
  }
  if (sw && Math.abs(gamma1 - gamma0) < 0.02) {
    issues.push("Both impedance states produce nearly the same reflection. Increase the difference between the two loads.");
  }

  const storageList = components.filter(
    (c) => c.device === 2 && ["electrolytic", "supercapacitor", "capacitor"].includes(c.specId),
  );
  const storage = storageList.sort(
    (a, b) => num(b, "capacitance", 0) - num(a, "capacitance", 0),
  )[0];
  const controller = components.find(
    (c) => c.device === 2 && ["binary-controller", "low-power-mcu"].includes(c.specId),
  );

  // External low-power mode: a battery or bench supply tied to the storage rail
  // and the tag ground holds the rail up, like a real assist supply.
  const gnd2 = components.find((c) => c.specId === "ground" && c.device === 2);
  const externalSupply = components.find(
    (c) =>
      c.device === 2 &&
      ["battery", "dc-source"].includes(c.specId) &&
      linked(c, "POS", storage, "POS") &&
      linked(c, "NEG", gnd2, "GND"),
  );
  const externalSupplyV = externalSupply ? Math.max(0, num(externalSupply, "voltage", 0)) : 0;

  const capacitanceF = storage ? num(storage, "capacitance", 1e-4) : 1e-4;
  const maxVoltage = storage ? num(storage, "voltageRating", 5.5) : 5.5;
  const leakageUa = storage ? num(storage, "leakageUa", 0.5) : 0;
  const controllerCurrentUa = controller ? num(controller, "activeCurrentUa", 3) : 0;
  const minOperatingV = controller ? num(controller, "minVoltage", 1.8) : 1.8;

  const comparator = components.find((c) => c.specId === "comparator" && c.device === 3);
  const slicingMarginDb = comparator
    ? Math.min(12, Math.max(-6, 20 * Math.log10(Math.max(num(comparator, "thresholdMv", 20), 1) / 20)))
    : 0;

  const bitsRaw = controller ? String(controller.props.sequence ?? settings.bitSequence) : settings.bitSequence;
  const bits = bitsRaw.replace(/[^01]/g, "") || "10110010";
  const bitRateBps = Math.max(0.5, controller ? num(controller, "bitRateBps", settings.bitRateBps) : settings.bitRateBps);
  const repeat = controller ? controller.props.repeat !== false : settings.repeat;

  // Harvesting needs the whole chain: RF input -> diode -> storage -> ground.
  const rfIn2 = components.find((c) => c.specId === "rf-input" && c.device === 2);
  const inputDiode = components.find(
    (c) => c.specId === "schottky-diode" && c.device === 2 && linked(c, "ANODE", rfIn2, "OUT"),
  );
  const rectifiedDiode = components.find(
    (c) => c.specId === "schottky-diode" && c.device === 2 && linked(c, "CATHODE", storage, "POS"),
  );
  const harvesterPresent = Boolean(
    inputDiode && rectifiedDiode && storage && linked(storage, "NEG", gnd2, "GND"),
  );
  if (!harvesterPresent && components.some((c) => c.device === 2)) {
    issues.push("Energy harvesting path is incomplete: connect the RF input, a Schottky diode and the storage capacitor to ground.");
  }

  // The receiver only sees a signal when its detector and comparator are wired.
  const rfIn3 = components.find((c) => c.specId === "rf-input" && c.device === 3);
  const detDiode = components.find(
    (c) => c.specId === "schottky-diode" && c.device === 3 && linked(c, "ANODE", rfIn3, "OUT"),
  );
  const cond3 = components.find((c) => c.specId === "signal-conditioning" && c.device === 3);
  const dec3 = components.find((c) => c.specId === "binary-decoder" && c.device === 3);
  const receiverPresent = Boolean(
    comparator &&
      detDiode &&
      cond3 &&
      linked(cond3, "IN", detDiode, "CATHODE") &&
      linked(comparator, "IN_P", cond3, "OUT") &&
      linked(comparator, "OUT", dec3, "IN"),
  );
  if (components.some((c) => c.device === 3) && !receiverPresent) {
    issues.push("Receiver chain is incomplete: detector, conditioning, comparator and decoder must be wired in order.");
  }

  if (!tx) issues.push("No RF source found. Device 1 needs an RF carrier transmitter.");
  if (tx && tx.props.enabled === false) issues.push("The transmitter is disabled in its properties.");
  if (settings.obstacleEnabled) {
    issues.push(`Obstacle model active: ${settings.obstacleAttenuationDb} dB additional loss on every path.`);
  }

  return {
    freqHz: Math.max(1, freqMHz) * 1e6,
    txPowerDbm: powerDbm,
    txEnabled,
    txSourceName: tx?.name ?? "—",
    advancedMode,
    gains: { tx: gain(ant(1), 2), tag: gain(ant(2), 1.5), rx: gain(ant(3), 2) },
    distances: { d12, d23, d13 },
    obstacleLossDb: settings.obstacleEnabled ? settings.obstacleAttenuationDb : 0,
    gamma0,
    gamma1,
    harvester: {
      present: harvesterPresent,
      maxEfficiency: settings.harvesterEfficiency,
      thresholdDbm: settings.harvesterThresholdDbm,
      capacitanceF,
      maxVoltage,
      storageInitialV: Math.min(maxVoltage, Math.max(0, settings.storageInitialVoltage)),
      minOperatingV,
      controllerCurrentUa,
      switchingEnergyPj: sw ? num(sw, "switchingEnergyPj", 12) : mod ? num(mod, "switchingEnergyPj", 15) : 10,
      leakageUa,
      externalSupplyV,
    },
    receiver: {
      present: receiverPresent,
      thresholdDbm: settings.thresholdDbm,
      noiseFigureDb: settings.noiseFigureDb,
      bandwidthHz: settings.bandwidthHz,
      directRejectionDb: settings.directRejectionDb,
      slicingMarginDb,
    },
    bits,
    bitRateBps,
    repeat,
    mode: settings.device2Mode,
    ready: report.ready && Boolean(tx),
    issues,
  };
}

export const DEFAULT_SETTINGS: SimSettings = {
  frequencyMHz: 915,
  txPowerDbm: 20,
  bitSequence: "10110010",
  bitRateBps: 10,
  repeat: true,
  speed: 1,
  device2Mode: "lowpower",
  noiseFigureDb: 6,
  bandwidthHz: 10000,
  thresholdDbm: -85,
  directRejectionDb: 55,
  reflectionContrastDb: 3,
  harvesterEfficiency: 0.35,
  harvesterThresholdDbm: -20,
  storageInitialVoltage: 2.4,
  obstacleEnabled: false,
  obstacleAttenuationDb: 6,
};
