import Link from "next/link";
import {
  Antenna,
  ArrowRight,
  Binary,
  Boxes,
  Cable,
  CircuitBoard,
  Cpu,
  Gauge,
  Radio,
  ShieldCheck,
  Waves,
  Zap,
} from "lucide-react";
import { HeroScene } from "@/components/home/HeroScene";
import { COMPONENT_COUNT } from "@/lib/component-registry";
import { ALL_PROJECTS } from "@/lib/examples";

const DEVICES = [
  {
    tag: "DEVICE 1 — RF TRANSMITTER",
    title: "Generates the carrier",
    color: "#22d3ee",
    icon: Radio,
    body: "A conventional transmitter produces a continuous 915 MHz carrier and radiates it through its antenna. It does all the energy-expensive work in the link.",
  },
  {
    tag: "DEVICE 2 — BACKSCATTER TAG",
    title: "Modulates the reflection",
    color: "#a855f7",
    icon: Zap,
    body: "An ultra-low-power tag never generates a carrier of its own. It rectifies a fraction of the incoming wave for energy and switches its antenna load to change how much signal is reflected.",
  },
  {
    tag: "DEVICE 3 — RECEIVER",
    title: "Detects and decodes",
    color: "#22c55e",
    icon: Antenna,
    body: "The receiver separates the weak modulation from the strong direct carrier, slices it with a comparator and reconstructs the transmitted bit sequence.",
  },
];

const CAPABILITIES = [
  {
    title: "Build circuits",
    body: "Place batteries, regulators, diodes, capacitors, RF switches and modules on a 3D workbench.",
    icon: CircuitBoard,
    href: "/simulator",
  },
  {
    title: "Connect components",
    body: "Click pin-to-pin wiring with electrical domain rules for power, ground, RF, digital and analog nets.",
    icon: Cable,
    href: "/simulator",
  },
  {
    title: "Simulate RF propagation",
    body: "Friis-style path loss between the actual 3D antenna positions, with obstacles, gain and direct interference.",
    icon: Waves,
    href: "/documentation#propagation",
  },
  {
    title: "Explore backscatter modulation",
    body: "Two switchable load impedances produce two reflection coefficients — the basis of the modulated reflection.",
    icon: Cpu,
    href: "/documentation#impedance",
  },
  {
    title: "Monitor harvested energy",
    body: "Rectifier efficiency, storage capacitor voltage, consumption and the net energy balance in µW and µJ.",
    icon: Gauge,
    href: "/simulator",
  },
  {
    title: "Decode transmitted binary data",
    body: "Send 10110010, watch the reflection change per bit, and see Device 3 reconstruct it — with real bit errors when the link is poor.",
    icon: Binary,
    href: "/simulator",
  },
];

export default function HomePage() {
  return (
    <div>
      <section className="hero-glow relative overflow-hidden border-b border-line">
        <div className="mx-auto grid max-w-[1400px] items-center gap-8 px-4 py-12 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-panel/70 px-3 py-1 text-[10.5px] uppercase tracking-[0.16em] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-rf animate-pulse-soft" />
              Ambient backscatter communication
            </div>
            <h1 className="mt-5 text-[34px] font-semibold leading-[1.08] tracking-tight text-ink sm:text-[46px]">
              Build. Connect. Simulate. Understand.
            </h1>
            <p className="mt-4 max-w-xl text-[14px] leading-relaxed text-muted sm:text-[15px]">
              Explore electronics through interactive 3D circuit construction and wireless communication
              simulation. Build circuits, experiment with RF signals and understand Ambient Backscatter
              Communication.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Link href="/simulator" className="btn btn-primary px-4 py-2 text-[13px]">
                OPEN SIMULATOR <ArrowRight size={14} />
              </Link>
              <Link href="/components" className="btn px-4 py-2 text-[13px]">
                EXPLORE COMPONENTS
              </Link>
            </div>
            <dl className="mt-8 grid max-w-lg grid-cols-3 gap-3">
              {[
                { label: "Components", value: String(COMPONENT_COUNT) },
                { label: "Example projects", value: String(ALL_PROJECTS.length) },
                { label: "Device model", value: "3-chain" },
              ].map((stat) => (
                <div key={stat.label} className="rounded border border-line bg-panel/60 px-3 py-2">
                  <dt className="text-[9.5px] uppercase tracking-wide text-muted">{stat.label}</dt>
                  <dd className="mono mt-0.5 text-[15px] text-ink">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative rounded-lg border border-line bg-panel/50 p-1">
            <HeroScene />
            <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[9.5px] uppercase tracking-wide text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-rf" /> incoming carrier
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-harvest" /> modulated reflection
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-ok" /> decoded data
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1400px] px-4 py-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="section-title">Understand the technology</span>
            <h2 className="mt-1 text-[22px] font-semibold text-ink">Three devices, one wireless conversation</h2>
          </div>
          <Link href="/documentation#overview" className="text-[12px] text-rf hover:underline">
            Read the technical overview →
          </Link>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          {DEVICES.map((device) => {
            const Icon = device.icon;
            return (
              <article key={device.tag} className="card">
                <div className="flex items-center justify-between">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-md border"
                    style={{ borderColor: `${device.color}44`, background: `${device.color}14`, color: device.color }}
                  >
                    <Icon size={17} />
                  </span>
                  <span className="mono text-[9px] uppercase tracking-[0.12em] text-muted">{device.tag}</span>
                </div>
                <h3 className="mt-3 text-[14px] font-semibold text-ink">{device.title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{device.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="border-y border-line bg-panel/25">
        <div className="mx-auto max-w-[1400px] px-4 py-12">
          <span className="section-title">What can you do?</span>
          <h2 className="mt-1 text-[22px] font-semibold text-ink">An engineering workbench, not a slideshow</h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.title} href={item.href} className="card group">
                  <div className="flex items-center gap-2">
                    <Icon size={16} className="text-rf" />
                    <h3 className="text-[13.5px] font-semibold text-ink">{item.title}</h3>
                    <ArrowRight size={13} className="ml-auto text-muted transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-muted">{item.body}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1400px] px-4 py-14">
        <div className="flex flex-col items-start justify-between gap-6 rounded-lg border border-line bg-panel p-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-[22px] font-semibold text-ink">Start building your first wireless circuit</h2>
            <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted">
              Load the fully configured three-device project, press RUN and watch Device 3 reconstruct{" "}
              <span className="mono text-rf">10110010</span> from the modulated reflection.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-muted">
              <span className="chip"><ShieldCheck size={11} /> Circuit validation</span>
              <span className="chip"><Boxes size={11} /> {COMPONENT_COUNT} components</span>
              <span className="chip"><Radio size={11} /> Friis link budget</span>
              <span className="chip"><Zap size={11} /> RF harvesting model</span>
            </div>
          </div>
          <Link href="/simulator" className="btn btn-primary shrink-0 px-5 py-2.5 text-[13px]">
            LAUNCH SIMULATOR <ArrowRight size={14} />
          </Link>
        </div>
      </section>
    </div>
  );
}
