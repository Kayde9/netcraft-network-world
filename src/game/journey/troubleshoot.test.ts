import { describe, expect, it } from 'vitest'
import { runSimulation } from '../../simulation/steps'
import { collides } from '../world/physics'
import { JOURNEY_CABLES, JOURNEY_DEVICES, JOURNEY_VIEWPOINT, JOURNEY_Z, deviceById } from '../world/journeyLayout'
import { getWorld } from '../world/world'
import { MISSION_BY_ID, MISSIONS } from '../progress/missions'
import { completeMission, emptyProgress, missionState, totalXp, type ProgressState } from '../progress/progression'
import { createProgressStore } from '../progress/progressStore'
import { CASES, CASE_BY_ID, CASE_FIX, type CaseEvidence, type CaseId } from './cases'
import { DEFAULT_JOURNEY_CONFIG } from './computers'
import { receiverFacts, routerFacts, senderFacts, switchFacts } from './deviceInfo'
import { verifyCaseEvidence } from './evidence'
import { createJourneyStore, type TimerApi } from './journeyStore'
import { CASE_BASE_ENV } from './cases'
import { HEALTHY_ENV, simulateNetwork, type NetworkEnv } from './network'

const NOW = '2026-01-01T00:00:00.000Z'
const timers: TimerApi = { setInterval: () => 1, clearInterval: () => undefined }
const answersOf = (id: CaseId) => Object.fromEntries(MISSION_BY_ID[id].challenge.questions.map((q) => [q.id, q.correct]))

const run = (c: CaseId, fixed = false) => {
  const def = CASE_BY_ID[c]
  const s = fixed ? CASE_FIX[c](def.initial) : def.initial
  return simulateNetwork(s.config, s.env)
}

/** Plays a transmission to the end on a store (the fake timers do not tick, so steps are taken by hand). */
function play(store: ReturnType<typeof createJourneyStore>) {
  store.reset()
  store.dispatch('start')
  for (let i = 0; i < 20; i++) store.dispatch('next')
}

