# Three-device backscatter: bug fixes and measured results

This report lists the bugs that were fixed and the checks that were run. Every
number below comes from a real run of the code, not from an estimate.

## 1. Bugs fixed

### 1.1 A "ready" system with no carrier

**Symptom:** the old engine marked a frame as decoded even when Device 1 sent no
carrier. It filled the receiver with random bits (`got = roll < 0.5`) when the
signal was not detectable. The panels showed "Ready to simulate", 0.0 µW and a
negative SNR at the same time.

**Cause:** `stepSimulation()` appended bits whether or not a carrier existed, and
`derivePlant()` set `txEnabled` from the transmitter's `enabled` property alone.
A transmitter with no supply still radiated in the model.

**Fix:**
- `plant.ts` now requires an enabled transmitter **and** a supply that reaches
  VCC **and** a connected ground **and** the antenna on RF OUT. Otherwise the
  carrier is absent and the issue is listed.
- `engine.ts` computes harvested power as exactly 0 without a carrier.
- The receiver only produces bits when the carrier exists, the tag modulates,
  the receiver chain is complete, the signal is above the detector threshold and
  the SNR is positive. There is no random-bit fallback.

### 1.2 Global "ready" from one device

**Symptom:** Device 2 passed its checks while Devices 1 and 3 failed, and the
report still said "READY TO SIMULATE".

**Cause:** `validateCircuit()` built groups but only counted blocking checks of
devices that had components, and reported `ready` from that subset.

**Fix:** `validateCircuit()` now returns:
- `devices`: one entry for each of Device 1, 2 and 3 with
  `ready | incomplete | error | absent`;
- `mode`: `system` (all three devices present), `device-test` (one or two) or
  `bench`;
- `globalStatus` and a one-line `summary`;
- `ready`, which is true only when **every present device** passes, no
  cross-device wire exists and the part assignment is valid.

`RUN` and `Start` are now disabled while `ready` is false. The toolbar chip, the
Inspector and the validation dialog show the three device states and the global
state.

### 1.3 Receiver decoded without a signal

**Fix:** a receiver state machine with the nine requested states
(`INITIALISING`, `WAITING_FOR_CARRIER`, `CARRIER_DETECTED`,
`RECEIVING_MODULATED_SIGNAL`, `SIGNAL_CONDITIONING`, `DECODING`,
`DATA_RECEIVED`, `SIGNAL_LOST`, `DECODING_ERROR`). When the carrier disappears the
partial frame is discarded, `SIGNAL_LOST` is shown, a log entry is written, and
the state returns to `WAITING_FOR_CARRIER`.

## 2. Three separate boards

`PlacedBreadboard` now has a `device` field. The featured project
(`ambient-backscatter-three-device`) was migrated to three boards:

| Board | Device | Inserted parts |
| --- | --- | --- |
| `bb-d1` at x = −9.6 | 1 — RF transmitter | battery, ON/OFF switch, regulator, transmitter |
| `bb-d2` at x = 0 | 2 — backscatter tag | RF input, 2 Schottky diodes, storage capacitor, bleeder, load, controller |
| `bb-d3` at x = +9.6 | 3 — RF receiver | RF input, detector diode, RC resistor, RC capacitor |

Parts that the insertion planner cannot place (RF switch, digital control,
signal conditioning, comparator, decoder, display, antennas, instruments, supply)
stand beside their own board inside the same device zone. Their wires stay on
that device.

Board nodes always include the board id (`<boardId>:strip-<column>-<side>`), so
two holes with the same label on two boards are different conductors. A battery
on Board 1 cannot feed Board 2 or Board 3.

The editor assigns new parts to the focused device and to the device of the board
they are pushed into. A device change is an explicit action and removes the part
from its old board.

## 3. Wireless link

No wire joins the boards. The RF path is drawn by `RFVisualization()` from the
antenna positions and the link budget: carrier wavefronts from Antenna 1 to
Antenna 2, reflected wavefronts from Antenna 2 to Antenna 3, plus a dashed direct
path. The dashed path is interference, not a conductor.

## 4. Measurements

Command: `npx tsx@4 scripts/three-device.ts`

```
components 29 wires 49 boards 3
  board bb-d1 device 1 mounted 4
  board bb-d2 device 2 mounted 7
  board bb-d3 device 3 mounted 4
cross-device wires 0
nets 378
shared nets between boards 0
mode system | ready true | SYSTEM READY
  Device 1: ready (0 failed)
  Device 2: ready (0 failed)
  Device 3: ready (0 failed)
plant tx true | harvesting true | receiver true | gamma -0.67 0.82
distances 0.52 / 3.78 / 4.30 m
rx states: RECEIVING_MODULATED_SIGNAL → DECODING → DATA_RECEIVED (repeating)
last frame 10110010 → 10110010 (0 err)
storage 5.50 V | harvested 130.2 µW | tag true | data decoded
```

Failure tests (all passed):

| Test | Result |
| --- | --- |
| Device 1 power wire removed | `ready=false`, Device 1 `incomplete`, carrier absent, harvested 0 |
| Tag browned out (storage too low) | no modulation, no frames, `CARRIER_DETECTED` |
| Device 3 detector disconnected | `ready=false`, Device 3 `incomplete`, receiver absent, 0 frames, `INITIALISING` |
| Carrier lost mid-run | decoded before, `SIGNAL_LOST` after, partial frame cleared, harvested 0 |
| Board isolation | no Device 2/3 part shares the Device 1 supply |
| Save/load JSON round trip | 3 boards, device list preserved, `ready` still true |

Static checks: `npx tsc --noEmit` passes, `npm run build` passes.

## 5. Browser checks

Run at http://127.0.0.1:3124 with the production build.

- Three boards, labels and zones: `docs/images/three-boards.png`
- Device 1 close-up: `docs/images/device1-focus.png`
- Device 2 close-up: `docs/images/device2-focus.png`
- Device 3 close-up: `docs/images/device3-focus.png`
- Validation, all three devices ready: `docs/images/validation-all-ready.png`
- Device 1 carrier off: `SYSTEM INCOMPLETE`, Device 1 incomplete, RUN disabled:
  `docs/images/validation-device1-off.png`
- Simulation running, three boards and RF wavefronts, `DATA RECEIVED`:
  `docs/images/simulation-running-all.png`
- Carrier switched off during the run, `SIGNAL LOST` and the discarded frame:
  `docs/images/signal-lost.png`

Not exercised in the browser: mouse drawing of a new pin-to-pin wire, and
dragging a part into a hole. Those code paths are unchanged in this work.

## 6. New controls

- Device selector `All / D1 / D2 / D3` in the toolbar: frames the chosen board,
  dims the other zones, and assigns new parts to the focused device.
- `Carrier ON / OFF` in the Simulation Controls: writes the real `enabled`
  property of the Device 1 transmitter, so signal loss can be tested during a
  run.
