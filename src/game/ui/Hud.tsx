import { AnimatePresence, motion } from 'framer-motion'
import { BrickWall, Cable, HelpCircle, ListChecks, Lightbulb, Map as MapIcon, Menu, Monitor, Network, Router, Search, Server, Wifi, type LucideIcon } from 'lucide-react'
import { gameStore, openPanel, releaseLock, useGame } from '../store'
import { deviceById } from '../world/journeyLayout'
import { useJourney } from '../journey/journeyStore'
import { JourneyHud, RoleStatusPanels, useJourneyActive } from './JourneyHud'
import { Minimap } from './MapViews'
import { QuestTracker, XpBar } from './ProgressHud'
import { YARD_TOOL_HINTS, YardHud } from './YardHud'
import { SLOT_TOOLS } from '../build/yardStore'
import { STRUCTURE_BY_ID } from '../world/structures'

interface Slot {
  label: string
  icon: LucideIcon
  hint: string
}

/** Inventory: in the Network Construction Yard each slot is a building tool. */
export const HOTBAR: Slot[] = [
  { label: 'Computer', icon: Monitor, hint: 'An end host with an IP address.' },
  { label: 'Server', icon: Server, hint: 'A host that listens on ports.' },
  { label: 'Ethernet Switch', icon: Network, hint: 'Forwards frames by MAC address inside one subnet.' },
  { label: 'Router', icon: Router, hint: 'Forwards packets between subnets by IP address.' },
  { label: 'Network Cable', icon: Cable, hint: 'Connects two devices.' },
  { label: 'Firewall', icon: BrickWall, hint: 'Allows or blocks traffic by rule.' },
  { label: 'Wireless Access Point', icon: Wifi, hint: 'Bridges wireless clients onto the wired network.' },
  { label: 'Packet Inspector', icon: Search, hint: 'Shows the headers of a simulated packet.' },
  { label: 'Hint Lantern', icon: Lightbulb, hint: 'Optional hints for the current mission.' },
]

export function Hud() {
  const nearby = useGame((s) => (s.screen === 'playing' ? s.nearby : null))
  const nearbyDevice = useGame((s) => (s.screen === 'playing' ? s.nearbyDevice : null))
  const journeyActive = useJourneyActive()
  const minimapOn = useGame((s) => s.minimapOn)
  const config = useJourney((s) => s.config)
  const slot = useGame((s) => s.selectedSlot)
  const third = useGame((s) => s.thirdPerson)
  const inYard = useGame((s) => s.inYard)
  const item = HOTBAR[slot]
  const hint = inYard ? YARD_TOOL_HINTS[SLOT_TOOLS[slot]] : item.hint
  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden>
        <div className="absolute -left-2 top-[-1px] h-[2px] w-4 bg-white/90 mix-blend-difference" />
        <div className="absolute left-[-1px] -top-2 h-4 w-[2px] bg-white/90 mix-blend-difference" />
      </div>

      <div className="absolute left-3 top-3 flex flex-col items-start gap-2">
        <div className="font-pixel w-52 border-4 border-black/80 bg-black/55 px-3 py-1.5 text-[10px] leading-relaxed text-white">
          NETWORK WORLD
          <span className="ml-2 text-[8px] text-emerald-300">{third ? '3rd person' : '1st person'}</span>
        </div>
        <XpBar />
      </div>
      <div className="pointer-events-none absolute right-3 top-16 flex flex-col items-end gap-2">
        {minimapOn && <Minimap />}
        {!journeyActive && <QuestTracker />}
      </div>
      <JourneyHud />
      <YardHud />
      <RoleStatusPanels />

      <div className="pointer-events-auto absolute right-3 top-3 flex gap-2">
        <button type="button" className="pixel-btn !px-3 !py-2" onClick={() => openPanel('map')} aria-label="World map (G)">
          <MapIcon size={16} />
        </button>
        <button type="button" className="pixel-btn !px-3 !py-2" onClick={() => openPanel('missions')} aria-label="Missions and progress (M)">
          <ListChecks size={16} />
        </button>
        <button type="button" className="pixel-btn !px-3 !py-2" onClick={() => gameStore.set({ showControls: !gameStore.get().showControls })} aria-label="Toggle controls help (H)">
          <HelpCircle size={16} />
        </button>
        <button
          type="button"
          className="pixel-btn !px-3 !py-2"
          onClick={() => {
            gameStore.set({ screen: 'paused' })
            releaseLock()
          }}
          aria-label="Pause menu (Esc)"
        >
          <Menu size={16} />
        </button>
      </div>

      <AnimatePresence>
        {(nearbyDevice || nearby) && (
          <motion.div
            key={nearbyDevice ?? nearby}
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            className="font-pixel absolute bottom-28 left-1/2 -translate-x-1/2 whitespace-nowrap border-4 border-black/80 bg-black/70 px-4 py-3 text-[11px] text-white"
          >
            <span className="mr-2 border-2 border-white/80 bg-white/20 px-1.5">E</span>
            {nearbyDevice ? `Inspect ${nearbyDevice === 'sender' ? config.senderName : nearbyDevice === 'receiver' ? config.receiverName : deviceById(nearbyDevice).label}` : STRUCTURE_BY_ID[nearby!].name}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <p className="font-pixel max-w-[90vw] truncate bg-black/55 px-2 py-1 text-[9px] text-white" aria-live="polite">
          {item.label}: {hint}
        </p>
        <div className="pointer-events-auto flex border-4 border-black/85 bg-black/55 p-1" role="toolbar" aria-label="Hotbar">
          {HOTBAR.map((h, i) => {
            const Icon = h.icon
            const on = i === slot
            return (
              <button
                key={h.label}
                type="button"
                onClick={() => gameStore.set({ selectedSlot: i })}
                aria-label={`${h.label} (slot ${i + 1})`}
                aria-pressed={on}
                className={`relative flex h-11 w-11 items-center justify-center border-[3px] sm:h-12 sm:w-12 ${on ? 'border-white bg-white/30' : 'border-slate-500/80 bg-slate-700/60 hover:bg-slate-600/70'} text-white`}
              >
                <Icon size={22} aria-hidden />
                <span className="font-pixel absolute bottom-0 right-0.5 text-[8px] text-white/80">{i + 1}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

const CONTROLS: Array<[string, string]> = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look around'],
  ['Space', 'Jump'],
  ['Shift', 'Sprint'],
  ['E', 'Interact with a building'],
  ['V', 'Switch first / third person'],
  ['1 - 9 / Wheel', 'Choose hotbar item'],
  ['M', 'Missions and progress'],
  ['G', 'World map'],
  ['N', 'Minimap on or off'],
  ['P N B', 'Journey: pause, next, back'],
  ['[ ]', 'Journey speed'],
  ['I', 'Packet inspector'],
  ['H', 'Show or hide this help'],
  ['Esc', 'Pause menu'],
]

export function ControlsCard() {
  const show = useGame((s) => s.showControls)
  const screen = useGame((s) => s.screen)
  const journeyActive = useJourneyActive()
  const inYard = useGame((s) => s.inYard)
  // The controls card makes way for the journey readouts while a message is travelling.
  if (!show || screen !== 'playing' || journeyActive || inYard) return null
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden w-60 border-4 border-black/80 bg-black/60 p-3 text-white sm:block">
      <p className="font-pixel mb-2 text-[9px] text-emerald-300">CONTROLS</p>
      <dl className="space-y-1">
        {CONTROLS.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-2 text-[11px]">
            <dt className="font-pixel text-[8px] text-yellow-200">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
