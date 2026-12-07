import { Sparkles } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { SPEED_MS } from '../../hooks/usePlayback'
import { journeyStore, useJourney } from '../journey/journeyStore'
import { CABLE_RIDE_HEIGHT, GROUND_Y, JOURNEY_CABLES, JOURNEY_DEVICES, PACKET_HEIGHT, deviceById, type JourneyCable, type Vec3 } from '../world/journeyLayout'
import { layerColor } from '../world/structures'
import { labelWorldPositions } from './labels'
import { packetTarget } from './packetTarget'

const MAX_BLOCKS = 7
const PAYLOAD_COLOR = 0xf8fafc
const BLOCK_H = 0.75
const GAP = 0.1
const TUBE_SEGMENTS = 24
const RADIAL = 6
const INDICES_PER_SEGMENT = RADIAL * 6
const CABLE_IDLE = 0x1d4ed8
const CABLE_ACTIVE = 0xfbbf24
const CABLE_DONE = 0x34d399
const FAULT_RED = 0xef4444

const blockWidth = (bytes: number) => Math.min(1.5, Math.max(0.45, 0.35 + Math.sqrt(bytes) * 0.08))
const smooth = (t: number) => t * t * (3 - 2 * t)
const v3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z)

/** A gently sagging cable between two ports. */
export function cableCurve(a: Vec3, b: Vec3, sag = 0.3): THREE.CatmullRomCurve3 {
  const lead = Math.min(0.4, Math.abs(b.x - a.x) / 4)
  const mid = new THREE.Vector3((a.x + b.x) / 2, a.y - sag, a.z)
  return new THREE.CatmullRomCurve3([v3(a), new THREE.Vector3(a.x + lead, a.y - 0.05, a.z), mid, new THREE.Vector3(b.x - lead, b.y - 0.05, b.z), v3(b)])
}

/** The two loose ends of a cut cable: each droops from its port toward the ground. */
function cutStubs(a: Vec3, b: Vec3): THREE.CatmullRomCurve3[] {
  return [
    new THREE.CatmullRomCurve3([v3(a), new THREE.Vector3(a.x + 0.35, a.y - 0.08, a.z), new THREE.Vector3(a.x + 0.75, GROUND_Y + 0.14, a.z + 0.12)]),
    new THREE.CatmullRomCurve3([v3(b), new THREE.Vector3(b.x - 0.35, b.y - 0.08, b.z), new THREE.Vector3(b.x - 0.6, GROUND_Y + 0.14, b.z - 0.14)]),
  ]
}

const tube = (curve: THREE.Curve<THREE.Vector3>, radius: number) => new THREE.TubeGeometry(curve, TUBE_SEGMENTS, radius, RADIAL, false)

interface CableRig {
  cable: JourneyCable
  base: THREE.TubeGeometry
  lit: THREE.TubeGeometry
  stubs: THREE.TubeGeometry[]
  cutPoint: THREE.Vector3
}

/**
 * The glowing packet, the cables with their lights, and the active-device highlight, all driven by the journey
 * store. Nothing here decides what happens: every frame it reads the current step and eases toward its target.
 */
