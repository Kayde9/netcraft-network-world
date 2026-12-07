/**
 * Pure playback state machine for the packet journey. It knows nothing about React, timers or 3D:
 * the animation, HUD and panel all read this one state, so they cannot drift apart.
 */
export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'finished'

export interface PlaybackState {
  /** Current step, or -1 before the journey has started. */
  index: number
  status: PlaybackStatus
  /** Highest step shown during this run. Cleared by reset. */
  maxReached: number
}

export type PlaybackAction = 'start' | 'pause' | 'resume' | 'next' | 'prev' | 'reset' | 'tick'

export const IDLE_PLAYBACK: PlaybackState = { index: -1, status: 'idle', maxReached: -1 }

function goTo(s: PlaybackState, index: number, status: 'playing' | 'paused', stepCount: number): PlaybackState {
  if (stepCount <= 0) return s
  const last = stepCount - 1
  const i = Math.max(0, Math.min(index, last))
  return { index: i, status: i === last ? 'finished' : status, maxReached: Math.max(s.maxReached, i) }
}

export function playbackReducer(s: PlaybackState, action: PlaybackAction, stepCount: number): PlaybackState {
  switch (action) {
    case 'start':
      return s.status === 'idle' ? goTo(s, 0, 'playing', stepCount) : s
    case 'pause':
      return s.status === 'playing' ? { ...s, status: 'paused' } : s
    case 'resume':
      return s.status === 'paused' ? { ...s, status: 'playing' } : s
    case 'tick':
      return s.status === 'playing' ? goTo(s, s.index + 1, 'playing', stepCount) : s
    case 'next':
      return s.index < stepCount - 1 ? goTo(s, s.index + 1, 'paused', stepCount) : s
    case 'prev':
      return s.index > 0 ? goTo(s, s.index - 1, 'paused', stepCount) : s
    case 'reset':
      return IDLE_PLAYBACK
  }
}