describe('network rules', () => {
  it('a healthy network behaves exactly like the packet engine', () => {
    const a = simulateNetwork(DEFAULT_JOURNEY_CONFIG, HEALTHY_ENV)
    expect(JSON.stringify(a.result)).toBe(JSON.stringify(runSimulation(DEFAULT_JOURNEY_CONFIG)))
    expect(a.diagnosis).toBeNull()
  })

  it('every case starts broken and is fixed by its repair', () => {
    for (const c of CASES) {
      const broken = run(c.id)
      expect(broken.result.failure, c.id).toBeDefined()
      expect(broken.diagnosis?.kind, c.id).toBe(c.kind)
      const fixed = run(c.id, true)
      expect(fixed.result.failure, c.id).toBeUndefined()
      expect(fixed.result.steps).toHaveLength(16)
      expect(fixed.diagnosis).toBeNull()
    }
  })

  it('disconnected cable: stops where the frame meets the dead link, whichever cable it is', () => {
    const stops: Array<[keyof NetworkEnv['cables'], number, string]> = [
      ['sender-switch', 6, 'sender'],
      ['switch-router', 7, 'switch'],
      ['router-receiver', 8, 'router'],
    ]
    for (const [link, index, device] of stops) {
      const r = simulateNetwork(DEFAULT_JOURNEY_CONFIG, { ...CASE_BASE_ENV, cables: { [link]: 'unplugged' } })
      expect(r.result.steps).toHaveLength(index + 1)
      expect(r.result.steps.at(-1)).toMatchObject({ status: 'dropped', device })
      expect(r.diagnosis).toMatchObject({ kind: 'cable', device, stepIndex: index, affectedLayer: 'Physical (Layer 1)' })
    }
  })

  it('incorrect IP address: the router finds the network but nobody answers ARP', () => {
    const r = run('fix-ip')
    expect(r.result.config.dstIp).toBe('10.0.0.6')
    expect(r.result.steps).toHaveLength(9)
    expect(r.result.steps.at(-1)).toMatchObject({ device: 'router', status: 'error' })
    expect(r.diagnosis).toMatchObject({ kind: 'ip', device: 'router' })
    expect(r.result.steps.at(-1)!.details.join(' ')).toMatch(/real receiver is 10\.0\.0\.5/)
  })

  it('incorrect subnet: the sender cannot reach its gateway, so nothing is ever transmitted', () => {
    const r = run('fix-subnet')
    expect(r.result.steps).toHaveLength(5)
    expect(r.result.steps.at(-1)).toMatchObject({ device: 'sender', layer: 3, status: 'error' })
    expect(r.diagnosis).toMatchObject({ kind: 'subnet', device: 'sender', stepIndex: 4 })
    expect(r.result.steps.at(-1)!.details.join(' ')).toMatch(/192\.168\.1\.1 is not inside 192\.168\.2\.0\/24/)
    // The player can also fix it with any address in the gateway's subnet.
    const other = simulateNetwork({ ...CASE_BY_ID['fix-subnet'].initial.config, srcIp: '192.168.1.99' }, CASE_BY_ID['fix-subnet'].initial.env)
    expect(other.result.failure).toBeUndefined()
  })

  it('closed port: the receiver refuses, with a TCP reset or an ICMP port-unreachable for UDP', () => {
    const tcp = run('fix-port')
    expect(tcp.diagnosis).toMatchObject({ kind: 'port', device: 'receiver' })
    expect(tcp.diagnosis!.symptom).toMatch(/RST/)
    expect(tcp.result.steps.at(-1)).toMatchObject({ layer: 4, status: 'error' })
    const def = CASE_BY_ID['fix-port']
    const udp = simulateNetwork({ ...def.initial.config, transport: 'UDP' }, def.initial.env)
    expect(udp.diagnosis!.symptom).toMatch(/ICMP/)
  })

  it('packet loss: the first frame on the damaged cable is dropped, and a new cable fixes it', () => {
    const r = run('fix-loss')
    expect(r.result.steps.at(-1)).toMatchObject({ status: 'dropped', onLink: 'router-receiver' })
    expect(r.diagnosis).toMatchObject({ kind: 'loss' })
    expect(run('fix-loss', true).result.failure).toBeUndefined()
  })

  it('the earliest problem on the path decides where the journey stops', () => {
    const both = simulateNetwork({ ...DEFAULT_JOURNEY_CONFIG, dstIp: '10.0.0.6' }, { ...CASE_BASE_ENV, cables: { 'switch-router': 'unplugged' } })
    expect(both.diagnosis?.kind).toBe('cable')
    const subnetFirst = simulateNetwork({ ...DEFAULT_JOURNEY_CONFIG, srcIp: '192.168.2.10' }, { ...CASE_BASE_ENV, cables: { 'switch-router': 'unplugged' } })
    expect(subnetFirst.diagnosis?.kind).toBe('subnet')
    const ipThenPort = simulateNetwork({ ...DEFAULT_JOURNEY_CONFIG, dstIp: '10.0.0.6', dstPort: '8080' }, CASE_BASE_ENV)
    expect(ipThenPort.diagnosis?.kind).toBe('ip')
  })

  it('is deterministic', () => {
    for (const c of CASES) expect(JSON.stringify(run(c.id))).toBe(JSON.stringify(run(c.id)))
  })

  it('invalid configuration is reported by the validator, not blamed on the network', () => {
    const r = simulateNetwork({ ...DEFAULT_JOURNEY_CONFIG, dstIp: 'nonsense' }, CASE_BASE_ENV)
    expect(r.result.steps).toHaveLength(0)
    expect(r.result.issues.some((i) => i.severity === 'error')).toBe(true)
    expect(r.diagnosis).toBeNull()
  })
})

