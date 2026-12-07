import { MapPin, Navigation } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { MAP_SIZE, getMapPixels, toMap } from '../nav/mapImage'
import { bearingTo, destinationFor, playerPose, teleportToLocation, teleportable, type Destination } from '../nav/nav'
import { discoveredLocations, isDiscovered, nextQuest, type ProgressState } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { LOCATIONS, ZONES } from '../world/layout'
import { closePanel } from '../store'
import { Shell } from './PanelShell'

/** The current destination of the active quest, recomputed only when progress changes. */
export function useDestination(): Destination | null {
  const state = useProgress((p) => p.state)
  return useMemo(() => destinationFor(nextQuest(state)), [state])
}

function BaseMap({ size }: { size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(MAP_SIZE, MAP_SIZE)
    img.data.set(getMapPixels())
    ctx.putImageData(img, 0, 0)
  }, [])
  return <canvas ref={ref} width={MAP_SIZE} height={MAP_SIZE} className="absolute inset-0" style={{ width: size, height: size, imageRendering: 'pixelated' }} aria-hidden />
}

/** Draws discovered zones, discovered places, the destination marker and the player arrow. Called a few times a second. */
function drawOverlay(ctx: CanvasRenderingContext2D, state: ProgressState, dest: Destination | null, big: boolean) {
  ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE)
  const found = new Set(discoveredLocations(state))
  for (const z of ZONES) {
    const known = LOCATIONS.some((l) => l.zone === z.id && found.has(l.id))
    const [x, y] = toMap(z.pad.x0, z.pad.z0)
    ctx.fillStyle = known ? z.color + '55' : 'rgba(15,23,42,0.45)'
    ctx.fillRect(x, y, z.pad.x1 - z.pad.x0, z.pad.z1 - z.pad.z0)
    if (known) {
      ctx.strokeStyle = z.color
      ctx.lineWidth = 1
      ctx.strokeRect(x + 0.5, y + 0.5, z.pad.x1 - z.pad.x0 - 1, z.pad.z1 - z.pad.z0 - 1)
    }
  }
  for (const l of LOCATIONS) {
    if (!found.has(l.id)) continue
    const [x, y] = toMap(l.spot[0], l.spot[1])
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(x, y, big ? 1.6 : 2, 0, Math.PI * 2)
    ctx.fill()
  }
  if (dest) {
    const [x, y] = toMap(dest.x, dest.z)
    const r = big ? 3.2 : 4
    ctx.fillStyle = '#facc15'
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, y - r)
    ctx.lineTo(x + r, y)
    ctx.lineTo(x, y + r)
    ctx.lineTo(x - r, y)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  // the player: a triangle pointing the way they face (north is up)
  const [px, py] = toMap(playerPose.x, playerPose.z)
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(-playerPose.yaw)
  ctx.fillStyle = '#ef4444'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1
  const s = big ? 3.4 : 4.4
  ctx.beginPath()
  ctx.moveTo(0, -s)
  ctx.lineTo(s * 0.8, s * 0.8)
  ctx.lineTo(0, s * 0.35)
  ctx.lineTo(-s * 0.8, s * 0.8)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

function MapLayers({ size, big }: { size: number; big: boolean }) {
  const overlay = useRef<HTMLCanvasElement>(null)
  const dest = useDestination()
  const destRef = useRef(dest)
  destRef.current = dest
  useEffect(() => {
    const ctx = overlay.current?.getContext('2d')
    if (!ctx) return
    const draw = () => drawOverlay(ctx, progressStore.get().state, destRef.current, big)
    draw()
    const t = setInterval(draw, 120)
    return () => clearInterval(t)
  }, [big])
  return (
    <>
      <BaseMap size={size} />
      <canvas ref={overlay} width={MAP_SIZE} height={MAP_SIZE} className="absolute inset-0" style={{ width: size, height: size, imageRendering: 'pixelated' }} aria-hidden />
    </>
  )
}

