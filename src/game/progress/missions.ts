import { OSI_LAYERS, TCPIP_LAYERS } from '../../simulation/layers'
import type { LayerNumber } from '../../simulation/types'

/* ------------------------------- challenge model ------------------------------- */

export interface Option {
  id: string
  label: string
}

export interface Question {
  id: string
  prompt: string
  options: Option[]
  /** Exact set of correct option ids. More than one means "select all that apply". */
  correct: string[]
  explanation: string
}

export interface Challenge {
  intro: string
  questions: Question[]
}

export type Difficulty = 'Easy' | 'Medium' | 'Hard'
export type CaseMissionId = 'fix-cable' | 'fix-ip' | 'fix-subnet' | 'fix-port' | 'fix-loss'
export type BuildMissionId = 'build-two-pc' | 'build-switch' | 'config-subnet' | 'build-router' | 'diagnose-cable' | 'repair-ip'
export type MissionId = 'osi-explorer' | 'protocol-hunter' | 'model-mapper' | 'pdu-master' | 'deliver-the-data' | CaseMissionId | BuildMissionId

/**
 * `quiz` missions are answered in a panel. `journey` missions also require following a packet to the receiver first.
 * `case` missions are troubleshooting: see the failure, repair the network, deliver the message, then diagnose it.
 * `build` missions are played in the Network Construction Yard and checked against the topology the player built.
 */
export type MissionKind = 'quiz' | 'journey' | 'case' | 'build'

export interface Mission {
  id: MissionId
  title: string
  description: string
  difficulty: Difficulty
  prerequisites: MissionId[]
  objective: string
  xp: number
  /** Defaults to `quiz`. */
  kind?: MissionKind
  challenge: Challenge
}

export type MissionState = 'locked' | 'available' | 'completed'

/** The 2-question challenge on each OSI floor. Completing floor N unlocks floor N + 1. */
export interface FloorChallenge {
  layer: LayerNumber
  xp: number
  challenge: Challenge
}

/** Challenge ids as stored in progress: a mission id or `floor-<layer>`. */
/** A mission, a tower-floor challenge, or a discovered place (`loc-<location id>`). */
export type ChallengeId = MissionId | `floor-${LayerNumber}` | `loc-${string}`

/* --------------------------------- helpers --------------------------------- */

const opts = (labels: string[]): Option[] => labels.map((label, i) => ({ id: String(i), label }))

/** Builds a single-answer question with the correct option inserted at a fixed position (deterministic). */
function mc(id: string, prompt: string, correct: string, wrong: [string, string, string], explanation: string, pos: number): Question {
  const labels = [...wrong]
  labels.splice(pos, 0, correct)
  return { id, prompt, options: opts(labels), correct: [String(pos)], explanation }
}

const OSI_OPTIONS: Option[] = [...OSI_LAYERS].reverse().map((l) => ({ id: String(l.number), label: `Layer ${l.number}: ${l.name}` }))
const OSI_BY_ID = Object.fromEntries(OSI_LAYERS.map((l) => [l.number, l.name]))

function osiQuestion(id: string, prompt: string, layer: LayerNumber, explanation: string): Question {
  return { id, prompt, options: OSI_OPTIONS, correct: [String(layer)], explanation }
}

/* ------------------------------ mission 1: OSI Explorer ------------------------------ */

