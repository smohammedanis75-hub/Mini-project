"use client";

import React from "react";
import { RoundedBox } from "@react-three/drei";
import { MAT, Silk } from "./parts";

type Size = [number, number, number];
type P = { size: Size; accent?: string };

/**
 * Zener / rectifier diode in a DO-41 axial package: glass-passivated body, a
 * silver cathode band and the second band that marks a zener.
 */
export function ZenerModel({ size, accent = "#cbd5e1" }: P) {
  const [w, h, d] = size;
  const radius = Math.min(h * 0.62, d * 0.46);
  const y = h * 0.55;
  const bodyLength = w * 0.52;
  return (
    <group>
      <mesh position={[0, y, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, bodyLength, 26]} />
        <meshPhysicalMaterial
          color="#1b1e24"
          roughness={0.22}
          metalness={0.05}
          clearcoat={0.6}
          clearcoatRoughness={0.25}
        />
      </mesh>
      {/* cathode band */}
      <mesh position={[bodyLength * 0.3, y, 0]} rotation={[0, 0, Math.PI / 2]} raycast={() => null}>
        <cylinderGeometry args={[radius * 1.04, radius * 1.04, bodyLength * 0.13, 26, 1, true]} />
        <meshStandardMaterial color={accent} roughness={0.28} metalness={0.8} side={2} />
      </mesh>
      {/* zener marker band */}
      <mesh position={[bodyLength * 0.13, y, 0]} rotation={[0, 0, Math.PI / 2]} raycast={() => null}>
        <cylinderGeometry args={[radius * 1.03, radius * 1.03, bodyLength * 0.05, 26, 1, true]} />
        <meshStandardMaterial color="#111827" roughness={0.5} metalness={0.2} side={2} />
      </mesh>
      <Silk text="5V1" position={[0, y, d * 0.24]} rotation={[0, 0, 0]} width={w * 0.4} color="#cbd5e1" opacity={0.8} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * (bodyLength / 2 + (w / 2 - bodyLength / 2) / 2), y, 0]} rotation={[0, 0, Math.PI / 2]} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.012, 0.012, w / 2 - bodyLength / 2, 8]} />
            <meshStandardMaterial {...MAT.solder} />
          </mesh>
          <mesh position={[side * (w / 2), y - y * 0.45, 0]} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.011, 0.011, Math.max(0.04, y * 0.9), 8]} />
            <meshStandardMaterial {...MAT.solder} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * 6 mm tactile push button (Omron B3F style): square body, metal top plate,
 * round actuator and four through-hole legs.
 */
