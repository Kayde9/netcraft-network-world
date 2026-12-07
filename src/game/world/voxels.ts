/** Sparse voxel grid. Block (x, y, z) occupies the cube [x, x+1] x [y, y+1] x [z, z+1]. */

export interface Voxel {
  x: number
  y: number
  z: number
  color: number
  /** Blocks the player. Decorative voxels are not solid. */
  solid: boolean
  /** Rendered unlit so it appears to glow (LEDs, beacons, torches). */
  glow: boolean
}

export interface VoxelOptions {
  solid?: boolean
  glow?: boolean
}

export class VoxelGrid {
  private map = new Map<number, Voxel>()

  static key(x: number, y: number, z: number): number {
    return (y * 256 + (z + 128)) * 256 + (x + 128)
  }

  set(x: number, y: number, z: number, color: number, o: VoxelOptions = {}): void {
    this.map.set(VoxelGrid.key(x, y, z), { x, y, z, color, solid: o.solid ?? true, glow: o.glow ?? false })
  }

  remove(x: number, y: number, z: number): void {
    this.map.delete(VoxelGrid.key(x, y, z))
  }

  get(x: number, y: number, z: number): Voxel | undefined {
    return this.map.get(VoxelGrid.key(x, y, z))
  }

  has(x: number, y: number, z: number): boolean {
    return this.map.has(VoxelGrid.key(x, y, z))
  }

  isSolid(x: number, y: number, z: number): boolean {
    return this.map.get(VoxelGrid.key(x, y, z))?.solid === true
  }

  get size(): number {
    return this.map.size
  }

  /** Fill [x0,x1) x [y0,y1) x [z0,z1). `hollow` only writes the outer shell and clears the inside. */
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number, o: VoxelOptions & { hollow?: boolean } = {}): void {
    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0; x < x1; x++) {
          const edge = x === x0 || x === x1 - 1 || y === y0 || y === y1 - 1 || z === z0 || z === z1 - 1
          if (o.hollow && !edge) this.remove(x, y, z)
          else this.set(x, y, z, color, o)
        }
  }

  /** Copies every voxel of `sub` into this grid, moved by (dx, dz). Used to build a structure at its original
   * coordinates and then place it anywhere on the island. */
  merge(sub: VoxelGrid, dx: number, dz: number): void {
    for (const v of sub.map.values()) this.set(v.x + dx, v.y, v.z + dz, v.color, { solid: v.solid, glow: v.glow })
  }

  /** Smallest box [x0, x1) by [z0, z1) containing every voxel above `minY`. */
  bounds(minY = 0): { x0: number; x1: number; z0: number; z1: number } | null {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const v of this.map.values()) {
      if (v.y < minY) continue
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x + 1); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z + 1)
    }
    return x0 === Infinity ? null : { x0, x1, z0, z1 }
  }

  /** Voxels with at least one exposed face. Fully enclosed blocks are never drawn. */
  visible(): Voxel[] {
    const out: Voxel[] = []
    for (const v of this.map.values()) {
      if (
        !this.has(v.x + 1, v.y, v.z) || !this.has(v.x - 1, v.y, v.z) ||
        !this.has(v.x, v.y + 1, v.z) || !this.has(v.x, v.y - 1, v.z) ||
        !this.has(v.x, v.y, v.z + 1) || !this.has(v.x, v.y, v.z - 1)
      )
        out.push(v)
    }
    return out
  }
}

/** Original block palette (hex RGB). */
export const C = {
  grass: 0x5fae3a,
  grassDark: 0x4f9632,
  dirt: 0x8a5a35,
  stone: 0x8c8c92,
  stoneDark: 0x5b5b66,
  stoneLight: 0xcbd5e1,
  sand: 0xe2cf8a,
  path: 0xc9a66b,
  wood: 0x9a6a3a,
  planks: 0xc28e4f,
  leaves: 0x3f8f35,
  brick: 0xb4533c,
  glass: 0x9bd6f5,
  white: 0xf1f5f9,
  gold: 0xf5c542,
  iron: 0xa8afb8,
  night: 0x1e293b,
  server: 0x334155,
  red: 0xe5484d,
  green: 0x30c75e,
  blue: 0x3b82f6,
  orange: 0xf97316,
  yellow: 0xfde047,
  cyan: 0x22d3ee,
} as const
