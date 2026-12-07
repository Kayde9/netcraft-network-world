import { describe, expect, it } from 'vitest'
import { utf8Decode } from '../../simulation/bytes'
import { parseEthernetFrame, parseIpv4, parseTcpSegment, parseUdpDatagram } from '../../simulation/headers'
import { buildPacket } from '../../simulation/packet'
import { runSimulation } from '../../simulation/steps'
import type { SimulationConfig } from '../../simulation/types'
import { MISSION_BY_ID } from '../progress/missions'
import { completeMission, emptyProgress, missionState, totalXp } from '../progress/progression'
import { createProgressStore } from '../progress/progressStore'
import { COMPUTERS, DEFAULT_JOURNEY_CONFIG } from './computers'
import { verifyJourneyEvidence } from './evidence'
import { createJourneyStore, type TimerApi } from './journeyStore'
import { IDLE_PLAYBACK, playbackReducer, type PlaybackState } from './playback'
import { PROTOCOL_NOTES } from './protocolNotes'
import { routerComparison } from './routerComparison'
import { packetTarget } from '../scene/packetTarget'

const UDP: SimulationConfig = { ...DEFAULT_JOURNEY_CONFIG, transport: 'UDP' }
const NOW = '2026-01-01T00:00:00.000Z'

/** A controllable replacement for setInterval so playback can be tested deterministically. */
function fakeTimers() {
  let fn: (() => void) | null = null
  let started = 0
  let cleared = 0
  const api: TimerApi = {
    setInterval: (f) => {
      fn = f
      started++
      return started
    },
    clearInterval: () => {
      fn = null
      cleared++
    },
  }
  return { api, tick: () => fn?.(), active: () => fn !== null, counts: () => ({ started, cleared }) }
}

describe('encapsulation (existing engine, driven by the journey config)', () => {
  for (const [name, cfg] of [['TCP', DEFAULT_JOURNEY_CONFIG], ['UDP', UDP]] as const) {
    it(`${name}: each sender layer adds exactly its own header or trailer`, () => {
      const steps = runSimulation(cfg).steps
      const labels = (i: number) => steps[i].parts.map((p) => p.label)
      const hdr = name === 'TCP' ? 'TCP hdr' : 'UDP hdr'
      expect(labels(0)).toEqual(['Message'])
      expect(labels(3)).toEqual([hdr, 'Message'])
      expect(labels(4)).toEqual(['IPv4 hdr', hdr, 'Message'])
      expect(labels(5)).toEqual(expect.arrayContaining(['Eth hdr', 'IPv4 hdr', hdr, 'Message', 'FCS']))
      const size = (i: number) => steps[i].parts.reduce((n, p) => n + p.bytes, 0)
      expect(size(3)).toBeGreaterThan(size(0))
      expect(size(4)).toBe(size(3) + 20)
      expect(size(5)).toBeGreaterThan(size(4))
    })

    it(`${name}: PDU bytes are real: they match the parts and the layer fields`, () => {
      const steps = runSimulation(cfg).steps
      for (const s of steps) expect(s.bytes.length).toBe(s.parts.reduce((n, p) => n + p.bytes, 0))
      expect(steps.map((s) => s.pduType).slice(0, 7)).toEqual(['Data', 'Data', 'Data', name === 'TCP' ? 'Segment' : 'Datagram', 'Packet', 'Frame', 'Bits'])
      const frame = parseEthernetFrame(steps[5].bytes)!
      expect(frame.fcsOk).toBe(true)
    })
  }

  it('the Physical step carries the same bytes as the Data Link frame, shown as bits', () => {
    const steps = runSimulation(DEFAULT_JOURNEY_CONFIG).steps
    expect(steps[6].bytes).toEqual(steps[5].bytes)
    expect(steps[6].layer).toBe(1)
  })
})

