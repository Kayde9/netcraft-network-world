import { AlertCircle, AlertTriangle, CheckCircle2, Cable, Eye, RotateCcw, Send, Wrench } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DeviceId, LinkId } from '../../simulation/types'
import { receiverFacts, routerFacts, senderFacts, switchFacts } from '../journey/deviceInfo'
import { journeyStore, useJourney } from '../journey/journeyStore'
import { closePanel, openPanel, useGame } from '../store'
import { deviceById } from '../world/journeyLayout'
import { watchInWorld } from './JourneyPanel'
import { Shell } from './PanelShell'

const ACCENT: Record<DeviceId, string> = { sender: '#2563eb', switch: '#0d9488', router: '#0369a1', receiver: '#16a34a' }
const KIND: Record<DeviceId, string> = { sender: 'Computer', switch: 'Ethernet switch', router: 'Router', receiver: 'Computer running a server program' }

function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 border-b border-black/10 py-1.5 text-sm last:border-0">
      <dt className="text-xs font-bold text-slate-700">{label}</dt>
      <dd className={`min-w-0 break-words ${mono ? 'font-mono text-xs' : ''}`}>{children}</dd>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-3">
      <h3 className="font-pixel mb-1 text-[9px] uppercase text-slate-700">{title}</h3>
      <div className="border-[3px] border-black/50 bg-white/70 p-2">{children}</div>
    </section>
  )
}

function Badge({ tone, children }: { tone: 'good' | 'bad' | 'warn' | 'neutral'; children: ReactNode }) {
  const c = { good: 'bg-emerald-200', bad: 'bg-red-200', warn: 'bg-amber-200', neutral: 'bg-white' }[tone]
  return <span className={`inline-block border-2 border-black/60 px-1.5 py-0.5 text-[11px] font-bold ${c}`}>{children}</span>
}

function RepairButton({ children, onClick, disabled, icon }: { children: ReactNode; onClick: () => void; disabled: boolean; icon?: ReactNode }) {
  return (
    <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={onClick} disabled={disabled}>
      <span className="inline-flex items-center gap-1.5">
        {icon} {children}
      </span>
    </button>
  )
}

function IdleNote() {
  const idle = useJourney((s) => s.playback.status === 'idle')
  if (idle) return null
  return (
    <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-amber-900">
      <AlertTriangle size={14} className="shrink-0" aria-hidden /> Settings and repairs are locked while a message is travelling.
      <button type="button" className="underline" onClick={() => journeyStore.reset()}>
        Reset the journey
      </button>
    </p>
  )
}

/* ----------------------------------------------------------------- sender */

