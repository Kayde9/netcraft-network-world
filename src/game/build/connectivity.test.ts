import { describe, expect, it } from 'vitest'
import { parseEthernetFrame, parseIpv4 } from '../../simulation/headers'
import { formatMac } from '../../simulation/addressing'
import { SIMPLIFICATIONS, runConnectivityTest, type TestSpec } from './connectivity'
import { disconnect, findDevice, type Topology } from './model'
import { Kit } from './testkit'

const spec = (from: string, to: string, port = 80, transport: 'TCP' | 'UDP' = 'TCP', message = 'Hello over the yard'): TestSpec => ({ from, to, transport, port, message })
const run = (t: Topology, s: TestSpec) => runConnectivityTest(t, s)

/** Two hosts on the same subnet joined by a switch. */
function lan() {
  const k = new Kit()
  const a = k.host('computer', '192.168.1.10')
  const s = k.add('switch')
  const b = k.host('server', '192.168.1.20')
  const c1 = k.link(a, 'eth0', s, 'port1')
  const c2 = k.link(b, 'eth0', s, 'port3')
  return { k, a, s, b, c1, c2 }
}

/** Two subnets joined by one router, each host pointing at its router interface. */
function routed() {
  const k = new Kit()
  const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
  const r = k.add('router', { ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.2.1', prefix: '24' } } })
  const b = k.host('server', '10.0.2.20', '24', '10.0.2.1')
  k.link(a, 'eth0', r, 'eth0')
  k.link(b, 'eth0', r, 'eth1')
  return { k, a, r, b }
}

describe('same subnet', () => {
  it('two hosts joined directly by a cable can talk', () => {
    const k = new Kit()
    const a = k.host('computer', '10.1.1.1', '24')
    const b = k.host('server', '10.1.1.2', '24')
    k.link(a, 'eth0', b, 'eth0')
    const r = run(k.topo, spec(a, b))
    expect(r.delivered).toBe(true)
    expect(r.path).toEqual([a, b])
    expect(r.cablesUsed).toHaveLength(1)
    expect(r.segments).toHaveLength(1)
    expect(r.failure).toBeUndefined()
  })

  it('a switch carries the frame between them, unchanged', () => {
    const { k, a, s, b } = lan()
    const r = run(k.topo, spec(a, b))
    expect(r.delivered).toBe(true)
    expect(r.path).toEqual([a, s, b])
    expect(r.cablesUsed).toHaveLength(2)
    expect(r.hops.map((h) => h.action)).toContain('Forward by MAC address')
    expect(r.segments).toHaveLength(1)
    expect(r.summary).toMatch(/Delivered/)
  })

  it('the frame on the wire is real: valid CRC, the hosts\' MACs, the hosts\' IPs, TTL 64', () => {
    const { k, a, b } = lan()
    const seg = run(k.topo, spec(a, b)).segments[0]
    expect(seg.fcsOk).toBe(true)
    const eth = parseEthernetFrame(seg.bytes)!
    expect(formatMac(eth.header.src)).toBe(findDevice(k.topo, a)!.ifaces.eth0.mac)
    expect(formatMac(eth.header.dst)).toBe(findDevice(k.topo, b)!.ifaces.eth0.mac)
    const ip = parseIpv4(eth.payload)!
    expect(ip.checksumOk).toBe(true)
    expect(ip.header.ttl).toBe(64)
    expect(ip.header.src.join('.')).toBe('192.168.1.10')
    expect(ip.header.dst.join('.')).toBe('192.168.1.20')
  })

  it('works over a chain of switches and over UDP', () => {
    const k = new Kit()
    const a = k.host('computer', '172.16.0.5', '16')
    const s1 = k.add('switch')
    const s2 = k.add('switch')
    const b = k.add('server', { ifaces: { eth0: { ip: '172.16.9.9', prefix: '16' } }, services: 'UDP 53' })
    k.link(a, 'eth0', s1, 'port1')
    k.link(s1, 'port3', s2, 'port1')
    k.link(s2, 'port3', b, 'eth0')
    const r = run(k.topo, spec(a, b, 53, 'UDP'))
    expect(r.delivered).toBe(true)
    expect(r.path).toEqual([a, s1, s2, b])
  })

  it('a wireless access point and a firewall also bridge frames', () => {
    const k = new Kit()
    const a = k.host('computer', '10.5.0.1')
    const ap = k.add('ap')
    const fw = k.add('firewall')
    const b = k.host('server', '10.5.0.2')
    k.link(a, 'eth0', ap, 'eth0')
    k.link(ap, 'lan1', fw, 'inside')
    k.link(fw, 'outside', b, 'eth0')
    const r = run(k.topo, spec(a, b))
    expect(r.delivered).toBe(true)
    expect(r.path).toEqual([a, ap, fw, b])
  })

  it('a mask that is too wide makes the sender think a far host is local, and the frame still arrives', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.10', '16')
    const s = k.add('switch')
    const b = k.host('server', '10.0.1.20', '24')
    k.link(a, 'eth0', s, 'port1')
    k.link(b, 'eth0', s, 'port3')
    expect(run(k.topo, spec(a, b)).delivered).toBe(true)
  })
})

describe('failures on the same subnet', () => {
  it('a source with no IP address cannot send', () => {
    const k = new Kit()
    const a = k.add('computer')
    const b = k.host('server', '10.0.0.2')
    k.link(a, 'eth0', b, 'eth0')
    const r = run(k.topo, spec(a, b))
    expect(r.failure).toMatchObject({ kind: 'no-ip', deviceId: a })
  })

  it('a destination with no IP address cannot answer', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const b = k.add('server')
    k.link(a, 'eth0', b, 'eth0')
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'no-ip', deviceId: b })
  })

  it('the network address or broadcast address cannot be used by a host', () => {
    const k = new Kit()
    const a = k.host('computer', '192.168.1.0')
    const b = k.host('server', '192.168.1.20')
    k.link(a, 'eth0', b, 'eth0')
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'bad-config', deviceId: a })
    k.cfg(a, { ifaces: { eth0: { ip: '192.168.1.10' } } }).cfg(b, { ifaces: { eth0: { ip: '192.168.1.255' } } })
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'bad-config', deviceId: b })
  })

  it('a disconnected cable between the switch and the destination is reported as a down link', () => {
    const { k, a, b, c2 } = lan()
    const t = (disconnect(k.topo, c2) as { ok: true; topo: Topology }).topo
    const r = run(t, spec(a, b))
    expect(r.delivered).toBe(false)
    expect(r.failure).toMatchObject({ kind: 'no-link', deviceId: a })
    expect(r.failure!.explanation).toMatch(new RegExp(`${findDevice(t, b)!.hostname}.*no cable`))
    expect(r.path).toEqual([a])
  })

  it('a source port with no cable stops at the source', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const b = k.host('server', '10.0.0.2')
    const r = run(k.topo, spec(a, b))
    expect(r.failure).toMatchObject({ kind: 'no-link', deviceId: a })
    expect(r.failure!.explanation).toMatch(/eth0 has no cable/)
  })

  it('two hosts on different subnets with no gateway cannot talk', () => {
    const { k, a, b } = lan()
    k.cfg(b, { ifaces: { eth0: { ip: '192.168.2.20' } } })
    const r = run(k.topo, spec(a, b))
    expect(r.failure).toMatchObject({ kind: 'no-gateway', deviceId: a })
    expect(r.failure!.fixes.join(' ')).toMatch(/default gateway/)
  })

  it('a gateway outside the sender\'s subnet is unreachable', () => {
    const { k, a, b } = lan()
    k.cfg(b, { ifaces: { eth0: { ip: '192.168.2.20' } } }).cfg(a, { gateway: '192.168.9.1' })
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'gateway-unreachable', deviceId: a })
  })

  it('an address that no device owns gets no ARP answer when a gateway sends it somewhere empty', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.10', '24', '10.0.0.200')
    const b = k.host('server', '10.0.9.9')
    const s = k.add('switch')
    k.link(a, 'eth0', s, 'port1')
    k.link(b, 'eth0', s, 'port3')
    const r = run(k.topo, spec(a, b))
    expect(r.failure).toMatchObject({ kind: 'arp-failed', deviceId: a })
    expect(r.failure!.title).toMatch(/Nobody answered/)
  })

  it('a host on a separate network segment is not reachable even if it owns the address', () => {
    const { k, a } = lan()
    const lonely = k.host('server', '192.168.1.99')
    const other = k.add('switch')
    k.link(lonely, 'eth0', other, 'port1')
    const r = run(k.topo, spec(a, lonely))
    expect(r.failure).toMatchObject({ kind: 'arp-failed' })
    expect(r.failure!.explanation).toMatch(/not connected to the same network/)
  })

  it('rejects impossible tests without blaming the network', () => {
    const { k, a, s, b } = lan()
    expect(run(k.topo, spec(a, a)).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, s)).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, b, 0)).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, b, 70000)).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, b, 80, 'TCP', '')).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, 'gone')).failure?.kind).toBe('bad-spec')
    expect(run(k.topo, spec(a, b, 80, 'TCP', 'x'.repeat(500))).failure?.kind).toBe('bad-spec')
  })
})

