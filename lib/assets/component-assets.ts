import { getSpec, COMPONENT_SPECS } from "@/lib/component-registry";
import type { ComponentSpec } from "@/types/components";

/**
 * Component asset manager.
 *
 * One record per component identity. The 3D model, the electrical definition and
 * the purchasing data all hang off the same spec id, so a resistor's visual
 * model, its two terminals and its resistance field cannot drift apart.
 *
 * The record also carries the place a GLB/GLTF file would live. A model file is
 * used when it is present in `public/models`; otherwise the procedural model in
 * `components/workbench/models` draws that component. Nothing here claims an
 * external model exists when the file is not shipped.
 */

export type ModelFormat = "glb" | "gltf" | "procedural";

export interface ModelAsset {
  /** File name under `public/models`. null = procedural model only. */
  file: string | null;
  format: ModelFormat;
  /** Uniform scale applied to the loaded file. */
  scale: number;
  /** Euler rotation in radians, applied before placement. */
  rotation: [number, number, number];
  /** Translation applied to the loaded file so its origin sits on the bench. */
  origin: [number, number, number];
  /** Where the file came from, or "hand-built" for procedural geometry. */
  source: string;
  /** Licence of the visual asset. */
  licence: string;
}

export interface Supplier {
  id: "digikey" | "mouser" | "lcsc";
  name: string;
  /** Keyword search for the part number. No API key is needed to open it. */
  url: string;
}

export type SupportLevel = "full" | "partial" | "visual";

export interface ComponentAsset {
  specId: string;
  manufacturer: string;
  /** Manufacturer part number when the part is a real orderable component. */
  mpn: string | null;
  packageType: string;
  description: string;
  /** A page that lists datasheets for the part. */
  datasheet: string | null;
  model: ModelAsset;
  suppliers: Supplier[];
  /** How much of the electrical engine covers this part. */
  support: SupportLevel;
  supportNote?: string;
}

const PROCEDURAL: ModelAsset = {
  file: null,
  format: "procedural",
  scale: 1,
  rotation: [0, 0, 0],
  origin: [0, 0, 0],
  source: "Hand-built procedural model",
  licence: "Project source",
};

function ducks(id: string, mpn: string | null): Supplier[] {
  if (!mpn) return [];
  const q = encodeURIComponent(mpn);
  return [
    { id: "digikey", name: "DigiKey", url: `https://www.digikey.com/en/products/result?keywords=${q}` },
    { id: "mouser", name: "Mouser", url: `https://www.mouser.com/c/?q=${q}` },
    { id: "lcsc", name: "LCSC", url: `https://www.lcsc.com/search?q=${q}` },
  ];
}

function model(file: string | null, extra: Partial<ModelAsset> = {}): ModelAsset {
  if (!file) return { ...PROCEDURAL, ...extra };
  return {
    file,
    format: "glb",
    scale: 1,
    rotation: [0, 0, 0],
    origin: [0, 0, 0],
    source: "External GLB asset",
    licence: "See docs/ASSET-PIPELINE.md",
    ...extra,
  };
}

type Seed = Omit<ComponentAsset, "specId" | "suppliers" | "datasheet" | "description"> & {
  datasheetFrom?: string;
};

/**
 * Purchasing and model metadata. Part numbers are real catalogue parts; the
 * supplier entries are keyword searches, so the user lands on the live listing
 * and sees the real price and stock. No price is stored here.
 */
