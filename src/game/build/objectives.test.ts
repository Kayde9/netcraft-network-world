import { describe, expect, it } from 'vitest'
import { verifyBuildEvidence, type BuildEvidence } from '../journey/evidence'
import { MISSION_BY_ID } from '../progress/missions'
import { completeMission, emptyProgress, missionState, totalXp, type ProgressState } from '../progress/progression'
import { createProgressStore } from '../progress/progressStore'
import { BUILD_CHALLENGES, challengeSolved, challengeSpec, challengeTopology } from './challenges'
import { runConnectivityTest } from './connectivity'
import { emptyTopology, findDevice } from './model'
import { BUILD_MISSION_IDS, evaluateObjective } from './objectives'
import { Kit, solveBuild } from './testkit'

const NOW = '2026-01-01T00:00:00.000Z'
const answers = (id: string) => Object.fromEntries(MISSION_BY_ID[id as 'build-two-pc'].challenge.questions.map((q) => [q.id, q.correct]))
const done = (id: Parameters<typeof evaluateObjective>[0], t = emptyTopology()) => evaluateObjective(id, t).checks.map((c) => c.done)

describe('construction objectives', () => {
  it('an empty yard satisfies none of them', () => {
    for (const id of BUILD_MISSION_IDS) expect(evaluateObjective(id, emptyTopology()).met, id).toBe(false)
  })

  it('every mission is satisfied by its example solution, with every check ticked', () => {
    for (const id of BUILD_MISSION_IDS) {
      const s = evaluateObjective(id, solveBuild(id).topology)
      expect(s.met, id).toBe(true)
      expect(s.checks.every((c) => c.done), id).toBe(true)
    }
  })

  it('two computers: each step is checked separately and a test must be delivered', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const b = k.host('computer', '10.0.0.2')
    expect(done('build-two-pc', k.topo)).toEqual([true, false, true, false])
    k.link(a, 'eth0', b, 'eth0')
    expect(done('build-two-pc', k.topo)).toEqual([true, true, true, true])
    k.cfg(b, { ifaces: { eth0: { ip: '10.0.9.2' } } })
    expect(done('build-two-pc', k.topo)).toEqual([true, true, false, false])
  })

  it('through a switch: a direct cable does not count, and the switch must be on the path', () => {
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const b = k.host('computer', '10.0.0.2')
    k.link(a, 'eth0', b, 'eth0')
    expect(evaluateObjective('build-switch', k.topo).met).toBe(false)
    expect(evaluateObjective('build-two-pc', k.topo).met).toBe(true)
    expect(evaluateObjective('build-two-pc', solveBuild('build-switch').topology).met).toBe(false)
  })

  it('one subnet needs three computers that all reach each other', () => {
    const base = solveBuild('config-subnet').topology
    expect(evaluateObjective('config-subnet', base).met).toBe(true)
    const k2 = new Kit()
    k2.topo = base
    const third = base.devices.filter((d) => d.kind === 'computer')[2]
    k2.cfg(third.id, { ifaces: { eth0: { ip: '10.9.9.9' } } })
    expect(done('config-subnet', k2.topo)).toEqual([true, false, false])
    expect(evaluateObjective('config-subnet', solveBuild('build-switch').topology).met).toBe(false)
    // an unplugged cable: addresses are right, but one computer cannot be reached
    const unplug = { ...base, cables: base.cables.slice(1) }
    expect(done('config-subnet', unplug)).toEqual([true, true, false])
  })

  it('the router mission needs different subnets, a configured router and gateways', () => {
    const good = solveBuild('build-router').topology
    expect(evaluateObjective('build-router', good).met).toBe(true)
    const k = new Kit()
    k.topo = good
    const a = good.devices.find((d) => d.hostname === 'PC-1')!
    k.cfg(a.id, { gateway: '' })
    expect(evaluateObjective('build-router', k.topo).met).toBe(false)
    const router = good.devices.find((d) => d.kind === 'router')!
    k.cfg(a.id, { gateway: '10.0.1.1' }).cfg(router.id, { ifaces: { eth1: { ip: '' } } })
    expect(evaluateObjective('build-router', k.topo).met).toBe(false)
    expect(evaluateObjective('build-router', solveBuild('build-switch').topology).met).toBe(false)
  })
})

