/**
 * Generates docs/COMPONENT-AUDIT.md from the live registry and the asset
 * manager, so the audit cannot drift away from the code.
 *
 * Run: npx tsx scripts/audit.ts
 */
import { writeFileSync } from "node:fs";
import { COMPONENT_SPECS } from "@/lib/component-registry";
import { assetFor, verifyPinMapping } from "@/lib/assets/component-assets";
import { createBreadboard } from "@/lib/breadboard/create";
import { planInsertion } from "@/lib/breadboard";

const board = createBreadboard([0, 0, 0]);
const rows: string[] = [];
const problems: string[] = [];

const SUPPORT: Record<string, string> = {
  full: "Fully supported",
  partial: "Partially supported",
  visual: "Visual only",
};

for (const spec of COMPONENT_SPECS) {
  const asset = assetFor(spec.id);
  const pins = verifyPinMapping(spec);
  problems.push(...pins);
  const plan = spec.pins.length > 0 && spec.pins.length <= 4 ? planInsertion(spec, board, [-1.4, 0.1, 0.3]) : null;
  const insertable = plan ? plan.ok : spec.pins.length > 4 ? "no (board module)" : "no";
  rows.push(
    `| ${spec.name} | \`${spec.id}\` | ${spec.category} | ${spec.pins.length} | ${spec.model.shape} ${spec.model.size.join(
      " × ",
    )} | ${asset.model.file ?? "procedural"} | ${asset.mpn ?? "—"} | ${SUPPORT[asset.support]} | ${insertable === true ? "yes" : insertable === false ? "no" : insertable} |`,
  );
}

const counts = {
  total: COMPONENT_SPECS.length,
  full: COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "full").length,
  partial: COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "partial").length,
  visual: COMPONENT_SPECS.filter((s) => assetFor(s.id).support === "visual").length,
  mpn: COMPONENT_SPECS.filter((s) => assetFor(s.id).mpn).length,
  glb: COMPONENT_SPECS.filter((s) => assetFor(s.id).model.file).length,
};

const doc = `# Ambient Lab component audit

Generated ${new Date().toISOString()} by \`scripts/audit.ts\` from the live
registry, the asset manager and the breadboard planner.

## Totals

- Registered components: **${counts.total}**
- Fully supported (electrical model + wiring + part data): **${counts.full}**
- Partially supported (visual + wiring, limited or no solver): **${counts.partial}**
- Visual only: **${counts.visual}**
- Components with a manufacturer part number and supplier links: **${counts.mpn}**
- Components with a shipped GLB asset: **${counts.glb}**
- Pin mapping problems (duplicate, non-finite or outside the model envelope): **${problems.length}**

## How this audit is made

1. Every spec in \`lib/component-registry\` is read. Each pin anchor is checked
   for uniqueness, finite values and position inside the model envelope.
2. The 3D layer draws one terminal post at \`pin.offset\`, and the electrical
   engine reads the same field, so the visible terminal and the electrical pin
   are one coordinate. There is no second pin table.
3. Breadboard compatibility is tested by running the real \`planInsertion()\`
   on an 830-point board, not by reading a flag.
4. Electrical coverage comes from the solve paths in \`simulation/dc.ts\` and the
   RF plant in \`simulation/plant.ts\`. Circuit results are in
   \`docs/VERIFICATION.md\`.

## Per-component results

| Component | id | Category | Pins | Model | Model asset | Part number | Support | Breadboard |
|---|---|---|--:|---|---|---|---|---|
${rows.join("\n")}

## Notes

- "Visual only" means the part renders, carries pins and can be wired, but no
  solver reads it. The Inspector says so for every such part.
- "Partially supported" is used where the DC solver covers some terminals only,
  or where the RF behaviour is modelled at system level rather than as a
  circuit.
- A model asset is \`procedural\` because no external file is shipped with this
  repository. \`docs/ASSET-PIPELINE.md\` explains how to drop a GLB model in and
  how the loader picks it up without any code change.
`;

writeFileSync("docs/COMPONENT-AUDIT.md", doc, "utf8");
console.log(`Wrote docs/COMPONENT-AUDIT.md — ${counts.total} components, ${problems.length} pin problems.`);
