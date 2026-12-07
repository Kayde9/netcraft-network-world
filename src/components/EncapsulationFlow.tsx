import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, ArrowRight, Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PlaybackStatus } from '../hooks/usePlayback'
import { buildFlow, cablePosition, flattenParts, stageAt, unitName, type FlowLevel, type FlowModel, type FlowPart, type FlowStage, type PartId } from '../simulation/flow'
import { LAYER_STYLES, OSI_BY_NUMBER } from '../simulation/layers'
import type { DeviceId, SimulationResult } from '../simulation/types'
import { FieldTable, type FieldMark } from './FieldTable'
import { Badge, Button, Card, CardHeader, cx } from './ui/ui'

/** What the visualization needs from a playback state machine; the Classic Lab hook and the 3D journey both provide it. */
export interface FlowControls {
  status: PlaybackStatus
  index: number
  canStart: boolean
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onNext: () => void
  onPrev: () => void
  onReset: () => void
}

const PHASE = {
  encapsulation: { word: 'ENCAPSULATION', bg: 'bg-indigo-600', soft: 'bg-indigo-50', text: 'text-indigo-800', ring: 'ring-indigo-400', blurb: 'The sender wraps the data, adding one header at each layer on the way down.' },
  transit: { word: 'FORWARDING', bg: 'bg-sky-600', soft: 'bg-sky-50', text: 'text-sky-800', ring: 'ring-sky-400', blurb: 'Devices in the middle read only as much of the frame as they need.' },
  decapsulation: { word: 'DECAPSULATION', bg: 'bg-emerald-600', soft: 'bg-emerald-50', text: 'text-emerald-800', ring: 'ring-emerald-400', blurb: 'The receiver inspects and removes one header at each layer on the way up.' },
} as const

const layerLabel = (layers: number[]): string => {
  const names = layers.map((n) => OSI_BY_NUMBER[n as 1].name)
  const nums = layers.length > 1 ? `Layers ${layers[0]}–${layers[layers.length - 1]}` : `Layer ${layers[0]}`
  return `${nums} · ${names.join(', ')}`
}

const levelBytes = (l: FlowLevel | null): number => flattenParts(l).reduce((n, p) => n + p.bytes, 0)

/* -------------------------------------------------------------- controls */

function ControlBar({ c }: { c: FlowControls }) {
  const playing = c.status === 'playing'
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Encapsulation playback">
      {playing ? (
        <Button variant="primary" onClick={c.onPause} aria-label="Pause the encapsulation animation">
          <Pause size={16} aria-hidden /> Pause
        </Button>
      ) : (
        <Button variant="primary" aria-label={c.status === 'paused' ? 'Resume the encapsulation animation' : 'Play the encapsulation animation'} onClick={c.status === 'paused' ? c.onResume : c.onStart} disabled={c.status === 'finished' || (c.status === 'idle' && !c.canStart)}>
          <Play size={16} aria-hidden /> {c.status === 'paused' ? 'Resume' : 'Play'}
        </Button>
      )}
      <Button onClick={c.onPrev} disabled={c.index <= 0} aria-label="Step backward through the encapsulation">
        <ChevronLeft size={16} aria-hidden /> Step backward
      </Button>
      <Button aria-label="Step forward through the encapsulation" onClick={c.status === 'idle' ? c.onStart : c.onNext} disabled={c.status === 'idle' ? !c.canStart : c.status === 'finished'}>
        Step forward <ChevronRight size={16} aria-hidden />
      </Button>
      <Button onClick={c.onReset} disabled={c.index < 0} aria-label="Reset the encapsulation animation">
        <RotateCcw size={16} aria-hidden /> Reset
      </Button>
    </div>
  )
}

/* -------------------------------------------------------------- timeline */

