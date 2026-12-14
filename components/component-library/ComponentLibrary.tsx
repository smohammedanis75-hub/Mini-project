"use client";

import React, { useMemo, useState } from "react";
import { Boxes, ChevronDown, Cpu, Grid3x3, Info, MousePointerClick, Search, X } from "lucide-react";
import { createBreadboard } from "@/lib/breadboard/create";
import type { ComponentCategory, ComponentSpec } from "@/types/components";
import { CATEGORY_FILTERS, searchSpecs } from "@/lib/component-registry";
import { assetFor, searchablePartText } from "@/lib/assets/component-assets";
import { useWorkspace } from "@/lib/simulator-store";
import { PartInfo } from "@/components/parts/PartInfo";

const SUPPORT_CHIP: Record<string, { label: string; tone: string }> = {
  full: { label: "Simulation: full", tone: "text-ok" },
  partial: { label: "Simulation: partial", tone: "text-warn" },
  visual: { label: "Simulation: none", tone: "text-muted" },
};

export function ComponentLibrary() {
  const { state, dispatch, toast } = useWorkspace();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ComponentCategory | "ALL" | "MODULES">("ALL");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string | null>(null);

  const results = useMemo(() => {
    const base = searchSpecs(query, category);
    const q = query.trim().toLowerCase();
    if (!q) return base;
    // Part number and manufacturer are part of the search, not only the name.
    return base.filter(
      (spec) =>
        spec.name.toLowerCase().includes(q) ||
        spec.short.toLowerCase().includes(q) ||
        spec.id.includes(q) ||
        searchablePartText(spec.id).includes(q),
    );
  }, [query, category]);

  const groups = useMemo(() => {
    const map = new Map<string, ComponentSpec[]>();
    for (const spec of results) {
      const list = map.get(spec.category) ?? [];
      list.push(spec);
      map.set(spec.category, list);
    }
    return [...map.entries()];
  }, [results]);

  const place = (spec: ComponentSpec) => {
    dispatch({ type: "placeMode", specId: spec.id });
    dispatch({ type: "leftOpen", open: true });
    toast(`${spec.name} ready — click the workbench to place it (Esc cancels).`);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="section-title">Component library</span>
          <span className="mono text-[10px] text-muted">{results.length}</span>
        </div>
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
          <input
            className="input pl-7 pr-7"
            placeholder="Search name, category, part number…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search the component library"
          />
          {query && (
            <button
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
              aria-label="Clear search"
              onClick={() => setQuery("")}
            >
              <X size={12} />
            </button>
          )}
        </div>
        <select
          className="input mt-2 text-[12px]"
          value={category}
          onChange={(event) => setCategory(event.target.value as ComponentCategory | "ALL" | "MODULES")}
          aria-label="Filter by category"
        >
          {CATEGORY_FILTERS.map((value) => (
            <option key={value} value={value}>
              {value === "ALL" ? "All categories" : value === "MODULES" ? "Prebuilt modules only" : value}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {(category === "ALL" || category === "MODULES") && !query.trim() && (
          <div className="mb-2">
            <div className="px-2 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted">
              Prototyping &amp; Breadboards
            </div>
            <button
              onClick={() => {
                const count = state.workspace.breadboards?.length ?? 0;
                dispatch({ type: "addBreadboard", board: createBreadboard([0, 0, 1.6 + count * 2.5]) });
              }}
              className="w-full rounded-md border border-line/70 bg-panel2/40 px-2 py-2 text-left transition-colors hover:border-rf/30 hover:bg-panel2"
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-rf/10 text-rf">
                  <Grid3x3 size={12} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-medium text-ink">Solderless Breadboard</span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">
                    830-point board. Drag a part, click a hole to insert it, then run jumpers between holes.
                  </span>
                  <span className="mt-1 inline-flex items-center gap-1">
                    <span className="chip">Prototyping</span>
                    <span className="mono text-[9px] text-muted/70">830 holes</span>
                  </span>
                </span>
              </div>
            </button>
          </div>
        )}
        {groups.length === 0 && (
          <p className="px-2 py-6 text-center text-[12px] text-muted">No components match that search.</p>
        )}
        {groups.map(([groupName, specs]) => {
          const isOpen = !collapsed[groupName];
          return (
            <div key={groupName} className="mb-1">
              <button
                className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left hover:bg-panel2"
                onClick={() => setCollapsed((prev) => ({ ...prev, [groupName]: !prev[groupName] }))}
              >
                <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted">
                  <ChevronDown size={12} className={`transition-transform ${isOpen ? "" : "-rotate-90"}`} />
                  {groupName}
                </span>
                <span className="mono text-[10px] text-muted/70">{specs.length}</span>
              </button>
              {isOpen && (
                <div className="mt-1 space-y-1">
                  {specs.map((spec) => {
                    const active = state.pendingSpecId === spec.id;
                    const asset = assetFor(spec.id);
                    const chip = SUPPORT_CHIP[asset.support];
                    const open = expanded === spec.id;
                    return (
                      <div
                        key={spec.id}
                        className={`rounded-md border transition-colors ${
                          active ? "border-rf/60 bg-rf/10" : "border-line/70 bg-panel2/40"
                        }`}
                      >
                        <div className="flex items-start gap-2 px-2 py-2">
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded ${
                              spec.kind === "module" ? "bg-harvest/15 text-harvest" : "bg-rf/10 text-rf"
                            }`}
                          >
                            {spec.kind === "module" ? <Boxes size={12} /> : <Cpu size={12} />}
                          </span>
                          <button className="min-w-0 flex-1 text-left" onClick={() => place(spec)}>
                            <span className="block truncate text-[12px] font-medium text-ink">{spec.name}</span>
                            <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">{spec.short}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-1">
                              <span className="chip">{spec.pins.length} pins</span>
                              <span className="chip mono">{asset.model.file ? "GLB" : "3D"}</span>
                              <span className={`text-[9.5px] ${chip.tone}`}>{chip.label}</span>
                            </span>
                            {asset.mpn && (
                              <span className="mono mt-0.5 block truncate text-[9px] text-muted/80">
                                {asset.manufacturer} · {asset.mpn}
                              </span>
                            )}
                          </button>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <button
                              className="btn px-1.5 py-0.5 text-[10px]"
                              onClick={() => place(spec)}
                              title={`Place ${spec.name}`}
                            >
                              <MousePointerClick size={11} />
                              Place
                            </button>
                            <button
                              className="text-muted hover:text-ink"
                              aria-label={`Part details for ${spec.name}`}
                              onClick={() => setExpanded(open ? null : spec.id)}
                            >
                              <Info size={12} />
                            </button>
                          </div>
                        </div>
                        {open && (
                          <div className="border-t border-line/60 px-2 py-2">
                            <PartInfo specId={spec.id} compact />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-line px-3 py-2 text-[10px] leading-snug text-muted">
        Select a part, then click the workbench. Press Esc to cancel placement. Modules marked{" "}
        <span className="text-harvest">prebuilt</span> can be inspected by double-clicking them in 3D.
      </div>
    </div>
  );
}
