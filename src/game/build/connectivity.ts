import { parseMac } from '../../simulation/addressing'
import { concat, fnv1a, utf8Encode } from '../../simulation/bytes'
import {
  ETHERTYPE_IPV4,
  PROTO_NUMBER,
  TCP_FLAG,
  buildEthernetFrame,
  buildIpv4Header,
  buildTcpSegment,
  buildUdpDatagram,
  parseEthernetFrame,
} from '../../simulation/headers'
import { formatNetwork, ipToNum, isHostAddress, networkOf, numToIp, numToOctets, sameNetwork } from './ipmath'
import { KIND_INFO, PORT_SPECS, cableAtPort, findDevice, otherEnd, type Device, type DeviceKind, type PortRef, type Topology } from './model'

/**
 * A deterministic, simplified connectivity test over a built topology. It follows one message from a source host to a
 * destination host the way real devices would decide: the sender checks its subnet and gateway, finds the next hop
 * across switches by MAC, routers look up their routing table and rebuild the frame, and the receiver checks the port.
 * The Ethernet frames on every link are real bytes, built with the same header code as the packet journey.
 */

export interface TestSpec {
  from: string
  to: string
  transport: 'TCP' | 'UDP'
  port: number
  message: string
}

export type FailureKind = 'bad-spec' | 'no-ip' | 'bad-config' | 'no-gateway' | 'gateway-unreachable' | 'no-link' | 'arp-failed' | 'no-route' | 'ttl' | 'firewall' | 'port-closed'

export interface Hop {
  index: number
  deviceId: string
  deviceName: string
  kind: DeviceKind
  /** OSI layer the decision is made at. */
  layer: 2 | 3 | 4 | 7
  action: string
  detail: string
  status: 'ok' | 'fail'
}

export interface FrameSegment {
  fromId: string
  toId: string
  srcMac: string
  dstMac: string
  srcIp: string
  dstIp: string
  ttl: number
  bytes: Uint8Array
  fcsOk: boolean
}

export interface TestFailure {
  kind: FailureKind
  deviceId: string
  hopIndex: number
  title: string
  explanation: string
  fixes: string[]
}

export interface TestResult {
  spec: TestSpec
  delivered: boolean
  hops: Hop[]
  /** Devices the message visited, in order, up to and including where it stopped. */
  path: string[]
  /** Cables it crossed, in order: cablesUsed[i] joins path[i] to path[i + 1]. */
  cablesUsed: string[]
  segments: FrameSegment[]
  failure?: TestFailure
  summary: string
}

export const SIMPLIFICATIONS = [
  'One message is sent from the source to the destination. The reply, the TCP handshake, acknowledgments and retransmission are not simulated.',
  'Switches find a device by searching the connected bridges for the target IP (a stand-in for ARP plus MAC learning). There is no spanning tree, VLANs or ARP cache.',
  'Routers use connected networks and the static routes you enter, with longest-prefix matching. There is no DHCP, NAT or dynamic routing.',
  'A firewall is a transparent bridge with a list of blocked destination ports. A wireless access point bridges its wired ports only; wireless clients are not simulated.',
  'Subnet masks from /8 to /30 are supported. Ethernet frames, IP and TCP/UDP headers and checksums are real, with no options and no fragmentation.',
]

const SRC_PORT = 49152
const isBridge = (d: Device) => KIND_INFO[d.kind].bridge

/* --------------------------------------------------------------- layer 2 search */

interface Arrival {
  device: Device
  port: string
  parent: Arrival | null
  /** The cable that was crossed to get here. */
  cable: string
  /** The port of the previous bridge that the frame left by to get here. */
  via?: string
}

type L2Result =
  | { found: true; endpoint: Device; endpointPort: string; chain: Arrival[] }
  | { found: false; reason: 'no-cable' | 'not-found' }

