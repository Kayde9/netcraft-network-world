import { ZONE_BY_ID, type Rect } from './layout'

/**
 * The Network Construction Yard: a fenced area with a grid of 2x2-block placement cells. This is the only place where
 * the player can build. Shared by the voxel builder (fence, floor, boulders) and the building editor (cells, bounds).
 */
const pad = ZONE_BY_ID['construction-yard'].pad

export const YARD_CELL = 2
export const YARD_COLS = 10
export const YARD_ROWS = 8

const gridX0 = pad.x0 + 2
const gridZ0 = pad.z0 + 2

export const YARD = {
  cell: YARD_CELL,
  cols: YARD_COLS,
  rows: YARD_ROWS,
  /** Block coordinates of the top-left corner of cell (0, 0). */
  gridX0,
  gridZ0,
  /** Fenced area (the zone pad). */
  fence: pad as Rect,
  /** Checkered floor: exactly the grid. */
  floor: { x0: gridX0, z0: gridZ0, x1: gridX0 + YARD_COLS * YARD_CELL, z1: gridZ0 + YARD_ROWS * YARD_CELL } as Rect,
  centerX: gridX0 + (YARD_COLS * YARD_CELL) / 2,
  centerZ: gridZ0 + (YARD_ROWS * YARD_CELL) / 2,
  /** Opening in the west fence where the road enters. */
  gate: { z0: 32, z1: 36 },
  /** Cells occupied by fixed boulders. Nothing can be placed on them. */
  obstacles: [
    [3, 2],
    [6, 5],
    [1, 6],
  ] as Array<[number, number]>,
}

/** World position of the centre of a cell. */
export const cellCenter = (cx: number, cz: number): { x: number; z: number } => ({ x: gridX0 + cx * YARD_CELL + YARD_CELL / 2, z: gridZ0 + cz * YARD_CELL + YARD_CELL / 2 })

/** The cell containing a world position, or null outside the grid. */
export function cellAt(x: number, z: number): { cx: number; cz: number } | null {
  const cx = Math.floor((x - gridX0) / YARD_CELL)
  const cz = Math.floor((z - gridZ0) / YARD_CELL)
  return cx >= 0 && cx < YARD_COLS && cz >= 0 && cz < YARD_ROWS ? { cx, cz } : null
}

export const isObstacle = (cx: number, cz: number): boolean => YARD.obstacles.some(([ox, oz]) => ox === cx && oz === cz)
export const insideFence = (x: number, z: number): boolean => x >= pad.x0 && x < pad.x1 && z >= pad.z0 && z < pad.z1
