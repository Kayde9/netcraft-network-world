import { parseIPv4 } from './addressing'
import { utf8Decode } from './bytes'
import {
  ETH_HEADER_LEN,
  FCS_LEN,
  ethFields,
  fcsFields,
  ipv4Fields,
  parseEthernetFrame,
  parseIpv4,
  parseTcpSegment,
  parseUdpDatagram,
  tcpFields,
  udpFields,
  type EthHeader,
  type Ipv4Header,
  type TcpHeader,
  type UdpHeader,
} from './headers'
import { hasErrors } from './validation'
import type { DeviceId, HeaderView, LayerNumber, SimulationConfig, SimulationResult, SimulationStep, StepStatus } from './types'

/**
 * Encapsulation and decapsulation as a sequence of data units: Data, Segment, Packet, Frame, Bits on the way out of
 * the sender, then Bits, Frame, Packet, Segment, Data on the way up the receiver.
 *
 * Nothing here recomputes networking. Every stage points at steps the packet engine already produced, and the nested
 * structure is parsed from those steps' real bytes with the engine's own parsers, so the view always agrees with the
 * simulation (a corrupted frame, a lowered TTL, or a loss in the middle of the path included).
 */

export type UnitName = 'Data' | 'Segment' | 'Packet' | 'Frame' | 'Bits'
/** The data unit's name at layer 4 depends on the transport: a TCP segment or a UDP datagram. */
export const unitName = (unit: UnitName, transport: 'TCP' | 'UDP'): string => (unit === 'Segment' && transport === 'UDP' ? 'Datagram' : unit)
export type FlowPhase = 'encapsulation' | 'transit' | 'decapsulation'
export type PartId = 'data' | 'transport' | 'network' | 'link-head' | 'link-pad' | 'link-tail'

/** One block of a data unit: a header, the payload, or a trailer. */
export interface FlowPart {
  id: PartId
  label: string
  kind: 'header' | 'payload' | 'trailer'
  layer: LayerNumber
  bytes: number
  /** Decoded fields for the inspector; null for padding. */
  view: HeaderView | null
  /** A few plain facts for the inspector. */
  facts: string[]
}

/** The nesting of a unit: a frame holds a packet, which holds a segment, which holds the data. */
export interface FlowLevel {
  unit: Exclude<UnitName, 'Bits'>
  layer: LayerNumber
  head: FlowPart[]
  tail: FlowPart[]
  inner: FlowLevel | null
}

export interface FlowStage {
  id: string
  phase: FlowPhase
  device: DeviceId
  unit: UnitName
  /** OSI layers this stage covers (Data covers 7, 6 and 5). */
  layers: LayerNumber[]
  label: string
  /** Steps the engine produced for this stage. The first one is the one drawn. */
  stepIndexes: number[]
  step: SimulationStep | null
  status: StepStatus | 'unreached'
  level: FlowLevel | null
  /** Parts created (sender) or inspected and removed (receiver) in this stage. */
  active: PartId[]
  /** Parts removed by the receiver in the stages before this one. */
  removed: FlowPart[]
  /** Frame bytes written as 0s and 1s, for the stages that travel on a cable. Empty otherwise. */
  bits: string
  /** Positions in `bits` that differ from what the previous device transmitted. */
  flipped: number[]
  /** Which part owns which bytes of the bit string. */
  owners: Array<{ part: FlowPart; from: number; to: number }>
  /** The unit the receiver is left with after removing this stage's header. */
  next: UnitName | null
  /** Router only: the frame that arrived, which the router removes before forwarding the packet in a new frame. */
  incoming: FlowLevel | null
  /** Router only: names of the fields whose values differ between the incoming and the outgoing unit, by part. */
  changed: Partial<Record<PartId, string[]>>
}

export interface FlowModel {
  stages: FlowStage[]
  /** The original message the sender typed. */
  message: string
  transport: 'TCP' | 'UDP'
}

/* ---------------------------------------------------------------- parsing */

const macText = (b: number[]) => b.map((x) => x.toString(16).padStart(2, '0')).join(':')
const ipText = (b: number[]) => b.join('.')
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s)

