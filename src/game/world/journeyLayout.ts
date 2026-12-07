import type { DeviceId, LinkId } from '../../simulation/types'
import { STRUCTURE_OFFSETS } from './layout'

/**
 * The packet-journey route: sender computer, switch, router and receiver computer in a row on open plateau
 * ground north of the OSI tower. A gravel walkway runs along the south side, and a cable joins each pair of
 * neighbouring connection ports. This file is the single source of truth for those positions, used by the voxel
 * builder, the 3D scene, the labels and the interaction code.
 */
export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface JourneyDevice {
  id: DeviceId
  kind: 'computer' | 'switch' | 'router'
  /** Left-most block and width in blocks. */
  x0: number
  width: number
  /** Centre of the device in world coordinates. */
  x: number
  z: number
  /** Height of the tallest voxel on the device. */
  height: number
  /** Where the cable plugs in on the west and east faces, if the device has such a port. */
  portWest?: Vec3
  portEast?: Vec3
  label: string
}

/** How far the plaza was moved from the coordinates it is built in. */
const [DX, DZ] = STRUCTURE_OFFSETS['journey-plaza']
export const JOURNEY_OFFSET = { x: DX, z: DZ }
/** Z of the centre line of the row in the plaza's original coordinates (used by the voxel builder). */
export const JOURNEY_LOCAL_Z = -17
/** Z of the centre line of the row in the world (the boundary between the north and south rows of blocks). */
export const JOURNEY_Z = JOURNEY_LOCAL_Z + DZ
export const GROUND_Y = 4
export const PORT_Y = 4.55

const port = (x: number): Vec3 => ({ x: x + DX, y: PORT_Y, z: JOURNEY_Z })

export const JOURNEY_DEVICES: JourneyDevice[] = [
  { id: 'sender', kind: 'computer', x0: -11 + DX, width: 4, x: -9.5 + DX, z: JOURNEY_Z, height: 3, portEast: port(-7), label: 'Sender computer' },
  { id: 'switch', kind: 'switch', x0: -5 + DX, width: 4, x: -3 + DX, z: JOURNEY_Z, height: 2, portWest: port(-5), portEast: port(-1), label: 'Switch' },
  { id: 'router', kind: 'router', x0: 1 + DX, width: 3, x: 2.5 + DX, z: JOURNEY_Z, height: 5, portWest: port(1), portEast: port(4), label: 'Router' },
  { id: 'receiver', kind: 'computer', x0: 6 + DX, width: 4, x: 8.5 + DX, z: JOURNEY_Z, height: 3, portWest: port(6), label: 'Receiver computer' },
]

export const deviceById = (id: DeviceId): JourneyDevice => JOURNEY_DEVICES.find((d) => d.id === id)!
export const deviceIndex = (id: DeviceId): number => JOURNEY_DEVICES.findIndex((d) => d.id === id)

export interface JourneyCable {
  id: LinkId
  from: DeviceId
  to: DeviceId
  a: Vec3
  b: Vec3
}

/** One cable per link, running from the east port of one device to the west port of the next. */
export const JOURNEY_CABLES: JourneyCable[] = JOURNEY_DEVICES.slice(0, -1).map((d, i) => {
  const next = JOURNEY_DEVICES[i + 1]
  const ids: LinkId[] = ['sender-switch', 'switch-router', 'router-receiver']
  return { id: ids[i], from: d.id, to: next.id, a: d.portEast!, b: next.portWest! }
})

export const cableByLink = (id: LinkId): JourneyCable => JOURNEY_CABLES.find((c) => c.id === id)!

/** Middle of the row. */
export const JOURNEY_CENTER = { x: -0.5 + DX, z: JOURNEY_Z }

/** Where the player stands to watch the whole route: south of the row, facing north. */
export const JOURNEY_VIEWPOINT = { x: -0.5 + DX, y: GROUND_Y, z: JOURNEY_Z + 11.2, yaw: 0, pitch: 0.05 }

/** Height at which the packet hovers above a device it is being processed by. */
export const PACKET_HEIGHT = 8.4
/** Height the packet rides at while travelling along a cable. */
export const CABLE_RIDE_HEIGHT = PORT_Y + 0.7

/** Horizontal distance within which E opens a device's inspection panel. */
export const DEVICE_INTERACT_RADIUS = 4.2

/** Where a device name plate stands: on the walkway in front of the device, so it never covers the world. */
export const plateAnchor = (d: JourneyDevice): Vec3 => ({ x: d.x, y: GROUND_Y + 1.1, z: JOURNEY_Z + 2.6 })