describe('challenges', () => {
  it('both start broken, and the message fails at the point the lesson is about', () => {
    for (const c of BUILD_CHALLENGES) {
      const t = challengeTopology(c.id)
      expect(challengeSolved(c.id, t), c.id).toBe(false)
      expect(evaluateObjective(c.id, t).met, c.id).toBe(false)
    }
    const cableTopo = challengeTopology('diagnose-cable')
    const r1 = runConnectivityTest(cableTopo, challengeSpec('diagnose-cable', cableTopo)!)
    expect(r1.failure?.kind).toBe('no-link')
    const ipTopo = challengeTopology('repair-ip')
    const r2 = runConnectivityTest(ipTopo, challengeSpec('repair-ip', ipTopo)!)
    expect(r2.failure?.kind).toBe('no-gateway')
  })

  it('are deterministic and use the cells of the yard that are free', () => {
    expect(JSON.stringify(challengeTopology('repair-ip'))).toBe(JSON.stringify(challengeTopology('repair-ip')))
    expect(challengeTopology('diagnose-cable').cables).toHaveLength(1)
    expect(challengeTopology('repair-ip').cables).toHaveLength(2)
  })

  it('can be fixed another way: join the subnets with a router', () => {
    const k = new Kit()
    k.topo = challengeTopology('repair-ip')
    const sw = k.topo.devices.find((d) => d.kind === 'switch')!
    const srv = k.topo.devices.find((d) => d.hostname === 'Server-1')!
    const pc = k.topo.devices.find((d) => d.hostname === 'PC-1')!
    const cableToServer = k.topo.cables.find((c) => c.a.device === srv.id || c.b.device === srv.id)!
    k.topo = { ...k.topo, cables: k.topo.cables.filter((c) => c.id !== cableToServer.id) }
    const r = k.add('router', { ifaces: { eth0: { ip: '192.168.1.1', prefix: '24' }, eth1: { ip: '192.168.2.1', prefix: '24' } } }, [4, 6])
    k.link(r, 'eth0', sw.id, 'port3')
    k.link(r, 'eth1', srv.id, 'eth0')
    k.cfg(pc.id, { gateway: '192.168.1.1' }).cfg(srv.id, { gateway: '192.168.2.1' })
    expect(challengeSolved('repair-ip', k.topo)).toBe(true)
    expect(findDevice(k.topo, r)).toBeDefined()
  })
})

