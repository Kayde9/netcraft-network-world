import { useSyncExternalStore } from 'react'
import type { BuildEvidence } from '../journey/evidence'
import { BUILD_CHALLENGE_BY_ID, challengeSpec, challengeTopology, type ChallengeBuildId } from './challenges'
import { runConnectivityTest, type TestResult, type TestSpec } from './connectivity'
import {
  cableAtPort,
  configureDevice,
  connect,
  connectionProblem,
  disconnect,
  emptyTopology,
  findDevice,
  moveDevice,
  placeDevice,
  placementProblem,
  removeDevice,
  rotateDevice,
  type DeviceKind,
  type DevicePatch,
  type Op,
  type PortRef,
  type Rot,
  type Topology,
} from './model'
import { BUILD_MISSION_IDS, evaluateObjective, isBuildChallenge, type BuildMissionId } from './objectives'
import { emptyYardSave, loadYard, saveYard, type YardSave, type YardStorage } from './persist'

/**
 * The state of the Network Construction Yard: the topology being built, an undo history, the tool in use, what the
 * crosshair is pointing at, the last connectivity test, and proof for the construction missions. The scene, the HUD
 * and the console all read this one store, and every rule lives in the pure modules it calls.
 */

export type YardTool = 'computer' | 'server' | 'switch' | 'router' | 'cable' | 'firewall' | 'ap' | 'inspect' | 'hint'
/** Which tool each hotbar slot (1 to 9) selects while the player is in the yard. */
export const SLOT_TOOLS: YardTool[] = ['computer', 'server', 'switch', 'router', 'cable', 'firewall', 'ap', 'inspect', 'hint']
export const PLACE_KINDS: Partial<Record<YardTool, DeviceKind>> = { computer: 'computer', server: 'server', switch: 'switch', router: 'router', firewall: 'firewall', ap: 'ap' }
export type YardMode = 'sandbox' | ChallengeBuildId

export interface Aim {
  cell: { cx: number; cz: number } | null
  /** Why the aimed cell cannot be built on, or null if it can. */
  cellProblem: string | null
  device: string | null
  port: PortRef | null
}
export const NO_AIM: Aim = { cell: null, cellProblem: null, device: null, port: null }

export interface Notice {
  id: number
  text: string
  tone: 'ok' | 'bad'
}

export interface TestRun {
  result: TestResult
  /** Position of the animated packet along `result.path`. */
  index: number
  playing: boolean
  /** Bumped for each run, so the scene can restart its animation. */
  runId: number
}

export interface YardState {
  mode: YardMode
  topo: Topology
  past: Topology[]
  rot: Rot
  selected: string | null
  pendingPort: PortRef | null
  moving: string | null
  aim: Aim
  notice: Notice | null
  test: TestRun | null
  /** The mission whose checklist is shown in the yard. */
  objective: BuildMissionId | null
  failureSeen: Partial<Record<ChallengeBuildId, boolean>>
  evidence: Partial<Record<BuildMissionId, BuildEvidence>>
  persistent: boolean
  /** False while the player is outside the yard: every change to the design is refused. */
  editable: boolean
  hintCount: number
  warning?: string
}

export interface TimerApi {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}
const browserTimers: TimerApi = { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>) }

const MAX_HISTORY = 60
export const ANIMATION_MS = 700

