"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
} from "react";
import type {
  CameraCommand,
  ComponentMount,
  LogEntry,
  PinRef,
  PlacedBreadboard,
  PlacedComponent,
  Project,
  SimSettings,
  Wire,
} from "@/types/components";
import { getSpec } from "@/lib/component-registry";
import { blankProject } from "@/lib/examples";

export type Selection =
  | { type: "component" | "wire" | "breadboard"; id: string }
  /** id is "<breadboardId>:<holeId>" */
  | { type: "hole"; id: string }
  | null;
export type DialogKind =
  | "new"
  | "open"
  | "save"
  | "export"
  | "import"
  | "help"
  | "validation"
  | "module"
  | "delete"
  | "reset"
  | "settings"
  | null;
export type BottomTab = "controls" | "signal" | "energy" | "data" | "circuit" | "log";

export interface Workspace {
  projectId: string;
  name: string;
  description: string;
  components: PlacedComponent[];
  wires: Wire[];
  breadboards: PlacedBreadboard[];
  settings: SimSettings;
  dirty: boolean;
}

export interface WorkspaceState {
  workspace: Workspace;
  past: Workspace[];
  future: Workspace[];
  selection: Selection;
  pendingSpecId: string | null;
  wireStart: PinRef | null;
  camera: CameraCommand;
  view: "perspective" | "top" | "front" | "side" | "iso";
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  /** The workbench fills the whole browser window. */
  fullscreen: boolean;
  bottomTab: BottomTab;
  dialog: { kind: DialogKind; payload?: string };
  logs: LogEntry[];
  lastSavedAt: number | null;
  /** Show the internal strips and rails of every breadboard. */
  showInternalConnections: boolean;
  /** 0 = all three devices, 1..3 = one device focused and inspected. */
  focusDevice: 0 | 1 | 2 | 3;
}

export type Action =
  | { type: "load"; project: Project; keepHistory?: boolean }
  | { type: "rename"; name: string }
  | { type: "select"; selection: Selection }
  | { type: "placeMode"; specId: string | null }
  | { type: "beginDrag" }
  | { type: "move"; id: string; position: [number, number, number] }
  | { type: "addComponent"; component: PlacedComponent }
  | { type: "addBreadboard"; board: PlacedBreadboard }
  | { type: "moveBreadboard"; id: string; position: [number, number, number] }
  | { type: "updateBreadboard"; id: string; patch: Partial<Omit<PlacedBreadboard, "id">> }
  | { type: "deleteBreadboard"; id: string }
  | { type: "mount"; id: string; mount: ComponentMount | null; position?: [number, number, number]; rotation?: number }
  | { type: "setWireColor"; id: string; color?: string }
  | { type: "internalConnections"; show: boolean }
  | { type: "rotate"; id: string }
  | { type: "setDevice"; id: string; device: 0 | 1 | 2 | 3 }
  | { type: "focusDevice"; device: 0 | 1 | 2 | 3 }
  | { type: "setProps"; id: string; patch: Record<string, string | number | boolean>; record?: boolean }
  | { type: "deleteSelected" }
  | { type: "startWire"; pin: PinRef | null }
  | { type: "addWire"; wire: Wire }
  | { type: "deleteWire"; id: string }
  | { type: "settings"; patch: Partial<SimSettings> }
  | { type: "camera"; command: CameraCommand["type"] }
  | { type: "saved" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "leftOpen"; open: boolean }
  | { type: "rightOpen"; open: boolean }
  | { type: "fullscreen"; open: boolean }
  | { type: "bottomTab"; tab: BottomTab }
  | { type: "bottomOpen"; open: boolean }
  | { type: "dialog"; kind: DialogKind; payload?: string }
  | { type: "log"; entry: LogEntry }
  | { type: "clearLogs" }
  | { type: "resetWorkspace" };

const MAX_HISTORY = 60;

function toWorkspace(project: Project): Workspace {
  return {
    projectId: project.id,
    name: project.name,
    description: project.description,
    components: project.components,
    wires: project.wires,
    // Older saved projects have no breadboards and no board device. A board
    // without a device is a free board, never a shared ground path.
    breadboards: (project.breadboards ?? []).map((board) => ({ ...board, device: board.device ?? 0 })),
    settings: project.settings,
    dirty: false,
  };
}

