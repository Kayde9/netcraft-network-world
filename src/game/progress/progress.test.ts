import { describe, expect, it } from 'vitest'
import { OSI_LAYERS, TCPIP_LAYERS } from '../../simulation/layers'
import { MAPPING_DISCLAIMER, osiToTcpip, tcpipToOsi } from '../../simulation/mapping'
import type { LayerNumber } from '../../simulation/types'
import { FLOOR_CHALLENGES, FLOOR_CHALLENGE_BY_LAYER, MISSIONS, MISSION_BY_ID, floorChallengeId, type Challenge, type MissionId } from './missions'
import {
  MAX_XP,
  completeFloorChallenge,
  completeMission,
  discoverLocation,
  discoveredLocations,
  isDiscovered,
  emptyProgress,
  floorUnlocked,
  gradeQuestion,
  isCompleted,
  levelInfo,
  missionState,
  nextQuest,
  sanitizeProgress,
  totalXp,
  unlockedFloors,
  validateAnswers,
  type Answers,
  type ProgressState,
} from './progression'
import { balconyPosition, layerColor, layerCss } from '../world/structures'
import type { PlayerState } from '../world/physics'
import { lockedFloorRescue } from '../world/towerGuard'
import { CASE_BY_ID, CASE_FIX, type CaseId } from '../journey/cases'
import { LOCATIONS } from '../world/layout'
import { isBuildMission } from '../build/objectives'
import { solveBuild } from '../build/testkit'
import { DEFAULT_JOURNEY_CONFIG } from '../journey/computers'
import { STORAGE_KEY, createProgressStore, loadProgress, saveProgress, type KeyValueStorage } from './progressStore'

const NOW = '2026-01-01T00:00:00.000Z'
const correct = (c: Challenge): Answers => Object.fromEntries(c.questions.map((q) => [q.id, q.correct]))
const wrong = (c: Challenge): Answers => {
  const a = correct(c)
  const q = c.questions[0]
  a[q.id] = [q.options.find((o) => !q.correct.includes(o.id))!.id]
  return a
}
const journey = { config: DEFAULT_JOURNEY_CONFIG, reachedStep: 15 }
/** Valid evidence for any mission: a delivered journey, or a repaired and delivered troubleshooting case. */
const evidenceFor = (id: MissionId) => {
  if (isBuildMission(id)) return solveBuild(id)
  if (id in CASE_FIX) {
    const def = CASE_BY_ID[id as CaseId]
    const fixed = CASE_FIX[id as CaseId](def.initial)
    return { caseId: id as CaseId, config: fixed.config, env: fixed.env, reachedStep: 15, failureSeen: true }
  }
  return journey
}
const doMission = (s: ProgressState, id: MissionId) => completeMission(s, id, correct(MISSION_BY_ID[id].challenge), NOW, evidenceFor(id))
const doFloor = (s: ProgressState, l: LayerNumber) => completeFloorChallenge(s, l, correct(FLOOR_CHALLENGE_BY_LAYER[l].challenge), NOW)
const fakeStorage = (initial?: string): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]])
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
}

describe('question content', () => {
  it('every question has unique option ids and its correct ids exist', () => {
    const all = [...MISSIONS.map((m) => m.challenge), ...FLOOR_CHALLENGES.map((f) => f.challenge)]
    for (const c of all)
      for (const q of c.questions) {
        const ids = q.options.map((o) => o.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(q.correct.length).toBeGreaterThan(0)
        for (const id of q.correct) expect(ids).toContain(id)
        expect(q.explanation.length).toBeGreaterThan(10)
      }
  })
  it('has the requested missions with the requested question counts', () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(['osi-explorer', 'protocol-hunter', 'model-mapper', 'pdu-master', 'deliver-the-data', 'fix-cable', 'fix-ip', 'fix-subnet', 'fix-port', 'fix-loss', 'build-two-pc', 'build-switch', 'config-subnet', 'build-router', 'diagnose-cable', 'repair-ip'])
    expect(MISSION_BY_ID['osi-explorer'].challenge.questions).toHaveLength(7)
    expect(MISSION_BY_ID['model-mapper'].challenge.questions).toHaveLength(7)
    expect(FLOOR_CHALLENGES).toHaveLength(7)
  })
  it('Protocol Hunter covers HTTP, DNS, TCP, UDP, IP and Ethernet; Ethernet needs two layers', () => {
    const qs = MISSION_BY_ID['protocol-hunter'].challenge.questions
    expect(qs.map((q) => q.id)).toEqual(['http', 'dns', 'tcp', 'udp', 'ip', 'eth'])
    expect([...qs.find((q) => q.id === 'eth')!.correct].sort()).toEqual(['1', '2'])
    expect(qs.find((q) => q.id === 'tcp')!.correct).toEqual(['4'])
  })
  it('PDU Master offers exactly the six PDU terms and a terminology-varies question', () => {
    const qs = MISSION_BY_ID['pdu-master'].challenge.questions
    expect(qs[0].options.map((o) => o.label)).toEqual(['Data', 'Segment', 'Datagram', 'Packet', 'Frame', 'Bits'])
    expect(qs.at(-1)!.explanation).toMatch(/vary|varies/)
  })
})

