import { useMemo, useState } from 'react'
import { LAYER_STYLES } from '../simulation/layers'
import type { PduPart } from '../simulation/types'
import { cx } from './ui/ui'

interface Props {
  bytes: Uint8Array
  parts?: PduPart[]
  defaultMode?: 'hex' | 'binary'
}

const hex2 = (b: number) => b.toString(16).toUpperCase().padStart(2, '0')
const bin8 = (b: number) => b.toString(2).padStart(8, '0')
const ascii = (b: number) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')

/** Hex or binary view of a byte array. Byte ranges are tinted by the layer that owns them. */
export function HexDump({ bytes, parts, defaultMode = 'hex' }: Props) {
  const [mode, setMode] = useState<'hex' | 'binary'>(defaultMode)
  const perRow = mode === 'hex' ? 16 : 6

  const owner = useMemo(() => {
    if (!parts || parts.reduce((n, p) => n + p.bytes, 0) !== bytes.length) return null
    const map: PduPart[] = []
    for (const part of parts) for (let i = 0; i < part.bytes; i++) map.push(part)
    return map
  }, [parts, bytes.length])

  const rows: number[] = []
  for (let i = 0; i < bytes.length; i += perRow) rows.push(i)

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-slate-500">{bytes.length} bytes</p>
        <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-xs" role="group" aria-label="Byte view">
          {(['hex', 'binary'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cx('rounded px-2.5 py-1 font-medium', mode === m ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500')}
            >
              {m === 'hex' ? 'Hex' : 'Binary'}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-6 text-slate-300">
        {rows.length === 0 && <p className="text-slate-500">No bytes at this step.</p>}
        {rows.map((start) => (
          <div key={start} className="flex gap-3 whitespace-nowrap">
            <span className="select-none text-slate-500">{start.toString(16).padStart(4, '0')}</span>
            <span className="flex gap-1.5">
              {Array.from(bytes.subarray(start, start + perRow), (b, i) => {
                const part = owner?.[start + i]
                return (
                  <span
                    key={i}
                    className="rounded-sm px-0.5"
                    style={part ? { backgroundColor: LAYER_STYLES[part.layer].dot + '55', color: '#f8fafc' } : undefined}
                    title={part?.label}
                  >
                    {mode === 'hex' ? hex2(b) : bin8(b)}
                  </span>
                )
              })}
            </span>
            {mode === 'hex' && <span className="text-slate-500">|{Array.from(bytes.subarray(start, start + perRow), ascii).join('')}|</span>}
          </div>
        ))}
      </div>
      {owner && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {parts!.map((p, i) => (
            <span key={i} className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: LAYER_STYLES[p.layer].dot }} aria-hidden />
              {p.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
