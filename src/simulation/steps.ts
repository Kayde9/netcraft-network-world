import { formatMac, ipToString, networkCidr } from './addressing'
import { extractPayload } from './application'
import { concat, hex, utf8Decode } from './bytes'
import { applyFault, type Environment } from './faults'
import {
  ETH_HEADER_LEN,
  FCS_LEN,
  ethFields,
  fcsFields,
  parseEthernetFrame,
  parseIpv4,
  parseTcpSegment,
  parseUdpDatagram,
  tcpFlagNames,
  type ParsedFrame,
} from './headers'
import { OSI_BY_NUMBER } from './layers'
import { appView, buildPacket, buildParts, ipView, transportView, type BuiltPacket } from './packet'
import { hasErrors, validateConfig } from './validation'
import type {
  FailureInfo,
  FaultId,
  HeaderField,
  HeaderView,
  LayerNumber,
  LinkId,
  LinkState,
  PduType,
  SimulationConfig,
  SimulationResult,
  SimulationStep,
} from './types'

const ROUTER_LAN_IF = 'eth0'
const ROUTER_WAN_IF = 'eth1'

function pduFor(layer: LayerNumber, transport: 'TCP' | 'UDP'): PduType {
  if (layer >= 5) return 'Data'
  if (layer === 4) return transport === 'TCP' ? 'Segment' : 'Datagram'
  if (layer === 3) return 'Packet'
  if (layer === 2) return 'Frame'
  return 'Bits'
}

function links(a: LinkState = 'idle', b: LinkState = 'idle', c: LinkState = 'idle'): Record<LinkId, LinkState> {
  return { 'sender-switch': a, 'switch-router': b, 'router-receiver': c }
}

type Draft = Omit<SimulationStep, 'index' | 'layerName' | 'pduType' | 'payloadText' | 'status' | 'details' | 'links'> &
  Partial<Pick<SimulationStep, 'status' | 'details' | 'links'>>

function checkField(name: string, passed: boolean, detail: string): HeaderField {
  return { name, value: passed ? 'PASS' : 'FAIL', description: detail }
}

export function flipBit(bytes: Uint8Array, index: number, bit = 0): Uint8Array {
  const copy = bytes.slice()
  copy[index] ^= 1 << bit
  return copy
}

