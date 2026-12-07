import { useEffect, useRef } from 'react'
import { Monitor, Network, Router as RouterIcon, type LucideIcon } from 'lucide-react'
import { LAYER_STYLES } from '../simulation/layers'
import type { Addressing, DeviceId, LinkId, LinkState, SimulationConfig, SimulationStep } from '../simulation/types'
import { Badge, cx } from './ui/ui'

const X: Record<DeviceId, number> = { sender: 90, switch: 300, router: 510, receiver: 720 }
const LINK_ENDS: Record<LinkId, [DeviceId, DeviceId]> = {
  'sender-switch': ['sender', 'switch'],
  'switch-router': ['switch', 'router'],
  'router-receiver': ['router', 'receiver'],
}
const ICON: Record<DeviceId, LucideIcon> = { sender: Monitor, switch: Network, router: RouterIcon, receiver: Monitor }
const LINK_LABEL: Record<LinkId, string> = {
  'sender-switch': 'Sender to Switch',
  'switch-router': 'Switch to Router',
  'router-receiver': 'Router to Receiver',
}

const LINK_STROKE: Record<LinkState, string> = { idle: '#cbd5e1', ok: '#4f46e5', lost: '#dc2626', corrupt: '#d97706' }
const LINK_TEXT: Record<LinkState, string> = {
  idle: 'Idle: no frame has used this link yet',
  ok: 'Up: frame delivered',
  lost: 'Down: frame lost on this link',
  corrupt: 'Up, but the frame was corrupted in transit',
}

function markerX(step: SimulationStep | null): number {
  if (!step) return X.sender
  if (step.onLink) {
    const [a, b] = LINK_ENDS[step.onLink]
    return (X[a] + X[b]) / 2
  }
  return X[step.device]
}

interface Props {
  step: SimulationStep | null
  config: SimulationConfig
  addressing: Addressing | null
  /** Duration of the marker movement, tied to playback speed. */
  moveMs: number
}

