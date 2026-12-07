import { useCallback, useEffect, useRef, useState } from 'react'

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'finished'
export type Speed = 'slow' | 'normal' | 'fast'
export const SPEED_MS: Record<Speed, number> = { slow: 2600, normal: 1600, fast: 800 }

interface State {
  /** -1 means the run has not started yet. */
  index: number
  status: PlaybackStatus
}

interface Options {
  stepCount: number
  speed: Speed
  /** Called once per run, when the first step becomes active. */
  onStart?: () => void
  /** Called once per run, when the last step is reached. */
  onFinish?: () => void
}

const IDLE: State = { index: -1, status: 'idle' }

/**
 * Step playback state machine. The visualisation reads `index`, so animation,
 * highlighting and the details panel can never drift apart from the simulation.
 */
export function usePlayback({ stepCount, speed, onStart, onFinish }: Options) {
  const [state, setState] = useState<State>(IDLE)
  const stateRef = useRef<State>(IDLE)
  const startedRef = useRef(false)
  const finishedRef = useRef(false)
  const cb = useRef({ onStart, onFinish, stepCount })
  cb.current = { onStart, onFinish, stepCount }

  const apply = useCallback((next: State) => {
    stateRef.current = next
    setState(next)
    if (next.index >= 0 && !startedRef.current) {
      startedRef.current = true
      cb.current.onStart?.()
    }
    if (next.status === 'finished' && !finishedRef.current) {
      finishedRef.current = true
      cb.current.onFinish?.()
    }
  }, [])

  const goTo = useCallback(
    (index: number, status: 'playing' | 'paused') => {
      const last = cb.current.stepCount - 1
      if (last < 0) return
      const i = Math.max(0, Math.min(index, last))
      apply({ index: i, status: i === last ? 'finished' : status })
    },
    [apply],
  )

  const start = useCallback(() => {
    if (stateRef.current.status === 'idle') goTo(0, 'playing')
  }, [goTo])
  const pause = useCallback(() => {
    if (stateRef.current.status === 'playing') apply({ ...stateRef.current, status: 'paused' })
  }, [apply])
  const resume = useCallback(() => {
    if (stateRef.current.status === 'paused') apply({ ...stateRef.current, status: 'playing' })
  }, [apply])
  const next = useCallback(() => {
    const s = stateRef.current
    if (s.index < cb.current.stepCount - 1) goTo(s.index + 1, 'paused')
  }, [goTo])
  const prev = useCallback(() => {
    const s = stateRef.current
    if (s.index > 0) goTo(s.index - 1, 'paused')
  }, [goTo])
  const reset = useCallback(() => {
    startedRef.current = false
    finishedRef.current = false
    stateRef.current = IDLE
    setState(IDLE)
  }, [])

  useEffect(() => {
    if (state.status !== 'playing') return
    const t = setTimeout(() => goTo(stateRef.current.index + 1, 'playing'), SPEED_MS[speed])
    return () => clearTimeout(t)
  }, [state, speed, goTo])

  return { ...state, start, pause, resume, next, prev, reset }
}
