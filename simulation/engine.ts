import {
  dbmToW,
  receivedPowerDbm,
  reflectionDb,
  thermalNoiseDbm,
  wToDbm,
} from "@/lib/calculations/rf";
import { capacitorEnergy, rectifierEfficiency, stepCapacitor } from "@/lib/calculations/energy";
import type { SimStatus } from "@/types/components";
import type { Plant } from "./plant";

export interface SimFrame {
  sent: string;
  received: string;
  errors: number;
  t: number;
}

export interface SimSample {
  t: number;
  bit: number;
  incidentDbm: number;
  directDbm: number;
  reflectedDbm: number;
  storageV: number;
  harvestedUw: number;
  consumedUw: number;
  snrDb: number;
}

export interface SimEvent {
  level: "info" | "success" | "warn" | "error";
  message: string;
  t: number;
}

/**
 * Receiver state machine. The receiver only leaves a waiting state when the
 * carrier really exists at the tag and the reflected signal is usable.
 */
export type RxState =
  | "INITIALISING"
  | "WAITING_FOR_CARRIER"
  | "CARRIER_DETECTED"
  | "RECEIVING_MODULATED_SIGNAL"
  | "SIGNAL_CONDITIONING"
  | "DECODING"
  | "DATA_RECEIVED"
  | "SIGNAL_LOST"
  | "DECODING_ERROR";

export interface SimState {
  status: SimStatus;
  rxState: RxState;
  /** Simulation time when rxState last changed. */
  rxSince: number;
  /** True when Device 1 sends a carrier that really reaches the tag. */
  carrierPresent: boolean;
  /** True when the tag can change its load with harvested or stored energy. */
  modulating: boolean;
  time: number;
  bitIndex: number;
  bitAccumulator: number;
  currentBit: string;
  gamma: number;
  impedanceState: 0 | 1;
  storageV: number;
  storageEnergyJ: number;
  harvestedW: number;
  consumedW: number;
  transmitted: string;
  received: string;
  errorBits: number;
  totalBits: number;
  frames: SimFrame[];
  snrDb: number;
  incidentDbm: number;
  reflectedDbm: number;
  directDbm: number;
  signalDbm: number;
  tagActive: boolean;
  rng: number;
  samples: SimSample[];
  event?: SimEvent;
}

export interface LinkBudget {
  incidentDbm: number;
  directDbm: number;
  reflected0Dbm: number;
  reflected1Dbm: number;
  signalDbm: number;
  noiseDbm: number;
  snrDb: number;
  thresholdDbm: number;
}

export const SILENT_DBM = -200;
const SUPPLY_RAIL_V = 3.0;

export function linkBudget(plant: Plant): LinkBudget {
  const txOn = plant.txEnabled;
  const p = txOn ? plant.txPowerDbm : SILENT_DBM;

  const incidentDbm = receivedPowerDbm(
    p,
    plant.gains.tx,
    plant.gains.tag,
    plant.freqHz,
    plant.distances.d12,
    plant.obstacleLossDb,
  );
  const directDbm = receivedPowerDbm(
    p,
    plant.gains.tx,
    plant.gains.rx,
    plant.freqHz,
    plant.distances.d13,
    plant.obstacleLossDb,
  );

  const refl = (gamma: number) =>
    receivedPowerDbm(
      incidentDbm + reflectionDb(gamma),
      plant.gains.tag,
      plant.gains.rx,
      plant.freqHz,
      plant.distances.d23,
      plant.obstacleLossDb,
    );

  const reflected0Dbm = refl(plant.gamma0);
  const reflected1Dbm = refl(plant.gamma1);
  const signalW = Math.abs(dbmToW(reflected1Dbm) - dbmToW(reflected0Dbm));

  const noiseDbm = thermalNoiseDbm(plant.receiver.bandwidthHz, plant.receiver.noiseFigureDb);
  const residualDbm = directDbm - plant.receiver.directRejectionDb;
  const totalNoiseDbm = wToDbm(dbmToW(noiseDbm) + dbmToW(residualDbm));
  const signalDbm = signalW > 0 ? wToDbm(signalW) : SILENT_DBM;

  return {
    incidentDbm,
    directDbm,
    reflected0Dbm,
    reflected1Dbm,
    signalDbm,
    noiseDbm: totalNoiseDbm,
    snrDb: signalDbm - totalNoiseDbm,
    thresholdDbm: plant.receiver.thresholdDbm + plant.receiver.slicingMarginDb,
  };
}