export function Topology({ step, config, addressing, moveMs }: Props) {
  const x = markerX(step)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroller.current
    if (el && el.scrollWidth > el.clientWidth) el.scrollTo({ left: (x / 810) * el.scrollWidth - el.clientWidth / 2, behavior: 'smooth' })
  }, [x])
  const layer = step?.layer ?? 7
  const failed = step?.status === 'error' || step?.status === 'dropped'
  const fill = failed ? '#dc2626' : LAYER_STYLES[layer].dot
  const links: Record<LinkId, LinkState> = step?.links ?? { 'sender-switch': 'idle', 'switch-router': 'idle', 'router-receiver': 'idle' }

  const names: Record<DeviceId, string> = {
    sender: config.senderName.trim() || 'Sender',
    switch: 'Switch',
    router: 'Router',
    receiver: config.receiverName.trim() || 'Receiver',
  }
  const sub: Record<DeviceId, string[]> = {
    sender: [config.srcIp, addressing?.senderMac ?? ''],
    switch: ['Layer 2', 'Forwards by MAC'],
    router: addressing ? [`${addressing.gatewayLan} | ${addressing.gatewayWan}`, 'Layer 3'] : ['Layer 3'],
    receiver: [config.dstIp, addressing?.receiverMac ?? ''],
  }

  const atRouterOrAfter = step && (step.device === 'router' || step.device === 'receiver')
  const frameHop = step ? (step.device === 'receiver' || step.onLink === 'router-receiver' || (step.device === 'router' && step.layer === 3 && step.status === 'ok') ? 2 : 1) : null

  return (
    <div>
      <div ref={scroller} className="overflow-x-auto">
        <svg viewBox="0 0 810 250" className="mx-auto min-w-[640px] max-w-full" role="img" aria-label="Network topology: sender, switch, router, receiver">
          {(Object.keys(LINK_ENDS) as LinkId[]).map((id) => {
            const [a, b] = LINK_ENDS[id]
            const s = links[id]
            return (
              <g key={id}>
                <line
                  x1={X[a] + 40}
                  x2={X[b] - 40}
                  y1={140}
                  y2={140}
                  stroke={LINK_STROKE[s]}
                  strokeWidth={s === 'idle' ? 2 : 3}
                  strokeDasharray={s === 'idle' || s === 'lost' ? '6 5' : undefined}
                  style={{ transition: `stroke ${moveMs}ms` }}
                />
                {s === 'lost' && (
                  <text x={(X[a] + X[b]) / 2} y={148} textAnchor="middle" fontSize="22" fill="#dc2626" fontWeight="700">
                    ✕
                  </text>
                )}
                {s === 'corrupt' && (
                  <text x={(X[a] + X[b]) / 2} y={132} textAnchor="middle" fontSize="12" fill="#d97706" fontWeight="700">
                    bit flip
                  </text>
                )}
              </g>
            )
          })}

          {(Object.keys(X) as DeviceId[]).map((id) => {
            const Icon = ICON[id]
            const active = step?.device === id
            return (
              <g key={id}>
                <rect
                  x={X[id] - 38}
                  y={102}
                  width={76}
                  height={76}
                  rx={14}
                  fill={active ? '#eef2ff' : '#ffffff'}
                  stroke={active ? '#4f46e5' : '#cbd5e1'}
                  strokeWidth={active ? 3 : 1.5}
                  style={{ transition: 'all 300ms' }}
                />
                <Icon x={X[id] - 18} y={122} width={36} height={36} color={active ? '#4f46e5' : '#64748b'} strokeWidth={1.75} />
                <text x={X[id]} y={202} textAnchor="middle" fontSize="13" fontWeight="600" fill="#0f172a">
                  {names[id].length > 14 ? names[id].slice(0, 13) + '…' : names[id]}
                </text>
                {sub[id].map((t, i) => (
                  <text key={i} x={X[id]} y={218 + i * 14} textAnchor="middle" fontSize="10" fill="#64748b" fontFamily="ui-monospace, monospace">
                    {t}
                  </text>
                ))}
              </g>
            )
          })}

          <g
            style={{
              transform: `translate(${x}px, 56px)`,
              transition: `transform ${moveMs}ms ease-in-out`,
              opacity: step ? 1 : 0.35,
            }}
            aria-hidden
          >
            <rect x={-40} y={-16} width={80} height={32} rx={8} fill={fill} style={{ transition: `fill ${moveMs}ms` }} />
            <text x={0} y={5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#ffffff">
              {step ? (failed ? 'Failed' : step.pduType) : 'Ready'}
            </text>
            <path d="M -6 16 L 6 16 L 0 26 Z" fill={fill} style={{ transition: `fill ${moveMs}ms` }} />
          </g>
        </svg>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {(Object.keys(LINK_ENDS) as LinkId[]).map((id) => (
          <div key={id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">{LINK_LABEL[id]}</p>
              <Badge tone={links[id] === 'ok' ? 'green' : links[id] === 'idle' ? 'slate' : links[id] === 'lost' ? 'red' : 'amber'}>
                {links[id] === 'ok' ? 'Up' : links[id] === 'idle' ? 'Idle' : links[id] === 'lost' ? 'Lost' : 'Corrupt'}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{LINK_TEXT[links[id]]}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
          <p className="font-semibold text-slate-800">
            Current device: {step ? `${names[step.device]} (${step.device === 'switch' ? 'Layer 2' : step.device === 'router' ? 'Layer 3' : 'end host'})` : 'none yet'}
          </p>
          {step?.routing ? (
            <ul className="mt-1 space-y-0.5">
              <li>
                <span className="font-medium">Routing decision:</span> destination {step.routing.destination} matches {step.routing.matchedRoute}
              </li>
              <li>
                <span className="font-medium">Egress:</span> {step.routing.egressInterface}, next hop {step.routing.nextHop}
              </li>
              <li>
                <span className="font-medium">TTL:</span> {step.routing.ttlBefore} to {step.routing.ttlAfter}
              </li>
            </ul>
          ) : (
            <p className="mt-1">
              {step?.device === 'switch'
                ? 'Switching decision: forward by destination MAC address only.'
                : 'Routing decisions are made by the router (Layer 3) using the destination IP address.'}
            </p>
          )}
        </div>
        <div className="rounded-lg bg-indigo-50 px-4 py-3 text-xs leading-relaxed text-indigo-900">
          <p className="font-semibold">Ethernet frames are rebuilt at the router</p>
          <p className="mt-1">
            MAC addresses only identify devices on one local network, so the router creates a new frame for the next network. IP addresses stay the same end to end.
          </p>
          {addressing && (
            <table className="mt-2 w-full font-mono text-[11px]">
              <tbody>
                <tr className={cx(frameHop === 1 && 'font-bold')}>
                  <td className="pr-2">Sender to Router</td>
                  <td>{addressing.senderMac} to {addressing.routerLanMac}</td>
                </tr>
                <tr className={cx(frameHop === 2 && atRouterOrAfter && 'font-bold')}>
                  <td className="pr-2">Router to Receiver</td>
                  <td>{addressing.routerWanMac} to {addressing.receiverMac}</td>
                </tr>
                <tr>
                  <td className="pr-2">IP (both hops)</td>
                  <td>{config.srcIp} to {config.dstIp}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
