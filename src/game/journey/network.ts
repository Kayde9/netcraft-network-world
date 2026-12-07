import { ipToString, networkCidr, parseIPv4, sameSubnet24 } from '../../simulation/addressing'
import { runSimulation } from '../../simulation/steps'
import type { DeviceId, FailureInfo, LinkId, LinkState, SimulationConfig, SimulationResult, SimulationStep } from '../../simulation/types'

/**
 * The state of the teaching network: which cables are plugged in, and what the network really looks like where
 * that differs from what the sender typed. Everything the player can repair lives here, and everything is
 * deterministic. The packet engine does the rest.
 */
export interface NetworkEnv {
  cables: Partial<Record<LinkId, 'unplugged'>>
  /** A damaged cable that drops the first frame it carries. */
  lossyLink: LinkId | null
  /** The address the receiver really owns. Undefined means "whatever was typed". */
  receiverIp?: string
  /** The port the receiver really listens on. Undefined means "whatever was typed". */
  listeningPort?: number
  /** The router's address on the sender's network. Undefined means "consistent with the sender". */
  routerLanIp?: string
}

export const HEALTHY_ENV: NetworkEnv = { cables: {}, lossyLink: null }

export type ProblemKind = 'cable' | 'ip' | 'subnet' | 'port' | 'loss'

/** What went wrong, in terms the player can act on. Present whenever a transmission fails. */
export interface Diagnosis {
  kind: ProblemKind
  device: DeviceId
  stepIndex: number
  failurePoint: string
  affectedLayer: string
  symptom: string
  troubleshooting: string[]
}

export interface NetworkResult {
  result: SimulationResult
  diagnosis: Diagnosis | null
}

const KIND_OF_FAULT: Partial<Record<FailureInfo['faultId'], ProblemKind>> = { 'wrong-destination-ip': 'ip', 'closed-port': 'port', 'packet-loss': 'loss' }

function fromEngine(f: FailureInfo): Diagnosis | null {
  const kind = KIND_OF_FAULT[f.faultId]
  if (!kind || f.device === 'configuration') return null
  return { kind, device: f.device, stepIndex: f.stepIndex ?? 0, failurePoint: f.failurePoint, affectedLayer: f.affectedLayer, symptom: f.symptom, troubleshooting: f.troubleshooting }
}

const linksFor = (a: LinkState, b: LinkState, c: LinkState) => ({ 'sender-switch': a, 'switch-router': b, 'router-receiver': c }) as Record<LinkId, LinkState>

/** The three ways a cable can be down, with the step where the frame gets stuck. */
const CABLE_STOP: Record<LinkId, { stepIndex: number; device: DeviceId; port: string; where: string; links: Record<LinkId, LinkState> }> = {
  'sender-switch': { stepIndex: 6, device: 'sender', port: 'the network card', where: 'Sender, network card', links: linksFor('lost', 'idle', 'idle') },
  'switch-router': { stepIndex: 7, device: 'switch', port: 'switch port 2', where: 'Switch, port 2 (to the router)', links: linksFor('ok', 'lost', 'idle') },
  'router-receiver': { stepIndex: 8, device: 'router', port: 'router interface eth1', where: 'Router, interface eth1 (to the receiver)', links: linksFor('ok', 'ok', 'lost') },
}

function truncate(base: SimulationResult, index: number, patch: Partial<SimulationStep>, failure: FailureInfo): SimulationResult {
  const steps = base.steps.slice(0, index + 1)
  steps[index] = { ...steps[index], ...patch }
  return { ...base, steps, failure }
}

const customFailure = (id: FailureInfo['faultId'], stepIndex: number, device: DeviceId, d: Diagnosis): FailureInfo => ({
  faultId: id,
  stepIndex,
  device,
  failurePoint: d.failurePoint,
  affectedLayer: d.affectedLayer,
  symptom: d.symptom,
  troubleshooting: d.troubleshooting,
})

/**
 * Runs the packet engine for this configuration inside this network. The first thing on the path that is
 * broken decides where the journey stops; the engine supplies every step before that point.
 */