describe('answer validation', () => {
  const eth = MISSION_BY_ID['protocol-hunter'].challenge.questions.find((q) => q.id === 'eth')!
  const http = MISSION_BY_ID['protocol-hunter'].challenge.questions.find((q) => q.id === 'http')!
  it('grades single-answer questions', () => {
    expect(gradeQuestion(http, ['7'])).toBe(true)
    expect(gradeQuestion(http, ['6'])).toBe(false)
    expect(gradeQuestion(http, [])).toBe(false)
    expect(gradeQuestion(http, ['7', '6'])).toBe(false)
  })
  it('requires the exact set for select-all questions', () => {
    expect(gradeQuestion(eth, ['2', '1'])).toBe(true)
    expect(gradeQuestion(eth, ['2'])).toBe(false)
    expect(gradeQuestion(eth, ['1', '2', '3'])).toBe(false)
  })
  it('a challenge passes only when every question is correct', () => {
    for (const m of MISSIONS) {
      expect(validateAnswers(m.challenge, correct(m.challenge))).toBe(true)
      expect(validateAnswers(m.challenge, wrong(m.challenge))).toBe(false)
      expect(validateAnswers(m.challenge, {})).toBe(false)
    }
  })
})

describe('mission prerequisites', () => {
  it('starts with only OSI Explorer available', () => {
    const s = emptyProgress()
    expect(MISSIONS.map((m) => missionState(s, m))).toEqual(['available', ...Array(MISSIONS.length - 1).fill('locked')])
  })
  it('refuses to complete a locked mission even with correct answers', () => {
    const r = doMission(emptyProgress(), 'pdu-master')
    expect(r.result).toMatchObject({ ok: false, reason: 'locked', xpAwarded: 0 })
    expect(totalXp(r.state)).toBe(0)
  })
  it('unlocks dependants step by step', () => {
    let s = doMission(emptyProgress(), 'osi-explorer').state
    expect(missionState(s, MISSION_BY_ID['protocol-hunter'])).toBe('available')
    expect(missionState(s, MISSION_BY_ID['model-mapper'])).toBe('available')
    expect(missionState(s, MISSION_BY_ID['pdu-master'])).toBe('locked')
    s = doMission(s, 'protocol-hunter').state
    expect(missionState(s, MISSION_BY_ID['pdu-master'])).toBe('locked')
    const last = doMission(doMission(s, 'model-mapper').state, 'pdu-master')
    expect(last.result.ok).toBe(true)
    expect(MISSIONS.filter((m) => m.kind === undefined || m.kind === 'quiz').every((m) => missionState(last.state, m) === 'completed')).toBe(true)
    expect(missionState(last.state, MISSION_BY_ID['deliver-the-data'])).toBe('available')
  })
  it('reports which missions a completion unlocked', () => {
    expect(doMission(emptyProgress(), 'osi-explorer').result.unlockedMissions).toEqual(['protocol-hunter', 'model-mapper'])
  })
  it('wrong answers award nothing and change nothing', () => {
    const s = emptyProgress()
    const r = completeMission(s, 'osi-explorer', wrong(MISSION_BY_ID['osi-explorer'].challenge), NOW)
    expect(r.result).toMatchObject({ ok: false, reason: 'wrong-answers' })
    expect(r.state).toBe(s)
  })
})

