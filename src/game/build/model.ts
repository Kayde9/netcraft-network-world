import { YARD_COLS, YARD_ROWS, cellCenter, isObstacle } from '../world/yardLayout'
import { ipToNum, parsePrefix, sameNetwork } from './ipmath'

/**
 * The network editor's data model: devices on a grid, ports on their sides, cables between ports. Everything here is
 * pure and immutable: each operation returns a new topology (or a reason it was refused), so undo is just a stack of
 * earlier topologies and tests need no 3D scene.
 */

export type DeviceKind = 'computer' | 'server' | 'switch' | 'router' | 'firewall' | 'ap'
export const DEVICE_KINDS: DeviceKind[] = ['computer', 'server', 'switch', 'router', 'firewall', 'ap']

export interface KindInfo {
  label: string
  /** Prefix for automatic hostnames. */
  prefix: string
  /** Forwards frames by MAC address without looking at IP (switch, access point, transparent firewall). */
  bridge: boolean
  /** An end host: can send messages and run a program that receives them. */
  host: boolean
  blurb: string
}

export const KIND_INFO: Record<DeviceKind, KindInfo> = {
  computer: { label: 'Computer', prefix: 'PC', bridge: false, host: true, blurb: 'An end host with one network card.' },
  server: { label: 'Server', prefix: 'Server', bridge: false, host: true, blurb: 'A host that listens on ports, such as web port 80.' },
  switch: { label: 'Ethernet switch', prefix: 'Switch', bridge: true, host: false, blurb: 'Joins devices on the same subnet by MAC address.' },
  router: { label: 'Router', prefix: 'Router', bridge: false, host: false, blurb: 'Joins different subnets by IP address.' },
  firewall: { label: 'Firewall', prefix: 'Firewall', bridge: true, host: false, blurb: 'A transparent bridge that blocks chosen ports.' },
  ap: { label: 'Wireless access point', prefix: 'AP', bridge: true, host: false, blurb: 'Bridges the wired network (wireless clients are not simulated).' },
}

export type Rot = 0 | 1 | 2 | 3
export type Side = 'N' | 'E' | 'S' | 'W'
const SIDES: Side[] = ['N', 'E', 'S', 'W']
const SIDE_VECTOR: Record<Side, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }

export interface PortSpec {
  id: string
  side: Side
  /** Sideways offset along the side, in blocks. */
  lateral: number
}

export const PORT_SPECS: Record<DeviceKind, PortSpec[]> = {
  computer: [{ id: 'eth0', side: 'S', lateral: 0 }],
  server: [{ id: 'eth0', side: 'S', lateral: 0 }],
  switch: [
    { id: 'port1', side: 'W', lateral: -0.4 },
    { id: 'port2', side: 'W', lateral: 0.4 },
    { id: 'port3', side: 'E', lateral: -0.4 },
    { id: 'port4', side: 'E', lateral: 0.4 },
  ],
  router: [
    { id: 'eth0', side: 'W', lateral: 0 },
    { id: 'eth1', side: 'E', lateral: 0 },
    { id: 'eth2', side: 'S', lateral: 0 },
  ],
  firewall: [
    { id: 'inside', side: 'W', lateral: 0 },
    { id: 'outside', side: 'E', lateral: 0 },
  ],
  ap: [
    { id: 'eth0', side: 'S', lateral: -0.4 },
    { id: 'lan1', side: 'S', lateral: 0.4 },
  ],
}

/** Ports that carry an IP address: the NIC of a host and every router interface. */
export const ROUTED_PORTS: Partial<Record<DeviceKind, string[]>> = { computer: ['eth0'], server: ['eth0'], router: ['eth0', 'eth1', 'eth2'] }

export interface IfaceConfig {
  /** Empty means not configured. */
  ip: string
  prefix: number
  mac: string
}
export interface Route {
  /** Network address of the destination, for example 10.0.2.0. */
  dest: string
  prefix: number
  nextHop: string
}
export interface Service {
  transport: 'TCP' | 'UDP'
  port: number
}

export interface Device {
  id: string
  kind: DeviceKind
  cx: number
  cz: number
  rot: Rot
  hostname: string
  /** Base MAC address, shown for devices with no routed ports. */
  mac: string
  ifaces: Record<string, IfaceConfig>
  /** Default gateway of a host. */
  gateway: string
  routes: Route[]
  services: Service[]
  blockedPorts: number[]
}

export interface PortRef {
  device: string
  port: string
}
export interface Cable {
  id: string
  a: PortRef
  b: PortRef
}
export interface Topology {
  version: 1
  devices: Device[]
  cables: Cable[]
  nextId: number
}

export const MAX_DEVICES = 24
export const emptyTopology = (): Topology => ({ version: 1, devices: [], cables: [], nextId: 1 })