const osiExplorer: Question[] = [
  osiQuestion('app', 'Which layer defines the messages used by programs such as web browsers and name resolvers (HTTP, DNS)?', 7, 'The Application layer holds application protocols. They define message formats and meanings.'),
  osiQuestion('pres', 'Which layer deals with how data is represented: character encoding, serialization, compression and encryption?', 6, 'Presentation is a conceptual role. In TCP/IP it is carried out by application protocols and libraries.'),
  osiQuestion('sess', 'Which layer is responsible for starting, maintaining and ending a dialogue between two applications?', 5, 'Session is a conceptual role: dialogue control. In TCP/IP, applications and TCP connections provide it.'),
  osiQuestion('trans', 'Which layer delivers data between programs on two hosts, using port numbers?', 4, 'The Transport layer provides process-to-process delivery. TCP and UDP use ports to find the right program.'),
  osiQuestion('net', 'Which layer provides logical addressing and routing between networks?', 3, 'The Network layer uses IP addresses so routers can forward packets across networks.'),
  osiQuestion('link', 'Which layer frames data and uses MAC addresses for delivery on one local network?', 2, 'The Data Link layer builds frames with MAC addresses and an error-detecting trailer.'),
  osiQuestion('phys', 'Which layer transmits raw bits as electrical, optical or radio signals?', 1, 'The Physical layer moves bits over a medium. It does not interpret them.'),
]

/* ------------------------------ mission 2: Protocol Hunter ------------------------------ */

function protocolQuestion(id: string, protocol: string, layers: LayerNumber[], explanation: string): Question {
  const prompt =
    layers.length > 1
      ? `${protocol} is defined across more than one OSI layer. Select all that apply.`
      : `Which OSI layer does ${protocol} belong to?`
  return { id, prompt, options: OSI_OPTIONS, correct: layers.map(String), explanation }
}

const protocolHunter: Question[] = [
  protocolQuestion('http', 'HTTP', [7], 'HTTP is an application protocol: it defines web requests and responses.'),
  protocolQuestion('dns', 'DNS', [7], 'DNS is an application protocol for resolving names. It usually runs over UDP, sometimes TCP.'),
  protocolQuestion('tcp', 'TCP', [4], 'TCP is a transport protocol: connections, sequence numbers, acknowledgments and ports.'),
  protocolQuestion('udp', 'UDP', [4], 'UDP is a transport protocol: ports, length and checksum, with no connection or retransmission.'),
  protocolQuestion('ip', 'IP', [3], 'IP is the network-layer protocol that provides logical addressing and routing.'),
  protocolQuestion('eth', 'Ethernet', [2, 1], 'The Ethernet standards (IEEE 802.3) cover both layers: framing and MAC addressing at the Data Link layer, and signalling and cabling at the Physical layer.'),
]

/* ------------------------------ mission 3: Model Mapper ------------------------------ */

const TCPIP_OPTIONS: Option[] = [...TCPIP_LAYERS].reverse().map((l) => ({ id: l.id, label: l.id === 'link' ? 'Network Access / Link' : l.name }))

const modelMapper: Question[] = [...OSI_LAYERS].map((l) => ({
  id: `osi-${l.number}`,
  prompt: `Which TCP/IP layer does OSI Layer ${l.number} (${l.name}) correspond to?`,
  options: TCPIP_OPTIONS,
  correct: [l.tcpIp],
  explanation:
    l.number >= 5
      ? `OSI Application, Presentation and Session functions are generally handled together by application protocols and libraries, so they map to the TCP/IP Application layer. The mapping is conceptual; implementations vary.`
      : l.number === 4
        ? 'Transport maps one-to-one to the TCP/IP Transport layer.'
        : l.number === 3
          ? 'Network maps to the TCP/IP Internet layer, where IP lives.'
          : 'Data Link and Physical are usually treated together as the TCP/IP Network Access (Link) layer. Some textbooks split it into two.',
}))

/* ------------------------------ mission 4: PDU Master ------------------------------ */

const PDU_OPTIONS = opts(['Data', 'Segment', 'Datagram', 'Packet', 'Frame', 'Bits'])
const pduQ = (id: string, prompt: string, answer: number, explanation: string): Question => ({ id, prompt, options: PDU_OPTIONS, correct: [String(answer)], explanation })

