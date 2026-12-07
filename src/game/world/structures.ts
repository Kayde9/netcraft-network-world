import { LAYER_STYLES } from '../../simulation/layers'
import type { LayerNumber } from '../../simulation/types'
import { JOURNEY_CENTER, JOURNEY_LOCAL_Z } from './journeyLayout'
import { FOOTBRIDGE, ROADS, ROAD_WIDTH, STRUCTURE_OFFSETS, WATCHTOWER, ZONES, distanceToRoad, inRect, type Rect } from './layout'
import { PLATEAU, columnHeight } from './terrain'
import { YARD } from './yardLayout'
import { C, VoxelGrid } from './voxels'

export type StructureId =
  | 'osi-tower'
  | 'application-tower'
  | 'transport-station'
  | 'routing-tower'
  | 'ethernet-workshop'
  | 'transmission-bridge'
  | 'server-village'
  | 'dungeon'
  | 'journey-plaza'
  | 'spawn-village'
  | 'construction-yard'

export interface StructureDef {
  id: StructureId
  name: string
  /** Position on the ground plane (x, z) used for interaction distance and the floating label. */
  center: [number, number]
  labelY: number
  /** Player can interact when closer than this (blocks, horizontal). */
  radius: number
  /** CSS colour used by labels and panels. */
  accent: string
  layerTag: string
  concept: string
  keyFacts: string[]
  mission: { title: string; summary: string; phase: number }
}

export const STRUCTURES: StructureDef[] = [
  {
    id: 'osi-tower',
    name: 'OSI Layer Tower',
    center: [0.5, -1.5],
    labelY: 34,
    radius: 10,
    accent: '#6366f1',
    layerTag: 'Layers 1 to 7',
    concept: 'Seven floors, one per OSI layer. Each floor explains what its layer does, which protocols live there, and what its data unit is called.',
    keyFacts: ['Layer 7 is at the top, Layer 1 at the bottom', 'Data moves down the tower when sending and up when receiving', 'Each layer only talks to the layer above and below it'],
    mission: { title: 'Climb the tower', summary: 'Visit every floor.', phase: 1 },
  },
  {
    id: 'application-tower',
    name: 'Application Tower',
    center: [-13.5, -8.5],
    labelY: 22,
    radius: 8,
    accent: '#6366f1',
    layerTag: 'Layer 7',
    concept: 'Where programs meet the network. Browsers, mail clients and resolvers create the messages that the lower layers carry.',
    keyFacts: ['HTTP carries web requests, DNS resolves names, SMTP sends mail', 'The application decides what the message means', 'TLS and encoding are handled by libraries used by the application, not by a separate TCP/IP layer'],
    mission: { title: 'Compose a message', summary: 'Write the message that Computer A will send.', phase: 3 },
  },
  {
    id: 'transport-station',
    name: 'Transport Station',
    center: [14.5, -8.5],
    labelY: 13,
    radius: 9,
    accent: '#2563eb',
    layerTag: 'Layer 4',
    concept: 'Two gates, two delivery styles. TCP is the careful gate: connections, sequence numbers and acknowledgments. UDP is the fast gate: just send it.',
    keyFacts: ['Ports identify the receiving program', 'TCP segments are numbered, acknowledged and retransmitted', 'UDP datagrams carry only ports, length and a checksum'],
    mission: { title: 'Pick a gate', summary: 'Choose TCP or UDP for the delivery mission.', phase: 3 },
  },
  {
    id: 'routing-tower',
    name: 'IP Routing Tower',
    center: [-14.5, 4.5],
    labelY: 20,
    radius: 8,
    accent: '#0ea5e9',
    layerTag: 'Layer 3',
    concept: 'Routers read destination IP addresses and choose the next hop. The gravel paths on the ground are routes between networks.',
    keyFacts: ['IP addresses are logical and stay the same end to end', 'A subnet is a group of addresses reachable without a router', 'Each router lowers the TTL and builds a new frame for the next link'],
    mission: { title: 'Route between subnets', summary: 'Configure a router so two networks can talk.', phase: 4 },
  },
  {
    id: 'ethernet-workshop',
    name: 'Ethernet Workshop',
    center: [14.5, 5.5],
    labelY: 14,
    radius: 8,
    accent: '#d9774a',
    layerTag: 'Layer 2',
    concept: 'Frames are built here. Ethernet adds MAC addresses and a CRC trailer so the next device on the same link can detect damage.',
    keyFacts: ['MAC addresses only matter on one local link', 'Switches forward frames by destination MAC address', 'The FCS (CRC-32) lets a receiver discard corrupted frames'],
    mission: { title: 'Build a frame', summary: 'Assemble an Ethernet frame and spot a corrupted one.', phase: 3 },
  },
  {
    id: 'transmission-bridge',
    name: 'Physical Transmission Bridge',
    center: [0.5, 9],
    labelY: 9,
    radius: 9,
    accent: '#64748b',
    layerTag: 'Layer 1',
    concept: 'Beneath all the headers there are only signals. The physical layer turns bits into voltages, light or radio waves and carries them across a medium.',
    keyFacts: ['Cables, connectors and signal encoding live at Layer 1', 'The physical layer does not know what the bits mean', 'Interference can flip bits, which higher layers must detect'],
    mission: { title: 'Cross the bridge', summary: 'Follow a frame as it becomes bits on the wire.', phase: 3 },
  },
  {
    id: 'server-village',
    name: 'Server Village',
    center: [-8.5, 16.5],
    labelY: 10,
    radius: 9,
    accent: '#14b8a6',
    layerTag: 'Servers and services',
    concept: 'Servers listen on ports for requests. A server is reachable only if its address is right, a route exists and something is listening.',
    keyFacts: ['Web servers usually listen on TCP port 80 or 443', 'DNS servers listen on port 53', 'A closed port answers with a refusal, a missing host answers with silence'],
    mission: { title: 'Build the network', summary: 'Place computers, switches and routers, then test connectivity.', phase: 4 },
  },
  {
    id: 'dungeon',
    name: 'Network Troubleshooting Dungeon',
    center: [9.5, 16.5],
    labelY: 10,
    radius: 8,
    accent: '#dc2626',
    layerTag: 'Troubleshooting',
    concept: 'Things are broken down here. Find which layer is failing, read the clues, repair the configuration and try again.',
    keyFacts: ['Wrong IP, wrong subnet, missing route, closed port, packet loss and corrupted frames each leave different clues', 'Work upward from the Physical layer or downward from the Application layer', 'Packets here are simulated, never captured from a real network'],
    mission: { title: 'Packet Detective', summary: 'Inspect simulated packets and fix network faults.', phase: 4 },
  },
]

