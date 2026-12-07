import { ipToNum, networkOf } from './ipmath'
import { BUILD_CHALLENGE_BY_ID, challengeSolved, challengeTopology, type ChallengeBuildId } from './challenges'
import { runConnectivityTest, type TestResult, type TestSpec } from './connectivity'
import { KIND_INFO, type Device, type Topology } from './model'

/**
 * What each construction mission asks for, checked against the real topology by running real tests. The same function
 * drives the live checklist in the yard and the validation behind the mission reward, so they cannot disagree.
 */
export type BuildMissionId = 'build-two-pc' | 'build-switch' | 'config-subnet' | 'build-router' | 'diagnose-cable' | 'repair-ip'
export const BUILD_MISSION_IDS: BuildMissionId[] = ['build-two-pc', 'build-switch', 'config-subnet', 'build-router', 'diagnose-cable', 'repair-ip']
export const isBuildMission = (id: string): id is BuildMissionId => (BUILD_MISSION_IDS as string[]).includes(id)
export const isBuildChallenge = (id: string): id is ChallengeBuildId => id === 'diagnose-cable' || id === 'repair-ip'

export interface Check {
  label: string
  done: boolean
}
export interface ObjectiveStatus {
  met: boolean
  checks: Check[]
}

/** The default test between two hosts: the first service the destination listens on (or TCP 80). */
export function defaultSpec(from: Device, to: Device): TestSpec {
  const svc = to.services[0] ?? { transport: 'TCP' as const, port: 80 }
  return { from: from.id, to: to.id, transport: svc.transport, port: svc.port, message: 'Hello from the yard' }
}

const pairs = (devs: Device[]): Array<[Device, Device]> => devs.flatMap((a, i) => devs.slice(i + 1).map((b): [Device, Device] => [a, b]))

/**
 * Looks for a pair of devices that can talk in BOTH directions (a conversation needs a way back, even though the
 * simulator sends one message at a time) and returns the forward result of the first pair that satisfies `ok`.
 */
function findTest(t: Topology, devs: Device[], ok: (r: TestResult) => boolean): TestResult | null {
  for (const [a, b] of pairs(devs))
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const forward = runConnectivityTest(t, defaultSpec(from, to))
      if (forward.delivered && ok(forward) && runConnectivityTest(t, defaultSpec(to, from)).delivered) return forward
    }
  return null
}

const kindsOnPath = (t: Topology, r: TestResult): Set<string> => new Set(r.path.map((id) => t.devices.find((d) => d.id === id)?.kind ?? ''))
const netOf = (d: Device): number | null => {
  const f = d.ifaces.eth0
  const ip = f?.ip ? ipToNum(f.ip) : null
  return ip === null ? null : networkOf(ip, f.prefix)
}

export function evaluateObjective(id: BuildMissionId, t: Topology): ObjectiveStatus {
  const computers = t.devices.filter((d) => d.kind === 'computer')
  const hosts = t.devices.filter((d) => KIND_INFO[d.kind].host)
  const mk = (checks: Check[]): ObjectiveStatus => ({ met: checks.every((c) => c.done), checks })

  switch (id) {
    case 'build-two-pc': {
      const direct = findTest(t, computers, (r) => r.path.length === 2)
      return mk([
        { label: 'Place two computers in the yard', done: computers.length >= 2 },
        { label: 'Connect them with a cable', done: computers.length >= 2 && pairs(computers).some(([a, b]) => t.cables.some((c) => (c.a.device === a.id && c.b.device === b.id) || (c.a.device === b.id && c.b.device === a.id))) },
        { label: 'Give each an IP address on the same subnet', done: computers.length >= 2 && pairs(computers).some(([a, b]) => netOf(a) !== null && netOf(a) === netOf(b) && a.ifaces.eth0.prefix === b.ifaces.eth0.prefix) },
        { label: 'Run a test: a message is delivered', done: direct !== null },
      ])
    }
    case 'build-switch': {
      const viaSwitch = findTest(t, computers, (r) => kindsOnPath(t, r).has('switch'))
      return mk([
        { label: 'Place two computers and a switch', done: computers.length >= 2 && t.devices.some((d) => d.kind === 'switch') },
        { label: 'Connect both computers to the switch', done: t.devices.some((s) => s.kind === 'switch' && computers.filter((c) => t.cables.some((cb) => (cb.a.device === s.id && cb.b.device === c.id) || (cb.b.device === s.id && cb.a.device === c.id))).length >= 2) },
        { label: 'Run a test: a message is delivered through the switch', done: viaSwitch !== null },
      ])
    }
    case 'config-subnet': {
      const same = computers.length >= 3 && computers.every((c) => netOf(c) !== null && netOf(c) === netOf(computers[0]) && c.ifaces.eth0.prefix === computers[0].ifaces.eth0.prefix)
      const everyPair = computers.length >= 3 && pairs(computers).every(([a, b]) => runConnectivityTest(t, defaultSpec(a, b)).delivered && runConnectivityTest(t, defaultSpec(b, a)).delivered)
      return mk([
        { label: 'Have at least three computers', done: computers.length >= 3 },
        { label: 'Give every computer an address on one shared subnet (same mask)', done: same },
        { label: 'Every computer can reach every other', done: same && everyPair },
      ])
    }
    case 'build-router': {
      const routed = findTest(t, hosts, (r) => kindsOnPath(t, r).has('router') && r.segments.length >= 2)
      const crossing = hosts.some((a) => hosts.some((b) => a.id !== b.id && netOf(a) !== null && netOf(b) !== null && netOf(a) !== netOf(b)))
      return mk([
        { label: 'Place a router and at least two hosts', done: t.devices.some((d) => d.kind === 'router') && hosts.length >= 2 },
        { label: 'Put the hosts on two different subnets', done: crossing },
        { label: 'Configure the router interfaces and the hosts\' gateways', done: routed !== null },
        { label: 'Run a test: a message crosses the router and is delivered', done: routed !== null },
      ])
    }
    case 'diagnose-cable':
    case 'repair-ip': {
      const initial = challengeTopology(id)
      const changed = JSON.stringify(t) !== JSON.stringify(initial)
      const solved = challengeSolved(id, t)
      return mk([
        { label: `Find out why the message from ${BUILD_CHALLENGE_BY_ID[id].from} does not reach ${BUILD_CHALLENGE_BY_ID[id].to}`, done: changed },
        { label: id === 'diagnose-cable' ? 'Reconnect the cable that is missing' : 'Correct the configuration', done: changed && solved },
        { label: 'Run the test again: the message is delivered', done: solved },
      ])
    }
  }
}
