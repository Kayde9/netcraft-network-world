import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { getWorld } from '../world/world'
import type { Voxel } from '../world/voxels'

/** 16x16 pixel texture (original): soft noise with a darker outline so blocks read as cubes. */
function makePixelTexture(): THREE.CanvasTexture {
  const size = 16
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  let seed = 12345
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967295)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1
      const v = edge ? 0.74 : 0.86 + rand() * 0.14
      const c = Math.round(v * 255)
      ctx.fillStyle = `rgb(${c},${c},${c})`
      ctx.fillRect(x, y, 1, 1)
    }
  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestMipmapNearestFilter
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function Blocks({ voxels, glow }: { voxels: Voxel[]; glow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const texture = useMemo(makePixelTexture, [])

  useLayoutEffect(() => {
    const mesh = ref.current
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    voxels.forEach((v, i) => {
      m.makeTranslation(v.x + 0.5, v.y + 0.5, v.z + 0.5)
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, c.setHex(v.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [voxels])

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, voxels.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      {glow ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshLambertMaterial map={texture} />}
    </instancedMesh>
  )
}

/** All terrain and structure blocks in two draw calls (lit and glowing). */
export function VoxelWorld() {
  const world = getWorld()
  return (
    <>
      <Blocks voxels={world.lit} glow={false} />
      <Blocks voxels={world.glow} glow />
    </>
  )
}
