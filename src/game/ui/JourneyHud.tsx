import { OSI_LAYERS } from '../../simulation/layers'
import type { SimulationStep } from '../../simulation/types'
import { journeyStore, useJourney } from '../journey/journeyStore'
import { layerCss } from '../world/structures'

const STATUS_LABEL = { idle: '', playing: 'Playing', paused: 'Paused', finished: 'Done' } as const

/** True while a transmission is shown in the world (running, paused or finished until reset). */
export function useJourneyActive(): boolean {
  return useJourney((s) => s.playback.status !== 'idle')
}

/**
 * A slim readout of the current packet-journey step across the top of the screen. It only displays the store's
 * current step; the full details live in the packet inspector (press I). Controls are keyboard shortcuts because
 * the mouse is captured while exploring.
 */
export function JourneyHud() {
  const playback = useJourney((s) => s.playback)
  const speed = useJourney((s) => s.speed)
  const step = useJourney((s) => (s.playback.index >= 0 ? journeyStore.steps()[s.playback.index] : null))
  const inCase = useJourney((s) => s.activeCase !== null)
  if (!step || playback.status === 'idle') return null
  const total = journeyStore.steps().length
  const failed = step.status !== 'ok'
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 w-[min(34rem,calc(100vw-23rem))] min-w-[18rem] -translate-x-1/2 border-4 border-black/80 bg-black/70 px-3 py-2 text-white" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex gap-0.5" aria-label="Layer in progress">
          {OSI_LAYERS.map((l) => (
            <span
              key={l.number}
              className="flex h-4 w-4 items-center justify-center text-[9px] font-bold text-white"
              style={{ background: l.number === step.layer ? layerCss(l.number) : '#334155', outline: l.number === step.layer ? '2px solid #fde047' : 'none', opacity: l.number === step.layer ? 1 : 0.5 }}
            >
              {l.number}
            </span>
          ))}
        </div>
        <p className="min-w-0 flex-1 truncate text-[12px] font-bold">
          L{step.layer} {step.layerName} · {step.pduType}
        </p>
        <p className="font-pixel shrink-0 text-[8px] text-yellow-200">
          {step.index + 1}/{total} · {STATUS_LABEL[playback.status]} · {speed}
        </p>
      </div>
      <div className="mt-1.5 h-2 border-2 border-black bg-slate-800" role="progressbar" aria-label="Journey progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step.index + 1}>
        <div className={`h-full transition-all duration-300 ${failed ? 'bg-red-500' : 'bg-amber-400'}`} style={{ width: `${((step.index + 1) / total) * 100}%` }} />
      </div>
      <p className={`mt-1.5 truncate text-[11px] ${failed ? 'text-red-300' : 'text-emerald-200'}`}>{failed && inCase ? 'The packet stopped here. Inspect the devices to find out why.' : step.operation}</p>
      <p className="font-pixel mt-1 text-[7px] text-white/60">P pause · N next · B back · [ ] speed · I inspector</p>
    </div>
  )
}

function roleStatus(role: 'sender' | 'receiver', step: SimulationStep | null, delivered: boolean, failed: boolean): { text: string; tone: string } {
  if (!step) return { text: role === 'sender' ? 'Ready' : 'Waiting', tone: 'text-white/80' }
  const here = step.device === role
  const last = journeyStore.steps().length - 1
  if (role === 'sender') {
    if (here) return failed ? { text: 'Failed to send', tone: 'text-red-300' } : { text: `Encapsulating: L${step.layer} ${step.pduType}`, tone: 'text-emerald-200' }
    return failed ? { text: 'Failed to send', tone: 'text-red-300' } : { text: 'Sent', tone: 'text-emerald-200' }
  }
  if (here) return failed ? { text: step.layer === 4 ? 'Refused: port closed' : 'Frame rejected', tone: 'text-red-300' } : { text: step.index === last && delivered ? 'Message received' : `Decapsulating: L${step.layer} ${step.pduType}`, tone: 'text-emerald-200' }
  return failed ? { text: 'Nothing received', tone: 'text-red-300' } : { text: 'Waiting', tone: 'text-white/80' }
}

/** Compact sender and receiver status in the lower corners, clear of the hotbar and the middle of the screen. */
export function RoleStatusPanels() {
  const config = useJourney((s) => s.config)
  const lastRun = useJourney((s) => s.lastRun)
  const index = useJourney((s) => s.playback.index)
  const active = useJourneyActive()
  if (!active) return null
  const step = index >= 0 ? journeyStore.steps()[index] : null
  const failed = step !== null && step.status !== 'ok'
  const delivered = lastRun?.status === 'delivered'
  const rows: Array<['sender' | 'receiver', string, string, string]> = [
    ['sender', 'SENDER', config.senderName, `${config.srcIp}:${config.srcPort}`],
    ['receiver', 'RECEIVER', config.receiverName, `${config.dstIp}:${config.dstPort}`],
  ]
  return (
    <>
      {rows.map(([role, tag, name, addr]) => {
        const st = roleStatus(role, step, delivered, failed)
        return (
          <div key={role} className={`pointer-events-none absolute bottom-3 hidden w-44 border-4 border-black/80 bg-black/65 px-2.5 py-2 text-white md:block ${role === 'sender' ? 'left-3' : 'right-3'}`}>
            <p className="font-pixel text-[8px] text-yellow-200">{tag}</p>
            <p className="mt-0.5 truncate text-[12px] font-bold">{name}</p>
            <p className="truncate font-mono text-[10px] text-white/70">{addr}</p>
            <p className={`mt-1 text-[11px] font-semibold leading-tight ${st.tone}`}>{st.text}</p>
            {role === 'receiver' && delivered && <p className="mt-1 truncate text-[10px] text-white/80">&ldquo;{config.message}&rdquo;</p>}
          </div>
        )
      })}
    </>
  )
}