/** Searches across bridges (and through nothing else) from a port for the endpoint that owns `targetIp`. */
function resolveL2(t: Topology, from: PortRef, targetIp: string): L2Result {
  const first = cableAtPort(t, from)
  if (!first) return { found: false, reason: 'no-cable' }
  const o = otherEnd(first, from.device)
  const start: Arrival = { device: findDevice(t, o.device)!, port: o.port, parent: null, cable: first.id }
  const queue: Arrival[] = [start]
  const seen = new Set<string>()
  while (queue.length) {
    const a = queue.shift()!
    const d = a.device
    if (!isBridge(d)) {
      const iface = d.ifaces[a.port]
      if (iface && iface.ip === targetIp) {
        const chain: Arrival[] = []
        for (let n: Arrival | null = a; n; n = n.parent) chain.unshift(n)
        return { found: true, endpoint: d, endpointPort: a.port, chain }
      }
      continue // an endpoint that is not the target does not pass frames on
    }
    if (seen.has(d.id)) continue
    seen.add(d.id)
    for (const spec of PORT_SPECS[d.kind]) {
      if (spec.id === a.port) continue
      // a firewall only joins its inside and outside ports
      if (d.kind === 'firewall' && !((a.port === 'inside' && spec.id === 'outside') || (a.port === 'outside' && spec.id === 'inside'))) continue
      const c = cableAtPort(t, { device: d.id, port: spec.id })
      if (!c) continue
      const far = otherEnd(c, d.id)
      const fd = findDevice(t, far.device)
      if (fd) queue.push({ device: fd, port: far.port, parent: a, cable: c.id, via: spec.id })
    }
  }
  return { found: false, reason: 'not-found' }
}

/* --------------------------------------------------------------- explanations */

const FIXES: Record<FailureKind, string[]> = {
  'bad-spec': ['Pick two different hosts (computers or servers), a port from 1 to 65535 and a message.'],
  'no-ip': ['Open the device settings and give it an IP address and a subnet mask.'],
  'bad-config': ['Use a host address inside the subnet: not the network address (all host bits 0) and not the broadcast address (all host bits 1).'],
  'no-gateway': ['The destination is on another subnet, so the sender needs a default gateway: the IP address of the router interface on its own subnet.'],
  'gateway-unreachable': ['The default gateway must be inside the sender\'s own subnet. Correct the gateway, or the IP address and mask.'],
  'no-link': ['Check the link lights: connect a cable to the port that has none.', 'Remember every device needs a cable to reach the next one on the path.'],
  'arp-failed': ['Compare the IP address with what the target device really has (open its settings).', 'Make sure the two devices share a subnet and are connected by cables and a switch.', 'If the target is on another subnet, send via the gateway instead.'],
  'no-route': ['Open the router and check its interface addresses and routing table.', 'Add the interface for each network it must reach, or a static route with the right next hop.'],
  ttl: ['A packet that keeps bouncing between routers is dropped when its TTL runs out. Check the routes for a loop.'],
  firewall: ['Open the firewall and remove the port from its blocked list, or use a port that is allowed.'],
  'port-closed': ['The message arrived, but no program is listening on that port. Open the destination and add a service for the port and protocol, or send to the port it listens on.'],
}

function failure(kind: FailureKind, deviceId: string, hopIndex: number, title: string, explanation: string): TestFailure {
  return { kind, deviceId, hopIndex, title, explanation, fixes: FIXES[kind] }
}

/* --------------------------------------------------------------- frames */

function buildSegment(spec: TestSpec, fromId: string, toId: string, srcMac: string, dstMac: string, srcIp: string, dstIp: string, ttl: number): FrameSegment {
  const payload = utf8Encode(spec.message)
  const flow = `${srcIp}>${dstIp}:${spec.port}/${spec.transport}`
  const s = (numToOctets(ipToNum(srcIp)!))
  const d = (numToOctets(ipToNum(dstIp)!))
  const transport =
    spec.transport === 'TCP'
      ? buildTcpSegment({ srcPort: SRC_PORT, dstPort: spec.port, seq: fnv1a(flow + 'seq'), ack: fnv1a(flow + 'ack'), flags: TCP_FLAG.PSH | TCP_FLAG.ACK, window: 64240, urgent: 0 }, payload, s, d).bytes
      : buildUdpDatagram({ srcPort: SRC_PORT, dstPort: spec.port }, payload, s, d).bytes
  const ip = buildIpv4Header({ dscp: 0, totalLength: 20 + transport.length, identification: fnv1a(flow + 'id') & 0xffff, dontFragment: true, protocol: PROTO_NUMBER[spec.transport], src: s, dst: d, ttl }).bytes
  const bytes = buildEthernetFrame({ dst: parseMac(dstMac), src: parseMac(srcMac), etherType: ETHERTYPE_IPV4 }, concat(ip, transport))
  return { fromId, toId, srcMac, dstMac, srcIp, dstIp, ttl, bytes, fcsOk: parseEthernetFrame(bytes)!.fcsOk }
}

