import { parseIPv4 } from '../../simulation/addressing'

/**
 * IPv4 address and subnet-mask arithmetic for the network editor. Addresses are unsigned 32-bit numbers. Masks are
 * prefix lengths from 8 to 30, the range where a subnet has usable host addresses and the simulator's simplifications hold.
 */
export const MIN_PREFIX = 8
export const MAX_PREFIX = 30

export function ipToNum(text: string): number | null {
  const o = parseIPv4(text)
  return o ? ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0 : null
}

export const numToIp = (n: number): string => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')

export const numToOctets = (n: number): number[] => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]

export const prefixToMaskNum = (prefix: number): number => (prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0)
export const prefixToMask = (prefix: number): string => numToIp(prefixToMaskNum(prefix))

/** Accepts "24", "/24" or "255.255.255.0". Returns null for anything that is not a valid contiguous mask in range. */
export function parsePrefix(text: string): number | null {
  const t = text.trim()
  let prefix: number
  if (/^\/?\d{1,2}$/.test(t)) prefix = Number(t.replace('/', ''))
  else {
    const m = ipToNum(t)
    if (m === null) return null
    // a valid mask is a run of ones followed by a run of zeros
    const inv = ~m >>> 0
    if ((inv & (inv + 1)) !== 0) return null
    prefix = 32 - Math.log2(inv + 1)
  }
  return Number.isInteger(prefix) && prefix >= MIN_PREFIX && prefix <= MAX_PREFIX ? prefix : null
}

export const networkOf = (ip: number, prefix: number): number => (ip & prefixToMaskNum(prefix)) >>> 0
export const broadcastOf = (ip: number, prefix: number): number => (networkOf(ip, prefix) | ~prefixToMaskNum(prefix)) >>> 0
export const sameNetwork = (a: number, b: number, prefix: number): boolean => networkOf(a, prefix) === networkOf(b, prefix)
export const formatNetwork = (ip: number, prefix: number): string => `${numToIp(networkOf(ip, prefix))}/${prefix}`

/** A usable host address: not the network address, not the broadcast address, and not a reserved range. */
export function isHostAddress(ip: number, prefix: number): boolean {
  if (ip === networkOf(ip, prefix) || ip === broadcastOf(ip, prefix)) return false
  const first = ip >>> 24
  return first !== 0 && first !== 127 && first < 224
}