describe('decapsulation', () => {
  for (const [name, cfg] of [['TCP', DEFAULT_JOURNEY_CONFIG], ['UDP', UDP]] as const) {
    it(`${name}: the receiver strips headers in reverse order and recovers the original message`, () => {
      const steps = runSimulation(cfg).steps
      const rx = steps.slice(9)
      expect(rx.map((s) => s.layer)).toEqual([1, 2, 3, 4, 5, 6, 7])
      expect(rx.every((s) => s.status === 'ok')).toBe(true)
      const sizes = rx.map((s) => s.parts.reduce((n, p) => n + p.bytes, 0))
      expect(sizes[1]).toBeGreaterThan(sizes[2])
      expect(sizes[2]).toBeGreaterThan(sizes[3])
      expect(sizes[3]).toBeGreaterThan(sizes[4])
      expect(utf8Decode(rx[6].bytes)).toBe(cfg.message)
      const last = rx[6].header!.fields
      expect(last.find((f) => f.name === 'Recovered payload')!.value).toBe(cfg.message)
      expect(last.find((f) => f.name === 'Matches original payload')!.value).toBe('PASS')
    })
  }

  it('the receiver verifies each layer against the actual bytes', () => {
    const steps = runSimulation(DEFAULT_JOURNEY_CONFIG).steps
    const names = (i: number) => steps[i].header!.fields.map((f) => f.name)
    expect(names(10)).toEqual(expect.arrayContaining(['FCS check', 'Destination MAC check']))
    expect(names(11)).toEqual(expect.arrayContaining(['Header checksum check', 'Destination IP check']))
    expect(names(12)).toEqual(expect.arrayContaining(['Checksum check', 'Listening socket check']))
    const p = buildPacket(DEFAULT_JOURNEY_CONFIG)
    const ip = parseIpv4(parseEthernetFrame(p.frame2)!.payload)!
    expect(parseTcpSegment(ip.payload, ip.header.src, ip.header.dst)!.checksumOk).toBe(true)
    const u = buildPacket(UDP)
    const ip2 = parseIpv4(parseEthernetFrame(u.frame2)!.payload)!
    expect(parseUdpDatagram(ip2.payload, ip2.header.src, ip2.header.dst)!.checksumOk).toBe(true)
  })
})

describe('router forwarding', () => {
  const cmp = routerComparison(DEFAULT_JOURNEY_CONFIG)!
  const row = (f: string) => cmp.rows.find((r) => r.field === f)!
  it('builds a NEW frame: the Ethernet frame is not forwarded unchanged', () => {
    expect(cmp.frameUnchanged).toBe(false)
    expect(row('Ethernet source MAC').changed).toBe(true)
    expect(row('Ethernet destination MAC').changed).toBe(true)
    expect(row('Frame check sequence').changed).toBe(true)
  })
  it('preserves the IP packet except TTL and header checksum', () => {
    expect(row('IP source address').changed).toBe(false)
    expect(row('IP destination address').changed).toBe(false)
    expect(row('IP TTL')).toMatchObject({ before: '64', after: '63', changed: true })
    expect(row('IP header checksum').changed).toBe(true)
    expect(cmp.segmentUnchanged).toBe(true)
  })
  it('the router step explains lookup, removal of the old frame and a new frame', () => {
    const step = runSimulation(DEFAULT_JOURNEY_CONFIG).steps[8]
    expect(step.device).toBe('router')
    expect(step.routing).toMatchObject({ destination: '10.0.0.5', ttlBefore: 64, ttlAfter: 63 })
    const text = step.details.join(' ')
    expect(text).toMatch(/Route lookup/)
    expect(text).toMatch(/Ethernet header and trailer are removed/)
    expect(text).toMatch(/New Ethernet header/)
    expect(step.bytes).not.toEqual(runSimulation(DEFAULT_JOURNEY_CONFIG).steps[7].bytes)
  })
  it('returns nothing for an invalid configuration', () => {
    expect(routerComparison({ ...DEFAULT_JOURNEY_CONFIG, dstIp: '192.168.1.99' })).toBeNull()
  })
})

