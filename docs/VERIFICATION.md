# Ambient Lab verification

Generated 2026-12-14T07:12:15.090Z by `scripts/verify.ts`.

## Pin and asset audit

- Components in the registry: **54**
- Pin mapping problems: **0**
- Components with a shipped GLB asset: **0**
- Components with a manufacturer part number and supplier links: **24**
- Electrical support: full **15**, partial **10**, visual only **29**

## Selected circuits, solved headlessly

| # | Circuit | Components | Nets | Supply current | LED current | Validation ready | Result |
|---|---|---|---|---|---|---|---|
| A | Battery + resistor + LED | DC Battery, Resistor, LED, Ground | 3 | 21.21 mA | LED 21.21 mA | yes | current flows |
| B | Switch-controlled LED | DC Battery, ON/OFF Switch, Resistor, LED, Ground | 3 | 14.89 mA | LED 14.89 mA | yes | current flows |
| C | Two LEDs, one resistor each | DC Battery, Resistor, Resistor, LED, LED, Ground | 4 | 42.42 mA | LED 21.21 mA, LED 21.21 mA | yes | current flows |
| D | Three resistors in series | DC Voltage Source, Resistor, Resistor, Resistor, Ground | 4 | 16.67 mA | — | yes | current flows |
| E | Two resistors in parallel | DC Voltage Source, Resistor, Resistor, Ground | 2 | 100.00 mA | — | yes | current flows |
| F | Capacitor charging through a resistor | DC Voltage Source, Resistor, Capacitor, Ground | 3 | 0.00 mA | — | yes | no current |
| G | NPN transistor switching a resistor load | DC Battery, Resistor, Resistor, NPN Transistor, Ground | 4 | 19.11 mA | — | yes | current flows |
| H | ESP32 GPIO4 driving an LED | ESP32 (reference), Resistor, LED, Ground | 3 | 5.91 mA | LED 5.91 mA | yes | current flows |
| I | Breadboard: resistor + LED inserted and wired | DC Battery, Ground, Resistor, LED | 133 | 21.21 mA | LED 21.21 mA | yes | current flows |
| J | User circuit: potentiometer divider driving an LED | DC Battery, Variable Resistor, Resistor, LED, Ground | 4 | 0.90 mA | LED 0.00 mA | yes | current flows |
| X1 | LED reversed | DC Battery, Resistor, LED, Ground | 3 | 0.00 mA | LED 0.00 mA | no | no current |
| X2 | Supply shorted | DC Battery, Ground | 1 | 0.00 mA | — | no | no current |
| X3 | Open circuit (no return path) | DC Battery, Resistor, LED | 2 | 0.00 mA | — | no | no current |

## Case detail

### A — Battery + resistor + LED

- Expected: LED forward biased, about 21 mA
- Solved: true, supply current 21.21 mA, source current 21.21 mA
- LED currents: LED 21.21 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### B — Switch-controlled LED

- Expected: Switch closed: LED on, about 15 mA. Switch open: 0 mA
- Solved: true, supply current 14.89 mA, source current 14.89 mA
- LED currents: LED 14.89 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### C — Two LEDs, one resistor each

- Expected: Both LEDs lit, about 21 mA each
- Solved: true, supply current 42.42 mA, source current 42.42 mA
- LED currents: LED 21.21 mA, LED 21.21 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### D — Three resistors in series

- Expected: R_total 600 ohm, about 16.7 mA
- Solved: true, supply current 16.67 mA, source current 16.67 mA
- LED currents: none
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### E — Two resistors in parallel

- Expected: R_total 100 ohm, about 100 mA
- Solved: true, supply current 100.00 mA, source current 100.00 mA
- LED currents: none
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### F — Capacitor charging through a resistor

- Expected: Capacitor blocks DC: about 0 mA, tau = 0.1 s
- Solved: true, supply current 0.00 mA, source current 0.00 mA
- LED currents: none
- Charging: Capacitor tau 0.100 s
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### G — NPN transistor switching a resistor load

- Expected: Base driven through 10k: collector draws current through the 470 ohm load
- Solved: true, supply current 19.11 mA, source current 19.11 mA
- LED currents: none
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### H — ESP32 GPIO4 driving an LED

- Expected: GPIO4 high: about 5.9 mA through the LED
- Solved: true, supply current 5.91 mA, source current 5.91 mA
- LED currents: LED 5.91 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### I — Breadboard: resistor + LED inserted and wired

- Expected: Same current as circuit A, plus the breadboard node topology
- Solved: true, supply current 21.21 mA, source current 21.21 mA
- LED currents: LED 21.21 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### J — User circuit: potentiometer divider driving an LED

- Expected: Upper leg 5 kΩ: the supply draws about 0.9 mA; the wiper branch is not solved yet
- Solved: true, supply current 0.90 mA, source current 0.90 mA
- LED currents: LED 0.00 mA
- Charging: none
- Validation ready: true
- Validation problems: none
- Warnings: none
- Unsupported parts: none

