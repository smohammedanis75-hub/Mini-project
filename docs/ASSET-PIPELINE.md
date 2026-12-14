# 3D asset pipeline

This document explains how a real CAD model becomes a component in Ambient Lab.
It also records what was checked for each external source. It does not claim that
models were downloaded when they were not.

## 1. How the pipeline works

```
spec id ─┬─> lib/component-registry/*        electrical definition (pins, fields)
         ├─> lib/assets/component-assets.ts  identity, part number, model file, suppliers
         └─> components/workbench/models/*   procedural fallback model
                        │
                        └─> glb.tsx: useGLTF("/models/<file>.glb")
                                scale · rotation · origin from the asset record
```

- `lib/assets/component-assets.ts` is the single register. A component's model,
  part number and electrical definition are keyed by the same spec id.
- `components/workbench/models/glb.tsx` loads a GLB when the record names one.
  A load failure (404, bad file) falls back to the procedural model through an
  error boundary, so the bench never breaks.
- Pin positions are **not** stored in the asset record. They stay in the
  registry, and the visible terminal post is drawn at the same offset that the
  solver reads. A GLB never moves the electrical pins: if a model is added, its
  origin and scale must be set so that its terminals land on those offsets.
- Units: one world unit is roughly 6 cm on the bench (a 2.54 mm pitch is
  0.1 units). A GLB authored in metres needs `scale: 1`, a millimetre model
  needs `scale: 0.001`, and a model whose origin is at a corner needs an
  `origin` that centres it.

## 2. Adding a model

1. Export the part as **GLB** (binary glTF, PBR materials, Y up).
2. Put the file in `public/models/`.
3. Add or edit the record in `SEEDS` inside `lib/assets/component-assets.ts`:
   `model(null, { file: "resistor_axial.glb", scale: 1, rotation: [0, 0, 0], origin: [0, 0, 0], source: "...", licence: "..." })`.
4. Open the part in the workbench and check that the terminal posts sit on the
   metal leads. Adjust `origin` (and `scale`) until they do.
5. Run `npx tsx scripts/audit.ts`; the model column changes from `procedural` to
   the file name.

No component code changes are needed, and the fallback stays in place.

## 3. External sources

### KiCad 3D libraries — https://www.kicad.org/libraries/download/

- Ships STEP (`.step`) and VRML (`.wrl`) models for the standard footprints.
- Licence: KiCad libraries are published under CC-BY-SA 4.0 with the
  KiCad library exception. Reusing a model means keeping attribution, and a
  CC-BY-SA asset inside this repository would put the same licence on the
  derived model.
- Format problem: STEP/VRML are not runtime formats for three.js. The models
  must be converted to GLB, and VRML materials do not survive the conversion.
- Result: good source for **geometry reference**, not something to copy blindly
  into a repository with a different licence. No files were copied.

### SnapMagic (SnapEDA) — https://www.snapeda.com/ and https://www.snapeda.com/get-api/

- Provides symbols, footprints and 3D STEP models per part number.
- The model search and the API need an account; API access is granted per user
  or company, not anonymously.
- Terms restrict redistribution of the downloaded models as a library. A user
  who obtains a model can place it in their own copy of Ambient Lab under those
  terms.
- Result: **architecture prepared, access not granted.** `SEEDS.model.source`
  and `model.licence` exist so a user can record exactly where a model came from.

### Ultra Librarian — https://www.ultralibrarian.com/

- Part search with CAD exports (STEP, IGES, and vendor-specific formats).
- Download requires a free account; the export terms are per user.
- Result: same as SnapMagic — usable by a user in their own copy, not bundled
  here.

### Blender — https://www.blender.org/

- Authoring tool for models that do not exist in a public library.
- Blender is GPL, but the assets it exports are not forced to GPL.
- Export: *File → Export → glTF 2.0*, format `glTF Binary (.glb)`, include
  materials, apply modifiers, Y up, `+Y up` enabled.
- Result: the recommended path for a custom model of a module or development
  board that no public library covers.

### three.js model loading — https://threejs.org/manual/pages/loading-3d-models.html

- The loader path used here is `useGLTF` from drei, which wraps
  `GLTFLoader`. Supported runtime formats are glTF/GLB, and Draco-compressed
  glTF needs the decoder.
- Keep each file small: geometry only, one or two materials, no animations.
  A development board should stay under roughly 1 MB so a scene with 100 parts
  stays responsive.

### STEP to GLB conversion

1. Open the STEP file in FreeCAD, Blender (with the STEP importer) or Fusion 360.
2. Keep the model at 1:1 scale; do not rescale in CAD.
3. Merge or weld imported bodies so the model has clean, closed shells.
4. Reduce tessellation and remove internal geometry that will never be seen.
5. Assign PBR materials (metal for leads and shields, plastic for bodies).
6. Export GLB with Y up.
7. Verify in Ambient Lab by checking that the terminal posts sit on the leads.

## 4. What is shipped today

- External GLB models integrated: **0**. Access to SnapMagic and Ultra Librarian
  requires a user account, and the KiCad library licence does not allow copying
  models into this repository without carrying CC-BY-SA.
- Custom detailed procedural models: the priority-A and priority-B parts.
  Resistors, ceramic and electrolytic capacitors, LEDs, diodes, Schottky and
  zener diodes, TO-92 and TO-220 devices, DIP ICs, tactile buttons, chokes,
  development boards and RF modules are drawn from primitives with separate
  bodies, leads, printed markings and materials. None of them is a plain box.
- Remaining procedural models: connectors, antennas, instruments and the
  generic module boards, which are already PCB-shaped with silkscreen,
  connectors and supporting parts.

The honest summary is: the loader, register and conversion workflow are real and
tested; the third-party model files are not part of this repository.
