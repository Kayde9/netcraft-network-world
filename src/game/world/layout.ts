/**
 * The layout of the expanded Network World, as pure data. Terrain generation, structure placement, roads, the
 * minimap, the world map, discovery and teleports all read from here, so a zone only has to be described once.
 *
 * Coordinates are block coordinates: +x is east, +z is south. Rectangles are [x0, x1) by [z0, z1).
 */

export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}

export type ZoneId =
  | 'spawn-village'
  | 'osi-academy'
  | 'journey-district'
  | 'routing-district'
  | 'server-village'
  | 'dungeon'
  | 'construction-yard'
  | 'lighthouse'

export interface Zone {
  id: ZoneId
  name: string
  /** Flat ground (height 4) that buildings in this zone stand on. */
  pad: Rect
  /** CSS colour for map labels. */
  color: string
  description: string
}

export const WORLD_HALF = 64
/** Island coastline: an ellipse with these radii, so there is room east to west for the zones. */
export const ISLAND = { rx: 58, rz: 50 }
export const PLATEAU_LEVEL = 4

export const ZONES: Zone[] = [
  { id: 'spawn-village', name: 'Spawn Village', pad: { x0: -13, z0: 24, x1: 13, z1: 46 }, color: '#16a34a', description: 'Where you start. Read the welcome board for controls and nearby destinations.' },
  { id: 'osi-academy', name: 'OSI Academy', pad: { x0: -34, z0: -44, x1: 36, z1: -22 }, color: '#6366f1', description: 'The seven-layer tower, the Application Tower and the Transport Station.' },
  { id: 'journey-district', name: 'Packet Journey District', pad: { x0: -46, z0: -20, x1: -10, z1: 6 }, color: '#d97706', description: 'Send a message from a computer through a switch and a router to a receiver.' },
  { id: 'routing-district', name: 'Routing and Switching District', pad: { x0: 22, z0: -20, x1: 52, z1: 12 }, color: '#0ea5e9', description: 'The IP Routing Tower and the Ethernet Workshop.' },
  { id: 'server-village', name: 'Server Village', pad: { x0: -44, z0: 28, x1: -22, z1: 46 }, color: '#14b8a6', description: 'Servers listen on ports for requests.' },
  { id: 'dungeon', name: 'Troubleshooting Dungeon', pad: { x0: 40, z0: 26, x1: 56, z1: 42 }, color: '#dc2626', description: 'Things are broken down here.' },
  { id: 'construction-yard', name: 'Network Construction Yard', pad: { x0: 14, z0: 24, x1: 38, z1: 44 }, color: '#f59e0b', description: 'Build your own network from computers, switches, routers and cables.' },
  { id: 'lighthouse', name: 'Harbour Lighthouse', pad: { x0: -5, z0: 47, x1: 5, z1: 58 }, color: '#e11d48', description: 'A landmark on the south coast.' },
]

export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<ZoneId, Zone>

/** Where each pre-existing structure was built (its original coordinates) and how far it is moved. */
export type Offset = [dx: number, dz: number]
export const STRUCTURE_OFFSETS = {
  'osi-tower': [0, -33],
  'application-tower': [-7, -22],
  'transport-station': [8, -22],
  'routing-tower': [45, -17],
  'ethernet-workshop': [28, -2],
  'transmission-bridge': [0, 8],
  'server-village': [-24, 21],
  dungeon: [38, 17],
  'journey-plaza': [-27, 6],
} as const satisfies Record<string, Offset>

/** East-west river across the whole island, with sloped banks so a player can always walk out. */
export const RIVER_A = { z0: 14, caps: [3, 2, 1, 1, 2, 3] as const }
/** North-south river south of river A, between the spawn village and the server village. */
export const RIVER_B = { x0: -21, zFrom: 20, caps: [3, 2, 1, 1, 2, 3] as const }
export const FOOTBRIDGE = { x0: -22, x1: -15, z0: 32, z1: 35 }

export interface Hill {
  cx: number
  cz: number
  r: number
  h: number
}
/** Gentle hills (slope under one block per step, so they can be walked). */
export const HILLS: Hill[] = [
  { cx: 12, cz: 2, r: 10, h: 5 },
  { cx: 44, cz: -31, r: 12, h: 6 },
  { cx: 0, cz: -50, r: 8, h: 4 },
]
/** The watchtower stands beside the summit of the north-east hill; the summit itself is the viewing spot. */
export const WATCHTOWER = { x: 48, z: -31 }