export function JourneyScene() {
  const packet = useRef<THREE.Group>(null!)
  const core = useRef<THREE.Mesh>(null!)
  const blocks = useRef<Array<THREE.Mesh | null>>([])
  const highlight = useRef<THREE.Mesh>(null!)
  const litMeshes = useRef<Array<THREE.Mesh | null>>([])
  const baseMeshes = useRef<Array<THREE.Mesh | null>>([])
  const lights = useRef<Array<THREE.Mesh | null>>([])
  const cables = useJourney((s) => s.env.cables)
  const cablesRef = useRef(cables)
  cablesRef.current = cables
  const done = useJourney((s) => s.playback.status === 'finished' && s.lastRun?.status === 'delivered' && s.playback.index === journeyStore.steps().length - 1)
  // Index of the device where the journey stopped with an error, or -1.
  const failDevice = useJourney((s) => {
    const step = s.playback.index >= 0 ? journeyStore.steps()[s.playback.index] : null
    return step && step.status !== 'ok' ? packetTarget(step).deviceIndex : -1
  })

  const rigs = useMemo<CableRig[]>(
    () =>
      JOURNEY_CABLES.map((cable) => ({
        cable,
        base: tube(cableCurve(cable.a, cable.b), 0.13),
        lit: tube(cableCurve(cable.a, cable.b), 0.17),
        stubs: cutStubs(cable.a, cable.b).map((c) => tube(c, 0.13)),
        cutPoint: new THREE.Vector3((cable.a.x + cable.b.x) / 2, GROUND_Y + 0.5, cable.a.z),
      })),
    [],
  )
  const portGeometry = useMemo(() => new THREE.BoxGeometry(0.28, 0.28, 0.28), [])
  const unitBox = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  useEffect(
    () => () => {
      rigs.forEach((r) => [r.base, r.lit, ...r.stubs].forEach((g) => g.dispose()))
      portGeometry.dispose()
      unitBox.dispose()
    },
    [rigs, portGeometry, unitBox],
  )

  useFrame(({ clock }, dt) => {
    const js = journeyStore.get()
    const step = journeyStore.currentStep()
    const idle = js.playback.index < 0
    const t = clock.elapsedTime
    const target = packetTarget(step ?? journeyStore.steps()[0] ?? null)
    const dev = JOURNEY_DEVICES[target.deviceIndex]
    // The easing rate follows the speed setting, so Slow, Normal and Fast visibly differ.
    const k = 1 - Math.exp(-dt * (1.2 + 4000 / SPEED_MS[js.speed]))
    const g = packet.current

    g.position.x += (dev.x - g.position.x) * k
    g.position.z += (dev.z - g.position.z) * k
    // Over a device the packet hovers; between devices it settles onto the cable.
    let nearest = Infinity
    for (const d of JOURNEY_DEVICES) nearest = Math.min(nearest, Math.abs(g.position.x - d.x))
    const e = smooth(Math.min(1, Math.max(0, 1 - (nearest - 0.6) / 2)))
    const y = CABLE_RIDE_HEIGHT + (PACKET_HEIGHT + Math.sin(t * 2.4) * 0.15 - CABLE_RIDE_HEIGHT) * e
    g.position.y += (y - g.position.y) * Math.min(1, k * 2)

    // The message bubble rides just above the packet.
    const tag = labelWorldPositions.get('journey:packet')
    if (tag) tag.set(g.position.x, g.position.y + 1.1 + 0.9 * e, g.position.z)

    // The compact glowing voxel that rides the cable.
    const cm = core.current
    cm.scale.setScalar(Math.max(0.001, 0.62 * (1 - e)))
    cm.visible = !idle
    cm.rotation.y = t * 2
    cm.rotation.x = t * 1.3
    ;(cm.material as THREE.MeshBasicMaterial).color.setHex(target.failed ? FAULT_RED : step ? layerColor(step.layer) : 0xffffff)

    // Header and payload blocks: laid out in a row above the device, scaling in and out toward their targets.
    const widths = target.blocks.map((b) => blockWidth(b.bytes))
    const total = widths.reduce((n, w) => n + w, 0) + GAP * Math.max(0, widths.length - 1)
    let cursor = -total / 2
    for (let i = 0; i < MAX_BLOCKS; i++) {
      const mesh = blocks.current[i]
      if (!mesh) continue
      const b = target.blocks[i]
      const w = b ? widths[i] : 0.5
      const cx = b ? cursor + w / 2 : mesh.position.x
      if (b) cursor += w + GAP
      mesh.position.x += (cx - mesh.position.x) * k
      const s = mesh.userData.s ?? 0
      mesh.userData.s = s + ((b ? 1 : 0) - s) * k
      const f = mesh.userData.s * e
      mesh.scale.set(Math.max(0.001, w * f), Math.max(0.001, BLOCK_H * f), Math.max(0.001, BLOCK_H * f))
      mesh.visible = f > 0.02
      if (b) {
        const hex = target.failed && b.kind !== 'payload' ? FAULT_RED : b.kind === 'payload' ? PAYLOAD_COLOR : layerColor(b.layer)
        if (mesh.userData.hex !== hex) {
          ;(mesh.material as THREE.MeshBasicMaterial).color.setHex(hex)
          mesh.userData.hex = hex
        }
      }
    }

    // Active device highlight, tinted with the current layer and sized to the device.
    const h = highlight.current
    h.visible = !idle
    const hh = dev.height + 0.6
    h.position.x += (dev.x - h.position.x) * k
    h.position.y = GROUND_Y + hh / 2 - 0.2
    h.scale.set(dev.width + 0.5, hh, 2.8)
    const hm = h.material as THREE.MeshBasicMaterial
    hm.color.setHex(target.failed ? FAULT_RED : step ? layerColor(step.layer) : 0xffffff)
    hm.opacity = 0.12 + Math.sin(t * 3) * 0.04

    // Cables: the energised fill follows the packet, so it grows and shrinks with stepping, pausing and reset.
    JOURNEY_CABLES.forEach((c, i) => {
      const cut = cablesRef.current[c.id] === 'unplugged'
      const frac = idle || cut ? 0 : Math.min(1, Math.max(0, (g.position.x - c.a.x) / (c.b.x - c.a.x)))
      const lit = litMeshes.current[i]
      if (lit) {
        lit.visible = frac > 0.001
        lit.geometry.setDrawRange(0, Math.floor(frac * TUBE_SEGMENTS) * INDICES_PER_SEGMENT)
        ;(lit.material as THREE.MeshBasicMaterial).color.setHex(frac >= 0.999 ? CABLE_DONE : CABLE_ACTIVE)
      }
      const base = baseMeshes.current[i]
      if (base) base.visible = !cut
    })

    // Port lights: green when the link is up, amber while the packet is passing, red and blinking when unplugged.
    lights.current.forEach((m, i) => {
      if (!m) return
      const c = JOURNEY_CABLES[Math.floor(i / 2)]
      const end = i % 2 === 0 ? c.a : c.b
      const cut = cablesRef.current[c.id] === 'unplugged'
      const near = !idle && Math.abs(g.position.x - end.x) < 0.9
      const hex = cut ? FAULT_RED : near ? CABLE_ACTIVE : CABLE_DONE
      const pulse = cut ? (Math.sin(t * 8 + i) > 0 ? 1 : 0.25) : near ? 1 : 0.6 + 0.4 * Math.sin(t * 2.5 + i * 1.7)
      ;(m.material as THREE.MeshBasicMaterial).color.setHex(hex).multiplyScalar(pulse)
    })
  })

  const receiver = deviceById('receiver')
  return (
    <group>
      <group ref={packet} position={[JOURNEY_DEVICES[0].x, PACKET_HEIGHT, JOURNEY_DEVICES[0].z]}>
        <mesh ref={core} geometry={unitBox} visible={false}>
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
        {Array.from({ length: MAX_BLOCKS }, (_, i) => (
          <mesh key={i} ref={(m) => void (blocks.current[i] = m)} geometry={unitBox} visible={false}>
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        ))}
      </group>

      <mesh ref={highlight} geometry={unitBox} position={[JOURNEY_DEVICES[0].x, 6, JOURNEY_DEVICES[0].z]} visible={false}>
        <meshBasicMaterial transparent opacity={0.16} depthWrite={false} toneMapped={false} />
      </mesh>

      {rigs.map((r, i) => (
        <group key={r.cable.id}>
          <mesh ref={(m) => void (baseMeshes.current[i] = m)} geometry={r.base}>
            <meshBasicMaterial color={CABLE_IDLE} toneMapped={false} />
          </mesh>
          <mesh ref={(m) => void (litMeshes.current[i] = m)} geometry={r.lit} visible={false}>
            <meshBasicMaterial color={CABLE_ACTIVE} toneMapped={false} />
          </mesh>
          {cables[r.cable.id] === 'unplugged' && (
            <>
              {r.stubs.map((s, k) => (
                <mesh key={k} geometry={s}>
                  <meshBasicMaterial color={0x3b4a63} toneMapped={false} />
                </mesh>
              ))}
              <Sparkles count={14} scale={[0.9, 0.9, 0.9]} position={r.cutPoint.toArray()} size={5} speed={2} color="#fca5a5" />
            </>
          )}
        </group>
      ))}

      {JOURNEY_CABLES.flatMap((c, i) =>
        [c.a, c.b].map((p, k) => (
          <mesh key={`${c.id}-${k}`} ref={(m) => void (lights.current[i * 2 + k] = m)} geometry={portGeometry} position={[p.x + (k === 0 ? 0.1 : -0.1), p.y + 0.22, p.z]}>
            <meshBasicMaterial color={CABLE_DONE} toneMapped={false} />
          </mesh>
        )),
      )}

      {failDevice >= 0 && <Sparkles key={`fail-${failDevice}`} count={18} scale={[2.4, 2, 2.4]} position={[JOURNEY_DEVICES[failDevice].x, PACKET_HEIGHT - 1, receiver.z]} size={6} speed={1.4} color="#fca5a5" />}
      {done && <Sparkles key="success" count={45} scale={[4, 4, 4]} position={[receiver.x, 8, receiver.z]} size={7} speed={1.2} color="#86efac" />}
    </group>
  )
}
