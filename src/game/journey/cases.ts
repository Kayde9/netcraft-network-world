import type { SimulationConfig } from '../../simulation/types'
import { DEFAULT_JOURNEY_CONFIG } from './computers'
import type { NetworkEnv, ProblemKind } from './network'

export type CaseId = 'fix-cable' | 'fix-ip' | 'fix-subnet' | 'fix-port' | 'fix-loss'

export interface TroubleshootCase {
  id: CaseId
  title: string
  kind: ProblemKind
  /** What the player is told before investigating. Deliberately describes the symptom, not the cause. */
  briefing: string
  /** The first hint nudges where to look; later ones are more specific. */
  hints: string[]
  /** The repair that solves it, described for the player once solved. */
  solution: string
  initial: { config: SimulationConfig; env: NetworkEnv }
}

/** The "true" state of the teaching network: a receiver at 10.0.0.5 listening on port 5000, a router at 192.168.1.1. */
export const CASE_BASE_ENV: NetworkEnv = { cables: {}, lossyLink: null, receiverIp: '10.0.0.5', listeningPort: 5000, routerLanIp: '192.168.1.1' }

const env = (patch: Partial<NetworkEnv>): NetworkEnv => ({ ...CASE_BASE_ENV, ...patch })

export const CASES: TroubleshootCase[] = [
  {
    id: 'fix-cable',
    title: 'The Silent Link',
    kind: 'cable',
    briefing: 'Alice sends a message to Bob and nothing happens: no reply and no error. Find out why and get the message through.',
    hints: ['Silence with no error often points to the bottom layer.', 'Walk along the route and look at the cables and the lights at their ends.', 'Open the switch and the router and check the state of their ports.'],
    solution: 'The cable between the switch and the router was unplugged. Plugging it back in restores Layer 1, and everything above it works again.',
    initial: { config: DEFAULT_JOURNEY_CONFIG, env: env({ cables: { 'switch-router': 'unplugged' } }) },
  },
  {
    id: 'fix-ip',
    title: 'Wrong Door',
    kind: 'ip',
    briefing: 'Alice sends a message to Bob, but it never arrives. The router seems to try, then gives up. Find the mistake.',
    hints: ['Follow the packet: which device is the last to handle it successfully?', 'Open Bob\'s computer and read his real address, then compare it with what Alice is sending to.', 'Open the router and look at its destination lookup and ARP table.'],
    solution: 'Alice was sending to 10.0.0.6, but Bob\'s computer is 10.0.0.5. Nobody answered the router\'s ARP request for 10.0.0.6. Correcting the destination address fixes it.',
    initial: { config: { ...DEFAULT_JOURNEY_CONFIG, dstIp: '10.0.0.6' }, env: env({}) },
  },
  {
    id: 'fix-subnet',
    title: 'Lost on the Wrong Street',
    kind: 'subnet',
    briefing: 'Alice\'s computer refuses to send anything to Bob and reports an unreachable network. The cables are fine.',
    hints: ['The message stops at Alice\'s own computer, before it reaches the switch.', 'Compare Alice\'s address with the router\'s address on her side of the network.', 'Hosts can only reach a gateway inside their own subnet.'],
    solution: 'Alice was configured as 192.168.2.10, but the router\'s interface on her network is 192.168.1.1 (subnet 192.168.1.0/24). Moving Alice into that subnet, for example 192.168.1.10, lets her reach the gateway.',
    initial: { config: { ...DEFAULT_JOURNEY_CONFIG, srcIp: '192.168.2.10' }, env: env({}) },
  },
  {
    id: 'fix-port',
    title: 'Nobody Home',
    kind: 'port',
    briefing: 'The message reaches Bob\'s computer, but Bob\'s computer refuses it. Alice is told the connection was refused.',
    hints: ['A refusal (not silence) means the host is reachable but something at the top is wrong.', 'Open Bob\'s computer and read which port his program is listening on.', 'Compare it with the destination port Alice is using.'],
    solution: 'Alice was sending to port 8080, but Bob\'s program listens on port 5000. With nothing listening on 8080, the receiving host refuses the TCP connection. Using port 5000 delivers the message.',
    initial: { config: { ...DEFAULT_JOURNEY_CONFIG, dstPort: '8080' }, env: env({}) },
  },
  {
    id: 'fix-loss',
    title: 'The Leaky Cable',
    kind: 'loss',
    briefing: 'Alice\'s message disappears on the last leg and Bob never sees it. The first cables seem fine.',
    hints: ['Everything works until the final link. Look at the last cable and the router\'s port statistics.', 'Open the router and read the error counters for interface eth1.', 'A damaged cable can lose frames without being unplugged.'],
    solution: 'The cable between the router and Bob was damaged and dropped the frame. Replacing it fixes the link.',
    initial: { config: DEFAULT_JOURNEY_CONFIG, env: env({ lossyLink: 'router-receiver' }) },
  },
]

export const CASE_BY_ID = Object.fromEntries(CASES.map((c) => [c.id, c])) as Record<CaseId, TroubleshootCase>

/** The repair that solves each case. Used by tests and by evidence checks; the player finds it by investigating. */
export const CASE_FIX: Record<CaseId, (s: { config: SimulationConfig; env: NetworkEnv }) => { config: SimulationConfig; env: NetworkEnv }> = {
  'fix-cable': ({ config, env }) => ({ config, env: { ...env, cables: {} } }),
  'fix-ip': ({ config, env }) => ({ config: { ...config, dstIp: env.receiverIp ?? config.dstIp }, env }),
  'fix-subnet': ({ config, env }) => ({ config: { ...config, srcIp: DEFAULT_JOURNEY_CONFIG.srcIp }, env }),
  'fix-port': ({ config, env }) => ({ config: { ...config, dstPort: String(env.listeningPort ?? config.dstPort) }, env }),
  'fix-loss': ({ config, env }) => ({ config, env: { ...env, lossyLink: null } }),
}

/** What the player did in a troubleshooting case: the final setup that delivered, and proof that it first failed. */
export interface CaseEvidence {
  caseId: CaseId
  config: SimulationConfig
  env: NetworkEnv
  reachedStep: number
  /** The problem was actually seen: a transmission failed in the broken network before the repair. */
  failureSeen: boolean
}

/** True if the setup differs from the one the case started with, i.e. something was really repaired. */
export function wasRepaired(c: TroubleshootCase, config: SimulationConfig, e: NetworkEnv): boolean {
  return JSON.stringify([config, e]) !== JSON.stringify([c.initial.config, c.initial.env])
}