function SenderPanel() {
  const config = useJourney((s) => s.config)
  const env = useJourney((s) => s.env)
  const index = useJourney((s) => s.playback.index)
  const lastRun = useJourney((s) => s.lastRun)
  const idle = useJourney((s) => s.playback.status === 'idle')
  const total = journeyStore.steps().length
  const f = senderFacts(config, env, lastRun, index, total)
  const issues = journeyStore.result().issues
  const set = journeyStore.setConfig
  const field = (key: 'message' | 'srcIp' | 'dstIp' | 'dstPort', label: string, wide?: boolean) => (
    <label className={`block ${wide ? 'col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-bold">{label}</span>
      <input className="pixel-input" value={config[key]} disabled={!idle} onChange={(e) => set({ [key]: e.target.value })} spellCheck={false} autoComplete="off" aria-invalid={issues.some((i) => i.field === key && i.severity === 'error')} />
    </label>
  )
  const send = (watch: boolean) => {
    journeyStore.reset()
    if (!journeyStore.canStart()) return
    journeyStore.dispatch('start')
    if (watch) watchInWorld()
    else closePanel()
  }
  return (
    <>
      <dl>
        <Row label="Hostname">{f.hostname}</Row>
        <Row label="IP address" mono>
          {f.ip}/24
        </Row>
        <Row label="MAC address" mono>
          {f.mac ?? 'unavailable until the IP address is valid'}
        </Row>
        <Row label="Default gateway" mono>
          {f.gateway ?? 'unknown'}{' '}
          {f.gatewayReachable === false && <Badge tone="bad">not on this subnet</Badge>}
          {f.gatewayReachable === true && <Badge tone="good">reachable</Badge>}
        </Row>
        <Row label="Message status">
          <Badge tone={lastRun?.status === 'delivered' ? 'good' : lastRun?.status === 'failed' ? 'bad' : 'neutral'}>{f.status}</Badge>
        </Row>
      </dl>

      <Section title="Write and send a message">
        <div className="grid grid-cols-2 gap-2">
          {field('message', 'Message', true)}
          {field('srcIp', 'My IP address')}
          {field('dstIp', 'Send to IP address')}
          {field('dstPort', 'Send to port')}
          <div>
            <span className="mb-1 block text-xs font-bold">Transport</span>
            <div className="flex gap-2" role="radiogroup" aria-label="Transport">
              {(['TCP', 'UDP'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={config.transport === t} disabled={!idle} onClick={() => set({ transport: t })} className="pixel-btn flex-1 !px-2 !py-1.5 !text-[10px]" style={config.transport === t ? { background: '#d97706' } : undefined}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
        {issues.length > 0 && (
          <ul className="mt-2 space-y-1" aria-label="Problems with the settings">
            {issues.map((i, k) => (
              <li key={k} className={`flex gap-1.5 text-xs font-semibold ${i.severity === 'error' ? 'text-red-800' : 'text-amber-900'}`}>
                {i.severity === 'error' ? <AlertCircle size={13} className="mt-px shrink-0" aria-hidden /> : <AlertTriangle size={13} className="mt-px shrink-0" aria-hidden />}
                {i.message}
              </li>
            ))}
          </ul>
        )}
        <IdleNote />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="pixel-btn" onClick={() => send(false)} disabled={!journeyStore.canStart()}>
            <span className="inline-flex items-center gap-2">
              <Send size={14} aria-hidden /> Send Message
            </span>
          </button>
          <button type="button" className="pixel-btn" onClick={() => send(true)} disabled={!journeyStore.canStart()}>
            <span className="inline-flex items-center gap-2">
              <Eye size={14} aria-hidden /> Send and watch
            </span>
          </button>
        </div>
      </Section>
    </>
  )
}

/* --------------------------------------------------------------- receiver */

function ReceiverPanel() {
  const config = useJourney((s) => s.config)
  const env = useJourney((s) => s.env)
  const inbox = useJourney((s) => s.inbox)
  const lastRun = useJourney((s) => s.lastRun)
  const f = receiverFacts(config, env, inbox, lastRun)
  return (
    <>
      <dl>
        <Row label="Hostname">{f.hostname}</Row>
        <Row label="IP address" mono>
          {f.ip}/24
        </Row>
        <Row label="MAC address" mono>
          {f.mac ?? 'unavailable'}
        </Row>
        <Row label="Listening on">
          <span className="font-mono text-xs">{f.listening}</span> <span className="text-xs text-slate-600">(the program that receives messages)</span>
        </Row>
        <Row label="Last attempt">
          <Badge tone={lastRun?.status === 'delivered' ? 'good' : lastRun?.status === 'failed' ? 'bad' : 'neutral'}>{f.lastAttempt}</Badge>
        </Row>
      </dl>
      <Section title={`Messages received (${f.inbox.length})`}>
        {f.inbox.length === 0 ? (
          <p className="text-sm text-slate-700">Nothing has arrived yet. Messages that fail on the way never reach this program, so they are not listed.</p>
        ) : (
          <ol className="space-y-1.5">
            {f.inbox.map((m) => (
              <li key={m.runId} className="flex items-start gap-2 text-sm">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-700" aria-label="delivered" />
                <span className="min-w-0 break-words">
                  <span className="text-xs font-bold">from {m.from}: </span>
                  {m.text}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  )
}

/* ----------------------------------------------------------------- switch */

function PortRow({ port, connected, link, cable }: { port: number; connected: string; link: 'up' | 'down'; cable?: LinkId }) {
  const idle = useJourney((s) => s.playback.status === 'idle')
  return (
    <li className="flex flex-wrap items-center gap-2 py-1 text-sm">
      <span className="w-14 text-xs font-bold">Port {port}</span>
      <span className="min-w-0 flex-1">{connected}</span>
      <Badge tone={link === 'up' ? 'good' : 'bad'}>{link === 'up' ? 'link up' : 'link DOWN'}</Badge>
      {link === 'down' && cable && (
        <RepairButton disabled={!idle} onClick={() => journeyStore.plugCable(cable)} icon={<Cable size={12} aria-hidden />}>
          Plug cable in
        </RepairButton>
      )}
    </li>
  )
}

function SwitchPanel() {
  const config = useJourney((s) => s.config)
  const env = useJourney((s) => s.env)
  const index = useJourney((s) => s.playback.index)
  const f = switchFacts(config, env, journeyStore.steps(), index)
  return (
    <>
      <p className="text-sm">A switch works at Layer 2. It reads only the Ethernet header and forwards a frame by its destination MAC address.</p>
      <Section title="MAC address table">
        {f.macTable.length === 0 ? (
          <p className="text-sm text-slate-700">Empty.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b-2 border-black/30">
                <th className="py-1 pr-2">MAC address</th>
                <th className="pr-2">Port</th>
                <th>How it was learned</th>
              </tr>
            </thead>
            <tbody>
              {f.macTable.map((e) => (
                <tr key={e.mac} className="border-b border-black/10 align-top">
                  <td className="py-1 pr-2 font-mono">{e.mac}</td>
                  <td className="pr-2">{e.port}</td>
                  <td>{e.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Ports">
        <ul>
          <PortRow port={1} connected={f.ports[0].connectedTo} link={f.ports[0].link} cable="sender-switch" />
          <PortRow port={2} connected={f.ports[1].connectedTo} link={f.ports[1].link} cable="switch-router" />
        </ul>
        <IdleNote />
      </Section>
      <Section title="Last forwarding decision">
        <p className="text-sm">{f.decision}</p>
      </Section>
    </>
  )
}

/* ----------------------------------------------------------------- router */

function RouterPanel() {
  const config = useJourney((s) => s.config)
  const env = useJourney((s) => s.env)
  const index = useJourney((s) => s.playback.index)
  const idle = useJourney((s) => s.playback.status === 'idle')
  const f = routerFacts(config, env, journeyStore.steps(), index)
  const cableFor: Record<string, LinkId> = { eth0: 'switch-router', eth1: 'router-receiver' }
  return (
    <>
      <p className="text-sm">A router works at Layer 3. It reads the destination IP address, picks a route, and builds a new Ethernet frame for the next link.</p>
      <Section title="Interfaces">
        <ul className="divide-y divide-black/10">
          {f.interfaces.map((i) => (
            <li key={i.name} className="py-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-10 text-xs font-bold">{i.name}</span>
                <span className="font-mono text-xs">
                  {i.ip}/24 ({i.network})
                </span>
                <Badge tone={i.link === 'up' ? 'good' : 'bad'}>{i.link === 'up' ? 'link up' : 'link DOWN'}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-700">
                {i.note}. MAC <span className="font-mono">{i.mac ?? 'unknown'}</span>
              </p>
              {i.link === 'down' && (
                <div className="mt-1">
                  <RepairButton disabled={!idle} onClick={() => journeyStore.plugCable(cableFor[i.name])} icon={<Cable size={12} aria-hidden />}>
                    Plug cable in
                  </RepairButton>
                </div>
              )}
              {i.name === 'eth1' && env.lossyLink === 'router-receiver' && (
                <div className="mt-1">
                  <RepairButton disabled={!idle} onClick={() => journeyStore.replaceCable('router-receiver')} icon={<Wrench size={12} aria-hidden />}>
                    Replace damaged cable
                  </RepairButton>
                </div>
              )}
            </li>
          ))}
        </ul>
        <IdleNote />
      </Section>
      <Section title="Routing table">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b-2 border-black/30">
              <th className="py-1 pr-2">Destination</th>
              <th className="pr-2">Next hop</th>
              <th>Interface</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {f.routes.map((r) => (
              <tr key={r.network} className={`border-b border-black/10 ${f.lookup.match?.network === r.network ? 'bg-amber-100' : ''}`}>
                <td className="py-1 pr-2">{r.network}</td>
                <td className="pr-2 font-sans">{r.via}</td>
                <td>{r.iface}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title={`Lookup for destination ${f.lookup.destination}`}>
        <dl>
          <Row label="Matched route" mono>
            {f.lookup.match ? f.lookup.match.network : 'none'}
          </Row>
          <Row label="Next hop" mono>
            {f.lookup.nextHop}
          </Row>
          <Row label="Outgoing interface" mono>
            {f.lookup.outgoing}
          </Row>
        </dl>
        <p className="mt-1 text-sm">{f.lookup.verdict}</p>
      </Section>
      <Section title="ARP table (simulated)">
        {f.arp.length === 0 ? (
          <p className="text-sm text-slate-700">No entries yet. The router learns addresses as frames and ARP replies arrive.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {f.arp.map((a) => (
              <li key={a.ip} className="flex flex-wrap gap-x-2">
                <span className="font-mono font-bold">{a.ip}</span>
                <span className="font-mono">{a.mac}</span>
                <span className="text-slate-700">{a.state}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  )
}

/* ------------------------------------------------------------------ shell */

export function DevicePanel() {
  const id = useGame((s) => s.activeDevice)
  const activeCase = useJourney((s) => s.activeCase)
  const config = useJourney((s) => s.config)
  if (!id) return null
  const name = id === 'sender' ? config.senderName : id === 'receiver' ? config.receiverName : deviceById(id).label
  return (
    <Shell title={id === 'switch' || id === 'router' ? KIND[id] : `${name}: ${KIND[id]}`} accent={ACCENT[id]} onClose={closePanel}>
      {id === 'sender' && <SenderPanel />}
      {id === 'receiver' && <ReceiverPanel />}
      {id === 'switch' && <SwitchPanel />}
      {id === 'router' && <RouterPanel />}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t-2 border-black/20 pt-3">
        <button type="button" className="pixel-btn" onClick={closePanel}>
          Return to world
        </button>
        <button type="button" className="pixel-btn" onClick={() => openPanel('journey')}>
          {activeCase ? 'Case notes' : 'Journey controls'}
        </button>
        <button type="button" className="pixel-btn" onClick={() => journeyStore.reset()}>
          <span className="inline-flex items-center gap-1.5">
            <RotateCcw size={12} aria-hidden /> Reset
          </span>
        </button>
      </div>
    </Shell>
  )
}
