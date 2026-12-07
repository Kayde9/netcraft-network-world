import { describe, expect, it } from 'vitest'
import { JOURNEY_DEVICES, JOURNEY_VIEWPOINT, plateAnchor } from './journeyLayout'
import { ISLAND, LOCATIONS, RIVER_A, RIVER_B, ROADS, SPAWN, WORLD_HALF, ZONES, distanceToRoad, inRect } from './layout'
import { EYE_HEIGHT, collides, stepPlayer, type MoveInput, type PlayerState } from './physics'
import { STRUCTURES, STRUCTURE_BOUNDS } from './structures'
import { PLATEAU, columnHeight, isLand } from './terrain'
import { reachableFrom, reachableNear, surfaceY } from './walk'
import { getWorld } from './world'
import { YARD, cellCenter, isObstacle } from './yardLayout'

const w = getWorld()
const reach = reachableFrom(w.grid, w.spawn.x, w.spawn.y, w.spawn.z)
const idle: MoveInput = { forward: 0, strafe: 0, sprint: false, jump: false }

function landColumns(): number {
  let n = 0
  for (let x = -WORLD_HALF; x < WORLD_HALF; x++) for (let z = -WORLD_HALF; z < WORLD_HALF; z++) if (columnHeight(x, z) > 0) n++
  return n
}

describe('expanded island', () => {
  it('is three to five times the area of the original 27-block island', () => {
    const original = Math.PI * 27 * 27
    const ratio = landColumns() / original
    expect(ratio).toBeGreaterThan(3)
    expect(ratio).toBeLessThan(5)
  })

  it('stays lightweight: a bounded number of drawn blocks, built quickly', () => {
    expect(w.lit.length + w.glow.length).toBeLessThan(60000)
    expect(w.glow.length).toBeLessThan(3000)
    expect(w.grid.size).toBeLessThan(120000)
  })

  it('has the eight zones, with non-overlapping flat pads', () => {
    expect(ZONES.map((z) => z.id)).toEqual(['spawn-village', 'osi-academy', 'journey-district', 'routing-district', 'server-village', 'dungeon', 'construction-yard', 'lighthouse'])
    for (const a of ZONES)
      for (const b of ZONES) {
        if (a === b) continue
        const overlap = a.pad.x0 < b.pad.x1 && b.pad.x0 < a.pad.x1 && a.pad.z0 < b.pad.z1 && b.pad.z0 < a.pad.z1
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false)
      }
    for (const z of ZONES) for (let x = z.pad.x0; x < z.pad.x1; x++) for (let c = z.pad.z0; c < z.pad.z1; c++) expect(columnHeight(x, c), `${z.id} ${x},${c}`).toBe(PLATEAU)
  })

  it('has rivers with sloped banks, hills, beaches and open sea', () => {
    expect([...Array(6)].map((_, i) => columnHeight(-5, RIVER_A.z0 + i))).toEqual([3, 2, 1, 1, 2, 3])
    expect([...Array(6)].map((_, i) => columnHeight(RIVER_B.x0 + i, 40))).toEqual([3, 2, 1, 1, 2, 3])
    expect(columnHeight(12, 2)).toBe(7)
    expect(columnHeight(44, -31)).toBe(8)
    expect(columnHeight(0, -50)).toBe(6)
    expect(columnHeight(-ISLAND.rx - 2, 0)).toBe(0)
    expect(columnHeight(0, 30)).toBe(PLATEAU)
  })

  it('terrain is deterministic', () => {
    const sample = (): number[] => [...Array(200)].map((_, i) => columnHeight((i * 7) % 120 - 60, (i * 13) % 120 - 60))
    expect(sample()).toEqual(sample())
  })

  it('relocated structures keep a clear gap of at least six blocks between them', () => {
    const entries = Object.entries(STRUCTURE_BOUNDS)
    expect(entries.length).toBe(9)
    for (const [ida, a] of entries)
      for (const [idb, b] of entries) {
        if (ida >= idb) continue
        const gapX = Math.max(a!.x0 - b!.x1, b!.x0 - a!.x1)
        const gapZ = Math.max(a!.z0 - b!.z1, b!.z0 - a!.z1)
        expect(Math.max(gapX, gapZ), `${ida} and ${idb}`).toBeGreaterThanOrEqual(6)
      }
  })

  it('every structure stands inside its own zone pad', () => {
    const home: Record<string, string> = { 'osi-tower': 'osi-academy', 'application-tower': 'osi-academy', 'transport-station': 'osi-academy', 'routing-tower': 'routing-district', 'ethernet-workshop': 'routing-district', 'server-village': 'server-village', dungeon: 'dungeon', 'journey-plaza': 'journey-district' }
    for (const [id, zone] of Object.entries(home)) {
      const b = STRUCTURE_BOUNDS[id as keyof typeof STRUCTURE_BOUNDS]!
      const pad = ZONES.find((z) => z.id === zone)!.pad
      expect(b.x0 >= pad.x0 && b.x1 <= pad.x1 && b.z0 >= pad.z0 && b.z1 <= pad.z1, id).toBe(true)
    }
  })
})