const pduMaster: Question[] = [
  pduQ('app', 'What is the data unit handled by the Application, Presentation and Session layers usually called?', 0, 'Upper layers work with "data" or messages. Many protocols name their own units (an HTTP request, a DNS message).'),
  pduQ('tcp', 'What is the transport-layer data unit of TCP called?', 1, 'A TCP unit is a segment: a TCP header plus a chunk of the byte stream.'),
  pduQ('udp', 'What is the transport-layer data unit of UDP called?', 2, 'A UDP unit is a datagram. Terminology varies by protocol: TCP has segments, UDP has datagrams.'),
  pduQ('ip', 'What is the Network-layer data unit (an IP header plus its payload) called?', 3, 'An IP unit is a packet. In everyday speech "packet" is often used loosely for any unit on the network.'),
  pduQ('eth', 'What is the Data Link layer data unit, including an Ethernet header and trailer, called?', 4, 'A Layer 2 unit is a frame. Ethernet adds a header with MAC addresses and an FCS trailer.'),
  pduQ('bits', 'What does the Physical layer transmit?', 5, 'The Physical layer moves bits as signals.'),
  {
    id: 'terms',
    prompt: 'Which statement about PDU names is the most accurate?',
    options: opts([
      'Each protocol layer must use exactly one fixed name in every context',
      'Names follow common conventions, but terminology varies by protocol and context',
      '"Packet" is the only correct word for every unit on the network',
      'Frames and segments are the same thing at different speeds',
    ]),
    correct: ['1'],
    explanation: 'Conventions (segment, datagram, packet, frame, bits) are widely used, but terminology varies by protocol and context. Some documents say "packet" for any unit, and standards such as QUIC or SCTP define their own terms.',
  },
]

/* ------------------------------ mission 5: Deliver the Data ------------------------------ */

const deliverTheData: Question[] = [
  mc('router', 'What happened to the Ethernet frame when the packet went through the router?', 'The old frame was removed and a new frame, with new MAC addresses, was built for the next link', ['The same frame was forwarded unchanged', 'The frame was turned into a TCP segment', 'Only the destination IP address was rewritten'],
    'A router works at Layer 3. It strips the incoming Ethernet header and trailer, makes its decision from the IP header, then builds a brand-new frame for the next link.', 0),
  mc('same', 'Which addresses stayed the same all the way from sender to receiver?', 'The source and destination IP addresses', ['The source and destination MAC addresses', 'The frame check sequence', 'The TTL'],
    'IP addresses are end-to-end. MAC addresses only describe one link, so they change at the router.', 3),
  mc('ttl', 'What did the router change inside the IP header?', 'It lowered the TTL by one, which forced a new header checksum', ['It replaced the source IP address', 'It changed the destination port', 'It removed the IP header'],
    'Each router decrements the TTL. Because the header changed, its checksum is recomputed. Ports belong to the transport header, which the router does not touch.', 1),
  mc('order', 'In what order did the sender add headers as the message moved down the stack?', 'Transport, then Network, then Data Link', ['Data Link, then Network, then Transport', 'Network, then Transport, then Data Link', 'All headers were added at once by the Physical layer'],
    'Encapsulation goes top-down: the transport header wraps the data, the IP header wraps the segment, and the Ethernet header and trailer wrap the packet.', 2),
]

/* ------------------------------ troubleshooting cases ------------------------------ */

