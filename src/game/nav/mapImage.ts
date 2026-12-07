import { WORLD_HALF } from '../world/layout'
import { WATER_Y } from '../world/terrain'
import { getWorld, type World } from '../world/world'

/** One pixel per block, so the map is a true top-down picture of the island, buildings, roads and trees included. */
export const MAP_SIZE = WORLD_HALF * 2

const WATER = [61, 143, 224]
const DEEP = [34, 100, 170]

/** Builds the RGBA pixels of the map from the voxels that are actually drawn. Pure and deterministic. */
export function buildMapPixels(world: World): Uint8ClampedArray {
  const top = new Int16Array(MAP_SIZE * MAP_SIZE).fill(-1)
  const color = new Int32Array(MAP_SIZE * MAP_SIZE)
  for (const list of [world.lit, world.glow])
    for (const v of list) {
      const px = v.x + WORLD_HALF
      const pz = v.z + WORLD_HALF
      if (px < 0 || pz < 0 || px >= MAP_SIZE || pz >= MAP_SIZE) continue
      const i = pz * MAP_SIZE + px
      if (v.y > top[i]) {
        top[i] = v.y
        color[i] = v.color
      }
    }
  const out = new Uint8ClampedArray(MAP_SIZE * MAP_SIZE * 4)
  for (let i = 0; i < MAP_SIZE * MAP_SIZE; i++) {
    let r: number, g: number, b: number
    if (top[i] < 0) {
      ;[r, g, b] = DEEP
    } else {
      const c = color[i]
      r = (c >> 16) & 255
      g = (c >> 8) & 255
      b = c & 255
      if (top[i] + 1 <= WATER_Y + 0.5) {
        // seabed and river bed: tinted by the water above
        r = r * 0.35 + WATER[0] * 0.65
        g = g * 0.35 + WATER[1] * 0.65
        b = b * 0.35 + WATER[2] * 0.65
      } else {
        const shade = Math.max(0.8, Math.min(1.2, 0.9 + 0.03 * (top[i] - 3)))
        r *= shade
        g *= shade
        b *= shade
      }
    }
    out[i * 4] = r
    out[i * 4 + 1] = g
    out[i * 4 + 2] = b
    out[i * 4 + 3] = 255
  }
  return out
}

let cached: Uint8ClampedArray | null = null
export function getMapPixels(): Uint8ClampedArray {
  return (cached ??= buildMapPixels(getWorld()))
}

/** World coordinates to map pixel coordinates (fractional). */
export const toMap = (x: number, z: number): [number, number] => [x + WORLD_HALF, z + WORLD_HALF]