export function simulateNetwork(config: SimulationConfig, env: NetworkEnv = HEALTHY_ENV): NetworkResult {
  const lossy = env.lossyLink === 'router-receiver'
  const base = runSimulation(config, lossy ? 'packet-loss' : undefined, { receiverIp: env.receiverIp, listeningPort: env.listeningPort })
  if (base.steps.length === 0) return { result: base, diagnosis: null }

  const src = parseIPv4(config.srcIp)
  const candidates: Array<{ index: number; build: () => { result: SimulationResult; diagnosis: Diagnosis } }> = []

  // 1. The sender cannot reach its own default gateway because it is configured on a different subnet.
  const gw = env.routerLanIp ? parseIPv4(env.routerLanIp) : null
  if (src && gw && !sameSubnet24(src, gw)) {
    const srcNet = networkCidr(src)
    const gwText = ipToString(gw)
    candidates.push({
      index: 4,
      build: () => {
        const diagnosis: Diagnosis = {
          kind: 'subnet',
          device: 'sender',
          stepIndex: 4,
          failurePoint: `Sender, network layer: the default gateway ${gwText} is not on ${srcNet}`,
          affectedLayer: 'Network (Layer 3): addressing and subnet configuration',
          symptom: `The sender reports "Network is unreachable". No frame is ever built, so the switch and router see nothing and the link lights stay quiet.`,
          troubleshooting: [
            `Compare the sender address (${config.srcIp}) with the router's interface on its network: the router is ${gwText}, which belongs to ${networkCidr(gw)}.`,
            'Hosts reach a gateway only if it is inside their own subnet. Give the sender an address on the same network as the router.',
            'Check the router panel for its interface addresses, then correct the sender IP address and send again.',
          ],
        }
        const step = base.steps[4]
        const result = truncate(
          base,
          4,
          {
            status: 'error',
            operation: 'Route lookup failed: the gateway is not on the sender\'s subnet',
            explanation: `${config.dstIp} is on another network, so the packet must go to the default gateway. The gateway ${gwText} is not inside ${srcNet}, so the sender has no way to reach it and the packet is never sent.`,
            details: [
              `Sender address ${config.srcIp}/24 is on ${srcNet}.`,
              `${config.dstIp} is off-link, so the next hop must be the default gateway ${gwText}.`,
              `${gwText} is not inside ${srcNet}: the host cannot even ask for its MAC address (no ARP is sent).`,
              'Result: "Network is unreachable". Nothing is transmitted.',
            ],
            links: linksFor('idle', 'idle', 'idle'),
            header: step.header,
          },
          customFailure('invalid-config', 4, 'sender', diagnosis),
        )
        return { result, diagnosis }
      },
    })
  }

  // 2. Unplugged cables, in the order the frame meets them.
  for (const id of ['sender-switch', 'switch-router', 'router-receiver'] as LinkId[]) {
    if (env.cables[id] !== 'unplugged') continue
    const stop = CABLE_STOP[id]
    candidates.push({
      index: stop.stepIndex,
      build: () => {
        const diagnosis: Diagnosis = {
          kind: 'cable',
          device: stop.device,
          stepIndex: stop.stepIndex,
          failurePoint: `${stop.where}: link down, the cable is unplugged`,
          affectedLayer: 'Physical (Layer 1)',
          symptom: 'The message never arrives and nothing reports an error to the sender: it simply times out. The link light at the cable end is red and the port counters show "link down".',
          troubleshooting: [
            `Look at the link lights on ${stop.port}: a dark or red light means there is no carrier.`,
            'Follow the cable between the two devices and look for a loose or missing plug. Reseat or replace it.',
            'Work from the bottom of the stack: no frame can be sent while Layer 1 is down, however correct the addresses are.',
          ],
        }
        const result = truncate(
          base,
          stop.stepIndex,
          {
            status: 'dropped',
            operation: `Cannot transmit: ${stop.port} has no link`,
            explanation: `The cable at ${stop.port} is unplugged, so there is no carrier signal. The frame is ready, but nothing can carry it to the next device.`,
            details: [`${stop.where}: link is down (no carrier detected).`, 'Higher layers cannot detect this directly: from the sender, the symptom is just silence.', 'Fix: plug the cable back in.'],
            links: stop.links,
          },
          customFailure('packet-loss', stop.stepIndex, stop.device, diagnosis),
        )
        return { result, diagnosis }
      },
    })
  }

  // The earliest problem on the path wins. The engine's own failure (wrong IP, closed port, loss) is a candidate too.
  const engineIndex = base.failure ? (base.failure.stepIndex ?? Infinity) : Infinity
  const first = candidates.sort((x, y) => x.index - y.index)[0]
  if (first && first.index <= engineIndex) return first.build()
  return { result: base, diagnosis: base.failure ? fromEngine(base.failure) : null }
}