const SEEDS: Record<string, Seed> = {
  battery: {
    manufacturer: "Duracell",
    mpn: "MN1604",
    packageType: "9 V PP3 snap",
    model: model(null),
    support: "full",
    datasheetFrom: "MN1604",
  },
  "dc-source": {
    manufacturer: "Generic",
    mpn: null,
    packageType: "Bench instrument",
    model: model(null),
    support: "full",
    supportNote: "Idealised voltage source with a current limit.",
  },
  ground: {
    manufacturer: "Generic",
    mpn: null,
    packageType: "Binding post",
    model: model(null),
    support: "partial",
    supportNote: "Connectivity reference only; no voltage of its own.",
  },
  switch: {
    manufacturer: "C&K",
    mpn: "7101SPY1V3BE",
    packageType: "Rocker, through-hole",
    model: model(null),
    support: "full",
    datasheetFrom: "7101SPY1V3BE",
  },
  pushbutton: {
    manufacturer: "Omron",
    mpn: "B3F-1000",
    packageType: "6 mm tactile, through-hole",
    model: model(null),
    support: "full",
    datasheetFrom: "B3F-1000",
  },
  resistor: {
    manufacturer: "Yageo",
    mpn: "CFR-25JB-52-1K",
    packageType: "Axial, 2.4 × 6.3 mm, 0.25 W",
    model: model(null),
    support: "full",
    datasheetFrom: "CFR-25JB-52-1K",
  },
  pot: {
    manufacturer: "Bourns",
    mpn: "3296W-1-103LF",
    packageType: "Trimpot, 3-terminal",
    model: model(null),
    support: "partial",
    supportNote: "The A–B element is solved. The wiper terminal is drawn and wired but not part of the DC solve.",
    datasheetFrom: "3296W-1-103LF",
  },
  capacitor: {
    manufacturer: "KEMET",
    mpn: "C315C104K5R5TA",
    packageType: "Ceramic disc, radial, 2.54 mm",
    model: model(null),
    support: "full",
    datasheetFrom: "C315C104K5R5TA",
  },
  electrolytic: {
    manufacturer: "Panasonic",
    mpn: "ECA-1HM101",
    packageType: "Radial can, 6.3 × 11 mm",
    model: model(null),
    support: "full",
    datasheetFrom: "ECA-1HM101",
  },
  supercapacitor: {
    manufacturer: "Eaton",
    mpn: "HV0820-2R7305-R",
    packageType: "Radial coin can, 8 mm",
    model: model(null),
    support: "partial",
    supportNote: "Charging is reported; self-discharge is not modelled.",
    datasheetFrom: "HV0820-2R7305-R",
  },
  inductor: {
    manufacturer: "Bourns",
    mpn: "RLB0914-101KL",
    packageType: "Radial choke, 100 µH",
    model: model(null),
    support: "partial",
    supportNote: "Treated as a small series resistance at DC; no AC reactance in the DC solver.",
    datasheetFrom: "RLB0914-101KL",
  },
  diode: {
    manufacturer: "Vishay",
    mpn: "1N4148",
    packageType: "DO-35 axial",
    model: model(null),
    support: "full",
    datasheetFrom: "1N4148",
  },
  "schottky-diode": {
    manufacturer: "Vishay",
    mpn: "1N5819",
    packageType: "DO-41 axial",
    model: model(null),
    support: "full",
    datasheetFrom: "1N5819",
  },
  "zener-diode": {
    manufacturer: "onsemi",
    mpn: "1N4733A",
    packageType: "DO-41 axial, 5.1 V",
    model: model(null),
    support: "partial",
    supportNote: "Forward conduction is modelled; the reverse breakdown knee is not solved yet.",
    datasheetFrom: "1N4733A",
  },
  led: {
    manufacturer: "Kingbright",
    mpn: "WP7113SRD",
    packageType: "5 mm T-1¾, through-hole",
    model: model(null),
    support: "full",
    datasheetFrom: "WP7113SRD",
  },
  npn: {
    manufacturer: "onsemi",
    mpn: "2N3904",
    packageType: "TO-92",
    model: model(null),
    support: "full",
    datasheetFrom: "2N3904",
  },
  pnp: {
    manufacturer: "onsemi",
    mpn: "2N3906",
    packageType: "TO-92",
    model: model(null),
    support: "full",
    datasheetFrom: "2N3906",
  },
  "mosfet-n": {
    manufacturer: "Infineon",
    mpn: "IRFZ44N",
    packageType: "TO-220AB",
    model: model(null),
    support: "full",
    datasheetFrom: "IRFZ44N",
  },
  pmos: {
    manufacturer: "Infineon",
    mpn: "IRF9Z34N",
    packageType: "TO-220AB",
    model: model(null),
    support: "full",
    datasheetFrom: "IRF9Z34N",
  },
  regulator: {
    manufacturer: "AMS",
    mpn: "AMS1117-3.3",
    packageType: "SOT-223 / TO-220 outline",
    model: model(null),
    support: "full",
    datasheetFrom: "AMS1117-3.3",
  },
  arduino: {
    manufacturer: "Arduino",
    mpn: "A000066",
    packageType: "Development board, Uno R3",
    model: model(null),
    support: "partial",
    supportNote: "5 V and D9 output are modelled; the MCU firmware is not executed.",
    datasheetFrom: "A000066",
  },
  esp32: {
    manufacturer: "Espressif",
    mpn: "ESP32-DEVKITC-32E",
    packageType: "Development board, DevKitC V4",
    model: model(null),
    support: "partial",
    supportNote: "3V3 and one GPIO output are modelled; Wi-Fi/BLE stacks are not executed.",
    datasheetFrom: "ESP32-DEVKITC-32E",
  },
  "low-power-mcu": {
    manufacturer: "Texas Instruments",
    mpn: "MSP430G2553IN20",
    packageType: "DIP-20",
    model: model(null),
    support: "visual",
    supportNote: "No instruction set model; only its supply pins are part of the net list.",
    datasheetFrom: "MSP430G2553IN20",
  },
  "rf-switch": {
    manufacturer: "pSemi",
    mpn: "PE4259",
    packageType: "SC-70-6",
    model: model(null),
    support: "partial",
    supportNote: "RF impedance states come from the link-budget model, not a circuit solve.",
    datasheetFrom: "PE4259",
  },
  comparator: {
    manufacturer: "Texas Instruments",
    mpn: "LM393",
    packageType: "DIP-8 / SOIC-8",
    model: model(null),
    support: "partial",
    supportNote: "Behaviour is modelled at system level in the RF plant.",
    datasheetFrom: "LM393",
  },
  "lora-transmitter": {
    manufacturer: "Semtech",
    mpn: "SX1276",
    packageType: "Module (Ra-01)",
    model: model(null),
    support: "partial",
    supportNote: "Link budget only.",
    datasheetFrom: "SX1276",
  },
};