/* --------------------------------------------------------------- the test */

interface RouteChoice {
  via: 'connected' | 'static'
  network: string
  egressPort: string
  nextHopIp: string
  text: string
}

function lookupRoute(r: Device, dstIp: number): RouteChoice | null {
  const connected: Array<{ port: string; ip: number; prefix: number }> = []
  for (const [port, f] of Object.entries(r.ifaces)) {
    const ip = f.ip ? ipToNum(f.ip) : null
    if (ip !== null && isHostAddress(ip, f.prefix)) connected.push({ port, ip, prefix: f.prefix })
  }
  let best: (RouteChoice & { prefix: number }) | null = null
  for (const c of connected)
    if (sameNetwork(dstIp, c.ip, c.prefix)) {
      const cand = { via: 'connected' as const, network: formatNetwork(c.ip, c.prefix), egressPort: c.port, nextHopIp: numToIp(dstIp), text: `connected network ${formatNetwork(c.ip, c.prefix)} on ${c.port}`, prefix: c.prefix }
      if (!best || cand.prefix > best.prefix) best = cand
    }
  for (const route of r.routes) {
    const dest = ipToNum(route.dest)
    const hop = ipToNum(route.nextHop)
    if (dest === null || hop === null || networkOf(dstIp, route.prefix) !== networkOf(dest, route.prefix)) continue
    const out = connected.find((c) => sameNetwork(hop, c.ip, c.prefix))
    if (!out) continue // a route whose next hop is not on any connected network cannot be used
    if (!best || route.prefix > best.prefix) best = { via: 'static', network: `${route.dest}/${route.prefix}`, egressPort: out.port, nextHopIp: route.nextHop, text: `static route ${route.dest}/${route.prefix} via ${route.nextHop} (out ${out.port})`, prefix: route.prefix }
  }
  return best
}

