import type { HeaderField } from '../simulation/types'
import { cx } from './ui/ui'

export type FieldMark = 'added' | 'removed' | 'changed'
const MARK_STYLE: Record<FieldMark, string> = { added: 'bg-emerald-50', removed: 'bg-red-50', changed: 'bg-amber-50' }
const MARK_TAG: Record<FieldMark, string> = { added: 'text-emerald-700', removed: 'text-red-700', changed: 'text-amber-700' }

/** `marks` highlights rows by field name: added by this stage, removed by it, or changed from the previous device. */
export function FieldTable({ fields, marks }: { fields: HeaderField[]; marks?: Record<string, FieldMark> }) {
  return (
    <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
      {fields.map((f) => {
        const isCheck = f.value === 'PASS' || f.value === 'FAIL' || f.value === 'INVALID'
        return (
          <div key={f.name} className={cx('grid gap-x-4 gap-y-0.5 px-3 py-2 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]', marks?.[f.name] && MARK_STYLE[marks[f.name]])}>
            <dt className="text-xs font-medium text-slate-600">
              {f.name}
              {marks?.[f.name] && <span className={cx('ml-1.5 text-[10px] font-bold uppercase', MARK_TAG[marks[f.name]])}>{marks[f.name]}</span>}
            </dt>
            <dd className="min-w-0">
              <span
                className={cx(
                  'break-words font-mono text-xs',
                  isCheck ? (f.value === 'PASS' ? 'font-semibold text-emerald-600' : 'font-semibold text-red-600') : 'text-slate-900',
                )}
              >
                {f.value}
              </span>
              {f.hex && f.hex !== f.value && <span className="ml-2 font-mono text-[11px] text-slate-400">{f.hex}</span>}
              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{f.description}</span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
