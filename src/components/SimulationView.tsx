import { useMemo } from 'react'
import { buildAddressing, parseIPv4 } from '../simulation/addressing'
import type { SimulationResult } from '../simulation/types'
import { SPEED_MS, type Speed } from '../hooks/usePlayback'
import { EncapsulationFlow, type FlowControls } from './EncapsulationFlow'
import { StackView } from './StackView'
import { StepPanel } from './StepPanel'
import { Topology } from './Topology'
import { Card, CardHeader } from './ui/ui'

/** Presentational view: everything shown here is derived from `result` and `index` only. */
export function SimulationView({ result, index, speed, controls }: { result: SimulationResult; index: number; speed: Speed; controls?: FlowControls }) {
  const { steps, config } = result
  const step = index >= 0 ? steps[index] ?? null : null
  const addressing = useMemo(() => {
    const s = parseIPv4(config.srcIp)
    const d = parseIPv4(config.dstIp)
    return steps.length > 0 && s && d ? buildAddressing(s, d) : null
  }, [config.srcIp, config.dstIp, steps.length])

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Simulated network topology" subtitle="Sender PC, switch, router and receiver PC. The marker moves with the current step." />
        <div className="p-4">
          <Topology step={step} config={config} addressing={addressing} moveMs={Math.round(SPEED_MS[speed] * 0.6)} />
        </div>
      </Card>

      {controls && <EncapsulationFlow result={result} controls={controls} moveMs={Math.round(SPEED_MS[speed] * 0.6)} />}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 xl:content-start">
          <StackView title={config.senderName.trim() || 'Sender'} side="sender" steps={steps} index={index} />
          <StackView title={config.receiverName.trim() || 'Receiver'} side="receiver" steps={steps} index={index} />
        </div>
        <StepPanel step={step} total={steps.length} />
      </div>
    </div>
  )
}
