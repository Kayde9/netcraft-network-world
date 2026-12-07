import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import type { PlaybackStatus, Speed } from '../hooks/usePlayback'
import { Button } from './ui/ui'

interface Props {
  status: PlaybackStatus
  index: number
  stepCount: number
  speed: Speed
  canStart: boolean
  /** Text of the start button. Defaults to "Start". */
  startLabel?: string
  onSpeed: (s: Speed) => void
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onNext: () => void
  onPrev: () => void
  onReset: () => void
}

export function PlaybackControls(p: Props) {
  const running = p.status === 'playing'
  const label = p.status === 'idle' ? 'Not started' : p.status === 'finished' ? 'Finished' : running ? 'Playing' : 'Paused'
  const pct = p.stepCount > 0 ? Math.round(((p.index + 1) / p.stepCount) * 100) : 0
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={p.onStart} disabled={p.status !== 'idle' || !p.canStart}>
          <Play size={16} aria-hidden /> {p.startLabel ?? 'Start'}
        </Button>
        <Button onClick={p.onPause} disabled={p.status !== 'playing'}>
          <Pause size={16} aria-hidden /> Pause
        </Button>
        <Button onClick={p.onResume} disabled={p.status !== 'paused'}>
          <SkipForward size={16} aria-hidden /> Resume
        </Button>
        <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden />
        <Button onClick={p.onPrev} disabled={p.index <= 0}>
          <ChevronLeft size={16} aria-hidden /> Previous
        </Button>
        <Button onClick={p.onNext} disabled={!p.canStart || p.index >= p.stepCount - 1}>
          Next Step <ChevronRight size={16} aria-hidden />
        </Button>
        <Button onClick={p.onReset} disabled={p.index < 0}>
          <RotateCcw size={16} aria-hidden /> Reset
        </Button>
        <label className="ml-auto flex items-center gap-2 text-xs text-slate-500">
          Speed
          <select
            value={p.speed}
            onChange={(e) => p.onSpeed(e.target.value as Speed)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
          >
            <option value="slow">Slow</option>
            <option value="normal">Normal</option>
            <option value="fast">Fast</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={p.stepCount}
          aria-valuenow={p.index + 1}
          aria-label="Simulation progress"
        >
          <div className="h-full rounded-full bg-indigo-500 transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        <p className="w-40 text-right text-xs text-slate-500" aria-live="polite">
          {p.index < 0 ? label : `Step ${p.index + 1} of ${p.stepCount} · ${label}`}
        </p>
      </div>
    </div>
  )
}