export type Op = { ok: true; topo: Topology; message: string; id?: string } | { ok: false; reason: string }
const fail = (reason: string): Op => ({ ok: false, reason })

/* --------------------------------------------------------------- ports and geometry */

export const portsOf = (kind: DeviceKind): PortSpec[] => PORT_SPECS[kind]
export const hasPort = (d: Device, port: string): boolean => PORT_SPECS[d.kind].some((p) => p.id === port)
export const findDevice = (t: Topology, id: string): Device | undefined => t.devices.find((d) => d.id === id)
export const deviceAt = (t: Topology, cx: number, cz: number, ignore?: string): Device | undefined => t.devices.find((d) => d.cx === cx && d.cz === cz && d.id !== ignore)

/** The side of the device a port faces after rotating it clockwise by `rot` quarter turns. */
export const rotateSide = (side: Side, rot: Rot): Side => SIDES[(SIDES.indexOf(side) + rot) % 4]

export const YARD_PORT_Y = 4.5
/** World position of a device's port: on its edge, facing the way it points. */
export function portWorld(d: Device, portId: string): { x: number; y: number; z: number } {
  const spec = PORT_SPECS[d.kind].find((p) => p.id === portId)!
  const side = rotateSide(spec.side, d.rot)
  const [sx, sz] = SIDE_VECTOR[side]
  // the sideways direction is the side vector turned a quarter turn; it also rotates with the device
  const lx = -sz
  const lz = sx
  const c = cellCenter(d.cx, d.cz)
  return { x: c.x + sx * 0.95 + lx * spec.lateral, y: YARD_PORT_Y, z: c.z + sz * 0.95 + lz * spec.lateral }
}

/** Height of the tallest part of each kind of device, used for picking and highlights. */
export const DEVICE_HEIGHT: Record<DeviceKind, number> = { computer: 1.3, server: 1.75, switch: 0.65, router: 1.4, firewall: 1.45, ap: 1.7 }

/** The horizontal direction a port faces (a unit vector in x and z). */
export function portOutward(d: Device, portId: string): [number, number] {
  const spec = PORT_SPECS[d.kind].find((p) => p.id === portId)!
  return SIDE_VECTOR[rotateSide(spec.side, d.rot)]
}

export const cableAtPort = (t: Topology, ref: PortRef): Cable | undefined => t.cables.find((c) => (c.a.device === ref.device && c.a.port === ref.port) || (c.b.device === ref.device && c.b.port === ref.port))
export const portIsFree = (t: Topology, ref: PortRef): boolean => !cableAtPort(t, ref)
export const otherEnd = (c: Cable, deviceId: string): PortRef => (c.a.device === deviceId ? c.b : c.a)

/* --------------------------------------------------------------- names and MACs */

export function macFor(deviceNum: number, portIndex: number): string {
  const h = (n: number) => (n & 255).toString(16).toUpperCase().padStart(2, '0')
  return `02:CA:${h(deviceNum >> 8)}:${h(deviceNum)}:00:${h(portIndex)}`
}

export function nextHostname(t: Topology, kind: DeviceKind): string {
  const prefix = KIND_INFO[kind].prefix
  const used = new Set(t.devices.map((d) => d.hostname))
  for (let n = 1; ; n++) if (!used.has(`${prefix}-${n}`)) return `${prefix}-${n}`
}

function defaultDevice(t: Topology, kind: DeviceKind, cx: number, cz: number, rot: Rot): Device {
  const id = `d${t.nextId}`
  const num = t.nextId
  const ifaces: Record<string, IfaceConfig> = {}
  ;(ROUTED_PORTS[kind] ?? []).forEach((p, i) => (ifaces[p] = { ip: '', prefix: 24, mac: macFor(num, i + 1) }))
  return {
    id,
    kind,
    cx,
    cz,
    rot,
    hostname: nextHostname(t, kind),
    mac: macFor(num, 0),
    ifaces,
    gateway: '',
    routes: [],
    // A server listens on the web port; a computer on port 5000, the port of the plain text message demo.
    services: kind === 'server' ? [{ transport: 'TCP', port: 80 }] : kind === 'computer' ? [{ transport: 'TCP', port: 5000 }] : [],
    blockedPorts: [],
  }
}

/* --------------------------------------------------------------- placement */

/** Why a device cannot stand in this cell, or null if it can. */
export function placementProblem(t: Topology, cx: number, cz: number, ignore?: string): string | null {
  if (cx < 0 || cx >= YARD_COLS || cz < 0 || cz >= YARD_ROWS) return 'That is outside the construction grid.'
  if (isObstacle(cx, cz)) return 'A boulder is in the way.'
  if (deviceAt(t, cx, cz, ignore)) return 'That cell is already occupied.'
  return null
}