STRUCTURES.push({
  id: 'journey-plaza',
  name: 'Packet Journey Plaza',
  center: [JOURNEY_CENTER.x, JOURNEY_CENTER.z],
  labelY: 17,
  radius: 13,
  accent: '#d97706',
  layerTag: 'Mission: Deliver the Data',
  concept: 'A walkable route of four devices joined by cables: a sender computer, a switch, a router and a receiver computer. Send a message and watch it become a frame, cross the network and turn back into your message.',
  keyFacts: ['The sender wraps the message in a transport header, an IP header and an Ethernet frame', 'The switch forwards by MAC address; the router builds a brand-new frame for the next network', 'The receiver strips each layer in reverse order'],
  mission: { title: 'Deliver the Data', summary: 'Transmit a message and follow it to the receiver.', phase: 3 },
})

STRUCTURES.push(
  {
    id: 'spawn-village',
    name: 'Welcome Board',
    center: [5, 31],
    labelY: 8,
    radius: 10,
    accent: '#16a34a',
    layerTag: 'Start here',
    concept: 'The welcome board explains the controls and points to each destination on the island.',
    keyFacts: ['Walk north across the River Bridge to reach the OSI Academy', 'Press G for the world map and N for the minimap', 'Discover every place on the island for a small XP reward'],
    mission: { title: 'Find your first mission', summary: 'Open the mission list with M.', phase: 4 },
  },
  {
    id: 'construction-yard',
    name: 'Network Construction Yard',
    center: [YARD.centerX, YARD.centerZ],
    labelY: 9,
    radius: 22,
    accent: '#f59e0b',
    layerTag: 'Build your own network',
    concept: 'A fenced yard with a grid. Place computers, switches and routers, connect them with cables, configure them and test whether they can talk.',
    keyFacts: ['Building is only possible inside the yard, so the rest of the world is safe', 'A switch joins devices on the same subnet; a router joins different subnets', 'Every test is simulated deterministically and shows where a message fails'],
    mission: { title: 'Build a network', summary: 'Complete the construction missions.', phase: 4 },
  },
)

// Pre-existing structures were built at their original coordinates and are moved to their place in the world.
for (const s of STRUCTURES) {
  const off = (STRUCTURE_OFFSETS as Record<string, readonly [number, number]>)[s.id]
  if (off && s.id !== 'journey-plaza') s.center = [s.center[0] + off[0], s.center[1] + off[1]]
}