export function createSimState(plant: Plant): SimState {
  const initial = plant.mode === "harvesting" ? plant.harvester.storageInitialV : SUPPLY_RAIL_V;
  return {
    status: "idle",
    time: 0,
    bitIndex: 0,
    bitAccumulator: 0,
    currentBit: plant.bits[0] ?? "0",
    gamma: plant.gamma0,
    impedanceState: 0,
    storageV: initial,
    storageEnergyJ: capacitorEnergy(plant.harvester.capacitanceF, initial),
    harvestedW: 0,
    consumedW: 0,
    transmitted: plant.bits,
    received: "",
    errorBits: 0,
    totalBits: 0,
    frames: [],
    snrDb: linkBudget(plant).snrDb,
    incidentDbm: linkBudget(plant).incidentDbm,
    reflectedDbm: linkBudget(plant).reflected0Dbm,
    directDbm: linkBudget(plant).directDbm,
    signalDbm: linkBudget(plant).signalDbm,
    tagActive: plant.mode === "lowpower",
    rxState: "INITIALISING",
    rxSince: 0,
    carrierPresent: false,
    modulating: false,
    rng: 0x9e3779b9,
    samples: [],
  };
}

/** A carrier is present only when Device 1 is enabled and its level is real. */
export function carrierIsPresent(plant: Plant): boolean {
  if (!plant.txEnabled) return false;
  return linkBudget(plant).incidentDbm > SILENT_DBM + 1;
}

function nextRandom(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return [value, t | 0];
}