describe('routing between subnets', () => {
  it('a correctly configured router joins two subnets', () => {
    const { k, a, r, b } = routed()
    const res = run(k.topo, spec(a, b))
    expect(res.delivered).toBe(true)
    expect(res.path).toEqual([a, r, b])
    expect(res.segments).toHaveLength(2)
    expect(res.hops.find((h) => h.deviceId === r)!.detail).toMatch(/matches connected network 10\.0\.2\.0\/24 on eth1/)
    expect(res.summary).toMatch(/via a router/)
  })

  it('the router rebuilds the frame: new MAC addresses and TTL, same IP addresses, valid checksums', () => {
    const { k, a, r, b } = routed()
    const [in1, out1] = run(k.topo, spec(a, b)).segments
    const e1 = parseEthernetFrame(in1.bytes)!
    const e2 = parseEthernetFrame(out1.bytes)!
    const ra = findDevice(k.topo, r)!
    expect(formatMac(e1.header.dst)).toBe(ra.ifaces.eth0.mac)
    expect(formatMac(e2.header.src)).toBe(ra.ifaces.eth1.mac)
    expect(formatMac(e2.header.dst)).toBe(findDevice(k.topo, b)!.ifaces.eth0.mac)
    expect(e1.fcsOk && e2.fcsOk).toBe(true)
    const p1 = parseIpv4(e1.payload)!
    const p2 = parseIpv4(e2.payload)!
    expect([p1.header.ttl, p2.header.ttl]).toEqual([64, 63])
    expect(p1.header.src).toEqual(p2.header.src)
    expect(p1.header.dst).toEqual(p2.header.dst)
    expect(p1.header.checksum).not.toBe(p2.header.checksum)
    expect(p1.checksumOk && p2.checksumOk).toBe(true)
    expect(Array.from(p1.payload)).toEqual(Array.from(p2.payload))
  })

  it('works with switches on both sides of the router', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
    const s1 = k.add('switch')
    const r = k.add('router', { ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.2.1', prefix: '24' } } })
    const s2 = k.add('switch')
    const b = k.host('server', '10.0.2.20', '24', '10.0.2.1')
    k.link(a, 'eth0', s1, 'port1')
    k.link(s1, 'port3', r, 'eth0')
    k.link(r, 'eth1', s2, 'port1')
    k.link(s2, 'port3', b, 'eth0')
    expect(run(k.topo, spec(a, b)).path).toEqual([a, s1, r, s2, b])
  })

  it('a router interface with no IP address cannot route to that network', () => {
    const { k, a, r, b } = routed()
    k.cfg(r, { ifaces: { eth1: { ip: '' } } })
    const res = run(k.topo, spec(a, b))
    expect(res.failure).toMatchObject({ kind: 'no-route', deviceId: r })
    expect(res.failure!.explanation).toMatch(/no route for 10\.0\.2\.20/)
  })

  it('a router with the wrong subnet on one side has no route', () => {
    const { k, a, r, b } = routed()
    k.cfg(r, { ifaces: { eth1: { ip: '10.0.3.1' } } })
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'no-route', deviceId: r })
  })

  it('a gateway that does not match the router interface gets no answer', () => {
    const { k, a, b } = routed()
    k.cfg(a, { gateway: '10.0.1.99' })
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'arp-failed', deviceId: a })
  })

  it('a router cable that is unplugged is a down link', () => {
    const { k, a, r, b } = routed()
    const cable = k.topo.cables.find((c) => c.a.device === b || c.b.device === b)!
    const t = (disconnect(k.topo, cable.id) as { ok: true; topo: Topology }).topo
    const res = run(t, spec(a, b))
    expect(res.failure).toMatchObject({ kind: 'no-link', deviceId: r })
    expect(res.path).toEqual([a, r])
  })

  it('a gateway that is a computer, not a router, does not forward', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.20')
    const mid = k.host('computer', '10.0.1.20')
    const b = k.host('server', '10.0.2.30')
    k.link(a, 'eth0', mid, 'eth0')
    const res = run(k.topo, spec(a, b))
    expect(res.failure).toMatchObject({ kind: 'no-route', deviceId: mid })
    expect(res.failure!.explanation).toMatch(/does not forward/)
  })
})

