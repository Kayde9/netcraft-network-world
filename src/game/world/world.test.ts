import { describe, expect, it } from 'vitest'
import { EYE_HEIGHT, collides, stepPlayer, type MoveInput, type PlayerState } from './physics'
import { STRUCTURES, balconyPosition, floorBase } from './structures'
import { PLATEAU, columnHeight } from './terrain'
import { VoxelGrid } from './voxels'
import { getWorld } from './world'

const idle: MoveInput = { forward: 0, strafe: 0, sprint: false, jump: false }
const flat = () => {
  const g = new VoxelGrid()
  g.fill(-10, 0, -10, 10, 4, 10, 0x777777)
  return g
}
const at = (x: number, y: number, z: number): PlayerState => ({ x, y, z, vy: 0, onGround: false })
const run = (s: PlayerState, i: MoveInput, yaw: number, secs: number, g: VoxelGrid) => {
  for (let t = 0; t < secs * 60; t++) s = stepPlayer(s, i, yaw, 1 / 60, g)
  return s
}

describe('physics', () => {
  it('falls and lands on the ground', () => {
    const s = run(at(0.5, 8, 0.5), idle, 0, 2, flat())
    expect(s.y).toBe(4)
    expect(s.onGround).toBe(true)
  })
  it('walks forward (-Z at yaw 0) and strafes right (+X)', () => {
    const g = flat()
    const f = run(at(0.5, 4, 0.5), { ...idle, forward: 1 }, 0, 1, g)
    expect(f.z).toBeLessThan(-3)
    expect(Math.abs(f.x - 0.5)).toBeLessThan(0.01)
    const r = run(at(0.5, 4, 0.5), { ...idle, strafe: 1 }, 0, 1, g)
    expect(r.x).toBeGreaterThan(4)
  })
  it('is stopped by a two-block wall but steps up a one-block ledge', () => {
    const g = flat()
    g.fill(-10, 4, -3, 10, 6, -2, 0x999999)
    const wall = run(at(0.5, 4, 0.5), { ...idle, forward: 1 }, 0, 2, g)
    expect(wall.z).toBeGreaterThan(-2 + 0.29)
    const g2 = flat()
    g2.fill(-10, 4, -10, 10, 5, -2, 0x999999)
    const step = run(at(0.5, 4, 0.5), { ...idle, forward: 1 }, 0, 2, g2)
    expect(step.z).toBeLessThan(-3.5)
    expect(step.y).toBe(5)
  })
  it('jumps about 1.4 blocks and not twice in mid-air', () => {
    const g = flat()
    let s = run(at(0.5, 4, 0.5), idle, 0, 0.2, g)
    let peak = s.y
    for (let t = 0; t < 120; t++) {
      s = stepPlayer(s, { ...idle, jump: true }, 0, 1 / 60, g)
      peak = Math.max(peak, s.y)
    }
    expect(peak - 4).toBeGreaterThan(1.2)
    expect(peak - 4).toBeLessThan(1.6)
  })
  it('is deterministic', () => {
    const g = flat()
    const a = run(at(0.5, 6, 0.5), { ...idle, forward: 1, jump: true }, 0.7, 1.5, g)
    const b = run(at(0.5, 6, 0.5), { ...idle, forward: 1, jump: true }, 0.7, 1.5, g)
    expect(a).toEqual(b)
  })
})

describe('world', () => {
  const w = getWorld()
  it('is deterministic and lightweight', () => {
    expect(w.lit.length + w.glow.length).toBeLessThan(20000)
    expect(w.lit.length).toBeGreaterThan(2000)
  })
  it('spawns the player on solid ground with free space', () => {
    const { x, y, z } = w.spawn
    expect(collides(w.grid, x, y, z)).toBe(false)
    expect(w.grid.isSolid(Math.floor(x), y - 1, Math.floor(z))).toBe(true)
    expect(EYE_HEIGHT).toBeGreaterThan(1.5)
  })
  it('has a walkable plateau and walkable river banks', () => {
    expect(columnHeight(0, -10)).toBe(PLATEAU)
    expect([14, 15, 16, 17, 18, 19].map((z) => columnHeight(-5, z))).toEqual([3, 2, 1, 1, 2, 3])
  })
  it('every OSI balcony is a free standing spot above the previous one', () => {
    let last = 0
    for (let layer = 1; layer <= 7; layer++) {
      const p = balconyPosition(layer as 1)
      expect(collides(w.grid, p.x, p.y, p.z)).toBe(false)
      expect(w.grid.isSolid(Math.floor(p.x), p.y - 1, Math.floor(p.z))).toBe(true)
      expect(p.y).toBeGreaterThan(last)
      expect(p.y).toBe(floorBase(layer - 1) + 1)
      last = p.y
    }
  })
  it('the player can walk from spawn north over the river bridge', () => {
    let s: PlayerState = { x: w.spawn.x, y: w.spawn.y, z: w.spawn.z, vy: 0, onGround: false }
    s = run(s, { ...idle, forward: 1 }, 0, 9, w.grid)
    expect(s.z).toBeLessThan(20)
    expect(s.y).toBeGreaterThanOrEqual(PLATEAU)
  })
})

describe('packet journey plaza', () => {
  const w = getWorld()
  it('the viewpoint is free standing ground with the whole device row in front of it', async () => {
    const { JOURNEY_VIEWPOINT, JOURNEY_DEVICES } = await import('./journeyLayout')
    const v = JOURNEY_VIEWPOINT
    expect(collides(w.grid, v.x, v.y, v.z)).toBe(false)
    expect(w.grid.isSolid(Math.floor(v.x), v.y - 1, Math.floor(v.z))).toBe(true)
    expect(JOURNEY_DEVICES.map((d) => d.id)).toEqual(['sender', 'switch', 'router', 'receiver'])
    for (const d of JOURNEY_DEVICES) {
      expect(d.z).toBeLessThan(v.z)
      expect(w.grid.isSolid(Math.floor(d.x), 4, Math.floor(d.z))).toBe(true)
    }
  })
  it('the plaza is an interactable structure with a reachable approach', () => {
    const plaza = STRUCTURES.find((s) => s.id === 'journey-plaza')!
    expect(plaza.mission.title).toBe('Deliver the Data')
    expect(collides(w.grid, plaza.center[0], 4, plaza.center[1] + 4)).toBe(false)
  })
})
