import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { labelElements, labelScale, labelWorldPositions } from './labels'

const v = new Vector3()

/** Moves each registered DOM label to the screen position of its 3D anchor. No React work per frame. */
export function LabelProjector() {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  useFrame(() => {
    for (const [id, { el, spec }] of labelElements) {
      const pos = labelWorldPositions.get(id)
      if (!pos) continue
      const distance = camera.position.distanceTo(pos)
      v.copy(pos).project(camera)
      const hidden = v.z > 1 || distance < spec.hideBelow || (spec.hideAbove !== undefined && distance > spec.hideAbove)
      el.style.visibility = hidden ? 'hidden' : 'visible'
      if (hidden) continue
      const x = (v.x * 0.5 + 0.5) * size.width
      const y = (-v.y * 0.5 + 0.5) * size.height
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${spec.anchorY ?? '-50%'}) scale(${labelScale(distance, spec).toFixed(3)})`
    }
  })
  return null
}
