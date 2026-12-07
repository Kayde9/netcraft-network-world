import { AnimatePresence } from 'framer-motion'
import { Check, ChevronsUp, Lock, Target, Unlock } from 'lucide-react'
import { useState } from 'react'
import { OSI_BY_NUMBER, OSI_LAYERS, TCPIP_LAYERS } from '../../simulation/layers'
import type { LayerNumber } from '../../simulation/types'
import { FLOOR_CHALLENGE_BY_LAYER, floorChallengeId } from '../progress/missions'
import { floorUnlocked, isCompleted } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { closePanel, gameStore, openPanel, useGame } from '../store'
import { STRUCTURE_BY_ID, balconyPosition, layerCss, type StructureId } from '../world/structures'
import { ChallengeRunner } from './ChallengeRunner'
import { DevicePanel } from './DevicePanel'
import { WorldMapPanel } from './MapViews'
import { YardConsole } from './YardConsole'
import { WelcomePanel } from './WelcomePanel'
import { JourneyPanel } from './JourneyPanel'
import { MissionRun, MissionsPanel } from './MissionPanel'
import { ModelComparison } from './ModelComparison'
import { Chips, Heading, Shell } from './PanelShell'

const ROLE_NOTES: Partial<Record<LayerNumber, string>> = {
  7: 'This layer is where application protocols such as HTTP and DNS define their messages. It is not the application program itself, but the protocol that program speaks.',
  6: 'Presentation is a conceptual role: translating, encoding, compressing or encrypting data so both ends interpret it the same way. TCP/IP defines no separate Presentation header. In practice UTF-8, JSON, image codecs and TLS are handled by application protocols and libraries.',
  5: 'Session is a conceptual role: starting, maintaining and ending a dialogue between two applications. TCP/IP defines no universal Session header. Applications keep session state themselves (cookies, tokens, RPC state) and TCP provides the connection underneath.',
  4: 'Ports live here. A TCP segment or UDP datagram header carries source and destination ports, which select the right program on the host.',
  3: 'IP addresses live here. Routers use the destination address to choose the next hop and rewrite lower-layer headers on every link.',
  2: 'MAC addresses live here. Ethernet frames are only meaningful on one local link, and the trailing FCS lets the receiver detect corruption.',
  1: 'Bits become signals here. The physical layer has no header: it just transmits and receives raw bits over a medium.',
}

function FloorDetails({ floor }: { floor: LayerNumber }) {
  const layer = OSI_BY_NUMBER[floor]
  const tcp = TCPIP_LAYERS.find((t) => t.id === layer.tcpIp)!
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-pixel inline-block border-2 border-black/70 px-2 py-1 text-xs text-white" style={{ background: layerCss(floor) }}>
          LAYER {floor}
        </span>
        <span className="text-lg font-extrabold">{layer.name}</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed">{layer.purpose}</p>

      <Heading>What this floor teaches</Heading>
      <p className="text-sm leading-relaxed">{ROLE_NOTES[floor]}</p>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <div>
          <Heading>Protocols and technologies</Heading>
          <Chips items={layer.protocols} />
        </div>
        <div>
          <Heading>PDU (data unit)</Heading>
          <Chips items={[layer.pdu]} />
        </div>
      </div>

      <Heading>Real-world examples</Heading>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">
        {layer.examples.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>

      <Heading>Corresponding TCP/IP layer</Heading>
      <p className="text-sm">
        <strong>{tcp.name}</strong> (TCP/IP layer {tcp.number})
      </p>
    </>
  )
}

function LockedFloor({ floor, onGo }: { floor: LayerNumber; onGo: (l: LayerNumber) => void }) {
  const prev = (floor - 1) as LayerNumber
  return (
    <div className="border-[3px] border-black/70 bg-slate-300/70 p-4" role="status">
      <p className="font-pixel flex items-center gap-2 text-xs">
        <Lock size={16} aria-hidden /> FLOOR {floor} IS LOCKED
      </p>
      <p className="mt-3 text-sm leading-relaxed">
        The doors of this floor open when you pass the <strong>Layer {prev} ({OSI_BY_NUMBER[prev].name}) challenge</strong> on floor {prev}. Each floor builds on the one below it, just as each layer relies on the layer beneath.
      </p>
      <button type="button" className="pixel-btn mt-4" onClick={() => onGo(prev)}>
        Go to floor {prev}
      </button>
    </div>
  )
}