export function placeDevice(t: Topology, kind: DeviceKind, cx: number, cz: number, rot: Rot = 0): Op {
  if (t.devices.length >= MAX_DEVICES) return fail(`The yard holds at most ${MAX_DEVICES} devices.`)
  const problem = placementProblem(t, cx, cz)
  if (problem) return fail(problem)
  const d = defaultDevice(t, kind, cx, cz, rot)
  return { ok: true, topo: { ...t, devices: [...t.devices, d], nextId: t.nextId + 1 }, message: `Placed ${d.hostname}.`, id: d.id }
}

export function moveDevice(t: Topology, id: string, cx: number, cz: number, rot?: Rot): Op {
  const d = findDevice(t, id)
  if (!d) return fail('That device no longer exists.')
  const problem = placementProblem(t, cx, cz, id)
  if (problem) return fail(problem)
  return { ok: true, topo: { ...t, devices: t.devices.map((x) => (x.id === id ? { ...x, cx, cz, rot: rot ?? x.rot } : x)) }, message: `Moved ${d.hostname}.`, id }
}

export function rotateDevice(t: Topology, id: string): Op {
  const d = findDevice(t, id)
  if (!d) return fail('That device no longer exists.')
  return { ok: true, topo: { ...t, devices: t.devices.map((x) => (x.id === id ? { ...x, rot: ((x.rot + 1) % 4) as Rot } : x)) }, message: `Rotated ${d.hostname}.`, id }
}

export function removeDevice(t: Topology, id: string): Op {
  const d = findDevice(t, id)
  if (!d) return fail('That device no longer exists.')
  const cables = t.cables.filter((c) => c.a.device !== id && c.b.device !== id)
  const dropped = t.cables.length - cables.length
  return { ok: true, topo: { ...t, devices: t.devices.filter((x) => x.id !== id), cables }, message: `Removed ${d.hostname}${dropped ? ` and ${dropped} cable${dropped === 1 ? '' : 's'}` : ''}.` }
}

/* --------------------------------------------------------------- cables */

/** Why these two ports cannot be joined, or null if they can. */
export function connectionProblem(t: Topology, a: PortRef, b: PortRef): string | null {
  const da = findDevice(t, a.device)
  const db = findDevice(t, b.device)
  if (!da || !db) return 'One of the devices no longer exists.'
  if (!hasPort(da, a.port) || !hasPort(db, b.port)) return 'That port does not exist.'
  if (da.id === db.id) return 'A cable cannot connect a device to itself.'
  if (!portIsFree(t, a)) return `${da.hostname} ${a.port} already has a cable.`
  if (!portIsFree(t, b)) return `${db.hostname} ${b.port} already has a cable.`
  if (t.cables.some((c) => (c.a.device === da.id && c.b.device === db.id) || (c.a.device === db.id && c.b.device === da.id))) return 'These two devices are already connected.'
  return null
}

export function connect(t: Topology, a: PortRef, b: PortRef): Op {
  const problem = connectionProblem(t, a, b)
  if (problem) return fail(problem)
  const cable: Cable = { id: `c${t.nextId}`, a, b }
  const da = findDevice(t, a.device)!
  const db = findDevice(t, b.device)!
  return { ok: true, topo: { ...t, cables: [...t.cables, cable], nextId: t.nextId + 1 }, message: `Connected ${da.hostname} ${a.port} to ${db.hostname} ${b.port}.`, id: cable.id }
}

export function disconnect(t: Topology, cableId: string): Op {
  const c = t.cables.find((x) => x.id === cableId)
  if (!c) return fail('That cable no longer exists.')
  const da = findDevice(t, c.a.device)
  const db = findDevice(t, c.b.device)
  return { ok: true, topo: { ...t, cables: t.cables.filter((x) => x.id !== cableId) }, message: `Unplugged the cable between ${da?.hostname} and ${db?.hostname}.` }
}

/* --------------------------------------------------------------- configuration */

export interface DevicePatch {
  hostname?: string
  gateway?: string
  mac?: string
  ifaces?: Record<string, { ip?: string; prefix?: string; mac?: string }>
  routes?: Array<{ dest: string; prefix: string; nextHop: string }>
  /** Comma-separated, for example "TCP 80, UDP 53". */
  services?: string
  /** Comma-separated port numbers. */
  blockedPorts?: string
}

const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/

export function parseServices(text: string): Service[] | string {
  const out: Service[] = []
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(TCP|UDP)\s+(\d{1,5})$/i.exec(part)
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) return `"${part}" is not a service. Write it like TCP 80.`
    out.push({ transport: m[1].toUpperCase() as 'TCP' | 'UDP', port: Number(m[2]) })
  }
  return out
}

export function parsePorts(text: string): number[] | string {
  const out: number[] = []
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (!/^\d{1,5}$/.test(part) || Number(part) < 1 || Number(part) > 65535) return `"${part}" is not a port number (1 to 65535).`
    out.push(Number(part))
  }
  return out
}