export function createYardStore(storage: YardStorage | null, timers: TimerApi = browserTimers) {
  const loaded = loadYard(storage)
  let save: YardSave = loaded.save
  let state: YardState = {
    mode: 'sandbox',
    topo: save.sandbox,
    past: [],
    rot: 0,
    selected: null,
    pendingPort: null,
    moving: null,
    aim: NO_AIM,
    notice: null,
    test: null,
    objective: null,
    failureSeen: {},
    evidence: {},
    persistent: loaded.persistent,
    editable: true,
    hintCount: 0,
    warning: loaded.warning,
  }
  const listeners = new Set<() => void>()
  let timer: unknown = null
  let noticeId = 0
  let runId = 0

  const emit = () => listeners.forEach((l) => l())
  const set = (patch: Partial<YardState>) => {
    state = { ...state, ...patch }
    emit()
  }
  const say = (text: string, tone: Notice['tone'] = 'ok'): Partial<YardState> => ({ notice: { id: ++noticeId, text, tone } })

  const persist = () => {
    save = state.mode === 'sandbox' ? { ...save, sandbox: state.topo } : { ...save, challenges: { ...save.challenges, [state.mode]: state.topo } }
    const ok = saveYard(storage, save)
    if (ok !== state.persistent) state = { ...state, persistent: ok }
  }

  const stopTimer = () => {
    if (timer !== null) timers.clearInterval(timer)
    timer = null
  }
  const startTimer = () => {
    stopTimer()
    timer = timers.setInterval(() => store.tick(), ANIMATION_MS)
  }

  /** Applies a structural operation: remembers the old topology for undo, saves, and reports the outcome. */
  const apply = (op: Op, extra: Partial<YardState> = {}): boolean => {
    if (!state.editable) {
      set(say('You can only build inside the Network Construction Yard.', 'bad'))
      return false
    }
    if (!op.ok) {
      set(say(op.reason, 'bad'))
      return false
    }
    state = { ...state, past: [...state.past, state.topo].slice(-MAX_HISTORY), topo: op.topo, test: null, ...extra, ...say(op.message) }
    stopTimer()
    persist()
    emit()
    return true
  }

  const store = {
    get: (): YardState => state,
    subscribe(l: () => void): () => void {
      listeners.add(l)
      return () => listeners.delete(l)
    },

    /* ---- building ---- */
    place(kind: DeviceKind, cx: number, cz: number): boolean {
      const op = placeDevice(state.topo, kind, cx, cz, state.rot)
      return apply(op, op.ok ? { selected: op.id ?? null } : {})
    },
    move(id: string, cx: number, cz: number): boolean {
      return apply(moveDevice(state.topo, id, cx, cz, state.rot), { moving: null })
    },
    rotate(id: string): boolean {
      return apply(rotateDevice(state.topo, id))
    },
    remove(id: string): boolean {
      return apply(removeDevice(state.topo, id), { selected: state.selected === id ? null : state.selected, pendingPort: state.pendingPort?.device === id ? null : state.pendingPort, moving: state.moving === id ? null : state.moving })
    },
    connect(a: PortRef, b: PortRef): boolean {
      return apply(connect(state.topo, a, b), { pendingPort: null })
    },
    disconnect(cableId: string): boolean {
      return apply(disconnect(state.topo, cableId))
    },
    configure(id: string, patch: DevicePatch): { ok: true } | { ok: false; errors: string[] } {
      const r = configureDevice(state.topo, id, patch)
      if (!r.ok) {
        set(say(r.errors[0], 'bad'))
        return r
      }
      apply({ ok: true, topo: r.topo, message: r.message })
      return { ok: true }
    },
    setEditable(editable: boolean): void {
      if (editable !== state.editable) set({ editable })
    },
    undo(): boolean {
      if (!state.editable) {
        set(say('You can only build inside the Network Construction Yard.', 'bad'))
        return false
      }
      const prev = state.past[state.past.length - 1]
      if (!prev) {
        set(say('Nothing to undo.', 'bad'))
        return false
      }
      stopTimer()
      state = { ...state, topo: prev, past: state.past.slice(0, -1), test: null, pendingPort: null, moving: null, selected: state.selected && findDevice(prev, state.selected) ? state.selected : null, ...say('Undid the last change.') }
      persist()
      emit()
      return true
    },
    /** Clears the yard (sandbox) or restores the challenge to its starting state. The old design can be undone. */
    reset(): void {
      if (!state.editable) return void set(say('You can only build inside the Network Construction Yard.', 'bad'))
      const fresh = state.mode === 'sandbox' ? emptyTopology() : challengeTopology(state.mode)
      state = { ...state, past: [...state.past, state.topo].slice(-MAX_HISTORY), topo: fresh, selected: null, pendingPort: null, moving: null, test: null, ...say(state.mode === 'sandbox' ? 'Yard cleared.' : 'Challenge restored to its starting state.') }
      stopTimer()
      persist()
      emit()
    },

    /* ---- aiming and tools (called by the yard controller) ---- */
    setAim(aim: Aim): void {
      const a = state.aim
      const same = a.cell?.cx === aim.cell?.cx && a.cell?.cz === aim.cell?.cz && a.cellProblem === aim.cellProblem && a.device === aim.device && a.port?.device === aim.port?.device && a.port?.port === aim.port?.port
      if (!same) set({ aim })
    },
    clearAim(): void {
      if (state.aim !== NO_AIM && (state.aim.cell || state.aim.device || state.aim.port)) set({ aim: NO_AIM })
    },
    rotatePreview(): void {
      const target = state.moving ? null : state.aim.device
      if (target && !state.moving) store.rotate(target)
      else set({ rot: ((state.rot + 1) % 4) as Rot })
    },
    select(id: string | null): void {
      set({ selected: id })
    },
    pickUp(id: string): void {
      const d = findDevice(state.topo, id)
      if (d) set({ moving: id, rot: d.rot, selected: id, pendingPort: null, ...say(`Moving ${d.hostname}: click a free cell to put it down, right-click to cancel.`) })
    },
    cancel(): boolean {
      if (state.pendingPort || state.moving) {
        set({ pendingPort: null, moving: null, ...say('Cancelled.') })
        return true
      }
      return false
    },
    /** The main click for a tool. Returns the device id to inspect when the inspect tool hits one. */
    primary(tool: YardTool): { inspect?: string } {
      const { aim } = state
      if (state.moving) {
        if (!aim.cell) set(say('Aim at a cell of the grid.', 'bad'))
        else store.move(state.moving, aim.cell.cx, aim.cell.cz)
        return {}
      }
      const kind = PLACE_KINDS[tool]
      if (kind) {
        if (!aim.cell) set(say('Aim at a cell of the construction grid to place a device.', 'bad'))
        else if (aim.cellProblem) set(say(aim.cellProblem, 'bad'))
        else store.place(kind, aim.cell.cx, aim.cell.cz)
        return {}
      }
      if (tool === 'cable') {
        if (!aim.port) {
          if (state.pendingPort) set(say('Aim at a free port to finish the cable, or right-click to cancel.', 'bad'))
          else set(say('Aim at a port (the small light on a device) to start a cable.', 'bad'))
          return {}
        }
        const here = aim.port
        const existing = cableAtPort(state.topo, here)
        if (existing && !state.pendingPort) {
          store.disconnect(existing.id)
          return {}
        }
        if (!state.pendingPort) {
          set({ pendingPort: here, ...say('Cable started. Aim at another free port and click.') })
          return {}
        }
        if (state.pendingPort.device === here.device && state.pendingPort.port === here.port) {
          set({ pendingPort: null, ...say('Cancelled.') })
          return {}
        }
        store.connect(state.pendingPort, here)
        return {}
      }
      if (tool === 'inspect') {
        if (aim.device) {
          set({ selected: aim.device })
          return { inspect: aim.device }
        }
        set({ selected: null })
        return {}
      }
      return {}
    },
    removeAimed(): boolean {
      return state.aim.device ? store.remove(state.aim.device) : (set(say('Aim at a device to remove it.', 'bad')), false)
    },

    /* ---- modes and missions ---- */
    setObjective(id: BuildMissionId | null): void {
      set({ objective: id })
    },
    /** Switches between the sandbox and a pre-built challenge. Each keeps its own saved design. */
    setMode(mode: YardMode): void {
      if (mode === state.mode) return
      persist()
      const topo = mode === 'sandbox' ? save.sandbox : save.challenges[mode] ?? challengeTopology(mode)
      stopTimer()
      state = { ...state, mode, topo, past: [], selected: null, pendingPort: null, moving: null, test: null, objective: isBuildChallenge(mode) ? mode : state.objective, ...say(mode === 'sandbox' ? 'Back to your own design.' : `Loaded the challenge: ${BUILD_CHALLENGE_BY_ID[mode].title}.`) }
      emit()
    },

    /* ---- testing ---- */
    /** Runs a connectivity test, starts its animation, and records evidence for any construction mission it proves. */
    runTest(spec: TestSpec): TestResult {
      const result = runConnectivityTest(state.topo, spec)
      let failureSeen = state.failureSeen
      let evidence = state.evidence
      if (isBuildChallenge(state.mode) && !result.delivered && result.failure?.kind !== 'bad-spec') failureSeen = { ...failureSeen, [state.mode]: true }
      if (result.delivered) {
        for (const id of BUILD_MISSION_IDS) {
          if (isBuildChallenge(id) && id !== state.mode) continue
          if (!isBuildChallenge(id) && state.mode !== 'sandbox') continue
          if (evaluateObjective(id, state.topo).met) evidence = { ...evidence, [id]: { missionId: id, topology: state.topo, failureSeen: !!failureSeen[id as ChallengeBuildId] } }
        }
      }
      runId++
      stopTimer()
      state = { ...state, test: { result, index: 0, playing: result.path.length > 1, runId }, failureSeen, evidence, ...say(result.summary, result.delivered ? 'ok' : 'bad') }
      if (state.test!.playing) startTimer()
      emit()
      return result
    },
    /** Advances the animation by one device. */
    tick(): void {
      const t = state.test
      if (!t || !t.playing) return stopTimer()
      const next = t.index + 1
      const last = t.result.path.length - 1
      if (next >= last) stopTimer()
      set({ test: { ...t, index: Math.min(next, last), playing: next < last } })
    },
    replay(): void {
      if (!state.test) return
      stopTimer()
      runId++
      state = { ...state, test: { ...state.test, index: 0, playing: state.test.result.path.length > 1, runId } }
      if (state.test!.playing) startTimer()
      emit()
    },
    clearTest(): void {
      stopTimer()
      set({ test: null })
    },
    dismissWarning(): void {
      set({ warning: undefined })
    },
    /** The default test for a challenge in the current topology. */
    challengeTestSpec(): TestSpec | null {
      return isBuildChallenge(state.mode) ? challengeSpec(state.mode, state.topo) : null
    },
    /** Says the next thing to do for the current mission (or a general tip). */
    hint(): void {
      const obj = state.objective
      if (!obj) return void set(say('Pick a construction mission in the mission menu (M) to get hints. Or experiment freely.'))
      const status = evaluateObjective(obj, state.topo)
      const next = status.checks.find((c) => !c.done)
      if (!next) return void set(say('Every check is ticked. Run a test to prove it works.'))
      const extra = isBuildChallenge(obj) ? BUILD_CHALLENGE_BY_ID[obj].hints : []
      const pick = extra.length ? ` Hint: ${extra[Math.min(extra.length - 1, state.hintCount)]}` : ''
      set({ hintCount: state.hintCount + 1, ...say(`Next: ${next.label}.${pick}`) })
    },
    /** Test helper and cleanup on unmount. */
    dispose(): void {
      stopTimer()
    },
    /** A pure check used by the controller before it commits a placement preview. */
    previewProblem(cx: number, cz: number): string | null {
      return placementProblem(state.topo, cx, cz, state.moving ?? undefined)
    },
    cableProblem(a: PortRef, b: PortRef): string | null {
      return connectionProblem(state.topo, a, b)
    },
    savedGame(): YardSave {
      return save ?? emptyYardSave()
    },
  }
  return store
}

const browserStorage = (): YardStorage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const yardStore = createYardStore(browserStorage())

export function useYard<T>(selector: (s: YardState) => T): T {
  return useSyncExternalStore(yardStore.subscribe, () => selector(yardStore.get()))
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __yard: typeof yardStore }).__yard = yardStore