function Chip({ stage, state }: { stage: FlowStage; state: 'done' | 'current' | 'upcoming' }) {
  const p = PHASE[stage.phase]
  const bad = stage.status === 'error' || stage.status === 'dropped'
  const unreached = stage.status === 'unreached'
  return (
    <li
      aria-current={state === 'current' ? 'step' : undefined}
      className={cx(
        'flex min-w-[4.5rem] flex-col items-center rounded-lg border px-2 py-1.5 text-center transition-colors',
        state === 'current' ? cx(p.bg, 'border-transparent text-white shadow ring-2 ring-offset-1', p.ring) : state === 'done' ? cx(p.soft, 'border-slate-200', p.text) : 'border-slate-200 bg-white text-slate-500',
        unreached && 'border-dashed opacity-45',
        bad && state !== 'current' && 'border-red-300 bg-red-50 text-red-700',
      )}
    >
      <span className="text-xs font-semibold leading-tight">{stage.label}</span>
      <span className="text-[10px] leading-tight opacity-80">{stage.layers.length > 1 ? 'L7–5' : `L${stage.layers[0]}`}</span>
      <span className="mt-0.5 h-3 text-[10px] leading-3" aria-hidden>
        {bad ? <X size={11} className="inline" /> : state === 'done' ? <Check size={11} className="inline" /> : unreached ? 'not reached' : ''}
      </span>
    </li>
  )
}