/** Exported together with the reducer so the workspace history can be checked in tests. */
export function createInitialState(): WorkspaceState {
  return initial();
}

function initial(): WorkspaceState {
  const project = blankProject();
  return {
    workspace: toWorkspace(project),
    past: [],
    future: [],
    selection: null,
    pendingSpecId: null,
    wireStart: null,
    camera: { type: "fit", nonce: 0 },
    view: "perspective",
    leftOpen: true,
    rightOpen: true,
    bottomOpen: true,
    fullscreen: false,
    bottomTab: "controls",
    showInternalConnections: false,
    focusDevice: 0,
    dialog: { kind: null },
    logs: [
      {
        id: "boot",
        t: 0,
        level: "info",
        message: "Workspace ready. Open the three-device example from Projects, or place components to begin.",
      },
    ],
    lastSavedAt: null,
  };
}

function snapshot(state: WorkspaceState): Workspace {
  return { ...state.workspace, dirty: true };
}

function withHistory(state: WorkspaceState, workspace: Workspace): WorkspaceState {
  return {
    ...state,
    workspace,
    past: [...state.past, snapshot(state)].slice(-MAX_HISTORY),
    future: [],
  };
}

function log(state: WorkspaceState, level: LogEntry["level"], message: string): WorkspaceState {
  const entry: LogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    t: Date.now(),
    level,
    message,
  };
  return { ...state, logs: [...state.logs.slice(-199), entry] };
}

export function workspaceReducer(state: WorkspaceState, action: Action): WorkspaceState {
  return reducer(state, action);
}

