import { useMemo, useState } from 'react'
import { ConfigForm } from '../components/ConfigForm'
import { PlaybackControls } from '../components/PlaybackControls'
import { SimulationView } from '../components/SimulationView'
import { Callout, Card, CardHeader, PageHeader } from '../components/ui/ui'
import { usePlayback, type Speed } from '../hooks/usePlayback'
import { runSimulation } from '../simulation/steps'
import { hasErrors } from '../simulation/validation'
import type { SimulationConfig } from '../simulation/types'

interface Props {
  config: SimulationConfig
  onConfigChange: (c: SimulationConfig) => void
  onPacketStarted: () => void
  onSimulationCompleted: () => void
}

export function Simulator({ config, onConfigChange, onPacketStarted, onSimulationCompleted }: Props) {
  const [speed, setSpeed] = useState<Speed>('normal')
  const result = useMemo(() => runSimulation(config), [config])
  const blocked = hasErrors(result.issues)
  const pb = usePlayback({ stepCount: result.steps.length, speed, onStart: onPacketStarted, onFinish: onSimulationCompleted })
  const running = pb.index >= 0

  return (
    <div className="animate-fade-up space-y-5">
      <PageHeader
        title="Data Flow Simulator"
        description="Configure a message, then follow it down the sender's protocol stack, across a switch and a router, and back up the receiver's stack. All values are computed deterministically from your configuration."
      />

      <Card>
        <CardHeader title="Configuration" subtitle="Inputs are validated as you type. Start is enabled when there are no errors." />
        <div className="p-5">
          <ConfigForm config={config} issues={result.issues} disabled={running} onChange={onConfigChange} />
        </div>
      </Card>

      {blocked && (
        <Callout tone="red" title="Fix the highlighted fields to run the simulation">
          {result.issues.filter((i) => i.severity === 'error').length} error(s) found. No packet is built until the configuration is valid.
        </Callout>
      )}

      <PlaybackControls
        status={pb.status}
        index={pb.index}
        stepCount={result.steps.length}
        speed={speed}
        canStart={!blocked}
        onSpeed={setSpeed}
        onStart={pb.start}
        onPause={pb.pause}
        onResume={pb.resume}
        onNext={pb.next}
        onPrev={pb.prev}
        onReset={pb.reset}
      />

      {!blocked && <SimulationView result={result} index={pb.index} speed={speed} controls={{ status: pb.status, index: pb.index, canStart: true, onStart: pb.start, onPause: pb.pause, onResume: pb.resume, onNext: pb.next, onPrev: pb.prev, onReset: pb.reset }} />}
    </div>
  )
}
