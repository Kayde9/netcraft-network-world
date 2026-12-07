import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { journeyStore } from '../journey/journeyStore'
import { progressStore } from '../progress/progressStore'
import { gameStore, openDevice, openPanel } from '../store'
import { DEVICE_INTERACT_RADIUS, JOURNEY_DEVICES } from '../world/journeyLayout'
import { EYE_HEIGHT, stepPlayer, type PlayerState } from '../world/physics'
import { STRUCTURES } from '../world/structures'
import { lockedFloorRescue } from '../world/towerGuard'
import { playerPose, undiscoveredNear } from '../nav/nav'
import { isDiscovered } from '../progress/progression'
import { isLand } from '../world/terrain'
import { getWorld } from '../world/world'

const HOTBAR_SLOTS = 9

/** Keyboard control of a running packet journey while exploring: P pause/resume, N next, B back, I inspector. */
function handleJourneyKey(code: string): void {
  const status = journeyStore.get().playback.status
  if (code === 'KeyP') journeyStore.dispatch(status === 'playing' ? 'pause' : status === 'paused' ? 'resume' : 'start')
  else if (code === 'KeyN' && status !== 'idle') journeyStore.dispatch('next')
  else if (code === 'KeyB' && status !== 'idle') journeyStore.dispatch('prev')
  else if (code === 'BracketLeft' || code === 'BracketRight') {
    const order = ['slow', 'normal', 'fast'] as const
    const i = order.indexOf(journeyStore.get().speed)
    journeyStore.setSpeed(order[Math.max(0, Math.min(2, i + (code === 'BracketRight' ? 1 : -1)))])
  } else if (code === 'KeyI') {
    journeyStore.setTab('inspect')
    openPanel('journey')
  }
}