describe('construction mission rewards', () => {
  const upTo = (target: string): ProgressState => {
    let s = emptyProgress()
    const chain = ['osi-explorer', 'protocol-hunter', ...BUILD_MISSION_IDS]
    for (const id of chain) {
      if (id === target) break
      s = completeMission(s, id as 'build-two-pc', answers(id), NOW, id.startsWith('build') || id === 'config-subnet' || id === 'diagnose-cable' || id === 'repair-ip' ? solveBuild(id as 'build-two-pc') : undefined).state
    }
    return s
  }

  it('the six missions form a chain after Protocol Hunter', () => {
    expect(MISSION_BY_ID['build-two-pc'].prerequisites).toEqual(['protocol-hunter'])
    for (let i = 1; i < BUILD_MISSION_IDS.length; i++) expect(MISSION_BY_ID[BUILD_MISSION_IDS[i]].prerequisites).toEqual([BUILD_MISSION_IDS[i - 1]])
  })

  it('pays each mission once, with the documented XP, and unlocks the next', () => {
    const expected = { 'build-two-pc': 100, 'build-switch': 100, 'config-subnet': 150, 'build-router': 250, 'diagnose-cable': 200, 'repair-ip': 200 } as const
    let s = upTo('build-two-pc')
    for (const id of BUILD_MISSION_IDS) {
      expect(missionState(s, MISSION_BY_ID[id])).toBe('available')
      const before = totalXp(s)
      const r = completeMission(s, id, answers(id), NOW, solveBuild(id))
      expect(r.result, id).toMatchObject({ ok: true, xpAwarded: expected[id] })
      expect(totalXp(r.state)).toBe(before + expected[id])
      expect(completeMission(r.state, id, answers(id), NOW, solveBuild(id)).result.reason).toBe('already-completed')
      s = r.state
    }
  })

  it('rejects a topology that does not meet the objective, and changes nothing', () => {
    const s = upTo('build-switch')
    const bad = { missionId: 'build-switch' as const, topology: solveBuild('build-two-pc').topology, failureSeen: false }
    const r = completeMission(s, 'build-switch', answers('build-switch'), NOW, bad)
    expect(r.result).toMatchObject({ ok: false, reason: 'journey-incomplete', xpAwarded: 0 })
    expect(r.state).toBe(s)
    expect(completeMission(s, 'build-switch', answers('build-switch'), NOW, undefined).result.reason).toBe('journey-incomplete')
  })

  it('rejects evidence for a different mission, and wrong quiz answers', () => {
    const s = upTo('build-switch')
    expect(completeMission(s, 'build-switch', answers('build-switch'), NOW, solveBuild('build-two-pc')).result.reason).toBe('journey-incomplete')
    const q = MISSION_BY_ID['build-switch'].challenge.questions[0]
    const wrong = { [q.id]: [q.options.find((o) => !q.correct.includes(o.id))!.id] }
    expect(completeMission(s, 'build-switch', wrong, NOW, solveBuild('build-switch')).result.reason).toBe('wrong-answers')
  })

  it('a locked mission cannot be completed even with a perfect solution', () => {
    expect(completeMission(emptyProgress(), 'build-router', answers('build-router'), NOW, solveBuild('build-router')).result.reason).toBe('locked')
  })

  it('challenges need proof the failure was seen and that the network was really repaired', () => {
    const good = solveBuild('diagnose-cable')
    expect(verifyBuildEvidence('diagnose-cable', good)).toBe(true)
    expect(verifyBuildEvidence('diagnose-cable', { ...good, failureSeen: false })).toBe(false)
    expect(verifyBuildEvidence('diagnose-cable', { ...good, topology: challengeTopology('diagnose-cable') })).toBe(false)
    expect(verifyBuildEvidence('repair-ip', good)).toBe(false)
    const empty: BuildEvidence = { missionId: 'repair-ip', topology: emptyTopology(), failureSeen: true }
    expect(verifyBuildEvidence('repair-ip', empty)).toBe(false)
    expect(verifyBuildEvidence('nope', good)).toBe(false)
  })

  it('completion is saved and never paid twice after a reload', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    const store = createProgressStore(storage, () => NOW)
    for (const id of ['osi-explorer', 'protocol-hunter'] as const) store.completeMission(id, answers(id), id)
    expect(store.completeMission('build-two-pc', answers('build-two-pc'), 'Build', solveBuild('build-two-pc')).ok).toBe(true)
    const xp = store.get().xp
    const again = createProgressStore(storage, () => NOW)
    expect(again.get().xp).toBe(xp)
    expect(again.completeMission('build-two-pc', answers('build-two-pc'), 'Build', solveBuild('build-two-pc')).reason).toBe('already-completed')
  })

  it('old saved progress without construction missions stays valid', () => {
    const old = JSON.stringify({ version: 1, completions: { 'osi-explorer': { xp: 100, at: NOW }, 'deliver-the-data': { xp: 250, at: NOW } } })
    const store = createProgressStore({ getItem: () => old, setItem: () => undefined, removeItem: () => undefined }, () => NOW)
    expect(store.get().warning).toBeDefined() // deliver-the-data needs protocol-hunter: repaired, as before
    expect(store.get().state.completions['osi-explorer']).toBeDefined()
  })
})
