import { useSyncExternalStore } from 'react'
import { SPEED_MS, type Speed } from '../../hooks/usePlayback'
import type { LinkId, SimulationConfig, SimulationResult, SimulationStep } from '../../simulation/types'
import { hasErrors } from '../../simulation/validation'
import { CASE_BY_ID, type CaseEvidence, type CaseId } from './cases'
import { DEFAULT_JOURNEY_CONFIG, COMPUTERS } from './computers'
import type { JourneyEvidence } from './evidence'
import { HEALTHY_ENV, simulateNetwork, type Diagnosis, type NetworkEnv, type NetworkResult } from './network'
import { IDLE_PLAYBACK, playbackReducer, type PlaybackAction, type PlaybackState } from './playback'

export type JourneyTab = 'setup' | 'inspect' | 'flow' | 'debrief' | 'case'

/** A message the receiving computer's program got. Failed attempts never reach it, so they are not listed. */
export interface ReceivedMessage {
  runId: number
  from: string
  to: string
  text: string
}

export type RunStatus = 'sending' | 'delivered' | 'failed'

/** The outcome of the most recent transmission, as shown on the computers' status panels. */
export interface RunSummary {
  runId: number
  message: string
  status: RunStatus
  /** What went wrong, when it failed. */
  problem?: Diagnosis['kind']
  summary?: string
}

export interface JourneyState {
  config: SimulationConfig
  env: NetworkEnv
  playback: PlaybackState
  speed: Speed
  tab: JourneyTab
  /** The troubleshooting case being played, or null in free play. */
  activeCase: CaseId | null
  /** Free play: set once the journey was followed to the final step of a successful delivery. Survives reset and replay. */
  evidence: JourneyEvidence | null
  /** Troubleshooting: proof of failure, repair and delivery. */
  caseEvidence: CaseEvidence | null
  /** A transmission failed in the broken network of the active case. */
  failureSeen: boolean
  runId: number
  inbox: ReceivedMessage[]
  lastRun: RunSummary | null
}

export interface TimerApi {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}

const browserTimers: TimerApi = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
}

const freshState = (): JourneyState => ({
  config: DEFAULT_JOURNEY_CONFIG,
  env: HEALTHY_ENV,
  playback: IDLE_PLAYBACK,
  speed: 'normal',
  tab: 'setup',
  activeCase: null,
  evidence: null,
  caseEvidence: null,
  failureSeen: false,
  runId: 0,
  inbox: [],
  lastRun: null,
})

/**
 * The single source of truth for the packet journey. Steps always come from the packet engine (through
 * `simulateNetwork`); this store only decides which step is current and what the player has done. The 3D
 * scene, HUD, device panels and inspector read it and never keep their own copy.
 */
