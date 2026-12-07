import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { cablePath, GROUND_TOP } from '../build/aiming'
import { DEVICE_HEIGHT, PORT_SPECS, cableAtPort, connectionProblem, findDevice, portWorld, type Device, type PortRef, type Topology } from '../build/model'
import { PLACE_KINDS, SLOT_TOOLS, useYard, yardStore } from '../build/yardStore'
import { useGame } from '../store'
import { YARD, cellCenter } from '../world/yardLayout'
import { BOX, DeviceModel } from './DeviceModel'

/**
 * The 3D side of the Network Construction Yard: devices, cables, port lights, the placement preview and the animated
 * test packet. Everything is drawn from the yard store; nothing here decides what is allowed.
 */

const COLORS = {
  free: new THREE.Color('#9aa3af'),
  linked: new THREE.Color('#30c75e'),
  pending: new THREE.Color('#fbbf24'),
  compatible: new THREE.Color('#22d3ee'),
  hover: new THREE.Color('#ffffff'),
  failed: new THREE.Color('#ef4444'),
}
const CABLE = { normal: '#3b82f6', used: '#fbbf24', failed: '#ef4444', hover: '#ffffff', good: '#30c75e', bad: '#ef4444' }

const tubeMats = new Map<string, THREE.MeshBasicMaterial>()
const tubeMat = (c: string) => tubeMats.get(c) ?? (tubeMats.set(c, new THREE.MeshBasicMaterial({ color: c, toneMapped: false })), tubeMats.get(c)!)

function tubeFor(points: Array<{ x: number; y: number; z: number }>): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)), false, 'catmullrom', 0.4)
  return new THREE.TubeGeometry(curve, 14, 0.08, 5, false)
}

/** A cable drawn as a thin tube. The geometry is rebuilt only when its path changes and is freed on change and unmount. */
function Tube({ points, color }: { points: Array<{ x: number; y: number; z: number }>; color: string }) {
  const geo = useMemo(() => tubeFor(points), [points])
  useEffect(() => () => geo.dispose(), [geo])
  return <mesh geometry={geo} material={tubeMat(color)} />
}

