import type { Addressing } from './types'

export function parseIPv4(text: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text.trim())
  if (!m) return null
  const octets = m.slice(1).map((o) => ({ s: o, n: Number(o) }))
  if (octets.some((o) => o.n > 255 || (o.s.length > 1 && o.s.startsWith('0')))) return null
  return octets.map((o) => o.n)
}

export const ipToString = (o: number[]): string => o.join('.')

export function sameSubnet24(a: number[], b: number[]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
}

export function gatewayFor(ip: number[]): number[] {
  return [ip[0], ip[1], ip[2], 1]
}

export function networkCidr(ip: number[]): string {
  return `${ip[0]}.${ip[1]}.${ip[2]}.0/24`
}

export function formatMac(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(':')
}

export function parseMac(mac: string): number[] {
  return mac.split(':').map((h) => parseInt(h, 16))
}

/**
 * Simulated MAC addresses are derived deterministically from the IPv4 address.
 * The first octet 0x02 sets the "locally administered" bit, so they can never
 * be mistaken for real vendor-assigned hardware addresses.
 */
export function simulatedMac(kind: 'host' | 'router', ip: number[]): number[] {
  return [0x02, kind === 'host' ? 0x00 : 0x1f, ...ip]
}

export function buildAddressing(srcIp: number[], dstIp: number[]): Addressing {
  const gwLan = gatewayFor(srcIp)
  const gwWan = gatewayFor(dstIp)
  return {
    senderMac: formatMac(simulatedMac('host', srcIp)),
    routerLanMac: formatMac(simulatedMac('router', gwLan)),
    routerWanMac: formatMac(simulatedMac('router', gwWan)),
    receiverMac: formatMac(simulatedMac('host', dstIp)),
    gatewayLan: ipToString(gwLan),
    gatewayWan: ipToString(gwWan),
  }
}

/** A different host on the same /24 as `ip`, used by the wrong-destination-IP scenario. */
export function neighbourHost(ip: number[]): number[] {
  let last = ip[3] + 1
  if (last > 254) last = 2
  return [ip[0], ip[1], ip[2], last]
}
