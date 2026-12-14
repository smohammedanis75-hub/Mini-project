import type { Project } from "@/types/components";
import { ALL_PROJECTS, blankProject } from "@/lib/examples";

const STORAGE_KEY = "ambient-lab.projects.v1";
const ACTIVE_KEY = "ambient-lab.active-project.v1";

function canStore(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function loadSavedProjects(): Project[] {
  if (!canStore()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Project[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && Array.isArray(p.components))
      // Version 1 projects had no breadboards; version 2 boards had no device.
      // Both migrate to a free board (device 0) without touching the circuit.
      .map((p) => ({
        ...p,
        breadboards: (p.breadboards ?? []).map((board) => ({ ...board, device: board.device ?? 0 })),
      }));
  } catch {
    return [];
  }
}

function persist(projects: Project[]) {
  if (!canStore()) return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

export function saveProject(project: Project): Project {
  const list = loadSavedProjects();
  const stamped = { ...project, updatedAt: Date.now() };
  const index = list.findIndex((p) => p.id === project.id);
  if (index >= 0) list[index] = stamped;
  else list.unshift(stamped);
  persist(list);
  return stamped;
}

export function deleteProject(id: string) {
  persist(loadSavedProjects().filter((p) => p.id !== id));
}

export function duplicateProject(project: Project): Project {
  return {
    ...project,
    id: `project-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: `${project.name} (copy)`,
    example: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function allProjects(): Project[] {
  return [...loadSavedProjects(), ...ALL_PROJECTS];
}

export function findProject(id: string): Project | undefined {
  return allProjects().find((p) => p.id === id);
}

export function exportProjectJson(project: Project): string {
  return JSON.stringify(
    {
      format: "ambient-lab-project",
      // version 2 adds breadboards and component mounts; version 1 files still load
      version: 2,
      exportedAt: new Date().toISOString(),
      project,
    },
    null,
    2,
  );
}

export function importProjectJson(text: string): { project?: Project; error?: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "The file is not valid JSON." };
  }
  const candidate =
    data && typeof data === "object" && "project" in (data as Record<string, unknown>)
      ? (data as { project: Project }).project
      : (data as Project);

  if (!candidate || typeof candidate !== "object") {
    return { error: "No project object found in the file." };
  }
  if (!Array.isArray(candidate.components) || !Array.isArray(candidate.wires)) {
    return { error: "The project is missing its components or wires array." };
  }
  if (!candidate.settings || typeof candidate.settings.bitSequence !== "string") {
    return { error: "The project is missing simulation settings." };
  }
  return {
    project: {
      ...candidate,
      breadboards: candidate.breadboards ?? [],
      id: `project-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: candidate.name || "Imported project",
      example: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  };
}

export function rememberActiveProject(id: string) {
  if (canStore()) window.localStorage.setItem(ACTIVE_KEY, id);
}

export function readActiveProjectId(): string | null {
  if (!canStore()) return null;
  return window.localStorage.getItem(ACTIVE_KEY);
}

export function startBlank(): Project {
  return blankProject();
}
