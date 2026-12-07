import { concat, fnv1a, hex, u16, utf8Encode } from './bytes'
import type { HeaderField, SimulationConfig } from './types'

export interface AppMessage {
  /** Bytes handed to the transport layer. */
  bytes: Uint8Array
  /** The user's original payload (HTTP body or DNS name). */
  payloadText: string
  /** Wire-format protocol text shown to the learner. */
  wireText: string
  title: string
  summary: string
  fields: HeaderField[]
}

export function dnsQueryBytes(name: string, id: number): Uint8Array {
  const parts: Uint8Array[] = [u16(id), u16(0x0100), u16(1), u16(0), u16(0), u16(0)]
  for (const label of name.split('.')) {
    const b = utf8Encode(label)
    parts.push(Uint8Array.of(b.length), b)
  }
  parts.push(Uint8Array.of(0), u16(1), u16(1))
  return concat(...parts)
}

export function flowKey(c: SimulationConfig): string {
  return `${c.srcIp}:${c.srcPort}>${c.dstIp}:${c.dstPort}/${c.transport}/${c.appProtocol}`
}

export function buildAppMessage(c: SimulationConfig): AppMessage {
  if (c.appProtocol === 'TEXT') {
    const bytes = utf8Encode(c.message)
    return {
      bytes,
      payloadText: c.message,
      wireText: c.message,
      title: 'Plain text message',
      summary: 'The message bytes are handed straight to the transport layer. This is a simplified educational protocol with no application header of its own.',
      fields: [
        { name: 'Message', value: c.message, description: 'The original text typed by the user.' },
        { name: 'Length', value: `${bytes.length} bytes`, description: 'Size of the UTF-8 encoded message (bytes, not characters).' },
      ],
    }
  }
  if (c.appProtocol === 'HTTP') {
    const body = c.message
    const bodyBytes = utf8Encode(body)
    const host = c.dstPort === '80' ? c.dstIp : `${c.dstIp}:${c.dstPort}`
    const head = [
      'POST /message HTTP/1.1',
      `Host: ${host}`,
      'Content-Type: text/plain; charset=utf-8',
      `Content-Length: ${bodyBytes.length}`,
      'Connection: keep-alive',
    ].join('\r\n')
    const wire = `${head}\r\n\r\n${body}`
    return {
      bytes: utf8Encode(wire),
      payloadText: body,
      wireText: wire.replace(/\r\n/g, '↵\n'),
      title: 'HTTP/1.1 request',
      summary: 'An HTTP POST request: a request line, headers, a blank line, then the message as the body.',
      fields: [
        { name: 'Method', value: 'POST', description: 'Asks the server to process the enclosed body.' },
        { name: 'Request Target', value: '/message', description: 'The resource on the server the request is for.' },
        { name: 'Version', value: 'HTTP/1.1', description: 'Protocol version, which runs over a reliable TCP byte stream.' },
        { name: 'Host', value: host, description: 'Required in HTTP/1.1: tells the server which site is being requested.' },
        { name: 'Content-Type', value: 'text/plain; charset=utf-8', description: 'Declares how to interpret the body bytes.' },
        { name: 'Content-Length', value: `${bodyBytes.length} bytes`, description: 'Size of the body in bytes (not characters).' },
        { name: 'Body', value: body, description: 'The original message typed by the user.' },
      ],
    }
  }

  const name = c.message.trim()
  const id = fnv1a(flowKey(c) + name) & 0xffff
  const query = dnsQueryBytes(name, id)
  const overTcp = c.transport === 'TCP'
  const bytes = overTcp ? concat(u16(query.length), query) : query
  const fields: HeaderField[] = []
  if (overTcp)
    fields.push({ name: 'TCP Length Prefix', value: `${query.length} bytes`, hex: hex(query.length, 4), description: 'DNS over TCP (RFC 1035 section 4.2.2) prefixes each message with its two-byte length because TCP is a byte stream.' })
  fields.push(
    { name: 'Transaction ID', value: String(id), hex: hex(id, 4), description: 'Lets the resolver match a response to this query. Derived deterministically from the flow.' },
    { name: 'Flags', value: 'Standard query, RD=1', hex: '0x0100', description: 'QR=0 (query), opcode 0 (standard) and Recursion Desired set.' },
    { name: 'Questions', value: '1', hex: '0x0001', description: 'Number of entries in the question section.' },
    { name: 'Answer / Authority / Additional RRs', value: '0 / 0 / 0', hex: '0x0000', description: 'Empty in a query.' },
    { name: 'Query Name', value: name, description: 'Encoded on the wire as length-prefixed labels ending with a zero byte.' },
    { name: 'Query Type', value: 'A (1)', hex: '0x0001', description: 'Requests the IPv4 address of the name.' },
    { name: 'Query Class', value: 'IN (1)', hex: '0x0001', description: 'Internet class.' },
  )
  return {
    bytes,
    payloadText: name,
    wireText: `DNS query  ID=${id}  QNAME=${name}  QTYPE=A  QCLASS=IN`,
    title: 'DNS query message',
    summary: `A DNS query asking for the A record of ${name}.`,
    fields,
  }
}

/** Recovers the user-level payload (HTTP body or DNS query name) from received application bytes. */
export function extractPayload(c: SimulationConfig, bytes: Uint8Array): string | null {
  const dec = new TextDecoder()
  if (c.appProtocol === 'TEXT') return dec.decode(bytes)
  if (c.appProtocol === 'HTTP') {
    const text = dec.decode(bytes)
    const i = text.indexOf('\r\n\r\n')
    return i < 0 ? null : text.slice(i + 4)
  }
  let off = c.transport === 'TCP' ? 2 : 0
  off += 12
  const labels: string[] = []
  while (off < bytes.length && bytes[off] !== 0) {
    const len = bytes[off]
    if (off + 1 + len > bytes.length) return null
    labels.push(dec.decode(bytes.subarray(off + 1, off + 1 + len)))
    off += 1 + len
  }
  return labels.length ? labels.join('.') : null
}
