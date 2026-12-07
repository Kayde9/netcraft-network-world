import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { playerPose, spotY } from '../nav/nav'
import { useDestination } from '../ui/MapViews'
import { LOCATION_BY_ID } from '../world/layout'

const HEIGHT = 46

/** A thin pulsing column of light over the active mission's destination, visible from across the island. */
export function DestinationBeacon() {
  const dest = useDestination()
  const ref = useRef<THREE.Mesh>(null!)
  const geometry = useMemo(() => new THREE.BoxGeometry(0.7, HEIGHT, 0.7), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const y = dest ? spotY(LOCATION_BY_ID[dest.locationId]) : 0

  useFrame(({ clock }) => {
    const m = ref.current
    if (!m || !dest) return
    // Fade away once the player is standing there.
    const near = Math.hypot(playerPose.x - dest.x, playerPose.z - dest.z) < 10
    m.visible = !near
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.28 + Math.sin(clock.elapsedTime * 2.2) * 0.1
  })

  if (!dest) return null
  return (
    <mesh ref={ref} geometry={geometry} position={[dest.x, y + HEIGHT / 2, dest.z]}>
      <meshBasicMaterial color="#facc15" transparent opacity={0.3} depthWrite={false} toneMapped={false} fog={false} />
    </mesh>
  )
}