const caseQuestions: Record<CaseMissionId, Question[]> = {
  'fix-cable': [
    mc('cause', 'What was wrong with the network?', 'A cable was unplugged, so the link was down', ['Alice used the wrong destination IP address', "Bob's program was not listening on the port", 'The router had no route to the receiver network'],
      'With no carrier on the link, no frame can travel. Addresses and ports never even come into play.', 1),
    mc('layer', 'Which layer was affected?', 'Physical (Layer 1)', ['Network (Layer 3)', 'Transport (Layer 4)', 'Application (Layer 7)'],
      'A missing cable is a Layer 1 problem. Troubleshooting from the bottom up finds it first.', 0),
  ],
  'fix-ip': [
    mc('cause', 'What was wrong with the network?', 'Alice was sending to an address that no host owns', ['A cable was unplugged', "Bob's port was closed", "Alice's subnet did not match the router"],
      'The router found the right network, but nobody answered its ARP request for that address, so it could not deliver the packet.', 2),
    mc('layer', 'Which layer was affected?', 'Network (Layer 3)', ['Physical (Layer 1)', 'Transport (Layer 4)', 'Application (Layer 7)'],
      'A wrong destination IP address is a Layer 3 addressing problem, even though it shows up as a failed ARP request at Layer 2.', 3),
  ],
  'fix-subnet': [
    mc('cause', 'What was wrong with the network?', "Alice's address was on a different subnet from her gateway", ['The switch had no entry for Bob', "Bob's port was closed", 'The cable to the router was loose'],
      "A host can only reach a gateway inside its own subnet. Alice could not even ask for the router's MAC address.", 0),
    mc('layer', 'Which layer was affected?', 'Network (Layer 3)', ['Physical (Layer 1)', 'Data Link (Layer 2)', 'Application (Layer 7)'],
      'Subnets and gateways are part of IP addressing, which is Layer 3.', 2),
  ],
  'fix-port': [
    mc('cause', 'What was wrong with the network?', 'Nothing was listening on the destination port', ["Alice's IP address was wrong", 'A cable was damaged', 'The router dropped the packet'],
      'The segment reached the receiving host, but no program owned that port, so the host refused it. A refusal means the host is alive.', 3),
    mc('layer', 'Which layer was affected?', 'Transport (Layer 4)', ['Network (Layer 3)', 'Data Link (Layer 2)', 'Physical (Layer 1)'],
      'Ports belong to the transport layer, which is where the receiving host decided to refuse the connection.', 1),
  ],
  'fix-loss': [
    mc('cause', 'What was wrong with the network?', 'A damaged cable dropped the frame on the last link', ["Alice's subnet was wrong", 'The destination port was closed', 'The router had no route'],
      'Unlike an unplugged cable, a damaged one still carries some signal but loses frames. The loss happens below the transport layer.', 1),
    mc('layer', 'Why did Alice get no error at all?', 'Frames lost on a link give the sender no direct signal; only a missing reply reveals it', ['The router sends an error every time a frame is lost', 'UDP and TCP both retransmit instantly and hide it', 'The switch warns the sender'],
      'Loss is silent. TCP would eventually retransmit after a timeout; UDP would not. In this simulation the single segment is not retransmitted.', 2),
  ],
}

const caseMission = (id: CaseMissionId, title: string, description: string, difficulty: Difficulty, prerequisites: MissionId[], xp: number): Mission => ({
  id,
  title,
  description,
  difficulty,
  prerequisites,
  objective: 'See the failure, repair the network, deliver the message, then diagnose the problem.',
  xp,
  kind: 'case',
  challenge: { intro: 'You fixed it. Now show that you understood what was wrong.', questions: caseQuestions[id] },
})

/* ------------------------------ construction missions ------------------------------ */

