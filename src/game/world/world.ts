import { buildStructures } from './structures'
import { SPAWN } from './layout'
import { PLATEAU, buildTerrain } from './terrain'
import { VoxelGrid, type Voxel } from './voxels'

export interface World {
  grid: VoxelGrid
  /** Voxels with exposed faces, split by material. */
  lit: Voxel[]
  glow: Voxel[]
  spawn: { x: number; y: number; z: number; yaw: number }
}

let cached: World | null = null

/** Builds the Network World once. Deterministic: same world on every run. */
export function getWorld(): World {
  if (cached) return cached
  const grid = new VoxelGrid()
  buildTerrain(grid)
  buildStructures(grid)
  const visible = grid.visible()
  cached = {
    grid,
    lit: visible.filter((v) => !v.glow),
    glow: visible.filter((v) => v.glow),
    spawn: { x: SPAWN.x, y: PLATEAU, z: SPAWN.z, yaw: SPAWN.yaw },
  }
  return cached
}
