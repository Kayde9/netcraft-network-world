import { formatMac, ipToString } from '../../simulation/addressing'
import { hex } from '../../simulation/bytes'
import { parseEthernetFrame, parseIpv4 } from '../../simulation/headers'
import { buildPacket } from '../../simulation/packet'
import type { SimulationConfig } from '../../simulation/types'
import { hasErrors, validateConfig } from '../../simulation/validation'

export interface ComparisonRow {
  field: string
  /** On the link into the router. */
  before: string
  /** On the link out of the router. */
  after: string
  changed: boolean
  note: string
}

export interface RouterComparison {
  rows: ComparisonRow[]
  /** True when the transport segment bytes are identical before and after forwarding. */
  segmentUnchanged: boolean
  /** True when the Ethernet frame bytes are identical before and after (never true for a valid forwarding step). */
  frameUnchanged: boolean
}

/**
 * Compares the frame entering the router with the frame leaving it. Every value is read back out of the
 * simulated bytes, so the table cannot disagree with what the packet inspector shows.
 */
export function routerComparison(config: SimulationConfig): RouterComparison | null {
  if (hasErrors(validateConfig(config))) return null
  const p = buildPacket(config)
  const inFrame = parseEthernetFrame(p.frame1)!
  const outFrame = parseEthernetFrame(p.frame2)!
  const inIp = parseIpv4(inFrame.payload)!
  const outIp = parseIpv4(outFrame.payload)!
  const same = (a: string, b: string) => a === b
  const row = (field: string, before: string, after: string, note: string): ComparisonRow => ({ field, before, after, changed: !same(before, after), note })

  const segmentUnchanged = inIp.payload.length === outIp.payload.length && inIp.payload.every((b, i) => b === outIp.payload[i])
  const frameUnchanged = p.frame1.length === p.frame2.length && p.frame1.every((b, i) => b === p.frame2[i])

  return {
    segmentUnchanged,
    frameUnchanged,
    rows: [
      row('Ethernet source MAC', formatMac(inFrame.header.src), formatMac(outFrame.header.src), 'Each link is addressed from the sending interface of that link.'),
      row('Ethernet destination MAC', formatMac(inFrame.header.dst), formatMac(outFrame.header.dst), 'The next hop on each link: first the router, then the receiver.'),
      row('Frame check sequence', hex(inFrame.fcsReceived, 8), hex(outFrame.fcsReceived, 8), 'Recalculated because the frame contents changed.'),
      row('IP source address', ipToString(inIp.header.src), ipToString(outIp.header.src), 'End-to-end address: not changed by ordinary forwarding.'),
      row('IP destination address', ipToString(inIp.header.dst), ipToString(outIp.header.dst), 'End-to-end address: the router only reads it to choose the next hop.'),
      row('IP TTL', String(inIp.header.ttl), String(outIp.header.ttl), 'Every router lowers the TTL by one.'),
      row('IP header checksum', hex(inIp.header.checksum, 4), hex(outIp.header.checksum, 4), 'Recomputed because the TTL changed.'),
      row('Transport segment', `${inIp.payload.length} bytes`, segmentUnchanged ? `${outIp.payload.length} bytes (identical)` : `${outIp.payload.length} bytes (different)`, 'Ports and payload are untouched by an ordinary router.'),
    ],
  }
}
