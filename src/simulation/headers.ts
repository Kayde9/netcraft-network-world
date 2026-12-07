import { formatMac, ipToString } from './addressing'
import { concat, crc32, hex, internetChecksum, readU16, readU32, u16, u32 } from './bytes'
import type { HeaderField, TransportProtocol } from './types'

export const ETHERTYPE_IPV4 = 0x0800
export const PROTO_NUMBER: Record<TransportProtocol, number> = { TCP: 6, UDP: 17 }
export const ETH_HEADER_LEN = 14
export const FCS_LEN = 4
export const MIN_ETH_PAYLOAD = 46

/* ----------------------------- Ethernet II ----------------------------- */

export interface EthHeader {
  dst: number[]
  src: number[]
  etherType: number
}

export interface ParsedFrame {
  header: EthHeader
  /** Everything between the Ethernet header and the FCS (may include padding). */
  payload: Uint8Array
  fcsReceived: number
  fcsComputed: number
  fcsOk: boolean
}

export function buildEthernetFrame(header: EthHeader, payload: Uint8Array): Uint8Array {
  const padded =
    payload.length < MIN_ETH_PAYLOAD ? concat(payload, new Uint8Array(MIN_ETH_PAYLOAD - payload.length)) : payload
  const body = concat(Uint8Array.from(header.dst), Uint8Array.from(header.src), u16(header.etherType), padded)
  const fcs = crc32(body)
  // The FCS is transmitted least-significant byte first.
  return concat(body, Uint8Array.of(fcs & 0xff, (fcs >>> 8) & 0xff, (fcs >>> 16) & 0xff, (fcs >>> 24) & 0xff))
}

export function parseEthernetFrame(frame: Uint8Array): ParsedFrame | null {
  if (frame.length < ETH_HEADER_LEN + FCS_LEN) return null
  const body = frame.subarray(0, frame.length - FCS_LEN)
  const t = frame.subarray(frame.length - FCS_LEN)
  const fcsReceived = (t[0] | (t[1] << 8) | (t[2] << 16) | (t[3] << 24)) >>> 0
  const fcsComputed = crc32(body)
  return {
    header: { dst: Array.from(frame.subarray(0, 6)), src: Array.from(frame.subarray(6, 12)), etherType: readU16(frame, 12) },
    payload: frame.slice(ETH_HEADER_LEN, frame.length - FCS_LEN),
    fcsReceived,
    fcsComputed,
    fcsOk: fcsReceived === fcsComputed,
  }
}

export function ethFields(h: EthHeader): HeaderField[] {
  return [
    { name: 'Destination MAC', value: formatMac(h.dst), description: 'Hardware address of the next device on this local link (not the final destination).' },
    { name: 'Source MAC', value: formatMac(h.src), description: 'Hardware address of the interface that transmitted this frame (simulated, locally administered).' },
    { name: 'EtherType', value: h.etherType === ETHERTYPE_IPV4 ? 'IPv4' : hex(h.etherType, 4), hex: hex(h.etherType, 4), description: 'Identifies the protocol carried in the frame payload; 0x0800 means IPv4.' },
  ]
}

export function fcsFields(received: number, computed?: number): HeaderField[] {
  const f: HeaderField[] = [
    { name: 'FCS (CRC-32)', value: hex(received, 8), hex: hex(received, 8), description: 'Frame Check Sequence: a CRC-32 over the Ethernet header and payload, used to detect corruption.' },
  ]
  if (computed !== undefined)
    f.push({ name: 'Recomputed CRC-32', value: hex(computed, 8), hex: hex(computed, 8), description: 'CRC computed by the receiving NIC over the received bytes. It must equal the FCS.' })
  return f
}

/* -------------------------------- IPv4 -------------------------------- */

export interface Ipv4Header {
  dscp: number
  totalLength: number
  identification: number
  dontFragment: boolean
  ttl: number
  protocol: number
  checksum: number
  src: number[]
  dst: number[]
}

