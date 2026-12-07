import { AlertCircle, AlertTriangle, CheckCircle2, Eye, Lock, Search } from 'lucide-react'
import { useMemo } from 'react'
import { Collapsible } from '../../components/StepPanel'
import { EncapsulationFlow } from '../../components/EncapsulationFlow'
import { SPEED_MS } from '../../hooks/usePlayback'
import { FieldTable } from '../../components/FieldTable'
import { HexDump } from '../../components/HexDump'
import { PduDiagram } from '../../components/PduDiagram'
import { PlaybackControls } from '../../components/PlaybackControls'
import { buildAddressing, parseIPv4 } from '../../simulation/addressing'
import type { AppProtocol, SimulationConfig } from '../../simulation/types'
import { DEFAULT_PORT } from '../../simulation/validation'
import { COMPUTERS, DEFAULT_JOURNEY_CONFIG, computerByName } from '../journey/computers'
import { journeyStore, useJourney, type JourneyTab } from '../journey/journeyStore'
import { MODEL_DISCLAIMER, PROTOCOL_NOTES } from '../journey/protocolNotes'
import { routerComparison } from '../journey/routerComparison'
import { CASE_BY_ID } from '../journey/cases'
import { MISSION_BY_ID } from '../progress/missions'
import { missionState } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { closePanel, gameStore, startPlaying } from '../store'
import { JOURNEY_VIEWPOINT } from '../world/journeyLayout'
import { CaseTab } from './CaseTab'
import { ChallengeRunner } from './ChallengeRunner'
import { Heading, Shell } from './PanelShell'

const MISSION = MISSION_BY_ID['deliver-the-data']
const SAMPLE_TEXT = DEFAULT_JOURNEY_CONFIG.message
const SAMPLE_DOMAIN = 'example.com'

/** Leaves the panel and stands the player where the whole path is in view. */
export function watchInWorld(): void {
  const v = JOURNEY_VIEWPOINT
  gameStore.teleportTo(v.x, v.y, v.z, { yaw: v.yaw, pitch: v.pitch })
  startPlaying()
}

const PROTOCOL_LABEL: Record<AppProtocol, string> = { TEXT: 'Plain text message', HTTP: 'HTTP request (TCP only)', DNS: 'DNS query (domain name)' }