function Timeline({ model, position }: { model: FlowModel; position: number }) {
  const groups = (['encapsulation', 'transit', 'decapsulation'] as const).map((phase) => ({ phase, stages: model.stages.map((s, i) => ({ s, i })).filter((x) => x.s.phase === phase) }))
  const who = (d: DeviceId) => (d === 'sender' ? 'Sender' : d === 'receiver' ? 'Receiver' : 'Network')
  return (
    <div className="grid gap-3 lg:grid-cols-[auto_auto_auto] lg:justify-between">
      {groups.map(({ phase, stages }) => (
        <div key={phase}>
          <p className={cx('mb-1 text-[11px] font-bold uppercase tracking-wide', PHASE[phase].text)}>
            {PHASE[phase].word} {phase !== 'transit' && <span className="font-normal normal-case text-slate-500">at the {who(stages[0].s.device).toLowerCase()}</span>}
          </p>
          <ol className="flex flex-wrap items-center gap-1.5" aria-label={`${PHASE[phase].word} stages`}>
            {stages.map(({ s, i }, k) => (
              <span key={s.id} className="flex items-center gap-1.5">
                <Chip stage={s} state={i === position ? 'current' : i < position ? 'done' : 'upcoming'} />
                {k < stages.length - 1 && <ArrowRight size={12} className="text-slate-300" aria-hidden />}
              </span>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------- nested structure */

type PartState = 'normal' | 'new' | 'removing' | 'changed'

function PartButton({ part, state, selected, onSelect, note }: { part: FlowPart; state: PartState; selected: boolean; onSelect: () => void; note?: string }) {
  const s = LAYER_STYLES[part.layer]
  const reduce = useReducedMotion()
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      initial={state === 'new' && !reduce ? { opacity: 0, y: -14, scale: 0.85 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
      className={cx(
        'relative rounded-md border px-2 py-1.5 text-left text-xs leading-tight focus-visible:outline-2 focus-visible:outline-indigo-500',
        part.kind === 'payload' ? 'border-dashed bg-white' : s.soft,
        state === 'removing' ? 'border-red-400 bg-red-50' : state === 'changed' ? 'border-amber-400 bg-amber-50' : s.border,
        state === 'new' && cx('ring-2', s.ring),
        state === 'removing' && 'ring-2 ring-red-400',
        selected && 'outline outline-2 outline-offset-1 outline-slate-700',
      )}
    >
      <span className={cx('block font-semibold', state === 'removing' ? 'text-red-700' : s.text)}>{part.label}</span>
      <span className="block text-[11px] text-slate-500">
        L{part.layer} &middot; {part.bytes} B
      </span>
      {state === 'new' && <span className="mt-0.5 block text-[10px] font-bold uppercase text-emerald-700">{note ?? 'added'}</span>}
      {state === 'removing' && <span className="mt-0.5 block text-[10px] font-bold uppercase text-red-700">{note ?? 'inspect, then remove'}</span>}
      {state === 'changed' && <span className="mt-0.5 block text-[10px] font-bold uppercase text-amber-700">{note ?? 'rewritten'}</span>}
    </motion.button>
  )
}

function LevelBox({ level, stage, selected, onSelect, stateOf, tag, transport }: { level: FlowLevel; stage: FlowStage; transport: 'TCP' | 'UDP'; selected: PartId | null; onSelect: (id: PartId) => void; stateOf: (p: FlowPart) => PartState; tag?: (p: FlowPart) => string | undefined }) {
  const s = LAYER_STYLES[level.layer]
  const unit = unitName(level.unit, transport)
  return (
    <div className={cx('min-w-0 rounded-lg border-2 p-1.5', s.border, s.soft)}>
      <p className={cx('mb-1 px-0.5 text-[11px] font-bold uppercase tracking-wide', s.text)}>{unit}</p>
      <div className="flex flex-wrap items-stretch gap-1.5">
        {level.head.map((p) => (
          <PartButton key={`${stage.id}-${p.id}`} part={p} state={stateOf(p)} note={tag?.(p)} selected={selected === p.id} onSelect={() => onSelect(p.id)} />
        ))}
        {level.inner && (
          <div className="min-w-[10rem] flex-1">
            <LevelBox level={level.inner} stage={stage} selected={selected} onSelect={onSelect} stateOf={stateOf} tag={tag} transport={transport} />
          </div>
        )}
        {level.tail.map((p) => (
          <PartButton key={`${stage.id}-${p.id}`} part={p} state={stateOf(p)} note={tag?.(p)} selected={selected === p.id} onSelect={() => onSelect(p.id)} />
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ cable + bits */

function BitStrip({ stage }: { stage: FlowStage }) {
  const [all, setAll] = useState(false)
  const limit = all ? stage.bits.length : 192
  const flipped = useMemo(() => new Set(stage.flipped), [stage.flipped])
  const bytes: number[] = []
  for (let i = 0; i * 8 < Math.min(limit, stage.bits.length); i++) bytes.push(i)
  const ownerOf = (i: number) => stage.owners.find((o) => i * 8 >= o.from && i * 8 < o.to)?.part
  const legend = stage.owners.reduce<FlowPart[]>((a, o) => (a.some((p) => p.id === o.part.id) ? a : [...a, o.part]), [])
  return (
    <div>
      <p className="mb-1 text-xs text-slate-600">
        {stage.bits.length} bits ({stage.bits.length / 8} bytes), most significant bit first within each byte. Colours show which layer the bits belong to.
      </p>
      <div className="rounded-lg bg-slate-900 p-2 font-mono text-[11px] leading-5 break-all" role="img" aria-label={`The frame as ${stage.bits.length} bits`}>
        {bytes.map((i) => {
          const o = ownerOf(i)
          return (
            <span key={i} className={cx('mr-1 inline-block rounded px-0.5', o ? LAYER_STYLES[o.layer].soft : 'bg-slate-100', o ? LAYER_STYLES[o.layer].text : 'text-slate-700')}>
              {stage.bits
                .slice(i * 8, i * 8 + 8)
                .split('')
                .map((b, k) => (
                  <span key={k} className={flipped.has(i * 8 + k) ? 'rounded bg-red-600 px-px font-bold text-white' : undefined}>
                    {b}
                  </span>
                ))}
            </span>
          )
        })}
        {stage.bits.length > limit && <span className="text-slate-400">&hellip;</span>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        {legend.map((p) => (
          <span key={p.id} className={cx('rounded border px-1.5 py-0.5', LAYER_STYLES[p.layer].soft, LAYER_STYLES[p.layer].border, LAYER_STYLES[p.layer].text)}>
            {p.label}
          </span>
        ))}
        {stage.flipped.length > 0 && <span className="rounded bg-red-600 px-1.5 py-0.5 font-semibold text-white">changed on the cable</span>}
        {stage.bits.length > 192 && (
          <button type="button" className="ml-auto text-indigo-700 underline" onClick={() => setAll((a) => !a)}>
            {all ? 'Show fewer bits' : `Show all ${stage.bits.length} bits`}
          </button>
        )}
      </div>
    </div>
  )
}

function Cable({ stage, names, moveMs }: { stage: FlowStage | null; names: [string, string]; moveMs: number }) {
  const reduce = useReducedMotion()
  const pos = cablePosition(stage)
  const lost = stage?.status === 'dropped'
  const sample = stage?.bits ? stage.bits.slice(0, 16) : '1011001001101101'
  const nodes: Array<[string, number]> = [
    [names[0], 0],
    ['Switch', 0.3333],
    ['Router', 0.6667],
    [names[1], 1],
  ]
  return (
    <div className="px-3 pb-1 pt-2" aria-label={pos === null ? 'The cable is idle' : lost ? 'The bits are lost on the cable' : 'Bits travelling along the cable toward the receiver'} role="img">
      <div className="relative h-14">
        <div className="absolute left-0 right-0 top-6 h-1.5 rounded bg-slate-300" />
        {pos !== null && (
          <div className="absolute left-0 right-0 top-[18px] h-3 overflow-hidden" aria-hidden>
            <div className={cx('bit-stream whitespace-nowrap font-mono text-[10px] leading-3', lost ? 'text-red-400' : 'text-emerald-600')}>{(stage?.bits || sample).repeat(2).slice(0, 220)}</div>
          </div>
        )}
        {nodes.map(([n, at]) => (
          <div key={n} className="absolute top-3 -translate-x-1/2" style={{ left: `${at * 100}%`, ...(at === 0 ? { transform: 'translateX(0)' } : at === 1 ? { transform: 'translateX(-100%)' } : {}) }}>
            <div className={cx('h-7 whitespace-nowrap rounded border-2 bg-white px-1.5 text-center text-[10px] font-semibold leading-6', stage && (stage.device === 'switch' || stage.device === 'router' ? stage.label === n : false) ? 'border-sky-500 text-sky-700' : 'border-slate-400 text-slate-600')}>{n}</div>
          </div>
        ))}
        <AnimatePresence>
          {pos !== null && (
            <motion.div
              key="bits"
              className={cx('pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold shadow', lost ? 'border-red-500 bg-red-100 text-red-700' : 'border-emerald-500 bg-emerald-100 text-emerald-800')}
              initial={reduce ? false : { left: '0%', opacity: 0 }}
              animate={{ left: `${Math.min(Math.max(pos, 0.06), 0.94) * 100}%`, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : moveMs / 1000, ease: 'easeInOut' }}
            >
              {lost ? '✕ ' : ''}
              {sample.slice(0, 8)}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ stage panel */

function StagePanel({ model, stage, position, names, moveMs }: { model: FlowModel; stage: FlowStage; position: number; names: [string, string]; moveMs: number }) {
  const p = PHASE[stage.phase]
  const parts = flattenParts(stage.level)
  const [picked, setPicked] = useState<PartId | null>(null)
  const selectedId = picked && parts.some((x) => x.id === picked) ? picked : stage.active[0] && parts.some((x) => x.id === stage.active[0]) ? stage.active[0] : parts[0]?.id ?? null
  const selected = parts.find((x) => x.id === selectedId) ?? stage.removed.find((x) => x.id === selectedId) ?? null
  const before = model.stages[position - 1]
  const size = levelBytes(stage.level)
  const failed = stage.status === 'error' || stage.status === 'dropped'
  const step = stage.step!
  const nm = (u: string) => unitName(u as 'Segment', model.transport)
  const stateOf = (x: FlowPart): PartState => {
    if (stage.id === 't-router') return stage.active.includes(x.id) ? 'new' : stage.changed[x.id] ? 'changed' : 'normal'
    return !stage.active.includes(x.id) ? 'normal' : stage.phase === 'encapsulation' ? 'new' : stage.phase === 'decapsulation' ? 'removing' : 'normal'
  }
  const tagOf = (x: FlowPart): string | undefined => (stage.id === 't-router' ? (stage.active.includes(x.id) ? 'new for the next link' : stage.changed[x.id] ? `${stage.changed[x.id]!.join(', ')} rewritten` : undefined) : undefined)
  const marks: Record<string, FieldMark> = {}
  if (selected?.view) {
    for (const fl of selected.view.fields) {
      if (stage.id === 't-router') {
        if (stage.active.includes(selected.id)) marks[fl.name] = 'added'
        else if (stage.changed[selected.id]?.includes(fl.name)) marks[fl.name] = 'changed'
      } else if (stage.active.includes(selected.id) && stage.phase !== 'transit') marks[fl.name] = stage.phase === 'encapsulation' ? 'added' : 'removed'
    }
  }
  const who = stage.device === 'sender' ? names[0] : stage.device === 'receiver' ? names[1] : stage.label

  let transform: string | null = null
  if (stage.phase === 'encapsulation' && stage.unit !== 'Data' && stage.unit !== 'Bits' && before?.level) {
    const added = stage.active.map((id) => parts.find((x) => x.id === id)).filter((x): x is FlowPart => !!x)
    transform = `${nm(before.unit)} (${levelBytes(before.level)} B) + ${added.map((a) => a.label).join(' and ')} (${added.reduce((n, a) => n + a.bytes, 0)} B) → ${nm(stage.unit)} (${size} B)`
  } else if (stage.id === 's-bits') transform = `Frame (${size} B) → ${size * 8} bits on the cable`
  else if (stage.id === 'r-bits') transform = `${size * 8} bits received → Frame (${size} B)`
  else if (stage.phase === 'decapsulation' && stage.next) {
    const gone = parts.filter((x) => stage.active.includes(x.id))
    transform = `${nm(stage.unit)} (${size} B) − ${gone.map((g) => g.label).join(' and ')} (${gone.reduce((n, g) => n + g.bytes, 0)} B) → ${nm(stage.next)} (${size - gone.reduce((n, g) => n + g.bytes, 0)} B)`
  } else if (stage.id === 'r-data') transform = `Data (${size} B) delivered to the application`

  return (
    <div className="space-y-4" key={stage.id}>
      <div className={cx('rounded-lg px-4 py-3 text-white', p.bg)}>
        <p className="text-xs font-bold tracking-wider">
          {p.word} <span className="font-normal opacity-90">&middot; {who}</span>
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-2xl font-bold leading-none">{stage.id === 't-router' ? 'Router: new frame, same packet' : nm(stage.unit)}</h3>
          <span className="text-sm opacity-95">{layerLabel(stage.layers)}</span>
          {stage.unit === 'Bits' && <span className="text-xs opacity-90">(the physical layer carries bits, not a named unit)</span>}
        </div>
        <p className="mt-1 text-xs opacity-90">{p.blurb}</p>
      </div>

      <div aria-live="polite">
        <p className={cx('text-sm font-semibold', failed ? 'text-red-700' : 'text-slate-900')}>{step.operation}</p>
        {transform && <p className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">{transform}</p>}
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.explanation}</p>
        {stage.layers.length > 1 && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
            <strong>Simplified:</strong> layers 7, 6 and 5 are shown together as <em>Data</em> in this visualization. {stage.phase === 'encapsulation' ? 'In this simulation the Presentation and Session layers add no header of their own (UTF-8 encoding only), and real protocols rarely add three separate headers, so the application protocol text is all that is handed down.' : 'The Session and Presentation layers hand the data up unchanged, and the application reads the message.'}
          </p>
        )}
        {failed && (
          <p className="mt-2 flex gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {step.status === 'dropped' ? 'The data unit was lost here, so nothing after this point happens.' : 'The data unit was rejected here, so nothing after this point happens.'}
          </p>
        )}
      </div>

      <Cable stage={stage.phase === 'transit' || stage.id === 's-bits' || stage.id === 'r-bits' ? stage : null} names={names} moveMs={moveMs} />

      {stage.id === 's-data' && (
        <p className="rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-3 py-2 text-sm">
          <span className="text-xs font-semibold uppercase text-indigo-700">Original message</span>
          <br />
          <span className="font-mono text-indigo-900">{model.message}</span>
        </p>
      )}

      {stage.id === 't-router' && stage.incoming && (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">1. Frame that arrived (link-layer header and trailer removed by the router)</p>
            <LevelBox level={stage.incoming} stage={stage} transport={model.transport} selected={null} onSelect={() => undefined} stateOf={(x) => (x.id === 'link-head' || x.id === 'link-tail' || x.id === 'link-pad' ? 'removing' : 'normal')} tag={(x) => (x.id === 'link-head' || x.id === 'link-tail' || x.id === 'link-pad' ? 'removed' : undefined)} />
          </div>
          <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <strong>2. The IP packet is forwarded.</strong> Source and destination IP stay the same; the router looks up the route, lowers the TTL and recalculates the IP header checksum.
            {stage.changed.network && <> Changed: {stage.changed.network.join(', ')}.</>}
          </p>
        </div>
      )}

      {stage.level && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {stage.id === 't-router' ? '3. New frame for the next link' : stage.phase === 'decapsulation' ? `${nm(stage.unit)} as received` : `${nm(stage.unit)} structure`} <span className="font-normal normal-case text-slate-400">(click a block to inspect it)</span>
          </p>
          <LevelBox level={stage.level} stage={stage} transport={model.transport} selected={selectedId} onSelect={setPicked} stateOf={stateOf} tag={tagOf} />
        </div>
      )}

      {stage.phase === 'decapsulation' && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Removed so far</p>
          <div className="flex min-h-[2.25rem] flex-wrap gap-1.5">
            <AnimatePresence>
              {stage.removed.length === 0 && <span className="text-xs text-slate-400">Nothing yet: the receiver is still working on the signal.</span>}
              {stage.removed.map((r) => (
                <motion.button
                  key={r.id}
                  type="button"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  onClick={() => setPicked(r.id)}
                  className={cx('rounded-md border border-dashed px-2 py-1 text-xs line-through decoration-red-400', LAYER_STYLES[r.layer].border, LAYER_STYLES[r.layer].soft, LAYER_STYLES[r.layer].text)}
                >
                  {r.label} ({r.bytes} B)
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {stage.bits && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Bits {stage.phase === 'decapsulation' ? 'received' : 'on the cable'}</p>
          <BitStrip stage={stage} />
        </div>
      )}

      {parts.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Addresses and identifiers in this unit</p>
            <dl className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
              {parts.map((x) => (
                <div key={x.id} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className={cx('font-semibold', LAYER_STYLES[x.layer].text)}>{x.label}</dt>
                  <dd className="font-mono text-slate-700">{x.facts.join(' · ')}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            {selected?.view ? (
              <>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {selected.view.title} <span className="font-normal normal-case text-slate-400">({selected.bytes} bytes)</span>
                </p>
                <FieldTable fields={selected.view.fields} marks={marks} />
              </>
            ) : (
              <p className="text-xs text-slate-500">{selected ? selected.facts.join(' ') : 'Pick a block to see its fields.'}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------- root */

/**
 * Data → Segment → Packet → Frame → Bits at the sender, then Bits → Frame → Packet → Segment → Data at the receiver.
 * It is a pure view of the simulation result and the playback index: stepping, pausing and resetting here are the
 * same operations the rest of the app uses, so everything stays in sync with the journey, the router and any fault.
 */
export function EncapsulationFlow({ result, controls, moveMs = 900, className }: { result: SimulationResult; controls: FlowControls; moveMs?: number; className?: string }) {
  const model = useMemo(() => buildFlow(result), [result])
  if (model.stages.length === 0) return null
  const hit = stageAt(model, controls.index)
  const names: [string, string] = [result.config.senderName.trim() || 'Sender', result.config.receiverName.trim() || 'Receiver']
  const current = hit?.stage ?? null
  const unmatched = controls.index >= 0 && !hit ? result.steps[controls.index] : null
  return (
    <Card className={className}>
      <CardHeader title="Encapsulation and decapsulation" subtitle="Watch the message become a Segment or Datagram, Packet, Frame and Bits, cross the cable, and be unwrapped back into Data. Steps are the ones the simulator is playing." />
      <div className="space-y-4 p-4 sm:p-5">
        <ControlBar c={controls} />
        <Timeline model={model} position={hit?.position ?? -1} />
        {current ? (
          <StagePanel model={model} stage={current} position={hit!.position} names={names} moveMs={moveMs} />
        ) : unmatched ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <Badge tone="amber">No data unit change</Badge>
            <p className="mt-1 font-semibold">{unmatched.title}</p>
            <p className="text-slate-600">{unmatched.operation}</p>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-medium text-slate-800">Ready.</p>
            <p className="mt-1">
              Press <strong>Play</strong> or <strong>Step forward</strong>. The message <span className="font-mono text-slate-900">&ldquo;{model.message}&rdquo;</span> will be wrapped into a {unitName('Segment', model.transport)}, a Packet and a Frame, sent as Bits, and unwrapped again at {names[1]}.
            </p>
          </div>
        )}
        {controls.status === 'finished' && current && (
          <p className={cx('rounded-lg px-3 py-2 text-sm font-medium', result.failure ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800')} role="status">
            {result.failure ? `The run ended early: ${result.failure.symptom}` : `Finished: ${names[1]} recovered the original message.`}
          </p>
        )}
      </div>
    </Card>
  )
}
