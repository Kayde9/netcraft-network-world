import type { LayerNumber } from '../../simulation/types'
import type { CaseId } from '../journey/cases'
import { LOCATIONS, LOCATION_BY_ID } from '../world/layout'
import { verifyBuildEvidence, verifyCaseEvidence, verifyJourneyEvidence, type Evidence } from '../journey/evidence'
import {
  FLOOR_CHALLENGES,
  FLOOR_CHALLENGE_BY_LAYER,
  MISSIONS,
  MISSION_BY_ID,
  floorChallengeId,
  type Challenge,
  type ChallengeId,
  type Mission,
  type MissionId,
  type MissionState,
  type Question,
} from './missions'

/* -------------------------------- state model -------------------------------- */

export interface CompletionRecord {
  /** XP granted when this was first completed. */
  xp: number
  /** ISO timestamp, supplied by the caller so the logic stays deterministic. */
  at: string
}

export interface ProgressState {
  version: 1
  /** Completion history keyed by mission id or `floor-<layer>`. Total XP is derived from this, never stored separately. */
  completions: Partial<Record<ChallengeId, CompletionRecord>>
}

export const PROGRESS_VERSION = 1
export const emptyProgress = (): ProgressState => ({ version: PROGRESS_VERSION, completions: {} })

/** Option ids selected for each question id. */
export type Answers = Record<string, string[]>

/* -------------------------------- grading -------------------------------- */

export function gradeQuestion(q: Question, selected: string[]): boolean {
  const chosen = new Set(selected)
  return chosen.size === q.correct.length && q.correct.every((c) => chosen.has(c))
}

/** True only when every question of the challenge has an exactly correct answer. */
export function validateAnswers(challenge: Challenge, answers: Answers): boolean {
  return challenge.questions.every((q) => gradeQuestion(q, answers[q.id] ?? []))
}

/* -------------------------------- XP, level, rank -------------------------------- */

export const RANKS = ['Packet Miner', 'Frame Builder', 'Protocol Explorer', 'Routing Engineer', 'Network Architect'] as const

/** XP needed to reach level n: 50 * n * (n - 1)  ->  L2 = 100, L3 = 300, L4 = 600, L5 = 1000 ... */
export const xpForLevel = (level: number): number => 50 * level * (level - 1)

export interface LevelInfo {
  level: number
  rank: string
  xp: number
  /** XP earned within the current level. */
  into: number
  /** XP span of the current level. */
  span: number
  nextLevelAt: number
}

export function levelInfo(xp: number): LevelInfo {
  let level = 1
  while (xp >= xpForLevel(level + 1)) level++
  const start = xpForLevel(level)
  const next = xpForLevel(level + 1)
  return { level, rank: RANKS[Math.min(level, RANKS.length) - 1], xp, into: xp - start, span: next - start, nextLevelAt: next }
}

export function totalXp(state: ProgressState): number {
  return Object.values(state.completions).reduce((n, c) => n + (c?.xp ?? 0), 0)
}

/** The most XP the content defined so far can award. */
export const MAX_XP = MISSIONS.reduce((n, m) => n + m.xp, 0) + FLOOR_CHALLENGES.reduce((n, f) => n + f.xp, 0) + LOCATIONS.reduce((n, l) => n + l.xp, 0)

/* -------------------------------- missions -------------------------------- */

export const isCompleted = (state: ProgressState, id: ChallengeId): boolean => state.completions[id] !== undefined

export function missionState(state: ProgressState, mission: Mission): MissionState {
  if (isCompleted(state, mission.id)) return 'completed'
  return mission.prerequisites.every((p) => isCompleted(state, p)) ? 'available' : 'locked'
}

export const missingPrerequisites = (state: ProgressState, mission: Mission): Mission[] =>
  mission.prerequisites.filter((p) => !isCompleted(state, p)).map((p) => MISSION_BY_ID[p])

/* -------------------------------- floors -------------------------------- */