export function serializeIpv4(h: Ipv4Header): Uint8Array {
  return concat(
    Uint8Array.of(0x45, h.dscp),
    u16(h.totalLength),
    u16(h.identification),
    u16(h.dontFragment ? 0x4000 : 0),
    Uint8Array.of(h.ttl, h.protocol),
    u16(h.checksum),
    Uint8Array.from(h.src),
    Uint8Array.from(h.dst),
  )
}

/** Builds the 20-byte header and fills in the header checksum. */
export function buildIpv4Header(h: Omit<Ipv4Header, 'checksum'>): { header: Ipv4Header; bytes: Uint8Array } {
  const withZero = { ...h, checksum: 0 }
  const checksum = internetChecksum(serializeIpv4(withZero))
  const header = { ...h, checksum }
  return { header, bytes: serializeIpv4(header) }
}

export interface ParsedIpv4 {
  header: Ipv4Header
  headerLength: number
  payload: Uint8Array
  checksumOk: boolean
  computedChecksum: number
}

export function parseIpv4(packet: Uint8Array): ParsedIpv4 | null {
  if (packet.length < 20 || packet[0] >> 4 !== 4) return null
  const headerLength = (packet[0] & 0x0f) * 4
  if (headerLength < 20 || packet.length < headerLength) return null
  const totalLength = readU16(packet, 2)
  const header: Ipv4Header = {
    dscp: packet[1],
    totalLength,
    identification: readU16(packet, 4),
    dontFragment: (readU16(packet, 6) & 0x4000) !== 0,
    ttl: packet[8],
    protocol: packet[9],
    checksum: readU16(packet, 10),
    src: Array.from(packet.subarray(12, 16)),
    dst: Array.from(packet.subarray(16, 20)),
  }
  // Summing a header that includes its own checksum must give 0 when it is intact.
  const verify = internetChecksum(packet.subarray(0, headerLength))
  return {
    header,
    headerLength,
    payload: packet.slice(headerLength, totalLength),
    checksumOk: verify === 0,
    computedChecksum: internetChecksum(serializeIpv4({ ...header, checksum: 0 })),
  }
}

export function ipv4Fields(h: Ipv4Header): HeaderField[] {
  const proto = h.protocol === 6 ? 'TCP (6)' : h.protocol === 17 ? 'UDP (17)' : String(h.protocol)
  return [
    { name: 'Version', value: '4', hex: '0x4', description: 'IP version 4.' },
    { name: 'IHL', value: '5 (20 bytes)', hex: '0x5', description: 'Header length in 32-bit words. 5 words = 20 bytes, so no IP options are present.' },
    { name: 'DSCP / ECN', value: String(h.dscp), hex: hex(h.dscp, 2), description: 'Differentiated services and congestion notification; 0 means default best-effort treatment.' },
    { name: 'Total Length', value: `${h.totalLength} bytes`, hex: hex(h.totalLength, 4), description: 'Length of the whole IP packet: header plus transport segment.' },
    { name: 'Identification', value: String(h.identification), hex: hex(h.identification, 4), description: 'Identifier used to reassemble fragments. Derived deterministically from the flow in this simulator.' },
    { name: 'Flags', value: h.dontFragment ? 'Don\'t Fragment (DF)' : 'none', hex: h.dontFragment ? '0x2' : '0x0', description: 'DF tells routers not to fragment the packet.' },
    { name: 'Fragment Offset', value: '0', hex: '0x0000', description: 'Position of this fragment in the original packet. 0 because the packet is not fragmented.' },
    { name: 'TTL', value: String(h.ttl), hex: hex(h.ttl, 2), description: 'Time to live: each router decrements it and discards the packet at 0, preventing routing loops.' },
    { name: 'Protocol', value: proto, hex: hex(h.protocol, 2), description: 'Which transport protocol the payload belongs to.' },
    { name: 'Header Checksum', value: hex(h.checksum, 4), hex: hex(h.checksum, 4), description: 'Internet checksum of the IP header only. Routers recompute it whenever TTL changes.' },
    { name: 'Source IP', value: ipToString(h.src), description: 'Logical address of the original sender. It stays the same end to end.' },
    { name: 'Destination IP', value: ipToString(h.dst), description: 'Logical address of the final receiver. It stays the same end to end.' },
  ]
}