describe('playback reducer', () => {
  const N = 16
  const run = (actions: Array<Parameters<typeof playbackReducer>[1]>, from: PlaybackState = IDLE_PLAYBACK) => actions.reduce((s, a) => playbackReducer(s, a, N), from)
  it('start, tick, pause and resume', () => {
    let s = run(['start'])
    expect(s).toMatchObject({ index: 0, status: 'playing' })
    s = run(['tick', 'tick'], s)
    expect(s.index).toBe(2)
    s = run(['pause', 'tick', 'tick'], s)
    expect(s).toMatchObject({ index: 2, status: 'paused' })
    expect(run(['resume', 'tick'], s)).toMatchObject({ index: 3, status: 'playing' })
  })
  it('next and previous pause playback and clamp at the ends', () => {
    expect(run(['next'])).toMatchObject({ index: 0, status: 'paused' })
    expect(run(['next', 'next', 'next', 'prev'])).toMatchObject({ index: 1, status: 'paused' })
    expect(run(['prev'])).toEqual(IDLE_PLAYBACK)
    expect(run(['next', 'prev']).index).toBe(0)
    expect(run(['start', 'prev'])).toMatchObject({ index: 0 })
  })
  it('finishes on the last step and can step back out of the finished state', () => {
    let s = run(Array(N).fill('tick'), run(['start']))
    expect(s).toMatchObject({ index: 15, status: 'finished', maxReached: 15 })
    expect(run(['tick', 'next', 'pause', 'resume'], s)).toEqual(s)
    s = run(['prev'], s)
    expect(s).toMatchObject({ index: 14, status: 'paused', maxReached: 15 })
  })
  it('reset returns to idle and forgets progress; start works again', () => {
    expect(run(['start', 'tick', 'reset'])).toEqual(IDLE_PLAYBACK)
    expect(run(['start', 'tick', 'reset', 'start'])).toMatchObject({ index: 0, maxReached: 0 })
  })
  it('does nothing when there are no steps', () => {
    expect(playbackReducer(IDLE_PLAYBACK, 'start', 0)).toEqual(IDLE_PLAYBACK)
  })
})