export const STRUCTURE_BY_ID = Object.fromEntries(STRUCTURES.map((s) => [s.id, s])) as Record<StructureId, StructureDef>

/* ----------------------------- OSI tower geometry ----------------------------- */

const [TDX, TDZ] = STRUCTURE_OFFSETS['osi-tower']
/** The tower in the coordinates the builder uses. */
const TOWER_LOCAL = { x0: -3, x1: 4, z0: -5, z1: 2, floorHeight: 4, base: PLATEAU }
/** The tower in the world. */
export const TOWER = { x0: TOWER_LOCAL.x0 + TDX, x1: TOWER_LOCAL.x1 + TDX, z0: TOWER_LOCAL.z0 + TDZ, z1: TOWER_LOCAL.z1 + TDZ, floorHeight: 4, base: PLATEAU }
/** Block y where floor i (0 = Layer 1) starts. */
export const floorBase = (i: number): number => TOWER_LOCAL.base + i * TOWER_LOCAL.floorHeight
/** Standing position on the balcony of the given layer. */
export function balconyPosition(layer: LayerNumber): { x: number; y: number; z: number } {
  return { x: 0.5 + TDX, y: floorBase(layer - 1) + 1, z: 3.0 + TDZ }
}

const hexToInt = (hex: string) => parseInt(hex.slice(1), 16)
export const layerColor = (n: LayerNumber): number => hexToInt(LAYER_STYLES[n].dot)
/** Same colour as a CSS string. Use this for DOM styles; `layerColor` is for three.js and the voxel grid. */
export const layerCss = (n: LayerNumber): string => LAYER_STYLES[n].dot

function foundation(g: VoxelGrid, x0: number, z0: number, x1: number, z1: number): void {
  g.fill(x0, 0, z0, x1, PLATEAU, z1, C.dirt)
}

function buildTower(g: VoxelGrid): void {
  const { x0, x1, z0, z1 } = TOWER_LOCAL
  foundation(g, x0 - 1, z0 - 1, x1 + 1, z1 + 3)
  for (let i = 0; i < 7; i++) {
    const layer = (i + 1) as LayerNumber
    const y = floorBase(i)
    g.fill(x0, y, z0, x1, y + 4, z1, layerColor(layer), { hollow: true })
    g.fill(x0, y, z0, x1, y + 1, z1, C.stoneDark, { hollow: true })
    // windows on all four faces
    for (const wx of [-1, 2]) {
      g.set(wx, y + 2, z1 - 1, C.glass, { glow: true })
      g.set(wx, y + 2, z0, C.glass, { glow: true })
    }
    for (const wz of [-3, 0]) {
      g.set(x0, y + 2, wz, C.glass, { glow: true })
      g.set(x1 - 1, y + 2, wz, C.glass, { glow: true })
    }
    // balcony with a railing on its three open sides
    g.fill(-2, y, z1, 3, y + 1, z1 + 3, C.planks)
    g.fill(-2, y + 1, z1 + 2, 3, y + 2, z1 + 3, C.wood)
    g.fill(-2, y + 1, z1, -1, y + 2, z1 + 3, C.wood)
    g.fill(2, y + 1, z1, 3, y + 2, z1 + 3, C.wood)
  }
  const top = floorBase(7)
  g.fill(x0 - 1, top, z0 - 1, x1 + 1, top + 1, z1 + 1, C.stoneDark)
  for (const [cx, cz] of [[x0 - 1, z0 - 1], [x1, z0 - 1], [x0 - 1, z1], [x1, z1]] as const) g.fill(cx, top + 1, cz, cx + 1, top + 3, cz + 1, C.stone)
  g.fill(0, top + 1, -2, 2, top + 2, 0, C.gold, { glow: true })
}

/* --------------------------------- others ---------------------------------- */

function buildApplicationTower(g: VoxelGrid): void {
  foundation(g, -16, -11, -11, -6)
  g.fill(-16, PLATEAU, -11, -11, PLATEAU + 12, -6, 0x6366f1, { hollow: true })
  g.fill(-16, PLATEAU, -11, -11, PLATEAU + 1, -6, C.stoneDark, { hollow: true })
  // browser-window screen on the south face
  g.fill(-15, 7, -7, -12, 13, -6, C.white, { glow: true })
  g.fill(-15, 12, -7, -12, 13, -6, C.blue, { glow: true })
  for (const y of [8, 10]) g.fill(-15, y, -7, -13, y + 1, -6, 0x94a3b8, { glow: true })
  g.fill(-14, PLATEAU + 12, -9, -13, PLATEAU + 17, -8, C.iron)
  g.set(-14, PLATEAU + 17, -9, C.red, { glow: true })
}

