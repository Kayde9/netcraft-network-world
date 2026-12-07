import { Sky, Sparkles } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import type { LayerNumber } from '../../simulation/types'
import { floorUnlocked } from '../progress/progression'
import { useProgress } from '../progress/progressStore'
import { useGame } from '../store'
import { layerColor } from '../world/structures'
import { WATER_Y } from '../world/terrain'
import { labelWorldPositions } from './labels'

const LAYERS: LayerNumber[] = [7, 6, 5, 4, 3, 2, 1]
const LOCKED_COLOR = 0x6b7280
const ORBIT_CENTER = new THREE.Vector3(0.5, 37, -1.5)

function Water() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, WATER_Y, 0]}>
      <planeGeometry args={[400, 400]} />
      <meshLambertMaterial color="#3d8fe0" transparent opacity={0.72} />
    </mesh>
  )
}

const CLOUDS: Array<[number, number, number, number]> = [
  [-40, 52, -30, 9], [30, 58, -50, 12], [55, 50, 20, 8], [-25, 60, 45, 11], [10, 54, 60, 7], [-60, 56, 5, 10],
]

function Clouds() {
  const group = useRef<THREE.Group>(null!)
  useFrame((_, dt) => {
    for (const c of group.current.children) {
      c.position.x += dt * 1.2
      if (c.position.x > 90) c.position.x = -90
    }
  })
  return (
    <group ref={group}>
      {CLOUDS.map(([x, y, z, w], i) => (
        <group key={i} position={[x, y, z]}>
          <mesh>
            <boxGeometry args={[w, 2, w * 0.5]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh position={[w * 0.2, 1.4, 0]}>
            <boxGeometry args={[w * 0.5, 1.6, w * 0.35]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Seven cubes orbiting above the tower, one per OSI layer. A layer is grey until its floor is unlocked. */
function FloatingLayers() {
  const group = useRef<THREE.Group>(null!)
  const progress = useProgress((p) => p.state)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    group.current.children.forEach((c, i) => {
      const a = t * 0.35 + (i / 7) * Math.PI * 2
      c.position.set(Math.cos(a) * 6, Math.sin(t * 1.2 + i) * 0.5, Math.sin(a) * 6)
      c.rotation.y = t * 0.8 + i
      const key = `layer:${LAYERS[i]}`
      const target = labelWorldPositions.get(key) ?? new THREE.Vector3()
      target.copy(c.position).add(ORBIT_CENTER)
      labelWorldPositions.set(key, target)
    })
  })
  return (
    <group position={ORBIT_CENTER}>
      <group ref={group}>
        {LAYERS.map((n) => (
          <mesh key={n}>
            <boxGeometry args={[1.5, 1.5, 1.5]} />
            <meshBasicMaterial color={floorUnlocked(progress, n) ? layerColor(n) : LOCKED_COLOR} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function WorldDecor() {
  const atmosphere = useGame((s) => s.atmosphere)
  return (
    <>
      <Sky sunPosition={[80, 60, 40]} turbidity={4} rayleigh={1.2} />
      {atmosphere && <fog attach="fog" args={['#cfe9ff', 70, 190]} />}
      <ambientLight intensity={1.15} />
      <directionalLight position={[40, 70, 25]} intensity={1.6} />
      <Water />
      <Clouds />
      <FloatingLayers />
      {atmosphere && <Sparkles count={110} scale={[110, 14, 96]} position={[0, 9, 0]} size={5} speed={0.25} color="#fff3b0" opacity={0.8} />}
    </>
  )
}
