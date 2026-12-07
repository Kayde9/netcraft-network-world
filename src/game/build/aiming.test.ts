import { describe, expect, it } from 'vitest'
import { cellCenter } from '../world/yardLayout'
import { aimAt, cablePath, rayBox, type Ray } from './aiming'
import { portWorld } from './model'
import { Kit } from './testkit'

const toward = (from: [number, number, number], to: { x: number; y: number; z: number }): Ray => {
  const dx = to.x - from[0]
  const dy = to.y - from[1]
  const dz = to.z - from[2]
  const l = Math.hypot(dx, dy, dz)
  return { ox: from[0], oy: from[1], oz: from[2], dx: dx / l, dy: dy / l, dz: dz / l }
}

describe('crosshair aiming', () => {
  it('finds the ground cell under the crosshair', () => {
    const c = cellCenter(4, 3)
    const a = aimAt(new Kit().topo, toward([c.x, 8, c.z + 4], { x: c.x, y: 4, z: c.z }))
    expect(a.cell).toEqual({ cx: 4, cz: 3 })
    expect(a.cellProblem).toBeNull()
    expect(a.device).toBeNull()
  })

  it('reports a boulder cell as blocked and a look at the sky as no cell', () => {
    const c = cellCenter(3, 2)
    expect(aimAt(new Kit().topo, toward([c.x, 8, c.z + 4], { x: c.x, y: 4, z: c.z })).cellProblem).toMatch(/boulder|rock|blocked/i)
    expect(aimAt(new Kit().topo, { ox: 0, oy: 8, oz: 0, dx: 0, dy: 1, dz: 0 }).cell).toBeNull()
  })

  it('picks a device by its box and a port by the nearest ray', () => {
    const k = new Kit()
    const pc = k.add('computer', {}, [5, 4])
    const t = k.topo
    const d = t.devices.find((x) => x.id === pc)!
    const c = cellCenter(d.cx, d.cz)
    const a = aimAt(t, toward([c.x, 8, c.z + 5], { x: c.x, y: 4.6, z: c.z }))
    expect(a.device).toBe(pc)
    expect(a.cell).toEqual({ cx: 5, cz: 4 })
    const p = portWorld(d, 'eth0')
    const b = aimAt(t, toward([p.x, 6, p.z + 3], p))
    expect(b.port).toEqual({ device: pc, port: 'eth0' })
  })

  it('a carried device does not block its own cell', () => {
    const k = new Kit()
    const pc = k.add('computer', {}, [5, 4])
    const c = cellCenter(5, 4)
    const a = aimAt(k.topo, toward([c.x, 8, c.z + 4], { x: c.x, y: 4, z: c.z }), pc)
    expect(a.device).toBeNull()
    expect(a.cellProblem).toBeNull()
  })

  it('ray box maths and cable paths', () => {
    expect(rayBox({ ox: 0, oy: 5, oz: 0, dx: 0, dy: -1, dz: 0 }, [-1, 0, -1], [1, 2, 1])).toBeCloseTo(3)
    expect(rayBox({ ox: 5, oy: 5, oz: 0, dx: 0, dy: -1, dz: 0 }, [-1, 0, -1], [1, 2, 1])).toBeNull()
    const k = new Kit()
    const a = k.host('computer', '10.0.0.1')
    const b = k.host('computer', '10.0.0.2')
    k.link(a, 'eth0', b, 'eth0')
    const path = cablePath(k.topo, k.topo.cables[0].a, k.topo.cables[0].b)
    expect(path).toHaveLength(5)
    expect(path[0]).toEqual(portWorld(k.topo.devices[0], 'eth0'))
  })
})