export function runSimulation(userConfig: SimulationConfig, fault?: FaultId, env?: Environment): SimulationResult {
  const applied = applyFault(userConfig, fault, env)
  const config = applied.config
  const issues = validateConfig(config)

  if (hasErrors(issues)) {
    if (fault === 'invalid-config') return invalidConfigResult(config, issues, applied.overrides)
    return { config, steps: [], issues, overrides: applied.overrides }
  }

  const p = buildPacket(config)
  const a = p.addressing
  const steps: SimulationStep[] = []
  let failure: FailureInfo | undefined

  const push = (d: Draft): SimulationStep => {
    const step: SimulationStep = {
      ...d,
      index: steps.length,
      layerName: OSI_BY_NUMBER[d.layer].name,
      pduType: pduFor(d.layer, config.transport),
      payloadText: p.app.payloadText,
      status: d.status ?? 'ok',
      details: d.details ?? [],
      links: d.links ?? links(),
    }
    steps.push(step)
    return step
  }
  const done = (): SimulationResult => ({ config, steps, issues, failure, overrides: applied.overrides })

  const sender = config.senderName.trim()
  const receiver = config.receiverName.trim()
  const proto = config.appProtocol
  const isTcp = config.transport === 'TCP'
  const srcNet = networkCidr(p.parsed.src)
  const dstNet = networkCidr(p.parsed.dst)
  const packetBits = p.frame1.length * 8

  /* ---------------------------- Sender stack ---------------------------- */

  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 7,
    title: `${sender}: Application layer`,
    operation: proto === 'HTTP' ? 'Create an HTTP POST request that carries the message' : proto === 'DNS' ? 'Create a DNS query for the domain name' : 'Prepare the plain text message',
    header: appView(p),
    parts: buildParts(p, 'app'),
    bytes: p.app.bytes,
    wire: p.app.wireText,
    explanation: `The application builds a ${proto === 'TEXT' ? 'plain text' : proto} message. This is the original payload ("${p.app.payloadText}") and the only layer that understands its meaning.`,
    details: [p.app.summary, `Message size: ${p.app.bytes.length} bytes.`],
  })

  const chars = Array.from(p.app.payloadText).length
  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 6,
    title: `${sender}: Presentation layer`,
    operation: 'Encode the message as UTF-8 bytes (no compression or encryption)',
    header: {
      title: 'Presentation processing (no header added)',
      layer: 6,
      byteLength: 0,
      fields: [
        { name: 'Character encoding', value: 'UTF-8', description: 'Text characters are converted into a byte sequence both ends agree on.' },
        { name: 'Payload size', value: `${chars} characters, ${new TextEncoder().encode(p.app.payloadText).length} bytes`, description: 'Non-ASCII characters take more than one byte in UTF-8.' },
        { name: 'Compression', value: 'None', description: 'Not used in this simulation.' },
        { name: 'Encryption', value: 'None', description: `Plain ${proto === 'TEXT' ? 'text' : proto}; adding TLS would encrypt the data at this layer's function.` },
      ],
    },
    parts: buildParts(p, 'app'),
    bytes: p.app.bytes,
    explanation: 'The presentation function converts data into a common representation. No header is added; the data stays the same size.',
    details: ['In the TCP/IP model this work is done by the application protocol and its libraries (for example a TLS library), not by a separate layer.'],
  })

  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 5,
    title: `${sender}: Session layer`,
    operation: 'Associate the data with a communication session (socket)',
    header: {
      title: 'Session context (no header added)',
      layer: 5,
      byteLength: 0,
      fields: [
        { name: 'Local endpoint', value: `${config.srcIp}:${config.srcPort}`, description: 'The sender-side socket that will own this conversation.' },
        { name: 'Remote endpoint', value: `${config.dstIp}:${config.dstPort}`, description: 'The server socket being addressed.' },
        {
          name: 'Session model',
          value: proto === 'HTTP' ? 'Client request, server response' : proto === 'DNS' ? 'Stateless query; reply matched by transaction ID' : 'One message, no reply modelled',
          description: 'How the dialogue is tracked by the application.',
        },
        { name: 'Session header', value: 'None', description: 'TCP/IP does not define a separate session PDU; the session is state kept by the application and transport.' },
      ],
    },
    parts: buildParts(p, 'app'),
    bytes: p.app.bytes,
    explanation: 'The session function tracks which conversation this data belongs to. Here that is simply the socket pair, so the data is unchanged.',
    details: ['In TCP/IP, session management is carried out by applications (cookies, tokens, RPC state) and the transport layer (connections).'],
  })

  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 4,
    title: `${sender}: Transport layer`,
    operation: isTcp ? 'Add a TCP header (ports, sequence numbers, checksum)' : 'Add a UDP header (ports, length, checksum)',
    header: transportView(p),
    parts: buildParts(p, 'segment'),
    bytes: p.segment,
    explanation: isTcp
      ? 'TCP identifies the sending and receiving applications by port and numbers the bytes so the receiver can order data, detect loss and acknowledge receipt.'
      : 'UDP identifies the applications by port and adds a length and checksum. It is connectionless: no handshake, ordering or retransmission.',
    details: [
      isTcp
        ? 'Simplification: one data segment (PSH, ACK) is shown as if the three-way handshake had already completed; the handshake itself is not simulated.'
        : 'No handshake is needed: the datagram is sent immediately.',
      `Checksum covers a pseudo-header (source IP, destination IP, protocol ${isTcp ? 6 : 17}, length), the transport header and the payload.`,
    ],
  })

  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 3,
    title: `${sender}: Network layer`,
    operation: 'Add an IPv4 header with source and destination IP addresses',
    header: ipView(p.ip1.header),
    parts: buildParts(p, 'packet'),
    bytes: p.packet1,
    explanation: 'IP gives the packet a logical source and destination address that stay the same across every network it crosses, and sets a TTL to prevent endless forwarding.',
    details: [
      `Routing decision: ${config.dstIp} is not inside ${srcNet}, so the packet is sent to the default gateway ${a.gatewayLan}.`,
      `Header checksum ${hex(p.ip1.header.checksum, 4)} is computed over the 20-byte header.`,
    ],
  })

  const fcs1 = parseEthernetFrame(p.frame1)!
  const pad = p.frame1.length - ETH_HEADER_LEN - FCS_LEN - p.packet1.length
  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 2,
    title: `${sender}: Data Link layer`,
    operation: 'Add an Ethernet header (MAC addresses) and a CRC-32 trailer',
    header: {
      title: 'Ethernet II header + FCS trailer',
      layer: 2,
      byteLength: ETH_HEADER_LEN + FCS_LEN,
      fields: [...ethFields(p.eth1), ...fcsFields(fcs1.fcsReceived)],
    },
    parts: buildParts(p, 'frame', p.frame1),
    bytes: p.frame1,
    explanation: 'The frame is addressed to the next device on this local network, the router, not to the final receiver. The FCS lets the next hop detect corruption.',
    details: [
      `ARP (simulated cache): next hop ${a.gatewayLan} resolves to MAC ${a.routerLanMac}.`,
      `The destination IP (${config.dstIp}) is unchanged, but the destination MAC is the router's interface ${ROUTER_LAN_IF}.`,
      ...(pad > 0 ? [`The payload is shorter than 46 bytes, so ${pad} zero padding bytes were added to reach the Ethernet minimum.`] : []),
    ],
  })

  push({
    phase: 'encapsulation',
    device: 'sender',
    layer: 1,
    title: `${sender}: Physical layer`,
    operation: 'Convert the frame into bits and transmit it on the medium',
    header: {
      title: 'Physical transmission',
      layer: 1,
      byteLength: 0,
      fields: [
        { name: 'Bits transmitted', value: `${packetBits} bits (${p.frame1.length} bytes)`, description: 'The whole frame. Ethernet transmits each byte least-significant bit first.' },
        { name: 'Preamble + SFD', value: '7 bytes 10101010 + 10101011', description: 'Added by the NIC for clock synchronization; not part of the frame itself.' },
        { name: 'Signal encoding (simulated)', value: '100BASE-TX: 4B/5B + MLT-3', description: 'Example line coding for Fast Ethernet over twisted pair.' },
        { name: 'Inter-frame gap', value: '96 bit times', description: 'Idle time the sender leaves before the next frame.' },
      ],
    },
    parts: buildParts(p, 'frame', p.frame1),
    bytes: p.frame1,
    explanation: 'The NIC turns the frame into signals on the cable. No header is added at this layer; it only moves bits.',
    details: ['The preamble and inter-frame gap are shown for completeness and are not part of the byte view.'],
  })

  /* ------------------------------ Switch ------------------------------ */

  push({
    phase: 'transit',
    device: 'switch',
    layer: 2,
    title: 'Switch: Layer 2 forwarding',
    operation: 'Learn the source MAC, look up the destination MAC and forward the frame',
    header: { title: 'Ethernet header examined by the switch', layer: 2, byteLength: ETH_HEADER_LEN, fields: ethFields(p.eth1) },
    parts: buildParts(p, 'frame', p.frame1),
    bytes: p.frame1,
    explanation: 'A switch reads only the Ethernet header. It forwards the frame out of the one port where the destination MAC was learned, and never changes the frame.',
    details: [
      `MAC table: ${a.senderMac} learned on port 1 (from this frame's source address).`,
      `MAC table: ${a.routerLanMac} known on port 2 (learned earlier from the router's ARP reply, simulated). The frame is forwarded out of port 2 only.`,
      'IP addresses, ports and payload are not inspected by a Layer 2 switch.',
    ],
    links: links('ok'),
  })

  /* ------------------------------ Router ------------------------------ */

  const inFrame = parseEthernetFrame(p.frame1)!
  const inIp = parseIpv4(inFrame.payload)!
  const ttlBefore = inIp.header.ttl
  const ttlAfter = ttlBefore - 1
  const routing = {
    destination: config.dstIp,
    matchedRoute: `${dstNet} (directly connected)`,
    egressInterface: `${ROUTER_WAN_IF} (${a.gatewayWan})`,
    nextHop: `${config.dstIp} (on-link)`,
    ttlBefore,
    ttlAfter,
  }

  // Either the wrong-IP scenario, or the typed address is simply not the one the receiver owns.
  if (fault === 'wrong-destination-ip' || applied.actualReceiverIp !== config.dstIp) {
    push({
      phase: 'transit',
      device: 'router',
      layer: 3,
      title: 'Router: next-hop resolution failed',
      operation: `Route the packet to ${config.dstIp}, then resolve its MAC address with ARP`,
      header: { ...ipView({ ...p.ip1.header, ttl: ttlAfter }), title: 'IPv4 header (after TTL decrement)' },
      parts: buildParts(p, 'packet'),
      bytes: p.packet1,
      explanation: `The route lookup succeeds because ${config.dstIp} belongs to ${dstNet}, but no device on that network owns the address, so the router cannot build a frame to send it in.`,
      details: [
        `Frame accepted on ${ROUTER_LAN_IF}: destination MAC matches the router (${a.routerLanMac}) and the FCS is valid.`,
        `Route lookup: ${dstNet} is directly connected via ${ROUTER_WAN_IF}.`,
        `ARP request on ${ROUTER_WAN_IF}: "Who has ${config.dstIp}? Tell ${a.gatewayWan}" sent to ff:ff:ff:ff:ff:ff.`,
        `No ARP reply is received (the real receiver is ${applied.actualReceiverIp}), so no destination MAC can be found. The router discards the packet.`,
        `The router returns ICMP Destination Host Unreachable (type 3, code 1) to ${config.srcIp}.`,
      ],
      status: 'error',
      routing,
      links: links('ok', 'ok', 'idle'),
    })
    failure = failureInfo('wrong-destination-ip', steps.length - 1, p, applied.actualReceiverIp, applied.listeningPort)
    return done()
  }

  push({
    phase: 'transit',
    device: 'router',
    layer: 3,
    title: 'Router: Layer 3 forwarding',
    operation: 'Remove the old frame, route by destination IP, decrement TTL, build a new frame',
    header: { ...ipView(p.ip2.header), title: 'IPv4 header (after forwarding)' },
    parts: buildParts(p, 'frame', p.frame2),
    bytes: p.frame2,
    explanation: 'The router discards the incoming Ethernet frame, makes a forwarding decision from the IP header, and wraps the same packet in a brand-new Ethernet frame for the next network.',
    details: [
      `Frame accepted on ${ROUTER_LAN_IF}: destination MAC ${a.routerLanMac} is this interface and the FCS check ${inFrame.fcsOk ? 'passed' : 'failed'}; the Ethernet header and trailer are removed.`,
      `Route lookup for ${config.dstIp}: matches ${dstNet}, directly connected via ${ROUTER_WAN_IF} (${a.gatewayWan}).`,
      `TTL decremented ${ttlBefore} to ${ttlAfter}; the IP header checksum is recomputed (${hex(p.ip1.header.checksum, 4)} becomes ${hex(p.ip2.header.checksum, 4)}).`,
      `ARP (simulated cache): ${config.dstIp} resolves to ${a.receiverMac}.`,
      `New Ethernet header: source ${a.routerWanMac}, destination ${a.receiverMac}. A new FCS is calculated.`,
      'Source IP, destination IP and the transport segment are unchanged. Only the Layer 2 addresses, TTL, IP checksum and FCS are rebuilt.',
    ],
    routing,
    links: links('ok', 'ok', 'idle'),
  })

  let received = p.frame2
  if (fault === 'packet-loss') {
    push({
      phase: 'transit',
      device: 'router',
      onLink: 'router-receiver',
      layer: 1,
      title: 'Link: Router to Receiver',
      operation: 'Frame lost in transit',
      header: { title: 'Link status', layer: 1, byteLength: 0, fields: [{ name: 'Delivery', value: 'Frame lost', description: 'The frame never reaches the receiver\'s NIC.' }, { name: 'Frame length', value: `${p.frame2.length} bytes`, description: 'The size of the frame that was transmitted.' }] },
      parts: buildParts(p, 'frame', p.frame2),
      bytes: p.frame2,
      explanation: 'The frame is dropped on this link (congestion, a bad cable or interference). Neither the router nor the receiver gets any signal that it was lost.',
      details: ['Rule: the first transmission on this link is always dropped in this scenario.'],
      status: 'dropped',
      links: links('ok', 'ok', 'lost'),
    })
    failure = failureInfo('packet-loss', steps.length - 1, p, applied.actualReceiverIp, applied.listeningPort)
    return done()
  }
  if (fault === 'corrupted-frame') {
    received = flipBit(p.frame2, ETH_HEADER_LEN + p.packet2.length - 1, 0)
  }
  const linkOut: LinkState = fault === 'corrupted-frame' ? 'corrupt' : 'ok'
  const allLinks = links('ok', 'ok', linkOut)

  /* --------------------------- Receiver stack --------------------------- */

  push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 1,
    title: `${receiver}: Physical layer`,
    operation: 'Receive the signal and recover the bits',
    header: {
      title: 'Physical reception',
      layer: 1,
      byteLength: 0,
      fields: [
        { name: 'Bits received', value: `${received.length * 8} bits (${received.length} bytes)`, description: 'Signals on the cable are sampled back into bits.' },
        { name: 'Preamble + SFD', value: 'Detected and removed', description: 'Used only to synchronize the receiver clock.' },
      ],
    },
    parts: buildParts(p, 'frame', received),
    bytes: received,
    explanation: 'The NIC turns the signal back into bits and hands a frame to the Data Link layer. The physical layer cannot tell whether any bit was altered.',
    details: fault === 'corrupted-frame' ? ['Interference on the link has flipped one bit. The physical layer cannot detect this; the next layer will.'] : [],
    links: allLinks,
  })

  const rxFrame: ParsedFrame = parseEthernetFrame(received)!
  const macOk = formatMac(rxFrame.header.dst) === a.receiverMac
  const rxFrameFields: HeaderField[] = [
    ...ethFields(rxFrame.header),
    ...fcsFields(rxFrame.fcsReceived, rxFrame.fcsComputed),
    checkField('FCS check', rxFrame.fcsOk, 'Received FCS compared with the CRC-32 the receiver computed over the received bytes.'),
    checkField('Destination MAC check', macOk, 'The frame is processed only if the destination MAC is this interface, broadcast or a subscribed multicast.'),
  ]
  const l2 = push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 2,
    title: `${receiver}: Data Link layer`,
    operation: rxFrame.fcsOk ? 'Verify the FCS, check the destination MAC, remove the Ethernet header and trailer' : 'FCS verification failed: discard the frame',
    header: { title: 'Ethernet II header + FCS trailer', layer: 2, byteLength: ETH_HEADER_LEN + FCS_LEN, fields: rxFrameFields },
    parts: buildParts(p, 'frame', received),
    bytes: received,
    explanation: rxFrame.fcsOk
      ? 'Decapsulation starts here: the frame is verified, its Layer 2 header and trailer are removed, and the packet inside is passed up to the Network layer.'
      : `The CRC-32 computed over the received bytes (${hex(rxFrame.fcsComputed, 8)}) differs from the FCS in the frame (${hex(rxFrame.fcsReceived, 8)}), so the frame is corrupted and is silently discarded.`,
    details: rxFrame.fcsOk
      ? [`Source MAC ${formatMac(rxFrame.header.src)} is the router's ${ROUTER_WAN_IF}, not the original sender's MAC: Layer 2 addresses only describe one hop.`]
      : ['No error message is sent back. Ethernet does not retransmit; recovery is left to higher layers (TCP) or to the application.'],
    status: rxFrame.fcsOk ? 'ok' : 'error',
    links: allLinks,
  })
  if (!rxFrame.fcsOk) {
    failure = failureInfo('corrupted-frame', l2.index, p, applied.actualReceiverIp, applied.listeningPort, rxFrame)
    return done()
  }

  const rxIp = parseIpv4(rxFrame.payload)!
  const ipDstOk = ipToString(rxIp.header.dst) === applied.actualReceiverIp
  push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 3,
    title: `${receiver}: Network layer`,
    operation: 'Verify the header checksum and destination IP, then remove the IPv4 header',
    header: {
      title: 'IPv4 header',
      layer: 3,
      byteLength: 20,
      fields: [
        ...ipView(rxIp.header).fields,
        checkField('Header checksum check', rxIp.checksumOk, `Recomputed checksum is ${hex(rxIp.computedChecksum, 4)}.`),
        checkField('Destination IP check', ipDstOk, `The destination ${ipToString(rxIp.header.dst)} must be one of this host's addresses.`),
      ],
    },
    parts: buildParts(p, 'packet'),
    bytes: rxFrame.payload.slice(0, rxIp.header.totalLength),
    explanation: `The destination IP matches this host, so the packet is accepted. The IP header is removed and the segment is handed to ${config.transport}, chosen by the protocol field (${rxIp.header.protocol}).`,
    details: [
      `TTL is now ${rxIp.header.ttl}: the packet crossed one router.`,
      ...(pad > 0 ? ['Ethernet padding bytes after the IP Total Length are discarded here.'] : []),
    ],
    links: allLinks,
  })

  const tcp = isTcp ? parseTcpSegment(rxIp.payload, rxIp.header.src, rxIp.header.dst)! : null
  const udp = !isTcp ? parseUdpDatagram(rxIp.payload, rxIp.header.src, rxIp.header.dst)! : null
  const rx = (tcp ?? udp)!
  const portOk = rx.header.dstPort === applied.listeningPort
  const transportHeaderView: HeaderView = {
    ...transportView(p, rx.header),
    fields: [
      ...transportView(p, rx.header).fields,
      checkField('Checksum check', rx.checksumOk, `Recomputed over the pseudo-header, header and payload: ${hex(rx.computedChecksum, 4)}.`),
      checkField('Listening socket check', portOk, `A process must be listening on ${config.transport} port ${rx.header.dstPort}. This receiver listens on ${applied.listeningPort}.`),
    ],
  }
  const l4 = push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 4,
    title: `${receiver}: Transport layer`,
    operation: portOk ? `Verify the checksum, find the socket for port ${rx.header.dstPort}, remove the ${config.transport} header` : `No socket is listening on ${config.transport} port ${rx.header.dstPort}`,
    header: transportHeaderView,
    parts: buildParts(p, 'segment'),
    bytes: rxIp.payload,
    explanation: portOk
      ? `The destination port selects the receiving application. After the ${isTcp ? 'TCP' : 'UDP'} header is removed, the application data is delivered.`
      : isTcp
        ? `The segment is valid, but no process is listening on port ${rx.header.dstPort}. The receiving TCP stack refuses the connection by replying with a segment that has the RST flag set.`
        : `The datagram is valid, but no process is listening on port ${rx.header.dstPort}. UDP has no way to refuse, so the receiving IP stack sends an ICMP "port unreachable" message.`,
    details: portOk
      ? [isTcp ? `Flags: ${tcpFlagNames(tcp!.header.flags)}. The receiver would acknowledge the data (ACK not simulated).` : 'UDP delivers the datagram as-is; no acknowledgment is generated.']
      : isTcp
        ? [`Reply (simulated): TCP RST, ACK from ${config.dstIp}:${rx.header.dstPort} to ${config.srcIp}:${rx.header.srcPort}.`]
        : [`Reply (simulated): ICMP Destination Unreachable, type 3 code 3 (port unreachable), from ${config.dstIp} to ${config.srcIp}.`],
    status: portOk ? 'ok' : 'error',
    links: allLinks,
  })
  if (!portOk) {
    failure = failureInfo('closed-port', l4.index, p, applied.actualReceiverIp, applied.listeningPort)
    return done()
  }

  const appBytes = rx.payload
  push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 5,
    title: `${receiver}: Session layer`,
    operation: 'Deliver the data to the application socket',
    header: {
      title: 'Session context (no header)',
      layer: 5,
      byteLength: 0,
      fields: [
        { name: 'Socket', value: `${config.transport} ${config.dstIp}:${rx.header.dstPort}`, description: 'The local socket that receives the data.' },
        { name: 'Peer', value: `${config.srcIp}:${rx.header.srcPort}`, description: 'Where any reply will be sent.' },
        { name: 'Bytes delivered', value: `${appBytes.length} bytes`, description: 'Length of the data handed up.' },
      ],
    },
    parts: buildParts(p, 'app'),
    bytes: appBytes,
    explanation: 'The data is matched with the conversation it belongs to. No header is removed at this layer.',
    details: ['As on the sender, TCP/IP leaves session handling to the application and transport layers.'],
    links: allLinks,
  })

  const decoded = utf8Decode(appBytes)
  push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 6,
    title: `${receiver}: Presentation layer`,
    operation: 'Decode the UTF-8 bytes back into text',
    header: {
      title: 'Presentation processing (no header)',
      layer: 6,
      byteLength: 0,
      fields: [
        { name: 'Character encoding', value: 'UTF-8', description: 'Bytes are interpreted using the encoding agreed with the sender.' },
        { name: 'Decoded length', value: `${Array.from(decoded).length} characters from ${appBytes.length} bytes`, description: 'Result of the decoding.' },
        { name: 'Decryption / decompression', value: 'None', description: 'Nothing was applied by the sender.' },
      ],
    },
    parts: buildParts(p, 'app'),
    bytes: appBytes,
    explanation: 'The bytes are converted back into a representation the application understands.',
    details: [],
    links: allLinks,
  })

  const recovered = extractPayload(config, appBytes)
  const matches = recovered === p.app.payloadText
  push({
    phase: 'decapsulation',
    device: 'receiver',
    layer: 7,
    title: `${receiver}: Application layer`,
    operation: proto === 'HTTP' ? 'Parse the HTTP request and read the message body' : proto === 'DNS' ? 'Parse the DNS query and read the question name' : 'Read the plain text message',
    header: {
      title: `${p.app.title} (received)`,
      layer: 7,
      byteLength: appBytes.length,
      fields: [
        ...p.app.fields,
        { name: 'Recovered payload', value: recovered ?? '(could not parse)', description: 'Extracted from the received bytes.' },
        checkField('Matches original payload', matches, 'Byte-for-byte comparison of the recovered payload with what the sender typed.'),
      ],
    },
    parts: buildParts(p, 'app'),
    bytes: appBytes,
    wire: p.app.wireText,
    explanation: `The receiving ${proto === 'TEXT' ? 'program' : proto + ' server'} reads the data and gets the original payload "${recovered ?? ''}". Every header added by the sender has been removed in reverse order.`,
    details: [
      matches ? 'The recovered payload is identical to the original payload.' : 'The recovered payload differs from the original payload.',
      proto === 'HTTP' ? 'A real server would now send an HTTP response back through the same stack (not simulated).' : proto === 'DNS' ? 'A real resolver would now look up the record and send a DNS response (not simulated).' : 'The receiving program now has the message. Any reply would travel back through the same stack (not simulated).',
    ],
    links: allLinks,
  })

  return done()
}

