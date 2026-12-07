import type { DeviceId, LayerNumber, SimulationStep } from '../../simulation/types'
import { JOURNEY_DEVICES } from '../world/journeyLayout'

export interface BlockTarget {
  label: string
  layer: LayerNumber
  bytes: number
  kind: 'header' | 'payload' | 'trailer'
}

export interface PacketTarget {
  /** Index into JOURNEY_DEVICES the packet should be above. */
  deviceIndex: number
  /** Header and payload blocks the packet should be showing, outermost first. */
  blocks: BlockTarget[]
  failed: boolean
}

const indexOf = (d: DeviceId): number => Math.max(0, JOURNEY_DEVICES.findIndex((x) => x.id === d))

/**
 * The 3D packet is a pure function of the current simulation step: the scene just eases toward this target,
 * so pausing, stepping back, resetting and replaying always land on the same picture.
 */
export function packetTarget(step: SimulationStep | null): PacketTarget {
  if (!step) return { deviceIndex: 0, blocks: [], failed: false }
  return {
    deviceIndex: indexOf(step.device),
    blocks: step.parts.map((p) => ({ label: p.label, layer: p.layer, bytes: p.bytes, kind: p.kind })),
    failed: step.status !== 'ok',
  }
}
