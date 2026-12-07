import { ipToNum, parsePrefix } from './ipmath'
import {
  DEVICE_KINDS,
  MAX_DEVICES,
  PORT_SPECS,
  ROUTED_PORTS,
  emptyTopology,
  macFor,
  nextHostname,
  placementProblem,
  type Cable,
  type Device,
  type DeviceKind,
  type IfaceConfig,
  type Rot,
  type Topology,
} from './model'

/**
 * Saving the player's yard. Saved data is never trusted: every device and cable is re-validated against the same rules
 * that apply while building, and anything impossible is dropped, so a damaged or hand-edited save cannot break the game.
 */
export const YARD_STORAGE_KEY = 'netcraft.yard.v1'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/
const idNum = (id: string, prefix: string): number | null => {
  const m = new RegExp(`^${prefix}(\\d{1,6})$`).exec(id)
  return m ? Number(m[1]) : null
}

export interface Sanitized {
  topo: Topology
  /** True if anything in the saved data had to be dropped or corrected. */
  repaired: boolean
}

export function sanitizeTopology(raw: unknown): Sanitized {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.devices) || !Array.isArray(raw.cables)) return { topo: emptyTopology(), repaired: raw !== undefined && raw !== null }
  let repaired = false
  let topo: Topology = { version: 1, devices: [], cables: [], nextId: 1 }
  let maxId = 0

  for (const rd of raw.devices.slice(0, MAX_DEVICES * 2)) {
    if (!isRecord(rd) || typeof rd.id !== 'string' || !DEVICE_KINDS.includes(rd.kind as DeviceKind)) {
      repaired = true
      continue
    }
    const kind = rd.kind as DeviceKind
    const num = idNum(rd.id, 'd')
    const cx = Number(rd.cx)
    const cz = Number(rd.cz)
    if (num === null || topo.devices.some((d) => d.id === rd.id) || !Number.isInteger(cx) || !Number.isInteger(cz) || placementProblem(topo, cx, cz) || topo.devices.length >= MAX_DEVICES) {
      repaired = true
      continue
    }
    maxId = Math.max(maxId, num)
    const ifaces: Record<string, IfaceConfig> = {}
    const rawIfaces = isRecord(rd.ifaces) ? rd.ifaces : {}
    ;(ROUTED_PORTS[kind] ?? []).forEach((port, i) => {
      const f = rawIfaces[port]
      const r = isRecord(f) ? f : {}
      const ip = typeof r.ip === 'string' && (r.ip === '' || ipToNum(r.ip) !== null) ? r.ip : ''
      const prefix = typeof r.prefix === 'number' && parsePrefix(String(r.prefix)) !== null ? r.prefix : 24
      const mac = typeof r.mac === 'string' && MAC_RE.test(r.mac) ? r.mac.toUpperCase() : macFor(num, i + 1)
      if (ip !== r.ip || prefix !== r.prefix || mac !== r.mac) repaired = true
      ifaces[port] = { ip, prefix, mac }
    })
    const hostname = typeof rd.hostname === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/.test(rd.hostname) ? rd.hostname : nextHostname(topo, kind)
    const gateway = typeof rd.gateway === 'string' && (rd.gateway === '' || ipToNum(rd.gateway) !== null) ? rd.gateway : ''
    const routes = (Array.isArray(rd.routes) ? rd.routes : []).flatMap((r) =>
      isRecord(r) && typeof r.dest === 'string' && typeof r.nextHop === 'string' && typeof r.prefix === 'number' && ipToNum(r.dest) !== null && ipToNum(r.nextHop) !== null && parsePrefix(String(r.prefix)) !== null
        ? [{ dest: r.dest, prefix: r.prefix, nextHop: r.nextHop }]
        : [],
    )
    const services = (Array.isArray(rd.services) ? rd.services : []).flatMap((s) =>
      isRecord(s) && (s.transport === 'TCP' || s.transport === 'UDP') && Number.isInteger(s.port) && (s.port as number) >= 1 && (s.port as number) <= 65535 ? [{ transport: s.transport as 'TCP' | 'UDP', port: s.port as number }] : [],
    )
    const blockedPorts = (Array.isArray(rd.blockedPorts) ? rd.blockedPorts : []).filter((p): p is number => Number.isInteger(p) && (p as number) >= 1 && (p as number) <= 65535)
    const device: Device = {
      id: rd.id,
      kind,
      cx,
      cz,
      rot: ([0, 1, 2, 3].includes(Number(rd.rot)) ? Number(rd.rot) : 0) as Rot,
      hostname: topo.devices.some((d) => d.hostname === hostname) ? nextHostname(topo, kind) : hostname,
      mac: typeof rd.mac === 'string' && MAC_RE.test(rd.mac) ? rd.mac.toUpperCase() : macFor(num, 0),
      ifaces,
      gateway,
      routes,
      services,
      blockedPorts,
    }
    topo = { ...topo, devices: [...topo.devices, device] }
  }

  for (const rc of raw.cables) {
    if (!isRecord(rc) || typeof rc.id !== 'string' || !isRecord(rc.a) || !isRecord(rc.b)) {
      repaired = true
      continue
    }
    const a = { device: String(rc.a.device), port: String(rc.a.port) }
    const b = { device: String(rc.b.device), port: String(rc.b.port) }
    const da = topo.devices.find((d) => d.id === a.device)
    const db = topo.devices.find((d) => d.id === b.device)
    const num = idNum(rc.id, 'c')
    const used = (r: { device: string; port: string }) => topo.cables.some((c) => (c.a.device === r.device && c.a.port === r.port) || (c.b.device === r.device && c.b.port === r.port))
    const dupPair = topo.cables.some((c) => (c.a.device === a.device && c.b.device === b.device) || (c.a.device === b.device && c.b.device === a.device))
    if (!da || !db || da.id === db.id || num === null || topo.cables.some((c) => c.id === rc.id) || !PORT_SPECS[da.kind].some((p) => p.id === a.port) || !PORT_SPECS[db.kind].some((p) => p.id === b.port) || used(a) || used(b) || dupPair) {
      repaired = true
      continue
    }
    maxId = Math.max(maxId, num)
    const cable: Cable = { id: rc.id, a, b }
    topo = { ...topo, cables: [...topo.cables, cable] }
  }
  const stored = typeof raw.nextId === 'number' && Number.isInteger(raw.nextId) ? raw.nextId : 1
  return { topo: { ...topo, nextId: Math.max(stored, maxId + 1) }, repaired }
}

