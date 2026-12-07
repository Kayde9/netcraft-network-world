import type { SimulationConfig } from '../../simulation/types'

/** The four computers the player can pick as sender or receiver. Network A and B are joined by the router. */
export interface Computer {
  id: string
  name: string
  ip: string
  network: 'A' | 'B'
}

export const COMPUTERS: Computer[] = [
  { id: 'alice', name: 'Alice-PC', ip: '192.168.1.10', network: 'A' },
  { id: 'carol', name: 'Carol-PC', ip: '192.168.1.20', network: 'A' },
  { id: 'bob', name: 'Bob-PC', ip: '10.0.0.5', network: 'B' },
  { id: 'dave', name: 'Dave-PC', ip: '10.0.0.8', network: 'B' },
]

export const computerByName = (name: string): Computer | undefined => COMPUTERS.find((c) => c.name === name)

export const DEFAULT_JOURNEY_CONFIG: SimulationConfig = {
  senderName: 'Alice-PC',
  receiverName: 'Bob-PC',
  message: 'Hello Bob! This message travels through every layer.',
  srcIp: '192.168.1.10',
  dstIp: '10.0.0.5',
  srcPort: '49152',
  dstPort: '5000',
  transport: 'TCP',
  appProtocol: 'TEXT',
}
