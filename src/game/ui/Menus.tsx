import { AnimatePresence, motion } from 'framer-motion'
import { FlaskConical, Home, ListChecks, Network, Play, RotateCcw, Sparkles } from 'lucide-react'
import { getWorld } from '../world/world'
import { levelInfo } from '../progress/progression'
import { useProgress } from '../progress/progressStore'
import { gameStore, openPanel, releaseLock, startPlaying, useGame } from '../store'

const LOGO_COLORS = ['#5fae3a', '#4f9632', '#8a5a35', '#8c8c92', '#3b82f6', '#f5c542', '#e5484d', '#6366f1']

function Logo() {
  return (
    <h1 className="font-pixel flex flex-wrap justify-center gap-1.5 text-3xl leading-none sm:text-5xl" aria-label="NetCraft">
      {'NETCRAFT'.split('').map((ch, i) => (
        <motion.span
          key={i}
          aria-hidden
          initial={{ y: -30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: i * 0.06, type: 'spring', stiffness: 300, damping: 14 }}
          className="inline-block px-1.5 pb-1.5 pt-2 text-white"
          style={{ background: LOGO_COLORS[i], border: '4px solid #1b1b1b', boxShadow: 'inset 4px 4px 0 rgba(255,255,255,.35), inset -4px -4px 0 rgba(0,0,0,.3), 5px 5px 0 rgba(0,0,0,.35)', textShadow: '3px 3px 0 rgba(0,0,0,.4)' }}
        >
          {ch}
        </motion.span>
      ))}
    </h1>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="pixel-btn flex w-full items-center justify-between gap-3">
      <span>{label}</span>
      <span className={on ? 'text-emerald-300' : 'text-red-300'}>{on ? 'ON' : 'OFF'}</span>
    </button>
  )
}

export function MainMenu() {
  const screen = useGame((s) => s.screen)
  const atmosphere = useGame((s) => s.atmosphere)
  const xp = useProgress((p) => p.xp)
  const info = levelInfo(xp)
  return (
    <AnimatePresence>
      {screen === 'menu' && (
        <motion.div key="menu" className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-sky-900/35 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="text-center">
            <Logo />
            <p className="font-pixel mt-5 text-[10px] leading-relaxed text-white [text-shadow:2px_2px_0_#000] sm:text-xs">Explore. Build. Send packets.</p>
            <p className="font-pixel mt-3 text-[9px] text-emerald-200 [text-shadow:2px_2px_0_#000]">LV {info.level} {info.rank} · {xp} XP</p>
          </div>
          <div className="flex w-full max-w-sm flex-col gap-3">
            <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={startPlaying}>
              <Play size={16} aria-hidden /> Play
            </button>
            <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={() => openPanel('missions', 'menu')}>
              <ListChecks size={16} aria-hidden /> Missions and Progress
            </button>
            <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={() => openPanel('tcpip', 'menu')}>
              <Network size={16} aria-hidden /> TCP/IP Model
            </button>
            <Toggle label="Atmosphere" on={atmosphere} onChange={(v) => gameStore.set({ atmosphere: v })} />
            <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={() => gameStore.set({ screen: 'classic' })}>
              <FlaskConical size={16} aria-hidden /> Classic Lab (2D)
            </button>
          </div>
          <p className="max-w-md text-center text-xs text-white [text-shadow:1px_1px_0_#000]">
            All network traffic in NetCraft is simulated. Nothing is captured from or sent to a real network. Textures and models are original and not affiliated with Minecraft.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function PauseMenu() {
  const screen = useGame((s) => s.screen)
  const atmosphere = useGame((s) => s.atmosphere)
  const third = useGame((s) => s.thirdPerson)
  const controls = useGame((s) => s.showControls)
  return (
    <AnimatePresence>
      {screen === 'paused' && (
        <motion.div key="pause" className="absolute inset-0 z-40 flex items-center justify-center bg-black/50 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal="true" aria-label="Paused">
          <div className="pixel-panel w-full max-w-sm p-5">
            <h2 className="font-pixel mb-4 text-center text-sm">PAUSED</h2>
            <div className="flex flex-col gap-3">
              <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={startPlaying} autoFocus>
                <Play size={16} aria-hidden /> Resume
              </button>
              <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={() => openPanel('missions')}>
                <ListChecks size={16} aria-hidden /> Missions and progress
              </button>
              <button type="button" className="pixel-btn inline-flex items-center justify-center gap-2" onClick={() => openPanel('tcpip')}>
                <Network size={16} aria-hidden /> TCP/IP model
              </button>
              <Toggle label="Third person (V)" on={third} onChange={(v) => gameStore.set({ thirdPerson: v })} />
              <Toggle label="Controls help (H)" on={controls} onChange={(v) => gameStore.set({ showControls: v })} />
              <Toggle label="Atmosphere" on={atmosphere} onChange={(v) => gameStore.set({ atmosphere: v })} />
              <button
                type="button"
                className="pixel-btn inline-flex items-center justify-center gap-2"
                onClick={() => {
                  gameStore.teleportTo(getWorld().spawn.x, getWorld().spawn.y, getWorld().spawn.z)
                  startPlaying()
                }}
              >
                <RotateCcw size={16} aria-hidden /> Return to spawn
              </button>
              <button
                type="button"
                className="pixel-btn inline-flex items-center justify-center gap-2"
                onClick={() => {
                  releaseLock()
                  gameStore.set({ screen: 'menu', panel: null, nearby: null })
                }}
              >
                <Home size={16} aria-hidden /> Main menu
              </button>
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-slate-700">
              <Sparkles size={12} aria-hidden /> Press Esc in game to open this menu.
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