describe('static routes through two routers', () => {
  function chain(withRoutes: boolean, hop1 = '10.0.9.2', hop2 = '10.0.9.1') {
    const k = new Kit()
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
    const r1 = k.add('router', { ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.9.1', prefix: '24' } }, routes: withRoutes ? [{ dest: '10.0.2.0', prefix: '24', nextHop: hop1 }] : [] })
    const r2 = k.add('router', { ifaces: { eth0: { ip: '10.0.9.2', prefix: '24' }, eth1: { ip: '10.0.2.1', prefix: '24' } }, routes: withRoutes ? [{ dest: '10.0.1.0', prefix: '24', nextHop: hop2 }] : [] })
    const b = k.host('server', '10.0.2.20', '24', '10.0.2.1')
    k.link(a, 'eth0', r1, 'eth0')
    k.link(r1, 'eth1', r2, 'eth0')
    k.link(r2, 'eth1', b, 'eth0')
    return { k, a, r1, r2, b }
  }

  it('delivers across two routers with a static route and decrements TTL twice', () => {
    const { k, a, r1, r2, b } = chain(true)
    const res = run(k.topo, spec(a, b))
    expect(res.delivered).toBe(true)
    expect(res.path).toEqual([a, r1, r2, b])
    expect(res.segments.map((s) => s.ttl)).toEqual([64, 63, 62])
    expect(res.hops.find((h) => h.deviceId === r1)!.detail).toMatch(/static route 10\.0\.2\.0\/24 via 10\.0\.9\.2/)
  })

  it('without the static route the first router has no route', () => {
    const { k, a, r1, b } = chain(false)
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'no-route', deviceId: r1 })
  })

  it('a static route whose next hop is not on a connected network is ignored', () => {
    const { k, a, r1, b } = chain(true, '10.0.77.2')
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'no-route', deviceId: r1 })
  })

  it('a wrong next hop that is on a connected network gets no ARP answer', () => {
    const { k, a, r1, b } = chain(true, '10.0.9.55')
    expect(run(k.topo, spec(a, b)).failure).toMatchObject({ kind: 'arp-failed', deviceId: r1 })
  })

  it('routers that point at each other form a loop, and the TTL stops it', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
    const r1 = k.add('router', { ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.9.1', prefix: '24' } }, routes: [{ dest: '10.0.2.0', prefix: '24', nextHop: '10.0.9.2' }] })
    const r2 = k.add('router', { ifaces: { eth0: { ip: '10.0.9.2', prefix: '24' } }, routes: [{ dest: '10.0.2.0', prefix: '24', nextHop: '10.0.9.1' }] })
    const b = k.host('server', '10.0.2.20', '24', '10.0.2.1')
    k.link(a, 'eth0', r1, 'eth0')
    k.link(r1, 'eth1', r2, 'eth0')
    const res = run(k.topo, spec(a, b))
    expect(res.delivered).toBe(false)
    expect(res.failure?.kind).toBe('ttl')
  })

  it('the longest matching prefix wins over a shorter static route', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.1.10', '24', '10.0.1.1')
    const r = k.add('router', {
      ifaces: { eth0: { ip: '10.0.1.1', prefix: '24' }, eth1: { ip: '10.0.2.1', prefix: '24' }, eth2: { ip: '10.0.3.1', prefix: '24' } },
      routes: [{ dest: '10.0.0.0', prefix: '8', nextHop: '10.0.3.2' }],
    })
    const b = k.host('server', '10.0.2.20', '24', '10.0.2.1')
    k.link(a, 'eth0', r, 'eth0')
    k.link(b, 'eth0', r, 'eth1')
    const res = run(k.topo, spec(a, b))
    expect(res.delivered).toBe(true)
    expect(res.hops.find((h) => h.deviceId === r)!.detail).toMatch(/connected network 10\.0\.2\.0\/24/)
  })
})

