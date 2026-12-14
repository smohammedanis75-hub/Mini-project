"use client";

import React from "react";
import {
  Box,
  CircleHelp,
  Download,
  Expand,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Redo2,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Shrink,
  Square,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useWorkspace } from "@/lib/simulator-store";
import { useSimulation } from "@/lib/simulation-context";
import { createBreadboard } from "@/lib/breadboard/create";

function ToolButton({
  label,
  onClick,
  disabled,
  children,
  active,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      className={`btn-icon ${active ? "btn-icon-active" : ""}`}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Toolbar() {
  const { state, dispatch } = useWorkspace();
  const { validation } = useSimulation();
  const hasSelection = Boolean(state.selection);
  const hasCircuit = state.workspace.components.length > 0;
  const validationLabel = validation.ready
    ? "Validated"
    : hasCircuit
      ? `${validation.problems.length} issues`
      : "Empty bench";

  const newProject = () => {
    if (state.workspace.components.length > 0) dispatch({ type: "dialog", kind: "new" });
    else dispatch({ type: "resetWorkspace" });
  };

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1.5">
      <div className="mr-2 flex min-w-0 items-center gap-2">
        <span className="truncate text-[12.5px] font-semibold text-ink">{state.workspace.name}</span>
        {state.workspace.dirty && (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" title="Unsaved changes" />
        )}
      </div>

      <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
        <ToolButton label="New project" onClick={newProject}>
          <FilePlus2 size={15} />
        </ToolButton>
        <ToolButton label="Save project" onClick={() => dispatch({ type: "dialog", kind: "save" })}>
          <Save size={15} />
        </ToolButton>
        <ToolButton label="Open project" onClick={() => dispatch({ type: "dialog", kind: "open" })}>
          <FolderOpen size={15} />
        </ToolButton>
        <ToolButton label="Export project as JSON" onClick={() => dispatch({ type: "dialog", kind: "export" })}>
          <Download size={15} />
        </ToolButton>
        <ToolButton label="Import project JSON" onClick={() => dispatch({ type: "dialog", kind: "import" })}>
          <Upload size={15} />
        </ToolButton>
      </div>

      <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
        <ToolButton
          label="Undo"
          onClick={() => dispatch({ type: "undo" })}
          disabled={state.past.length === 0}
        >
          <Undo2 size={15} />
        </ToolButton>
        <ToolButton
          label="Redo"
          onClick={() => dispatch({ type: "redo" })}
          disabled={state.future.length === 0}
        >
          <Redo2 size={15} />
        </ToolButton>
        <ToolButton
          label="Delete selected"
          onClick={() => dispatch({ type: "dialog", kind: "delete" })}
          disabled={!hasSelection}
        >
          <Trash2 size={15} />
        </ToolButton>
      </div>

      <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
        <ToolButton label="Zoom in" onClick={() => dispatch({ type: "camera", command: "zoom-in" })}>
          <ZoomIn size={15} />
        </ToolButton>
        <ToolButton label="Zoom out" onClick={() => dispatch({ type: "camera", command: "zoom-out" })}>
          <ZoomOut size={15} />
        </ToolButton>
        <ToolButton label="Fit to screen" onClick={() => dispatch({ type: "camera", command: "fit" })}>
          <Maximize2 size={15} />
        </ToolButton>
        <ToolButton
          label="Top view"
          onClick={() => dispatch({ type: "camera", command: "top" })}
          active={state.view === "top"}
        >
          <LayoutGrid size={15} />
        </ToolButton>
        <ToolButton
          label="3D view"
          onClick={() => dispatch({ type: "camera", command: "iso" })}
          active={state.view === "iso" || state.view === "perspective"}
        >
          <Box size={15} />
        </ToolButton>
        <ToolButton
          label="Front view"
          onClick={() => dispatch({ type: "camera", command: "front" })}
          active={state.view === "front"}
        >
          <Square size={15} />
        </ToolButton>
        <ToolButton
          label="Side view"
          onClick={() => dispatch({ type: "camera", command: "side" })}
          active={state.view === "side"}
        >
          <PanelRight size={15} />
        </ToolButton>
      </div>

      <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
        {[
          { id: 0 as const, label: "All", title: "Fit all three boards" },
          { id: 1 as const, label: "D1", title: "Focus Device 1 — RF transmitter" },
          { id: 2 as const, label: "D2", title: "Focus Device 2 — backscatter tag" },
          { id: 3 as const, label: "D3", title: "Focus Device 3 — receiver" },
        ].map((device) => (
          <button
            key={device.id}
            title={device.title}
            className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
              state.focusDevice === device.id
                ? "bg-rf/15 text-rf"
                : "text-muted hover:text-ink"
            }`}
            onClick={() => dispatch({ type: "focusDevice", device: device.id })}
          >
            {device.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
        <ToolButton
          label="Add breadboard"
          onClick={() => {
            const existing = state.workspace.breadboards ?? [];
            const nextDevice = ([1, 2, 3] as const).find(
              (device) => !existing.some((b) => b.device === device),
            );
            const device = nextDevice ?? 0;
            const x = device === 1 ? -9.6 : device === 2 ? 0 : device === 3 ? 9.6 : 0;
            dispatch({
              type: "addBreadboard",
              board: createBreadboard(
                [x, 0, 0.8],
                device ? `Device ${device} board` : undefined,
                device,
              ),
            });
            dispatch({ type: "leftOpen", open: true });
          }}
        >
          <Grid3x3 size={15} />
        </ToolButton>
        <ToolButton
          label={state.showInternalConnections ? "Hide electrical connections" : "Show electrical connections"}
          onClick={() => dispatch({ type: "internalConnections", show: !state.showInternalConnections })}
          active={state.showInternalConnections}
        >
          <Layers size={15} />
        </ToolButton>
        <ToolButton label="Reset workspace" onClick={() => dispatch({ type: "dialog", kind: "reset" })}>
          <RotateCcw size={15} />
        </ToolButton>
        <ToolButton label="Help" onClick={() => dispatch({ type: "dialog", kind: "help" })}>
          <CircleHelp size={15} />
        </ToolButton>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          className={`chip ${validation.ready ? "border-ok/40 text-ok" : "border-warn/40 text-warn"}`}
          onClick={() => dispatch({ type: "dialog", kind: "validation" })}
          title="Open the circuit validation report"
        >
          {validation.ready ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
          {validationLabel}
        </button>
        <div className="flex items-center gap-0.5 rounded border border-line/70 p-0.5">
          <ToolButton
            label="Expand workbench (hide all panels)"
            onClick={() => {
              const collapsed = !state.leftOpen && !state.rightOpen && !state.bottomOpen;
              dispatch({ type: "leftOpen", open: collapsed });
              dispatch({ type: "rightOpen", open: collapsed });
              dispatch({ type: "bottomOpen", open: collapsed });
            }}
          >
            <Expand size={15} />
          </ToolButton>
          <ToolButton
            label={state.fullscreen ? "Exit fullscreen workbench" : "Fullscreen workbench"}
            onClick={() => dispatch({ type: "fullscreen", open: !state.fullscreen })}
            active={state.fullscreen}
          >
            {state.fullscreen ? <Minimize2 size={15} /> : <Shrink size={15} />}
          </ToolButton>
          <ToolButton
            label={state.leftOpen ? "Hide component library" : "Show component library"}
            onClick={() => dispatch({ type: "leftOpen", open: !state.leftOpen })}
            active={state.leftOpen}
          >
            <PanelLeft size={15} />
          </ToolButton>
          <ToolButton
            label={state.rightOpen ? "Hide properties" : "Show properties"}
            onClick={() => dispatch({ type: "rightOpen", open: !state.rightOpen })}
            active={state.rightOpen}
          >
            <PanelRight size={15} />
          </ToolButton>
        </div>
      </div>
    </div>
  );
}