function applyProtocol(c: SimulationConfig, p: AppProtocol): Partial<SimulationConfig> {
  const patch: Partial<SimulationConfig> = { appProtocol: p }
  if (p === 'HTTP') patch.transport = 'TCP'
  if (p === 'DNS') patch.transport = 'UDP'
  if (c.dstPort === String(DEFAULT_PORT[c.appProtocol])) patch.dstPort = String(DEFAULT_PORT[p])
  if (p === 'DNS' && c.message === SAMPLE_TEXT) patch.message = SAMPLE_DOMAIN
  if (p !== 'DNS' && c.message === SAMPLE_DOMAIN) patch.message = SAMPLE_TEXT
  return patch
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ''}`}>
      <span className="mb-1 block text-xs font-bold">{label}</span>
      {children}
    </label>
  )
}

function SetupForm() {
  const config = useJourney((s) => s.config)
  const locked = useJourney((s) => s.playback.status !== 'idle')
  const issues = journeyStore.result().issues
  const set = (patch: Partial<SimulationConfig>) => journeyStore.setConfig(patch)
  const text = (key: 'srcIp' | 'dstIp' | 'srcPort' | 'dstPort' | 'message', label: string, className?: string) => (
    <Field label={label} className={className}>
      <input className="pixel-input" value={config[key]} disabled={locked} onChange={(e) => set({ [key]: e.target.value })} autoComplete="off" spellCheck={false} aria-invalid={issues.some((i) => i.field === key && i.severity === 'error')} />
    </Field>
  )
  const senderId = computerByName(config.senderName)?.id ?? ''
  const receiverId = computerByName(config.receiverName)?.id ?? ''
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Sender computer">
          <select className="pixel-input" value={senderId} disabled={locked} onChange={(e) => journeyStore.selectComputer('sender', e.target.value)}>
            {COMPUTERS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (network {c.network})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Receiver computer">
          <select className="pixel-input" value={receiverId} disabled={locked} onChange={(e) => journeyStore.selectComputer('receiver', e.target.value)}>
            {COMPUTERS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (network {c.network})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Application protocol">
          <select className="pixel-input" value={config.appProtocol} disabled={locked} onChange={(e) => set(applyProtocol(config, e.target.value as AppProtocol))}>
            {(Object.keys(PROTOCOL_LABEL) as AppProtocol[]).map((p) => (
              <option key={p} value={p}>
                {PROTOCOL_LABEL[p]}
              </option>
            ))}
          </select>
        </Field>
        <div role="radiogroup" aria-label="Transport protocol">
          <span className="mb-1 block text-xs font-bold">Transport protocol</span>
          <div className="flex gap-2">
            {(['TCP', 'UDP'] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={config.transport === t} disabled={locked} onClick={() => set({ transport: t })} className="pixel-btn flex-1 !px-2 !py-2" style={config.transport === t ? { background: '#d97706' } : undefined}>
                {t}
              </button>
            ))}
          </div>
        </div>
        {text('message', config.appProtocol === 'DNS' ? 'Domain name to look up' : 'Message to send', 'sm:col-span-2 lg:col-span-4')}
        {text('srcIp', 'Source IP')}
        {text('dstIp', 'Destination IP')}
        {text('srcPort', 'Source port')}
        {text('dstPort', 'Destination port')}
      </div>
      {locked && <p className="mt-2 text-xs font-semibold text-slate-700">The configuration is locked while a journey is running. Press Reset to change it.</p>}
      {issues.length > 0 && (
        <ul className="mt-3 space-y-1" aria-label="Configuration messages">
          {issues.map((i, k) => (
            <li key={k} className={`flex gap-2 text-xs font-semibold ${i.severity === 'error' ? 'text-red-800' : 'text-amber-900'}`}>
              {i.severity === 'error' ? <AlertCircle size={14} className="mt-px shrink-0" aria-hidden /> : <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />}
              {i.message}
            </li>
          ))}
        </ul>
      )}
      <TransportExplainer />
    </div>
  )
}

function TransportExplainer() {
  const transport = useJourney((s) => s.config.transport)
  const note = PROTOCOL_NOTES[transport]
  return (
    <div className="mt-4 border-[3px] border-black/60 bg-white/60 p-3">
      <p className="text-sm font-extrabold">{note.title}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
        {note.concepts.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <p className="mt-2 text-xs font-bold text-amber-900">Simplified in this simulation:</p>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-900">
        {note.notSimulated.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ inspector */

function Inspector() {
  const index = useJourney((s) => s.playback.index)
  const config = useJourney((s) => s.config)
  const result = journeyStore.result()
  const steps = result.steps
  const step = index >= 0 ? steps[index] : null
  const cmp = useMemo(() => routerComparison(config), [config])
  const addressing = useMemo(() => {
    const s = parseIPv4(config.srcIp)
    const d = parseIPv4(config.dstIp)
    return steps.length > 0 && s && d ? buildAddressing(s, d) : null
  }, [config.srcIp, config.dstIp, steps.length])

  if (!step) {
    return (
      <div className="border-[3px] border-black/60 bg-white/60 p-4 text-sm">
        <p className="font-bold">No packet to inspect yet.</p>
        <p className="mt-1">Press Start Transmission or Next Step. The inspector fills in as the packet moves, and every value is read from the simulated bytes.</p>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <span className="border-2 border-black/70 bg-yellow-300 px-2 py-0.5">SIMULATED DATA</span>
        <span className="border-2 border-black/70 bg-white/70 px-2 py-0.5">
          Stage {index + 1} of {steps.length}: {step.phase === 'encapsulation' ? 'encapsulating at the sender' : step.phase === 'decapsulation' ? 'decapsulating at the receiver' : 'in transit'}
        </span>
        <span className="border-2 border-black/70 bg-white/70 px-2 py-0.5">
          Layer {step.layer}: {step.layerName}
        </span>
        <span className="border-2 border-black/70 bg-white/70 px-2 py-0.5">PDU: {step.pduType}</span>
      </div>

      <div className="border-[3px] border-black/60 bg-white p-3">
        <p className="text-sm font-extrabold">{step.title}</p>
        <p className="mt-0.5 text-sm font-semibold text-indigo-800">{step.operation}</p>
        <p className="mt-1 text-sm leading-relaxed">{step.explanation}</p>
        {step.details.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
            {step.details.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="bg-white p-3">
        <p className="mb-1.5 text-xs font-bold uppercase text-slate-600">PDU structure after this step</p>
        <PduDiagram parts={step.parts} />
      </div>

      <div className="bg-white p-3">
        <p className="mb-1 text-xs font-bold uppercase text-slate-600">Original application payload</p>
        <p className="break-words border-2 border-dashed border-indigo-300 bg-indigo-50 px-2 py-1.5 font-mono text-xs">{step.payloadText}</p>
      </div>

      {step.header && (
        <Collapsible title={step.header.title} hint={step.header.byteLength > 0 ? `${step.header.byteLength} bytes` : undefined} defaultOpen>
          <FieldTable fields={step.header.fields} />
        </Collapsible>
      )}
      {addressing && (
        <Collapsible title="Addresses at a glance" defaultOpen>
          <table className="w-full text-xs">
            <tbody className="font-mono">
              <tr>
                <td className="pr-3 font-sans font-bold">IP (end to end)</td>
                <td>
                  {config.srcIp}:{config.srcPort} to {config.dstIp}:{config.dstPort}
                </td>
              </tr>
              <tr>
                <td className="pr-3 font-sans font-bold">Ethernet, link 1</td>
                <td>
                  {addressing.senderMac} to {addressing.routerLanMac}
                </td>
              </tr>
              <tr>
                <td className="pr-3 font-sans font-bold">Ethernet, link 2</td>
                <td>
                  {addressing.routerWanMac} to {addressing.receiverMac}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-600">MAC addresses depend on the link and the next hop. IP addresses and ports do not change on the way.</p>
        </Collapsible>
      )}
      <Collapsible title="Raw bytes of this PDU" hint={step.layer === 1 ? 'bits on the wire' : 'derived from the simulated bytes'}>
        <HexDump key={index} bytes={step.bytes} parts={step.parts} defaultMode={step.layer === 1 ? 'binary' : 'hex'} />
      </Collapsible>
      <Collapsible title="Encapsulation history" hint={`${index + 1} of ${steps.length} steps so far`}>
        <ol className="space-y-1 text-xs">
          {steps.slice(0, index + 1).map((s) => (
            <li key={s.index} className={`flex flex-wrap gap-x-2 ${s.index === index ? 'font-bold' : ''}`}>
              <span className="w-5 text-right text-slate-500">{s.index + 1}.</span>
              <span>
                L{s.layer} {s.layerName}
              </span>
              <span className="text-slate-600">{s.operation}</span>
              <span className="ml-auto text-slate-500">
                {s.pduType}, {s.parts.reduce((n, p) => n + p.bytes, 0)} bytes
              </span>
            </li>
          ))}
        </ol>
      </Collapsible>
      <Collapsible key={`router-${step.device === 'router'}`} title="Router forwarding: frame in versus frame out" defaultOpen={step.device === 'router'}>
        {cmp ? (
          <>
            <p className="mb-2 text-xs">
              The router removes the incoming Ethernet frame, reads the IP header, and builds a <strong>new</strong> frame for the next link. The IP packet inside is preserved, except for the TTL and the header checksum that depends on it.
            </p>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b-2 border-black/30">
                  <th className="py-1 pr-2">Field</th>
                  <th className="pr-2">Into the router</th>
                  <th className="pr-2">Out of the router</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {cmp.rows.map((r) => (
                  <tr key={r.field} className={r.changed ? 'bg-amber-100' : ''} title={r.note}>
                    <td className="py-1 pr-2 font-sans font-bold">{r.field}</td>
                    <td className="pr-2">{r.before}</td>
                    <td className="pr-2">
                      {r.after} {r.changed && <span className="font-sans font-bold text-amber-800">(changed)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="text-xs">Not available for this configuration.</p>
        )}
      </Collapsible>
      <Collapsible title={PROTOCOL_NOTES[config.transport].title}>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          {PROTOCOL_NOTES[config.transport].concepts.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="mt-2 text-xs font-bold text-amber-900">Not simulated:</p>
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-900">
          {PROTOCOL_NOTES[config.transport].notSimulated.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Collapsible>
      <Collapsible title="About these values: simulated and simplified">
        <ul className="list-disc space-y-1 pl-5 text-xs">
          {MODEL_DISCLAIMER.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </Collapsible>
    </div>
  )
}

/* ------------------------------------------------------------------ debrief */

function Debrief() {
  const evidence = useJourney((s) => s.evidence)
  const state = useProgress((p) => missionState(p.state, MISSION))
  if (!evidence)
    return (
      <div className="border-[3px] border-black/60 bg-white/60 p-4 text-sm" role="status">
        <p className="font-bold">Finish the journey first.</p>
        <p className="mt-1">Follow the packet all the way to the receiver (the final step) without errors. Then the debrief questions open here.</p>
      </div>
    )
  return (
    <div>
      <div className="mb-4 flex items-start gap-2 border-[3px] border-black/60 bg-emerald-100 p-3 text-sm">
        <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
        <p>
          <strong>Delivered.</strong> The receiver rebuilt your message from the bytes, and it matched what you sent. Now show what you learned on the way.
        </p>
      </div>
      {state === 'locked' ? (
        <div className="flex items-start gap-2 border-[3px] border-black/60 bg-slate-300/70 p-3 text-sm" role="status">
          <Lock size={16} className="mt-0.5 shrink-0" aria-hidden />
          <p>
            <strong>XP is locked.</strong> Complete the mission Protocol Hunter first, then come back and answer. You can keep replaying the journey meanwhile.
          </p>
        </div>
      ) : (
        <ChallengeRunner
          challenge={MISSION.challenge}
          title={MISSION.title}
          onPass={(answers) => progressStore.completeMission('deliver-the-data', answers, MISSION.title, evidence)}
          describeUnlock={() => 'Mission complete. Replaying the journey is always possible, but pays no more XP.'}
          onExit={() => journeyStore.setTab('setup')}
          exitLabel="Back to the journey"
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ panel */

const FREE_TABS: Array<[JourneyTab, string]> = [
  ['setup', 'Setup'],
  ['inspect', 'Packet inspector'],
  ['flow', 'Encapsulation'],
  ['debrief', 'Debrief'],
]
const CASE_TABS: Array<[JourneyTab, string]> = [
  ['case', 'Case'],
  ['inspect', 'Packet inspector'],
  ['flow', 'Encapsulation'],
]

/** The encapsulation view, driven by the same playback as the 3D scene, the HUD and the inspector. */
function FlowTab() {
  const playback = useJourney((s) => s.playback)
  const speed = useJourney((s) => s.speed)
  useJourney((s) => s.config)
  useJourney((s) => s.env)
  const result = journeyStore.result()
  return (
    <EncapsulationFlow
      result={result}
      moveMs={Math.round(SPEED_MS[speed] * 0.6)}
      controls={{
        status: playback.status,
        index: playback.index,
        canStart: journeyStore.canStart(),
        onStart: () => journeyStore.dispatch('start'),
        onPause: () => journeyStore.dispatch('pause'),
        onResume: () => journeyStore.dispatch('resume'),
        onNext: () => journeyStore.dispatch('next'),
        onPrev: () => journeyStore.dispatch('prev'),
        onReset: () => journeyStore.reset(),
      }}
    />
  )
}

export function JourneyPanel() {
  const tab = useJourney((s) => s.tab)
  const playback = useJourney((s) => s.playback)
  const speed = useJourney((s) => s.speed)
  const activeCase = useJourney((s) => s.activeCase)
  const delivered = useJourney((s) => s.evidence !== null)
  // The step list and the Start button depend on the configuration, so re-render when it changes.
  useJourney((s) => s.config)
  useJourney((s) => s.env)
  const result = journeyStore.result()
  const failure = result.failure
  const tabs = activeCase ? CASE_TABS : FREE_TABS
  const shown: JourneyTab = tabs.some(([id]) => id === tab) ? tab : tabs[0][0]
  const title = activeCase ? CASE_BY_ID[activeCase].title : MISSION.title

  return (
    <Shell title={activeCase ? `Case: ${title}` : `Mission: ${title}`} accent={activeCase ? '#b91c1c' : '#d97706'} onClose={closePanel} wide>
      {activeCase ? (
        <p className="text-sm">
          A troubleshooting case. Something on this network is broken. <strong>+{MISSION_BY_ID[activeCase].xp} XP</strong> when you find it, fix it and deliver the message.
        </p>
      ) : (
        <p className="text-sm">
          Send a message from one computer to another and follow it through the sender&apos;s layers, a switch, a router and the receiver&apos;s layers. <strong>+{MISSION.xp} XP</strong> when you finish the journey and answer the debrief.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Journey views">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => journeyStore.setTab(id)} className="pixel-btn !px-3 !py-2 !text-[10px]" style={shown === id ? { background: activeCase ? '#b91c1c' : '#d97706' } : undefined}>
            {label}
            {id === 'debrief' && delivered ? ' \u2713' : ''}
          </button>
        ))}
      </div>

      <div className="mt-3">
        <PlaybackControls
          status={playback.status}
          index={playback.index}
          stepCount={result.steps.length}
          speed={speed}
          canStart={journeyStore.canStart()}
          startLabel="Start Transmission"
          onSpeed={(s) => journeyStore.setSpeed(s)}
          onStart={() => journeyStore.dispatch('start')}
          onPause={() => journeyStore.dispatch('pause')}
          onResume={() => journeyStore.dispatch('resume')}
          onNext={() => journeyStore.dispatch('next')}
          onPrev={() => journeyStore.dispatch('prev')}
          onReset={() => journeyStore.reset()}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={() => journeyStore.setTab('inspect')}>
            <span className="inline-flex items-center gap-1.5">
              <Search size={12} aria-hidden /> Inspect Packet
            </span>
          </button>
          <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={watchInWorld}>
            <span className="inline-flex items-center gap-1.5">
              <Eye size={12} aria-hidden /> Watch in the 3D world
            </span>
          </button>
          <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={closePanel}>
            Back to exploring
          </button>
        </div>
        {playback.status === 'finished' && !failure && (
          <p className="mt-2 flex items-center gap-2 border-[3px] border-black/60 bg-emerald-200 px-3 py-2 text-sm font-bold" role="status">
            <CheckCircle2 size={16} aria-hidden /> Delivered! The receiver recovered the original message.
            {!activeCase && ' Open the Debrief tab to claim the mission.'}
          </p>
        )}
        {playback.status === 'finished' && failure && (
          <p className="mt-2 flex items-center gap-2 border-[3px] border-black/60 bg-red-200 px-3 py-2 text-sm font-bold" role="alert">
            <AlertCircle size={16} aria-hidden /> The message did not arrive. {activeCase ? 'Find out why: inspect the devices.' : failure.symptom}
          </p>
        )}
        {playback.status === 'idle' && !journeyStore.canStart() && (
          <p className="mt-2 flex items-center gap-2 border-[3px] border-black/60 bg-red-200 px-3 py-2 text-sm font-bold" role="alert">
            <AlertCircle size={16} aria-hidden /> The transmission cannot start yet: fix the highlighted configuration problems.
          </p>
        )}
      </div>

      <div className="mt-4">
        {shown === 'setup' && <SetupForm />}
        {shown === 'inspect' && <Inspector />}
        {shown === 'flow' && <FlowTab />}
        {shown === 'debrief' && <Debrief />}
        {shown === 'case' && <CaseTab />}
      </div>
      <Heading>How to control it while exploring</Heading>
      <p className="text-xs">
        Close this panel to walk around. Keys: <strong>P</strong> pause or resume, <strong>N</strong> next step, <strong>B</strong> previous step, <strong>[</strong> and <strong>]</strong> slower and faster, <strong>I</strong> open this inspector. Press <strong>E</strong> next to a device to inspect it.
      </p>
    </Shell>
  )
}