/** Floor 1 (Layer 1, the bottom) is always open. Floor n opens once the floor n-1 challenge is complete. */
export function floorUnlocked(state: ProgressState, layer: LayerNumber): boolean {
  return layer === 1 || isCompleted(state, floorChallengeId((layer - 1) as LayerNumber))
}

export const unlockedFloors = (state: ProgressState): LayerNumber[] =>
  ([1, 2, 3, 4, 5, 6, 7] as LayerNumber[]).filter((l) => floorUnlocked(state, l))

export const highestUnlockedFloor = (state: ProgressState): LayerNumber => Math.max(...unlockedFloors(state)) as LayerNumber

/* -------------------------------- completing things -------------------------------- */

export type CompletionFailure = 'unknown' | 'locked' | 'already-completed' | 'wrong-answers' | 'journey-incomplete'

export interface CompletionResult {
  ok: boolean
  reason?: CompletionFailure
  xpAwarded: number
  leveledUp: boolean
  level: number
  rank: string
  /** Floor opened by this completion, if any. */
  unlockedFloor?: LayerNumber
  /** Missions that became available as a result. */
  unlockedMissions: MissionId[]
}

const fail = (state: ProgressState, reason: CompletionFailure): { state: ProgressState; result: CompletionResult } => {
  const info = levelInfo(totalXp(state))
  return { state, result: { ok: false, reason, xpAwarded: 0, leveledUp: false, level: info.level, rank: info.rank, unlockedMissions: [] } }
}

function award(state: ProgressState, id: ChallengeId, xp: number, now: string): { state: ProgressState; result: CompletionResult } {
  const before = levelInfo(totalXp(state))
  const nextState: ProgressState = { ...state, completions: { ...state.completions, [id]: { xp, at: now } } }
  const after = levelInfo(totalXp(nextState))
  const unlockedMissions = MISSIONS.filter((m) => missionState(state, m) === 'locked' && missionState(nextState, m) === 'available').map((m) => m.id)
  const floorMatch = /^floor-([1-7])$/.exec(id)
  const unlockedFloor = floorMatch && Number(floorMatch[1]) < 7 ? ((Number(floorMatch[1]) + 1) as LayerNumber) : undefined
  return {
    state: nextState,
    result: { ok: true, xpAwarded: xp, leveledUp: after.level > before.level, level: after.level, rank: after.rank, unlockedFloor, unlockedMissions },
  }
}

/**
 * Completes a mission. Validates prerequisites, answers and duplicates here, so no UI path can award XP
 * for a locked mission, a wrong answer set, or a mission that was already completed.
 */
export function completeMission(state: ProgressState, id: MissionId, answers: Answers, now: string, evidence?: Evidence) {
  const mission = MISSION_BY_ID[id]
  if (!mission) return fail(state, 'unknown')
  if (isCompleted(state, id)) return fail(state, 'already-completed')
  if (missionState(state, mission) === 'locked') return fail(state, 'locked')
  // Journey missions also need proof that the packet really was followed to the receiver.
  if (mission.kind === 'journey' && !verifyJourneyEvidence(evidence)) return fail(state, 'journey-incomplete')
  if (mission.kind === 'case' && !verifyCaseEvidence(mission.id as CaseId, evidence)) return fail(state, 'journey-incomplete')
  if (mission.kind === 'build' && !verifyBuildEvidence(mission.id, evidence)) return fail(state, 'journey-incomplete')
  if (!validateAnswers(mission.challenge, answers)) return fail(state, 'wrong-answers')
  return award(state, id, mission.xp, now)
}

/** Completes the challenge on a floor. The floor itself must already be unlocked. */
export function completeFloorChallenge(state: ProgressState, layer: LayerNumber, answers: Answers, now: string) {
  const fc = FLOOR_CHALLENGE_BY_LAYER[layer]
  if (!fc) return fail(state, 'unknown')
  if (!floorUnlocked(state, layer)) return fail(state, 'locked')
  if (isCompleted(state, floorChallengeId(layer))) return fail(state, 'already-completed')
  if (!validateAnswers(fc.challenge, answers)) return fail(state, 'wrong-answers')
  return award(state, floorChallengeId(layer), fc.xp, now)
}

