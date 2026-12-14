"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, FolderOpen, Info, Star, Trash2 } from "lucide-react";
import { ALL_PROJECTS, BREADBOARD_PROJECTS, BUILT_IN_PROJECTS, CIRCUIT_PROJECTS } from "@/lib/examples";
import {
  deleteProject,
  duplicateProject,
  loadSavedProjects,
  saveProject,
} from "@/lib/project-storage";
import { getSpec } from "@/lib/component-registry";
import { Modal } from "@/components/ui/Modal";
import type { Project } from "@/types/components";

const PRINCIPLES: Record<string, string[]> = {
  "example-rf-transmission": [
    "A battery feeds a linear regulator through an ON/OFF switch.",
    "The RF carrier transmitter produces a 915 MHz continuous wave at +20 dBm.",
    "The antenna radiates the carrier; the RSSI meter shows the level at the feed point.",
    "No modulation happens here — this is the illumination source for the other devices.",
  ],
  "example-harvesting": [
    "Device 1 illuminates the tag's receiving antenna.",
    "Two Schottky diodes rectify the induced RF voltage into a small DC level.",
    "The storage electrolytic capacitor accumulates the charge; the bleeder resistor sets a discharge path.",
    "The Energy Monitor shows rectifier efficiency, harvested power and the net balance, including a deficit if the tag is too far away.",
  ],
  "example-backscatter": [
    "The binary controller streams 10110010 to the RF switch through a digital buffer.",
    "The switch alternates the antenna load between 10 Ω and 500 Ω.",
    "Each load produces a different reflection coefficient, so the reflected carrier changes with every bit.",
    "The reflected power is visible in the Signal monitor even though the tag transmits nothing itself.",
  ],
  "ambient-backscatter-three-device": [
    "Device 1 radiates the carrier and also illuminates Device 3 directly, which is the core difficulty of the link.",
    "Device 2 rectifies part of the incoming wave to power its controller and switches its antenna load per bit.",
    "Device 3 receives the strong direct carrier plus the weak modulated reflection.",
    "The detector diode and RC filter extract the envelope; the comparator slices it and the decoder reconstructs the bits.",
    "The Data monitor compares transmitted and received sequences and counts bit errors. Move the tag to make it fail.",
  ],
};

function Preview({ project }: { project: Project }) {
  const devices = new Set(project.components.map((c) => c.device).filter((d) => d > 0));
  return (
    <div className="relative h-28 overflow-hidden rounded border border-line bg-[#f3f5fa]">
      <div className="absolute inset-0 grid-bg opacity-60" />
      <svg viewBox="0 0 300 100" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={`grad-${project.id}`} x1="0" x2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.9" />
            <stop offset="55%" stopColor="#a855f7" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        {[80, 150, 220].map((x, index) => (
          <g key={x} opacity={index === 0 || devices.has((index + 1) as 1 | 2 | 3) ? 1 : 0.22}>
            <rect x={x - 26} y={52} width={52} height={20} rx={3} fill="#ffffff" stroke={index === 0 ? "#6d28d9" : index === 1 ? "#0d9488" : "#15803d"} strokeWidth="1" />
            <line x1={x + 14} y1={52} x2={x + 14} y2={26} stroke="#cbd5e1" strokeWidth="1.4" />
            <circle cx={x + 14} cy={24} r="2.4" fill={index === 0 ? "#6d28d9" : index === 1 ? "#0d9488" : "#15803d"} />
            <text x={x} y={88} textAnchor="middle" fontSize="7" fill="#5f6b83" fontFamily="monospace">
              DEVICE {index + 1}
            </text>
          </g>
        ))}
        <path d="M106 62 C130 30 170 30 194 62" fill="none" stroke={`url(#grad-${project.id})`} strokeWidth="1.2" strokeDasharray="3 3" />
        <path d="M246 62 C270 34 292 44 296 58" fill="none" stroke="#a855f7" strokeWidth="1" strokeDasharray="2 3" opacity="0.7" />
        <text x="150" y="18" textAnchor="middle" fontSize="7" fill="#6d28d9" fontFamily="monospace">
          915 MHz · 20 dBm
        </text>
      </svg>
    </div>
  );
}

