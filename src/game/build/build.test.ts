import { describe, expect, it } from 'vitest'
import { YARD, cellCenter } from '../world/yardLayout'
import { MIN_PREFIX, broadcastOf, formatNetwork, ipToNum, isHostAddress, networkOf, numToIp, parsePrefix, prefixToMask, sameNetwork } from './ipmath'
import {
  MAX_DEVICES,
  cableAtPort,
  configureDevice,
  connect,
  connectionProblem,
  deviceWarnings,
  disconnect,
  emptyTopology,
  findDevice,
  moveDevice,
  placeDevice,
  placementProblem,
  portWorld,
  removeDevice,
  rotateDevice,
  rotateSide,
  type Op,
} from './model'
import { YARD_STORAGE_KEY, emptyYardSave, loadYard, saveYard, sanitizeTopology } from './persist'
import { Kit } from './testkit'

describe('IPv4 and subnet math', () => {
  it('parses masks in every accepted form and rejects the rest', () => {
    expect(parsePrefix('255.255.255.0')).toBe(24)
    expect(parsePrefix('/24')).toBe(24)
    expect(parsePrefix('24')).toBe(24)
    expect(parsePrefix('255.255.0.0')).toBe(16)
    expect(parsePrefix('255.255.255.252')).toBe(30)
    for (const bad of ['255.0.255.0', '255.255.255.253', '/7', '31', '/31', '0', 'abc', '', '256.0.0.0', '24.5']) expect(parsePrefix(bad), bad).toBeNull()
    expect(MIN_PREFIX).toBe(8)
  })
  it('computes networks, broadcasts and masks', () => {
    const ip = ipToNum('192.168.1.130')!
    expect(numToIp(networkOf(ip, 24))).toBe('192.168.1.0')
    expect(numToIp(broadcastOf(ip, 24))).toBe('192.168.1.255')
    expect(numToIp(networkOf(ip, 25))).toBe('192.168.1.128')
    expect(prefixToMask(26)).toBe('255.255.255.192')
    expect(formatNetwork(ip, 16)).toBe('192.168.0.0/16')
    expect(sameNetwork(ipToNum('10.0.0.5')!, ipToNum('10.0.0.200')!, 24)).toBe(true)
    expect(sameNetwork(ipToNum('10.0.0.5')!, ipToNum('10.0.1.5')!, 24)).toBe(false)
    expect(sameNetwork(ipToNum('10.0.0.5')!, ipToNum('10.0.1.5')!, 16)).toBe(true)
  })
  it('knows which addresses a host can use', () => {
    expect(isHostAddress(ipToNum('192.168.1.10')!, 24)).toBe(true)
    expect(isHostAddress(ipToNum('192.168.1.0')!, 24)).toBe(false)
    expect(isHostAddress(ipToNum('192.168.1.255')!, 24)).toBe(false)
    expect(isHostAddress(ipToNum('127.0.0.1')!, 24)).toBe(false)
    expect(isHostAddress(ipToNum('224.0.0.5')!, 24)).toBe(false)
    expect(isHostAddress(ipToNum('10.0.0.255')!, 16)).toBe(true)
    expect(ipToNum('300.1.1.1')).toBeNull()
  })
})

const must = (op: Op) => {
  if (!op.ok) throw new Error(op.reason)
  return op
}

