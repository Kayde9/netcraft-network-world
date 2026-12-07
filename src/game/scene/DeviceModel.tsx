import { useMemo } from 'react'
import * as THREE from 'three'
import type { DeviceKind } from '../build/model'

/**
 * Blocky device models for the construction yard, built from a few boxes each. Geometry and materials are shared by
 * every device (they are created once and live for the whole session), so placing twenty devices adds no GPU resources.
 */
export const BOX = new THREE.BoxGeometry(1, 1, 1)
const lit = new Map<number, THREE.MeshLambertMaterial>()
const glow = new Map<number, THREE.MeshBasicMaterial>()
const litMat = (c: number) => lit.get(c) ?? (lit.set(c, new THREE.MeshLambertMaterial({ color: c })), lit.get(c)!)
const glowMat = (c: number) => glow.get(c) ?? (glow.set(c, new THREE.MeshBasicMaterial({ color: c, toneMapped: false })), glow.get(c)!)

type Part = { p: [number, number, number]; s: [number, number, number]; c: number; glow?: boolean }

const PARTS: Record<DeviceKind, Part[]> = {
  computer: [
    { p: [0, 0.18, 0], s: [1.7, 0.36, 1.4], c: 0xc28e4f }, // desk
    { p: [-0.1, 0.85, -0.35], s: [1.0, 0.75, 0.14], c: 0x334155 }, // monitor
    { p: [-0.1, 0.85, -0.27], s: [0.86, 0.6, 0.02], c: 0x60a5fa, glow: true }, // screen
    { p: [-0.1, 0.4, 0.3], s: [0.8, 0.06, 0.32], c: 0x374151 }, // keyboard
    { p: [0.68, 0.7, 0], s: [0.3, 0.7, 0.7], c: 0xa8afb8 }, // tower
    { p: [0.68, 0.9, 0.36], s: [0.1, 0.1, 0.02], c: 0x30c75e, glow: true },
  ],
  server: [
    { p: [0, 0.85, 0], s: [0.95, 1.7, 0.9], c: 0x334155 },
    { p: [0, 1.4, 0.46], s: [0.7, 0.1, 0.02], c: 0x30c75e, glow: true },
    { p: [0, 1.1, 0.46], s: [0.7, 0.1, 0.02], c: 0x3b82f6, glow: true },
    { p: [0, 0.8, 0.46], s: [0.7, 0.1, 0.02], c: 0x30c75e, glow: true },
    { p: [0, 0.5, 0.46], s: [0.7, 0.1, 0.02], c: 0xfde047, glow: true },
  ],
  switch: [
    { p: [0, 0.3, 0], s: [1.75, 0.6, 0.95], c: 0x0f766e },
    { p: [-0.6, 0.62, 0.3], s: [0.12, 0.05, 0.12], c: 0x30c75e, glow: true },
    { p: [-0.2, 0.62, 0.3], s: [0.12, 0.05, 0.12], c: 0x30c75e, glow: true },
    { p: [0.2, 0.62, 0.3], s: [0.12, 0.05, 0.12], c: 0xfde047, glow: true },
    { p: [0.6, 0.62, 0.3], s: [0.12, 0.05, 0.12], c: 0x30c75e, glow: true },
  ],
  router: [
    { p: [0, 0.3, 0], s: [1.5, 0.6, 1.1], c: 0x0369a1 },
    { p: [-0.5, 0.95, -0.3], s: [0.1, 0.7, 0.1], c: 0xa8afb8 },
    { p: [0.5, 0.95, -0.3], s: [0.1, 0.7, 0.1], c: 0xa8afb8 },
    { p: [-0.5, 1.33, -0.3], s: [0.16, 0.12, 0.16], c: 0xf97316, glow: true },
    { p: [0.5, 1.33, -0.3], s: [0.16, 0.12, 0.16], c: 0xf97316, glow: true },
    { p: [0, 0.62, 0.3], s: [0.9, 0.05, 0.12], c: 0x30c75e, glow: true },
  ],
  firewall: [
    { p: [0, 0.55, 0], s: [1.6, 1.1, 0.55], c: 0xb4533c },
    { p: [-0.4, 1.2, 0], s: [0.3, 0.3, 0.3], c: 0xf97316, glow: true },
    { p: [0, 1.28, 0], s: [0.3, 0.45, 0.3], c: 0xfde047, glow: true },
    { p: [0.4, 1.2, 0], s: [0.3, 0.3, 0.3], c: 0xf97316, glow: true },
  ],
  ap: [
    { p: [0, 0.5, 0], s: [0.14, 1.0, 0.14], c: 0xa8afb8 },
    { p: [0, 1.1, 0], s: [0.85, 0.22, 0.85], c: 0xf1f5f9 },
    { p: [0, 1.4, 0], s: [0.5, 0.06, 0.5], c: 0x22d3ee, glow: true },
    { p: [0, 1.6, 0], s: [0.8, 0.06, 0.8], c: 0x22d3ee, glow: true },
  ],
}

/** One device, drawn at its cell. Rotation is clockwise seen from above, in quarter turns. */
export function DeviceModel({ kind, rot }: { kind: DeviceKind; rot: number }) {
  const parts = useMemo(() => PARTS[kind], [kind])
  return (
    <group rotation={[0, (-rot * Math.PI) / 2, 0]}>
      {parts.map((part, i) => (
        <mesh key={i} geometry={BOX} material={part.glow ? glowMat(part.c) : litMat(part.c)} position={part.p} scale={part.s} />
      ))}
    </group>
  )
}