function buildTransportStation(g: VoxelGrid): void {
  foundation(g, 9, -12, 20, -6)
  g.fill(9, PLATEAU, -12, 20, PLATEAU + 1, -6, C.stoneLight)
  for (const [px, pz] of [[9, -12], [19, -12], [9, -7], [19, -7]] as const) g.fill(px, PLATEAU + 1, pz, px + 1, PLATEAU + 6, pz + 1, C.wood)
  g.fill(9, PLATEAU + 6, -12, 20, PLATEAU + 7, -6, C.planks)
  // TCP gate (blue) and UDP gate (orange)
  for (const [gx, col] of [[11, C.blue], [16, C.orange]] as const) {
    g.fill(gx, PLATEAU + 1, -10, gx + 1, PLATEAU + 5, -9, col)
    g.fill(gx + 2, PLATEAU + 1, -10, gx + 3, PLATEAU + 5, -9, col)
    g.fill(gx, PLATEAU + 5, -10, gx + 3, PLATEAU + 6, -9, col, { glow: true })
  }
  // crates beside the UDP gate: fire and forget
  g.fill(18, PLATEAU + 1, -8, 19, PLATEAU + 2, -7, C.planks)
  g.fill(18, PLATEAU + 2, -8, 19, PLATEAU + 3, -7, C.wood)
}

function buildRoutingTower(g: VoxelGrid): void {
  foundation(g, -18, 1, -11, 8)
  g.fill(-16, PLATEAU, 3, -13, PLATEAU + 11, 6, 0x0ea5e9, { hollow: true })
  g.fill(-18, PLATEAU + 11, 1, -11, PLATEAU + 12, 8, C.stoneDark)
  for (const [px, pz] of [[-18, 1], [-12, 1], [-18, 7], [-12, 7]] as const) {
    g.fill(px, PLATEAU + 12, pz, px + 1, PLATEAU + 14, pz + 1, C.stone)
    g.set(px, PLATEAU + 14, pz, C.orange, { glow: true })
  }
  g.fill(-15, PLATEAU + 12, 4, -14, PLATEAU + 15, 5, C.cyan, { glow: true })
}

function buildEthernetWorkshop(g: VoxelGrid): void {
  foundation(g, 10, 2, 19, 9)
  g.fill(10, PLATEAU, 2, 19, PLATEAU + 4, 9, C.brick, { hollow: true })
  for (let x = 11; x < 18; x++) for (let z = 3; z < 8; z++) g.remove(x, PLATEAU, z)
  // door and windows
  for (let y = PLATEAU; y < PLATEAU + 3; y++) g.remove(14, y, 8)
  for (const wx of [11, 17]) g.fill(wx, PLATEAU + 2, 8, wx + 1, PLATEAU + 4, 9, C.glass, { glow: true })
  // gabled roof
  g.fill(9, PLATEAU + 4, 1, 20, PLATEAU + 5, 10, C.planks)
  g.fill(10, PLATEAU + 5, 2, 19, PLATEAU + 6, 9, C.wood)
  g.fill(11, PLATEAU + 6, 3, 18, PLATEAU + 7, 8, C.planks)
  // interior: crafting bench and cable spools
  g.fill(11, PLATEAU, 3, 13, PLATEAU + 1, 4, C.gold)
  g.set(16, PLATEAU, 3, C.blue)
  g.set(17, PLATEAU, 3, C.orange)
  // loose cables outside, one per twisted pair colour
  const cables = [C.orange, C.green, C.blue, C.brick]
  for (let i = 0; i < 4; i++) g.fill(11 + i * 2, PLATEAU, 10, 12 + i * 2, PLATEAU + 1, 11, cables[i], { solid: false })
}

function buildBridge(g: VoxelGrid): void {
  g.fill(-2, PLATEAU - 1, 5, 3, PLATEAU, 13, C.planks)
  // supports into the river bed
  for (const z of [8, 9]) for (const x of [-2, 2]) g.fill(x, 1, z, x + 1, PLATEAU - 1, z + 1, C.wood)
  for (const x of [-2, 2]) g.fill(x, PLATEAU, 6, x + 1, PLATEAU + 1, 12, C.wood)
  for (const [x, z] of [[-2, 6], [2, 6], [-2, 11], [2, 11]] as const) g.set(x, PLATEAU + 1, z, C.yellow, { glow: true })
}

