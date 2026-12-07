import { formatMac, gatewayFor, ipToString, networkCidr, parseIPv4, simulatedMac } from '../../simulation/addressing'
import type { LinkId, SimulationConfig, SimulationStep } from '../../simulation/types'
import { parsePort } from '../../simulation/validation'
import type { NetworkEnv } from './network'
import type { ReceivedMessage, RunSummary } from './journeyStore'

/**
 * Read-only facts about each device, derived from the configuration, the network environment and how far the
 * journey has got. The device panels only format these, and they come from the same data as the packet engine.
 */

const macOf = (kind: 'host' | 'router', ip: number[] | null): string | null => (ip ? formatMac(simulatedMac(kind, ip)) : null)

/** The address the receiver really owns, which may differ from what the sender typed. */
export function realReceiverIp(config: SimulationConfig, env: NetworkEnv): string {
  return env.receiverIp ?? config.dstIp
}
export function realListeningPort(config: SimulationConfig, env: NetworkEnv): number | null {
  return env.listeningPort ?? parsePort(config.dstPort)
}

export type LinkLabel = 'up' | 'down'
const linkState = (env: NetworkEnv, id: LinkId): LinkLabel => (env.cables[id] === 'unplugged' ? 'down' : 'up')

/* --------------------------------- computers --------------------------------- */

export interface SenderFacts {
  hostname: string
  ip: string
  mac: string | null
  gateway: string | null
  gatewayReachable: boolean | null
  status: string
}

function statusText(run: RunSummary | null, index: number, total: number): string {
  if (!run) return 'Ready to send'
  if (run.status === 'sending') return `Sending: step ${index + 1} of ${total}`
  if (run.status === 'delivered') return 'Delivered'
  return `Failed${run.summary ? `: ${run.summary}` : ''}`
}

export function senderFacts(config: SimulationConfig, env: NetworkEnv, run: RunSummary | null, index: number, total: number): SenderFacts {
  const ip = parseIPv4(config.srcIp)
  const gw = env.routerLanIp ? parseIPv4(env.routerLanIp) : ip ? gatewayFor(ip) : null
  return {
    hostname: config.senderName,
    ip: config.srcIp,
    mac: macOf('host', ip),
    gateway: gw ? ipToString(gw) : null,
    gatewayReachable: ip && gw ? networkCidr(ip) === networkCidr(gw) : null,
    status: statusText(run, index, total),
  }
}

export interface ReceiverFacts {
  hostname: string
  ip: string
  mac: string | null
  listening: string
  inbox: ReceivedMessage[]
  lastAttempt: string
}

export function receiverFacts(config: SimulationConfig, env: NetworkEnv, inbox: ReceivedMessage[], run: RunSummary | null): ReceiverFacts {
  const ip = realReceiverIp(config, env)
  const port = realListeningPort(config, env)
  return {
    hostname: config.receiverName,
    ip,
    mac: macOf('host', parseIPv4(ip)),
    listening: port ? `${config.transport} port ${port}` : 'nothing',
    inbox,
    lastAttempt: !run ? 'No message yet' : run.status === 'sending' ? 'A message is on its way' : run.status === 'delivered' ? 'Last message delivered' : 'Last message did not arrive',
  }
}

/* ----------------------------------- switch ----------------------------------- */

export interface MacEntry {
  mac: string
  port: number
  how: string
}
export interface PortFact {
  port: number
  connectedTo: string
  link: LinkLabel
}
export interface SwitchFacts {
  macTable: MacEntry[]
  ports: PortFact[]
  decision: string
}

const SWITCH_STEP = 7

