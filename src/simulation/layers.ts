import type { LayerNumber, OsiLayer, TcpIpLayer } from './types'

export const OSI_LAYERS: OsiLayer[] = [
  {
    number: 7,
    name: 'Application',
    pdu: 'Data',
    tcpIp: 'application',
    purpose:
      'Gives applications access to network services. It defines the messages that programs exchange, such as web requests or name lookups.',
    functions: ['Application-level message formats', 'Name resolution and file/web/mail services', 'Request/response semantics'],
    protocols: ['HTTP', 'HTTPS', 'DNS', 'SMTP', 'FTP', 'SSH', 'DHCP'],
    examples: ['A browser sends POST /message', 'A resolver asks for the A record of example.com'],
    devices: ['End hosts', 'Proxies', 'Application gateways'],
  },
  {
    number: 6,
    name: 'Presentation',
    pdu: 'Data',
    tcpIp: 'application',
    purpose:
      'Translates between application data and a network-ready representation: character encoding, serialization, compression and encryption.',
    functions: ['Character encoding (UTF-8, ASCII)', 'Serialization (JSON, ASN.1)', 'Compression and encryption (e.g. TLS record protection)'],
    protocols: ['TLS (record layer)', 'MIME', 'JPEG/GIF', 'ASN.1'],
    examples: ['Text is encoded as UTF-8 bytes', 'A TLS library encrypts the HTTP request'],
    devices: ['End hosts (libraries)'],
  },
  {
    number: 5,
    name: 'Session',
    pdu: 'Data',
    tcpIp: 'application',
    purpose:
      'Establishes, maintains and ends dialogues between two applications, including checkpointing and synchronization.',
    functions: ['Dialogue control', 'Session setup and teardown', 'Synchronization points'],
    protocols: ['RPC', 'NetBIOS', 'SOCKS', 'PPTP'],
    examples: ['An RPC call keeps client/server state', 'An HTTP cookie or token identifies a logical session'],
    devices: ['End hosts'],
  },
  {
    number: 4,
    name: 'Transport',
    pdu: 'Segment (TCP) / Datagram (UDP)',
    tcpIp: 'transport',
    purpose:
      'Provides process-to-process delivery using port numbers. TCP adds reliability, ordering and flow control; UDP offers lightweight, connectionless delivery.',
    functions: ['Port-based multiplexing', 'Reliability and ordering (TCP)', 'Flow and congestion control (TCP)', 'Error detection with checksums'],
    protocols: ['TCP', 'UDP', 'QUIC', 'SCTP'],
    examples: ['TCP segment from port 49152 to port 80', 'UDP datagram from port 53124 to port 53'],
    devices: ['End hosts', 'Firewalls and load balancers (port aware)'],
  },
  {
    number: 3,
    name: 'Network',
    pdu: 'Packet',
    tcpIp: 'internet',
    purpose:
      'Provides logical addressing and routing so packets can cross multiple networks from source host to destination host.',
    functions: ['Logical (IP) addressing', 'Routing and forwarding', 'Fragmentation', 'TTL / hop limit handling'],
    protocols: ['IPv4', 'IPv6', 'ICMP', 'IPsec', 'OSPF', 'BGP'],
    examples: ['IPv4 packet 192.168.1.10 to 10.0.0.5', 'A router decrements TTL and forwards'],
    devices: ['Routers', 'Layer 3 switches'],
  },
  {
    number: 2,
    name: 'Data Link',
    pdu: 'Frame',
    tcpIp: 'link',
    purpose:
      'Delivers frames between nodes on the same local network using physical (MAC) addresses, with framing and error detection.',
    functions: ['Framing', 'MAC addressing', 'Error detection (FCS/CRC)', 'Media access control'],
    protocols: ['Ethernet (IEEE 802.3)', 'Wi-Fi (802.11)', 'ARP', 'PPP', 'VLAN (802.1Q)'],
    examples: ['Ethernet frame with src/dst MAC and a CRC-32 FCS', 'A switch forwards by destination MAC'],
    devices: ['Switches', 'Bridges', 'Network interface cards'],
  },
  {
    number: 1,
    name: 'Physical',
    pdu: 'Bits',
    tcpIp: 'link',
    purpose:
      'Transmits raw bits as electrical, optical or radio signals over a medium. It defines connectors, voltages, timing and encoding.',
    functions: ['Signal encoding', 'Bit timing and synchronization', 'Media and connector specifications'],
    protocols: ['100BASE-TX', '1000BASE-T', 'Fiber optics', 'Wi-Fi PHY'],
    examples: ['Voltage changes on a twisted-pair cable', 'Light pulses on fiber'],
    devices: ['Cables', 'Hubs', 'Repeaters', 'NIC transceivers'],
  },
]