function buildServerVillage(g: VoxelGrid): void {
  foundation(g, -15, 14, -2, 19)
  const leds = [C.green, C.blue, C.red]
  ;[-14, -10, -6].forEach((x, i) => {
    g.fill(x, PLATEAU, 15, x + 3, PLATEAU + 3, 18, C.server, { hollow: true })
    g.fill(x, PLATEAU + 3, 15, x + 3, PLATEAU + 4, 18, C.stoneLight)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c += 2) g.set(x + c, PLATEAU + r, 15, leds[(i + r + c) % 3], { glow: true })
  })
  g.fill(-15, PLATEAU, 14, -2, PLATEAU + 1, 15, C.wood, { solid: false })
}

function buildDungeon(g: VoxelGrid): void {
  foundation(g, 5, 14, 14, 19)
  g.fill(5, PLATEAU, 14, 14, PLATEAU + 5, 19, C.stoneDark, { hollow: false })
  g.fill(6, PLATEAU + 5, 15, 13, PLATEAU + 6, 19, C.stone)
  g.fill(7, PLATEAU + 6, 16, 12, PLATEAU + 7, 19, C.stoneDark)
  // tunnel entrance facing the island
  for (let x = 8; x < 11; x++) for (let y = PLATEAU; y < PLATEAU + 3; y++) for (let z = 14; z < 18; z++) g.remove(x, y, z)
  for (const x of [7, 11]) g.set(x, PLATEAU + 2, 14, C.red, { glow: true })
  g.fill(9, PLATEAU, 17, 10, PLATEAU + 3, 18, C.iron, { solid: true })
}

function buildJourneyPlaza(g: VoxelGrid): void {
  const n = JOURNEY_LOCAL_Z - 1 // north row of block indices
  const s = JOURNEY_LOCAL_Z // south row of block indices
  const xMin = -14
  const xMax = 12
  foundation(g, xMin, n - 2, xMax, s + 6)
  // checkered plaza floor
  for (let x = xMin; x < xMax; x++) for (let z = n - 2; z < s + 6; z++) g.set(x, PLATEAU - 1, z, (x + z) & 1 ? C.stoneLight : 0xb6c2d1)
  // walkway along the south side of the row, with a dashed yellow route line down the middle
  for (let x = xMin; x < xMax; x++) {
    for (let z = s + 1; z <= s + 3; z++) g.set(x, PLATEAU - 1, z, C.path)
    if (x % 2 === 0) g.set(x, PLATEAU - 1, s + 2, C.yellow)
  }

  const pad = (x0: number, w: number) => g.fill(x0, PLATEAU - 1, n, x0 + w, PLATEAU, s + 1, C.stoneDark)

  /** Desk, monitor and tower PC. The tower is on the side that faces the cable. */
  const computer = (x0: number, towerEast: boolean, screen: number) => {
    pad(x0, 4)
    const mx = towerEast ? x0 : x0 + 1
    const tx = towerEast ? x0 + 3 : x0
    g.fill(mx, PLATEAU, n, mx + 3, PLATEAU + 1, s + 1, C.planks)
    for (let i = 0; i < 3; i++) g.set(mx + i, PLATEAU, s, 0x374151) // keyboard on the front of the desk
    g.fill(mx, PLATEAU + 1, n - 1, mx + 3, PLATEAU + 3, n, C.server) // monitor casing
    for (let i = 0; i < 3; i++) for (let y = PLATEAU + 1; y <= PLATEAU + 2; y++) g.set(mx + i, y, n, screen, { glow: true })
    g.set(mx + 1, PLATEAU + 2, n, 0xffffff, { glow: true }) // a line of text on the screen
    g.fill(tx, PLATEAU, n, tx + 1, PLATEAU + 3, s + 1, C.iron)
    g.set(tx, PLATEAU + 2, s, C.green, { glow: true }) // power light
    g.set(tx, PLATEAU + 1, s, 0x1f2937) // drive bay
  }
  computer(-11, true, 0x60a5fa)
  computer(6, false, 0x4ade80)

  // switch: teal box, a row of ports and activity lights
  pad(-5, 4)
  g.fill(-5, PLATEAU, n, -1, PLATEAU + 2, s + 1, 0x0f766e)
  const leds = [C.green, C.green, C.yellow, C.green]
  for (let i = 0; i < 4; i++) {
    g.set(-5 + i, PLATEAU, s, 0x0b1f1e)
    g.set(-5 + i, PLATEAU + 1, s, leds[i], { glow: true })
  }

  // router: sky-blue box with antennas
  pad(1, 3)
  g.fill(1, PLATEAU, n, 4, PLATEAU + 2, s + 1, 0x0369a1)
  for (let i = 0; i < 3; i++) {
    g.set(1 + i, PLATEAU, s, 0x082f49)
    g.set(1 + i, PLATEAU + 1, s, i === 2 ? C.orange : C.green, { glow: true })
  }
  for (const ax of [1, 3]) {
    g.fill(ax, PLATEAU + 2, n, ax + 1, PLATEAU + 4, n + 1, C.iron)
    g.set(ax, PLATEAU + 4, n, C.orange, { glow: true })
  }
}