describe('troubleshooting flow in the journey store', () => {
  const make = () => createJourneyStore(timers)

  it('starting a case sets up its broken network', () => {
    const store = make()
    store.startCase('fix-cable')
    expect(store.get().activeCase).toBe('fix-cable')
    expect(store.brokenLinks()).toEqual(['switch-router'])
    expect(store.get().tab).toBe('case')
    store.startCase('fix-ip')
    expect(store.brokenLinks()).toEqual([])
    expect(store.get().config.dstIp).toBe('10.0.0.6')
  })

  it('a failed run is noticed once, is not delivered, and leaves the receiver inbox empty', () => {
    const store = make()
    store.startCase('fix-cable')
    play(store)
    expect(store.get().playback.status).toBe('finished')
    expect(store.get().lastRun).toMatchObject({ status: 'failed', problem: 'cable' })
    expect(store.get().failureSeen).toBe(true)
    expect(store.get().inbox).toHaveLength(0)
    expect(store.get().caseEvidence).toBeNull()
    // Stepping around after the end must not settle the run again.
    store.dispatch('prev')
    store.dispatch('next')
    expect(store.get().inbox).toHaveLength(0)
  })

  it('repairs are only possible between transmissions', () => {
    const store = make()
    store.startCase('fix-cable')
    store.dispatch('start')
    expect(store.plugCable('switch-router')).toBe(false)
    expect(store.setConfig({ dstPort: '1' })).toBe(false)
    store.reset()
    expect(store.plugCable('switch-router')).toBe(true)
    expect(store.brokenLinks()).toEqual([])
    expect(store.plugCable('switch-router')).toBe(false)
  })

  it.each(CASES.map((c) => c.id))('%s: fail, repair, deliver produces case evidence', (id) => {
    const store = make()
    store.startCase(id)
    play(store)
    expect(store.get().failureSeen).toBe(true)
    const fixed = CASE_FIX[id]({ config: store.get().config, env: store.get().env })
    store.reset()
    if (id === 'fix-cable') store.plugCable('switch-router')
    else if (id === 'fix-loss') store.replaceCable('router-receiver')
    else store.setConfig(fixed.config)
    play(store)
    expect(store.get().lastRun?.status).toBe('delivered')
    expect(store.get().inbox).toEqual([{ runId: 2, from: 'Alice-PC', to: 'Bob-PC', text: DEFAULT_JOURNEY_CONFIG.message }])
    const ev = store.get().caseEvidence!
    expect(ev).toMatchObject({ caseId: id, failureSeen: true, reachedStep: 15 })
    expect(verifyCaseEvidence(id, ev)).toBe(true)
  })

  it('delivering without ever seeing the failure gives no evidence', () => {
    const store = make()
    store.startCase('fix-loss')
    store.replaceCable('router-receiver')
    play(store)
    expect(store.get().lastRun?.status).toBe('delivered')
    expect(store.get().caseEvidence).toBeNull()
  })

  it('free play and cases keep their evidence apart', () => {
    const store = make()
    play(store)
    expect(store.get().evidence).not.toBeNull()
    store.startCase('fix-ip')
    expect(store.get().evidence).toBeNull()
    store.startFreePlay()
    expect(store.get().activeCase).toBeNull()
    expect(store.get().config).toEqual(DEFAULT_JOURNEY_CONFIG)
    expect(store.brokenLinks()).toEqual([])
  })

  it('each delivery is a separate message in the receiver inbox, and replays do not duplicate one run', () => {
    const store = make()
    play(store)
    store.dispatch('prev')
    store.dispatch('next')
    expect(store.get().inbox).toHaveLength(1)
    play(store)
    expect(store.get().inbox.map((m) => m.runId)).toEqual([1, 2])
  })
})