describe('placement', () => {
  it('places a device in a free cell with a unique default hostname and MAC', () => {
    let t = emptyTopology()
    t = must(placeDevice(t, 'computer', 0, 0)).topo
    t = must(placeDevice(t, 'computer', 2, 0)).topo
    t = must(placeDevice(t, 'router', 4, 0)).topo
    expect(t.devices.map((d) => d.hostname)).toEqual(['PC-1', 'PC-2', 'Router-1'])
    expect(new Set(t.devices.map((d) => d.mac)).size).toBe(3)
    const macs = t.devices.flatMap((d) => Object.values(d.ifaces).map((f) => f.mac))
    expect(new Set(macs).size).toBe(macs.length)
  })
  it('refuses cells outside the grid, boulders and occupied cells', () => {
    const t = must(placeDevice(emptyTopology(), 'computer', 1, 1)).topo
    expect(placementProblem(t, -1, 0)).toMatch(/outside/)
    expect(placementProblem(t, YARD.cols, 0)).toMatch(/outside/)
    expect(placementProblem(t, 0, YARD.rows)).toMatch(/outside/)
    expect(placementProblem(t, YARD.obstacles[0][0], YARD.obstacles[0][1])).toMatch(/boulder/)
    expect(placementProblem(t, 1, 1)).toMatch(/occupied/)
    expect(placementProblem(t, 1, 1, findDevice(t, 'd1')!.id)).toBeNull()
    expect(placeDevice(t, 'switch', 1, 1)).toMatchObject({ ok: false })
  })
  it('limits the number of devices', () => {
    let t = emptyTopology()
    let n = 0
    for (let cz = 0; cz < YARD.rows && n < MAX_DEVICES; cz++) for (let cx = 0; cx < YARD.cols && n < MAX_DEVICES; cx++) {
      const op = placeDevice(t, 'computer', cx, cz)
      if (op.ok) {
        t = op.topo
        n++
      }
    }
    expect(t.devices).toHaveLength(MAX_DEVICES)
    expect(placeDevice(t, 'computer', 9, 7)).toMatchObject({ ok: false, reason: expect.stringMatching(/at most/) })
  })
  it('moves and rotates a device, keeping its cables attached', () => {
    const k = new Kit()
    const a = k.add('computer', undefined, [0, 0])
    const b = k.add('computer', undefined, [4, 0])
    k.link(a, 'eth0', b, 'eth0')
    const moved = must(moveDevice(k.topo, a, 2, 3, 1))
    expect(findDevice(moved.topo, a)).toMatchObject({ cx: 2, cz: 3, rot: 1 })
    expect(moved.topo.cables).toHaveLength(1)
    expect(moveDevice(k.topo, a, 4, 0)).toMatchObject({ ok: false })
    expect(findDevice(must(rotateDevice(k.topo, a)).topo, a)!.rot).toBe(1)
    expect(rotateDevice(k.topo, 'nope')).toMatchObject({ ok: false })
  })
  it('removing a device also removes its cables', () => {
    const k = new Kit()
    const a = k.add('computer')
    const s = k.add('switch')
    const b = k.add('computer')
    k.link(a, 'eth0', s, 'port1')
    k.link(b, 'eth0', s, 'port2')
    const r = must(removeDevice(k.topo, s))
    expect(r.topo.devices).toHaveLength(2)
    expect(r.topo.cables).toHaveLength(0)
    expect(r.message).toMatch(/2 cables/)
  })
})

describe('ports and rotation', () => {
  it('rotates sides clockwise', () => {
    expect(rotateSide('N', 1)).toBe('E')
    expect(rotateSide('W', 1)).toBe('N')
    expect(rotateSide('S', 2)).toBe('N')
    expect(rotateSide('E', 3)).toBe('N')
  })
  it('port positions sit on the edge of the device cell and turn with the device', () => {
    const t = must(placeDevice(emptyTopology(), 'router', 3, 3)).topo
    const d = findDevice(t, 'd1')!
    const c = cellCenter(3, 3)
    const w = portWorld(d, 'eth0') // west at rotation 0
    expect(w.x).toBeLessThan(c.x)
    expect(Math.abs(w.z - c.z)).toBeLessThan(0.01)
    expect(Math.hypot(w.x - c.x, w.z - c.z)).toBeLessThanOrEqual(1)
    const turned = portWorld({ ...d, rot: 1 }, 'eth0') // west turned clockwise faces north
    expect(turned.z).toBeLessThan(c.z)
    expect(Math.abs(turned.x - c.x)).toBeLessThan(0.01)
    const ports = ['eth0', 'eth1', 'eth2'].map((p) => portWorld(d, p))
    expect(new Set(ports.map((p) => `${p.x},${p.z}`)).size).toBe(3)
  })
  it('the two switch ports on one side do not overlap', () => {
    const t = must(placeDevice(emptyTopology(), 'switch', 3, 3)).topo
    const d = findDevice(t, 'd1')!
    const a = portWorld(d, 'port1')
    const b = portWorld(d, 'port2')
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.5)
  })
})

