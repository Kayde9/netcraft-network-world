import type { QuizCategory, QuizQuestion } from './types'

export const QUIZ_CATEGORIES: QuizCategory[] = ['Layers', 'Protocols', 'PDUs', 'Encapsulation', 'TCP vs UDP', 'IP vs MAC', 'Fault diagnosis']

/** Position of the correct answer for each question. A fixed cycle, so the quiz is fully deterministic. */
const POSITIONS = [1, 3, 0, 2, 2, 0, 3, 1, 3, 1, 2, 0, 0, 2, 1, 3, 1, 0, 3, 2, 2, 3, 0, 1, 3, 0, 1, 2]

type Seed = [QuizCategory, string, string, [string, string, string], string]

const SEEDS: Seed[] = [
  ['Layers', 'Which OSI layer is responsible for routing packets between different networks?', 'Network (Layer 3)', ['Data Link (Layer 2)', 'Transport (Layer 4)', 'Session (Layer 5)'], 'The Network layer uses logical (IP) addresses and routing decisions to move packets across networks. The Data Link layer only delivers frames within one local network.'],
  ['Layers', 'How many layers does the TCP/IP model used in this app have?', '4', ['7', '5', '3'], 'This app uses the four-layer TCP/IP model: Application, Transport, Internet and Link (Network Access). Some textbooks split Link into Physical and Data Link, giving five.'],
  ['Layers', 'Which TCP/IP layer covers the functions of the OSI Application, Presentation and Session layers?', 'Application', ['Transport', 'Internet', 'Link'], 'TCP/IP has no separate Presentation or Session layers. Application protocols and libraries (for example TLS, cookies, RPC frameworks) handle those functions.'],
  ['Layers', 'Which OSI layer adds MAC addresses and a frame check sequence?', 'Data Link (Layer 2)', ['Network (Layer 3)', 'Physical (Layer 1)', 'Transport (Layer 4)'], 'Layer 2 frames the data, uses MAC addresses for hop-by-hop delivery and appends a CRC-based FCS to detect corruption.'],

  ['Protocols', 'Which protocol translates a domain name such as example.com into an IP address?', 'DNS', ['ARP', 'DHCP', 'ICMP'], 'DNS is the Internet naming system. ARP maps IP to MAC, DHCP assigns addresses and ICMP reports errors.'],
  ['Protocols', 'What does ARP resolve?', 'An IPv4 address to a MAC address', ['A domain name to an IPv4 address', 'A port number to a process name', 'A MAC address to a VLAN'], 'ARP lets a host find the hardware address of a neighbour on the same local network when it only knows its IPv4 address.'],
  ['Protocols', 'Which protocol is used by ping to test reachability?', 'ICMP', ['TCP', 'UDP', 'ARP'], 'Ping sends ICMP Echo Request messages and waits for Echo Replies. ICMP is carried directly inside IP packets.'],
  ['Protocols', 'HTTP/1.1 normally runs over which transport protocol and well-known port?', 'TCP port 80', ['UDP port 80', 'TCP port 53', 'UDP port 53'], 'HTTP needs a reliable byte stream, so it uses TCP. Port 80 is the default for plain HTTP (443 for HTTPS); port 53 is DNS.'],

  ['PDUs', 'What is the PDU of the Transport layer when TCP is used?', 'Segment', ['Frame', 'Packet', 'Bits'], 'TCP data units are called segments. UDP data units are usually called datagrams.'],
  ['PDUs', 'What is the PDU of the Network layer?', 'Packet', ['Segment', 'Frame', 'Datagram'], 'The IP layer produces packets. Packets are carried inside frames on each link.'],
  ['PDUs', 'What is the PDU of the Data Link layer?', 'Frame', ['Segment', 'Packet', 'Bits'], 'Ethernet and other Layer 2 protocols wrap a packet in a frame with a header and a trailer.'],
  ['PDUs', 'What does the Physical layer transmit?', 'Bits', ['Frames', 'Packets', 'Segments'], 'The Physical layer moves raw bits as electrical, optical or radio signals. Framing is a Layer 2 concern.'],

  ['Encapsulation', 'In which order does a sender add headers while encapsulating application data?', 'Transport, then Network, then Data Link', ['Data Link, then Network, then Transport', 'Network, then Transport, then Data Link', 'Transport, then Data Link, then Network'], 'Encapsulation goes top-down: TCP/UDP header first, then the IP header around the segment, then the Ethernet header and trailer around the packet.'],
  ['Encapsulation', 'Which of these is added as a trailer rather than a header?', 'Ethernet FCS', ['IPv4 header', 'TCP header', 'DNS header'], 'The Ethernet frame check sequence is appended after the payload so it can cover everything that precedes it.'],
  ['Encapsulation', 'After the receiving NIC verifies the FCS, what happens during decapsulation?', 'The Ethernet header and trailer are removed and the packet is passed to the Network layer', ['The IP header is removed first', 'The payload is re-encrypted for the Transport layer', 'The frame is copied unchanged to the Application layer'], 'Decapsulation reverses encapsulation: each layer verifies and removes only its own header (and trailer) and hands the rest upward.'],
  ['Encapsulation', 'Which fields does a router change when it forwards a packet to the next network?', 'Ethernet addresses, TTL and the IP header checksum', ['Source and destination IP addresses', 'TCP source and destination ports', 'The application payload'], 'A router builds a new Ethernet frame for the next hop and decrements TTL, which forces a new IP checksum. The IP addresses and the segment stay the same end to end.'],

  ['TCP vs UDP', 'Which protocol provides reliable, ordered delivery using sequence numbers and acknowledgments?', 'TCP', ['UDP', 'IP', 'Ethernet'], 'TCP numbers bytes, acknowledges them and retransmits missing data. UDP and IP are best-effort.'],
  ['TCP vs UDP', 'Why do DNS queries normally use UDP?', 'A small request and response needs no connection setup, so UDP is faster', ['UDP guarantees that the response arrives', 'TCP cannot carry port numbers', 'DNS needs an ordered byte stream for every query'], 'UDP avoids handshake delay for tiny exchanges. If a reply is lost, the DNS client simply retries. TCP is used for large responses and zone transfers.'],
  ['TCP vs UDP', 'Which header has a fixed length of 8 bytes?', 'UDP', ['TCP (without options)', 'IPv4 (without options)', 'Ethernet II'], 'UDP carries just source port, destination port, length and checksum. A TCP header is at least 20 bytes, IPv4 at least 20 and Ethernet II is 14.'],
  ['TCP vs UDP', 'Which of these does UDP NOT provide?', 'Retransmission of lost data', ['Port numbers', 'A checksum', 'Multiplexing between applications'], 'UDP identifies applications with ports and has a checksum, but it never retransmits. Reliability, if needed, must be implemented by the application.'],

  ['IP vs MAC', 'Which address changes at every hop as a packet crosses routers?', 'MAC addresses', ['The source IP address', 'The destination IP address', 'Both IP addresses'], 'MAC addresses only describe one local link, so each router rebuilds the frame with new ones. IP addresses stay the same end to end (without NAT).'],
  ['IP vs MAC', 'Which address is used by routers to choose the path toward the destination?', 'IP address', ['MAC address', 'Port number', 'Frame check sequence'], 'Routers forward by destination IP address using their routing table. Switches forward by MAC address.'],
  ['IP vs MAC', 'How long is an Ethernet MAC address?', '48 bits', ['32 bits', '64 bits', '128 bits'], 'MAC addresses are 48 bits, usually written as six hexadecimal bytes. An IPv4 address is 32 bits and an IPv6 address is 128 bits.'],
  ['IP vs MAC', 'A host sends to a destination on another network. Which device does the destination MAC address in the first frame belong to?', 'The default gateway (router interface)', ['The final receiver', 'The switch', 'The broadcast address'], 'The destination IP is remote, so the host sends the frame to its gateway. The IP destination remains the final receiver; only the MAC points at the next hop.'],

  ['Fault diagnosis', 'A TCP connection attempt is answered immediately with a RST segment. What is the most likely cause?', 'No process is listening on the destination port', ['The frame failed its FCS check', 'The packet was lost on a link', 'The router could not ARP for the destination'], 'A RST reply means the host is reachable and its TCP stack answered, but no socket is bound to that port. Loss and corruption cause silence and timeouts instead.'],
  ['Fault diagnosis', 'An interface shows a rising CRC error counter. At which layer is the problem detected?', 'Data Link', ['Transport', 'Application', 'Session'], 'CRC errors mean the Ethernet FCS did not match, so the Data Link layer detected a corrupted frame, often because of a bad cable or duplex mismatch.'],
  ['Fault diagnosis', 'Pinging an address on a remote network returns "Destination Host Unreachable" from the router, and the router has an incomplete ARP entry. What is the most likely cause?', 'No device owns that IP address on the destination network', ['The destination port is closed', 'The TCP checksum is wrong', 'The DNS server is down'], 'The router found the right network but ARP got no reply, so the address is wrong or the host is offline. Ports and DNS are not involved in a ping.'],
  ['Fault diagnosis', 'A UDP datagram is lost on a link. What happens?', 'Nothing automatically; the application must notice and retry', ['UDP retransmits it after a timeout', 'The switch resends it', 'IP retransmits it'], 'UDP, IP and Ethernet do not retransmit. Only TCP (or logic in the application) recovers from loss.'],
]

export const QUIZ_QUESTIONS: QuizQuestion[] = SEEDS.map(([category, question, correct, wrong, explanation], i) => {
  const options = [...wrong]
  options.splice(POSITIONS[i], 0, correct)
  return { id: i + 1, category, question, options, answer: POSITIONS[i], explanation }
})
