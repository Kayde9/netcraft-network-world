import { LOCATIONS, LOCATION_BY_ID, SPAWN, type Location } from '../world/layout'
import type { Quest } from '../progress/progression'
import { PLATEAU } from '../world/terrain'
import { surfaceY } from '../world/walk'
import { getWorld } from '../world/world'
import { gameStore, startPlaying } from '../store'

/** The player's pose, written every frame by the player controller and read by the minimap and arrows without re-rendering React. */
export const playerPose = { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw }

export interface Destination {
  locationId: string
  name: string
  x: number
  z: number
  /** What the player is going there to do. */
  purpose: string
}

/** Which place a mission is played in. Construction missions are played in the yard, case and journey missions in the district. */
export function locationForMission(id: string): string {
  if (['build-two-pc', 'build-switch', 'config-subnet', 'build-router', 'diagnose-cable', 'repair-ip'].includes(id)) return 'construction-yard'
  if (id === 'deliver-the-data' || id.startsWith('fix-')) return 'journey-district'
  return 'osi-academy'
}

/** Where the active quest takes place, or null when everything is done. */
export function destinationFor(quest: Quest): Destination | null {
  let locationId: string
  let purpose: string
  if (quest.kind === 'mission') {
    locationId = locationForMission(quest.mission.id)
    purpose = quest.mission.title
  } else if (quest.kind === 'floor') {
    locationId = 'osi-academy'
    purpose = `Tower floor ${quest.layer} challenge`
  } else return null
  const loc = LOCATION_BY_ID[locationId]
  return { locationId, name: loc.name, x: loc.spot[0], z: loc.spot[1], purpose }
}

export interface Bearing {
  /** Horizontal distance in blocks. */
  distance: number
  /** Angle from straight ahead in radians: positive means the target is to the left. */
  relative: number
}

/** Direction and distance to a target. Yaw 0 faces -Z, and a larger yaw turns left. */
export function bearingTo(px: number, pz: number, yaw: number, tx: number, tz: number): Bearing {
  const dx = tx - px
  const dz = tz - pz
  let rel = Math.atan2(-dx, -dz) - yaw
  while (rel > Math.PI) rel -= 2 * Math.PI
  while (rel <= -Math.PI) rel += 2 * Math.PI
  return { distance: Math.hypot(dx, dz), relative: rel }
}

/** Places whose discovery radius contains the point and that have not been discovered yet. */
export function undiscoveredNear(x: number, z: number, isDiscovered: (id: string) => boolean): Location[] {
  return LOCATIONS.filter((l) => !isDiscovered(l.id) && Math.hypot(l.spot[0] - x, l.spot[1] - z) <= l.radius)
}

/** Places the player can teleport to: the spawn village always, and every other place once it has been discovered. */
export function teleportable(discovered: (id: string) => boolean): Location[] {
  return LOCATIONS.filter((l) => l.id === 'spawn-village' || discovered(l.id))
}

/** Standing height at a place's spot. */
export function spotY(l: Location): number {
  return surfaceY(getWorld().grid, Math.floor(l.spot[0]), Math.floor(l.spot[1])) ?? PLATEAU
}

/** Moves the player to a place. Must be called from a click handler so that pointer lock can be re-requested. */
export function teleportToLocation(id: string): boolean {
  const l = LOCATION_BY_ID[id]
  if (!l) return false
  gameStore.teleportTo(l.spot[0], spotY(l), l.spot[1], { yaw: id === 'spawn-village' ? SPAWN.yaw : 0, pitch: 0 })
  startPlaying()
  return true
}
