import { Lock } from 'lucide-react'
import { useCallback } from 'react'
import { OSI_BY_NUMBER } from '../../simulation/layers'
import type { DeviceId, LayerNumber } from '../../simulation/types'
import { journeyStore, useJourney } from '../journey/journeyStore'
import { BUBBLE_LABEL, DEVICE_LABEL, LAYER_LABEL, STRUCTURE_LABEL, labelElements, type LabelSpec } from '../scene/labels'
import { floorUnlocked } from '../progress/progression'
import { useProgress } from '../progress/progressStore'
import { useGame } from '../store'
import { JOURNEY_DEVICES } from '../world/journeyLayout'
import { STRUCTURES, layerCss } from '../world/structures'

const LAYERS: LayerNumber[] = [7, 6, 5, 4, 3, 2, 1]

function Anchor({ id, spec, className, style, children }: { id: string; spec: LabelSpec; className: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (el) labelElements.set(id, { el, spec })
      else labelElements.delete(id)
    },
    [id, spec],
  )
  return (
    <div ref={ref} className={`font-pixel absolute left-0 top-0 whitespace-nowrap ${className}`} style={{ visibility: 'hidden', ...style }}>
      {children}
    </div>
  )
}

/** Name plates on the walkway in front of each device. The active device's plate is lit. */
function DeviceLabels() {
  const config = useJourney((s) => s.config)
  const activeDevice = useJourney((s) => (s.playback.index >= 0 ? journeyStore.steps()[s.playback.index]?.device ?? null : null))
  const names: Record<DeviceId, string> = { sender: config.senderName, switch: 'Switch', router: 'Router', receiver: config.receiverName }
  const roles: Record<DeviceId, string> = { sender: 'SENDER', switch: 'LAYER 2', router: 'LAYER 3', receiver: 'RECEIVER' }
  return (
    <>
      {JOURNEY_DEVICES.map((d) => {
        const active = activeDevice === d.id
        return (
          <Anchor key={d.id} id={`device:${d.id}`} spec={DEVICE_LABEL} className="rounded border-2 px-2 py-1 text-center text-[10px] text-white shadow-lg" style={{ background: active ? '#d97706' : 'rgba(15,23,42,.82)', borderColor: active ? '#fde047' : 'rgba(0,0,0,.7)' }}>
            {names[d.id]}
            <div className="mt-0.5 text-[8px] opacity-80">{roles[d.id]}</div>
          </Anchor>
        )
      })}
    </>
  )
}

const PROBLEM_TEXT: Record<string, string> = {
  cable: 'Link down: cable unplugged',
  ip: 'No host at that address',
  subnet: 'Network unreachable',
  port: 'Connection refused: port closed',
  loss: 'Frame lost on the link',
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** The speech bubble that rides with the packet. It shows the real message, and the outcome at the end. */
function PacketBubble() {
  const config = useJourney((s) => s.config)
  const index = useJourney((s) => s.playback.index)
  const lastRun = useJourney((s) => s.lastRun)
  const inCase = useJourney((s) => s.activeCase !== null)
  const step = index >= 0 ? journeyStore.steps()[index] : null
  const last = index >= 0 && index === journeyStore.steps().length - 1
  const failed = step !== null && step.status !== 'ok'
  const delivered = last && !failed && lastRun?.status === 'delivered'
  // In a troubleshooting case the bubble shows only the symptom: naming the cause would give the answer away.
  const problem = failed ? (inCase ? 'The message did not arrive' : PROBLEM_TEXT[journeyStore.diagnosis()?.kind ?? ''] ?? 'Delivery failed') : null
  return (
    <Anchor id="journey:packet" spec={BUBBLE_LABEL} className={`speech-bubble ${failed ? 'speech-bubble-bad' : delivered ? 'speech-bubble-good' : ''}`}>
      <span className="block text-[10px] leading-snug">{delivered ? '✔ ' : failed ? '✖ ' : ''}{clip(config.message, 40)}</span>
      {step && <span className="mt-1 block text-[8px] opacity-70">{failed ? problem : `L${step.layer} ${step.layerName} · ${step.pduType}`}</span>}
    </Anchor>
  )
}

/** Floating signs for the buildings, the journey devices and the seven OSI cubes. Locked OSI layers are shown grey with a padlock. */
export function LabelOverlay() {
  const progress = useProgress((p) => p.state)
  // Inside the construction yard the building name plates make way for the build HUD.
  const inYard = useGame((s) => s.inYard)
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden>
      {!inYard && STRUCTURES.map((s) => (
        <Anchor key={s.id} id={`structure:${s.id}`} spec={STRUCTURE_LABEL} className="rounded-md border-2 border-black/70 px-2.5 py-1.5 text-center text-[11px] text-white shadow-lg" style={{ background: s.accent }}>
          {s.name}
          <div className="mt-0.5 text-[8px] opacity-80">{s.layerTag}</div>
        </Anchor>
      ))}
      <DeviceLabels />
      <PacketBubble />
      {LAYERS.map((n) => {
        const open = floorUnlocked(progress, n)
        return (
          <Anchor key={n} id={`layer:${n}`} spec={LAYER_LABEL} className="flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white" style={{ borderLeft: `4px solid ${open ? layerCss(n) : '#6b7280'}` }}>
            {!open && <Lock size={10} />}L{n} {OSI_BY_NUMBER[n].name}
          </Anchor>
        )
      })}
    </div>
  )
}
