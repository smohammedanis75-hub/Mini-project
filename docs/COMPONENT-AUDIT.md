# Ambient Lab component audit

Generated 2026-12-14T07:14:40.114Z by `scripts/audit.ts` from the live
registry, the asset manager and the breadboard planner.

## Totals

- Registered components: **54**
- Fully supported (electrical model + wiring + part data): **15**
- Partially supported (visual + wiring, limited or no solver): **10**
- Visual only: **29**
- Components with a manufacturer part number and supplier links: **24**
- Components with a shipped GLB asset: **0**
- Pin mapping problems (duplicate, non-finite or outside the model envelope): **0**

## How this audit is made

1. Every spec in `lib/component-registry` is read. Each pin anchor is checked
   for uniqueness, finite values and position inside the model envelope.
2. The 3D layer draws one terminal post at `pin.offset`, and the electrical
   engine reads the same field, so the visible terminal and the electrical pin
   are one coordinate. There is no second pin table.
3. Breadboard compatibility is tested by running the real `planInsertion()`
   on an 830-point board, not by reading a flag.
4. Electrical coverage comes from the solve paths in `simulation/dc.ts` and the
   RF plant in `simulation/plant.ts`. Circuit results are in
   `docs/VERIFICATION.md`.

## Per-component results

| Component | id | Category | Pins | Model | Model asset | Part number | Support | Breadboard |
|---|---|---|--:|---|---|---|---|---|
| DC Battery | `battery` | POWER | 2 | battery 0.9 × 0.42 × 0.62 | procedural | MN1604 | Fully supported | yes |
| DC Voltage Source | `dc-source` | POWER | 2 | board 0.85 × 0.18 × 0.55 | procedural | — | Fully supported | yes |
| Ground | `ground` | POWER | 1 | board 0.5 × 0.1 × 0.5 | procedural | — | Partially supported | yes |
| ON/OFF Switch | `switch` | POWER | 2 | switch 0.8 × 0.24 × 0.5 | procedural | 7101SPY1V3BE | Fully supported | yes |
| Resistor | `resistor` | PASSIVE | 2 | board 0.44 × 0.12 × 0.2 | procedural | CFR-25JB-52-1K | Fully supported | yes |
| Variable Resistor | `pot` | PASSIVE | 3 | board 0.9 × 0.22 × 0.55 | procedural | 3296W-1-103LF | Partially supported | no |
| Capacitor | `capacitor` | PASSIVE | 2 | cap 0.28 × 0.2 × 0.26 | procedural | C315C104K5R5TA | Fully supported | yes |
| Electrolytic Capacitor | `electrolytic` | PASSIVE | 2 | can 0.32 × 0.34 × 0.32 | procedural | ECA-1HM101 | Fully supported | yes |
| Supercapacitor | `supercapacitor` | PASSIVE | 2 | can 0.68 × 0.56 × 0.68 | procedural | HV0820-2R7305-R | Partially supported | yes |
| Voltage Regulator | `regulator` | POWER | 3 | ic 0.95 × 0.2 × 0.62 | procedural | AMS1117-3.3 | Fully supported | yes |
| Push Button | `pushbutton` | POWER | 2 | switch 0.28 × 0.16 × 0.28 | procedural | B3F-1000 | Fully supported | yes |
| Inductor | `inductor` | PASSIVE | 2 | coil 0.36 × 0.22 × 0.36 | procedural | RLB0914-101KL | Partially supported | yes |
| General Diode | `diode` | SEMICONDUCTORS | 2 | diode 0.42 × 0.16 × 0.24 | procedural | 1N4148 | Fully supported | yes |
| Schottky Diode | `schottky-diode` | SEMICONDUCTORS | 2 | diode 0.42 × 0.16 × 0.24 | procedural | 1N5819 | Fully supported | yes |
| Zener Diode | `zener-diode` | SEMICONDUCTORS | 2 | diode 0.42 × 0.16 × 0.24 | procedural | 1N4733A | Partially supported | yes |
| LED | `led` | SEMICONDUCTORS | 2 | cap 0.24 × 0.24 × 0.24 | procedural | WP7113SRD | Fully supported | yes |
| NPN Transistor | `npn` | SEMICONDUCTORS | 3 | ic 0.7 × 0.3 × 0.6 | procedural | 2N3904 | Fully supported | yes |
| PNP Transistor | `pnp` | SEMICONDUCTORS | 3 | ic 0.7 × 0.3 × 0.6 | procedural | 2N3906 | Fully supported | yes |
| N-MOSFET | `mosfet-n` | SEMICONDUCTORS | 3 | ic 0.75 × 0.26 × 0.6 | procedural | IRFZ44N | Fully supported | yes |
| P-MOSFET | `pmos` | SEMICONDUCTORS | 3 | ic 0.75 × 0.26 × 0.6 | procedural | IRF9Z34N | Fully supported | yes |
| Arduino Uno (reference) | `arduino` | MICROCONTROLLERS | 3 | mcu 2.6 × 0.16 × 1.9 | procedural | A000066 | Partially supported | yes |
| ESP32 (reference) | `esp32` | MICROCONTROLLERS | 3 | mcu 2.14 × 0.16 × 1.1 | procedural | ESP32-DEVKITC-32E | Partially supported | no |
| Generic Low-Power Controller | `low-power-mcu` | MICROCONTROLLERS | 3 | ic 0.95 × 0.2 × 0.65 | procedural | MSP430G2553IN20 | Visual only | yes |
| RF Carrier Transmitter | `rf-transmitter` | RF SOURCES | 3 | module 1.75 × 0.22 × 1.15 | procedural | — | Visual only | yes |
| LoRa Signal Transmitter | `lora-transmitter` | RF SOURCES | 3 | module 1.6 × 0.22 × 1.05 | procedural | SX1276 | Partially supported | yes |
| RF Signal Generator | `rf-generator` | RF SOURCES | 3 | module 1.5 × 0.22 × 1 | procedural | — | Visual only | yes |
| RF Antenna | `antenna` | ANTENNAS | 1 | antenna 0.5 × 1.5 × 0.5 | procedural | — | Visual only | yes |
| RF Receiving Antenna | `rx-antenna` | ANTENNAS | 1 | antenna 0.45 × 1.25 × 0.45 | procedural | — | Visual only | yes |
| Directional Antenna | `directional-antenna` | ANTENNAS | 1 | antenna 0.75 × 1.3 × 0.75 | procedural | — | Visual only | yes |
| Isotropic Antenna (model) | `isotropic-antenna` | ANTENNAS | 1 | antenna 0.3 × 0.9 × 0.3 | procedural | — | Visual only | yes |
| RF Input Connector | `rf-input` | RF ENERGY HARVESTING | 3 | board 0.6 × 0.18 × 0.5 | procedural | — | Visual only | yes |
| RF Matching Network | `matching-network` | PASSIVE | 2 | board 0.9 × 0.16 × 0.55 | procedural | — | Visual only | yes |
| RF Energy Harvester (reference) | `harvester-module` | RF ENERGY HARVESTING | 3 | module 1.35 × 0.2 × 0.9 | procedural | — | Visual only | yes |
| RF Switch | `rf-switch` | BACKSCATTER | 4 | ic 0.95 × 0.24 × 0.62 | procedural | PE4259 | Partially supported | no |
| Digital Control Input | `digital-control` | BACKSCATTER | 3 | board 0.75 × 0.18 × 0.5 | procedural | — | Visual only | no |
| Backscatter Modulator (reference) | `modulator-module` | BACKSCATTER | 3 | module 1.35 × 0.2 × 0.9 | procedural | — | Visual only | yes |
| Binary Data Controller | `binary-controller` | DIGITAL | 3 | module 1.5 × 0.2 × 1 | procedural | — | Visual only | yes |
| Logic Input | `logic-input` | DIGITAL | 2 | switch 0.7 × 0.26 × 0.45 | procedural | — | Visual only | yes |
| Logic Output | `logic-output` | DIGITAL | 2 | display 0.7 × 0.4 × 0.4 | procedural | — | Visual only | yes |
| NOT Gate | `not-gate` | DIGITAL | 2 | ic 0.8 × 0.22 × 0.5 | procedural | — | Visual only | yes |
| AND Gate | `and-gate` | DIGITAL | 3 | ic 0.8 × 0.22 × 0.5 | procedural | — | Visual only | yes |
| OR Gate | `or-gate` | DIGITAL | 3 | ic 0.8 × 0.22 × 0.5 | procedural | — | Visual only | yes |
| XOR Gate | `xor-gate` | DIGITAL | 3 | ic 0.8 × 0.22 × 0.5 | procedural | — | Visual only | yes |
| Clock Generator | `clock` | DIGITAL | 3 | ic 0.75 × 0.24 × 0.55 | procedural | — | Visual only | no |
| Signal Comparator | `comparator` | RECEIVERS | 5 | module 1.25 × 0.2 × 0.85 | procedural | LM393 | Partially supported | no (board module) |
| Binary Decoder | `binary-decoder` | RECEIVERS | 4 | module 1.25 × 0.2 × 0.85 | procedural | — | Visual only | yes |
| Signal Conditioning | `signal-conditioning` | RECEIVERS | 3 | board 0.9 × 0.18 × 0.55 | procedural | — | Visual only | no |
| Binary Output Display | `binary-display` | DISPLAY & OUTPUT | 3 | display 1.15 × 0.45 × 0.7 | procedural | — | Visual only | yes |
| Digital Signal Monitor | `digital-monitor` | DISPLAY & OUTPUT | 2 | display 0.85 × 0.4 × 0.55 | procedural | — | Visual only | yes |
| Oscilloscope | `oscilloscope` | DISPLAY & OUTPUT | 2 | meter 1.3 × 0.5 × 0.9 | procedural | — | Visual only | yes |
| RF Signal Strength Meter | `rssi-meter` | DISPLAY & OUTPUT | 2 | meter 0.95 × 0.42 × 0.65 | procedural | — | Visual only | yes |
| Voltage Meter | `voltmeter` | DISPLAY & OUTPUT | 2 | meter 0.85 × 0.4 × 0.6 | procedural | — | Visual only | yes |
| Current Meter | `ammeter` | DISPLAY & OUTPUT | 2 | meter 0.85 × 0.4 × 0.6 | procedural | — | Visual only | yes |
| Energy Monitor | `energy-monitor` | DISPLAY & OUTPUT | 3 | meter 1.15 × 0.46 × 0.8 | procedural | — | Visual only | yes |

## Notes

- "Visual only" means the part renders, carries pins and can be wired, but no
  solver reads it. The Inspector says so for every such part.
- "Partially supported" is used where the DC solver covers some terminals only,
  or where the RF behaviour is modelled at system level rather than as a
  circuit.
- A model asset is `procedural` because no external file is shipped with this
  repository. `docs/ASSET-PIPELINE.md` explains how to drop a GLB model in and
  how the loader picks it up without any code change.
