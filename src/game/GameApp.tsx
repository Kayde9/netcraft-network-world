import { Canvas } from '@react-three/fiber'
import { useEffect } from 'react'
import { journeyStore } from './journey/journeyStore'
import { DestinationBeacon } from './scene/DestinationBeacon'
import { JourneyScene } from './scene/JourneyScene'
import { LabelProjector } from './scene/LabelProjector'
import { Player } from './scene/Player'
import { YardController } from './scene/YardController'
import { YardScene } from './scene/YardScene'
import { VoxelWorld } from './scene/VoxelWorld'
import { WorldDecor } from './scene/WorldDecor'
import { closePanel, gameStore, setLockTarget, useGame } from './store'
import { ControlsCard, Hud } from './ui/Hud'
import { LabelOverlay } from './ui/LabelOverlay'
import { MainMenu, PauseMenu } from './ui/Menus'
import { PanelHost } from './ui/Panels'
import { RewardToast } from './ui/ProgressHud'

/** Full-screen 3D game. The canvas stays mounted behind every menu so the world is always visible. */
export default function GameApp() {
  const inGame = useGame((s) => s.screen !== 'menu' && !(s.screen === 'panel' && s.panelReturn === 'menu'))
  useEffect(() => {
    const onLock = () => {
      const s = gameStore.get()
      // Pointer lock was lost (Esc, alt-tab): fall back to the pause menu, unless a panel is intentionally open.
      if (!document.pointerLockElement && s.screen === 'playing') gameStore.set({ screen: 'paused' })
    }
    const onError = () => {
      if (gameStore.get().screen === 'playing') gameStore.set({ screen: 'paused' })
    }
    const onKey = (e: KeyboardEvent) => {
      const s = gameStore.get()
      if (e.code === 'Escape' && s.screen === 'panel') {
        // Esc closes a panel opened from the title screen, and opens the pause menu for one opened in the world.
        if (s.panelReturn === 'menu') closePanel()
        else gameStore.set({ screen: 'paused', panel: null })
      }
    }
    // A running journey must not keep advancing behind the pause menu.
    const unsubscribe = gameStore.subscribe(() => {
      if (gameStore.get().screen === 'paused') journeyStore.dispatch('pause')
    })
    document.addEventListener('pointerlockchange', onLock)
    document.addEventListener('pointerlockerror', onError)
    window.addEventListener('keydown', onKey)
    return () => {
      unsubscribe()
      // Leaving the 3D world must not leave the journey ticking in the background.
      journeyStore.dispatch('pause')
      document.removeEventListener('pointerlockchange', onLock)
      document.removeEventListener('pointerlockerror', onError)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-sky-300">
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 75, near: 0.1, far: 260 }}
        onCreated={({ gl }) => setLockTarget(gl.domElement)}
      >
        <VoxelWorld />
        <WorldDecor />
        <JourneyScene />
        <DestinationBeacon />
        <YardScene />
        <YardController />
        <Player />
        <LabelProjector />
      </Canvas>
      <LabelOverlay />
      {inGame && <Hud />}
      <ControlsCard />
      <PanelHost />
      <RewardToast />
      <PauseMenu />
      <MainMenu />
    </div>
  )
}