function Cables({ topo }: { topo: Topology }) {
  const hoverPort = useYard((s) => s.aim.port)
  const test = useYard((s) => s.test)
  const paths = useMemo(
    () => topo.cables.map((c) => ({ cable: c, points: cablePath(topo, c.a, c.b) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topo.cables, topo.devices],
  )
  const failedCable = test && !test.result.delivered && test.result.failure ? test.result.cablesUsed[test.result.failure.hopIndex - 1] ?? test.result.cablesUsed[test.result.cablesUsed.length - 1] : undefined
  const used = new Set(test ? test.result.cablesUsed.slice(0, test.index) : [])
  const hoverCable = hoverPort ? cableAtPort(topo, hoverPort)?.id : undefined
  return (
    <>
      {paths.map(({ cable, points }) => (
        <Tube key={cable.id} points={points} color={cable.id === hoverCable ? CABLE.hover : cable.id === failedCable && test && test.index >= test.result.path.length - 1 ? CABLE.failed : used.has(cable.id) ? CABLE.used : CABLE.normal} />
      ))}
    </>
  )
}

/** One small light on every port: grey when free, green when cabled, cyan when it could take the cable being drawn. */
function PortLights({ topo }: { topo: Topology }) {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const pending = useYard((s) => s.pendingPort)
  const hover = useYard((s) => s.aim.port)
  const test = useYard((s) => s.test)
  const ports = useMemo(() => topo.devices.flatMap((d) => PORT_SPECS[d.kind].map((p) => ({ ref: { device: d.id, port: p.id } as PortRef, pos: portWorld(d, p.id) }))), [topo.devices])
  useEffect(() => {
    const m = mesh.current
    const tmp = new THREE.Matrix4()
    const failedDevice = test && !test.result.delivered && test.index >= test.result.path.length - 1 ? test.result.failure?.deviceId : undefined
    ports.forEach((p, i) => {
      tmp.makeTranslation(p.pos.x, p.pos.y, p.pos.z)
      const hovered = hover?.device === p.ref.device && hover.port === p.ref.port
      if (hovered) tmp.scale(new THREE.Vector3(1.5, 1.5, 1.5))
      m.setMatrixAt(i, tmp)
      const isPending = pending?.device === p.ref.device && pending.port === p.ref.port
      let c = cableAtPort(topo, p.ref) ? COLORS.linked : COLORS.free
      if (failedDevice === p.ref.device && !cableAtPort(topo, p.ref)) c = COLORS.failed
      if (pending && !isPending && !connectionProblem(topo, pending, p.ref)) c = COLORS.compatible
      if (isPending) c = COLORS.pending
      if (hovered) c = COLORS.hover
      m.setColorAt(i, c)
    })
    m.count = ports.length
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [ports, pending, hover, topo, test])
  return (
    <instancedMesh ref={mesh} args={[BOX, undefined, 256]} frustumCulled={false}>
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1))
const edgeMats = new Map<string, THREE.LineBasicMaterial>()
const edgeMat = (c: string) => edgeMats.get(c) ?? (edgeMats.set(c, new THREE.LineBasicMaterial({ color: c, toneMapped: false })), edgeMats.get(c)!)

function Outline({ d, color }: { d: Device; color: string }) {
  const c = cellCenter(d.cx, d.cz)
  const h = DEVICE_HEIGHT[d.kind] + 0.2
  return <lineSegments geometry={edges} material={edgeMat(color)} position={[c.x, GROUND_TOP + h / 2, c.z]} scale={[2, h, 2]} />
}

const ghostMats = new Map<string, THREE.MeshBasicMaterial>()
const ghostMat = (c: string) => ghostMats.get(c) ?? (ghostMats.set(c, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.4, depthWrite: false })), ghostMats.get(c)!)

/** Placement preview: a translucent box in the aimed cell, green if the device fits and red if it does not. */
function Ghost() {
  const tool = useGame((s) => SLOT_TOOLS[s.selectedSlot])
  const aim = useYard((s) => s.aim)
  const moving = useYard((s) => s.moving)
  const rot = useYard((s) => s.rot)
  const topo = useYard((s) => s.topo)
  const movingDevice = moving ? findDevice(topo, moving) : undefined
  const kind = movingDevice?.kind ?? PLACE_KINDS[tool]
  if (!kind || !aim.cell) return null
  const c = cellCenter(aim.cell.cx, aim.cell.cz)
  const ok = !aim.cellProblem
  return (
    <group position={[c.x, GROUND_TOP, c.z]}>
      <mesh geometry={BOX} material={ghostMat(ok ? '#30c75e' : '#ef4444')} position={[0, DEVICE_HEIGHT[kind] / 2, 0]} scale={[1.9, DEVICE_HEIGHT[kind], 1.9]} />
      <mesh geometry={BOX} material={ghostMat(ok ? '#30c75e' : '#ef4444')} position={[0, 0.03, 0]} scale={[2, 0.06, 2]} />
      {/* A marker on the side that faces the way ports will point */}
      <group rotation={[0, (-rot * Math.PI) / 2, 0]}>
        <mesh geometry={BOX} material={ghostMat('#ffffff')} position={[0, 0.1, 1.05]} scale={[0.6, 0.1, 0.2]} />
      </group>
    </group>
  )
}

/** The cable being drawn: from the first port to the aimed port (green if allowed, red if not) or to the aimed cell. */
function CablePreview({ topo }: { topo: Topology }) {
  const pending = useYard((s) => s.pendingPort)
  const aim = useYard((s) => s.aim)
  const points = useMemo(() => {
    if (!pending) return null
    const d = findDevice(topo, pending.device)
    if (!d) return null
    const a = portWorld(d, pending.port)
    const to = aim.port && findDevice(topo, aim.port.device) ? portWorld(findDevice(topo, aim.port.device)!, aim.port.port) : aim.cell ? { ...cellCenter(aim.cell.cx, aim.cell.cz), y: GROUND_TOP + 0.4 } : null
    if (!to) return null
    if (aim.port && !(aim.port.device === pending.device && aim.port.port === pending.port)) return cablePath(topo, pending, aim.port)
    return [a, { x: (a.x + to.x) / 2, y: GROUND_TOP + 0.5, z: (a.z + to.z) / 2 }, to]
  }, [pending, aim.port, aim.cell, topo])
  if (!points || !pending) return null
  const bad = aim.port && aim.port.device !== pending.device ? connectionProblem(topo, pending, aim.port) : aim.port ? null : 'x'
  return <Tube points={points} color={aim.port && !bad ? CABLE.good : aim.port ? CABLE.bad : CABLE.used} />
}

/** The test message: a glowing block that hops from device to device, and a red ring where it stopped. */
function TestPacket({ topo }: { topo: Topology }) {
  const test = useYard((s) => s.test)
  const ref = useRef<THREE.Group>(null!)
  const target = useRef(new THREE.Vector3())
  const pos = (id: string) => {
    const d = findDevice(topo, id)
    if (!d) return null
    const c = cellCenter(d.cx, d.cz)
    return new THREE.Vector3(c.x, GROUND_TOP + DEVICE_HEIGHT[d.kind] + 0.7, c.z)
  }
  const id = test?.result.path[test.index]
  const p = id ? pos(id) : null
  if (p) target.current.copy(p)
  const runId = test?.runId
  useEffect(() => {
    if (ref.current && target.current) ref.current.position.copy(target.current)
  }, [runId])
  useFrame((_, dt) => {
    if (ref.current) ref.current.position.lerp(target.current, 1 - Math.exp(-dt * 7))
  })
  if (!test || !p) return null
  const finished = test.index >= test.result.path.length - 1
  const failedAt = !test.result.delivered && finished ? findDevice(topo, test.result.failure?.deviceId ?? '') : undefined
  const fc = failedAt ? cellCenter(failedAt.cx, failedAt.cz) : null
  return (
    <>
      <group ref={ref}>
        <mesh geometry={BOX} material={tubeMat(failedAt ? '#ef4444' : '#fde047')} scale={[0.45, 0.3, 0.6]} />
        <pointLight color={failedAt ? '#ef4444' : '#fde047'} intensity={6} distance={5} />
      </group>
      {failedAt && fc && (
        <mesh position={[fc.x, GROUND_TOP + 0.08, fc.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.2, 1.5, 24]} />
          <meshBasicMaterial color="#ef4444" toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {test.result.delivered && finished && (
        <mesh position={[p.x, p.y + 0.8, p.z]} geometry={BOX} material={tubeMat('#30c75e')} scale={[0.3, 0.3, 0.3]} />
      )}
    </>
  )
}

export function YardScene() {
  const topo = useYard((s) => s.topo)
  const selected = useYard((s) => s.selected)
  const moving = useYard((s) => s.moving)
  const hoverDevice = useYard((s) => s.aim.device)
  const sel = selected ? findDevice(topo, selected) : undefined
  const hov = hoverDevice && hoverDevice !== selected ? findDevice(topo, hoverDevice) : undefined
  const inYard = useGame((s) => s.inYard)
  return (
    <group>
      {topo.devices.map((d) => {
        const c = cellCenter(d.cx, d.cz)
        return (
          <group key={d.id} position={[c.x, GROUND_TOP, c.z]} visible={d.id !== moving}>
            <DeviceModel kind={d.kind} rot={d.rot} />
          </group>
        )
      })}
      <Cables topo={topo} />
      <PortLights topo={topo} />
      {sel && <Outline d={sel} color="#fbbf24" />}
      {hov && inYard && <Outline d={hov} color="#ffffff" />}
      {inYard && <Ghost />}
      {inYard && <CablePreview topo={topo} />}
      <TestPacket topo={topo} />
      <YardBounds />
    </group>
  )
}

/** A faint outline of the buildable area, so the edge of the grid is easy to see from outside the fence. */
function YardBounds() {
  const geo = useMemo(() => {
    const f = YARD.floor
    const y = GROUND_TOP + 0.02
    const pts: number[] = []
    for (let i = 0; i <= YARD.cols; i++) pts.push(f.x0 + i * YARD.cell, y, f.z0, f.x0 + i * YARD.cell, y, f.z1)
    for (let j = 0; j <= YARD.rows; j++) pts.push(f.x0, y, f.z0 + j * YARD.cell, f.x1, y, f.z0 + j * YARD.cell)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  return <lineSegments geometry={geo} material={edgeMat('#94a3b8')} />
}

export { yardStore }