/** First/third person controller. Simulation lives in `stepPlayer`; this only feeds it input and moves the camera. */
export function Player() {
  const camera = useThree((s) => s.camera)
  const avatar = useRef<THREE.Group>(null!)
  const world = getWorld()
  const player = useRef<PlayerState>({ x: world.spawn.x, y: world.spawn.y, z: world.spawn.z, vy: 0, onGround: false })
  const look = useRef({ yaw: world.spawn.yaw, pitch: 0.16 })
  const keys = useRef(new Set<string>())
  const lastTeleport = useRef(0)
  const orbit = useRef(0)
  const discoveryClock = useRef(0)

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const s = gameStore.get()
      if (e.code === 'KeyH' && s.screen !== 'menu') gameStore.set({ showControls: !s.showControls })
      if (s.screen !== 'playing') return
      keys.current.add(e.code)
      if (e.code === 'Space') e.preventDefault()
      if (e.code === 'KeyE' && s.nearbyDevice) openDevice(s.nearbyDevice)
      else if (e.code === 'KeyE' && s.nearby) openPanel(s.nearby === 'journey-plaza' ? 'journey' : s.nearby)
      handleJourneyKey(e.code)
      if (e.code === 'KeyM') openPanel('missions')
      if (e.code === 'KeyG') openPanel('map')
      if (e.code === 'KeyN') gameStore.set({ minimapOn: !s.minimapOn })
      if (e.code === 'KeyV') gameStore.set({ thirdPerson: !s.thirdPerson })
      if (/^Digit[1-9]$/.test(e.code)) gameStore.set({ selectedSlot: Number(e.code.slice(5)) - 1 })
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const move = (e: MouseEvent) => {
      if (!document.pointerLockElement || gameStore.get().screen !== 'playing') return
      look.current.yaw -= e.movementX * 0.0022
      look.current.pitch = Math.max(-1.5, Math.min(1.5, look.current.pitch - e.movementY * 0.0022))
    }
    const wheel = (e: WheelEvent) => {
      if (gameStore.get().screen !== 'playing') return
      const n = gameStore.get().selectedSlot + Math.sign(e.deltaY)
      gameStore.set({ selectedSlot: (n + HOTBAR_SLOTS) % HOTBAR_SLOTS })
    }
    const blur = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('mousemove', move)
    window.addEventListener('wheel', wheel, { passive: true })
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('blur', blur)
    }
  }, [])

  useFrame((_, dt) => {
    const g = gameStore.get()
    if (g.screen === 'menu' || (g.screen === 'panel' && g.panelReturn === 'menu')) {
      // Title screen: slow fly-around of the island.
      orbit.current += dt * 0.12
      camera.position.set(Math.cos(orbit.current) * 100, 58, Math.sin(orbit.current) * 86)
      camera.lookAt(0, 4, 0)
      avatar.current.visible = false
      return
    }
    const p = player.current
    const { yaw, pitch } = look.current

    if (g.teleport && g.teleport.id !== lastTeleport.current) {
      lastTeleport.current = g.teleport.id
      p.x = g.teleport.x
      p.y = g.teleport.y
      p.z = g.teleport.z
      p.vy = 0
      if (g.teleport.yaw !== undefined) look.current.yaw = g.teleport.yaw
      if (g.teleport.pitch !== undefined) look.current.pitch = g.teleport.pitch
    }

    if (g.screen === 'playing') {
      const k = keys.current
      const space = k.has('Space')
      player.current = stepPlayer(
        p,
        {
          forward: (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
          strafe: (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
          sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
          jump: space,
        },
        yaw,
        dt,
        world.grid,
        isLand,
      )

      // Progression guard: never allow standing on a tower floor that is still locked,
      // whatever route got the player there (elevator request, a jump, or edited saved data).
      const rescued = lockedFloorRescue(player.current, progressStore.highestFloor())
      if (rescued) player.current = rescued

      // A device within reach takes priority over the building behind it.
      let device: (typeof JOURNEY_DEVICES)[number]['id'] | null = null
      let deviceBest = DEVICE_INTERACT_RADIUS
      for (const d of JOURNEY_DEVICES) {
        const dist = Math.hypot(d.x - player.current.x, d.z - player.current.z)
        if (dist < deviceBest) {
          deviceBest = dist
          device = d.id
        }
      }
      if (device !== g.nearbyDevice) gameStore.set({ nearbyDevice: device })

      let nearest: string | null = null
      let best = Infinity
      for (const s of STRUCTURES) {
        const d = Math.hypot(s.center[0] - player.current.x, s.center[1] - player.current.z)
        const ratio = d / s.radius
        if (ratio < 1 && ratio < best) {
          best = ratio
          nearest = s.id
        }
      }
      if (nearest !== g.nearby) gameStore.set({ nearby: nearest as typeof g.nearby })
    }

    const q = player.current
    playerPose.x = q.x
    playerPose.z = q.z
    playerPose.yaw = yaw

    // Discover places the player walks into: a few checks a second, one small reward per place, ever.
    discoveryClock.current += dt
    if (g.screen === 'playing' && discoveryClock.current > 0.3) {
      discoveryClock.current = 0
      const state = progressStore.get().state
      for (const place of undiscoveredNear(q.x, q.z, (id) => isDiscovered(state, id))) progressStore.discover(place.id, `Discovered: ${place.name}`)
    }
    const eye = new THREE.Vector3(q.x, q.y + EYE_HEIGHT, q.z)
    camera.rotation.order = 'YXZ'
    camera.rotation.set(pitch, yaw, 0)
    if (g.thirdPerson) {
      const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      // Pull the camera back along the view ray, stopping before it enters a solid block.
      let arm = 0.4
      for (; arm < 4.2; arm += 0.2) {
        const px = eye.x - dir.x * (arm + 0.2)
        const py = eye.y - dir.y * (arm + 0.2)
        const pz = eye.z - dir.z * (arm + 0.2)
        if (world.grid.isSolid(Math.floor(px), Math.floor(py), Math.floor(pz))) break
      }
      camera.position.copy(eye).addScaledVector(dir, -arm)
    } else {
      camera.position.copy(eye)
    }
    avatar.current.visible = g.thirdPerson
    avatar.current.position.set(q.x, q.y, q.z)
    avatar.current.rotation.y = yaw
  })

  return (
    <group ref={avatar} visible={false}>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.5, 0.9, 0.3]} />
        <meshLambertMaterial color="#2f6fdf" />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <boxGeometry args={[0.55, 0.6, 0.35]} />
        <meshLambertMaterial color="#f2a65a" />
      </mesh>
      <mesh position={[0, 1.55, 0]}>
        <boxGeometry args={[0.45, 0.45, 0.45]} />
        <meshLambertMaterial color="#f5cfa0" />
      </mesh>
      <mesh position={[0, 1.7, 0.02]}>
        <boxGeometry args={[0.48, 0.14, 0.48]} />
        <meshLambertMaterial color="#5b3a1e" />
      </mesh>
    </group>
  )
}
