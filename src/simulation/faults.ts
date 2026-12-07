import { ipToString, neighbourHost, parseIPv4 } from './addressing'
import { parsePort } from './validation'
import type { FaultId, FaultScenario, SimulationConfig } from './types'

export const FAULT_SCENARIOS: FaultScenario[] = [
  {
    id: 'wrong-destination-ip',
    title: 'Incorrect destination IP',
    summary: 'The sender addresses a host that does not exist on the destination network.',
    rule: 'Destination IP is replaced by the next host address on the same /24 (last octet + 1, wrapping from 254 to 2). The router forwards it, but no device owns that address, so ARP gets no reply.',
  },
  {
    id: 'closed-port',
    title: 'Closed destination port',
    summary: 'The packet reaches the right host, but no application is listening on the port.',
    rule: 'The receiver listens only on the configured destination port. The sender targets the next port number (port + 1, or port - 1 for 65535), which has no listening socket.',
  },
  {
    id: 'packet-loss',
    title: 'Simulated packet loss',
    summary: 'A frame disappears on a link and never reaches the receiver.',
    rule: 'The first transmission on the Router to Receiver link is always dropped. Nothing downstream of that link happens.',
  },
  {
    id: 'corrupted-frame',
    title: 'Corrupted Ethernet frame',
    summary: 'A bit flips in transit, so the frame check sequence no longer matches.',
    rule: 'Bit 0 of the last byte of the IP packet is flipped on the Router to Receiver link. The receiver recomputes CRC-32 and compares it with the FCS.',
  },
  {
    id: 'invalid-config',
    title: 'Invalid input configuration',
    summary: 'The simulation is configured with values the protocols do not allow.',
    rule: 'Destination IP gets an octet of 256, source port is set to 70000 and (for HTTP) the transport is switched to UDP. The real validator then rejects the configuration.',
  },
]

export const FAULT_BY_ID = Object.fromEntries(FAULT_SCENARIOS.map((f) => [f.id, f])) as Record<FaultId, FaultScenario>

export interface AppliedFault {
  config: SimulationConfig
  overrides: string[]
  /** Address the receiver really owns (differs from config.dstIp only for the wrong-IP scenario). */
  actualReceiverIp: string
  /** Port the receiver really listens on. */
  listeningPort: number
}

/** What the network really looks like, when that differs from what the sender typed. */
export interface Environment {
  /** The address the receiver really owns. */
  receiverIp?: string
  /** The port the receiver really listens on. */
  listeningPort?: number
}

/** Returns the effective configuration for a scenario. Pure and deterministic. */
export function applyFault(config: SimulationConfig, fault?: FaultId, env: Environment = {}): AppliedFault {
  const base: AppliedFault = {
    config,
    overrides: [],
    actualReceiverIp: env.receiverIp ?? config.dstIp,
    listeningPort: env.listeningPort ?? parsePort(config.dstPort) ?? 0,
  }
  switch (fault) {
    case 'wrong-destination-ip': {
      const ip = parseIPv4(config.dstIp)
      if (!ip) return base
      const wrong = ipToString(neighbourHost(ip))
      return { ...base, config: { ...config, dstIp: wrong }, overrides: [`Destination IP ${config.dstIp} becomes ${wrong} (receiver still owns ${config.dstIp})`] }
    }
    case 'closed-port': {
      const port = parsePort(config.dstPort)
      if (port === null) return base
      const closed = port === 65535 ? 65534 : port + 1
      return { ...base, config: { ...config, dstPort: String(closed) }, overrides: [`Destination port ${port} becomes ${closed} (receiver listens on ${port})`] }
    }
    case 'invalid-config': {
      const ip = parseIPv4(config.dstIp)
      const bad = ip ? `${ip[0]}.${ip[1]}.${ip[2]}.256` : '10.0.0.256'
      const next: SimulationConfig = { ...config, dstIp: bad, srcPort: '70000' }
      const overrides = [`Destination IP becomes ${bad}`, 'Source port becomes 70000']
      if (config.appProtocol === 'HTTP') {
        next.transport = 'UDP'
        overrides.push('Transport becomes UDP (HTTP requires TCP)')
      }
      return { ...base, config: next, overrides }
    }
    case 'packet-loss':
      return { ...base, overrides: ['Frame is dropped on the Router to Receiver link (first transmission)'] }
    case 'corrupted-frame':
      return { ...base, overrides: ['One bit is flipped in the frame on the Router to Receiver link'] }
    default:
      return base
  }
}
