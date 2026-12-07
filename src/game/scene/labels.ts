import * as THREE from 'three'
import { JOURNEY_DEVICES, plateAnchor } from '../world/journeyLayout'
import { STRUCTURES } from '../world/structures'

/**
 * Floating name signs are ordinary DOM elements (see ui/LabelOverlay) positioned each frame from a 3D point.
 * This replaces drei's <Html>, which mounts a nested React root per label and logs a warning under Strict Mode.
 */
export interface LabelSpec {
  /** Distance below which the sign is hidden, so it never fills the screen. */
  hideBelow: number
  /** Distance beyond which the sign is hidden, so far-away signs do not clutter the view. */
  hideAbove?: number
  /** CSS vertical anchor: the default centres the sign on its point; `-100%` puts its bottom edge on the point. */
  anchorY?: string
  /** Distance the sign is drawn at its natural size. Farther away it shrinks, down to `minScale`. */
  fullSizeAt: number
  minScale: number
}

export const labelWorldPositions = new Map<string, THREE.Vector3>()
export const labelElements = new Map<string, { el: HTMLElement; spec: LabelSpec }>()

export const STRUCTURE_LABEL: LabelSpec = { hideBelow: 9, hideAbove: 62, fullSizeAt: 26, minScale: 0.5 }
export const LAYER_LABEL: LabelSpec = { hideBelow: 6, hideAbove: 48, fullSizeAt: 26, minScale: 0.5 }
/** Name plates on the walkway: small, and hidden when the player is standing right on top of them. */
export const DEVICE_LABEL: LabelSpec = { hideBelow: 1.5, hideAbove: 40, fullSizeAt: 16, minScale: 0.55 }
/** The message bubble that rides with the packet. */
export const BUBBLE_LABEL: LabelSpec = { hideBelow: 1.5, hideAbove: 45, fullSizeAt: 24, minScale: 0.6, anchorY: '-100%' }

for (const s of STRUCTURES) labelWorldPositions.set(`structure:${s.id}`, new THREE.Vector3(s.center[0], s.labelY, s.center[1]))
for (const d of JOURNEY_DEVICES) {
  const a = plateAnchor(d)
  labelWorldPositions.set(`device:${d.id}`, new THREE.Vector3(a.x, a.y, a.z))
}
/** Follows the animated packet; written every frame by the journey scene. */
labelWorldPositions.set('journey:packet', new THREE.Vector3(-9.5, 12, -17))

/** Pure sign scaling rule, exported for testing. */
export function labelScale(distance: number, spec: LabelSpec): number {
  return Math.max(spec.minScale, Math.min(1, spec.fullSizeAt / Math.max(distance, 0.001)))
}