export interface Road {
  /** Centre line as a polyline of axis-aligned segments. */
  points: Array<[number, number]>
}
export const ROAD_WIDTH = 3
export const ROADS: Road[] = [
  { points: [[0, 22], [0, 48]] },
  { points: [[0, 12], [0, -26]] },
  { points: [[0, 2], [-26, 2]] },
  { points: [[0, -6], [33, -6]] },
  { points: [[0, 10], [42, 10]] },
  { points: [[-22, -26], [24, -26]] },
  { points: [[0, 34], [14, 34]] },
  { points: [[0, 33], [-40, 33]] },
  { points: [[0, 22], [47, 22], [47, 30]] },
]

/** A place the player can discover once for a small XP reward, and teleport to afterwards. */
export interface Location {
  id: string
  name: string
  /** A standable spot, also the teleport destination and the map marker. */
  spot: [x: number, z: number]
  /** Discovered when the player comes this close. */
  radius: number
  xp: number
  zone: ZoneId | null
  blurb: string
}

export const LOCATIONS: Location[] = [
  { id: 'spawn-village', name: 'Spawn Village', spot: [0.5, 36], radius: 16, xp: 10, zone: 'spawn-village', blurb: 'Home base.' },
  { id: 'osi-academy', name: 'OSI Academy', spot: [0.5, -24.5], radius: 18, xp: 15, zone: 'osi-academy', blurb: 'Seven floors, seven layers.' },
  { id: 'journey-district', name: 'Packet Journey District', spot: [-26.5, 0.2], radius: 16, xp: 15, zone: 'journey-district', blurb: 'Where messages travel.' },
  { id: 'routing-district', name: 'Routing and Switching District', spot: [33, -4], radius: 16, xp: 15, zone: 'routing-district', blurb: 'Routers and frames.' },
  { id: 'server-village', name: 'Server Village', spot: [-32.5, 33], radius: 14, xp: 15, zone: 'server-village', blurb: 'Servers listen here.' },
  { id: 'dungeon', name: 'Troubleshooting Dungeon', spot: [47.5, 28], radius: 12, xp: 15, zone: 'dungeon', blurb: 'Something is broken.' },
  { id: 'construction-yard', name: 'Network Construction Yard', spot: [15.5, 34], radius: 16, xp: 15, zone: 'construction-yard', blurb: 'Build your own network.' },
  { id: 'lighthouse', name: 'Harbour Lighthouse', spot: [0.5, 48.5], radius: 10, xp: 10, zone: 'lighthouse', blurb: 'A beacon on the south coast.' },
  { id: 'watchtower', name: 'Hilltop Watchtower', spot: [44.5, -30.5], radius: 9, xp: 10, zone: null, blurb: 'The view from the north-east hills.' },
  { id: 'stone-arch', name: 'Crossroads Arch', spot: [0.5, -12], radius: 8, xp: 10, zone: null, blurb: 'Where the main roads meet.' },
  { id: 'river-bridge', name: 'River Bridge', spot: [0.5, 11], radius: 10, xp: 10, zone: null, blurb: 'The Physical Transmission Bridge.' },
  { id: 'west-footbridge', name: 'West Footbridge', spot: [-12, 33], radius: 8, xp: 10, zone: null, blurb: 'A small crossing over the west river.' },
]

export const LOCATION_BY_ID = Object.fromEntries(LOCATIONS.map((l) => [l.id, l])) as Record<string, Location>

/** Where a new game starts. Facing north (toward the bridge). */
export const SPAWN = { x: 0.5, z: 38, yaw: 0 }

export const inRect = (r: Rect, x: number, z: number, margin = 0): boolean => x >= r.x0 - margin && x < r.x1 + margin && z >= r.z0 - margin && z < r.z1 + margin

/** Distance from a point to the centre line of a road. */
export function distanceToRoad(road: Road, x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < road.points.length - 1; i++) {
    const [ax, az] = road.points[i]
    const [bx, bz] = road.points[i + 1]
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)))
    best = Math.min(best, Math.hypot(x - (ax + t * (bx - ax)), z - (az + t * (bz - az))))
  }
  return best
}