export function stepSimulation(
  state: SimState,
  plant: Plant,
  dtSec: number,
  options: { force?: boolean } = {},
): SimState {
  if (state.status !== "running" && !options.force) return state;

  const budget = linkBudget(plant);
  const dt = Math.min(dtSec, 0.25);
  // No carrier means no incident RF power at the tag, so nothing is harvested.
  const carrierPresent = carrierIsPresent(plant);

  // ---- energy balance ----
  const efficiency =
    carrierPresent && plant.harvester.present
      ? rectifierEfficiency(budget.incidentDbm, plant.harvester.thresholdDbm, plant.harvester.maxEfficiency)
      : 0;
  const harvestedW = carrierPresent ? dbmToW(budget.incidentDbm) * efficiency : 0;

  const harvesting = plant.mode === "harvesting";
  // A wired assist supply holds the rail, so harvested energy is not the only source.
  const assistedRailV =
    plant.harvester.externalSupplyV > 0
      ? Math.min(plant.harvester.externalSupplyV, plant.harvester.maxVoltage)
      : 0;
  const tagActive = harvesting
    ? Math.max(state.storageV, assistedRailV) >= plant.harvester.minOperatingV
    : true;

  const v = Math.max(0.1, state.storageV);
  const controllerW = tagActive ? plant.harvester.controllerCurrentUa * 1e-6 * v : 0;
  const switchingW = tagActive ? (plant.bitRateBps * plant.harvester.switchingEnergyPj) / 1e12 : 0;
  const leakageW = plant.harvester.leakageUa * 1e-6 * v;
  const consumedW = controllerW + switchingW + leakageW;

  let storageV = state.storageV;
  let storageEnergyJ = state.storageEnergyJ;
  if (harvesting) {
    const stepped = stepCapacitor(
      { voltage: state.storageV, capacitance: plant.harvester.capacitanceF, maxVoltage: plant.harvester.maxVoltage },
      harvestedW - consumedW,
      dt,
    );
    storageV = assistedRailV > 0 ? Math.max(stepped.voltage, assistedRailV) : stepped.voltage;
    storageEnergyJ = capacitorEnergy(plant.harvester.capacitanceF, storageV);
  } else {
    storageV = SUPPLY_RAIL_V;
    storageEnergyJ = capacitorEnergy(plant.harvester.capacitanceF, storageV);
  }

  // ---- bit stream, modulation and detection ----
  let bitIndex = state.bitIndex;
  let accumulator = state.bitAccumulator + plant.bitRateBps * dt;
  let received = state.received;
  let totalBits = state.totalBits;
  let errorBits = state.errorBits;
  let frames = state.frames;
  let rng = state.rng;
  let status = state.status;
  let currentBit = state.currentBit;
  let event = state.event;

  const snrLinear = Math.pow(10, budget.snrDb / 10);
  const modulating = tagActive && carrierPresent;
  // A bit can only be decoded from a real reflected signal. There is no
  // fallback that invents bits: no signal means no data.
  const signalUsable =
    carrierPresent &&
    modulating &&
    plant.receiver.present &&
    budget.signalDbm > budget.thresholdDbm &&
    budget.snrDb > 0;

  let rxState = state.rxState;
  let rxSince = state.rxSince;
  const setRx = (next: RxState) => {
    if (next === rxState) return;
    rxState = next;
    rxSince = state.time + dt;
  };
  const receivingStates: RxState[] = [
    "CARRIER_DETECTED",
    "RECEIVING_MODULATED_SIGNAL",
    "SIGNAL_CONDITIONING",
    "DECODING",
    "DATA_RECEIVED",
    "DECODING_ERROR",
  ];

  let iterations = 0;
  if (!carrierPresent) {
    // No carrier: the tag harvests nothing and the receiver has nothing to
    // decode. Any half-received frame is discarded.
    accumulator = 0;
    received = "";
    if (receivingStates.includes(rxState)) setRx("SIGNAL_LOST");
    else if (rxState === "SIGNAL_LOST" && state.time + dt - rxSince > 30) setRx("WAITING_FOR_CARRIER");
    else if (rxState === "INITIALISING") setRx("WAITING_FOR_CARRIER");
  } else if (!modulating) {
    // Carrier at the tag, but the tag cannot switch its load.
    accumulator = 0;
    received = "";
    setRx("CARRIER_DETECTED");
  } else if (!plant.receiver.present) {
    // The receiver chain is not wired, so there is no detector output to decode.
    accumulator = 0;
    received = "";
    setRx("INITIALISING");
  } else if (!signalUsable) {
    // Signal present but below the detector threshold: no reliable bits.
    accumulator = 0;
    received = "";
    setRx(budget.signalDbm > budget.thresholdDbm ? "SIGNAL_CONDITIONING" : "DECODING_ERROR");
  } else {
    while (accumulator >= 1 && iterations < 400) {
      iterations += 1;
      accumulator -= 1;

      const sent = plant.bits[bitIndex % plant.bits.length];
      const [roll, nextSeed] = nextRandom(rng);
      rng = nextSeed;

      const ber = Math.min(0.5, 0.5 * Math.exp(-Math.max(snrLinear, 0) / 2));
      const got = roll < ber ? (sent === "1" ? "0" : "1") : sent;

      received += got;
      totalBits += 1;
      if (got !== sent) errorBits += 1;
      bitIndex += 1;

      if (bitIndex >= plant.bits.length) {
        const frameErrors = received.split("").reduce((acc, b, i) => acc + (b !== plant.bits[i] ? 1 : 0), 0);
        frames = [
          { sent: plant.bits, received, errors: frameErrors, t: state.time + dt },
          ...frames,
        ].slice(0, 8);
        event = {
          level: frameErrors === 0 ? "success" : "warn",
          message:
            frameErrors === 0
              ? `Frame decoded without errors: ${received}`
              : `Frame decoded with ${frameErrors} bit error(s): ${received}`,
          t: state.time + dt,
        };
        setRx(frameErrors === 0 ? "DATA_RECEIVED" : "DECODING_ERROR");
        if (!plant.repeat) {
          status = "complete";
          received = "";
          break;
        }
        bitIndex = 0;
        received = "";
      } else {
        setRx(received.length === 1 ? "RECEIVING_MODULATED_SIGNAL" : "DECODING");
      }
      currentBit = sent;
    }
  }

  if (rxState === "SIGNAL_LOST" && state.rxState !== "SIGNAL_LOST") {
    event = {
      level: "warn",
      message: "Signal lost — the carrier stopped, so decoding stopped.",
      t: state.time + dt,
    };
  }

  const nextBit = plant.bits[bitIndex % plant.bits.length] ?? "0";
  const displayedBit = status === "complete" ? currentBit : nextBit;
  const gamma = displayedBit === "1" ? plant.gamma1 : plant.gamma0;
  const reflectedDbm = displayedBit === "1" ? budget.reflected1Dbm : budget.reflected0Dbm;

  if (harvesting && !tagActive && state.event?.message !== "Insufficient harvested energy — tag is browned out.") {
    event = {
      level: "warn",
      message: "Insufficient harvested energy — tag is browned out.",
      t: state.time + dt,
    };
  }

  const sample: SimSample = {
    t: state.time + dt,
    bit: displayedBit === "1" ? 1 : 0,
    incidentDbm: budget.incidentDbm,
    directDbm: budget.directDbm,
    reflectedDbm,
    storageV,
    harvestedUw: harvestedW * 1e6,
    consumedUw: consumedW * 1e6,
    snrDb: budget.snrDb,
  };
  const samples = [...state.samples, sample].slice(-480);

  return {
    ...state,
    status,
    rxState,
    rxSince,
    carrierPresent,
    modulating,
    time: state.time + dt,
    bitIndex,
    bitAccumulator: accumulator,
    currentBit: displayedBit,
    gamma,
    impedanceState: displayedBit === "1" ? 1 : 0,
    storageV,
    storageEnergyJ,
    harvestedW,
    consumedW,
    received,
    errorBits,
    totalBits,
    frames,
    snrDb: budget.snrDb,
    incidentDbm: budget.incidentDbm,
    reflectedDbm,
    directDbm: budget.directDbm,
    signalDbm: budget.signalDbm,
    tagActive: tagActive && carrierPresent,
    rng,
    samples,
    event,
  };
}