/* -------------------------------- discovered places -------------------------------- */

export const locationChallengeId = (id: string): ChallengeId => `loc-${id}`
export const isDiscovered = (state: ProgressState, id: string): boolean => isCompleted(state, locationChallengeId(id))
export const discoveredLocations = (state: ProgressState): string[] => LOCATIONS.filter((l) => isDiscovered(state, l.id)).map((l) => l.id)

/** Records a newly discovered place and awards its small XP reward once. Unknown places and repeats award nothing. */
export function discoverLocation(state: ProgressState, id: string, now: string) {
  const loc = LOCATION_BY_ID[id]
  if (!loc) return fail(state, 'unknown')
  if (isDiscovered(state, id)) return fail(state, 'already-completed')
  return award(state, locationChallengeId(id), loc.xp, now)
}

/* -------------------------------- quest tracker -------------------------------- */

export type Quest = { kind: 'mission'; mission: Mission } | { kind: 'floor'; layer: LayerNumber } | { kind: 'done' }

/** The next thing the player should do: an available mission first, otherwise the next floor challenge. */
export function nextQuest(state: ProgressState): Quest {
  const m = MISSIONS.find((x) => missionState(state, x) === 'available')
  if (m) return { kind: 'mission', mission: m }
  const layer = unlockedFloors(state).find((l) => !isCompleted(state, floorChallengeId(l)))
  return layer ? { kind: 'floor', layer } : { kind: 'done' }
}

/* -------------------------------- sanitising saved data -------------------------------- */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export interface SanitizeResult {
  state: ProgressState
  /** Present when the saved data was unusable or had to be repaired. */
  warning?: string
}

const KNOWN_IDS = new Set<string>([...MISSIONS.map((m) => m.id), ...FLOOR_CHALLENGES.map((f) => floorChallengeId(f.layer)), ...LOCATIONS.map((l) => locationChallengeId(l.id))])

/** The reward each known id is worth, from the current content (never trusted from the saved file). */
function canonicalXp(id: string): number {
  if (id.startsWith('floor-')) return FLOOR_CHALLENGE_BY_LAYER[Number(id.slice(6)) as LayerNumber].xp
  if (id.startsWith('loc-')) return LOCATION_BY_ID[id.slice(4)].xp
  return MISSION_BY_ID[id as MissionId].xp
}

/** Turns arbitrary parsed JSON into a valid ProgressState. Never throws. XP always comes from the current content. */
export function sanitizeProgress(raw: unknown): SanitizeResult {
  if (raw === null || raw === undefined) return { state: emptyProgress() }
  if (!isRecord(raw) || raw.version !== PROGRESS_VERSION || !isRecord(raw.completions)) {
    return { state: emptyProgress(), warning: 'Saved progress was from an unsupported version or damaged, so a new game was started.' }
  }
  const completions: ProgressState['completions'] = {}
  let repaired = false
  for (const [id, rec] of Object.entries(raw.completions)) {
    if (!KNOWN_IDS.has(id) || !isRecord(rec)) {
      repaired = true
      continue
    }
    const at = typeof rec.at === 'string' ? rec.at : ''
    completions[id as ChallengeId] = { xp: canonicalXp(id), at }
  }
  // Drop completions whose prerequisites are missing, repeating until stable.
  let state: ProgressState = { version: PROGRESS_VERSION, completions }
  for (let changed = true; changed; ) {
    changed = false
    for (const id of Object.keys(state.completions) as ChallengeId[]) {
      const ok = id.startsWith('loc-')
        ? true
        : id.startsWith('floor-')
          ? floorUnlocked(state, Number(id.slice(6)) as LayerNumber)
          : MISSION_BY_ID[id as MissionId].prerequisites.every((p) => isCompleted(state, p))
      if (!ok) {
        const { [id]: _removed, ...rest } = state.completions
        state = { ...state, completions: rest }
        changed = true
        repaired = true
      }
    }
  }
  return repaired ? { state, warning: 'Some saved progress was inconsistent and has been repaired.' } : { state }
}