const buildQuestions: Record<BuildMissionId, Question[]> = {
  'build-two-pc': [
    mc('how', 'How did your two computers exchange frames?', 'Directly over one cable, using their MAC addresses', ['Through a router, using their port numbers', 'Through the Internet, using domain names', 'Without any addresses at all'],
      'With a single cable there is nothing in between: the sender puts the other computer\'s MAC address in the Ethernet frame and the frame arrives directly.', 0),
  ],
  'build-switch': [
    mc('switch', 'What does a switch use to decide where to send a frame?', 'The destination MAC address', ['The destination port number', 'The destination domain name', 'The TTL'],
      'A switch works at Layer 2. It reads only the Ethernet header and forwards by destination MAC address.', 1),
  ],
  'config-subnet': [
    mc('subnet', 'Which devices can talk to each other without a router?', 'Devices on the same subnet', ['Any devices with different subnet masks', 'Only devices with the same hostname', 'Only devices that share a port number'],
      'A subnet is a group of addresses reachable directly at Layer 2. Moving between subnets needs a router.', 2),
  ],
  'build-router': [
    mc('router', 'Why did the message need a router to get to the other computer?', 'The computers were on different subnets, and a router forwards between networks by IP address', ['Switches cannot carry TCP', 'The router makes the cable faster', 'Different subnets use different cable colours'],
      'Hosts reach each other directly only inside one subnet. A router joins subnets: it reads the destination IP and builds a new frame for the next link.', 3),
  ],
  'diagnose-cable': [
    mc('cable', 'What happens when a port has no cable?', 'There is no link, so no frame can be sent and ARP gets no answer', ['The frame is sent anyway but slowly', 'The router sends it by another route automatically', 'The switch repairs the link'],
      'Without a cable there is no carrier signal. Layer 1 is down, so nothing above it can work, however correct the addresses are.', 1),
  ],
  'repair-ip': [
    mc('ip', 'Why did the message fail when the server had an address on a different subnet?', 'The sender had no way to reach another subnet: there was no router and no gateway', ['TCP does not work with addresses starting with 192', 'The switch dropped the frame because of its size', 'The server was switched off'],
      'The sender compared the destination with its own subnet, saw it was elsewhere, and had no gateway to send it to. Fix the address, or add a router and gateways.', 0),
  ],
}

const buildMission = (id: BuildMissionId, title: string, description: string, objective: string, difficulty: Difficulty, prerequisites: MissionId[], xp: number): Mission => ({
  id,
  title,
  description,
  difficulty,
  prerequisites,
  objective,
  xp,
  kind: 'build',
  challenge: { intro: 'You built it and it works. One question to check what you learned.', questions: buildQuestions[id] },
})