export interface RxStatus {
  state: RxState;
  label: string;
  detail: string;
  tone: "ok" | "warn" | "err" | "muted";
}

/** Plain-language receiver state for the panels. It reads the simulation, not a fixed string. */
export function rxStatus(state: SimState, plant: Plant): RxStatus {
  const base = { state: state.rxState };
  if (!plant.receiver.present) {
    return { ...base, label: "RECEIVER WAITING", detail: "The receiver chain in Device 3 is not complete.", tone: "warn" };
  }
  // Loss of an established link keeps its own state before it falls back to
  // the idle "no carrier" state, so the operator can see what happened.
  if (state.rxState === "SIGNAL_LOST") {
    return { ...base, label: "SIGNAL LOST", detail: "The carrier disappeared. The partial frame was discarded.", tone: "err" };
  }
  if (!plant.txEnabled) {
    return { ...base, label: "NO CARRIER", detail: "Device 1 is disabled or has no RF transmitter.", tone: "warn" };
  }
  switch (state.rxState) {
    case "INITIALISING":
      return { ...base, label: "RECEIVER WAITING", detail: "Initialising the detector and the decoder.", tone: "muted" };
    case "WAITING_FOR_CARRIER":
      return { ...base, label: "WAITING FOR RF", detail: "No incident carrier reaches the tag.", tone: "warn" };
    case "CARRIER_DETECTED":
      return plant.mode === "harvesting" && !state.tagActive
        ? { ...base, label: "INSUFFICIENT HARVESTED ENERGY", detail: "The storage voltage is below the controller threshold, so the tag cannot modulate.", tone: "err" }
        : { ...base, label: "TAG INACTIVE", detail: "Carrier received, but the tag does not change its load.", tone: "err" };
    case "RECEIVING_MODULATED_SIGNAL":
      return { ...base, label: "CARRIER DETECTED — RECEIVING", detail: "The reflected modulation is above the detector threshold.", tone: "ok" };
    case "SIGNAL_CONDITIONING":
      return { ...base, label: "SIGNAL CONDITIONING", detail: "The signal is present but too weak to separate the two reflection states.", tone: "warn" };
    case "DECODING":
      return { ...base, label: "DECODING", detail: "Collecting the frame from the reflected signal.", tone: "ok" };
    case "DATA_RECEIVED":
      return { ...base, label: "DATA RECEIVED", detail: "The last frame decoded without error.", tone: "ok" };
    case "DECODING_ERROR":
      return { ...base, label: "DECODING ERROR", detail: "Bits were received, but the frame contains errors.", tone: "err" };
    default:
      return { ...base, label: "WAITING FOR RF", detail: "No usable signal.", tone: "muted" };
  }
}

export function stepOneBit(state: SimState, plant: Plant): SimState {
  const dt = 1 / Math.max(plant.bitRateBps, 1);
  const running = { ...state, status: "running" as SimStatus };
  const stepped = stepSimulation(running, plant, dt, { force: true });
  return { ...stepped, status: "paused" };
}