function dataLevel(bytes: Uint8Array, message: string, config: SimulationConfig): FlowLevel {
  const part: FlowPart = {
    id: 'data',
    label: config.appProtocol === 'HTTP' ? 'HTTP request' : config.appProtocol === 'DNS' ? 'DNS query' : 'Message',
    kind: 'payload',
    layer: 7,
    bytes: bytes.length,
    view: {
      title: 'Application data',
      layer: 7,
      byteLength: bytes.length,
      fields: [
        { name: 'Message', value: message, description: 'The text the sender typed.' },
        { name: 'As bytes', value: clip(utf8Decode(bytes), 80), description: 'The bytes handed to the transport layer, read as text.' },
        { name: 'Size', value: `${bytes.length} bytes`, description: 'Length of the application data (with any protocol text around the message).' },
      ],
    },
    facts: [`Message "${message}"`, `${bytes.length} bytes`],
  }
  return { unit: 'Data', layer: 7, head: [part], tail: [], inner: null }
}

function segmentLevel(bytes: Uint8Array, config: SimulationConfig, src: number[], dst: number[], message: string): FlowLevel | null {
  const tcp = config.transport === 'TCP'
  const parsed = tcp ? parseTcpSegment(bytes, src, dst) : parseUdpDatagram(bytes, src, dst)
  if (!parsed) return null
  const header = parsed.header
  const part: FlowPart = {
    id: 'transport',
    label: tcp ? 'TCP header' : 'UDP header',
    kind: 'header',
    layer: 4,
    bytes: tcp ? 20 : 8,
    view: tcp
      ? { title: 'TCP header', layer: 4, byteLength: 20, fields: tcpFields(header as TcpHeader, parsed.payload.length) }
      : { title: 'UDP header', layer: 4, byteLength: 8, fields: udpFields(header as UdpHeader) },
    facts: [`Ports ${header.srcPort} → ${header.dstPort}`, `Protocol ${config.transport}`, `Checksum ${parsed.checksumOk ? 'valid' : 'WRONG'}`],
  }
  return { unit: 'Segment', layer: 4, head: [part], tail: [], inner: dataLevel(parsed.payload, message, config) }
}

function packetLevel(bytes: Uint8Array, config: SimulationConfig, message: string): FlowLevel | null {
  const ip = parseIpv4(bytes)
  if (!ip) return null
  const h: Ipv4Header = ip.header
  const part: FlowPart = {
    id: 'network',
    label: 'IPv4 header',
    kind: 'header',
    layer: 3,
    bytes: 20,
    view: { title: 'IPv4 header', layer: 3, byteLength: 20, fields: ipv4Fields(h) },
    facts: [`${ipText(h.src)} → ${ipText(h.dst)}`, `TTL ${h.ttl}`, `Protocol ${h.protocol === 6 ? 'TCP (6)' : h.protocol === 17 ? 'UDP (17)' : h.protocol}`, `Checksum ${ip.checksumOk ? 'valid' : 'WRONG'}`],
  }
  return { unit: 'Packet', layer: 3, head: [part], tail: [], inner: segmentLevel(ip.payload.subarray(0, h.totalLength - ip.headerLength), config, h.src, h.dst, message) }
}

function frameLevel(bytes: Uint8Array, config: SimulationConfig, message: string): FlowLevel | null {
  const f = parseEthernetFrame(bytes)
  if (!f) return null
  const eth: EthHeader = f.header
  const head: FlowPart = {
    id: 'link-head',
    label: 'Ethernet header',
    kind: 'header',
    layer: 2,
    bytes: ETH_HEADER_LEN,
    view: { title: 'Ethernet II header', layer: 2, byteLength: ETH_HEADER_LEN, fields: ethFields(eth) },
    facts: [`${macText(eth.src)} → ${macText(eth.dst)}`, `EtherType 0x${eth.etherType.toString(16).padStart(4, '0')} (IPv4)`],
  }
  const tail: FlowPart[] = []
  const ip = parseIpv4(f.payload)
  const pad = ip ? f.payload.length - ip.header.totalLength : 0
  if (pad > 0) {
    tail.push({ id: 'link-pad', label: 'Padding', kind: 'trailer', layer: 2, bytes: pad, view: null, facts: [`${pad} zero bytes added to reach the 46-byte Ethernet minimum`] })
  }
  tail.push({
    id: 'link-tail',
    label: 'FCS trailer',
    kind: 'trailer',
    layer: 2,
    bytes: FCS_LEN,
    view: { title: 'Frame Check Sequence', layer: 2, byteLength: FCS_LEN, fields: fcsFields(f.fcsReceived, f.fcsComputed) },
    facts: [f.fcsOk ? 'CRC-32 matches' : 'CRC-32 DOES NOT MATCH: the frame is corrupted'],
  })
  const inner = packetLevel(f.payload, config, message)
  return { unit: 'Frame', layer: 2, head: [head], tail, inner }
}