export interface YardSave {
  version: 1
  sandbox: Topology
  /** Each challenge keeps its own working topology. */
  challenges: Record<string, Topology>
}

export const emptyYardSave = (): YardSave => ({ version: 1, sandbox: emptyTopology(), challenges: {} })

export interface YardStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function loadYard(storage: YardStorage | null): { save: YardSave; warning?: string; persistent: boolean } {
  if (!storage) return { save: emptyYardSave(), persistent: false }
  let text: string | null
  try {
    text = storage.getItem(YARD_STORAGE_KEY)
  } catch {
    return { save: emptyYardSave(), persistent: false }
  }
  if (text === null) return { save: emptyYardSave(), persistent: true }
  try {
    const raw: unknown = JSON.parse(text)
    if (!isRecord(raw) || raw.version !== 1) return { save: emptyYardSave(), persistent: true, warning: 'Your saved yard could not be used, so the yard starts empty.' }
    const sb = sanitizeTopology(raw.sandbox)
    let repaired = sb.repaired
    const challenges: Record<string, Topology> = {}
    if (isRecord(raw.challenges))
      for (const [id, t] of Object.entries(raw.challenges)) {
        const c = sanitizeTopology(t)
        repaired ||= c.repaired
        challenges[id] = c.topo
      }
    return { save: { version: 1, sandbox: sb.topo, challenges }, persistent: true, warning: repaired ? 'Some parts of your saved yard were invalid and were removed.' : undefined }
  } catch {
    return { save: emptyYardSave(), persistent: true, warning: 'Your saved yard could not be read, so the yard starts empty.' }
  }
}

export function saveYard(storage: YardStorage | null, save: YardSave): boolean {
  if (!storage) return false
  try {
    storage.setItem(YARD_STORAGE_KEY, JSON.stringify(save))
    return true
  } catch {
    return false
  }
}
