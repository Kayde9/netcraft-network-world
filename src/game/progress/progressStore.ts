import { useSyncExternalStore } from 'react'
import type { LayerNumber } from '../../simulation/types'
import type { Evidence } from '../journey/evidence'
import type { MissionId } from './missions'
import {
  completeFloorChallenge,
  discoverLocation,
  completeMission,
  emptyProgress,
  highestUnlockedFloor,
  sanitizeProgress,
  totalXp,
  type Answers,
  type CompletionResult,
  type ProgressState,
} from './progression'

export const STORAGE_KEY = 'netcraft.progress.v1'

/** Minimal storage interface so tests can supply a fake or a broken one. */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface LoadResult {
  state: ProgressState
  warning?: string
  /** False when storage is missing or blocked: progress then lasts only for this session. */
  persistent: boolean
}

export function loadProgress(storage: KeyValueStorage | null): LoadResult {
  if (!storage) return { state: emptyProgress(), persistent: false }
  let text: string | null
  try {
    text = storage.getItem(STORAGE_KEY)
  } catch {
    return { state: emptyProgress(), persistent: false }
  }
  if (text === null) return { state: emptyProgress(), persistent: true }
  try {
    return { ...sanitizeProgress(JSON.parse(text)), persistent: true }
  } catch {
    return { state: emptyProgress(), warning: 'Saved progress could not be read, so a new game was started.', persistent: true }
  }
}

export function saveProgress(storage: KeyValueStorage | null, state: ProgressState): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export interface RewardEvent {
  id: number
  label: string
  result: CompletionResult
}

export interface ProgressSnapshot {
  state: ProgressState
  xp: number
  persistent: boolean
  warning?: string
  /** Latest reward, shown briefly as a toast. */
  reward: RewardEvent | null
}

/** Observable progress store backed by storage. All rules come from `progression.ts`. */
export function createProgressStore(storage: KeyValueStorage | null, now: () => string = () => new Date().toISOString()) {
  const loaded = loadProgress(storage)
  let persistent = loaded.persistent
  let snapshot: ProgressSnapshot = { state: loaded.state, xp: totalXp(loaded.state), persistent, warning: loaded.warning, reward: null }
  let rewardId = 0
  const listeners = new Set<() => void>()

  const commit = (state: ProgressState, reward: RewardEvent | null = snapshot.reward, warning = snapshot.warning) => {
    persistent = saveProgress(storage, state)
    snapshot = { state, xp: totalXp(state), persistent, warning, reward }
    listeners.forEach((l) => l())
  }

  const finish = (next: ProgressState, result: CompletionResult, label: string): CompletionResult => {
    if (result.ok) commit(next, { id: ++rewardId, label, result })
    return result
  }

  return {
    get: (): ProgressSnapshot => snapshot,
    subscribe(l: () => void): () => void {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    completeMission(id: MissionId, answers: Answers, label: string, evidence?: Evidence): CompletionResult {
      const { state, result } = completeMission(snapshot.state, id, answers, now(), evidence)
      return finish(state, result, label)
    },
    completeFloor(layer: LayerNumber, answers: Answers, label: string): CompletionResult {
      const { state, result } = completeFloorChallenge(snapshot.state, layer, answers, now())
      return finish(state, result, label)
    },
    /** Records a newly discovered place. Awards its XP once and shows the reward; repeats do nothing. */
    discover(id: string, label: string): CompletionResult {
      const { state, result } = discoverLocation(snapshot.state, id, now())
      return finish(state, result, label)
    },
    /** Highest floor the player may stand on. Used to stop any path from reaching a locked floor. */
    highestFloor: (): LayerNumber => highestUnlockedFloor(snapshot.state),
    dismissReward(): void {
      if (snapshot.reward) {
        snapshot = { ...snapshot, reward: null }
        listeners.forEach((l) => l())
      }
    },
    dismissWarning(): void {
      snapshot = { ...snapshot, warning: undefined }
      listeners.forEach((l) => l())
    },
    reset(): void {
      try {
        storage?.removeItem(STORAGE_KEY)
      } catch {
        // storage unavailable: in-memory reset still applies
      }
      commit(emptyProgress(), null, undefined)
    },
  }
}

export const progressStore = createProgressStore(browserStorage())

export function useProgress<T>(selector: (s: ProgressSnapshot) => T): T {
  return useSyncExternalStore(progressStore.subscribe, () => selector(progressStore.get()))
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __progress: typeof progressStore }).__progress = progressStore

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __progress: typeof progressStore }).__progress = progressStore
