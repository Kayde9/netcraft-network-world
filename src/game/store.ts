import { useSyncExternalStore } from 'react'
import type { DeviceId } from '../simulation/types'
import type { MissionId } from './progress/missions'
import type { StructureId } from './world/structures'

export type Screen = 'menu' | 'playing' | 'paused' | 'panel' | 'classic'
/** Everything that can be shown in the big panel: a building, the mission menu, the model comparison or a running mission. */
export type PanelId = StructureId | 'missions' | 'tcpip' | 'mission-run' | 'journey' | 'device' | 'map'

export interface TeleportRequest {
  id: number
  x: number
  y: number
  z: number
  /** Optional camera heading and tilt to apply on arrival. */
  yaw?: number
  pitch?: number
}

export interface GameState {
  screen: Screen
  panel: PanelId | null
  /** Where closing the panel goes: back into the world or back to the title screen. */
  panelReturn: 'play' | 'menu'
  activeMission: MissionId | null
  nearby: StructureId | null
  /** The journey device within reach (press E to inspect it). Takes priority over `nearby`. */
  nearbyDevice: DeviceId | null
  /** The device whose inspection panel is open. */
  activeDevice: DeviceId | null
  thirdPerson: boolean
  /** Whether the small corner map is shown. */
  minimapOn: boolean
  /** Whether the player stands inside the Network Construction Yard fence. Building is only possible there. */
  inYard: boolean
  atmosphere: boolean
  showControls: boolean
  selectedSlot: number
  teleport: TeleportRequest | null
}

const initial: GameState = {
  screen: 'menu',
  panel: null,
  panelReturn: 'play',
  activeMission: null,
  nearby: null,
  nearbyDevice: null,
  activeDevice: null,
  thirdPerson: false,
  minimapOn: true,
  inYard: false,
  atmosphere: true,
  showControls: true,
  selectedSlot: 0,
  teleport: null,
}

let state = initial
const listeners = new Set<() => void>()
let teleportId = 0

export const gameStore = {
  get: (): GameState => state,
  set(patch: Partial<GameState>): void {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void): () => void {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  teleportTo(x: number, y: number, z: number, look?: { yaw: number; pitch: number }): void {
    gameStore.set({ teleport: { id: ++teleportId, x, y, z, ...look } })
  },
  reset(): void {
    state = { ...initial, atmosphere: state.atmosphere, showControls: state.showControls }
    listeners.forEach((l) => l())
  },
}

export function useGame<T>(selector: (s: GameState) => T): T {
  return useSyncExternalStore(gameStore.subscribe, () => selector(state))
}

/* ----------------------------- pointer lock helper ----------------------------- */

let lockTarget: HTMLElement | null = null
export const setLockTarget = (el: HTMLElement | null): void => {
  lockTarget = el
}
export function requestLock(): void {
  try {
    const r = lockTarget?.requestPointerLock() as Promise<void> | undefined
    r?.catch?.(() => gameStore.set({ screen: 'paused' }))
  } catch {
    gameStore.set({ screen: 'paused' })
  }
}
export function releaseLock(): void {
  if (document.pointerLockElement) document.exitPointerLock()
}

/** Enter or resume play. Must be called from a click handler so pointer lock is allowed. */
export function startPlaying(): void {
  gameStore.set({ screen: 'playing', panel: null, activeMission: null })
  requestLock()
}

export function openPanel(id: PanelId, from: 'play' | 'menu' = 'play'): void {
  gameStore.set({ screen: 'panel', panel: id, panelReturn: from, activeMission: null })
  releaseLock()
}

export function openDevice(id: DeviceId): void {
  gameStore.set({ screen: 'panel', panel: 'device', activeDevice: id, panelReturn: 'play', activeMission: null })
  releaseLock()
}

export function openMission(id: MissionId): void {
  gameStore.set({ panel: 'mission-run', activeMission: id })
}

/** Closes the big panel and returns to where it was opened from. */
export function closePanel(): void {
  if (gameStore.get().panelReturn === 'menu') gameStore.set({ screen: 'menu', panel: null, activeMission: null })
  else startPlaying()
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __netcraft: typeof gameStore }).__netcraft = gameStore