describe('case missions and rewards', () => {
  const evidence = (id: CaseId, patch: Partial<CaseEvidence> = {}): CaseEvidence => {
    const fixed = CASE_FIX[id](CASE_BY_ID[id].initial)
    return { caseId: id, config: fixed.config, env: fixed.env, reachedStep: 15, failureSeen: true, ...patch }
  }
  const unlock = (upTo: CaseId | null): ProgressState => {
    let s = emptyProgress()
    const order = ['osi-explorer', 'protocol-hunter', 'deliver-the-data', ...CASES.map((c) => c.id)] as const
    for (const id of order) {
      if (id === upTo) break
      const ev = id === 'deliver-the-data' ? { config: DEFAULT_JOURNEY_CONFIG, reachedStep: 15 } : id in CASE_FIX ? evidence(id as CaseId) : undefined
      s = completeMission(s, id, answersOf(id as CaseId), NOW, ev).state
    }
    return s
  }

  it('the five cases unlock one after another, starting after Deliver the Data', () => {
    expect(MISSION_BY_ID['fix-cable'].prerequisites).toEqual(['deliver-the-data'])
    for (let i = 1; i < CASES.length; i++) expect(MISSION_BY_ID[CASES[i].id].prerequisites).toEqual([CASES[i - 1].id])
    expect(missionState(unlock('fix-cable'), MISSION_BY_ID['fix-cable'])).toBe('available')
    expect(missionState(unlock('fix-ip'), MISSION_BY_ID['fix-subnet'])).toBe('locked')
  })

  it('pays each case once, with the documented XP', () => {
    const expected: Record<CaseId, number> = { 'fix-cable': 150, 'fix-ip': 150, 'fix-subnet': 200, 'fix-port': 200, 'fix-loss': 250 }
    let s = unlock('fix-cable')
    for (const c of CASES) {
      const before = totalXp(s)
      const r = completeMission(s, c.id, answersOf(c.id), NOW, evidence(c.id))
      expect(r.result).toMatchObject({ ok: true, xpAwarded: expected[c.id] })
      expect(totalXp(r.state)).toBe(before + expected[c.id])
      expect(completeMission(r.state, c.id, answersOf(c.id), NOW, evidence(c.id)).result.reason).toBe('already-completed')
      s = r.state
    }
    expect(MISSIONS.filter((m) => m.kind === 'case')).toHaveLength(5)
  })

  it('rejects a case that was not really solved', () => {
    const s = unlock('fix-cable')
    const def = CASE_BY_ID['fix-cable']
    const bad: Array<[string, CaseEvidence | undefined]> = [
      ['no evidence', undefined],
      ['the failure was never seen', evidence('fix-cable', { failureSeen: false })],
      ['nothing was repaired', evidence('fix-cable', { config: def.initial.config, env: def.initial.env })],
      ['the message was not delivered', evidence('fix-cable', { env: { ...CASE_BASE_ENV, cables: { 'sender-switch': 'unplugged' } } })],
      ['the journey stopped early', evidence('fix-cable', { reachedStep: 9 })],
      ['evidence from another case', evidence('fix-ip')],
    ]
    for (const [why, ev] of bad) {
      const r = completeMission(s, 'fix-cable', answersOf('fix-cable'), NOW, ev)
      expect(r.result, why).toMatchObject({ ok: false, reason: 'journey-incomplete', xpAwarded: 0 })
      expect(r.state).toBe(s)
    }
  })

  it('rejects wrong diagnosis answers even for a solved case', () => {
    const s = unlock('fix-cable')
    const q = MISSION_BY_ID['fix-cable'].challenge.questions[0]
    const wrong = { ...answersOf('fix-cable'), [q.id]: [q.options.find((o) => !q.correct.includes(o.id))!.id] }
    expect(completeMission(s, 'fix-cable', wrong, NOW, evidence('fix-cable')).result.reason).toBe('wrong-answers')
  })

  it('a locked case cannot be completed', () => {
    expect(completeMission(emptyProgress(), 'fix-ip', answersOf('fix-ip'), NOW, evidence('fix-ip')).result.reason).toBe('locked')
  })

  it('persists a completed case and never pays it twice after a reload', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    const store = createProgressStore(storage, () => NOW)
    for (const id of ['osi-explorer', 'protocol-hunter'] as const) store.completeMission(id, answersOf(id as CaseId), id)
    store.completeMission('deliver-the-data', answersOf('deliver-the-data' as CaseId), 'd', { config: DEFAULT_JOURNEY_CONFIG, reachedStep: 15 })
    expect(store.completeMission('fix-cable', answersOf('fix-cable'), 'case', evidence('fix-cable')).ok).toBe(true)
    const xp = store.get().xp
    const again = createProgressStore(storage, () => NOW)
    expect(again.get().xp).toBe(xp)
    expect(again.completeMission('fix-cable', answersOf('fix-cable'), 'case', evidence('fix-cable')).reason).toBe('already-completed')
  })
})