describe('journey store: pause, resume, step, reset', () => {
  const make = () => {
    const t = fakeTimers()
    return { t, store: createJourneyStore(t.api) }
  }
  it('plays on the timer and stops it when paused', () => {
    const { t, store } = make()
    store.dispatch('start')
    expect(t.active()).toBe(true)
    t.tick()
    expect(store.get().playback.index).toBe(1)
    store.dispatch('pause')
    expect(t.active()).toBe(false)
    t.tick()
    expect(store.get().playback.index).toBe(1)
    store.dispatch('resume')
    expect(t.active()).toBe(true)
    t.tick()
    expect(store.get().playback.index).toBe(2)
  })
  it('stepping forward and back never changes the packet data', () => {
    const { store } = make()
    const before = JSON.stringify(store.steps().map((s) => Array.from(s.bytes)))
    for (const a of ['start', 'pause', 'next', 'next', 'prev', 'prev', 'next'] as const) store.dispatch(a)
    expect(JSON.stringify(store.steps().map((s) => Array.from(s.bytes)))).toBe(before)
    expect(store.currentStep()).toBe(store.steps()[store.get().playback.index])
  })
  it('previous step returns exactly the earlier step', () => {
    const { store } = make()
    store.dispatch('next')
    store.dispatch('next')
    const step1 = store.currentStep()
    store.dispatch('next')
    store.dispatch('prev')
    expect(store.currentStep()).toBe(step1)
  })
  it('finishing stops the timer and records evidence; reset keeps the evidence but not the position', () => {
    const { t, store } = make()
    store.dispatch('start')
    for (let i = 0; i < 20; i++) t.tick()
    expect(store.get().playback.status).toBe('finished')
    expect(t.active()).toBe(false)
    expect(store.get().evidence).toEqual({ config: store.get().config, reachedStep: 15 })
    store.reset()
    expect(store.get().playback).toEqual(IDLE_PLAYBACK)
    expect(store.get().evidence).not.toBeNull()
    store.dispatch('start')
    expect(store.get().playback).toMatchObject({ index: 0, status: 'playing' })
  })
  it('only records evidence when the final step is reached', () => {
    const { store } = make()
    for (let i = 0; i < 10; i++) store.dispatch('next')
    expect(store.get().evidence).toBeNull()
  })
  it('locks the configuration while a journey is running and unlocks it after reset', () => {
    const { store } = make()
    store.dispatch('start')
    expect(store.setConfig({ message: 'changed' })).toBe(false)
    expect(store.get().config.message).toBe(DEFAULT_JOURNEY_CONFIG.message)
    store.reset()
    expect(store.setConfig({ message: 'changed' })).toBe(true)
    expect(store.steps()[0].payloadText).toBe('changed')
  })
  it('changing the configuration discards stale evidence', () => {
    const { t, store } = make()
    store.dispatch('start')
    for (let i = 0; i < 20; i++) t.tick()
    store.reset()
    store.setConfig({ transport: 'UDP' })
    expect(store.get().evidence).toBeNull()
  })
  it('refuses to start an invalid configuration', () => {
    const { t, store } = make()
    store.setConfig({ dstIp: '999.1.1.1' })
    expect(store.canStart()).toBe(false)
    store.dispatch('start')
    expect(store.get().playback).toEqual(IDLE_PLAYBACK)
    expect(t.counts().started).toBe(0)
  })
  it('selecting computers fills in their names and IP addresses', () => {
    const { store } = make()
    store.selectComputer('sender', 'carol')
    store.selectComputer('receiver', 'dave')
    expect(store.get().config).toMatchObject({ senderName: 'Carol-PC', srcIp: '192.168.1.20', receiverName: 'Dave-PC', dstIp: '10.0.0.8' })
    expect(store.canStart()).toBe(true)
    store.selectComputer('receiver', 'alice')
    expect(store.canStart()).toBe(false)
    expect(store.selectComputer('sender', 'nobody')).toBe(false)
  })
  it('changing speed while playing restarts the timer once, without losing the step', () => {
    const { t, store } = make()
    store.dispatch('start')
    store.setSpeed('fast')
    expect(t.counts().started).toBe(2)
    expect(store.get().playback.index).toBe(0)
  })
})

describe('3D animation follows the simulation state', () => {
  const steps = runSimulation(DEFAULT_JOURNEY_CONFIG).steps
  it('the packet position depends only on the current step', () => {
    expect(steps.map((s) => packetTarget(s).deviceIndex)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 3, 3, 3, 3, 3, 3])
    expect(packetTarget(null).deviceIndex).toBe(0)
    expect(packetTarget(steps[3])).toEqual(packetTarget(steps[3]))
  })
  it('header blocks are present exactly when the step has that part', () => {
    const labels = (i: number) => packetTarget(steps[i]).blocks.map((b) => b.label)
    expect(labels(0)).toEqual(['Message'])
    expect(labels(3)).toEqual(['TCP hdr', 'Message'])
    expect(labels(5)).toContain('FCS')
    expect(labels(11)).not.toContain('Eth hdr')
    expect(labels(13)).toEqual(['Message'])
  })
  it('replaying from the start yields identical targets', () => {
    const again = runSimulation(DEFAULT_JOURNEY_CONFIG).steps
    expect(again.map((s) => JSON.stringify(packetTarget(s)))).toEqual(steps.map((s) => JSON.stringify(packetTarget(s))))
  })
})

