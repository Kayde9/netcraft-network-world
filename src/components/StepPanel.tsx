import { AlertTriangle, ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { LAYER_STYLES } from '../simulation/layers'
import type { SimulationStep } from '../simulation/types'
import { FieldTable } from './FieldTable'
import { HexDump } from './HexDump'
import { PduDiagram } from './PduDiagram'
import { Badge, Card, cx } from './ui/ui'

export function Collapsible({ title, defaultOpen = false, children, hint }: { title: string; defaultOpen?: boolean; children: ReactNode; hint?: string }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-lg border border-slate-200">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
      >
        <span>
          {title}
          {hint && <span className="ml-2 text-xs font-normal text-slate-400">{hint}</span>}
        </span>
        <ChevronDown size={16} className={cx('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div className="border-t border-slate-100 p-3">{children}</div>}
    </div>
  )
}

const PHASE_LABEL = { encapsulation: 'Encapsulation', transit: 'In transit', decapsulation: 'Decapsulation' } as const

export function StepPanel({ step, total }: { step: SimulationStep | null; total: number }) {
  if (!step) {
    return (
      <Card className="p-6">
        <p className="text-sm font-medium text-slate-800">Ready to simulate</p>
        <p className="mt-1 text-sm text-slate-500">
          Press <strong>Start</strong> to play the whole journey, or <strong>Next Step</strong> to move through it one operation at a time. Each step shows the layer, the operation, the PDU, the header fields and the bytes.
        </p>
      </Card>
    )
  }
  const s = LAYER_STYLES[step.layer]
  const failed = step.status !== 'ok'
  return (
    <Card className={cx('animate-fade-up', failed && 'border-red-300')} key={step.index}>
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cx('flex h-7 w-7 items-center justify-center rounded-md text-sm font-bold text-white', s.bg)}>{step.layer}</span>
          <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone="slate">
            Step {step.index + 1}/{total}
          </Badge>
          <Badge tone={step.phase === 'encapsulation' ? 'indigo' : step.phase === 'decapsulation' ? 'green' : 'blue'}>{PHASE_LABEL[step.phase]}</Badge>
          <Badge tone="slate">
            Layer {step.layer}: {step.layerName}
          </Badge>
          <Badge tone="indigo">PDU: {step.pduType}</Badge>
          {failed && <Badge tone="red">{step.status === 'dropped' ? 'Dropped' : 'Error'}</Badge>}
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Operation</p>
          <p className={cx('mt-0.5 text-sm font-medium', failed ? 'text-red-700' : 'text-slate-900')}>{step.operation}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.explanation}</p>
        </div>

        {step.details.length > 0 && (
          <ul className={cx('space-y-1 rounded-lg px-3 py-2.5 text-xs leading-relaxed', failed ? 'bg-red-50 text-red-900' : 'bg-slate-50 text-slate-700')}>
            {step.details.map((d, i) => (
              <li key={i} className="flex gap-2">
                {failed && i === 0 ? <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> : <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current opacity-50" aria-hidden />}
                {d}
              </li>
            ))}
          </ul>
        )}

        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">PDU structure after this step</p>
          <PduDiagram parts={step.parts} />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Original payload</p>
          <p className="break-words rounded-lg border border-dashed border-indigo-200 bg-indigo-50/60 px-3 py-2 font-mono text-xs text-indigo-900">{step.payloadText}</p>
        </div>

        {step.header && (
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {step.header.title}
              {step.header.byteLength > 0 && <span className="ml-1 font-normal normal-case text-slate-400">({step.header.byteLength} bytes)</span>}
            </p>
            <FieldTable fields={step.header.fields} />
          </div>
        )}

        {step.wire && (
          <Collapsible title="Application message as sent on the wire">
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-200">{step.wire}</pre>
          </Collapsible>
        )}
        <Collapsible title="Raw bytes of this PDU" hint={step.layer === 1 ? 'bits on the wire' : undefined} defaultOpen={step.layer === 1}>
          <HexDump key={`${step.index}`} bytes={step.bytes} parts={step.parts} defaultMode={step.layer === 1 ? 'binary' : 'hex'} />
        </Collapsible>
      </div>
    </Card>
  )
}
