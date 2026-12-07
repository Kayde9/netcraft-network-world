import { runConnectivityTest, type TestSpec } from './connectivity'
import { configureDevice, connect, emptyTopology, findDevice, placeDevice, type Topology } from './model'

/**
 * Pre-built networks with something wrong in them. The player loads one into the yard, finds out why a test fails,
 * repairs it and shows that the message now gets through.
 */
export type ChallengeBuildId = 'diagnose-cable' | 'repair-ip'

export interface BuildChallenge {
  id: ChallengeBuildId
  title: string
  brief: string
  hints: string[]
  /** What the test is: hostnames in the pre-built network. */
  from: string
  to: string
  transport: 'TCP' | 'UDP'
  port: number
  message: string
}

export const BUILD_CHALLENGES: BuildChallenge[] = [
  {
    id: 'diagnose-cable',
    title: 'The Missing Link',
    brief: 'PC-1 and Server-1 are on the same subnet and share a switch, but a test message never arrives. Find out why and fix it.',
    hints: ['Run the test and read where it stops.', 'Look at the link lights and ports of every device on the path.', 'A port with no cable cannot carry frames.'],
    from: 'PC-1',
    to: 'Server-1',
    transport: 'TCP',
    port: 80,
    message: 'Can you hear me?',
  },
  {
    id: 'repair-ip',
    title: 'Wrong Subnet',
    brief: 'Everything is plugged in and the devices have IP addresses, yet the message from PC-1 never reaches Server-1. Find the configuration mistake and repair it.',
    hints: ['Compare the IP address and subnet mask of both devices.', 'Devices can only talk directly when they share a subnet.', 'You can fix the address, or join the networks with a router and gateways.'],
    from: 'PC-1',
    to: 'Server-1',
    transport: 'TCP',
    port: 80,
    message: 'Can you hear me?',
  },
]

export const BUILD_CHALLENGE_BY_ID = Object.fromEntries(BUILD_CHALLENGES.map((c) => [c.id, c])) as Record<ChallengeBuildId, BuildChallenge>

function must<T extends { ok: boolean }>(op: T): Extract<T, { ok: true }> {
  if (!op.ok) throw new Error('challenge setup failed')
  return op as Extract<T, { ok: true }>
}

/** The starting network of a challenge. Deterministic. */
export function challengeTopology(id: ChallengeBuildId): Topology {
  let t = emptyTopology()
  const place = (kind: 'computer' | 'server' | 'switch', cx: number, cz: number) => {
    const op = must(placeDevice(t, kind, cx, cz))
    t = op.topo
    return op.id!
  }
  const config = (devId: string, patch: Parameters<typeof configureDevice>[2]) => {
    const r = configureDevice(t, devId, patch)
    if (!r.ok) throw new Error('challenge setup failed')
    t = r.topo
  }
  const link = (a: string, pa: string, b: string, pb: string) => {
    t = must(connect(t, { device: a, port: pa }, { device: b, port: pb })).topo
  }
  const pc = place('computer', 1, 3)
  const sw = place('switch', 4, 3)
  const srv = place('server', 7, 3)
  config(pc, { ifaces: { eth0: { ip: '192.168.1.10', prefix: '24' } } })
  config(srv, { ifaces: { eth0: { ip: id === 'repair-ip' ? '192.168.2.20' : '192.168.1.20', prefix: '24' } } })
  link(pc, 'eth0', sw, 'port1')
  // In the cable challenge the server's cable is simply missing.
  if (id === 'repair-ip') link(srv, 'eth0', sw, 'port3')
  return t
}

/** The test a challenge asks for, with the real device ids of a given topology. Null if the devices were removed. */
export function challengeSpec(id: ChallengeBuildId, t: Topology): TestSpec | null {
  const c = BUILD_CHALLENGE_BY_ID[id]
  const from = t.devices.find((d) => d.hostname === c.from)
  const to = t.devices.find((d) => d.hostname === c.to)
  return from && to ? { from: from.id, to: to.id, transport: c.transport, port: c.port, message: c.message } : null
}

/** Does the topology deliver the challenge's message? */
export function challengeSolved(id: ChallengeBuildId, t: Topology): boolean {
  const spec = challengeSpec(id, t)
  return !!spec && runConnectivityTest(t, spec).delivered
}

export const hostnameOf = (t: Topology, deviceId: string): string => findDevice(t, deviceId)?.hostname ?? deviceId
