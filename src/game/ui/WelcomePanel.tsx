import { Map as MapIcon } from 'lucide-react'
import { LOCATIONS } from '../world/layout'
import { STRUCTURE_BY_ID } from '../world/structures'
import { closePanel, openPanel } from '../store'
import { Heading, Shell } from './PanelShell'

const CONTROLS: Array<[string, string]> = [
  ['W A S D', 'Walk'],
  ['Mouse', 'Look around'],
  ['Space', 'Jump'],
  ['Shift', 'Sprint'],
  ['E', 'Use what you are next to'],
  ['M', 'Missions and progress'],
  ['G', 'World map'],
  ['N', 'Show or hide the minimap'],
  ['V', 'First or third person'],
  ['H', 'Controls help'],
  ['Esc', 'Pause menu'],
]

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

function direction(dx: number, dz: number): string {
  const a = Math.atan2(dx, -dz) // 0 = north, clockwise
  return COMPASS[Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8]
}

/** The welcome board in the spawn village: how to play, and where everything is relative to the board. */
export function WelcomePanel() {
  const board = STRUCTURE_BY_ID['spawn-village']
  const [bx, bz] = board.center
  const places = LOCATIONS.filter((l) => l.id !== 'spawn-village')
    .map((l) => ({ l, d: Math.hypot(l.spot[0] - bx, l.spot[1] - bz), dir: direction(l.spot[0] - bx, l.spot[1] - bz) }))
    .sort((a, b) => a.d - b.d)
  return (
    <Shell title="Welcome to Network World" accent="#16a34a" onClose={closePanel} wide>
      <p className="text-sm leading-relaxed">
        This island is a network you can walk around. Each district teaches a part of how data moves: learn the layers, send a message, fix broken networks, and build your own.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <Heading>Controls</Heading>
          <dl className="space-y-1">
            {CONTROLS.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-2 border-b border-black/10 pb-1 text-sm">
                <dt className="font-pixel text-[9px]">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <Heading>Where to go (from this board)</Heading>
          <ul className="space-y-1">
            {places.map(({ l, d, dir }) => (
              <li key={l.id} className="flex items-baseline justify-between gap-2 border-b border-black/10 pb-1 text-sm">
                <span className="min-w-0 truncate font-semibold">{l.name}</span>
                <span className="shrink-0 text-xs text-slate-700">
                  {Math.round(d)} m {dir}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-700">Your next mission is marked with a yellow diamond on the map and a beam of light in the world. Follow the gravel roads.</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t-2 border-black/20 pt-3">
        <button type="button" className="pixel-btn" onClick={() => openPanel('map')}>
          <span className="inline-flex items-center gap-2">
            <MapIcon size={14} aria-hidden /> Open the world map
          </span>
        </button>
        <button type="button" className="pixel-btn" onClick={() => openPanel('missions')}>
          Missions
        </button>
        <button type="button" className="pixel-btn" onClick={closePanel}>
          Back to the world
        </button>
      </div>
    </Shell>
  )
}
