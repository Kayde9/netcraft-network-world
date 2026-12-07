import { HILLS, ISLAND, PLATEAU_LEVEL, RIVER_A, RIVER_B, WORLD_HALF, ZONES, inRect } from './layout'
import { C, VoxelGrid } from './voxels'

/**
 * The Network World island: an ellipse about 116 by 100 blocks with a flat plateau at height 4, beaches, two rivers,
 * gentle hills, and flat pads that the zones stand on. Everything is deterministic.
 */
export const PLATEAU = PLATEAU_LEVEL
export const WATER_Y = 1.6
export { WORLD_HALF }

function hash2(x: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

/** Smooth deterministic value noise in [-1, 1]. */
export function noise(x: number, z: number): number {
  const fx = Math.floor(x / 5)
  const fz = Math.floor(z / 5)
  const tx = x / 5 - fx
  const tz = z / 5 - fz
  const s = (t: number) => t * t * (3 - 2 * t)
  const a = hash2(fx, fz)
  const b = hash2(fx + 1, fz)
  const c = hash2(fx, fz + 1)
  const d = hash2(fx + 1, fz + 1)
  const top = a + (b - a) * s(tx)
  const bot = c + (d - c) * s(tx)
  return (top + (bot - top) * s(tz)) * 2 - 1
}

const SIZE = WORLD_HALF * 2

function computeHeight(ix: number, iz: number): number {
  const cx = ix + 0.5
  const cz = iz + 0.5
  const e = Math.hypot(cx / ISLAND.rx, cz / ISLAND.rz) + noise(ix, iz) * 0.04
  let h = e < 0.86 ? PLATEAU : e < 0.91 ? 3 : e < 0.96 ? 2 : e < 1.01 ? 1 : 0

  // Hills: a cosine profile whose slope stays under one block per step, so they can be walked. The ground is
  // never lowered, so a hill blends into the plateau (and into a beach) without a cliff.
  for (const hill of HILLS) {
    const d = Math.hypot(cx - hill.cx, cz - hill.cz)
    if (d >= hill.r) continue
    const rise = Math.round(hill.h * 0.5 * (1 + Math.cos((Math.PI * d) / hill.r)))
    if (rise > 0) h = Math.max(h, 2 + rise)
  }

  // Zone pads are exactly flat, with a one-step shoulder around them.
  for (const z of ZONES) {
    if (inRect(z.pad, cx, cz)) h = PLATEAU
    else if (inRect(z.pad, cx, cz, 3)) h = Math.max(h, 3)
  }

  // Rivers carve a channel with sloped banks.
  const rowA = iz - RIVER_A.z0
  if (rowA >= 0 && rowA < RIVER_A.caps.length && h > 0) h = Math.min(h, RIVER_A.caps[rowA])
  const colB = ix - RIVER_B.x0
  if (colB >= 0 && colB < RIVER_B.caps.length && iz >= RIVER_B.zFrom && h > 0) h = Math.min(h, RIVER_B.caps[colB])
  return h
}

let heights: Int8Array | null = null
function table(): Int8Array {
  if (heights) return heights
  heights = new Int8Array(SIZE * SIZE)
  for (let ix = -WORLD_HALF; ix < WORLD_HALF; ix++) for (let iz = -WORLD_HALF; iz < WORLD_HALF; iz++) heights[(ix + WORLD_HALF) * SIZE + (iz + WORLD_HALF)] = computeHeight(ix, iz)
  return heights
}

/** Number of blocks stacked in column (ix, iz). The top surface is at y = height. */
export function columnHeight(ix: number, iz: number): number {
  if (ix < -WORLD_HALF || ix >= WORLD_HALF || iz < -WORLD_HALF || iz >= WORLD_HALF) return 0
  return table()[(ix + WORLD_HALF) * SIZE + (iz + WORLD_HALF)]
}

/** True where there is ground to stand on. The player cannot walk out into deep water or off the map. */
export const isLand = (x: number, z: number): boolean => columnHeight(Math.floor(x), Math.floor(z)) > 0

export function buildTerrain(g: VoxelGrid): void {
  for (let ix = -WORLD_HALF; ix < WORLD_HALF; ix++)
    for (let iz = -WORLD_HALF; iz < WORLD_HALF; iz++) {
      const h = columnHeight(ix, iz)
      if (h === 0) continue
      // Only the top block and whatever side faces are exposed are needed; flat ground is one block deep.
      const low = Math.min(h, columnHeight(ix + 1, iz), columnHeight(ix - 1, iz), columnHeight(ix, iz + 1), columnHeight(ix, iz - 1))
      for (let y = Math.max(0, low - 1); y < h; y++) {
        let color: number
        if (y === h - 1) color = h <= 2 ? C.sand : h >= 10 ? C.stone : (ix + iz) & 1 ? C.grass : C.grassDark
        else if (y >= h - 3 && h > 2) color = C.dirt
        else color = C.stone
        g.set(ix, y, iz, color)
      }
    }
}