describe('XP, levels and duplicates', () => {
  it('awards the mission XP once', () => {
    const first = doMission(emptyProgress(), 'osi-explorer')
    expect(first.result.xpAwarded).toBe(100)
    expect(totalXp(first.state)).toBe(100)
    const again = doMission(first.state, 'osi-explorer')
    expect(again.result).toMatchObject({ ok: false, reason: 'already-completed', xpAwarded: 0 })
    expect(totalXp(again.state)).toBe(100)
  })
  it('floor challenges also pay out only once', () => {
    const a = doFloor(emptyProgress(), 1)
    expect(a.result.xpAwarded).toBe(25)
    expect(doFloor(a.state, 1).result.reason).toBe('already-completed')
    expect(totalXp(doFloor(a.state, 1).state)).toBe(25)
  })
  it('computes levels and ranks', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, rank: 'Packet Miner', into: 0, span: 100 })
    expect(levelInfo(99).level).toBe(1)
    expect(levelInfo(100)).toMatchObject({ level: 2, rank: 'Frame Builder' })
    expect(levelInfo(300).rank).toBe('Protocol Explorer')
    expect(levelInfo(600).rank).toBe('Routing Engineer')
    expect(levelInfo(1000).rank).toBe('Network Architect')
    expect(levelInfo(5000).rank).toBe('Network Architect')
  })
  it('flags a level-up and the total available XP adds up', () => {
    expect(doMission(emptyProgress(), 'osi-explorer').result).toMatchObject({ leveledUp: true, level: 2, rank: 'Frame Builder' })
    const locationXp = LOCATIONS.reduce((n, l) => n + l.xp, 0)
    expect(MAX_XP).toBe(MISSIONS.reduce((n, m) => n + m.xp, 0) + 7 * 25 + locationXp)
    expect(MAX_XP).toBe(100 + 150 + 150 + 200 + 250 + (150 + 150 + 200 + 200 + 250) + (100 + 100 + 150 + 250 + 200 + 200) + 7 * 25 + locationXp)
    let s = emptyProgress()
    for (const m of MISSIONS) s = doMission(s, m.id).state
    for (let l = 1; l <= 7; l++) s = doFloor(s, l as LayerNumber).state
    for (const l of LOCATIONS) s = discoverLocation(s, l.id, NOW).state
    expect(totalXp(s)).toBe(MAX_XP)
  })
})

describe('OSI tower floor unlocking', () => {
  it('only the first floor is open at the start', () => {
    expect(unlockedFloors(emptyProgress())).toEqual([1])
    expect(floorUnlocked(emptyProgress(), 2)).toBe(false)
  })
  it('cannot complete the challenge of a locked floor', () => {
    const r = doFloor(emptyProgress(), 3)
    expect(r.result).toMatchObject({ ok: false, reason: 'locked' })
    expect(unlockedFloors(r.state)).toEqual([1])
  })
  it('requires correct answers to unlock the next floor', () => {
    const s = emptyProgress()
    const bad = completeFloorChallenge(s, 1, wrong(FLOOR_CHALLENGE_BY_LAYER[1].challenge), NOW)
    expect(bad.result.ok).toBe(false)
    expect(floorUnlocked(bad.state, 2)).toBe(false)
    const good = doFloor(s, 1)
    expect(good.result.unlockedFloor).toBe(2)
    expect(floorUnlocked(good.state, 2)).toBe(true)
    expect(floorUnlocked(good.state, 3)).toBe(false)
  })
  it('unlocks one floor at a time and the top floor opens nothing further', () => {
    let s = emptyProgress()
    for (let l = 1; l <= 6; l++) {
      s = doFloor(s, l as LayerNumber).state
      expect(unlockedFloors(s)).toEqual(Array.from({ length: l + 1 }, (_, i) => i + 1))
    }
    const top = doFloor(s, 7)
    expect(top.result.ok).toBe(true)
    expect(top.result.unlockedFloor).toBeUndefined()
  })
  it('missions do not unlock floors', () => {
    expect(unlockedFloors(doMission(emptyProgress(), 'osi-explorer').state)).toEqual([1])
  })
  it('quest tracker points at the next available mission, then floors, then done', () => {
    expect(nextQuest(emptyProgress())).toMatchObject({ kind: 'mission' })
    let s = emptyProgress()
    for (const m of MISSIONS) s = doMission(s, m.id).state
    expect(nextQuest(s)).toEqual({ kind: 'floor', layer: 1 })
    for (let l = 1; l <= 7; l++) s = doFloor(s, l as LayerNumber).state
    expect(nextQuest(s)).toEqual({ kind: 'done' })
  })
})