export const TCPIP_LAYERS: TcpIpLayer[] = [
  {
    id: 'application',
    number: 4,
    name: 'Application',
    osiLayers: [7, 6, 5],
    pdu: 'Data / Message',
    purpose:
      'Everything above the transport layer. Application protocols and libraries handle message formats, encoding, encryption and session management themselves.',
    functions: ['Application protocols', 'Encoding and serialization', 'Encryption (TLS) and session handling', 'Name resolution'],
    protocols: ['HTTP', 'HTTPS', 'DNS', 'SMTP', 'FTP', 'SSH', 'DHCP', 'TLS'],
    examples: ['HTTP POST with a UTF-8 body', 'DNS query for an A record'],
    note: 'OSI Presentation and Session functions are generally handled by application protocols and libraries (for example TLS libraries, HTTP cookies, RPC frameworks) rather than by separate layers in TCP/IP systems.',
  },
  {
    id: 'transport',
    number: 3,
    name: 'Transport',
    osiLayers: [4],
    pdu: 'Segment (TCP) / Datagram (UDP)',
    purpose: 'End-to-end communication between processes, identified by port numbers.',
    functions: ['Multiplexing with ports', 'Reliable delivery (TCP)', 'Flow and congestion control', 'Checksums'],
    protocols: ['TCP', 'UDP', 'QUIC', 'SCTP'],
    examples: ['TCP segment to port 80', 'UDP datagram to port 53'],
  },
  {
    id: 'internet',
    number: 2,
    name: 'Internet',
    osiLayers: [3],
    pdu: 'Packet',
    purpose: 'Logical addressing and routing of packets across interconnected networks.',
    functions: ['IP addressing', 'Routing', 'Fragmentation', 'Error reporting with ICMP'],
    protocols: ['IPv4', 'IPv6', 'ICMP', 'IPsec'],
    examples: ['IPv4 packet with TTL 64', 'ICMP destination unreachable'],
  },
  {
    id: 'link',
    number: 1,
    name: 'Network Access (Link)',
    osiLayers: [2, 1],
    pdu: 'Frame / Bits',
    purpose: 'Delivery of frames over a single physical network, including MAC addressing and signalling.',
    functions: ['Framing', 'MAC addressing', 'Error detection', 'Signal transmission'],
    protocols: ['Ethernet', 'Wi-Fi', 'ARP', 'PPP'],
    examples: ['Ethernet frame with CRC-32', 'Bits on twisted pair copper'],
  },
]

export const OSI_BY_NUMBER = Object.fromEntries(OSI_LAYERS.map((l) => [l.number, l])) as Record<LayerNumber, OsiLayer>

/** Tailwind class sets per OSI layer. Full literal class names so Tailwind can detect them. */
export const LAYER_STYLES: Record<
  LayerNumber,
  { bg: string; soft: string; text: string; border: string; ring: string; dot: string }
> = {
  7: { bg: 'bg-indigo-600', soft: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200', ring: 'ring-indigo-400', dot: '#4f46e5' },
  6: { bg: 'bg-violet-600', soft: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200', ring: 'ring-violet-400', dot: '#7c3aed' },
  5: { bg: 'bg-purple-600', soft: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', ring: 'ring-purple-400', dot: '#9333ea' },
  4: { bg: 'bg-blue-600', soft: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', ring: 'ring-blue-400', dot: '#2563eb' },
  3: { bg: 'bg-sky-600', soft: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', ring: 'ring-sky-400', dot: '#0284c7' },
  2: { bg: 'bg-teal-600', soft: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200', ring: 'ring-teal-400', dot: '#0d9488' },
  1: { bg: 'bg-slate-600', soft: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', ring: 'ring-slate-400', dot: '#475569' },
}