const FALLBACK_NOTE = "Rendered and wired; its electrical behaviour is not part of a solver model yet.";

export function assetFor(specOrId: ComponentSpec | string): ComponentAsset {
  const spec = typeof specOrId === "string" ? getSpec(specOrId) : specOrId;
  if (!spec) throw new Error(`Unknown component: ${String(specOrId)}`);
  const seed = SEEDS[spec.id];
  const mpn = seed?.mpn ?? null;
  return {
    specId: spec.id,
    manufacturer: seed?.manufacturer ?? "Generic",
    mpn,
    packageType: seed?.packageType ?? "Module",
    description: spec.short,
    datasheet: seed?.datasheetFrom
      ? `https://www.digikey.com/en/products/result?keywords=${encodeURIComponent(seed.datasheetFrom)}`
      : null,
    model: seed?.model ?? PROCEDURAL,
    suppliers: ducks(spec.id, mpn),
    support: seed?.support ?? "visual",
    supportNote: seed?.supportNote ?? ((seed?.support ?? "visual") === "full" ? undefined : FALLBACK_NOTE),
  };
}

export const COMPONENT_ASSETS: ComponentAsset[] = COMPONENT_SPECS.map((spec) => assetFor(spec));

export function searchablePartText(specId: string): string {
  const asset = assetFor(specId);
  return [asset.manufacturer, asset.mpn ?? "", asset.packageType].join(" ").toLowerCase();
}

export function modelAvailability(specId: string): "glb" | "procedural" {
  return assetFor(specId).model.file ? "glb" : "procedural";
}

/**
 * Pin anchors for a spec. The visible terminal post and the electrical pin read
 * the same offset, so a click always lands on the pin the solver uses.
 */
export function pinAnchors(specId: string): { pinId: string; label: string; offset: [number, number, number] }[] {
  const spec = getSpec(specId);
  if (!spec) return [];
  return spec.pins.map((p) => ({ pinId: p.id, label: p.label, offset: p.offset }));
}

/**
 * Checks that every pin has a unique, finite anchor inside the model envelope.
 * Used by the audit script; returns one string per problem found.
 */
export function verifyPinMapping(spec: ComponentSpec): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const [w, h, d] = spec.model.size;
  for (const p of spec.pins) {
    const key = p.offset.map((v) => v.toFixed(4)).join(",");
    if (seen.has(key)) problems.push(`${spec.id}: duplicate offset for pin ${p.id}`);
    seen.add(key);
    if (!p.offset.every((v) => Number.isFinite(v))) problems.push(`${spec.id}: pin ${p.id} has a non-finite offset`);
    const [x, y, z] = p.offset;
    // 2 cm of tolerance covers leads that stand just outside the body.
    const tol = 0.02;
    if (Math.abs(x) > w / 2 + 0.06 || Math.abs(z) > d / 2 + 0.06 || y < -tol || y > h + 0.35) {
      problems.push(`${spec.id}: pin ${p.id} sits outside the model envelope`);
    }
  }
  return problems;
}