describe('cables', () => {
  const two = () => {
    const k = new Kit()
    const a = k.add('computer')
    const s = k.add('switch')
    const b = k.add('computer')
    return { k, a, s, b }
  }
  it('connects two free ports and records the cable at both ends', () => {
    const { k, a, s } = two()
    const c = k.link(a, 'eth0', s, 'port1')
    expect(cableAtPort(k.topo, { device: a, port: 'eth0' })!.id).toBe(c)
    expect(cableAtPort(k.topo, { device: s, port: 'port1' })!.id).toBe(c)
    expect(cableAtPort(k.topo, { device: s, port: 'port2' })).toBeUndefined()
  })
  it('refuses a used port, the same device, a missing port and a duplicate pair', () => {
    const { k, a, s, b } = two()
    k.link(a, 'eth0', s, 'port1')
    expect(connectionProblem(k.topo, { device: b, port: 'eth0' }, { device: s, port: 'port1' })).toMatch(/already has a cable/)
    expect(connectionProblem(k.topo, { device: s, port: 'port2' }, { device: s, port: 'port3' })).toMatch(/itself/)
    expect(connectionProblem(k.topo, { device: b, port: 'eth9' }, { device: s, port: 'port2' })).toMatch(/does not exist/)
    const k2 = new Kit()
    const r = k2.add('router')
    const sw = k2.add('switch')
    k2.link(r, 'eth0', sw, 'port1')
    expect(connectionProblem(k2.topo, { device: r, port: 'eth1' }, { device: sw, port: 'port2' })).toMatch(/already connected/)
    expect(connectionProblem(k.topo, { device: 'nope', port: 'eth0' }, { device: s, port: 'port2' })).toMatch(/no longer exists/)
    expect(connect(k.topo, { device: a, port: 'eth0' }, { device: b, port: 'eth0' })).toMatchObject({ ok: false })
  })
  it('can be unplugged and plugged back in', () => {
    const { k, a, s } = two()
    const c = k.link(a, 'eth0', s, 'port1')
    const removed = must(disconnect(k.topo, c))
    expect(removed.topo.cables).toHaveLength(0)
    expect(connectionProblem(removed.topo, { device: a, port: 'eth0' }, { device: s, port: 'port1' })).toBeNull()
    expect(disconnect(removed.topo, c)).toMatchObject({ ok: false })
  })
})

describe('device configuration', () => {
  const pc = () => {
    const k = new Kit()
    const id = k.add('computer')
    return { k, id }
  }
  it('saves valid settings, accepting every form of mask', () => {
    const { k, id } = pc()
    const r = configureDevice(k.topo, id, { hostname: 'Alice', gateway: '10.0.0.1', ifaces: { eth0: { ip: '10.0.0.5', prefix: '255.255.254.0', mac: '02:aa:bb:cc:dd:ee' } }, services: 'TCP 80, udp 53', blockedPorts: '22, 23' })
    expect(r.ok).toBe(true)
    const d = findDevice((r as { topo: typeof k.topo }).topo, id)!
    expect(d).toMatchObject({ hostname: 'Alice', gateway: '10.0.0.1', blockedPorts: [22, 23] })
    expect(d.ifaces.eth0).toEqual({ ip: '10.0.0.5', prefix: 23, mac: '02:AA:BB:CC:DD:EE' })
    expect(d.services).toEqual([{ transport: 'TCP', port: 80 }, { transport: 'UDP', port: 53 }])
  })
  it('refuses badly formatted values with a helpful message and changes nothing', () => {
    const { k, id } = pc()
    for (const [patch, text] of [
      [{ hostname: 'bad name!' }, /Hostname/],
      [{ gateway: '10.0.0' }, /Gateway/],
      [{ ifaces: { eth0: { ip: '999.1.1.1' } } }, /valid IPv4/],
      [{ ifaces: { eth0: { prefix: '255.0.255.0' } } }, /subnet mask/],
      [{ ifaces: { eth0: { mac: '12:34' } } }, /MAC/],
      [{ ifaces: { eth7: { ip: '1.1.1.1' } } }, /no IP settings/],
      [{ services: 'FTP 21' }, /TCP 80/],
      [{ services: 'TCP 70000' }, /TCP 80/],
      [{ blockedPorts: '0' }, /port number/],
    ] as const) {
      const r = configureDevice(k.topo, id, patch)
      expect(r.ok, JSON.stringify(patch)).toBe(false)
      expect((r as { errors: string[] }).errors.join(' ')).toMatch(text)
    }
    expect(findDevice(k.topo, id)!.hostname).toBe('PC-1')
  })
  it('router routes need a valid network, mask and next hop', () => {
    const k = new Kit()
    const r = k.add('router')
    expect(configureDevice(k.topo, r, { routes: [{ dest: '10.0.2.0', prefix: '24', nextHop: '10.0.1.2' }] }).ok).toBe(true)
    expect(configureDevice(k.topo, r, { routes: [{ dest: '10.0.2.0', prefix: '/40', nextHop: '10.0.1.2' }] }).ok).toBe(false)
    expect(configureDevice(k.topo, r, { routes: [{ dest: 'x', prefix: '24', nextHop: '10.0.1.2' }] }).ok).toBe(false)
    expect(configureDevice(k.topo, r, { routes: [{ dest: '', prefix: '24', nextHop: '' }] }).ok).toBe(true)
  })
  it('warns about duplicate addresses, duplicate MACs and a gateway outside the subnet', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.5', '24', '10.0.9.1')
    const b = k.host('computer', '10.0.0.5')
    const w = deviceWarnings(k.topo, findDevice(k.topo, a)!).join(' ')
    expect(w).toMatch(/also used by PC-2/)
    expect(w).toMatch(/Gateway 10\.0\.9\.1 is not inside/)
    const dupMac = configureDevice(k.topo, b, { ifaces: { eth0: { mac: findDevice(k.topo, a)!.ifaces.eth0.mac } } })
    expect(dupMac.ok).toBe(true)
    expect(deviceWarnings((dupMac as { topo: typeof k.topo }).topo, findDevice((dupMac as { topo: typeof k.topo }).topo, b)!).join(' ')).toMatch(/MAC .* is also used by PC-1/)
    expect(deviceWarnings(k.topo, findDevice(emptyTopology() as never, 'x') ?? findDevice(k.topo, b)!).length).toBeGreaterThan(0)
  })
  it('warns when a host has no IP address yet', () => {
    const { k, id } = pc()
    expect(deviceWarnings(k.topo, findDevice(k.topo, id)!).join(' ')).toMatch(/no IP address/)
  })
})