function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case "load": {
      const workspace = toWorkspace({ ...action.project, updatedAt: Date.now() });
      return {
        ...state,
        workspace,
        past: [],
        future: [],
        selection: null,
        pendingSpecId: null,
        wireStart: null,
        camera: { type: "fit", nonce: state.camera.nonce + 1 },
        dialog: { kind: null },
        logs: [
          {
            id: `load-${Date.now()}`,
            t: Date.now(),
            level: "info",
            message: `Loaded project “${action.project.name}” (${action.project.components.length} components, ${action.project.wires.length} wires).`,
          },
          ...state.logs,
        ],
      };
    }
    case "rename":
      return withHistory(state, { ...state.workspace, name: action.name, dirty: true });
    case "select":
      return { ...state, selection: action.selection };
    case "placeMode":
      return { ...state, pendingSpecId: action.specId, wireStart: null };
    case "beginDrag":
      return { ...state, past: [...state.past, snapshot(state)].slice(-MAX_HISTORY), future: [] };
    case "move": {
      const moved = state.workspace.components.find((c) => c.id === action.id);
      const detaches = Boolean(moved?.mount);
      const workspace: Workspace = {
        ...state.workspace,
        dirty: true,
        components: state.workspace.components.map((c) =>
          c.id === action.id ? { ...c, position: action.position, mount: undefined } : c,
        ),
      };
      if (!detaches) return { ...state, workspace };
      return log(
        { ...state, workspace },
        "info",
        `${moved?.name ?? "Component"} was moved, so its leads left the breadboard.`,
      );
    }
    case "addComponent":
      return log(
        {
          ...withHistory(state, {
            ...state.workspace,
            dirty: true,
            components: [...state.workspace.components, action.component],
          }),
          selection: { type: "component", id: action.component.id },
          pendingSpecId: null,
        },
        "success",
        `${action.component.name} placed in Device ${action.component.device || "—"}.`,
      );
    case "addBreadboard":
      return log(
        {
          ...withHistory(state, {
            ...state.workspace,
            dirty: true,
            breadboards: [...(state.workspace.breadboards ?? []), action.board],
          }),
          selection: { type: "breadboard", id: action.board.id },
          pendingSpecId: null,
        },
        "success",
        `${action.board.name} added to the workbench. Drag a part onto a hole to insert it.`,
      );
    case "moveBreadboard":
      return {
        ...state,
        workspace: {
          ...state.workspace,
          dirty: true,
          breadboards: (state.workspace.breadboards ?? []).map((b) =>
            b.id === action.id ? { ...b, position: action.position } : b,
          ),
          // leads move with the board they are pushed into
          components: state.workspace.components.map((c) =>
            c.mount?.breadboardId === action.id
              ? {
                  ...c,
                  position: [
                    c.position[0] + action.position[0] - (state.workspace.breadboards.find((b) => b.id === action.id)?.position[0] ?? 0),
                    c.position[1],
                    c.position[2] + action.position[2] - (state.workspace.breadboards.find((b) => b.id === action.id)?.position[2] ?? 0),
                  ],
                }
              : c,
          ),
        },
      };
    case "updateBreadboard":
      return withHistory(state, {
        ...state.workspace,
        dirty: true,
        breadboards: (state.workspace.breadboards ?? []).map((b) =>
          b.id === action.id ? { ...b, ...action.patch } : b,
        ),
      });
    case "deleteBreadboard": {
      const target = (state.workspace.breadboards ?? []).find((b) => b.id === action.id);
      return log(
        {
          ...withHistory(state, {
            ...state.workspace,
            dirty: true,
            breadboards: (state.workspace.breadboards ?? []).filter((b) => b.id !== action.id),
            components: state.workspace.components.map((c) =>
              c.mount?.breadboardId === action.id ? { ...c, mount: undefined } : c,
            ),
            wires: state.workspace.wires.filter(
              (w) => w.from.componentId !== action.id && w.to.componentId !== action.id,
            ),
          }),
          selection: null,
        },
        "info",
        `${target?.name ?? "Breadboard"} removed. The parts that were inserted stay on the bench.`,
      );
    }
    case "mount":
      return log(
        withHistory(state, {
          ...state.workspace,
          dirty: true,
          components: state.workspace.components.map((c) =>
            c.id === action.id
              ? {
                  ...c,
                  mount: action.mount ?? undefined,
                  position: action.position ?? c.position,
                  rotation: action.rotation ?? c.rotation,
                }
              : c,
          ),
        }),
        "success",
        action.mount ? "Leads inserted into the breadboard." : "Part removed from the breadboard.",
      );
    case "setWireColor":
      return withHistory(state, {
        ...state.workspace,
        dirty: true,
        wires: state.workspace.wires.map((w) =>
          w.id === action.id ? { ...w, color: action.color } : w,
        ),
      });
    case "internalConnections":
      return { ...state, showInternalConnections: action.show };
    case "rotate":
      return withHistory(state, {
        ...state.workspace,
        dirty: true,
        components: state.workspace.components.map((c) =>
          c.id === action.id
            ? { ...c, rotation: (c.rotation + Math.PI / 4) % (Math.PI * 2), mount: undefined }
            : c,
        ),
      });
    case "setDevice": {
      const target = state.workspace.components.find((c) => c.id === action.id);
      // Moving a part to another device is an explicit reassignment: its leads
      // leave the board of the old device, so it cannot bridge two assemblies.
      const moved = { ...state.workspace, dirty: true } as Workspace;
      moved.components = state.workspace.components.map((c) =>
        c.id === action.id ? { ...c, device: action.device, mount: undefined } : c,
      );
      if (!target || target.device === action.device) return withHistory(state, moved);
      return log(
        withHistory(state, moved),
        "info",
        `${target.name} reassigned to ${action.device === 0 ? "no device" : `Device ${action.device}`}. Its leads left the old board, so insert it again.`,
      );
    }
    case "focusDevice":
      return {
        ...state,
        focusDevice: action.device,
        camera: { type: "focus", nonce: state.camera.nonce + 1 },
      };
    case "setProps": {
      const workspace: Workspace = {
        ...state.workspace,
        dirty: true,
        components: state.workspace.components.map((c) =>
          c.id === action.id ? { ...c, props: { ...c.props, ...action.patch } } : c,
        ),
      };
      if (action.record === false) return { ...state, workspace };
      return withHistory(state, workspace);
    }
    case "deleteSelected": {
      if (!state.selection) return state;
      if (state.selection.type === "breadboard") {
        return reducer(state, { type: "deleteBreadboard", id: state.selection.id });
      }
      if (state.selection.type === "hole") {
        return { ...state, selection: null };
      }
      if (state.selection.type === "wire") {
        return log(
          withHistory(state, {
            ...state.workspace,
            dirty: true,
            wires: state.workspace.wires.filter((w) => w.id !== state.selection!.id),
          }),
          "info",
          "Wire removed.",
        );
      }
      const target = state.workspace.components.find((c) => c.id === state.selection!.id);
      return log(
        {
          ...withHistory(state, {
            ...state.workspace,
            dirty: true,
            components: state.workspace.components.filter((c) => c.id !== state.selection!.id),
            wires: state.workspace.wires.filter(
              (w) => w.from.componentId !== state.selection!.id && w.to.componentId !== state.selection!.id,
            ),
          }),
          selection: null,
        },
        "info",
        `${target?.name ?? "Component"} deleted.`,
      );
    }
    case "startWire":
      return { ...state, wireStart: action.pin, pendingSpecId: null };
    case "addWire":
      return log(
        {
          ...withHistory(state, { ...state.workspace, dirty: true, wires: [...state.workspace.wires, action.wire] }),
          wireStart: null,
        },
        "success",
        "Connection created.",
      );
    case "deleteWire":
      return log(
        withHistory(state, {
          ...state.workspace,
          dirty: true,
          wires: state.workspace.wires.filter((w) => w.id !== action.id),
        }),
        "info",
        "Wire removed.",
      );
    case "settings":
      return {
        ...state,
        workspace: {
          ...state.workspace,
          dirty: true,
          settings: { ...state.workspace.settings, ...action.patch },
        },
      };
    case "camera":
      return {
        ...state,
        camera: { type: action.command, nonce: state.camera.nonce + 1 },
        view:
          action.command === "top" ||
          action.command === "perspective" ||
          action.command === "front" ||
          action.command === "side" ||
          action.command === "iso"
            ? action.command
            : state.view,
      };
    case "saved":
      return { ...state, workspace: { ...state.workspace, dirty: false }, lastSavedAt: Date.now() };
    case "undo": {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return {
        ...state,
        workspace: { ...previous, dirty: true },
        past: state.past.slice(0, -1),
        future: [state.workspace, ...state.future].slice(0, MAX_HISTORY),
        selection: null,
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        workspace: { ...next, dirty: true },
        past: [...state.past, state.workspace].slice(-MAX_HISTORY),
        future: state.future.slice(1),
        selection: null,
      };
    }
    case "leftOpen":
      return { ...state, leftOpen: action.open };
    case "rightOpen":
      return { ...state, rightOpen: action.open };
    case "fullscreen":
      return { ...state, fullscreen: action.open };
    case "bottomTab":
      return { ...state, bottomTab: action.tab, bottomOpen: true };
    case "bottomOpen":
      return { ...state, bottomOpen: action.open };
    case "dialog":
      return { ...state, dialog: { kind: action.kind, payload: action.payload } };
    case "log":
      return log(state, action.entry.level, action.entry.message);
    case "clearLogs":
      return { ...state, logs: [] };
    case "resetWorkspace": {
      const project = blankProject();
      return {
        ...state,
        workspace: toWorkspace(project),
        past: [...state.past, snapshot(state)].slice(-MAX_HISTORY),
        future: [],
        selection: null,
        dialog: { kind: null },
        logs: [
          {
            id: `reset-${Date.now()}`,
            t: Date.now(),
            level: "info",
            message: "Workspace cleared.",
          },
        ],
      };
    }
    default:
      return state;
  }
}