/** Parses a unit's bytes into its nested structure. */
export function parseUnit(unit: UnitName, bytes: Uint8Array, config: SimulationConfig, message: string): FlowLevel | null {
  const src = parseIPv4(config.srcIp) ?? [0, 0, 0, 0]
  const dst = parseIPv4(config.dstIp) ?? [0, 0, 0, 0]
  if (unit === 'Data') return dataLevel(bytes, message, config)
  if (unit === 'Segment') return segmentLevel(bytes, config, src, dst, message)
  if (unit === 'Packet') return packetLevel(bytes, config, message)
  return frameLevel(bytes, config, message)
}

/** The parts of a unit from the outside in, in the order their bytes appear on the wire. */
export function flattenParts(level: FlowLevel | null): FlowPart[] {
  if (!level) return []
  return [...level.head, ...flattenParts(level.inner), ...level.tail]
}

export const toBitString = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join('')

/* ----------------------------------------------------------------- stages */

interface Spec {
  id: string
  phase: FlowPhase
  device: DeviceId
  unit: UnitName
  layers: LayerNumber[]
  label: string
  /** Which steps belong to this stage. */
  match: (s: SimulationStep) => boolean
  active: PartId[]
  next: UnitName | null
  optional?: boolean
}

const side = (device: 'sender' | 'receiver', layers: LayerNumber[]) => (s: SimulationStep) => s.device === device && s.phase !== 'transit' && layers.includes(s.layer)

const SPECS: Spec[] = [
  { id: 's-data', phase: 'encapsulation', device: 'sender', unit: 'Data', layers: [7, 6, 5], label: 'Data', match: side('sender', [7, 6, 5]), active: ['data'], next: null },
  { id: 's-segment', phase: 'encapsulation', device: 'sender', unit: 'Segment', layers: [4], label: 'Segment', match: side('sender', [4]), active: ['transport'], next: null },
  { id: 's-packet', phase: 'encapsulation', device: 'sender', unit: 'Packet', layers: [3], label: 'Packet', match: side('sender', [3]), active: ['network'], next: null },
  { id: 's-frame', phase: 'encapsulation', device: 'sender', unit: 'Frame', layers: [2], label: 'Frame', match: side('sender', [2]), active: ['link-head', 'link-pad', 'link-tail'], next: null },
  { id: 's-bits', phase: 'encapsulation', device: 'sender', unit: 'Bits', layers: [1], label: 'Bits', match: side('sender', [1]), active: [], next: null },
  { id: 't-switch', phase: 'transit', device: 'switch', unit: 'Frame', layers: [2], label: 'Switch', match: (s) => s.device === 'switch', active: [], next: null },
  { id: 't-router', phase: 'transit', device: 'router', unit: 'Frame', layers: [3], label: 'Router', match: (s) => s.device === 'router' && !s.onLink, active: ['link-head', 'link-tail'], next: null },
  { id: 't-link', phase: 'transit', device: 'router', unit: 'Bits', layers: [1], label: 'Lost on cable', match: (s) => s.device === 'router' && !!s.onLink, active: [], next: null, optional: true },
  { id: 'r-bits', phase: 'decapsulation', device: 'receiver', unit: 'Bits', layers: [1], label: 'Bits', match: side('receiver', [1]), active: [], next: 'Frame' },
  { id: 'r-frame', phase: 'decapsulation', device: 'receiver', unit: 'Frame', layers: [2], label: 'Frame', match: side('receiver', [2]), active: ['link-head', 'link-pad', 'link-tail'], next: 'Packet' },
  { id: 'r-packet', phase: 'decapsulation', device: 'receiver', unit: 'Packet', layers: [3], label: 'Packet', match: side('receiver', [3]), active: ['network'], next: 'Segment' },
  { id: 'r-segment', phase: 'decapsulation', device: 'receiver', unit: 'Segment', layers: [4], label: 'Segment', match: side('receiver', [4]), active: ['transport'], next: 'Data' },
  { id: 'r-data', phase: 'decapsulation', device: 'receiver', unit: 'Data', layers: [7, 6, 5], label: 'Data', match: side('receiver', [7, 6, 5]), active: ['data'], next: null },
]

const rank: Record<StepStatus, number> = { ok: 0, dropped: 1, error: 2 }

/** The message the receiving application got, when the engine reached that far. */
function recoveredMessage(steps: SimulationStep[]): string | null {
  const last = steps.find((s) => s.device === 'receiver' && s.layer === 7)
  const f = last?.header?.fields.find((x) => x.name === 'Recovered payload')
  return f ? f.value : null
}