/* ---------------------------- TCP and UDP ---------------------------- */

function pseudoHeader(src: number[], dst: number[], protocol: number, length: number): Uint8Array {
  return concat(Uint8Array.from(src), Uint8Array.from(dst), Uint8Array.of(0, protocol), u16(length))
}

export interface TcpHeader {
  srcPort: number
  dstPort: number
  seq: number
  ack: number
  flags: number
  window: number
  checksum: number
  urgent: number
}

export const TCP_FLAG = { FIN: 0x01, SYN: 0x02, RST: 0x04, PSH: 0x08, ACK: 0x10, URG: 0x20 } as const

export function tcpFlagNames(flags: number): string {
  const names = (Object.keys(TCP_FLAG) as Array<keyof typeof TCP_FLAG>).filter((k) => flags & TCP_FLAG[k])
  return names.length ? names.join(', ') : 'none'
}

function serializeTcp(h: TcpHeader): Uint8Array {
  return concat(u16(h.srcPort), u16(h.dstPort), u32(h.seq), u32(h.ack), u16((5 << 12) | h.flags), u16(h.window), u16(h.checksum), u16(h.urgent))
}

export function buildTcpSegment(h: Omit<TcpHeader, 'checksum'>, payload: Uint8Array, srcIp: number[], dstIp: number[]): { header: TcpHeader; bytes: Uint8Array } {
  const zero = { ...h, checksum: 0 }
  const body = concat(serializeTcp(zero), payload)
  const checksum = internetChecksum(concat(pseudoHeader(srcIp, dstIp, 6, body.length), body))
  const header = { ...h, checksum }
  return { header, bytes: concat(serializeTcp(header), payload) }
}

export interface ParsedTcp {
  header: TcpHeader
  payload: Uint8Array
  checksumOk: boolean
  computedChecksum: number
}

export function parseTcpSegment(segment: Uint8Array, srcIp: number[], dstIp: number[]): ParsedTcp | null {
  if (segment.length < 20) return null
  const dataOffset = (segment[12] >> 4) * 4
  if (dataOffset < 20 || segment.length < dataOffset) return null
  const header: TcpHeader = {
    srcPort: readU16(segment, 0),
    dstPort: readU16(segment, 2),
    seq: readU32(segment, 4),
    ack: readU32(segment, 8),
    flags: segment[13] & 0x3f,
    window: readU16(segment, 14),
    checksum: readU16(segment, 16),
    urgent: readU16(segment, 18),
  }
  const verify = internetChecksum(concat(pseudoHeader(srcIp, dstIp, 6, segment.length), segment))
  const zeroed = concat(serializeTcp({ ...header, checksum: 0 }), segment.subarray(dataOffset))
  return {
    header,
    payload: segment.slice(dataOffset),
    checksumOk: verify === 0,
    computedChecksum: internetChecksum(concat(pseudoHeader(srcIp, dstIp, 6, segment.length), zeroed)),
  }
}

