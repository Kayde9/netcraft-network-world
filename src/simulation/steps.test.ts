import { describe, expect, it } from 'vitest'
import { FAULT_SCENARIOS } from './faults'
import { runSimulation } from './steps'
import { DEFAULT_CONFIG } from './validation'
import type { SimulationConfig } from './types'

const DNS: SimulationConfig = { ...DEFAULT_CONFIG, appProtocol: 'DNS', transport: 'UDP', message: 'example.com', dstPort: '53' }

describe('step generator (no fault)', () => {
  for (const [name, cfg] of [['HTTP/TCP', DEFAULT_CONFIG], ['DNS/UDP', DNS], ['DNS/TCP', { ...DNS, transport: 'TCP' as const }]] as const) {
    it(`${name}: 16 ordered steps ending with the original payload`, () => {
      const r = runSimulation(cfg)
      expect(r.failure).toBeUndefined()
      expect(r.steps).toHaveLength(16)
      expect(r.steps.map((s) => s.layer)).toEqual([7, 6, 5, 4, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5, 6, 7])
      expect(r.steps.map((s) => s.device)).toEqual([...Array(7).fill('sender'), 'switch', 'router', ...Array(7).fill('receiver')])
      expect(r.steps.every((s) => s.status === 'ok')).toBe(true)
      const last = r.steps[15]
      expect(last.header!.fields.find((f) => f.name === 'Recovered payload')!.value).toBe(cfg.message)
      expect(last.header!.fields.find((f) => f.name === 'Matches original payload')!.value).toBe('PASS')
    })
  }

  it('is deterministic', () => {
    expect(JSON.stringify(runSimulation(DEFAULT_CONFIG).steps)).toBe(JSON.stringify(runSimulation(DEFAULT_CONFIG).steps))
  })

  it('PDU sizes grow while encapsulating and shrink while decapsulating', () => {
    const sizes = runSimulation(DEFAULT_CONFIG).steps.map((s) => s.parts.reduce((n, p) => n + p.bytes, 0))
    expect(sizes[3]).toBeGreaterThan(sizes[0])
    expect(sizes[4]).toBeGreaterThan(sizes[3])
    expect(sizes[5]).toBeGreaterThan(sizes[4])
    expect(sizes[15]).toBe(sizes[0])
  })

  it('returns no steps for an invalid config', () => {
    const r = runSimulation({ ...DEFAULT_CONFIG, dstIp: '1.2.3' })
    expect(r.steps).toHaveLength(0)
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true)
  })
})

describe('fault scenarios', () => {
  it('wrong destination IP fails at the router', () => {
    const r = runSimulation(DEFAULT_CONFIG, 'wrong-destination-ip')
    expect(r.failure!.device).toBe('router')
    expect(r.steps.at(-1)!.status).toBe('error')
    expect(r.steps).toHaveLength(9)
    expect(r.config.dstIp).toBe('10.0.0.6')
  })
  it('closed port fails at the receiver transport layer (TCP RST / UDP ICMP)', () => {
    const tcp = runSimulation(DEFAULT_CONFIG, 'closed-port')
    expect(tcp.steps.at(-1)!.layer).toBe(4)
    expect(tcp.steps.at(-1)!.status).toBe('error')
    expect(tcp.failure!.symptom).toContain('RST')
    const udp = runSimulation(DNS, 'closed-port')
    expect(udp.failure!.symptom).toContain('ICMP')
  })
  it('packet loss stops on the router-receiver link', () => {
    const r = runSimulation(DEFAULT_CONFIG, 'packet-loss')
    expect(r.steps.at(-1)!.status).toBe('dropped')
    expect(r.steps.at(-1)!.onLink).toBe('router-receiver')
    expect(r.steps.at(-1)!.links['router-receiver']).toBe('lost')
  })
  it('corrupted frame is caught by the FCS at the receiver data link layer', () => {
    const r = runSimulation(DEFAULT_CONFIG, 'corrupted-frame')
    const last = r.steps.at(-1)!
    expect(last.layer).toBe(2)
    expect(last.device).toBe('receiver')
    expect(last.status).toBe('error')
    expect(last.header!.fields.find((f) => f.name === 'FCS check')!.value).toBe('FAIL')
  })
  it('invalid config is rejected by the real validator', () => {
    const r = runSimulation(DEFAULT_CONFIG, 'invalid-config')
    expect(r.steps).toHaveLength(1)
    expect(r.failure!.device).toBe('configuration')
    expect(r.steps[0].header!.fields.map((f) => f.name)).toEqual(expect.arrayContaining(['dstIp', 'srcPort', 'transport']))
  })
  it('every scenario is deterministic and defines a failure', () => {
    for (const f of FAULT_SCENARIOS) {
      const a = runSimulation(DEFAULT_CONFIG, f.id)
      const b = runSimulation(DEFAULT_CONFIG, f.id)
      expect(a.failure).toBeDefined()
      expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    }
  })
})
