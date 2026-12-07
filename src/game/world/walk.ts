import { PLAYER_HEIGHT } from './physics'
import { WORLD_HALF } from './layout'
import { isLand } from './terrain'
import type { VoxelGrid } from './voxels'

/**
 * Walkability analysis of the voxel world, used by tests (and the teleport spots) to prove that places can be reached
 * on foot: a player can step up one block, drop down a few, wade through shallow water, and needs two free blocks of
 * headroom. This mirrors `stepPlayer`'s rules closely enough to be a reliable check, without simulating every frame.
 */
const HEADROOM = Math.ceil(PLAYER_HEIGHT)
const MAX_DROP = 3

/** Standing heights available in a column near `fromY`: surfaces with solid ground below and free space above. */
function standHeights(g: VoxelGrid, x: number, z: number, fromY: number): number[] {
  const out: number[] = []
  for (let y = fromY + 1; y >= Math.max(1, fromY - MAX_DROP); y--) {
    if (!g.isSolid(x, y - 1, z)) continue
    let free = true
    for (let k = 0; k < HEADROOM; k++) if (g.isSolid(x, y + k, z)) free = false
    if (free) out.push(y)
  }
  return out
}

/** The y a player would stand at in column (x, z), searching downward from a height. Null if there is none. */
export function surfaceY(g: VoxelGrid, x: number, z: number, from = 40): number | null {
  for (let y = from; y >= 1; y--) {
    if (!g.isSolid(x, y - 1, z)) continue
    let free = true
    for (let k = 0; k < HEADROOM; k++) if (g.isSolid(x, y + k, z)) free = false
    if (free) return y
  }
  return null
}

export interface Reach {
  /** Reachable standing cells, as "x,y,z". */
  cells: Set<string>
  /** Reachable columns, as "x,z". */
  columns: Set<string>
}

/** Every cell reachable on foot from a starting position. */
export function reachableFrom(g: VoxelGrid, sx: number, sy: number, sz: number): Reach {
  const cells = new Set<string>()
  const columns = new Set<string>()
  const queue: Array<[number, number, number]> = [[Math.floor(sx), sy, Math.floor(sz)]]
  cells.add(`${queue[0][0]},${sy},${queue[0][2]}`)
  columns.add(`${queue[0][0]},${queue[0][2]}`)
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  while (queue.length) {
    const [x, y, z] = queue.pop()!
    for (const [dx, dz] of dirs) {
      const nx = x + dx
      const nz = z + dz
      if (Math.abs(nx) >= WORLD_HALF - 1 || Math.abs(nz) >= WORLD_HALF - 1 || !isLand(nx + 0.5, nz + 0.5)) continue
      for (const ny of standHeights(g, nx, nz, y)) {
        if (ny - y > 1) continue // cannot climb more than one block
        // stepping down or across: the body must fit through the target column at the current height
        if (ny <= y) {
          let free = true
          for (let k = 0; k < HEADROOM; k++) if (g.isSolid(nx, y + k, nz)) free = false
          if (!free) continue
        }
        const key = `${nx},${ny},${nz}`
        if (cells.has(key)) continue
        cells.add(key)
        columns.add(`${nx},${nz}`)
        queue.push([nx, ny, nz])
      }
    }
  }
  return { cells, columns }
}

/** True if any reachable column lies within `radius` blocks (horizontally) of the point. */
export function reachableNear(reach: Reach, x: number, z: number, radius: number): boolean {
  const r = Math.ceil(radius)
  for (let dx = -r; dx <= r; dx++)
    for (let dz = -r; dz <= r; dz++) if (Math.hypot(dx, dz) < radius && reach.columns.has(`${Math.floor(x) + dx},${Math.floor(z) + dz}`)) return true
  return false
}