describe('ports and firewalls', () => {
  it('the destination refuses a port nobody listens on, naming what it does listen on', () => {
    const { k, a, b } = lan()
    const r = run(k.topo, spec(a, b, 8080))
    expect(r.failure).toMatchObject({ kind: 'port-closed', deviceId: b })
    expect(r.failure!.explanation).toMatch(/listening on TCP 80, not TCP port 8080/)
    expect(r.failure!.explanation).toMatch(/reset/)
    expect(r.path).toEqual([a, k.topo.devices[1].id, b])
  })

  it('the protocol matters: TCP 80 is not UDP 80, and UDP refusals mention ICMP', () => {
    const { k, a, b } = lan()
    const r = run(k.topo, spec(a, b, 80, 'UDP'))
    expect(r.failure!.kind).toBe('port-closed')
    expect(r.failure!.explanation).toMatch(/ICMP/)
    k.cfg(b, { services: 'TCP 80, UDP 80' })
    expect(run(k.topo, spec(a, b, 80, 'UDP')).delivered).toBe(true)
  })

  it('a firewall blocks a listed port at the firewall, and passes others', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const fw = k.add('firewall', { blockedPorts: '80' })
    const b = k.add('server', { ifaces: { eth0: { ip: '10.0.0.2', prefix: '24' } }, services: 'TCP 80, TCP 443' })
    k.link(a, 'eth0', fw, 'inside')
    k.link(fw, 'outside', b, 'eth0')
    const blocked = run(k.topo, spec(a, b, 80))
    expect(blocked.failure).toMatchObject({ kind: 'firewall', deviceId: fw })
    expect(blocked.path).toEqual([a, fw])
    expect(run(k.topo, spec(a, b, 443)).delivered).toBe(true)
  })
})

describe('determinism and honesty', () => {
  it('the same topology gives exactly the same result', () => {
    const { k, a, b } = routed()
    const dump = (x: ReturnType<typeof run>) => JSON.stringify({ ...x, segments: x.segments.map((s) => ({ ...s, bytes: Array.from(s.bytes) })) })
    expect(dump(run(k.topo, spec(a, b)))).toBe(dump(run(k.topo, spec(a, b))))
  })
  it('lists what is simplified', () => {
    expect(SIMPLIFICATIONS.join(' ')).toMatch(/not simulated/)
    expect(SIMPLIFICATIONS.join(' ')).toMatch(/spanning tree/)
    expect(SIMPLIFICATIONS.length).toBeGreaterThanOrEqual(4)
  })
  it('every failure carries a title, an explanation and at least one way to fix it', () => {
    const { k, a, b, c2 } = lan()
    const t = (disconnect(k.topo, c2) as { ok: true; topo: Topology }).topo
    const f = run(t, spec(a, b)).failure!
    expect(f.title.length).toBeGreaterThan(3)
    expect(f.explanation.length).toBeGreaterThan(20)
    expect(f.fixes.length).toBeGreaterThan(0)
  })
})