/** Builds the stage list for a finished simulation. Stages the run never reached are included, marked as such. */
export function buildFlow(result: SimulationResult): FlowModel {
  const { steps, config } = result
  const message = steps[0]?.payloadText ?? ''
  // A rejected configuration never builds a packet, so there is nothing to encapsulate.
  const transport = config.transport
  if (steps.length === 0 || hasErrors(result.issues)) return { stages: [], message, transport }
  const recovered = recoveredMessage(steps)
  const reference = [...steps].reverse().find((s) => s.phase === 'transit' && s.device === 'router' && s.layer === 3)?.bytes ?? null

  const stages: FlowStage[] = []
  for (const spec of SPECS) {
    const mine = steps.filter(spec.match)
    if (mine.length === 0 && spec.optional) continue
    const step = mine.find((s) => s.layer === Math.max(...spec.layers)) ?? mine[0] ?? null
    const status: FlowStage['status'] = mine.length === 0 ? 'unreached' : (mine.reduce<StepStatus>((w, s) => (rank[s.status] > rank[w] ? s.status : w), 'ok') as StepStatus)
    const text = spec.id === 'r-data' && recovered !== null ? recovered : message
    const level = step ? parseUnit(spec.unit === 'Bits' ? 'Frame' : spec.unit, step.bytes, config, text) : null
    const travels = !!step && (spec.unit === 'Bits' || spec.phase === 'transit')
    const bits = travels && step ? toBitString(step.bytes) : ''
    let flipped: number[] = []
    if (spec.id === 'r-bits' && step && reference && reference.length === step.bytes.length) {
      const a = toBitString(reference)
      for (let i = 0; i < bits.length; i++) if (a[i] !== bits[i]) flipped.push(i)
    }
    if (flipped.length > 64) flipped = flipped.slice(0, 64)
    const owners: FlowStage['owners'] = []
    if (bits && level) {
      let at = 0
      for (const part of flattenParts(level)) {
        owners.push({ part, from: at * 8, to: (at + part.bytes) * 8 })
        at += part.bytes
      }
    }
    stages.push({
      id: spec.id,
      phase: spec.phase,
      device: spec.device,
      unit: spec.unit,
      layers: spec.layers,
      label: spec.unit === 'Segment' ? unitName('Segment', transport) : spec.label,
      stepIndexes: mine.map((s) => s.index),
      step,
      status,
      level,
      active: spec.active,
      removed: [],
      bits,
      flipped,
      owners,
      next: spec.next,
      incoming: null,
      changed: {},
    })
  }

  // The router removes the frame it received and builds a new one for the next link; the IP packet is forwarded.
  const router = stages.find((s) => s.id === 't-router')
  const inFrame = steps.find((s) => s.device === 'switch')
  if (router?.level && inFrame) {
    router.incoming = parseUnit('Frame', inFrame.bytes, config, message)
    const before = flattenParts(router.incoming)
    for (const part of flattenParts(router.level)) {
      const old = before.find((b) => b.id === part.id)
      if (!old?.view || !part.view) continue
      const names = part.view.fields.filter((fl) => old.view!.fields.find((o) => o.name === fl.name)?.value !== fl.value).map((fl) => fl.name)
      if (names.length) router.changed[part.id] = names
    }
  }

  // The receiver removes headers from the outside in; each stage remembers what earlier stages already took off.
  let removed: FlowPart[] = []
  for (const st of stages) {
    if (st.phase !== 'decapsulation') continue
    st.removed = removed
    const here = flattenParts(st.level).filter((p) => st.active.includes(p.id) && p.id !== 'data')
    if (st.status !== 'unreached' && st.status === 'ok') removed = [...removed, ...here]
  }
  return { stages, message, transport }
}

/** The stage that contains the playback step, or null before the run starts or for steps no stage covers. */
export function stageAt(model: FlowModel, index: number): { stage: FlowStage; position: number } | null {
  if (index < 0) return null
  const position = model.stages.findIndex((s) => s.stepIndexes.includes(index))
  return position < 0 ? null : { stage: model.stages[position], position }
}

/** Where the bits are along the cable, from the sender (0) to the receiver (1), or null when nothing is on the cable. */
export function cablePosition(stage: FlowStage | null): number | null {
  if (!stage) return null
  switch (stage.id) {
    case 's-bits':
      return 0.14
    case 't-switch':
      return 0.38
    case 't-router':
      return 0.62
    case 't-link':
      return 0.82
    case 'r-bits':
      return 1
    default:
      return null
  }
}