/* ------------------------------------------------------------------------ new places */

/** A small house with a gabled roof and a door on one side. `door`: which wall faces the road. */
function house(g: VoxelGrid, x0: number, z0: number, w: number, d: number, door: 'east' | 'west' | 'south', wall: number): void {
  foundation(g, x0 - 1, z0 - 1, x0 + w + 1, z0 + d + 1)
  g.fill(x0, PLATEAU, z0, x0 + w, PLATEAU + 4, z0 + d, wall, { hollow: true })
  const mid = Math.floor(d / 2)
  const doorCells: Array<[number, number]> = door === 'east' ? [[x0 + w - 1, z0 + mid]] : door === 'west' ? [[x0, z0 + mid]] : [[x0 + Math.floor(w / 2), z0 + d - 1]]
  for (const [x, z] of doorCells) for (let y = PLATEAU; y < PLATEAU + 2; y++) g.remove(x, y, z)
  for (const wz of [z0 + 1, z0 + d - 2]) {
    g.set(x0, PLATEAU + 2, wz, C.glass, { glow: true })
    g.set(x0 + w - 1, PLATEAU + 2, wz, C.glass, { glow: true })
  }
  g.fill(x0 - 1, PLATEAU + 4, z0 - 1, x0 + w + 1, PLATEAU + 5, z0 + d + 1, C.wood)
  g.fill(x0, PLATEAU + 5, z0, x0 + w, PLATEAU + 6, z0 + d, C.planks)
  g.fill(x0 + 1, PLATEAU + 6, z0 + 1, x0 + w - 1, PLATEAU + 7, z0 + d - 1, C.wood)
}

function buildSpawnVillage(g: VoxelGrid): void {
  // houses either side of the main road, doors toward it
  house(g, -12, 26, 5, 5, 'east', C.brick)
  house(g, 8, 38, 5, 5, 'west', 0xd9a35a)
  house(g, -12, 38, 5, 5, 'east', 0xd9a35a)
  house(g, 8, 26, 5, 5, 'west', C.brick)
  // a well
  g.fill(-6, PLATEAU, 36, -3, PLATEAU + 1, 39, C.stone, { hollow: true })
  g.set(-5, PLATEAU, 37, 0x3b82f6)
  for (const [x, z] of [[-6, 36], [-4, 36], [-6, 38], [-4, 38]] as const) g.fill(x, PLATEAU + 1, z, x + 1, PLATEAU + 3, z + 1, C.wood)
  g.fill(-6, PLATEAU + 3, 36, -3, PLATEAU + 4, 39, C.planks)
  // the welcome board: a wide sign on two posts, facing south toward the spawn point
  g.fill(2, PLATEAU, 30, 3, PLATEAU + 3, 31, C.wood)
  g.fill(7, PLATEAU, 30, 8, PLATEAU + 3, 31, C.wood)
  g.fill(2, PLATEAU + 3, 30, 8, PLATEAU + 6, 31, C.planks)
  for (let x = 3; x < 7; x++) {
    g.set(x, PLATEAU + 5, 31, C.yellow, { glow: true })
    if (x % 2 === 0) g.set(x, PLATEAU + 4, 31, C.cyan, { glow: true })
    g.set(x, PLATEAU + 3, 31, x % 3 === 0 ? C.green : C.white, { glow: true })
  }
}

