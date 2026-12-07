export type LayerNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type TcpIpLayerId = 'application' | 'transport' | 'internet' | 'link'
export type PduType = 'Data' | 'Segment' | 'Datagram' | 'Packet' | 'Frame' | 'Bits'

export interface OsiLayer {
  number: LayerNumber
  name: string
  pdu: string
  tcpIp: TcpIpLayerId
  purpose: string
  functions: string[]
  protocols: string[]
  examples: string[]
  devices: string[]
}

export interface TcpIpLayer {
  id: TcpIpLayerId
  number: number
  name: string
  osiLayers: LayerNumber[]
  pdu: string
  purpose: string
  functions: string[]
  protocols: string[]
  examples: string[]
  note?: string
}

export type TransportProtocol = 'TCP' | 'UDP'
/** TEXT is a deliberately simple educational protocol: the message bytes go straight to the transport layer. */
export type AppProtocol = 'HTTP' | 'DNS' | 'TEXT'

export interface SimulationConfig {
  senderName: string
  receiverName: string
  message: string
  srcIp: string
  dstIp: string
  srcPort: string
  dstPort: string
  transport: TransportProtocol
  appProtocol: AppProtocol
}

export type ConfigField = keyof SimulationConfig

export interface ValidationIssue {
  field: ConfigField
  severity: 'error' | 'warning'
  message: string
}

/** One decoded header field, shown in the step panel and the packet analyzer. */
export interface HeaderField {
  name: string
  value: string
  hex?: string
  description: string
}

export interface HeaderView {
  title: string
  layer: LayerNumber
  fields: HeaderField[]
  byteLength: number
}

/** One block of the PDU diagram (outermost first). */
export interface PduPart {
  label: string
  kind: 'header' | 'payload' | 'trailer'
  layer: LayerNumber
  bytes: number
}

export type DeviceId = 'sender' | 'switch' | 'router' | 'receiver'
export type LinkId = 'sender-switch' | 'switch-router' | 'router-receiver'
export type LinkState = 'idle' | 'ok' | 'lost' | 'corrupt'
export type StepPhase = 'encapsulation' | 'transit' | 'decapsulation'
export type StepStatus = 'ok' | 'error' | 'dropped'

export interface RoutingDecision {
  destination: string
  matchedRoute: string
  egressInterface: string
  nextHop: string
  ttlBefore: number
  ttlAfter: number
}

export interface SimulationStep {
  index: number
  phase: StepPhase
  device: DeviceId
  /** If set, the packet marker is drawn on this link instead of on the device. */
  onLink?: LinkId
  layer: LayerNumber
  layerName: string
  title: string
  operation: string
  pduType: PduType
  header?: HeaderView
  parts: PduPart[]
  bytes: Uint8Array
  payloadText: string
  /** Human-readable wire text for application-layer steps. */
  wire?: string
  explanation: string
  details: string[]
  status: StepStatus
  links: Record<LinkId, LinkState>
  routing?: RoutingDecision
}

export type FaultId =
  | 'wrong-destination-ip'
  | 'closed-port'
  | 'packet-loss'
  | 'corrupted-frame'
  | 'invalid-config'

export interface FaultScenario {
  id: FaultId
  title: string
  summary: string
  rule: string
}

export interface FailureInfo {
  faultId: FaultId
  stepIndex: number | null
  device: DeviceId | 'configuration'
  failurePoint: string
  affectedLayer: string
  symptom: string
  troubleshooting: string[]
}

export interface Addressing {
  senderMac: string
  routerLanMac: string
  routerWanMac: string
  receiverMac: string
  gatewayLan: string
  gatewayWan: string
}

export interface SimulationResult {
  config: SimulationConfig
  steps: SimulationStep[]
  issues: ValidationIssue[]
  failure?: FailureInfo
  overrides: string[]
}

export interface PacketStage {
  id: 'hop1' | 'hop2'
  label: string
  description: string
  headers: HeaderView[]
  payload: HeaderView
  fcs: HeaderView
  parts: PduPart[]
  bytes: Uint8Array
}

export interface PacketBundle {
  config: SimulationConfig
  addressing: Addressing
  stages: PacketStage[]
  payloadText: string
  appBytes: Uint8Array
}

export interface QuizQuestion {
  id: number
  category: QuizCategory
  question: string
  options: string[]
  answer: number
  explanation: string
}

export type QuizCategory =
  | 'Layers'
  | 'Protocols'
  | 'PDUs'
  | 'Encapsulation'
  | 'TCP vs UDP'
  | 'IP vs MAC'
  | 'Fault diagnosis'