export function runConnectivityTest(t: Topology, spec: TestSpec): TestResult {
  const hops: Hop[] = []
  const path: string[] = []
  const cablesUsed: string[] = []
  const segments: FrameSegment[] = []
  const src = findDevice(t, spec.from)
  const dst = findDevice(t, spec.to)

  const add = (d: Device, layer: Hop['layer'], action: string, detail: string, status: Hop['status'] = 'ok'): Hop => {
    const h: Hop = { index: hops.length, deviceId: d.id, deviceName: d.hostname, kind: d.kind, layer, action, detail, status }
    hops.push(h)
    return h
  }
  const stop = (d: Device, kind: FailureKind, layer: Hop['layer'], action: string, title: string, explanation: string): TestResult => {
    const h = add(d, layer, action, explanation, 'fail')
    return { spec, delivered: false, hops, path, cablesUsed, segments, failure: failure(kind, d.id, h.index, title, explanation), summary: `Failed at ${d.hostname}: ${title}` }
  }
  const badSpec = (explanation: string): TestResult => ({ spec, delivered: false, hops, path, cablesUsed, segments, failure: failure('bad-spec', src?.id ?? '', -1, 'The test cannot run', explanation), summary: explanation })

  if (!src || !dst) return badSpec('Choose a source and a destination that are still in the yard.')
  if (!KIND_INFO[src.kind].host || !KIND_INFO[dst.kind].host) return badSpec('Only computers and servers can send and receive a message.')
  if (src.id === dst.id) return badSpec('The source and the destination are the same device.')
  if (!Number.isInteger(spec.port) || spec.port < 1 || spec.port > 65535) return badSpec('The port must be a whole number from 1 to 65535.')
  const bytes = utf8Encode(spec.message).length
  if (bytes < 1 || bytes > 400) return badSpec('The message must be between 1 and 400 bytes.')

  path.push(src.id)
  const sIf = src.ifaces.eth0
  const dIf = dst.ifaces.eth0
  const sIp = sIf.ip ? ipToNum(sIf.ip) : null
  const dIp = dIf.ip ? ipToNum(dIf.ip) : null
  if (sIp === null) return stop(src, 'no-ip', 3, 'Cannot build the IP packet', 'No IP address', `${src.hostname} has no IP address, so it cannot send anything.`)
  if (!isHostAddress(sIp, sIf.prefix)) return stop(src, 'bad-config', 3, 'Cannot build the IP packet', 'Invalid host address', `${sIf.ip}/${sIf.prefix} is the network or broadcast address of its subnet (or a reserved address), so ${src.hostname} cannot use it.`)
  if (dIp === null) return stop(dst, 'no-ip', 3, 'Nothing can answer', 'Destination has no IP address', `${dst.hostname} has no IP address, so nothing can answer at the other end.`)
  if (!isHostAddress(dIp, dIf.prefix)) return stop(dst, 'bad-config', 3, 'Nothing can answer', 'Invalid destination address', `${dIf.ip}/${dIf.prefix} is the network or broadcast address of its subnet (or a reserved address), so ${dst.hostname} cannot use it.`)

  const dstIpText = numToIp(dIp)
  const onLink = sameNetwork(sIp, dIp, sIf.prefix)
  add(src, 7, 'Application to IP', `Message "${spec.message.slice(0, 40)}" goes into a ${spec.transport} ${spec.transport === 'TCP' ? 'segment' : 'datagram'} (port ${SRC_PORT} to ${spec.port}), then an IP packet ${sIf.ip} to ${dstIpText}.`)

  let target: number
  if (onLink) {
    target = dIp
    add(src, 3, 'Routing decision', `${dstIpText} is on the same subnet (${formatNetwork(sIp, sIf.prefix)}), so ${src.hostname} will find it directly.`)
  } else {
    const gw = src.gateway ? ipToNum(src.gateway) : null
    if (gw === null) return stop(src, 'no-gateway', 3, 'Routing decision', 'No default gateway', `${dstIpText} is not in ${formatNetwork(sIp, sIf.prefix)}, so ${src.hostname} must send it to a default gateway, but none is set.`)
    if (!sameNetwork(sIp, gw, sIf.prefix)) return stop(src, 'gateway-unreachable', 3, 'Routing decision', 'Gateway is not on this subnet', `${dstIpText} is on another subnet, so the packet goes to the gateway ${src.gateway}. But ${src.gateway} is not inside ${formatNetwork(sIp, sIf.prefix)}, so ${src.hostname} cannot reach it.`)
    target = gw
    add(src, 3, 'Routing decision', `${dstIpText} is not in ${formatNetwork(sIp, sIf.prefix)}, so the packet goes to the default gateway ${src.gateway}.`)
  }

  let cur: Device = src
  let curPort = 'eth0'
  let ttl = 64
  let routers = 0
  for (;;) {
    const r = resolveL2(t, { device: cur.id, port: curPort }, numToIp(target))
    if (!r.found) {
      if (r.reason === 'no-cable') return stop(cur, 'no-link', 2, 'Send the frame', 'Port has no cable', `${cur.hostname} ${curPort} has no cable, so there is no link to send the frame on.`)
      const owner = t.devices.find((d) => Object.values(d.ifaces).some((f) => f.ip === numToIp(target)))
      if (!owner) return stop(cur, 'arp-failed', 2, 'Find the next hop (ARP)', 'Nobody answered the ARP request', `${cur.hostname} asked who has ${numToIp(target)}, but no device on this network answered. No device owns that address, or it is on a different subnet.`)
      const loose = Object.keys(owner.ifaces).find((p) => !cableAtPort(t, { device: owner.id, port: p }))
      if (loose) return stop(cur, 'no-link', 2, 'Find the next hop (ARP)', 'The link to the next device is down', `${cur.hostname} asked who has ${numToIp(target)}. ${owner.hostname} has that address, but its port ${loose} has no cable, so the request never reaches it.`)
      return stop(cur, 'arp-failed', 2, 'Find the next hop (ARP)', 'The next hop is not on this network', `${cur.hostname} asked who has ${numToIp(target)}. ${owner.hostname} owns it, but it is not connected to the same network segment: a cable, switch or router is missing between them.`)
    }

    // cross the bridges, then arrive at the endpoint
    const segTtl = ttl
    cablesUsed.push(r.chain[0].cable)
    for (let i = 0; i < r.chain.length - 1; i++) {
      const b = r.chain[i].device
      const out = r.chain[i + 1].via!
      path.push(b.id)
      cablesUsed.push(r.chain[i + 1].cable)
      if (b.kind === 'firewall' && b.blockedPorts.includes(spec.port)) return stop(b, 'firewall', 2, 'Filter the frame', 'Blocked by the firewall', `${b.hostname} blocks destination port ${spec.port}, so the frame is dropped here. The sender gets no answer.`)
      add(b, 2, b.kind === 'firewall' ? 'Filter and forward' : 'Forward by MAC address', `Frame arrived on ${r.chain[i].port} and is forwarded out of ${out}${b.kind === 'firewall' ? ` (port ${spec.port} is allowed)` : ''}. The frame is not changed.`)
    }
    const next = r.endpoint
    path.push(next.id)
    const fromMac = cur.ifaces[curPort]?.mac ?? cur.mac
    const toMac = next.ifaces[r.endpointPort].mac
    segments.push(buildSegment(spec, cur.id, next.id, fromMac, toMac, sIf.ip, dstIpText, segTtl))

    if (next.id === dst.id) {
      add(dst, 4, 'Receive and deliver', `The frame is for ${toMac}; the IP packet is for ${dstIpText}. Looking for a program listening on ${spec.transport} port ${spec.port}.`)
      if (!dst.services.some((s) => s.transport === spec.transport && s.port === spec.port)) {
        const listening = dst.services.length ? dst.services.map((s) => `${s.transport} ${s.port}`).join(', ') : 'nothing'
        return stop(dst, 'port-closed', 4, 'Find the listening program', 'Port is closed', `${dst.hostname} is listening on ${listening}, not ${spec.transport} port ${spec.port}. ${spec.transport === 'TCP' ? 'It answers with a TCP reset (connection refused).' : 'It answers with an ICMP port-unreachable message.'}`)
      }
      add(dst, 7, 'Message delivered', `A program listening on ${spec.transport} port ${spec.port} received "${spec.message.slice(0, 60)}". (In this simulation no reply is sent back.)`)
      return { spec, delivered: true, hops, path, cablesUsed, segments, summary: `Delivered: ${src.hostname} reached ${dst.hostname} in ${segments.length} link${segments.length === 1 ? '' : 's'}${segments.length > 1 ? ' via a router' : ''}.` }
    }

    if (next.kind !== 'router') return stop(next, 'no-route', 3, 'Forward the packet', 'Not a router', `${next.hostname} received a packet addressed to ${dstIpText}, but it is a ${KIND_INFO[next.kind].label.toLowerCase()} and does not forward packets between networks.`)

    routers++
    ttl--
    if (routers > 8 || ttl <= 0) return stop(next, 'ttl', 3, 'Forward the packet', 'TTL expired', `The packet has been forwarded through too many routers (probably a routing loop), and its TTL reached 0 at ${next.hostname}.`)
    const route = lookupRoute(next, dIp)
    if (!route) return stop(next, 'no-route', 3, 'Route lookup', 'No route to the destination', `${next.hostname} has no route for ${dstIpText}: none of its connected networks or static routes match. It would answer "destination network unreachable".`)
    add(next, 3, 'Route lookup and forward', `Destination ${dstIpText} matches ${route.text}. TTL ${ttl + 1} becomes ${ttl}. The old Ethernet frame is removed and a new one is built for ${route.nextHopIp}.`)
    cur = next
    curPort = route.egressPort
    target = ipToNum(route.nextHopIp)!
  }
}

/** Convenience: the devices a test can start from or end at. */
export const hostDevices = (t: Topology): Device[] => t.devices.filter((d) => KIND_INFO[d.kind].host)