function OsiTower() {
  const [tab, setTab] = useState<'floors' | 'compare'>('floors')
  const [floor, setFloor] = useState<LayerNumber>(1)
  const [running, setRunning] = useState(false)
  const progress = useProgress((p) => p.state)
  const unlocked = floorUnlocked(progress, floor)
  const done = isCompleted(progress, floorChallengeId(floor))
  const fc = FLOOR_CHALLENGE_BY_LAYER[floor]

  const pick = (n: LayerNumber) => {
    setFloor(n)
    setRunning(false)
  }
  const ride = () => {
    // Re-checked against saved progress here, and again in the player controller.
    if (!floorUnlocked(progressStore.get().state, floor)) return
    const p = balconyPosition(floor)
    gameStore.teleportTo(p.x, p.y, p.z)
    closePanel()
  }

  return (
    <Shell title="OSI Layer Tower" accent="#4f46e5" onClose={closePanel} wide>
      <div className="mb-4 flex gap-2" role="tablist" aria-label="Tower views">
        {(
          [
            ['floors', 'Floors'],
            ['compare', 'TCP/IP comparison'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="pixel-btn !px-3 !py-2 !text-[10px]" style={tab === id ? { background: '#4f46e5' } : undefined}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'compare' ? (
        <ModelComparison />
      ) : (
        <div className="grid gap-4 md:grid-cols-[13rem_1fr]">
          <ol className="space-y-1.5" aria-label="Floors">
            {OSI_LAYERS.map((l) => {
              const open = floorUnlocked(progress, l.number)
              const finished = isCompleted(progress, floorChallengeId(l.number))
              return (
                <li key={l.number}>
                  <button
                    type="button"
                    onClick={() => pick(l.number)}
                    aria-pressed={floor === l.number}
                    aria-label={`Layer ${l.number} ${l.name}, ${open ? (finished ? 'challenge complete' : 'unlocked') : 'locked'}`}
                    className="flex w-full items-center gap-2 border-[3px] border-black/80 px-2 py-2 text-left text-sm font-bold text-white"
                    style={{ background: open ? layerCss(l.number) : '#6b7280', outline: floor === l.number ? '3px solid #fde047' : 'none', outlineOffset: 1 }}
                  >
                    <span className="font-pixel w-5 text-xs">{l.number}</span>
                    <span className="flex-1">{l.name}</span>
                    {!open && <Lock size={16} aria-hidden />}
                    {open && !finished && <Unlock size={16} aria-hidden />}
                    {finished && <Check size={16} aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ol>

          <div key={`${floor}-${running}`}>
            {!unlocked ? (
              <LockedFloor floor={floor} onGo={pick} />
            ) : running ? (
              <>
                <p className="font-pixel mb-3 text-[10px]">FLOOR {floor} CHALLENGE</p>
                <ChallengeRunner
                  title={`Layer ${floor}: ${OSI_BY_NUMBER[floor].name}`}
                  challenge={fc.challenge}
                  onPass={(answers) => progressStore.completeFloor(floor, answers, `Floor ${floor} challenge`)}
                  describeUnlock={(r) => (r.unlockedFloor ? `Floor ${r.unlockedFloor} (${OSI_BY_NUMBER[r.unlockedFloor].name}) is now unlocked!` : 'You have mastered every floor of the tower!')}
                  onExit={() => setRunning(false)}
                  exitLabel="Back to the floor"
                />
              </>
            ) : (
              <>
                <FloorDetails floor={floor} />
                <div className="mt-4 border-[3px] border-black/60 bg-white/60 p-3">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <Target size={16} aria-hidden /> Floor challenge: {fc.challenge.questions.length} questions
                    {done ? <span className="text-emerald-700">(complete)</span> : <span className="text-indigo-700">+{fc.xp} XP</span>}
                  </p>
                  <p className="mt-1 text-xs text-slate-700">
                    {done
                      ? floor < 7
                        ? `Floor ${floor + 1} is unlocked. You can replay this challenge for practice; it pays no more XP.`
                        : 'You have completed the whole tower. Replaying is practice only.'
                      : floor < 7
                        ? `Pass it to unlock floor ${floor + 1}.`
                        : 'Pass it to finish the tower.'}
                  </p>
                  <button type="button" className="pixel-btn mt-3" onClick={() => setRunning(true)}>
                    {done ? 'Practice challenge' : 'Start challenge'}
                  </button>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t-2 border-black/20 pt-3">
                  <button type="button" className="pixel-btn" onClick={ride}>
                    <span className="inline-flex items-center gap-2">
                      <ChevronsUp size={14} aria-hidden /> Ride elevator to floor {floor}
                    </span>
                  </button>
                  <button type="button" className="pixel-btn" onClick={() => openPanel('missions', gameStore.get().panelReturn)}>
                    Missions
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Shell>
  )
}

function StructureInfo({ id }: { id: StructureId }) {
  const s = STRUCTURE_BY_ID[id]
  return (
    <Shell title={s.name} accent={s.accent} onClose={closePanel}>
      <span className="font-pixel inline-block border-2 border-black/70 px-2 py-1 text-[10px] text-white" style={{ background: s.accent }}>
        {s.layerTag}
      </span>
      <p className="mt-3 text-sm leading-relaxed">{s.concept}</p>
      <Heading>Key ideas</Heading>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
        {s.keyFacts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <div className="mt-4 flex gap-3 border-[3px] border-black/60 bg-white/60 p-3">
        <Target size={20} className="mt-0.5 shrink-0" aria-hidden />
        <div className="text-sm">
          <p className="font-bold">Mission: {s.mission.title}</p>
          <p className="text-slate-700">{s.mission.summary}</p>
          <p className="mt-1 text-xs font-semibold text-amber-800">Not playable yet: this mission is built in development phase {s.mission.phase}.</p>
        </div>
      </div>
      <div className="mt-4">
        <button type="button" className="pixel-btn" onClick={closePanel}>
          Back to the world
        </button>
      </div>
    </Shell>
  )
}

function TcpIpPanel() {
  return (
    <Shell title="TCP/IP and OSI Models" accent="#0ea5e9" onClose={closePanel} wide>
      <ModelComparison />
    </Shell>
  )
}

function ActivePanel({ panel }: { panel: NonNullable<ReturnType<typeof gameStore.get>['panel']> }) {
  switch (panel) {
    case 'osi-tower':
      return <OsiTower />
    case 'missions':
      return <MissionsPanel />
    case 'mission-run':
      return <MissionRun />
    case 'tcpip':
      return <TcpIpPanel />
    case 'journey':
      return <JourneyPanel />
    case 'device':
      return <DevicePanel />
    case 'map':
      return <WorldMapPanel />
    case 'spawn-village':
      return <WelcomePanel />
    case 'construction-yard':
      return <YardConsole />
    default:
      return <StructureInfo id={panel} />
  }
}

export function PanelHost() {
  const panel = useGame((s) => s.panel)
  const screen = useGame((s) => s.screen)
  return <AnimatePresence>{screen === 'panel' && panel && <ActivePanel key={panel} panel={panel} />}</AnimatePresence>
}
