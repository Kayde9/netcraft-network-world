import { describe, expect, it } from 'vitest'
import { emptyProgress, nextQuest } from '../progress/progression'
import { LOCATIONS, LOCATION_BY_ID, SPAWN, WORLD_HALF } from '../world/layout'
import { PLATEAU } from '../world/terrain'
import { collides } from '../world/physics'
import { getWorld } from '../world/world'
import { MAP_SIZE, buildMapPixels, toMap } from './mapImage'
import { bearingTo, destinationFor, locationForMission, spotY, teleportable, undiscoveredNear } from './nav'

describe('bearing and distance', () => {
  it('a target straight ahead (north at yaw 0) is at zero relative angle', () => {
    const b = bearingTo(0, 0, 0, 0, -10)
    expect(b.distance).toBeCloseTo(10)
    expect(b.relative).toBeCloseTo(0)
  })
  it('east is to the right and west to the left when facing north', () => {
    expect(bearingTo(0, 0, 0, 10, 0).relative).toBeCloseTo(-Math.PI / 2)
    expect(bearingTo(0, 0, 0, -10, 0).relative).toBeCloseTo(Math.PI / 2)
    expect(Math.abs(bearingTo(0, 0, 0, 0, 10).relative)).toBeCloseTo(Math.PI)
  })
  it('turning toward the target brings the relative angle to zero', () => {
    // facing west (yaw +90 degrees) a target to the west is straight ahead
    expect(bearingTo(0, 0, Math.PI / 2, -10, 0).relative).toBeCloseTo(0)
  })
  it('always returns an angle within one half turn', () => {
    for (let yaw = -7; yaw <= 7; yaw += 0.7) {
      const r = bearingTo(3, 4, yaw, -8, 9).relative
      expect(r).toBeGreaterThan(-Math.PI - 1e-9)
      expect(r).toBeLessThanOrEqual(Math.PI + 1e-9)
    }
  })
})

describe('mission destinations', () => {
  it('sends each kind of mission to the place it is played in', () => {
    expect(locationForMission('osi-explorer')).toBe('osi-academy')
    expect(locationForMission('model-mapper')).toBe('osi-academy')
    expect(locationForMission('deliver-the-data')).toBe('journey-district')
    expect(locationForMission('fix-ip')).toBe('journey-district')
    for (const id of ['build-two-pc', 'build-switch', 'config-subnet', 'build-router', 'diagnose-cable', 'repair-ip']) expect(locationForMission(id)).toBe('construction-yard')
  })
  it('the first quest points at the academy, and every destination is a real place', () => {
    const d = destinationFor(nextQuest(emptyProgress()))!
    expect(d.locationId).toBe('osi-academy')
    expect(LOCATION_BY_ID[d.locationId].name).toBe(d.name)
    expect([d.x, d.z]).toEqual(LOCATION_BY_ID[d.locationId].spot)
    for (const id of ['osi-explorer', 'deliver-the-data', 'fix-cable', 'build-router']) expect(LOCATION_BY_ID[locationForMission(id)]).toBeDefined()
  })
  it('there is no destination when nothing is left to do', () => {
    expect(destinationFor({ kind: 'done' })).toBeNull()
  })
})

describe('discovery and teleport', () => {
  it('spawn discovers the spawn village immediately and nothing else', () => {
    const near = undiscoveredNear(SPAWN.x, SPAWN.z, () => false).map((l) => l.id)
    expect(near).toContain('spawn-village')
    expect(near).not.toContain('osi-academy')
  })
  it('already discovered places are not reported again', () => {
    expect(undiscoveredNear(SPAWN.x, SPAWN.z, (id) => id === 'spawn-village').map((l) => l.id)).not.toContain('spawn-village')
  })
  it('each place is discovered where you would expect, and only there', () => {
    for (const l of LOCATIONS) expect(undiscoveredNear(l.spot[0], l.spot[1], () => false).map((x) => x.id)).toContain(l.id)
    expect(undiscoveredNear(-60, 0, () => false)).toEqual([])
  })
  it('teleporting needs a discovered place, except the way home', () => {
    expect(teleportable(() => false).map((l) => l.id)).toEqual(['spawn-village'])
    const some = teleportable((id) => id === 'dungeon' || id === 'lighthouse').map((l) => l.id)
    expect(some).toEqual(['spawn-village', 'dungeon', 'lighthouse'])
    expect(teleportable(() => true)).toHaveLength(LOCATIONS.length)
  })
  it('every teleport destination is safe: grounded, with room for the player', () => {
    const w = getWorld()
    for (const l of LOCATIONS) {
      const y = spotY(l)
      expect(y, l.id).toBeGreaterThanOrEqual(PLATEAU - 3)
      expect(collides(w.grid, l.spot[0], y, l.spot[1]), l.id).toBe(false)
      expect(w.grid.isSolid(Math.floor(l.spot[0]), y - 1, Math.floor(l.spot[1])), l.id).toBe(true)
    }
  })
})

describe('map image', () => {
  const pixels = buildMapPixels(getWorld())
  const at = (x: number, z: number): [number, number, number] => {
    const [px, pz] = toMap(Math.floor(x), Math.floor(z))
    const i = (pz * MAP_SIZE + px) * 4
    return [pixels[i], pixels[i + 1], pixels[i + 2]]
  }
  it('is one pixel per block, fully opaque, and deterministic', () => {
    expect(pixels.length).toBe(MAP_SIZE * MAP_SIZE * 4)
    expect(MAP_SIZE).toBe(WORLD_HALF * 2)
    for (let i = 3; i < pixels.length; i += 4 * 997) expect(pixels[i]).toBe(255)
    expect(Array.from(buildMapPixels(getWorld()).slice(0, 4000))).toEqual(Array.from(pixels.slice(0, 4000)))
  })
  it('shows land as land and open sea as water', () => {
    const [r, g, b] = at(SPAWN.x, 30)
    expect(g).toBeGreaterThan(b * 0.6) // green or brown ground, not blue
    expect(at(-60, 0)[2]).toBeGreaterThan(150) // deep water is blue
    expect(at(-60, 0)[0]).toBeLessThan(80)
    expect(r).toBeDefined()
  })
  it('shows a river as water inside the island', () => {
    const [r, , b] = at(-5, 16)
    expect(b).toBeGreaterThan(r)
  })
})