export default function ProjectsPage() {
  const router = useRouter();
  const [saved, setSaved] = useState<Project[]>([]);
  const [details, setDetails] = useState<Project | null>(null);

  useEffect(() => {
    setSaved(loadSavedProjects());
  }, []);

  const openProject = (project: Project) => {
    try {
      window.localStorage.setItem("ambient-lab.pending-project", project.id);
    } catch {
      /* ignore */
    }
    router.push("/simulator");
  };

  const duplicate = (project: Project) => {
    const copy = duplicateProject(project);
    saveProject(copy);
    setSaved(loadSavedProjects());
    openProject(copy);
  };

  const featured = useMemo(() => ALL_PROJECTS.find((p) => p.featured) ?? ALL_PROJECTS[0], []);
  const others = BUILT_IN_PROJECTS.filter((p) => p.id !== featured.id);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-10">
      <header>
        <span className="section-title">Projects</span>
        <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-ink">Example builds and saved work</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          Every example is a real circuit: components, wires, settings and simulation parameters. Open one to load
          it into the 3D workbench, or duplicate it and modify the link.
        </p>
      </header>

      <section className="mt-6">
        <div className="rounded-lg border border-rf/25 bg-panel p-4">
          <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <div className="flex items-center gap-2">
                <span className="chip border-rf/40 text-rf">
                  <Star size={11} /> Featured project
                </span>
                <span className="chip">{featured.difficulty}</span>
              </div>
              <h2 className="mt-2 text-[20px] font-semibold text-ink">{featured.name}</h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{featured.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {["Device 1 carrier", "Energy harvesting", "Impedance switching", "Direct interference", "Decoding"].map(
                  (tag) => (
                    <span key={tag} className="chip">
                      {tag}
                    </span>
                  ),
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={() => openProject(featured)}>
                  <FolderOpen size={13} /> Open project
                </button>
                <button className="btn" onClick={() => duplicate(featured)}>
                  <Copy size={13} /> Duplicate
                </button>
                <button className="btn" onClick={() => setDetails(featured)}>
                  <Info size={13} /> View details
                </button>
              </div>
            </div>
            <Preview project={featured} />
          </div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="section-title">Built-in examples</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {others.map((project) => (
            <article key={project.id} className="flex flex-col rounded-lg border border-line bg-panel p-4">
              <Preview project={project} />
              <div className="mt-3 flex items-center gap-1.5">
                <span className="chip">{project.difficulty}</span>
                <span className="mono text-[10px] text-muted">
                  {project.components.length} parts · {project.wires.length} wires
                </span>
              </div>
              <h3 className="mt-2 text-[14px] font-semibold text-ink">{project.name}</h3>
              <p className="mt-1 flex-1 text-[11.5px] leading-relaxed text-muted">{project.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button className="btn btn-primary flex-1 px-2 py-1 text-[11px]" onClick={() => openProject(project)}>
                  Open
                </button>
                <button className="btn px-2 py-1 text-[11px]" onClick={() => duplicate(project)}>
                  <Copy size={11} /> Duplicate
                </button>
                <button className="btn px-2 py-1 text-[11px]" onClick={() => setDetails(project)}>
                  Details
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Breadboard projects</h2>
          <span className="mono text-[10px] text-muted">830-point board · 2.54 mm pitch</span>
        </div>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Circuits assembled on the breadboard: parts sit in real holes, jumpers join the terminal strips and the
          Inspector shows the exact node of every connection.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {BREADBOARD_PROJECTS.map((project) => (
            <article key={project.id} className="flex flex-col rounded-lg border border-line bg-panel p-4">
              <div className="flex items-center gap-1.5">
                <span className="chip">{project.difficulty}</span>
                <span className="mono text-[10px] text-muted">
                  {project.components.length} parts · {project.wires.length} jumpers
                </span>
              </div>
              <h3 className="mt-2 text-[14px] font-semibold text-ink">{project.name}</h3>
              <p className="mt-1 flex-1 text-[11.5px] leading-relaxed text-muted">{project.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button className="btn btn-primary flex-1 px-2 py-1 text-[11px]" onClick={() => openProject(project)}>
                  Open
                </button>
                <button className="btn px-2 py-1 text-[11px]" onClick={() => duplicate(project)}>
                  <Copy size={11} /> Duplicate
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Circuit examples</h2>
          <span className="mono text-[10px] text-muted">solved with DC nodal analysis</span>
        </div>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
          Battery, switch, LED, transistor and ESP32 GPIO circuits. Open one and use the Circuit tab to read the
          real voltages and currents.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {CIRCUIT_PROJECTS.map((project) => (
            <article key={project.id} className="flex flex-col rounded-lg border border-line bg-panel p-4">
              <div className="flex items-center gap-1.5">
                <span className="chip">{project.difficulty}</span>
                <span className="mono text-[10px] text-muted">
                  {project.components.length} parts · {project.wires.length} wires
                </span>
              </div>
              <h3 className="mt-2 text-[14px] font-semibold text-ink">{project.name}</h3>
              <p className="mt-1 flex-1 text-[11.5px] leading-relaxed text-muted">{project.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button className="btn btn-primary flex-1 px-2 py-1 text-[11px]" onClick={() => openProject(project)}>
                  Open
                </button>
                <button className="btn px-2 py-1 text-[11px]" onClick={() => duplicate(project)}>
                  <Copy size={11} /> Duplicate
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="section-title">Saved in this browser ({saved.length})</h2>
          <button className="text-[11px] text-rf hover:underline" onClick={() => setSaved(loadSavedProjects())}>
            Refresh list
          </button>
        </div>
        {saved.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-line px-4 py-8 text-center text-[12px] text-muted">
            No saved projects yet. Build something in the simulator and use{" "}
            <span className="text-ink">Save project</span>.
          </div>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {saved.map((project) => (
              <article key={project.id} className="rounded-lg border border-line bg-panel p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[13.5px] font-semibold text-ink">{project.name}</h3>
                    <div className="mono text-[10px] text-muted">
                      {project.components.length} parts · {project.wires.length} wires ·{" "}
                      {new Date(project.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    className="btn-icon text-err"
                    title="Delete saved project"
                    onClick={() => {
                      deleteProject(project.id);
                      setSaved(loadSavedProjects());
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="mt-3 flex gap-1.5">
                  <button className="btn btn-primary flex-1 px-2 py-1 text-[11px]" onClick={() => openProject(project)}>
                    Open
                  </button>
                  <button className="btn px-2 py-1 text-[11px]" onClick={() => duplicate(project)}>
                    <Copy size={11} /> Duplicate
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {details && (
        <Modal
          title={details.name}
          subtitle={`${details.difficulty} · ${details.components.length} components · ${details.wires.length} wires`}
          onClose={() => setDetails(null)}
          width="max-w-2xl"
          footer={
            <>
              <button className="btn" onClick={() => setDetails(null)}>
                Close
              </button>
              <button className="btn btn-primary" onClick={() => openProject(details)}>
                <ExternalLink size={13} /> Open in simulator
              </button>
            </>
          }
        >
          <p className="text-[12.5px] leading-relaxed text-muted">{details.description}</p>
          <div className="mt-4">
            <div className="section-title mb-1.5">Working principle</div>
            <ol className="space-y-1.5">
              {(PRINCIPLES[details.id] ?? []).map((step, index) => (
                <li key={step} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
                  <span className="mono text-rf">{String(index + 1).padStart(2, "0")}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
          <div className="mt-4">
            <div className="section-title mb-1.5">Components used</div>
            <div className="flex flex-wrap gap-1">
              {[...new Set(details.components.map((c) => c.specId))].map((specId) => (
                <span key={specId} className="chip">
                  {getSpec(specId)?.name ?? specId}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px]">
            {[1, 2, 3].map((device) => (
              <div key={device} className="rounded border border-line bg-panel2/40 px-2 py-2">
                <div className="text-[9px] uppercase tracking-wide text-muted">Device {device}</div>
                <div className="mono text-[13px] text-ink">
                  {details.components.filter((c) => c.device === device).length} parts
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[10.5px] leading-relaxed text-muted">
            This is a simplified educational model. Distances come from the antenna positions, reflection from the
            switch loads, and the receiver decision from a modulated-signal-to-noise ratio. It is not an
            electromagnetic solver.
          </p>
        </Modal>
      )}
    </div>
  );
}