### X1 — LED reversed

- Expected: Rejected: LED reverse biased, no current
- Solved: true, supply current 0.00 mA, source current 0.00 mA
- LED currents: LED 0.00 mA
- Charging: none
- Validation ready: false
- Validation problems: No current flows. Check the polarity of diodes and the state of switches.
- Warnings: none
- Unsupported parts: none

### X2 — Supply shorted

- Expected: Rejected: POS and NEG on one node
- Solved: true, supply current 0.00 mA, source current 0.00 mA
- LED currents: none
- Charging: none
- Validation ready: false
- Validation problems: No current flows. Check the polarity of diodes and the state of switches.; DC Battery has both terminals on one node. Remove the direct wire.
- Warnings: A supply is shorted out: DC Battery has both terminals on one node.; No DC element is connected. Wire a supply, a load and a return path.
- Unsupported parts: none

### X3 — Open circuit (no return path)

- Expected: Rejected: no current flows, no ground reference
- Solved: true, supply current 0.00 mA, source current 0.00 mA
- LED currents: none
- Charging: none
- Validation ready: false
- Validation problems: Add a ground symbol and wire the supply return to it.; No current flows. Check the polarity of diodes and the state of switches.
- Warnings: none
- Unsupported parts: none

## Breadboard insertion

- Parts with 1–4 pins tested against an 830-point board: **53**
- Insertion plans accepted: **47**
- Refused: pot: The leads of this part do not span two holes. Try another position or a different orientation.; esp32: The leads of this part do not span two holes. Try another position or a different orientation.; rf-switch: The leads of this part do not span two holes. Try another position or a different orientation.; digital-control: The leads of this part do not span two holes. Try another position or a different orientation.; clock: The leads of this part do not span two holes. Try another position or a different orientation.; signal-conditioning: The leads of this part do not span two holes. Try another position or a different orientation.

## Ambient backscatter project

- Project: **Three-Device Ambient Backscatter Communication**
- Components: 29, wires: 44
- Validation ready: **true**, problems: 0
- Link: incident -12.1 dBm, direct -19.5 dBm, reflected -52.5 / -50.8 dBm, SNR 19.0 dB
- Transmitted bits: 10110010
- Last frame: sent 10110010, received 10110010, errors 0
- Simulated bits: 200, error bits: 0, storage 2.60 V

## Blank project

- Components: 0, wires: 0
- Validation on an empty bench: ready=false


---

## Browser checks (manual, 2026-12-14)

Run against the production build (`next start`) in the packaged Chromium at
1600 × 1000.

- **Empty workbench hint.** Shows only when the bench has no components and no
  breadboard. It closes with its own X, and it disappears as soon as placement
  starts (checked: after pressing *Place* for the battery the hint was gone).
  It does not cover the centre of the bench where the first part is dropped.
- **Component library.** 54 items with category groups, search box, category
  filter, pin count, model badge, simulation badge, manufacturer and part
  number, a per-item *Place* button and a part-information panel.
- **Placement.** *Place* on DC Battery, then one click on the bench: the part
  appeared in Device 2, the Inspector opened on it, and the part-information
  block showed Duracell MN1604, package, model type, pin map, supplier links and
  the *Check supplier* button. Screenshot: `docs/images/final-battery-placed.png`.
- **Manual parts.** Resistor, LED and ground placed one by one through the same
  controls; the scene drew all three. Screenshot:
  `docs/images/final-manual-led-parts.png`.
- **Wiring by mouse.** Not exercised in the browser: the terminal posts are
  small targets and were not clicked. The same net lists were solved headlessly
  for circuits A–J above, through the real net builder and DC solver.
- **ESP32 project.** `?project=example-esp32-led` loaded 4 components and 5
  wires, the board pins and labels rendered, and zoom-in produced a readable
  board. Screenshot: `docs/images/final-esp32-closeup.png`.
- **Backscatter project.** `?project=example-backscatter` loaded 18 components
  and 25 wires, validation reported "Ready to simulate", and the modules,
  antenna, meter and wires rendered. Screenshot:
  `docs/images/final-backscatter.png`.
- **Toasts.** Placement messages disappeared on their own (they were absent a
  few seconds after the action); no duplicate message was stacked, and the boot
  message is no longer shown as a toast.

## Performance

| Scene | Measured frame rate | Method |
|---|---|---|
| 4 components | 60.2 fps | `requestAnimationFrame` counter over 1.2 s on the visible tab |
| 18 components | not measured | the automated browser pauses animation while its panel is hidden |
| 29 components | not measured | same |
| 50 and 100 components | not measured | not run |

The two larger scenes were rendered for screenshots without visible errors, but
that is not a performance measurement and is not reported as one.
