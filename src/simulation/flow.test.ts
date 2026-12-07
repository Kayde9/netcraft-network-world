import { describe, expect, it } from 'vitest'
import { buildFlow, cablePosition, flattenParts, stageAt, unitName } from './flow'
import { runSimulation } from './steps'
import { DEFAULT_CONFIG } from './validation'
import type { FaultId, SimulationConfig } from './types'

const flow = (fault?: FaultId, config: SimulationConfig = DEFAULT_CONFIG) => buildFlow(runSimulation(config, fault))
const units = (f: ReturnType<typeof flow>, phase: string) => f.stages.filter((s) => s.phase === phase).map((s) => s.unit)

describe('encapsulation and decapsulation flow', () => {
  it('goes Data, Segment, Packet, Frame, Bits out of the sender and Bits, Frame, Packet, Segment, Data up the receiver', () => {
    const f = flow()
    expect(units(f, 'encapsulation')).toEqual(['Data', 'Segment', 'Packet', 'Frame', 'Bits'])
    expect(units(f, 'decapsulation')).toEqual(['Bits', 'Frame', 'Packet', 'Segment', 'Data'])
    expect(f.stages.map((s) => s.phase)).toEqual([...Array(5).fill('encapsulation'), ...Array(2).fill('transit'), ...Array(5).fill('decapsulation')])
    expect(f.stages.every((s) => s.status === 'ok')).toBe(true)
  })

  it('covers OSI layers 7-5, 4, 3, 2, 1 on the way out and the reverse on the way in', () => {
    const f = flow()
    expect(f.stages.filter((s) => s.phase === 'encapsulation').map((s) => s.layers)).toEqual([[7, 6, 5], [4], [3], [2], [1]])
    expect(f.stages.filter((s) => s.phase === 'decapsulation').map((s) => s.layers)).toEqual([[1], [2], [3], [4], [7, 6, 5]])
  })

  it('nests the real headers: each stage adds one wrapper, sizes add up to the bytes', () => {
    const f = flow()
    const by = (id: string) => f.stages.find((s) => s.id === id)!
    expect(flattenParts(by('s-data').level).map((p) => p.id)).toEqual(['data'])
    expect(flattenParts(by('s-segment').level).map((p) => p.id)).toEqual(['transport', 'data'])
    expect(flattenParts(by('s-packet').level).map((p) => p.id)).toEqual(['network', 'transport', 'data'])
    const frame = flattenParts(by('s-frame').level)
    expect(frame.map((p) => p.id)).toEqual(expect.arrayContaining(['link-head', 'network', 'transport', 'data', 'link-tail']))
    expect(frame.reduce((n, p) => n + p.bytes, 0)).toBe(by('s-frame').step!.bytes.length)
    expect(by('s-bits').bits).toHaveLength(by('s-frame').step!.bytes.length * 8)
    expect(by('s-bits').bits).toMatch(/^[01]+$/)
  })

  it('uses the simulated addresses, ports and message, not examples', () => {
    const cfg = { ...DEFAULT_CONFIG, message: 'Zebra 42', srcIp: '10.1.2.3', dstIp: '172.16.5.9', srcPort: '40123', dstPort: '8080', transport: 'UDP' as const, appProtocol: 'TEXT' as const }
    const f = buildFlow(runSimulation(cfg))
    const frame = flattenParts(f.stages.find((s) => s.id === 's-frame')!.level)
    const text = JSON.stringify(frame.map((p) => p.view?.fields))
    for (const v of ['10.1.2.3', '172.16.5.9', '40123', '8080', 'Zebra 42']) expect(text).toContain(v)
    expect(f.message).toBe('Zebra 42')
    const rx = f.stages.find((s) => s.id === 'r-data')!
    expect(flattenParts(rx.level)[0].view!.fields.find((x) => x.name === 'Message')!.value).toBe('Zebra 42')
  })

  it('the router rewrites the frame: same IP addresses, lower TTL, new MAC addresses', () => {
    const f = flow()
    const out = flattenParts(f.stages.find((s) => s.id === 's-frame')!.level)
    const after = flattenParts(f.stages.find((s) => s.id === 't-router')!.level)
    const ip = (parts: typeof out) => parts.find((p) => p.id === 'network')!.facts
    expect(ip(out)[0]).toBe(ip(after)[0])
    expect(ip(out)[1]).toBe('TTL 64')
    expect(ip(after)[1]).toBe('TTL 63')
    expect(out.find((p) => p.id === 'link-head')!.facts[0]).not.toBe(after.find((p) => p.id === 'link-head')!.facts[0])
  })

  it('the receiver removes the headers from the outside in, remembering what was removed', () => {
    const f = flow()
    const r = f.stages.filter((s) => s.phase === 'decapsulation')
    expect(r.map((s) => s.removed.map((p) => p.id))).toEqual([[], [], ['link-head', 'link-tail'], ['link-head', 'link-tail', 'network'], ['link-head', 'link-tail', 'network', 'transport']])
    expect(r.map((s) => s.next)).toEqual(['Frame', 'Packet', 'Segment', 'Data', null])
  })

  it('packet loss: nothing after the lost frame is reached', () => {
    const f = flow('packet-loss')
    expect(f.stages.some((s) => s.id === 't-link' && s.status === 'dropped')).toBe(true)
    expect(f.stages.filter((s) => s.phase === 'decapsulation').every((s) => s.status === 'unreached')).toBe(true)
  })

  it('a corrupted frame shows the flipped bit and stops at the Data Link layer', () => {
    const f = flow('corrupted-frame')
    expect(f.stages.find((s) => s.id === 'r-bits')!.flipped).toHaveLength(1)
    expect(f.stages.find((s) => s.id === 'r-frame')!.status).toBe('error')
    expect(f.stages.find((s) => s.id === 'r-packet')!.status).toBe('unreached')
  })

  it('a closed port stops at the transport layer; an invalid config has no flow', () => {
    const f = flow('closed-port')
    expect(f.stages.find((s) => s.id === 'r-segment')!.status).toBe('error')
    expect(f.stages.find((s) => s.id === 'r-data')!.status).toBe('unreached')
    expect(flow('invalid-config').stages).toHaveLength(0)
  })

  it('maps playback steps to stages and places bits on the cable', () => {
    const result = runSimulation(DEFAULT_CONFIG)
    const f = buildFlow(result)
    expect(stageAt(f, -1)).toBeNull()
    const seen = result.steps.map((_, i) => stageAt(f, i)!.stage.id)
    expect(seen[0]).toBe('s-data')
    expect(seen.at(-1)).toBe('r-data')
    expect(new Set(seen).size).toBe(f.stages.length)
    const positions = f.stages.map((s) => cablePosition(s)).filter((p): p is number => p !== null)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('supports UDP: the layer 4 unit is a datagram with an 8-byte header', () => {
    const udp = { ...DEFAULT_CONFIG, transport: 'UDP' as const, appProtocol: 'TEXT' as const, dstPort: '5300' }
    const f = buildFlow(runSimulation(udp))
    expect(f.transport).toBe('UDP')
    expect(unitName('Segment', f.transport)).toBe('Datagram')
    expect(f.stages.filter((s) => s.unit === 'Segment').map((s) => s.label)).toEqual(['Datagram', 'Datagram'])
    const seg = flattenParts(f.stages.find((s) => s.id === 's-segment')!.level)[0]
    expect(seg.label).toBe('UDP header')
    expect(seg.bytes).toBe(8)
    expect(f.stages.every((s) => s.status === 'ok')).toBe(true)
    expect(unitName('Segment', 'TCP')).toBe('Segment')
  })

  it('the router removes the incoming frame and builds a new one while the packet is forwarded', () => {
    const f = flow()
    const r = f.stages.find((s) => s.id === 't-router')!
    expect(flattenParts(r.incoming).map((p) => p.id)).toEqual(expect.arrayContaining(['link-head', 'network', 'transport', 'data', 'link-tail']))
    expect(r.active).toEqual(['link-head', 'link-tail'])
    expect(r.changed['link-head']).toEqual(expect.arrayContaining(['Source MAC', 'Destination MAC']))
    expect(r.changed.network).toEqual(expect.arrayContaining(['TTL', 'Header Checksum']))
    expect(r.changed.transport).toBeUndefined()
    expect(r.changed.data).toBeUndefined()
  })
})