/** The small corner map. It never covers the middle of the screen. */
export function Minimap() {
  const size = 150
  return (
    <div className="pointer-events-none border-4 border-black/80 bg-black/55 p-1" style={{ width: size + 8 }} role="img" aria-label="Minimap: your position, discovered places and the current destination">
      <div className="relative" style={{ width: size, height: size }}>
        <MapLayers size={size} big={false} />
      </div>
    </div>
  )
}

/** Arrow and distance toward the active destination. Updates a few times a second without re-rendering React. */
export function DestinationReadout() {
  const dest = useDestination()
  const arrow = useRef<SVGSVGElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!dest) return
    const tick = () => {
      const b = bearingTo(playerPose.x, playerPose.z, playerPose.yaw, dest.x, dest.z)
      if (arrow.current) arrow.current.style.transform = `rotate(${(-b.relative * 180) / Math.PI}deg)`
      if (text.current) text.current.textContent = b.distance < 12 ? 'You have arrived' : `${Math.round(b.distance)} m`
    }
    tick()
    const t = setInterval(tick, 150)
    return () => clearInterval(t)
  }, [dest])
  if (!dest) return null
  return (
    <div className="mt-1.5 flex items-center gap-2 border-t-2 border-white/20 pt-1.5">
      <Navigation ref={arrow} size={16} className="shrink-0 text-yellow-300 transition-transform" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[11px] text-white">{dest.name}</span>
      <span ref={text} className="font-pixel text-[8px] text-yellow-200" />
    </div>
  )
}

/** The big map: every place, discovered or not, the destination, and teleport buttons for discovered places. */
export function WorldMapPanel() {
  const state = useProgress((p) => p.state)
  const dest = useDestination()
  const size = 512
  const found = new Set(discoveredLocations(state))
  const tele = teleportable((id) => isDiscovered(state, id))
  return (
    <Shell title="World Map" accent="#0f766e" onClose={closePanel} wide>
      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <div className="relative mx-auto border-4 border-black/70" style={{ width: size, height: size, maxWidth: '100%' }}>
          <MapLayers size={size} big />
          {LOCATIONS.map((l) => {
            const [x, y] = toMap(l.spot[0], l.spot[1])
            const known = found.has(l.id)
            return (
              <span
                key={l.id}
                className="font-pixel pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-[8px] text-white [text-shadow:1px_1px_0_#000,-1px_-1px_0_#000,1px_-1px_0_#000,-1px_1px_0_#000]"
                style={{ left: `${(x / MAP_SIZE) * 100}%`, top: `${(y / MAP_SIZE) * 100 - 3.2}%`, opacity: known ? 1 : 0.55 }}
              >
                {known ? l.name : '?'}
              </span>
            )
          })}
        </div>
        <div className="min-w-0">
          {dest && (
            <p className="mb-3 flex items-start gap-2 border-[3px] border-black/60 bg-yellow-100 p-2 text-sm">
              <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                <strong>Next mission:</strong> {dest.purpose} at {dest.name} (yellow diamond).
              </span>
            </p>
          )}
          <h3 className="font-pixel mb-2 text-[10px]">
            PLACES {found.size} / {LOCATIONS.length} DISCOVERED
          </h3>
          <ul className="space-y-1.5">
            {LOCATIONS.map((l) => {
              const known = found.has(l.id)
              const canGo = tele.some((t) => t.id === l.id)
              return (
                <li key={l.id} className="flex items-center gap-2 border-2 border-black/40 bg-white/60 px-2 py-1 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-bold ${known ? '' : 'text-slate-500'}`}>{known ? l.name : 'Undiscovered place'}</span>
                    <span className="block truncate text-[11px] text-slate-600">{known ? l.blurb : `Explore to find it and earn ${l.xp} XP`}</span>
                  </span>
                  <button type="button" className="pixel-btn !px-2 !py-1 !text-[9px]" disabled={!canGo} onClick={() => teleportToLocation(l.id)} aria-label={canGo ? `Teleport to ${l.name}` : `${l.name} is not discovered yet`}>
                    {l.id === 'spawn-village' ? 'Spawn' : 'Teleport'}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-700">Red arrow: you. White dots: places you have discovered. Shaded zones are still unexplored. Teleporting needs a discovered place.</p>
    </Shell>
  )
}