function buildYard(g: VoxelGrid): void {
  const { fence, floor, cell, gridX0, gridZ0, gate } = YARD
  foundation(g, fence.x0, fence.z0, fence.x1, fence.z1)
  // gravel border and checkered grid floor: each 2x2 square is one placement cell
  for (let x = fence.x0; x < fence.x1; x++) for (let z = fence.z0; z < fence.z1; z++) g.set(x, PLATEAU - 1, z, C.path)
  for (let x = floor.x0; x < floor.x1; x++)
    for (let z = floor.z0; z < floor.z1; z++) g.set(x, PLATEAU - 1, z, (Math.floor((x - gridX0) / cell) + Math.floor((z - gridZ0) / cell)) & 1 ? 0x9fb4c8 : 0xc4d3e2)
  // fence with a gate gap on the west side
  for (let x = fence.x0; x < fence.x1; x++)
    for (const z of [fence.z0, fence.z1 - 1]) {
      g.set(x, PLATEAU, z, C.wood)
      if (x % 3 === 0) g.set(x, PLATEAU + 1, z, C.wood)
    }
  for (let z = fence.z0; z < fence.z1; z++) {
    if (z >= gate.z0 && z < gate.z1) continue
    g.set(fence.x0, PLATEAU, z, C.wood)
    g.set(fence.x1 - 1, PLATEAU, z, C.wood)
    if (z % 3 === 0) {
      g.set(fence.x0, PLATEAU + 1, z, C.wood)
      g.set(fence.x1 - 1, PLATEAU + 1, z, C.wood)
    }
  }
  // gate posts and lamps at the corners
  for (const z of [gate.z0 - 1, gate.z1]) g.fill(fence.x0, PLATEAU, z, fence.x0 + 1, PLATEAU + 3, z + 1, C.stoneDark)
  g.fill(fence.x0, PLATEAU + 3, gate.z0 - 1, fence.x0 + 1, PLATEAU + 4, gate.z1 + 1, C.orange, { glow: true })
  for (const [x, z] of [[fence.x0, fence.z0], [fence.x1 - 1, fence.z0], [fence.x0, fence.z1 - 1], [fence.x1 - 1, fence.z1 - 1]] as const) {
    g.fill(x, PLATEAU, z, x + 1, PLATEAU + 3, z + 1, C.stoneDark)
    g.set(x, PLATEAU + 3, z, C.yellow, { glow: true })
  }
  // fixed boulders inside the grid: cells that cannot be built on
  for (const [cx, cz] of YARD.obstacles) g.fill(gridX0 + cx * cell, PLATEAU, gridZ0 + cz * cell, gridX0 + cx * cell + cell, PLATEAU + 2, gridZ0 + cz * cell + cell, C.stone)
}

function buildLighthouse(g: VoxelGrid): void {
  const x = -1
  const z = 51
  foundation(g, x - 2, z - 2, x + 5, z + 5)
  for (let i = 0; i < 12; i++) g.fill(x, PLATEAU + i, z, x + 3, PLATEAU + i + 1, z + 3, Math.floor(i / 2) % 2 ? C.white : C.red, { hollow: true })
  g.fill(x - 1, PLATEAU + 12, z - 1, x + 4, PLATEAU + 13, z + 4, C.stoneDark)
  g.fill(x, PLATEAU + 13, z, x + 3, PLATEAU + 15, z + 3, C.yellow, { glow: true, hollow: true })
  g.fill(x - 1, PLATEAU + 15, z - 1, x + 4, PLATEAU + 16, z + 4, C.stoneDark)
  g.fill(x + 1, PLATEAU + 16, z + 1, x + 2, PLATEAU + 17, z + 2, C.red)
}

function buildWatchtower(g: VoxelGrid): void {
  const { x, z } = WATCHTOWER
  const base = columnHeight(x, z)
  // The hill is sloped, so the foundation reaches down to the lowest ground under the tower.
  let low = base
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) low = Math.min(low, columnHeight(x + dx, z + dz))
  g.fill(x - 2, Math.max(0, low - 1), z - 2, x + 3, base, z + 3, C.stoneDark)
  g.fill(x - 1, base, z - 1, x + 2, base + 8, z + 2, C.stone, { hollow: true })
  g.fill(x - 2, base + 8, z - 2, x + 3, base + 9, z + 3, C.wood)
  for (const [px, pz] of [[x - 2, z - 2], [x + 2, z - 2], [x - 2, z + 2], [x + 2, z + 2]] as const) g.fill(px, base + 9, pz, px + 1, base + 10, pz + 1, C.wood)
  g.fill(x, base + 9, z, x + 1, base + 13, z + 1, C.iron)
  g.fill(x + 1, base + 12, z, x + 3, base + 13, z + 1, C.red, { glow: true })
}

/** An arch over the main road, a landmark at the crossroads. */
function buildArch(g: VoxelGrid): void {
  const z = -12
  for (const x of [-4, 3]) g.fill(x, PLATEAU, z, x + 2, PLATEAU + 6, z + 2, C.stone)
  g.fill(-4, PLATEAU + 6, z, 5, PLATEAU + 7, z + 2, C.stoneDark)
  g.fill(-3, PLATEAU + 7, z, 4, PLATEAU + 8, z + 2, C.stone)
  for (let x = -2; x < 4; x += 2) g.set(x, PLATEAU + 8, z, C.cyan, { glow: true })
}

