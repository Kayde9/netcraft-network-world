import { AlertOctagon, Layers, MapPin, Stethoscope, Wrench } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PlaybackControls } from '../components/PlaybackControls'
import { SimulationView } from '../components/SimulationView'
import { Badge, Button, Callout, Card, CardHeader, PageHeader, cx } from '../components/ui/ui'
import type { PageId } from '../components/layout/Sidebar'
import { usePlayback, type Speed } from '../hooks/usePlayback'
import { FAULT_BY_ID, FAULT_SCENARIOS } from '../simulation/faults'
import { runSimulation } from '../simulation/steps'
import type { FaultId, SimulationConfig } from '../simulation/types'

interface Props {
  config: SimulationConfig
  onNavigate: (p: PageId) => void
  onPacketStarted: () => void
}

function Diagnosis({ result, reached }: { result: ReturnType<typeof runSimulation>; reached: boolean }) {
  const f = result.failure!
  const rows = [
    { icon: MapPin, label: 'Failure point', text: f.failurePoint },
    { icon: Layers, label: 'Affected layer', text: f.affectedLayer },
    { icon: AlertOctagon, label: 'Expected symptom', text: f.symptom },
  ]
  return (
    <Card className={cx(reached && 'border-red-300 ring-2 ring-red-100')}>
      <CardHeader
        title="Diagnosis"
        subtitle="Deterministic result of this scenario for the current configuration"
        action={reached ? <Badge tone="red">Failure reached in the simulation</Badge> : <Badge tone="slate">Step through to reach the failure</Badge>}
      />
      <div className="grid gap-4 p-5 lg:grid-cols-2">
        <dl className="space-y-3">
          {rows.map(({ icon: Icon, label, text }) => (
            <div key={label} className="flex gap-3">
              <span className="mt-0.5 rounded-md bg-red-50 p-1.5 text-red-600">
                <Icon size={16} aria-hidden />
              </span>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="text-sm leading-relaxed text-slate-800">{text}</dd>
              </div>
            </div>
          ))}
        </dl>
        <div className="rounded-lg bg-emerald-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <Stethoscope size={16} aria-hidden /> Troubleshooting
          </p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-emerald-900">
            {f.troubleshooting.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  )
}

export function FaultSimulator({ config, onNavigate, onPacketStarted }: Props) {
  const [faultId, setFaultId] = useState<FaultId>('wrong-destination-ip')
  const [speed, setSpeed] = useState<Speed>('normal')
  const fault = FAULT_BY_ID[faultId]
  const result = useMemo(() => runSimulation(config, faultId), [config, faultId])
  const baseErrors = result.issues.filter((i) => i.severity === 'error')
  const blocked = result.steps.length === 0
  // A configuration rejected by validation never produces a packet, so it is not counted as one.
  const pb = usePlayback({ stepCount: result.steps.length, speed, onStart: faultId === 'invalid-config' ? undefined : onPacketStarted })
  const reached = pb.index >= 0 && result.failure?.stepIndex != null && pb.index >= result.failure.stepIndex

  const choose = (id: FaultId) => {
    pb.reset()
    setFaultId(id)
  }

  return (
    <div className="animate-fade-up space-y-5">
      <PageHeader
        title="Fault Simulator"
        description="Pick a failure scenario and replay it through the same protocol stack. Each scenario follows a fixed rule, so the same configuration always fails in the same place."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" role="radiogroup" aria-label="Fault scenario">
        {FAULT_SCENARIOS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="radio"
            aria-checked={faultId === f.id}
            onClick={() => choose(f.id)}
            className={cx(
              'rounded-xl border p-4 text-left transition-all',
              faultId === f.id ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200' : 'border-slate-200 bg-white hover:border-indigo-300',
            )}
          >
            <p className="text-sm font-semibold text-slate-900">{f.title}</p>
            <p className="mt-1 text-xs leading-snug text-slate-600">{f.summary}</p>
          </button>
        ))}
      </div>

      <Card>
        <CardHeader title={`Rule: ${fault.title}`} subtitle="How this scenario is applied to your configuration" />
        <div className="space-y-2 p-5 text-sm leading-relaxed text-slate-700">
          <p>{fault.rule}</p>
          {result.overrides.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-slate-600">
              {result.overrides.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-slate-500">
            Base configuration: {config.appProtocol}/{config.transport}, {config.srcIp}:{config.srcPort} to {config.dstIp}:{config.dstPort}.{' '}
            <button type="button" onClick={() => onNavigate('simulator')} className="font-medium text-indigo-600 underline underline-offset-2">
              Change it in the simulator
            </button>
          </p>
        </div>
      </Card>

      {blocked ? (
        <Callout tone="red" title="The base configuration must be valid for this scenario">
          <ul className="mt-1 list-disc pl-5">
            {baseErrors.map((e, i) => (
              <li key={i}>{e.message}</li>
            ))}
          </ul>
          <Button size="sm" className="mt-3" onClick={() => onNavigate('simulator')}>
            Fix it in the simulator
          </Button>
        </Callout>
      ) : (
        <>
          <Diagnosis result={result} reached={reached} />
          <PlaybackControls
            status={pb.status}
            index={pb.index}
            stepCount={result.steps.length}
            speed={speed}
            canStart
            onSpeed={setSpeed}
            onStart={pb.start}
            onPause={pb.pause}
            onResume={pb.resume}
            onNext={pb.next}
            onPrev={pb.prev}
            onReset={pb.reset}
          />
          {faultId === 'invalid-config' && (
            <Callout tone="blue" title="What the validator found">
              <span className="inline-flex items-center gap-1.5">
                <Wrench size={14} aria-hidden /> {baseErrors.length} configuration error(s). See the step panel for each rejected field.
              </span>
            </Callout>
          )}
          <SimulationView result={result} index={pb.index} speed={speed} controls={{ status: pb.status, index: pb.index, canStart: true, onStart: pb.start, onPause: pb.pause, onResume: pb.resume, onNext: pb.next, onPrev: pb.prev, onReset: pb.reset }} />
        </>
      )}
    </div>
  )
}