describe('reachability and clearance', () => {
  it('the spawn point is free, grounded and in the spawn village', () => {
    expect(collides(w.grid, w.spawn.x, w.spawn.y, w.spawn.z)).toBe(false)
    expect(w.grid.isSolid(Math.floor(w.spawn.x), w.spawn.y - 1, Math.floor(w.spawn.z))).toBe(true)
    expect(inRect(ZONES[0].pad, SPAWN.x, SPAWN.z)).toBe(true)
    expect(EYE_HEIGHT).toBeGreaterThan(1.5)
  })

  it('walking from spawn reaches a large part of the island', () => {
    expect(reach.columns.size).toBeGreaterThan(landColumns() * 0.7)
  })

  it('every interactive structure can be reached on foot, with open space around its entrance', () => {
    expect(STRUCTURES).toHaveLength(11)
    for (const s of STRUCTURES) {
      expect(reachableNear(reach, s.center[0], s.center[1], s.radius), s.id).toBe(true)
      let open = 0
      for (let dx = -s.radius; dx <= s.radius; dx++) for (let dz = -s.radius; dz <= s.radius; dz++) if (Math.hypot(dx, dz) < s.radius && reach.columns.has(`${Math.floor(s.center[0]) + dx},${Math.floor(s.center[1]) + dz}`)) open++
      expect(open, `${s.id} has room to stand`).toBeGreaterThan(30)
    }
  })

  it('every discoverable location and teleport spot is reachable, free and standable', () => {
    for (const l of LOCATIONS) {
      const [x, z] = l.spot
      expect(reach.columns.has(`${Math.floor(x)},${Math.floor(z)}`), `${l.id} reachable`).toBe(true)
      expect(isLand(x, z), `${l.id} on land`).toBe(true)
      const y = surfaceY(w.grid, Math.floor(x), Math.floor(z))
      expect(y, `${l.id} has ground`).not.toBeNull()
      expect(collides(w.grid, x, y!, z), `${l.id} is free`).toBe(false)
    }
  })

  it('the journey route, its walkway and its viewpoint are reachable', () => {
    const v = JOURNEY_VIEWPOINT
    expect(reach.columns.has(`${Math.floor(v.x)},${Math.floor(v.z)}`)).toBe(true)
    for (const d of JOURNEY_DEVICES) {
      const a = plateAnchor(d)
      expect(reach.columns.has(`${Math.floor(a.x)},${Math.floor(a.z)}`), d.id).toBe(true)
    }
  })

  it('the yard gate opens onto a reachable grid; only boulder cells are blocked', () => {
    expect(reach.columns.has(`${YARD.fence.x0 + 1},${YARD.gate.z0 + 1}`)).toBe(true)
    for (let cx = 0; cx < YARD.cols; cx++)
      for (let cz = 0; cz < YARD.rows; cz++) {
        const c = cellCenter(cx, cz)
        if (isObstacle(cx, cz)) expect(w.grid.isSolid(Math.floor(c.x), PLATEAU, Math.floor(c.z)), `boulder ${cx},${cz}`).toBe(true)
        else expect(w.grid.isSolid(Math.floor(c.x), PLATEAU, Math.floor(c.z)), `free cell ${cx},${cz}`).toBe(false)
      }
  })

  it('roads join the zones: painted gravel, and no structure stands on a road', () => {
    let painted = 0
    for (const r of ROADS) {
      const [x, z] = r.points[0]
      if (w.grid.get(x, PLATEAU - 1, z)) painted++
    }
    expect(painted).toBe(ROADS.length)
    for (const [id, b] of Object.entries(STRUCTURE_BOUNDS)) {
      for (const r of ROADS) {
        const d = distanceToRoad(r, (b!.x0 + b!.x1) / 2, (b!.z0 + b!.z1) / 2)
        expect(d, `${id} sits on a road`).toBeGreaterThan(1.5)
      }
    }
  })

  it('a player simulation walks the main road north from spawn across the bridge and on to the academy', () => {
    let s: PlayerState = { x: w.spawn.x, y: w.spawn.y, z: w.spawn.z, vy: 0, onGround: false }
    for (let i = 0; i < 60 * 20; i++) s = stepPlayer(s, { ...idle, forward: 1 }, 0, 1 / 60, w.grid, isLand)
    expect(s.z).toBeLessThan(0)
    expect(Math.abs(s.x - w.spawn.x)).toBeLessThan(1)
  })

  it('the player cannot walk out into deep water', () => {
    let s: PlayerState = { x: 0.5, y: PLATEAU, z: 52, vy: 0, onGround: false }
    for (let i = 0; i < 60 * 12; i++) s = stepPlayer(s, { ...idle, forward: -1 }, 0, 1 / 60, w.grid, isLand)
    expect(isLand(s.x, s.z)).toBe(true)
  })
})
