import { gatewayFor, parseIPv4, sameSubnet24 } from './addressing'
import { utf8Encode } from './bytes'
import type { AppProtocol, SimulationConfig, ValidationIssue } from './types'

export const DEFAULT_PORT: Record<AppProtocol, number> = { HTTP: 80, DNS: 53, TEXT: 5000 }
export const MAX_MESSAGE_BYTES = 1000

export const DEFAULT_CONFIG: SimulationConfig = {
  senderName: 'Alice-PC',
  receiverName: 'Bob-PC',
  message: 'Hello Bob, this is a test message!',
  srcIp: '192.168.1.10',
  dstIp: '10.0.0.5',
  srcPort: '49152',
  dstPort: '80',
  transport: 'TCP',
  appProtocol: 'HTTP',
}

export function parsePort(text: string): number | null {
  if (!/^\d{1,5}$/.test(text.trim())) return null
  const n = Number(text)
  return n >= 1 && n <= 65535 ? n : null
}

export function validateHostname(name: string): string | null {
  if (name.length > 253) return 'Domain name is longer than 253 characters.'
  const labels = name.split('.')
  for (const label of labels) {
    if (label.length === 0) return 'Domain name contains an empty label (check for leading, trailing or doubled dots).'
    if (label.length > 63) return `Label "${label.slice(0, 12)}..." is longer than 63 characters.`
    if (!/^[A-Za-z0-9-]+$/.test(label)) return `Label "${label}" may only contain letters, digits and hyphens.`
    if (label.startsWith('-') || label.endsWith('-')) return `Label "${label}" must not start or end with a hyphen.`
  }
  return null
}

function checkIp(
  field: 'srcIp' | 'dstIp',
  text: string,
  issues: ValidationIssue[],
): number[] | null {
  const label = field === 'srcIp' ? 'Source' : 'Destination'
  const ip = parseIPv4(text)
  if (!ip) {
    issues.push({ field, severity: 'error', message: `${label} IP must be a dotted IPv4 address such as 192.168.1.10 (four numbers 0-255, no leading zeros).` })
    return null
  }
  if (ip[0] === 0 || ip[0] === 127 || ip[0] >= 224) {
    issues.push({ field, severity: 'error', message: `${label} IP ${text} is a reserved address (0.x.x.x, loopback, multicast or reserved) and cannot be used for a host.` })
    return null
  }
  if (ip[3] === 0 || ip[3] === 255) {
    issues.push({ field, severity: 'error', message: `${label} IP ${text} ends in .${ip[3]}, which is the network or broadcast address of its /24 network.` })
    return null
  }
  if (ip[3] === 1) {
    issues.push({ field, severity: 'error', message: `${label} IP ${text} is reserved for the router interface (default gateway) of its /24 network in this topology.` })
    return null
  }
  return ip
}

export function validateConfig(c: SimulationConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (field: ValidationIssue['field'], message: string) => issues.push({ field, severity: 'error', message })
  const warn = (field: ValidationIssue['field'], message: string) => issues.push({ field, severity: 'warning', message })

  for (const [field, value, label] of [
    ['senderName', c.senderName, 'Sender name'],
    ['receiverName', c.receiverName, 'Receiver name'],
  ] as const) {
    const v = value.trim()
    if (!v) err(field, `${label} is required.`)
    else if (v.length > 20) err(field, `${label} must be 20 characters or fewer.`)
    else if (!/^[A-Za-z0-9 _-]+$/.test(v)) err(field, `${label} may only contain letters, digits, spaces, hyphens and underscores.`)
  }

  const msg = c.message
  if (msg.trim().length === 0) {
    err('message', c.appProtocol === 'DNS' ? 'Enter a domain name to resolve, for example example.com.' : 'Message cannot be empty.')
  } else if (c.appProtocol === 'DNS') {
    const problem = validateHostname(msg.trim())
    if (problem) err('message', `DNS queries need a valid domain name. ${problem}`)
  } else if (utf8Encode(msg).length > MAX_MESSAGE_BYTES) {
    err('message', `Message is ${utf8Encode(msg).length} bytes; the simulator accepts at most ${MAX_MESSAGE_BYTES} bytes so the frame fits one 1500-byte Ethernet payload.`)
  }

  const src = checkIp('srcIp', c.srcIp, issues)
  const dst = checkIp('dstIp', c.dstIp, issues)
  if (src && dst) {
    if (src.join('.') === dst.join('.')) {
      err('dstIp', 'Source and destination IP addresses are identical. Pick two different hosts.')
    } else if (sameSubnet24(src, dst)) {
      err(
        'dstIp',
        `Both hosts are on ${src[0]}.${src[1]}.${src[2]}.0/24. This topology places a router between two different networks, so the destination must be on another /24 network (for example 10.0.0.5).`,
      )
    }
  }

  const srcPort = parsePort(c.srcPort)
  const dstPort = parsePort(c.dstPort)
  if (srcPort === null) err('srcPort', 'Source port must be a whole number from 1 to 65535.')
  else if (srcPort < 1024) warn('srcPort', 'Ports below 1024 are well-known ports; clients normally use an ephemeral port (49152-65535).')
  if (dstPort === null) err('dstPort', 'Destination port must be a whole number from 1 to 65535.')
  else if (dstPort !== DEFAULT_PORT[c.appProtocol])
    warn('dstPort', `${c.appProtocol === 'TEXT' ? 'This plain text demo' : c.appProtocol} normally uses port ${DEFAULT_PORT[c.appProtocol]}. The simulator assumes the receiver listens on port ${dstPort}.`)

  if (c.appProtocol === 'HTTP' && c.transport === 'UDP')
    err('transport', 'HTTP/1.1 requires a reliable byte stream, so it runs over TCP, not UDP. Choose TCP, or switch to DNS.')
  if (c.appProtocol === 'DNS' && c.transport === 'TCP')
    warn('transport', 'DNS normally uses UDP for small queries. TCP is valid (RFC 7766) and adds a 2-byte length prefix to the message.')

  return issues
}

export const hasErrors = (issues: ValidationIssue[]): boolean => issues.some((i) => i.severity === 'error')

/** Parsed numeric form of a config that already passed validation. */
export interface ParsedConfig {
  src: number[]
  dst: number[]
  gatewayLan: number[]
  gatewayWan: number[]
  srcPort: number
  dstPort: number
}

export function parseValidConfig(c: SimulationConfig): ParsedConfig {
  const src = parseIPv4(c.srcIp)!
  const dst = parseIPv4(c.dstIp)!
  return { src, dst, gatewayLan: gatewayFor(src), gatewayWan: gatewayFor(dst), srcPort: parsePort(c.srcPort)!, dstPort: parsePort(c.dstPort)! }
}