/* ----------------------------- failure texts ----------------------------- */

function failureInfo(
  id: FaultId,
  stepIndex: number,
  p: BuiltPacket,
  actualIp: string,
  listeningPort: number,
  frame?: ParsedFrame,
): FailureInfo {
  const c = p.config
  const tcp = c.transport === 'TCP'
  switch (id) {
    case 'wrong-destination-ip':
      return {
        faultId: id,
        stepIndex,
        device: 'router',
        failurePoint: `Router, ${ROUTER_WAN_IF}: ARP for ${c.dstIp} gets no reply`,
        affectedLayer: 'Network (Layer 3): wrong logical address, which surfaces as an ARP failure at Data Link (Layer 2)',
        symptom: `The request times out or the router returns "Destination Host Unreachable" (ICMP type 3, code 1). The real receiver ${actualIp} never sees the packet, so no application error appears there.`,
        troubleshooting: [
          `Compare the address used (${c.dstIp}) with the host's actual address (${actualIp}); check DNS results or typed configuration.`,
          `Run ping and traceroute from the sender: replies stop at the router, which means routing worked but the last hop failed.`,
          `On the router, inspect the ARP table: an incomplete entry for ${c.dstIp} confirms nobody answered.`,
          'Correct the destination address and retry.',
        ],
      }
    case 'closed-port':
      return {
        faultId: id,
        stepIndex,
        device: 'receiver',
        failurePoint: `Receiver, transport layer: no socket listening on ${c.transport} port ${c.dstPort}`,
        affectedLayer: 'Transport (Layer 4)',
        symptom: tcp
          ? `"Connection refused": the receiver answers with a TCP RST. The sender fails immediately instead of waiting for a timeout.`
          : `The receiver returns ICMP "port unreachable" (type 3, code 3). A UDP application may only notice this as an error on its next receive or as a timeout.`,
        troubleshooting: [
          `Confirm the service is running and bound to port ${listeningPort} (for example with netstat -an or ss -lntu on the receiver).`,
          `Check that the client uses the right port (${c.dstPort} was used; the service listens on ${listeningPort}).`,
          'Check host firewall rules: a firewall that drops silently would cause a timeout instead of a refusal.',
        ],
      }
    case 'packet-loss':
      return {
        faultId: id,
        stepIndex,
        device: 'router',
        failurePoint: 'Link between Router and Receiver: the frame never arrives',
        affectedLayer: 'Physical (Layer 1) / Data Link (Layer 2) medium. Recovery is the job of Transport (Layer 4) or the application.',
        symptom: tcp
          ? 'No acknowledgment returns, so TCP retransmits the segment after its retransmission timeout (typically starting around 1 second), with slowdowns and stalls visible to the user.'
          : `UDP does not retransmit. The datagram is simply gone; the ${c.appProtocol} client only notices when its own timer expires and it decides to retry.`,
        troubleshooting: [
          'Run a ping with many packets and look at the percentage of loss.',
          'Inspect interface counters on the router and the receiver for errors, drops and duplex mismatches.',
          'Check cabling, ports and link utilization; replace suspect cables or transceivers.',
          'Use traceroute or mtr to find the first hop where loss appears.',
        ],
      }
    case 'corrupted-frame':
      return {
        faultId: id,
        stepIndex,
        device: 'receiver',
        failurePoint: `Receiver NIC: FCS mismatch (frame has ${hex(frame?.fcsReceived ?? 0, 8)}, computed ${hex(frame?.fcsComputed ?? 0, 8)})`,
        affectedLayer: 'Data Link (Layer 2)',
        symptom: tcp
          ? 'The frame is silently discarded and the interface CRC error counter increases. No error is returned, so the sender retransmits after a timeout.'
          : 'The frame is silently discarded and the interface CRC error counter increases. UDP does not recover, so the datagram is lost.',
        troubleshooting: [
          'Check interface statistics for CRC or FCS errors on the receiving switch or host.',
          'Replace the cable or connector and check for electromagnetic interference.',
          'Verify that speed and duplex settings match on both ends of the link.',
        ],
      }
    default:
      return invalidFailure(0, [])
  }
}

