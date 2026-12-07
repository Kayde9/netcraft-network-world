import type { TransportProtocol } from '../../simulation/types'

export interface ProtocolNote {
  title: string
  concepts: string[]
  /** What this simulation does NOT model. Stated plainly so nothing is implied to be fully implemented. */
  notSimulated: string[]
}

export const PROTOCOL_NOTES: Record<TransportProtocol, ProtocolNote> = {
  TCP: {
    title: 'TCP: connection-oriented and reliable',
    concepts: [
      'TCP first sets up a connection (the three-way handshake: SYN, SYN-ACK, ACK) so both ends agree on starting sequence numbers.',
      'Every byte is numbered. The sequence number in the header says where this data sits in the stream; the acknowledgment number says what the sender expects next.',
      'The receiver acknowledges data. If an acknowledgment does not arrive in time, the sender retransmits, which makes delivery reliable and ordered.',
    ],
    notSimulated: [
      'The three-way handshake is not shown. The single data segment (flags PSH, ACK) is displayed as if the connection were already open.',
      'The receiver sends no acknowledgment and there is no retransmission, flow control or congestion control in this journey.',
      'The sequence and acknowledgment numbers are deterministic demo values derived from the flow, not real random initial sequence numbers.',
    ],
  },
  UDP: {
    title: 'UDP: connectionless datagrams',
    concepts: [
      'UDP sends each message as an independent datagram. There is no handshake and no connection to set up or tear down.',
      'The header only carries ports, a length and a checksum. There are no sequence numbers or acknowledgments.',
      'UDP gives no delivery, ordering or duplicate-protection guarantee. If a datagram is lost, UDP itself does nothing; the application must notice and retry if it cares.',
    ],
    notSimulated: [
      'In this journey the datagram arrives, because no loss is injected. The Fault Simulator in Classic Lab shows what loss looks like.',
      'No reply from the receiver is modelled.',
    ],
  },
}

/** Applies to every journey, whatever the transport. */
export const MODEL_DISCLAIMER: string[] = [
  'All values are simulated by this application. Nothing is captured from or sent to a real network.',
  'MAC addresses are made-up locally administered addresses derived from the IP addresses. ARP is described but not simulated as traffic.',
  'Checksums and the Ethernet CRC-32 are computed for real from the simulated bytes, but the headers are simplified: no IP options, no TCP options, no fragmentation, no VLAN tags.',
  'The network is a teaching topology: two networks joined by one router, with a switch on the sender side.',
]