/** Applies edited settings. Formats are checked here and refused if wrong; whether the settings make sense together is left to the test. */
export function configureDevice(t: Topology, id: string, patch: DevicePatch): { ok: true; topo: Topology; message: string } | { ok: false; errors: string[] } {
  const d = findDevice(t, id)
  if (!d) return { ok: false, errors: ['That device no longer exists.'] }
  const errors: string[] = []
  const next: Device = { ...d, ifaces: { ...d.ifaces }, routes: [...d.routes] }

  if (patch.hostname !== undefined) {
    const h = patch.hostname.trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/.test(h)) errors.push('Hostname must be 1 to 20 letters, digits or hyphens, and start with a letter or digit.')
    else next.hostname = h
  }
  if (patch.gateway !== undefined) {
    const g = patch.gateway.trim()
    if (g !== '' && ipToNum(g) === null) errors.push(`Gateway "${g}" is not a valid IPv4 address.`)
    else next.gateway = g
  }
  if (patch.mac !== undefined) {
    if (!MAC_RE.test(patch.mac.trim())) errors.push('MAC address must look like 02:CA:00:01:00:00.')
    else next.mac = patch.mac.trim().toUpperCase()
  }
  for (const [port, v] of Object.entries(patch.ifaces ?? {})) {
    const cur = d.ifaces[port]
    if (!cur) {
      errors.push(`${port} has no IP settings.`)
      continue
    }
    const upd = { ...cur }
    if (v.ip !== undefined) {
      const ip = v.ip.trim()
      if (ip !== '' && ipToNum(ip) === null) errors.push(`${port}: "${ip}" is not a valid IPv4 address.`)
      else upd.ip = ip
    }
    if (v.prefix !== undefined) {
      const p = parsePrefix(v.prefix)
      if (p === null) errors.push(`${port}: "${v.prefix}" is not a valid subnet mask. Use 255.255.255.0 or /24 (from /8 to /30).`)
      else upd.prefix = p
    }
    if (v.mac !== undefined) {
      if (!MAC_RE.test(v.mac.trim())) errors.push(`${port}: MAC address must look like 02:CA:00:01:00:01.`)
      else upd.mac = v.mac.trim().toUpperCase()
    }
    next.ifaces[port] = upd
  }
  if (patch.routes !== undefined) {
    const routes: Route[] = []
    for (const r of patch.routes) {
      if (!r.dest.trim() && !r.nextHop.trim()) continue
      const prefix = parsePrefix(r.prefix)
      if (ipToNum(r.dest.trim()) === null || ipToNum(r.nextHop.trim()) === null || prefix === null) errors.push(`Route "${r.dest}/${r.prefix} via ${r.nextHop}" needs a valid network, mask and next hop.`)
      else routes.push({ dest: r.dest.trim(), prefix, nextHop: r.nextHop.trim() })
    }
    next.routes = routes
  }
  if (patch.services !== undefined) {
    const s = parseServices(patch.services)
    if (typeof s === 'string') errors.push(s)
    else next.services = s
  }
  if (patch.blockedPorts !== undefined) {
    const p = parsePorts(patch.blockedPorts)
    if (typeof p === 'string') errors.push(p)
    else next.blockedPorts = p
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, topo: { ...t, devices: t.devices.map((x) => (x.id === id ? next : x)) }, message: `Saved settings for ${next.hostname}.` }
}

/** Problems that are allowed but will probably stop a message: shown as warnings on the configuration form. */
export function deviceWarnings(t: Topology, d: Device): string[] {
  const out: string[] = []
  for (const [port, f] of Object.entries(d.ifaces)) {
    if (!f.ip) {
      if (d.kind !== 'router') out.push(`${port} has no IP address yet.`)
      continue
    }
    const dup = t.devices.find((o) => o.id !== d.id && Object.values(o.ifaces).some((x) => x.ip === f.ip))
    if (dup) out.push(`${port}: ${f.ip} is also used by ${dup.hostname}.`)
  }
  for (const f of [{ mac: d.mac }, ...Object.values(d.ifaces)]) {
    const clash = t.devices.find((o) => o.id !== d.id && (o.mac.toUpperCase() === f.mac.toUpperCase() || Object.values(o.ifaces).some((x) => x.mac.toUpperCase() === f.mac.toUpperCase())))
    if (clash) out.push(`MAC ${f.mac} is also used by ${clash.hostname}.`)
  }
  const gw = d.gateway ? ipToNum(d.gateway) : null
  const nic = d.ifaces.eth0
  if (KIND_INFO[d.kind].host && gw !== null && nic?.ip) {
    const ip = ipToNum(nic.ip)
    if (ip !== null && !sameNetwork(gw, ip, nic.prefix)) out.push(`Gateway ${d.gateway} is not inside this device's subnet.`)
  }
  return out
}