function buildFootbridge(g: VoxelGrid): void {
  const { x0, x1, z0, z1 } = FOOTBRIDGE
  g.fill(x0, PLATEAU - 1, z0, x1, PLATEAU, z1, C.planks)
  for (const z of [z0, z1 - 1]) g.fill(x0, PLATEAU, z, x1, PLATEAU + 1, z + 1, C.wood)
  for (const x of [x0 + 3, x0 + 4]) for (const z of [z0, z1 - 1]) g.fill(x, 1, z, x + 1, PLATEAU - 1, z + 1, C.wood)
}

/* ------------------------------------------------------------------------ roads and trees */

/** Gravel roads painted on top of the ground: only where nothing else has been built. */
function paintRoads(g: VoxelGrid): void {
  const half = Math.floor(ROAD_WIDTH / 2)
  for (const road of ROADS)
    for (let i = 0; i < road.points.length - 1; i++) {
      const [ax, az] = road.points[i]
      const [bx, bz] = road.points[i + 1]
      for (let x = Math.min(ax, bx) - half; x <= Math.max(ax, bx) + half; x++)
        for (let z = Math.min(az, bz) - half; z <= Math.max(az, bz) + half; z++) {
          const v = g.get(x, PLATEAU - 1, z)
          if (v && v.solid && columnHeight(x, z) === PLATEAU && !g.has(x, PLATEAU, z) && v.color !== C.planks && v.color !== C.wood) g.set(x, PLATEAU - 1, z, C.path)
        }
    }
}

function scatter(x: number, z: number): number {
  let h = Math.imul(x | 0, 2246822519) ^ Math.imul(z | 0, 3266489917)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295
}

/** Trees on open ground: a jittered grid, skipping zones, roads, water and slopes. Fully deterministic. */
function buildTrees(g: VoxelGrid): void {
  const STEP = 6
  for (let gx = -60; gx < 60; gx += STEP)
    for (let gz = -60; gz < 60; gz += STEP) {
      const x = gx + Math.floor(scatter(gx, gz) * (STEP - 1))
      const z = gz + Math.floor(scatter(gz, gx) * (STEP - 1))
      if (scatter(x, z) > 0.55) continue
      const h = columnHeight(x, z)
      if (h < PLATEAU || h > 8) continue
      let flat = true
      for (let dx = -2; dx <= 2 && flat; dx++) for (let dz = -2; dz <= 2; dz++) if (columnHeight(x + dx, z + dz) !== h) flat = false
      if (!flat || ZONES.some((zn) => inRect(zn.pad, x, z, 5)) || ROADS.some((r) => distanceToRoad(r, x, z) < 4)) continue
      if (g.has(x, h, z)) continue
      g.fill(x, h, z, x + 1, h + 4, z + 1, C.wood)
      g.fill(x - 2, h + 3, z - 2, x + 3, h + 4, z + 3, C.leaves)
      g.fill(x - 1, h + 4, z - 1, x + 2, h + 5, z + 2, C.leaves)
      g.set(x, h + 5, z, C.leaves)
    }
}

/* ------------------------------------------------------------------------ assembly */

/** Footprints of the relocated structures in the world, used for spacing checks and the map. */
export const STRUCTURE_BOUNDS: Partial<Record<keyof typeof STRUCTURE_OFFSETS, Rect>> = {}

/** Builds a structure at its original coordinates, then moves it to its place on the island. */
function place(g: VoxelGrid, id: keyof typeof STRUCTURE_OFFSETS, build: (sub: VoxelGrid) => void): void {
  const sub = new VoxelGrid()
  build(sub)
  const [dx, dz] = STRUCTURE_OFFSETS[id]
  g.merge(sub, dx, dz)
  const b = sub.bounds(PLATEAU)
  if (b) STRUCTURE_BOUNDS[id] = { x0: b.x0 + dx, x1: b.x1 + dx, z0: b.z0 + dz, z1: b.z1 + dz }
}

export function buildStructures(g: VoxelGrid): void {
  place(g, 'osi-tower', buildTower)
  place(g, 'application-tower', buildApplicationTower)
  place(g, 'transport-station', buildTransportStation)
  place(g, 'routing-tower', buildRoutingTower)
  place(g, 'ethernet-workshop', buildEthernetWorkshop)
  place(g, 'transmission-bridge', buildBridge)
  place(g, 'server-village', buildServerVillage)
  place(g, 'dungeon', buildDungeon)
  place(g, 'journey-plaza', buildJourneyPlaza)
  buildSpawnVillage(g)
  buildYard(g)
  buildLighthouse(g)
  buildWatchtower(g)
  buildArch(g)
  buildFootbridge(g)
  paintRoads(g)
  buildTrees(g)
}