describe('device inspection facts', () => {
  const steps = runSimulation(DEFAULT_JOURNEY_CONFIG).steps
  const env = { ...CASE_BASE_ENV }

  it('computer: hostname, IP, MAC and message status come from the configuration and the run', () => {
    const f = senderFacts(DEFAULT_JOURNEY_CONFIG, env, null, -1, 16)
    expect(f).toMatchObject({ hostname: 'Alice-PC', ip: '192.168.1.10', mac: '02:00:C0:A8:01:0A', status: 'Ready to send', gatewayReachable: true })
    expect(senderFacts(DEFAULT_JOURNEY_CONFIG, env, { runId: 1, message: 'x', status: 'sending' }, 3, 16).status).toBe('Sending: step 4 of 16')
    expect(senderFacts(DEFAULT_JOURNEY_CONFIG, env, { runId: 1, message: 'x', status: 'delivered' }, 15, 16).status).toBe('Delivered')
    const subnet = senderFacts(CASE_BY_ID['fix-subnet'].initial.config, CASE_BY_ID['fix-subnet'].initial.env, null, -1, 5)
    expect(subnet).toMatchObject({ gateway: '192.168.1.1', gatewayReachable: false })
  })

  it('server: shows the real address and listening port, and the messages received', () => {
    const wrongPort = CASE_BY_ID['fix-port'].initial
    const f = receiverFacts(wrongPort.config, wrongPort.env, [{ runId: 1, from: 'Alice-PC', to: 'Bob-PC', text: 'hi' }], null)
    expect(f).toMatchObject({ hostname: 'Bob-PC', ip: '10.0.0.5', mac: '02:00:0A:00:00:05', listening: 'TCP port 5000' })
    expect(f.inbox).toHaveLength(1)
    const wrongIp = CASE_BY_ID['fix-ip'].initial
    expect(receiverFacts(wrongIp.config, wrongIp.env, [], null).ip).toBe('10.0.0.5')
  })

  it('switch: learns the sender MAC only when the frame arrives, and reports downed ports', () => {
    expect(switchFacts(DEFAULT_JOURNEY_CONFIG, env, steps, 3).macTable.map((e) => e.port)).toEqual([2])
    const after = switchFacts(DEFAULT_JOURNEY_CONFIG, env, steps, 7)
    expect(after.macTable.map((e) => [e.mac, e.port])).toEqual([['02:00:C0:A8:01:0A', 1], ['02:1F:C0:A8:01:01', 2]])
    expect(after.decision).toMatch(/Forwarded/)
    const cut = CASE_BY_ID['fix-cable'].initial
    const cutSteps = simulateNetwork(cut.config, cut.env).result.steps
    const f = switchFacts(cut.config, cut.env, cutSteps, 7)
    expect(f.ports.map((p) => p.link)).toEqual(['up', 'down'])
    expect(f.decision).toMatch(/port 2 is down/)
  })

  it('router: routing table, destination lookup, next hop and outgoing interface', () => {
    const f = routerFacts(DEFAULT_JOURNEY_CONFIG, env, steps, 8)
    expect(f.routes).toEqual([
      { network: '192.168.1.0/24', via: 'directly connected', iface: 'eth0' },
      { network: '10.0.0.0/24', via: 'directly connected', iface: 'eth1' },
    ])
    expect(f.lookup).toMatchObject({ destination: '10.0.0.5', outgoing: 'eth1', nextHop: '10.0.0.5 (on the same network as eth1)' })
    expect(f.lookup.match?.network).toBe('10.0.0.0/24')
    expect(f.arp.map((a) => a.ip)).toEqual(['192.168.1.10', '10.0.0.5'])
    expect(f.interfaces.every((i) => i.link === 'up')).toBe(true)
  })

  it('router: a wrong destination address matches the route but gets no ARP reply', () => {
    const c = CASE_BY_ID['fix-ip'].initial
    const s = simulateNetwork(c.config, c.env).result.steps
    const f = routerFacts(c.config, c.env, s, 8)
    expect(f.lookup.verdict).toMatch(/no host on that network owns 10\.0\.0\.6/)
    expect(f.arp.at(-1)).toMatchObject({ ip: '10.0.0.6', mac: '(none)' })
  })

  it('router: shows a down interface and the error counter of a damaged cable', () => {
    const cut = CASE_BY_ID['fix-cable'].initial
    expect(routerFacts(cut.config, cut.env, [], -1).interfaces.map((i) => i.link)).toEqual(['down', 'up'])
    const loss = CASE_BY_ID['fix-loss'].initial
    expect(routerFacts(loss.config, loss.env, [], -1).interfaces[1].note).toMatch(/100% of transmitted frames were lost/)
  })
})

