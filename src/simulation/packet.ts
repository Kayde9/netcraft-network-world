import { buildAddressing, parseMac } from './addressing'
import { buildAppMessage, flowKey, type AppMessage } from './application'
import { concat, fnv1a } from './bytes'
import {
  ETHERTYPE_IPV4,
  ETH_HEADER_LEN,
  FCS_LEN,
  PROTO_NUMBER,
  TCP_FLAG,
  buildEthernetFrame,
  buildIpv4Header,
  buildTcpSegment,
  buildUdpDatagram,
  ethFields,
  fcsFields,
  ipv4Fields,
  tcpFields,
  udpFields,
  type EthHeader,
  type Ipv4Header,
  type TcpHeader,
  type UdpHeader,
} from './headers'
import { parseValidConfig, type ParsedConfig } from './validation'
import type { Addressing, HeaderView, PacketBundle, PacketStage, PduPart, SimulationConfig } from './types'

export const INITIAL_TTL = 64

export interface BuiltPacket {
  config: SimulationConfig
  parsed: ParsedConfig
  addressing: Addressing
  app: AppMessage
  transportHeader: TcpHeader | UdpHeader
  segment: Uint8Array
  /** Packet as sent by the sender (TTL 64) and as forwarded by the router (TTL 63). */
  ip1: { header: Ipv4Header; bytes: Uint8Array }
  ip2: { header: Ipv4Header; bytes: Uint8Array }
  packet1: Uint8Array
  packet2: Uint8Array
  eth1: EthHeader
  eth2: EthHeader
  frame1: Uint8Array
  frame2: Uint8Array
}

/** Builds every PDU of one simulated transmission. The config must already be valid. */
export function buildPacket(config: SimulationConfig): BuiltPacket {
  const parsed = parseValidConfig(config)
  const addressing = buildAddressing(parsed.src, parsed.dst)
  const app = buildAppMessage(config)
  const flow = flowKey(config)

  let segment: Uint8Array
  let transportHeader: TcpHeader | UdpHeader
  if (config.transport === 'TCP') {
    const built = buildTcpSegment(
      { srcPort: parsed.srcPort, dstPort: parsed.dstPort, seq: fnv1a(flow + 'seq'), ack: fnv1a(flow + 'ack'), flags: TCP_FLAG.PSH | TCP_FLAG.ACK, window: 64240, urgent: 0 },
      app.bytes,
      parsed.src,
      parsed.dst,
    )
    segment = built.bytes
    transportHeader = built.header
  } else {
    const built = buildUdpDatagram({ srcPort: parsed.srcPort, dstPort: parsed.dstPort }, app.bytes, parsed.src, parsed.dst)
    segment = built.bytes
    transportHeader = built.header
  }

  const ipBase = {
    dscp: 0,
    totalLength: 20 + segment.length,
    identification: fnv1a(flow + 'id') & 0xffff,
    dontFragment: true,
    protocol: PROTO_NUMBER[config.transport],
    src: parsed.src,
    dst: parsed.dst,
  }
  const ip1 = buildIpv4Header({ ...ipBase, ttl: INITIAL_TTL })
  const ip2 = buildIpv4Header({ ...ipBase, ttl: INITIAL_TTL - 1 })
  const packet1 = concat(ip1.bytes, segment)
  const packet2 = concat(ip2.bytes, segment)

  const eth1: EthHeader = { dst: parseMac(addressing.routerLanMac), src: parseMac(addressing.senderMac), etherType: ETHERTYPE_IPV4 }
  const eth2: EthHeader = { dst: parseMac(addressing.receiverMac), src: parseMac(addressing.routerWanMac), etherType: ETHERTYPE_IPV4 }

  return {
    config,
    parsed,
    addressing,
    app,
    transportHeader,
    segment,
    ip1,
    ip2,
    packet1,
    packet2,
    eth1,
    eth2,
    frame1: buildEthernetFrame(eth1, packet1),
    frame2: buildEthernetFrame(eth2, packet2),
  }
}