export const MISSIONS: Mission[] = [
  {
    id: 'osi-explorer',
    title: 'OSI Explorer',
    description: 'Learn what each of the seven OSI layers is responsible for.',
    difficulty: 'Easy',
    prerequisites: [],
    objective: 'Identify all seven OSI layers correctly.',
    xp: 100,
    challenge: { intro: 'Each question describes a job. Pick the OSI layer that does it.', questions: osiExplorer },
  },
  {
    id: 'protocol-hunter',
    title: 'Protocol Hunter',
    description: 'Place well-known protocols on the layer, or layers, they belong to.',
    difficulty: 'Medium',
    prerequisites: ['osi-explorer'],
    objective: 'Match HTTP, DNS, TCP, UDP, IP and Ethernet to the correct OSI layer or layers.',
    xp: 150,
    challenge: { intro: 'Some protocols span more than one layer. When the question says "select all", choose every layer that applies.', questions: protocolHunter },
  },
  {
    id: 'model-mapper',
    title: 'Model Mapper',
    description: 'Connect the seven-layer OSI model to the four-layer TCP/IP model.',
    difficulty: 'Medium',
    prerequisites: ['osi-explorer'],
    objective: 'Match each OSI layer to its TCP/IP layer.',
    xp: 150,
    challenge: { intro: 'The mapping is conceptual, and real implementations vary. These are the standard textbook correspondences.', questions: modelMapper },
  },
  {
    id: 'pdu-master',
    title: 'PDU Master',
    description: 'Name the data unit used at each layer, and learn why the names are not always consistent.',
    difficulty: 'Hard',
    prerequisites: ['protocol-hunter', 'model-mapper'],
    objective: 'Use data, segment, datagram, packet, frame and bits correctly.',
    xp: 200,
    challenge: { intro: 'PDU names are conventions that vary by protocol and context. These are the common ones.', questions: pduMaster },
  },
  {
    id: 'deliver-the-data',
    title: 'Deliver the Data',
    description: 'Send a message from one computer to another and watch it travel through the layers, a switch and a router.',
    difficulty: 'Hard',
    prerequisites: ['protocol-hunter'],
    objective: 'Transmit a message to the receiver, follow it to the final step, then answer the debrief questions.',
    xp: 250,
    kind: 'journey',
    challenge: { intro: 'You followed a real simulated packet. Now show what you saw.', questions: deliverTheData },
  },
  caseMission('fix-cable', 'Case: The Silent Link', 'A message vanishes without any error. Find the broken link and repair it.', 'Medium', ['deliver-the-data'], 150),
  caseMission('fix-ip', 'Case: Wrong Door', 'The router cannot deliver a packet. Find the bad address and correct it.', 'Medium', ['fix-cable'], 150),
  caseMission('fix-subnet', 'Case: Lost on the Wrong Street', 'A computer cannot reach its gateway. Find the subnet mistake.', 'Hard', ['fix-ip'], 200),
  caseMission('fix-port', 'Case: Nobody Home', 'The receiver refuses the message. Find the port mismatch.', 'Hard', ['fix-subnet'], 200),
  caseMission('fix-loss', 'Case: The Leaky Cable', 'Frames disappear on the last link. Find the damaged cable and replace it.', 'Hard', ['fix-port'], 250),
  buildMission('build-two-pc', 'Build: Two Computers', 'Place two computers in the Construction Yard and join them with a cable.', 'Connect two computers, give them addresses on one subnet, and deliver a test message.', 'Easy', ['protocol-hunter'], 100),
  buildMission('build-switch', 'Build: Through a Switch', 'Connect two computers through an Ethernet switch.', 'Connect two computers to a switch and deliver a message through it.', 'Easy', ['build-two-pc'], 100),
  buildMission('config-subnet', 'Build: One Subnet', 'Put three computers on the same subnet and make sure they can all talk.', 'Configure three computers on one subnet so that every pair can exchange a message.', 'Medium', ['build-switch'], 150),
  buildMission('build-router', 'Build: Two Subnets and a Router', 'Join two subnets with a router and configure the gateways.', 'Deliver a message between hosts on two different subnets through a router.', 'Hard', ['config-subnet'], 250),
  buildMission('diagnose-cable', 'Build: Diagnose a Cable', 'A pre-built network cannot deliver a message. Find the disconnected cable.', 'Find the missing link in the pre-built network, repair it and deliver the message.', 'Medium', ['build-router'], 200),
  buildMission('repair-ip', 'Build: Repair an IP', 'A pre-built network has an incorrect IP configuration. Repair it.', 'Find the configuration mistake in the pre-built network, repair it and deliver the message.', 'Hard', ['diagnose-cable'], 200),
]

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m])) as Record<MissionId, Mission>

/* ------------------------------ floor challenges ------------------------------ */

export const FLOOR_XP = 25
const FLOOR_POS: Record<LayerNumber, [number, number]> = { 1: [2, 0], 2: [1, 3], 3: [3, 1], 4: [0, 2], 5: [2, 1], 6: [1, 0], 7: [3, 2] }

function floor(layer: LayerNumber, intro: string, a: [string, string, [string, string, string], string], b: [string, string, [string, string, string], string]): FloorChallenge {
  const [pa, pb] = FLOOR_POS[layer]
  return {
    layer,
    xp: FLOOR_XP,
    challenge: { intro, questions: [mc('a', a[0], a[1], a[2], a[3], pa), mc('b', b[0], b[1], b[2], b[3], pb)] },
  }
}

