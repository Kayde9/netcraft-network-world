import { Check, X } from 'lucide-react'
import { LAYER_STYLES, OSI_LAYERS } from '../simulation/layers'
import type { LayerNumber, SimulationStep } from '../simulation/types'
import { cx } from './ui/ui'

interface Props {
  title: string
  side: 'sender' | 'receiver'
  steps: SimulationStep[]
  index: number
}

const TCPIP_BRACKET: Record<LayerNumber, string> = { 7: 'Application', 6: 'Application', 5: 'Application', 4: 'Transport', 3: 'Internet', 2: 'Link', 1: 'Link' }

/** One host's 7-layer stack. Highlighting is derived from the current step index only. */
export function StackView({ title, side, steps, index }: Props) {
  const current = index >= 0 ? steps[index] : null
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
        <span className="text-[11px] text-slate-400">{side === 'sender' ? 'Encapsulation' : 'Decapsulation'}</span>
      </div>
      <ol className="space-y-1">
        {OSI_LAYERS.map((l) => {
          const s = LAYER_STYLES[l.number]
          const stepIdx = steps.findIndex((st) => st.device === side && st.layer === l.number)
          const step = stepIdx >= 0 ? steps[stepIdx] : null
          const active = current !== null && current.device === side && current.layer === l.number
          const reached = step !== null && index >= stepIdx
          const failed = reached && step.status !== 'ok'
          return (
            <li
              key={l.number}
              aria-current={active ? 'step' : undefined}
              className={cx(
                'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-all duration-300',
                active ? `${s.soft} ${s.border} ring-2 ${s.ring}` : 'border-slate-100 bg-slate-50/60',
                !reached && !active && 'opacity-60',
              )}
            >
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold text-white', s.bg)}>{l.number}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-slate-800">{l.name}</span>
                <span className="block truncate text-[10px] text-slate-400">{TCPIP_BRACKET[l.number]} (TCP/IP)</span>
              </span>
              {reached && !failed && !active && <Check size={14} className="text-emerald-500" aria-label="done" />}
              {failed && <X size={14} className="text-red-500" aria-label="failed" />}
              {active && !failed && <span className={cx('h-2 w-2 animate-pulse rounded-full', s.bg)} aria-hidden />}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
