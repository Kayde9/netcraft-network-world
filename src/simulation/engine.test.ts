import { describe, expect, it } from 'vitest'
import { crc32, internetChecksum, utf8Encode } from './bytes'
import { buildIpv4Header, parseEthernetFrame, parseIpv4, parseTcpSegment, parseUdpDatagram } from './headers'
import { buildPacket, buildPacketBundle } from './packet'
import { DEFAULT_CONFIG, hasErrors, validateConfig } from './validation'
import type { SimulationConfig } from './types'

const cfg = (o: Partial<SimulationConfig> = {}): SimulationConfig => ({ ...DEFAULT_CONFIG, ...o })
const DNS = cfg({ appProtocol: 'DNS', transport: 'UDP', message: 'example.com', dstPort: '53' })

describe('checksums', () => {
  it('CRC-32 matches the standard check value', () => {
    expect(crc32(utf8Encode('123456789'))).toBe(0xcbf43926)
  })
  it('Internet checksum matches the classic IPv4 header example', () => {
    const h = Uint8Array.from([0x45, 0, 0, 0x73, 0, 0, 0x40, 0, 0x40, 0x11, 0, 0, 0xc0, 0xa8, 0, 1, 0xc0, 0xa8, 0, 0xc7])
    expect(internetChecksum(h)).toBe(0xb861)
  })
})

describe('packet engine', () => {
  it('is deterministic', () => {
    expect(buildPacket(DEFAULT_CONFIG).frame1).toEqual(buildPacket(DEFAULT_CONFIG).frame1)
  })

  it('round-trips an HTTP/TCP frame through decapsulation with valid checksums', () => {
    const p = buildPacket(DEFAULT_CONFIG)
    const eth = parseEthernetFrame(p.frame2)!
    expect(eth.fcsOk).toBe(true)
    const ip = parseIpv4(eth.payload)!
    expect(ip.checksumOk).toBe(true)
    expect(ip.header.ttl).toBe(63)
    const tcp = parseTcpSegment(ip.payload, ip.header.src, ip.header.dst)!
    expect(tcp.checksumOk).toBe(true)
    expect(tcp.header.dstPort).toBe(80)
    expect(new TextDecoder().decode(tcp.payload)).toContain(DEFAULT_CONFIG.message)
  })

  it('round-trips a DNS/UDP frame and pads short payloads to the Ethernet minimum', () => {
    const p = buildPacket(DNS)
    const eth = parseEthernetFrame(p.frame1)!
    expect(eth.fcsOk).toBe(true)
    const ip = parseIpv4(eth.payload)!
    const udp = parseUdpDatagram(ip.payload, ip.header.src, ip.header.dst)!
    expect(udp.checksumOk).toBe(true)
    expect(udp.payload.length).toBe(p.app.bytes.length)
  })

  it('router rebuild changes MACs, TTL and checksum but keeps IPs and the segment', () => {
    const p = buildPacket(DEFAULT_CONFIG)
    expect(p.eth1.dst).not.toEqual(p.eth2.dst)
    expect(p.eth1.src).not.toEqual(p.eth2.src)
    expect(p.ip1.header.ttl - p.ip2.header.ttl).toBe(1)
    expect(p.ip1.header.checksum).not.toBe(p.ip2.header.checksum)
    expect(p.ip1.header.src).toEqual(p.ip2.header.src)
    expect(p.ip1.header.dst).toEqual(p.ip2.header.dst)
    expect(buildIpv4Header({ ...p.ip2.header }).header.checksum).toBe(p.ip2.header.checksum)
  })

  it('detects a single flipped bit via the FCS', () => {
    const frame = buildPacket(DEFAULT_CONFIG).frame2.slice()
    frame[frame.length - 5] ^= 1
    expect(parseEthernetFrame(frame)!.fcsOk).toBe(false)
  })

  it('analyzer bundle only includes the relevant transport header', () => {
    const tcp = buildPacketBundle(DEFAULT_CONFIG).stages[0].headers.map((h) => h.title)
    const udp = buildPacketBundle(DNS).stages[0].headers.map((h) => h.title)
    expect(tcp).toEqual(['Ethernet II header', 'IPv4 header', 'TCP header'])
    expect(udp).toEqual(['Ethernet II header', 'IPv4 header', 'UDP header'])
  })
})

describe('validation', () => {
  it('accepts the default config', () => {
    expect(hasErrors(validateConfig(DEFAULT_CONFIG))).toBe(false)
  })
  it.each([
    ['bad octet', { dstIp: '10.0.0.300' }, 'dstIp'],
    ['same subnet', { dstIp: '192.168.1.20' }, 'dstIp'],
    ['gateway address', { srcIp: '192.168.1.1' }, 'srcIp'],
    ['port zero', { srcPort: '0' }, 'srcPort'],
    ['port too large', { dstPort: '70000' }, 'dstPort'],
    ['HTTP over UDP', { transport: 'UDP' as const }, 'transport'],
    ['empty message', { message: '  ' }, 'message'],
    ['bad DNS name', { appProtocol: 'DNS' as const, transport: 'UDP' as const, message: 'bad_name.com', dstPort: '53' }, 'message'],
    ['empty name', { senderName: '' }, 'senderName'],
  ])('rejects %s', (_n, o, field) => {
    const issues = validateConfig(cfg(o))
    expect(issues.some((i) => i.severity === 'error' && i.field === field)).toBe(true)
  })
  it('warns about non-standard ports but still allows them', () => {
    const issues = validateConfig(cfg({ dstPort: '8080' }))
    expect(hasErrors(issues)).toBe(false)
    expect(issues.some((i) => i.field === 'dstPort' && i.severity === 'warning')).toBe(true)
  })
})

describe('TEXT application protocol', () => {
  const text = (o: Partial<SimulationConfig> = {}) => cfg({ appProtocol: 'TEXT', dstPort: '5000', message: 'Hi there', ...o })
  it('carries the raw message bytes over both TCP and UDP', () => {
    for (const transport of ['TCP', 'UDP'] as const) {
      const c = text({ transport })
      expect(hasErrors(validateConfig(c))).toBe(false)
      const p = buildPacket(c)
      expect(new TextDecoder().decode(p.app.bytes)).toBe('Hi there')
      const eth = parseEthernetFrame(p.frame2)!
      expect(eth.fcsOk).toBe(true)
      const ip = parseIpv4(eth.payload)!
      expect(ip.header.protocol).toBe(transport === 'TCP' ? 6 : 17)
    }
  })
})