interface StoreValue {
  state: WorkspaceState;
  dispatch: React.Dispatch<Action>;
  addComponentFromSpec: (
    specId: string,
    position: [number, number, number],
    device?: 0 | 1 | 2 | 3,
    extra?: { mount?: ComponentMount; rotation?: number },
  ) => void;
  toast: (message: string, level?: LogEntry["level"]) => void;
}

const WorkspaceContext = createContext<StoreValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initial);

  const addComponentFromSpec = useCallback(
    (
      specId: string,
      position: [number, number, number],
      device: 0 | 1 | 2 | 3 = 0,
      extra?: { mount?: ComponentMount; rotation?: number },
    ) => {
      const spec = getSpec(specId);
      if (!spec) return;
      const component: PlacedComponent = {
        id: `${specId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        specId,
        name: spec.name,
        position,
        rotation: extra?.rotation ?? 0,
        device,
        props: { ...spec.defaults },
        mount: extra?.mount,
      };
      dispatch({ type: "addComponent", component });
    },
    [],
  );

  const toast = useCallback(
    (message: string, level: LogEntry["level"] = "info") => {
      dispatch({ type: "log", entry: { id: "", t: Date.now(), level, message } });
    },
    [],
  );

  const value = useMemo(
    () => ({ state, dispatch, addComponentFromSpec, toast }),
    [state, addComponentFromSpec, toast],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): StoreValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