describe('physical route', () => {
  const w = getWorld()
  it('devices are in order, do not overlap and leave a gap for each cable', () => {
    expect(JOURNEY_DEVICES.map((d) => d.id)).toEqual(['sender', 'switch', 'router', 'receiver'])
    for (let i = 0; i < JOURNEY_DEVICES.length - 1; i++) {
      const a = JOURNEY_DEVICES[i]
      const b = JOURNEY_DEVICES[i + 1]
      expect(b.x0 - (a.x0 + a.width)).toBeGreaterThanOrEqual(2)
    }
  })

  it('every cable runs from the east port of one device to the west port of the next, on the devices\' faces', () => {
    expect(JOURNEY_CABLES.map((c) => c.id)).toEqual(['sender-switch', 'switch-router', 'router-receiver'])
    for (const c of JOURNEY_CABLES) {
      const from = deviceById(c.from)
      const to = deviceById(c.to)
      expect(c.a).toEqual(from.portEast)
      expect(c.b).toEqual(to.portWest)
      expect(c.a.x).toBe(from.x0 + from.width)
      expect(c.b.x).toBe(to.x0)
      expect(c.b.x).toBeGreaterThan(c.a.x)
      expect(c.a.z).toBe(JOURNEY_Z)
      expect(c.a.y).toBeLessThan(from.height + 4)
    }
  })

  it('the voxel device really is there: solid just inside each port, open air just outside', () => {
    const solidAt = (x: number, y: number, z: number) => w.grid.isSolid(Math.floor(x), Math.floor(y), Math.floor(z))
    for (const c of JOURNEY_CABLES) {
      expect(solidAt(c.a.x - 0.5, c.a.y, c.a.z), `${c.id} start inside`).toBe(true)
      expect(solidAt(c.a.x + 0.5, c.a.y, c.a.z), `${c.id} start outside`).toBe(false)
      expect(solidAt(c.b.x + 0.5, c.b.y, c.b.z), `${c.id} end inside`).toBe(true)
      expect(solidAt(c.b.x - 0.5, c.b.y, c.b.z), `${c.id} end outside`).toBe(false)
    }
  })

  it('a walkway runs along the whole row, and the viewpoint sees the route from open ground', () => {
    for (let x = -12; x <= 10; x++) expect(collides(w.grid, x + 0.5, 4, JOURNEY_Z + 2.5), `walkway at x=${x}`).toBe(false)
    const v = JOURNEY_VIEWPOINT
    expect(collides(w.grid, v.x, v.y, v.z)).toBe(false)
    expect(w.grid.isSolid(Math.floor(v.x), v.y - 1, Math.floor(v.z))).toBe(true)
  })
})