export function TactileButtonModel({ size, accent = "#f59e0b", pressed = false }: P & { pressed?: boolean }) {
  const [w, h, d] = size;
  const bodyH = h * 0.62;
  return (
    <group>
      <mesh position={[0, bodyH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, bodyH, d]} />
        <meshStandardMaterial color="#14181f" roughness={0.55} metalness={0.08} />
      </mesh>
      {/* metal top plate */}
      <mesh position={[0, bodyH + 0.002, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[w * 0.86, 0.008, d * 0.86]} />
        <meshStandardMaterial color="#c3ccd6" metalness={0.9} roughness={0.32} />
      </mesh>
      {/* actuator */}
      <mesh position={[0, bodyH + (pressed ? 0.012 : 0.034), 0]} castShadow raycast={() => null}>
        <cylinderGeometry args={[w * 0.16, w * 0.18, pressed ? 0.024 : 0.045, 20]} />
        <meshStandardMaterial color="#1b2028" roughness={0.42} metalness={0.12} />
      </mesh>
      <Silk text={pressed ? "ON" : "OFF"} position={[0, bodyH + 0.008, d * 0.44]} width={w * 0.3} color={accent} />
      {/* four legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}-${sz}`} position={[sx * w * 0.34, bodyH * 0.32, sz * d * 0.34]} castShadow raycast={() => null}>
            <boxGeometry args={[0.022, h * 0.44, 0.022]} />
            <meshStandardMaterial {...MAT.solder} />
          </mesh>
        )),
      )}
    </group>
  );
}

/** Radial choke: ferrite toroid wound with enamelled copper. */
export function InductorModel({ size, accent = "#b87333" }: P) {
  const [w, h, d] = size;
  const outer = Math.min(w, d) * 0.36;
  const inner = outer * 0.46;
  return (
    <group>
      <mesh position={[0, h * 0.52, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[(outer + inner) / 2, (outer - inner) / 2, 16, 40]} />
        <meshStandardMaterial color="#2b2f36" roughness={0.72} metalness={0.32} />
      </mesh>
      {/* windings: one turn every 18 degrees */}
      {Array.from({ length: 20 }).map((_, index) => {
        const angle = (index / 20) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * (outer * 0.92), h * 0.52, Math.sin(angle) * (outer * 0.92)]}
            rotation={[Math.PI / 2, 0, angle]}
            castShadow
            raycast={() => null}
          >
            <torusGeometry args={[(outer - inner) / 2 + 0.004, 0.008, 6, 10]} />
            <meshStandardMaterial color={accent} roughness={0.35} metalness={0.85} />
          </mesh>
        );
      })}
      <Silk text="100µH" position={[0, 0.001, outer * 1.2]} width={w * 0.6} opacity={0.7} />
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * w * 0.3, h * 0.26, 0]} castShadow raycast={() => null}>
          <cylinderGeometry args={[0.014, 0.014, h * 0.52, 10]} />
          <meshStandardMaterial {...MAT.solder} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * DIP integrated circuit.
 *
 * Real package features: chamfered end with a notch, pin-one dot, 0.1 in lead
 * frame bent down to the bench, laser-marked part number, lot code and the
 * country mark. The number of pins follows the electrical spec.
 */
export function IcDipModel({
  size,
  label,
  pins = 8,
  color = "#15191f",
  accent = "#9aa7b8",
}: {
  size: Size;
  label: string;
  pins?: number;
  color?: string;
  accent?: string;
}) {
  const [w, h, d] = size;
  const perSide = Math.max(2, Math.ceil(pins / 2));
  const bodyW = w * 0.78;
  const bodyH = h * 0.66;
  const bodyD = d * 0.6;
  const pitch = bodyW / perSide;

  return (
    <group>
      <RoundedBox
        args={[bodyW, bodyH, bodyD]}
        radius={0.014}
        smoothness={3}
        position={[0, bodyH / 2 + h * 0.06, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={color} roughness={0.46} metalness={0.07} />
      </RoundedBox>

      {/* end chamfer and notch */}
      <mesh position={[-bodyW / 2 + 0.008, bodyH / 2 + h * 0.06, 0]} raycast={() => null}>
        <cylinderGeometry args={[bodyD * 0.16, bodyD * 0.16, bodyH * 0.9, 16, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#04060a" roughness={0.92} />
      </mesh>
      <mesh position={[-bodyW * 0.3, bodyH + h * 0.06 + 0.001, -bodyD * 0.24]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <circleGeometry args={[0.018, 14]} />
        <meshStandardMaterial color="#05070a" roughness={0.95} />
      </mesh>

      <Silk text={label} position={[bodyW * 0.04, bodyH + h * 0.06 + 0.002, 0]} width={bodyW * 0.62} color={accent} />
      <Silk
        text="1436 A"
        position={[bodyW * 0.04, bodyH + h * 0.06 + 0.002, -bodyD * 0.24]}
        width={bodyW * 0.3}
        color={accent}
        opacity={0.7}
      />

      {Array.from({ length: perSide }).map((_, index) => {
        const x = -bodyW / 2 + pitch * (index + 0.5);
        return (
          <group key={index}>
            {[-1, 1].map((side) => (
              <group key={side}>
                {/* gull wing out of the body */}
                <mesh position={[x, h * 0.09, side * (bodyD / 2 + 0.022)]} castShadow raycast={() => null}>
                  <boxGeometry args={[0.026, 0.012, 0.05]} />
                  <meshStandardMaterial {...MAT.solder} />
                </mesh>
                {/* lead down to the bench */}
                <mesh position={[x, h * 0.045, side * (bodyD / 2 + 0.044)]} castShadow raycast={() => null}>
                  <boxGeometry args={[0.024, h * 0.09, 0.012]} />
                  <meshStandardMaterial {...MAT.solder} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/**
 * TO-220 regulator: exposed copper tab with a mounting hole, moulded body and
 * three formed leads. Vin / GND / Vout follow the real pin order.
 */
export function To220RegulatorModel({ size, label = "AMS1117" }: { size: Size; label?: string }) {
  const [w, h, d] = size;
  const bodyH = h * 0.72;
  return (
    <group>
      <mesh position={[0, bodyH / 2, -d * 0.04]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.46, bodyH, d * 0.4]} />
        <meshStandardMaterial color="#11161d" roughness={0.5} metalness={0.08} />
      </mesh>
      {/* tab with the mounting hole */}
      <mesh position={[0, bodyH * 0.62, -d * 0.26]} castShadow raycast={() => null}>
        <boxGeometry args={[w * 0.34, bodyH * 0.7, 0.022]} />
        <meshStandardMaterial color="#aab4bf" metalness={0.93} roughness={0.33} />
      </mesh>
      <mesh position={[0, bodyH * 0.78, -d * 0.26]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[0.022, 0.036, 16]} />
        <meshStandardMaterial color="#e5e7eb" metalness={0.9} roughness={0.3} />
      </mesh>
      <Silk text={label} position={[0, bodyH + 0.001, -d * 0.04]} width={w * 0.34} color="#9aa7b8" />
      {/* three leads to the pin anchors */}
      {[-1, 0, 1].map((index) => (
        <group key={index}>
          <mesh position={[index * w * 0.3, bodyH * 0.5, d * 0.18]} castShadow raycast={() => null}>
            <boxGeometry args={[0.03, bodyH * 0.36, 0.012]} />
            <meshStandardMaterial {...MAT.solder} />
          </mesh>
          <mesh position={[index * w * 0.3, h * 0.06, d * 0.22]} castShadow raycast={() => null}>
            <boxGeometry args={[0.028, h * 0.12, 0.05]} />
            <meshStandardMaterial {...MAT.solder} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