/* ------------------------- view helpers (shared) ------------------------- */

export function transportView(p: BuiltPacket, header: TcpHeader | UdpHeader = p.transportHeader): HeaderView {
  const isTcp = p.config.transport === 'TCP'
  return {
    title: isTcp ? 'TCP header' : 'UDP header',
    layer: 4,
    byteLength: isTcp ? 20 : 8,
    fields: isTcp ? tcpFields(header as TcpHeader, p.app.bytes.length) : udpFields(header as UdpHeader),
  }
}

export const ipView = (h: Ipv4Header): HeaderView => ({ title: 'IPv4 header', layer: 3, byteLength: 20, fields: ipv4Fields(h) })
export const ethView = (h: EthHeader): HeaderView => ({ title: 'Ethernet II header', layer: 2, byteLength: ETH_HEADER_LEN, fields: ethFields(h) })

export function appView(p: BuiltPacket): HeaderView {
  return { title: p.app.title, layer: 7, byteLength: p.app.bytes.length, fields: p.app.fields }
}

export function buildParts(p: BuiltPacket, level: 'app' | 'segment' | 'packet' | 'frame', frame: Uint8Array = p.frame1): PduPart[] {
  const isTcp = p.config.transport === 'TCP'
  const parts: PduPart[] = [{ label: p.config.appProtocol === 'HTTP' ? 'HTTP request' : p.config.appProtocol === 'DNS' ? 'DNS query' : 'Message', kind: 'payload', layer: 7, bytes: p.app.bytes.length }]
  if (level === 'app') return parts
  parts.unshift({ label: isTcp ? 'TCP hdr' : 'UDP hdr', kind: 'header', layer: 4, bytes: isTcp ? 20 : 8 })
  if (level === 'segment') return parts
  parts.unshift({ label: 'IPv4 hdr', kind: 'header', layer: 3, bytes: 20 })
  if (level === 'packet') return parts
  const pad = frame.length - ETH_HEADER_LEN - FCS_LEN - p.packet1.length
  if (pad > 0) parts.push({ label: 'Pad', kind: 'trailer', layer: 2, bytes: pad })
  parts.unshift({ label: 'Eth hdr', kind: 'header', layer: 2, bytes: ETH_HEADER_LEN })
  parts.push({ label: 'FCS', kind: 'trailer', layer: 2, bytes: FCS_LEN })
  return parts
}

/** Static packet structure for the analyzer. */
export function buildPacketBundle(config: SimulationConfig): PacketBundle {
  const p = buildPacket(config)
  const fcs = (frame: Uint8Array): HeaderView => {
    const t = frame.subarray(frame.length - FCS_LEN)
    return { title: 'Frame Check Sequence', layer: 2, byteLength: FCS_LEN, fields: fcsFields((t[0] | (t[1] << 8) | (t[2] << 16) | (t[3] << 24)) >>> 0) }
  }
  const stage = (id: PacketStage['id'], label: string, description: string, eth: EthHeader, ip: Ipv4Header, frame: Uint8Array): PacketStage => ({
    id,
    label,
    description,
    headers: [ethView(eth), ipView(ip), transportView(p)],
    payload: appView(p),
    fcs: fcs(frame),
    parts: buildParts(p, 'frame', frame),
    bytes: frame,
  })
  return {
    config,
    addressing: p.addressing,
    payloadText: p.app.payloadText,
    appBytes: p.app.bytes,
    stages: [
      stage('hop1', `Hop 1: ${config.senderName.trim()} to Router (LAN side)`, 'The frame as it leaves the sender. The destination MAC is the router\'s interface, because the destination IP is on another network.', p.eth1, p.ip1.header, p.frame1),
      stage('hop2', 'Hop 2: Router to ' + config.receiverName.trim(), 'The frame the router rebuilds. IP addresses and the transport segment are unchanged, but MAC addresses, TTL, IP checksum and FCS are new.', p.eth2, p.ip2.header, p.frame2),
    ],
  }
}
