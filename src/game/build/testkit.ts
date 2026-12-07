import type { BuildEvidence } from '../journey/evidence'
import { challengeTopology } from './challenges'
import type { BuildMissionId } from './objectives'
import { configureDevice, connect, emptyTopology, placeDevice, type DeviceKind, type DevicePatch, type Op, type Rot, type Topology } from './model'

/** A tiny fluent helper for building topologies in tests. Throws if any operation is refused. */
export class Kit {
  topo: Topology = emptyTopology()
  private nextCell = 0

  private ok(op: Op): Extract<Op, { ok: true }> {
    if (!op.ok) throw new Error(op.reason)
    this.topo = op.topo
    return op
  }

  /** Places a device; cells are handed out left to right unless given. Returns its id. */
  add(kind: DeviceKind, patch?: DevicePatch, at?: [number, number], rot: Rot = 0): string {
    const cell: [number, number] = at ?? [(this.nextCell * 2) % 10, Math.floor((this.nextCell * 2) / 10) * 2 + 4]
    this.nextCell++
    const id = this.ok(placeDevice(this.topo, kind, cell[0], cell[1], rot)).id!
    if (patch) this.cfg(id, patch)
    return id
  }

  cfg(id: string, patch: DevicePatch): this {
    const r = configureDevice(this.topo, id, patch)
    if (!r.ok) throw new Error(r.errors.join('; '))
    this.topo = r.topo
    return this
  }

  link(a: string, pa: string, b: string, pb: string): string {
    return this.ok(connect(this.topo, { device: a, port: pa }, { device: b, port: pb })).id!
  }

  /** Shorthand for a host with eth0 settings. */
  host(kind: 'computer' | 'server', ip: string, prefix = '24', gateway = '', at?: [number, number]): string {
    return this.add(kind, { ifaces: { eth0: { ip, prefix } }, gateway }, at)
  }
}

/** A correct solution for each construction mission, as the evidence the player would submit. Used by tests. */
export function solveBuild(id: BuildMissionId): BuildEvidence {
  const k = new Kit()
  if (id === 'build-two-pc') {
    const a = k.host('computer', '10.0.0.1')
    const b = k.host('computer', '10.0.0.2')
    k.link(a, 'eth0', b, 'eth0')
  } else if (id === 'build-switch') {
    const a = k.host('computer', '10.0.0.1')
    const s = k.add('switch')
    const b = k.host('computer', '10.0.0.2')
    k.link(a, 'eth0', s, 'port1')
    k.link(b, 'eth0', s, 'port3')
  } else if (id === 'config-subnet') {
    const s = k.add('switch')
    const ports = ['port1', 'port2', 'port3']
    ;['10.0.0.1', '10.0.0.2', '10.0.0.3'].forEach((ip, i) => k.link(k.host('computer', ip), 'eth0', s, ports[i]))
  } else if (id === 'build-router') {
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
    const r = k.add('router', { ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.2.1', prefix: '24' } } })
    const b = k.host('computer', '10.0.2.20', '24', '10.0.2.1')
    k.link(a, 'eth0', r, 'eth0')
    k.link(b, 'eth0', r, 'eth1')
  } else if (id === 'diagnose-cable') {
    k.topo = challengeTopology(id)
    const srv = k.topo.devices.find((d) => d.hostname === 'Server-1')!
    const sw = k.topo.devices.find((d) => d.kind === 'switch')!
    k.link(srv.id, 'eth0', sw.id, 'port3')
  } else {
    k.topo = challengeTopology(id)
    const srv = k.topo.devices.find((d) => d.hostname === 'Server-1')!
    k.cfg(srv.id, { ifaces: { eth0: { ip: '192.168.1.20' } } })
  }
  return { missionId: id, topology: k.topo, failureSeen: id === 'diagnose-cable' || id === 'repair-ip' }
}