describe('saving and restoring', () => {
  const sample = () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.10')
    const s = k.add('switch')
    const b = k.host('server', '10.0.0.20')
    k.link(a, 'eth0', s, 'port1')
    k.link(b, 'eth0', s, 'port3')
    return k.topo
  }
  const store = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [[YARD_STORAGE_KEY, initial]])
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
  }
  it('round-trips a topology exactly', () => {
    const t = sample()
    const s = store()
    expect(saveYard(s, { ...emptyYardSave(), sandbox: t })).toBe(true)
    const r = loadYard(s)
    expect(r.save.sandbox).toEqual(t)
    expect(r.warning).toBeUndefined()
    expect(r.persistent).toBe(true)
  })
  it('keeps challenge topologies separately', () => {
    const s = store()
    saveYard(s, { ...emptyYardSave(), challenges: { 'diagnose-cable': sample() } })
    expect(loadYard(s).save.challenges['diagnose-cable'].devices).toHaveLength(3)
  })
  it('starts empty when nothing is saved', () => {
    expect(loadYard(store()).save.sandbox).toEqual(emptyTopology())
  })
  it.each([
    ['invalid JSON', '{nope'],
    ['an array', '[]'],
    ['a future version', JSON.stringify({ version: 9, sandbox: {} })],
  ])('recovers from %s', (_n, text) => {
    const r = loadYard(store(text))
    expect(r.save.sandbox).toEqual(emptyTopology())
    expect(r.warning).toBeTruthy()
  })
  it('drops devices and cables that break the rules, and keeps the rest', () => {
    const t = sample()
    const bad = JSON.parse(JSON.stringify(t))
    bad.devices.push({ id: 'd90', kind: 'toaster', cx: 5, cz: 5, rot: 0 }) // unknown kind
    bad.devices.push({ id: 'd91', kind: 'computer', cx: YARD.obstacles[0][0], cz: YARD.obstacles[0][1], rot: 0 }) // on a boulder
    bad.devices.push({ id: 'd92', kind: 'computer', cx: 99, cz: 0, rot: 0 }) // outside the grid
    bad.devices.push({ ...bad.devices[0] }) // same id and cell as an existing device
    bad.cables.push({ id: 'c90', a: { device: 'd1', port: 'eth0' }, b: { device: 'd3', port: 'eth0' } }) // port already used
    bad.cables.push({ id: 'c91', a: { device: 'd1', port: 'eth0' }, b: { device: 'ghost', port: 'eth0' } }) // missing device
    bad.devices[0].ifaces.eth0.ip = 'not an ip'
    bad.devices[0].ifaces.eth0.prefix = 99
    const r = sanitizeTopology(bad)
    expect(r.repaired).toBe(true)
    expect(r.topo.devices.map((d) => d.id)).toEqual(['d1', 'd2', 'd3'])
    expect(r.topo.cables).toHaveLength(2)
    expect(r.topo.devices[0].ifaces.eth0).toMatchObject({ ip: '', prefix: 24 })
    expect(r.topo.nextId).toBeGreaterThan(Math.max(...r.topo.devices.map((d) => Number(d.id.slice(1)))))
  })
  it('is usable when storage is missing or throws', () => {
    expect(loadYard(null).persistent).toBe(false)
    expect(saveYard(null, emptyYardSave())).toBe(false)
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(loadYard(broken).save.sandbox).toEqual(emptyTopology())
    expect(saveYard(broken, emptyYardSave())).toBe(false)
  })
})
