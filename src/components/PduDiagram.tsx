import { LAYER_STYLES } from '../simulation/layers'
import type { PduPart } from '../simulation/types'
import { cx } from './ui/ui'

/** Nested view of one PDU: which headers wrap which payload (outermost first). */
export function PduDiagram({ parts }: { parts: PduPart[] }) {
  if (parts.length === 0) return <p className="text-xs text-slate-500">No PDU is built at this step.</p>
  const total = parts.reduce((n, p) => n + p.bytes, 0)
  return (
    <div>
      <div className="flex flex-wrap gap-1" role="img" aria-label={`PDU structure: ${parts.map((p) => `${p.label} ${p.bytes} bytes`).join(', ')}`}>
        {parts.map((p, i) => {
          const s = LAYER_STYLES[p.layer]
          return (
            <div
              key={`${p.label}-${i}`}
              style={{ flexGrow: Math.sqrt(p.bytes) + 2, flexBasis: 0, minWidth: 56 }}
              className={cx(
                'animate-fade-up rounded-md border px-2 py-1.5 text-center',
                s.border,
                p.kind === 'payload' ? 'bg-white' : s.soft,
                p.kind === 'payload' && 'border-dashed',
              )}
            >
              <p className={cx('text-xs font-semibold', s.text)}>{p.label}</p>
              <p className="text-[11px] text-slate-500">{p.bytes} B</p>
            </div>
          )
        })}
      </div>
      <p className="mt-1.5 text-xs text-slate-500">Total size: {total} bytes</p>
    </div>
  )
}