export function switchFacts(config: SimulationConfig, env: NetworkEnv, steps: SimulationStep[], index: number): SwitchFacts {
  const src = parseIPv4(config.srcIp)
  const gw = env.routerLanIp ? parseIPv4(env.routerLanIp) : src ? gatewayFor(src) : null
  const reached = index >= SWITCH_STEP && steps.length > SWITCH_STEP
  const macTable: MacEntry[] = []
  const senderMac = macOf('host', src)
  if (senderMac && reached) macTable.push({ mac: senderMac, port: 1, how: 'learned from the source address of the incoming frame' })
  const routerMac = macOf('router', gw)
  if (routerMac) macTable.push({ mac: routerMac, port: 2, how: "learned earlier from the router's ARP reply (simulated)" })
  const stuck = steps[SWITCH_STEP]?.status !== undefined && steps[SWITCH_STEP].status !== 'ok'
  return {
    macTable,
    ports: [
      { port: 1, connectedTo: `${config.senderName} (sender)`, link: linkState(env, 'sender-switch') },
      { port: 2, connectedTo: 'Router interface eth0', link: linkState(env, 'switch-router') },
    ],
    decision: !reached
      ? 'No frame has reached the switch yet. A switch learns a sender\'s address from the first frame it sees.'
      : stuck
        ? `The frame was addressed to the router on port 2, but port 2 is down, so it could not be forwarded.`
        : 'Forwarded: the destination MAC is known on port 2, so the frame is sent out of port 2 only (no flooding). The frame itself is not changed.',
  }
}

/* ----------------------------------- router ----------------------------------- */

export interface RouterInterface {
  name: string
  ip: string
  network: string
  mac: string | null
  link: LinkLabel
  note: string
}
export interface Route {
  network: string
  via: string
  iface: string
}
export interface ArpEntry {
  ip: string
  mac: string
  state: string
}
export interface RouterFacts {
  interfaces: RouterInterface[]
  routes: Route[]
  lookup: { destination: string; match: Route | null; nextHop: string; outgoing: string; verdict: string }
  arp: ArpEntry[]
}

const ROUTER_STEP = 8

export function routerFacts(config: SimulationConfig, env: NetworkEnv, steps: SimulationStep[], index: number): RouterFacts {
  const src = parseIPv4(config.srcIp)
  const dst = parseIPv4(config.dstIp)
  const real = parseIPv4(realReceiverIp(config, env))
  const lan = env.routerLanIp ? parseIPv4(env.routerLanIp) : src ? gatewayFor(src) : null
  const wan = dst ? gatewayFor(dst) : null
  const lossy = env.lossyLink === 'router-receiver'
  const interfaces: RouterInterface[] = [
    {
      name: 'eth0',
      ip: lan ? ipToString(lan) : 'unknown',
      network: lan ? networkCidr(lan) : 'unknown',
      mac: macOf('router', lan),
      link: linkState(env, 'switch-router'),
      note: 'toward the switch and the sender',
    },
    {
      name: 'eth1',
      ip: wan ? ipToString(wan) : 'unknown',
      network: wan ? networkCidr(wan) : 'unknown',
      mac: macOf('router', wan),
      link: linkState(env, 'router-receiver'),
      note: lossy ? 'toward the receiver: 100% of transmitted frames were lost (error counter 1 of 1)' : 'toward the receiver',
    },
  ]
  const routes: Route[] = interfaces.filter((i) => i.network !== 'unknown').map((i) => ({ network: i.network, via: 'directly connected', iface: i.name }))
  const matched = dst ? routes.find((r) => r.network === networkCidr(dst)) ?? null : null
  const answers = !!dst && !!real && ipToString(dst) === ipToString(real)
  const reached = index >= ROUTER_STEP && steps.length > ROUTER_STEP

  const arp: ArpEntry[] = []
  if (src && reached) arp.push({ ip: config.srcIp, mac: macOf('host', src)!, state: 'learned from the incoming frame' })
  if (dst && reached && steps[ROUTER_STEP].status !== 'dropped') {
    arp.push(answers ? { ip: config.dstIp, mac: macOf('host', dst)!, state: 'resolved by an ARP reply (simulated)' } : { ip: config.dstIp, mac: '(none)', state: 'incomplete: no reply to the ARP request' })
  }

  return {
    interfaces,
    routes,
    lookup: {
      destination: config.dstIp,
      match: matched,
      nextHop: matched ? `${config.dstIp} (on the same network as ${matched.iface})` : 'none',
      outgoing: matched ? matched.iface : 'none',
      verdict: !matched
        ? 'No route matches: the router would answer "destination network unreachable".'
        : answers
          ? `Matches ${matched.network}. Send out of ${matched.iface}; the receiver answers ARP, so a new frame can be built.`
          : `Matches ${matched.network}, but no host on that network owns ${config.dstIp}: the ARP request gets no reply, so no frame can be built.`,
    },
    arp,
  }
}