export function createJourneyStore(timers: TimerApi = browserTimers) {
  let state = freshState()
  const listeners = new Set<() => void>()
  let timer: unknown = null
  let timerSpeed: Speed | null = null

  let cachedKey = ''
  let cached: NetworkResult | null = null
  const network = (): NetworkResult => {
    const key = JSON.stringify([state.config, state.env])
    if (!cached || key !== cachedKey) {
      cachedKey = key
      cached = simulateNetwork(state.config, state.env)
    }
    return cached
  }

  const emit = () => listeners.forEach((l) => l())

  const syncTimer = () => {
    const wants = state.playback.status === 'playing'
    if (timer !== null && (!wants || timerSpeed !== state.speed)) {
      timers.clearInterval(timer)
      timer = null
      timerSpeed = null
    }
    if (wants && timer === null) {
      timerSpeed = state.speed
      timer = timers.setInterval(() => store.dispatch('tick'), SPEED_MS[state.speed])
    }
  }

  const idle = () => state.playback.status === 'idle'

  const store = {
    get: (): JourneyState => state,
    subscribe(l: () => void): () => void {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    result: (): SimulationResult => network().result,
    diagnosis: (): Diagnosis | null => network().diagnosis,
    steps: (): SimulationStep[] => network().result.steps,
    currentStep: (): SimulationStep | null => (state.playback.index >= 0 ? network().result.steps[state.playback.index] ?? null : null),
    canStart: (): boolean => !hasErrors(network().result.issues) && network().result.steps.length > 0,
    /** Cables that are unplugged right now, for the 3D scene and the device panels. */
    brokenLinks: (): LinkId[] => (Object.keys(state.env.cables) as LinkId[]).filter((l) => state.env.cables[l] === 'unplugged'),

    dispatch(action: PlaybackAction): void {
      const { result, diagnosis } = network()
      const steps = result.steps
      if (action === 'start' && !store.canStart()) return
      const prev = state.playback
      const next = playbackReducer(prev, action, steps.length)
      if (next === prev) return
      const update: Partial<JourneyState> = { playback: next }

      // A new transmission begins when the first step is shown.
      if (prev.index < 0 && next.index >= 0) {
        update.runId = state.runId + 1
        update.lastRun = { runId: state.runId + 1, message: state.config.message, status: 'sending' }
      }
      // It is settled once, when the last step is reached; stepping back and forth afterwards changes nothing.
      const runId = update.runId ?? state.runId
      const run = update.lastRun ?? state.lastRun
      if (next.status === 'finished' && next.index === steps.length - 1 && run && run.runId === runId && run.status === 'sending') {
        if (result.failure) {
          update.lastRun = { ...run, status: 'failed', problem: diagnosis?.kind, summary: diagnosis?.failurePoint }
          if (state.activeCase) update.failureSeen = true
        } else {
          update.lastRun = { ...run, status: 'delivered' }
          update.inbox = [...state.inbox, { runId, from: state.config.senderName, to: state.config.receiverName, text: state.config.message }]
          if (state.activeCase) {
            if (state.failureSeen) update.caseEvidence = { caseId: state.activeCase, config: state.config, env: state.env, reachedStep: next.index, failureSeen: true }
          } else {
            update.evidence = { config: state.config, reachedStep: next.index }
          }
        }
      }
      state = { ...state, ...update }
      syncTimer()
      emit()
    },

    /** Configuration can only change before the journey starts, so packet data can never change mid-run. */
    setConfig(patch: Partial<SimulationConfig>): boolean {
      if (!idle()) return false
      state = { ...state, config: { ...state.config, ...patch }, evidence: null }
      emit()
      return true
    },
    /** Picks a computer for a role and fills in its name and IP address. */
    selectComputer(role: 'sender' | 'receiver', id: string): boolean {
      const c = COMPUTERS.find((x) => x.id === id)
      if (!c) return false
      return store.setConfig(role === 'sender' ? { senderName: c.name, srcIp: c.ip } : { receiverName: c.name, dstIp: c.ip })
    },

    /** Puts an unplugged cable back. Only possible between transmissions, like every other change. */
    plugCable(link: LinkId): boolean {
      if (!idle() || state.env.cables[link] !== 'unplugged') return false
      const { [link]: _plugged, ...rest } = state.env.cables
      state = { ...state, env: { ...state.env, cables: rest } }
      emit()
      return true
    },
    /** Swaps a damaged cable for a good one. */
    replaceCable(link: LinkId): boolean {
      if (!idle() || state.env.lossyLink !== link) return false
      state = { ...state, env: { ...state.env, lossyLink: null } }
      emit()
      return true
    },

    setSpeed(speed: Speed): void {
      state = { ...state, speed }
      syncTimer()
      emit()
    },
    setTab(tab: JourneyTab): void {
      state = { ...state, tab }
      emit()
    },

    /** Back to the start. Earned evidence and the inbox are kept: replaying never awards anything by itself. */
    reset(): void {
      store.dispatch('reset')
    },

    /** Starts (or restarts) a troubleshooting case with its broken network. */
    startCase(id: CaseId): void {
      const def = CASE_BY_ID[id]
      state = { ...freshState(), speed: state.speed, inbox: state.inbox, runId: state.runId, config: def.initial.config, env: def.initial.env, activeCase: id, tab: 'case' }
      syncTimer()
      emit()
    },
    /** Free play: healthy network, default message. Does nothing if free play is already set up. */
    startFreePlay(): void {
      if (state.activeCase === null && state.env === HEALTHY_ENV) return
      state = { ...freshState(), speed: state.speed, inbox: state.inbox, runId: state.runId }
      syncTimer()
      emit()
    },

    /** Test helper: forget everything. */
    hardReset(): void {
      state = freshState()
      syncTimer()
      emit()
    },
  }
  return store
}

export const journeyStore = createJourneyStore()

export function useJourney<T>(selector: (s: JourneyState) => T): T {
  return useSyncExternalStore(journeyStore.subscribe, () => selector(journeyStore.get()))
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __journey: typeof journeyStore }).__journey = journeyStore