describe('OSI / TCP-IP mapping', () => {
  const expected: Record<number, string> = { 7: 'application', 6: 'application', 5: 'application', 4: 'transport', 3: 'internet', 2: 'link', 1: 'link' }
  it('maps every OSI layer to the specified TCP/IP layer', () => {
    for (const l of OSI_LAYERS) expect(osiToTcpip(l.number).id).toBe(expected[l.number])
  })
  it('covers each OSI layer exactly once in the reverse direction', () => {
    expect(tcpipToOsi('application').map((l) => l.number)).toEqual([7, 6, 5])
    expect(tcpipToOsi('transport').map((l) => l.number)).toEqual([4])
    expect(tcpipToOsi('internet').map((l) => l.number)).toEqual([3])
    expect(tcpipToOsi('link').map((l) => l.number)).toEqual([2, 1])
    const all = TCPIP_LAYERS.flatMap((t) => t.osiLayers).sort()
    expect(all).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
  it('states that the mapping is conceptual', () => {
    expect(MAPPING_DISCLAIMER).toMatch(/conceptual/)
    expect(MAPPING_DISCLAIMER).toMatch(/do not always fit/)
  })
  it('Model Mapper answers come from the same mapping', () => {
    for (const q of MISSION_BY_ID['model-mapper'].challenge.questions) {
      const n = Number(q.id.slice(4)) as LayerNumber
      expect(q.correct).toEqual([osiToTcpip(n).id])
    }
  })
})

describe('persistence', () => {
  it('round-trips progress through storage', () => {
    const st = fakeStorage()
    const store = createProgressStore(st, () => NOW)
    expect(store.completeMission('osi-explorer', correct(MISSION_BY_ID['osi-explorer'].challenge), 'OSI Explorer').ok).toBe(true)
    expect(store.completeFloor(1, correct(FLOOR_CHALLENGE_BY_LAYER[1].challenge), 'Floor 1').ok).toBe(true)
    const reloaded = createProgressStore(st, () => NOW).get()
    expect(reloaded.xp).toBe(125)
    expect(isCompleted(reloaded.state, 'osi-explorer')).toBe(true)
    expect(floorUnlocked(reloaded.state, 2)).toBe(true)
    expect(reloaded.warning).toBeUndefined()
  })
  it('does not emit a reward or change XP for duplicate completions', () => {
    const store = createProgressStore(fakeStorage(), () => NOW)
    const answers = correct(MISSION_BY_ID['osi-explorer'].challenge)
    store.completeMission('osi-explorer', answers, 'x')
    const reward = store.get().reward
    expect(store.completeMission('osi-explorer', answers, 'x').ok).toBe(false)
    expect(store.get().reward).toBe(reward)
    expect(store.get().xp).toBe(100)
  })
  it('starts fresh when nothing is saved', () => {
    expect(loadProgress(fakeStorage()).state).toEqual(emptyProgress())
  })
  it.each([
    ['invalid JSON', '{not json'],
    ['a JSON string', '"hello"'],
    ['an array', '[]'],
    ['an outdated version', JSON.stringify({ version: 0, completions: {} })],
    ['a future version', JSON.stringify({ version: 99, completions: {} })],
    ['missing completions', JSON.stringify({ version: 1 })],
  ])('recovers from %s', (_n, text) => {
    const r = loadProgress(fakeStorage(text))
    expect(r.state).toEqual(emptyProgress())
    expect(r.warning).toBeTruthy()
  })
  it('ignores unknown ids, restores canonical XP and repairs impossible progress', () => {
    const tampered = JSON.stringify({
      version: 1,
      completions: {
        'osi-explorer': { xp: 99999, at: NOW },
        'pdu-master': { xp: 5, at: NOW },
        'floor-5': { xp: 1, at: NOW },
        'cheat-code': { xp: 5000, at: NOW },
      },
    })
    const r = loadProgress(fakeStorage(tampered))
    expect(Object.keys(r.state.completions)).toEqual(['osi-explorer'])
    expect(totalXp(r.state)).toBe(100)
    expect(r.warning).toBeTruthy()
    expect(sanitizeProgress({ version: 1, completions: { 'floor-1': { at: NOW } } }).warning).toBeUndefined()
  })
  it('stays usable when storage throws or is unavailable', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    const store = createProgressStore(broken, () => NOW)
    expect(store.get().persistent).toBe(false)
    expect(store.completeMission('osi-explorer', correct(MISSION_BY_ID['osi-explorer'].challenge), 'x').ok).toBe(true)
    expect(store.get().xp).toBe(100)
    expect(() => store.reset()).not.toThrow()
    expect(store.get().xp).toBe(0)
    expect(saveProgress(null, emptyProgress())).toBe(false)
    expect(createProgressStore(null).get().xp).toBe(0)
  })
  it('reset clears memory and storage', () => {
    const st = fakeStorage()
    const store = createProgressStore(st, () => NOW)
    store.completeMission('osi-explorer', correct(MISSION_BY_ID['osi-explorer'].challenge), 'x')
    store.reset()
    expect(store.get().xp).toBe(0)
    expect(store.get().reward).toBeNull()
    expect(createProgressStore(st, () => NOW).get().xp).toBe(0)
    expect(floorChallengeId(1)).toBe('floor-1')
  })
})

describe('tower guard (no bypass of locked floors)', () => {
  const at = (layer: LayerNumber, extra: Partial<PlayerState> = {}): PlayerState => ({ ...balconyPosition(layer), vy: 0, onGround: true, ...extra })
  it('allows every unlocked floor and the ground around the tower', () => {
    for (let l = 1; l <= 7; l++) expect(lockedFloorRescue(at(l as LayerNumber), l as LayerNumber)).toBeNull()
    expect(lockedFloorRescue({ x: 0.5, y: 4, z: 8, vy: 0, onGround: true }, 1)).toBeNull()
  })
  it('lets the player jump on the first floor without being moved', () => {
    expect(lockedFloorRescue(at(1, { y: 6.4, onGround: false }), 1)).toBeNull()
    expect(lockedFloorRescue(at(1, { y: 6 }), 1)).toBeNull()
  })
  it('sends the player back when standing on a locked floor, however they got there', () => {
    const rescued = lockedFloorRescue(at(4), 2)
    expect(rescued).not.toBeNull()
    expect(rescued!.y).toBe(balconyPosition(2).y)
    expect(lockedFloorRescue(at(2), 1)!.y).toBe(balconyPosition(1).y)
  })
  it('ignores players far from the tower', () => {
    expect(lockedFloorRescue({ x: 40, y: 20, z: 40, vy: 0, onGround: true }, 1)).toBeNull()
  })
})

describe('layer colours', () => {
  it('CSS colours are valid hex strings (a numeric colour is silently ignored by the browser)', () => {
    for (let l = 1; l <= 7; l++) {
      expect(layerCss(l as LayerNumber)).toMatch(/^#[0-9a-f]{6}$/i)
      expect(parseInt(layerCss(l as LayerNumber).slice(1), 16)).toBe(layerColor(l as LayerNumber))
    }
  })
})


describe('discovered places', () => {
  it('awards a place its small reward once and records it', () => {
    const first = discoverLocation(emptyProgress(), 'osi-academy', NOW)
    expect(first.result).toMatchObject({ ok: true, xpAwarded: 15 })
    expect(isDiscovered(first.state, 'osi-academy')).toBe(true)
    const again = discoverLocation(first.state, 'osi-academy', NOW)
    expect(again.result).toMatchObject({ ok: false, reason: 'already-completed', xpAwarded: 0 })
    expect(totalXp(again.state)).toBe(15)
  })
  it('ignores unknown places', () => {
    const r = discoverLocation(emptyProgress(), 'atlantis', NOW)
    expect(r.result).toMatchObject({ ok: false, reason: 'unknown' })
    expect(totalXp(r.state)).toBe(0)
  })
  it('every place has a positive reward and a unique id', () => {
    expect(new Set(LOCATIONS.map((l) => l.id)).size).toBe(LOCATIONS.length)
    for (const l of LOCATIONS) expect(l.xp).toBeGreaterThan(0)
  })
  it('discovery is saved, restored, and never pays twice after a reload', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }
    const store = createProgressStore(storage, () => NOW)
    expect(store.discover('dungeon', 'Discovered: Dungeon').ok).toBe(true)
    expect(store.get().reward?.label).toBe('Discovered: Dungeon')
    const again = createProgressStore(storage, () => NOW)
    expect(discoveredLocations(again.get().state)).toEqual(['dungeon'])
    expect(again.discover('dungeon', 'x').ok).toBe(false)
    expect(again.get().xp).toBe(15)
  })
  it('old saves without any places stay valid, and canonical XP is restored for tampered place rewards', () => {
    const old = JSON.stringify({ version: 1, completions: { 'osi-explorer': { xp: 100, at: NOW } } })
    expect(loadProgress(fakeStorage(old)).state.completions['osi-explorer']).toBeDefined()
    expect(loadProgress(fakeStorage(old)).warning).toBeUndefined()
    const tampered = JSON.stringify({ version: 1, completions: { 'loc-dungeon': { xp: 99999, at: NOW }, 'loc-nowhere': { xp: 5, at: NOW } } })
    const r = loadProgress(fakeStorage(tampered))
    expect(totalXp(r.state)).toBe(15)
    expect(r.warning).toBeTruthy()
  })
})