export const FLOOR_CHALLENGES: FloorChallenge[] = [
  floor(1, 'Prove you understand Layer 1 to unlock Layer 2.',
    ['What does the Physical layer transmit?', 'Raw bits as signals', ['IP packets with addresses', 'TCP segments with ports', 'HTTP messages'], 'Layer 1 carries bits as electrical, optical or radio signals.'],
    ['Which of these belongs to Layer 1?', 'A fiber-optic cable and its signalling', ['An IPv4 address', 'A TCP port', 'A DNS query'], 'Cables, connectors and signal encoding are physical-layer concerns.']),
  floor(2, 'Prove you understand Layer 2 to unlock Layer 3.',
    ['What does an Ethernet switch use to decide where to forward a frame?', 'The destination MAC address', ['The destination IP address', 'The TCP port number', 'The HTTP method'], 'Switches are Layer 2 devices and learn which port each MAC address is on.'],
    ['What is the purpose of the Ethernet FCS trailer?', 'To let the receiver detect a corrupted frame', ['To choose the next router', 'To encrypt the payload', 'To open a TCP connection'], 'The FCS is a CRC-32. A receiver discards frames whose check fails.']),
  floor(3, 'Prove you understand Layer 3 to unlock Layer 4.',
    ['Which address do routers use to forward a packet toward its destination network?', 'The destination IP address', ['The source MAC address', 'The destination port', 'The Ethernet FCS'], 'Routers forward by destination IP address using a routing table.'],
    ['What does the IP TTL field prevent?', 'Packets circulating forever in a routing loop', ['Packets being read by other hosts', 'Packets being corrupted', 'Packets using UDP'], 'Each router decreases the TTL and discards the packet when it reaches 0.']),
  floor(4, 'Prove you understand Layer 4 to unlock Layer 5.',
    ['Which header fields let the receiving host pick the right program?', 'Source and destination port numbers', ['Source and destination MAC addresses', 'The IP TTL', 'The Ethernet type'], 'Ports identify the application endpoint on a host.'],
    ['Which transport protocol numbers data, acknowledges it and retransmits lost segments?', 'TCP', ['UDP', 'ARP', 'Ethernet'], 'TCP provides reliability. UDP does not retransmit.']),
  floor(5, 'Prove you understand Layer 5 to unlock Layer 6.',
    ['What is the conceptual role of the Session layer?', 'Starting, maintaining and ending a dialogue between applications', ['Routing packets between networks', 'Converting bits to signals', 'Assigning MAC addresses'], 'Session is dialogue control. It is a role, not a universal header.'],
    ['In TCP/IP systems, who mostly provides session functions?', 'Application protocols and libraries, with TCP connections underneath', ['A separate Session header added by every host', 'The Ethernet switch', 'The physical cable'], 'There is no universal Session PDU. Cookies, tokens, RPC state and TCP connections do the work.']),
  floor(6, 'Prove you understand Layer 6 to unlock Layer 7.',
    ['Which task is a Presentation-layer role?', 'Encoding, serialization, compression or encryption of data', ['Choosing a route', 'Detecting frame corruption', 'Assigning ports'], 'Presentation is about representing data in a form both ends understand.'],
    ['Does TCP/IP define a separate universal Presentation header?', 'No: these functions are handled by application protocols and libraries', ['Yes: every packet carries a Presentation header', 'Yes: it sits between IP and Ethernet', 'Yes: UDP provides it'], 'TLS, UTF-8 and JSON are examples handled by software above the transport layer.']),
  floor(7, 'Finish the tower by proving you understand Layer 7.',
    ['Which protocol defines web requests such as GET and POST?', 'HTTP', ['ARP', 'UDP', 'Ethernet'], 'HTTP is an application protocol, usually carried over TCP.'],
    ['Which application protocol resolves names such as example.com to IP addresses?', 'DNS', ['ICMP', 'TCP', 'CRC'], 'DNS answers queries about names, typically over UDP port 53.']),
]

export const FLOOR_CHALLENGE_BY_LAYER = Object.fromEntries(FLOOR_CHALLENGES.map((f) => [f.layer, f])) as Record<LayerNumber, FloorChallenge>
export const floorChallengeId = (layer: LayerNumber): ChallengeId => `floor-${layer}`
export const OSI_NAME = (n: number): string => OSI_BY_ID[n] ?? String(n)