function invalidFailure(stepIndex: number | null, messages: string[]): FailureInfo {
  return {
    faultId: 'invalid-config',
    stepIndex,
    device: 'configuration',
    failurePoint: 'Sender application: configuration is rejected before any packet is built',
    affectedLayer: 'Application (Layer 7) input validation, before the network stack is used',
    symptom: `No packet is sent. The sender reports ${messages.length} error${messages.length === 1 ? '' : 's'}: ${messages.join(' ')}`,
    troubleshooting: [
      'Read the error for each field; every rule corresponds to a real protocol limit (valid IPv4 octets 0-255, ports 1-65535, HTTP needs TCP).',
      'Correct the highlighted fields and run the simulation again.',
      'Validate input early: it is cheaper to reject a bad address or port locally than to debug silent failures on the network.',
    ],
  }
}

function invalidConfigResult(config: SimulationConfig, issues: ReturnType<typeof validateConfig>, overrides: string[]): SimulationResult {
  const errors = issues.filter((i) => i.severity === 'error')
  const step: SimulationStep = {
    index: 0,
    phase: 'encapsulation',
    device: 'sender',
    layer: 7,
    layerName: OSI_BY_NUMBER[7].name,
    title: `${config.senderName.trim() || 'Sender'}: Input validation`,
    operation: 'Validate the configuration before building any packet',
    pduType: 'Data',
    header: {
      title: 'Validation errors',
      layer: 7,
      byteLength: 0,
      fields: errors.map((e) => ({ name: e.field, value: 'INVALID', description: e.message })),
    },
    parts: [],
    bytes: concat(),
    payloadText: config.message,
    explanation: 'The configuration breaks protocol rules, so the sender refuses to build a packet. Nothing reaches the network.',
    details: errors.map((e) => e.message),
    status: 'error',
    links: links(),
  }
  return { config, steps: [step], issues, overrides, failure: invalidFailure(0, errors.map((e) => e.message)) }
}
