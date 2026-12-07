import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { aimAt, type Ray } from '../build/aiming'
import { SLOT_TOOLS, yardStore } from '../build/yardStore'
import { playerPose } from '../nav/nav'
import { gameStore, openPanel } from '../store'
import { insideFence } from '../world/yardLayout'

/**
 * Turns the crosshair and the mouse into construction actions while the player stands inside the yard fence.
 * Left click uses the tool in the selected hotbar slot, Shift + left click picks a device up, right click cancels,
 * R rotates, X removes the device under the crosshair, Z (or Ctrl+Z) undoes.
 */
const scratch = new THREE.Vector3()

export function YardController() {
  const camera = useThree((s) => s.camera)

  useFrame(() => {
    const g = gameStore.get()
    const inYard = (g.screen === 'playing' || g.screen === 'panel') && insideFence(playerPose.x, playerPose.z)
    if (inYard !== g.inYard) gameStore.set({ inYard })
    yardStore.setEditable(inYard)
    if (!inYard || g.screen !== 'playing') return yardStore.clearAim()
    const dir = camera.getWorldDirection(scratch)
    const ray: Ray = { ox: camera.position.x, oy: camera.position.y, oz: camera.position.z, dx: dir.x, dy: dir.y, dz: dir.z }
    yardStore.setAim(aimAt(yardStore.get().topo, ray, yardStore.get().moving))
  })

  useEffect(() => {
    const active = () => {
      const g = gameStore.get()
      return g.screen === 'playing' && g.inYard && !!document.pointerLockElement
    }
    const down = (e: MouseEvent) => {
      if (!active()) return
      const tool = SLOT_TOOLS[gameStore.get().selectedSlot]
      if (e.button === 2) {
        yardStore.cancel()
      } else if (e.button === 0) {
        const aimed = yardStore.get().aim.device
        if (e.shiftKey && aimed) {
          yardStore.pickUp(aimed)
        } else if (tool === 'hint') {
          yardStore.hint()
        } else {
          const r = yardStore.primary(tool)
          if (r.inspect) openPanel('construction-yard')
        }
      }
    }
    const key = (e: KeyboardEvent) => {
      if (!active() || e.repeat) return
      if (e.code === 'KeyR') yardStore.rotatePreview()
      else if (e.code === 'KeyX') yardStore.removeAimed()
      else if (e.code === 'KeyZ') yardStore.undo()
    }
    const menu = (e: Event) => {
      if (active()) e.preventDefault()
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    window.addEventListener('contextmenu', menu)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key)
      window.removeEventListener('contextmenu', menu)
      yardStore.clearAim()
    }
  }, [])

  return null
}
