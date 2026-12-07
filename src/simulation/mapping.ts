import { OSI_BY_NUMBER, OSI_LAYERS, TCPIP_LAYERS } from './layers'
import type { LayerNumber, OsiLayer, TcpIpLayer, TcpIpLayerId } from './types'

/** The TCP/IP layer that an OSI layer conceptually belongs to. Single source of truth: `layers.ts`. */
export const osiToTcpip = (n: LayerNumber): TcpIpLayer => TCPIP_LAYERS.find((t) => t.id === OSI_BY_NUMBER[n].tcpIp)!

/** The OSI layers a TCP/IP layer conceptually covers, top of the stack first. */
export const tcpipToOsi = (id: TcpIpLayerId): OsiLayer[] => {
  const layers = TCPIP_LAYERS.find((t) => t.id === id)!.osiLayers
  return OSI_LAYERS.filter((l) => layers.includes(l.number))
}

export const MAPPING_DISCLAIMER =
  'These mappings are conceptual. TCP/IP was designed separately from OSI, textbooks draw the boundaries slightly differently (some show five TCP/IP layers), and real protocols and implementations do not always fit neatly into one layer.'

export const SESSION_PRESENTATION_NOTE =
  'OSI Presentation and Session functions are generally handled by application protocols and libraries in TCP/IP systems. There is no separate universal Presentation or Session header.'