describe('Deliver the Data mission', () => {
  const answers = () => Object.fromEntries(MISSION_BY_ID['deliver-the-data'].challenge.questions.map((q) => [q.id, q.correct]))
  const withPrereq = () => {
    let s = emptyProgress()
    s = completeMission(s, 'osi-explorer', Object.fromEntries(MISSION_BY_ID['osi-explorer'].challenge.questions.map((q) => [q.id, q.correct])), NOW).state
    return completeMission(s, 'protocol-hunter', Object.fromEntries(MISSION_BY_ID['protocol-hunter'].challenge.questions.map((q) => [q.id, q.correct])), NOW).state
  }
  const good = { config: DEFAULT_JOURNEY_CONFIG, reachedStep: 15 }

  it('requires Protocol Hunter first', () => {
    expect(missionState(emptyProgress(), MISSION_BY_ID['deliver-the-data'])).toBe('locked')
    expect(completeMission(emptyProgress(), 'deliver-the-data', answers(), NOW, good).result.reason).toBe('locked')
    expect(missionState(withPrereq(), MISSION_BY_ID['deliver-the-data'])).toBe('available')
  })
  it('awards 250 XP only after the journey was completed and the questions answered', () => {
    const s = withPrereq()
    const xp = totalXp(s)
    const r = completeMission(s, 'deliver-the-data', answers(), NOW, good)
    expect(r.result).toMatchObject({ ok: true, xpAwarded: 250 })
    expect(totalXp(r.state)).toBe(xp + 250)
  })
  it('rejects a missing, partial or invalid journey', () => {
    const s = withPrereq()
    for (const evidence of [undefined, { ...good, reachedStep: 9 }, { config: { ...DEFAULT_JOURNEY_CONFIG, dstIp: '192.168.1.99' }, reachedStep: 15 }]) {
      const r = completeMission(s, 'deliver-the-data', answers(), NOW, evidence)
      expect(r.result).toMatchObject({ ok: false, reason: 'journey-incomplete', xpAwarded: 0 })
      expect(r.state).toBe(s)
    }
  })
  it('rejects wrong debrief answers even after a finished journey', () => {
    const s = withPrereq()
    const wrong = { ...answers(), router: ['1'] }
    expect(completeMission(s, 'deliver-the-data', wrong, NOW, good).result.reason).toBe('wrong-answers')
  })
  it('never pays twice, however often the journey is replayed', () => {
    const store = createProgressStore(null, () => NOW)
    for (const id of ['osi-explorer', 'protocol-hunter'] as const)
      store.completeMission(id, Object.fromEntries(MISSION_BY_ID[id].challenge.questions.map((q) => [q.id, q.correct])), id)
    const before = store.get().xp
    expect(store.completeMission('deliver-the-data', answers(), 'Deliver the Data', good).ok).toBe(true)
    const reward = store.get().reward
    for (let i = 0; i < 3; i++) expect(store.completeMission('deliver-the-data', answers(), 'Deliver the Data', good)).toMatchObject({ ok: false, reason: 'already-completed', xpAwarded: 0 })
    expect(store.get().xp).toBe(before + 250)
    expect(store.get().reward).toBe(reward)
  })
  it('evidence verification recomputes the simulation', () => {
    expect(verifyJourneyEvidence(good)).toBe(true)
    expect(verifyJourneyEvidence({ ...good, reachedStep: 14 })).toBe(false)
    expect(verifyJourneyEvidence(undefined)).toBe(false)
    expect(verifyJourneyEvidence({ config: UDP, reachedStep: 15 })).toBe(true)
  })
})

describe('content', () => {
  it('has four computers on two networks and a default journey that is valid', () => {
    expect(COMPUTERS).toHaveLength(4)
    expect(new Set(COMPUTERS.map((c) => c.network))).toEqual(new Set(['A', 'B']))
    expect(runSimulation(DEFAULT_JOURNEY_CONFIG).steps).toHaveLength(16)
  })
  it('describes TCP and UDP accurately, including what is not simulated', () => {
    expect(PROTOCOL_NOTES.TCP.concepts.join(' ')).toMatch(/sequence/i)
    expect(PROTOCOL_NOTES.TCP.concepts.join(' ')).toMatch(/acknowledg/i)
    expect(PROTOCOL_NOTES.TCP.notSimulated.join(' ')).toMatch(/handshake is not shown/i)
    expect(PROTOCOL_NOTES.UDP.concepts.join(' ')).toMatch(/no delivery|no sequence/i)
  })
})