export function tcpFields(h: TcpHeader, payloadLength: number): HeaderField[] {
  return [
    { name: 'Source Port', value: String(h.srcPort), hex: hex(h.srcPort, 4), description: 'Identifies the sending application (socket) on the source host.' },
    { name: 'Destination Port', value: String(h.dstPort), hex: hex(h.dstPort, 4), description: 'Identifies the receiving application. The receiver delivers the data to whichever process listens on this port.' },
    { name: 'Sequence Number', value: String(h.seq), hex: hex(h.seq, 8), description: 'Byte offset of the first payload byte in the stream; lets the receiver order data and detect loss.' },
    { name: 'Acknowledgment Number', value: String(h.ack), hex: hex(h.ack, 8), description: 'Next byte the sender expects to receive from the peer (valid because the ACK flag is set).' },
    { name: 'Data Offset', value: '5 (20 bytes)', hex: '0x5', description: 'TCP header length in 32-bit words. 5 means no TCP options (a simplification).' },
    { name: 'Flags', value: tcpFlagNames(h.flags), hex: hex(h.flags, 2), description: 'PSH asks the receiver to pass the data to the application promptly; ACK acknowledges received data.' },
    { name: 'Window Size', value: String(h.window), hex: hex(h.window, 4), description: 'Flow control: how many bytes the sender of this segment is willing to receive.' },
    { name: 'Checksum', value: hex(h.checksum, 4), hex: hex(h.checksum, 4), description: 'Covers the pseudo-header (IPs, protocol, length), TCP header and payload. Detects corruption end to end.' },
    { name: 'Urgent Pointer', value: String(h.urgent), hex: hex(h.urgent, 4), description: 'Only meaningful when URG is set; 0 here.' },
    { name: 'Payload Length', value: `${payloadLength} bytes`, description: 'Application bytes carried by this segment (derived from the IP total length).' },
  ]
}

export interface UdpHeader {
  srcPort: number
  dstPort: number
  length: number
  checksum: number
}

function serializeUdp(h: UdpHeader): Uint8Array {
  return concat(u16(h.srcPort), u16(h.dstPort), u16(h.length), u16(h.checksum))
}

export function buildUdpDatagram(h: Pick<UdpHeader, 'srcPort' | 'dstPort'>, payload: Uint8Array, srcIp: number[], dstIp: number[]): { header: UdpHeader; bytes: Uint8Array } {
  const length = 8 + payload.length
  const zero: UdpHeader = { ...h, length, checksum: 0 }
  let checksum = internetChecksum(concat(pseudoHeader(srcIp, dstIp, 17, length), serializeUdp(zero), payload))
  if (checksum === 0) checksum = 0xffff // 0 means "no checksum" in UDP, so a computed 0 is sent as all ones
  const header = { ...zero, checksum }
  return { header, bytes: concat(serializeUdp(header), payload) }
}

export interface ParsedUdp {
  header: UdpHeader
  payload: Uint8Array
  checksumOk: boolean
  computedChecksum: number
}

export function parseUdpDatagram(datagram: Uint8Array, srcIp: number[], dstIp: number[]): ParsedUdp | null {
  if (datagram.length < 8) return null
  const header: UdpHeader = { srcPort: readU16(datagram, 0), dstPort: readU16(datagram, 2), length: readU16(datagram, 4), checksum: readU16(datagram, 6) }
  const verify = internetChecksum(concat(pseudoHeader(srcIp, dstIp, 17, header.length), datagram.subarray(0, header.length)))
  const payload = datagram.slice(8, header.length)
  let computed = internetChecksum(concat(pseudoHeader(srcIp, dstIp, 17, header.length), serializeUdp({ ...header, checksum: 0 }), payload))
  if (computed === 0) computed = 0xffff
  return { header, payload, checksumOk: verify === 0, computedChecksum: computed }
}

export function udpFields(h: UdpHeader): HeaderField[] {
  return [
    { name: 'Source Port', value: String(h.srcPort), hex: hex(h.srcPort, 4), description: 'Identifies the sending application on the source host.' },
    { name: 'Destination Port', value: String(h.dstPort), hex: hex(h.dstPort, 4), description: 'Identifies the receiving application (53 is DNS).' },
    { name: 'Length', value: `${h.length} bytes`, hex: hex(h.length, 4), description: 'UDP header (8 bytes) plus payload.' },
    { name: 'Checksum', value: hex(h.checksum, 4), hex: hex(h.checksum, 4), description: 'Covers the pseudo-header, UDP header and payload. UDP has no sequence numbers, acknowledgments or retransmission.' },
  ]
}
