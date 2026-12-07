import type { VoxelGrid } from './voxels'
import { WORLD_HALF } from './layout'

export const PLAYER_RADIUS = 0.3
export const PLAYER_HEIGHT = 1.75
export const EYE_HEIGHT = 1.6
const GRAVITY = 24
const JUMP_SPEED = 8.2
const WALK = 4.3
const SPRINT = 6.5
const EPS = 1e-4

export interface PlayerState {
  x: number
  y: number
  z: number
  vy: number
  onGround: boolean
}

export interface MoveInput {
  /** +1 forward, -1 backward */
  forward: number
  /** +1 right, -1 left */
  strafe: number
  sprint: boolean
  jump: boolean
}

export function collides(g: VoxelGrid, x: number, y: number, z: number): boolean {
  const x0 = Math.floor(x - PLAYER_RADIUS)
  const x1 = Math.floor(x + PLAYER_RADIUS - EPS)
  const z0 = Math.floor(z - PLAYER_RADIUS)
  const z1 = Math.floor(z + PLAYER_RADIUS - EPS)
  const y0 = Math.floor(y + EPS)
  const y1 = Math.floor(y + PLAYER_HEIGHT - EPS)
  for (let iy = y0; iy <= y1; iy++)
    for (let iz = z0; iz <= z1; iz++)
      for (let ix = x0; ix <= x1; ix++) if (g.isSolid(ix, iy, iz)) return true
  return false
}

/** Optional extra rule: false where the player may not stand (deep water, off the map). */
export type CanStand = (x: number, z: number) => boolean

function moveHorizontal(g: VoxelGrid, s: PlayerState, dx: number, dz: number, canStand?: CanStand): void {
  for (const axis of ['x', 'z'] as const) {
    const d = axis === 'x' ? dx : dz
    if (d === 0) continue
    const nx = axis === 'x' ? s.x + d : s.x
    const nz = axis === 'z' ? s.z + d : s.z
    if (canStand && !canStand(nx, nz)) continue
    if (!collides(g, nx, s.y, nz)) {
      s.x = nx
      s.z = nz
    } else if (s.onGround && !collides(g, nx, s.y + 1, nz) && !collides(g, s.x, s.y + 1, s.z)) {
      // walk up a one-block step
      s.x = nx
      s.z = nz
      s.y = Math.round(s.y) + 1
    }
  }
}

/** Advances the player by `dt` seconds. `yaw` is the camera heading; 0 faces -Z. Pure and deterministic. */
export function stepPlayer(prev: PlayerState, input: MoveInput, yaw: number, dt: number, g: VoxelGrid, canStand?: CanStand): PlayerState {
  const s = { ...prev }
  let remaining = Math.min(dt, 0.1)
  while (remaining > 0) {
    const h = Math.min(remaining, 1 / 60)
    remaining -= h

    let ix = input.strafe
    let iz = -input.forward
    const len = Math.hypot(ix, iz)
    if (len > 0) {
      ix /= len
      iz /= len
    }
    const speed = input.sprint ? SPRINT : WALK
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    moveHorizontal(g, s, (ix * cos + iz * sin) * speed * h, (-ix * sin + iz * cos) * speed * h, canStand)

    if (input.jump && s.onGround) {
      s.vy = JUMP_SPEED
      s.onGround = false
    }
    s.vy = Math.max(s.vy - GRAVITY * h, -40)
    const ny = s.y + s.vy * h
    if (!collides(g, s.x, ny, s.z)) {
      s.y = ny
      s.onGround = false
    } else if (s.vy < 0) {
      s.y = Math.floor(ny + EPS) + 1
      s.vy = 0
      s.onGround = true
    } else {
      s.vy = 0
    }
  }

  const max = WORLD_HALF - 1.5
  s.x = Math.max(-max, Math.min(max, s.x))
  s.z = Math.max(-max, Math.min(max, s.z))
  return s
}
