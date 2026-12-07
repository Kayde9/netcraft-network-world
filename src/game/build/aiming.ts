import { YARD, cellAt, cellCenter } from '../world/yardLayout'
import { DEVICE_HEIGHT, PORT_SPECS, findDevice, placementProblem, portOutward, portWorld, type Device, type PortRef, type Topology } from './model'
import type { Aim } from './yardStore'

/**
 * What the crosshair is pointing at, worked out with plain ray maths: the ground cell, a device's box, or a port.
 * Pure functions on numbers, so picking is tested without any 3D scene.
 */
export interface Ray {
  ox: number
  oy: number
  oz: number
  /** Unit direction. */
  dx: number
  dy: number
  dz: number
}

export const GROUND_TOP = 4
export const MAX_AIM_DISTANCE = 20
export const PORT_PICK_RADIUS = 0.55

/** Where the ray meets the horizontal plane at height y, or null if it points away from it. */
export function planeHit(r: Ray, y: number): { x: number; z: number; t: number } | null {
  if (Math.abs(r.dy) < 1e-6) return null
  const t = (y - r.oy) / r.dy
  return t > 0 ? { x: r.ox + r.dx * t, z: r.oz + r.dz * t, t } : null
}

/** Entry distance of the ray into an axis-aligned box, or null for a miss. */
export function rayBox(r: Ray, min: [number, number, number], max: [number, number, number]): number | null {
  let t0 = 0
  let t1 = Infinity
  const o = [r.ox, r.oy, r.oz]
  const d = [r.dx, r.dy, r.dz]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return null
    } else {
      let a = (min[i] - o[i]) / d[i]
      let b = (max[i] - o[i]) / d[i]
      if (a > b) [a, b] = [b, a]
      t0 = Math.max(t0, a)
      t1 = Math.min(t1, b)
      if (t0 > t1) return null
    }
  }
  return t0
}

/** Shortest distance from a point to the ray, and how far along the ray that closest point is. */
export function distanceToRay(r: Ray, p: { x: number; y: number; z: number }): { dist: number; t: number } {
  const vx = p.x - r.ox
  const vy = p.y - r.oy
  const vz = p.z - r.oz
  const t = vx * r.dx + vy * r.dy + vz * r.dz
  const cx = r.ox + r.dx * t
  const cy = r.oy + r.dy * t
  const cz = r.oz + r.dz * t
  return { dist: Math.hypot(p.x - cx, p.y - cy, p.z - cz), t }
}

export const deviceBox = (d: Device): { min: [number, number, number]; max: [number, number, number] } => {
  const c = cellCenter(d.cx, d.cz)
  const h = 0.95
  return { min: [c.x - h, GROUND_TOP, c.z - h], max: [c.x + h, GROUND_TOP + DEVICE_HEIGHT[d.kind], c.z + h] }
}

/** All the ports of every device, with their world positions. */
export function allPorts(t: Topology): Array<{ ref: PortRef; x: number; y: number; z: number }> {
  return t.devices.flatMap((d) => PORT_SPECS[d.kind].map((p) => ({ ref: { device: d.id, port: p.id }, ...portWorld(d, p.id) })))
}

/** Resolves the crosshair to a cell, a device and a port. `moving` is the device being carried, which does not block its own cell. */
export function aimAt(t: Topology, r: Ray, moving: string | null = null): Aim {
  let cell: { cx: number; cz: number } | null = null
  const ground = planeHit(r, GROUND_TOP)
  if (ground && ground.t <= MAX_AIM_DISTANCE) cell = cellAt(ground.x, ground.z)

  let device: string | null = null
  let best = Infinity
  for (const d of t.devices) {
    if (d.id === moving) continue
    const b = deviceBox(d)
    const hit = rayBox(r, b.min, b.max)
    if (hit !== null && hit < best && hit <= MAX_AIM_DISTANCE) {
      best = hit
      device = d.id
    }
  }
  if (device) {
    const d = findDevice(t, device)!
    cell = { cx: d.cx, cz: d.cz }
  }

  let port: PortRef | null = null
  let nearest = PORT_PICK_RADIUS
  for (const p of allPorts(t)) {
    if (p.ref.device === moving) continue
    const { dist, t: along } = distanceToRay(r, p)
    if (along > 0 && along <= MAX_AIM_DISTANCE && dist < nearest) {
      nearest = dist
      port = p.ref
    }
  }
  return { cell, cellProblem: cell ? placementProblem(t, cell.cx, cell.cz, moving ?? undefined) : null, device, port }
}

/** The points a cable passes through: out of one port, in a gentle sag, and into the other. */
export function cablePath(t: Topology, a: PortRef, b: PortRef): Array<{ x: number; y: number; z: number }> {
  const da = findDevice(t, a.device)!
  const db = findDevice(t, b.device)!
  const pa = portWorld(da, a.port)
  const pb = portWorld(db, b.port)
  const [oax, oaz] = portOutward(da, a.port)
  const [obx, obz] = portOutward(db, b.port)
  const lead = 0.55
  const span = Math.hypot(pb.x - pa.x, pb.z - pa.z)
  return [
    pa,
    { x: pa.x + oax * lead, y: pa.y - 0.1, z: pa.z + oaz * lead },
    { x: (pa.x + pb.x) / 2, y: GROUND_TOP + 0.18 + Math.min(0.5, span * 0.04), z: (pa.z + pb.z) / 2 },
    { x: pb.x + obx * lead, y: pb.y - 0.1, z: pb.z + obz * lead },
    pb,
  ]
}

export const insideGrid = (x: number, z: number): boolean => cellAt(x, z) !== null

export { YARD }
