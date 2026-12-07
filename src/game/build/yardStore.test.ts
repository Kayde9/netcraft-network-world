import { describe, expect, it } from 'vitest'
import { verifyBuildEvidence } from '../journey/evidence'
import { YARD } from '../world/yardLayout'
import { challengeSpec, challengeTopology } from './challenges'
import { findDevice } from './model'
import { YARD_STORAGE_KEY, type YardStorage } from './persist'
import { createYardStore, NO_AIM, type Aim, type TimerApi } from './yardStore'

function fakeTimers() {
  let fn: (() => void) | null = null
  let started = 0
  const api: TimerApi = {
    setInterval: (f) => {
      fn = f
      started++
      return started
    },
    clearInterval: () => {
      fn = null
    },
  }
  return { api, tick: () => fn?.(), active: () => fn !== null }
}

function memory(initial?: string): YardStorage & { data: Map<string, string> } {
  const data = new Map<string, string>(initial === undefined ? [] : [[YARD_STORAGE_KEY, initial]])
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

const make = (storage: YardStorage | null = memory()) => {
  const t = fakeTimers()
  return { t, storage, store: createYardStore(storage, t.api) }
}
const aimCell = (cx: number, cz: number, problem: string | null = null): Aim => ({ ...NO_AIM, cell: { cx, cz }, cellProblem: problem })

describe('placing devices with the crosshair', () => {
  it('places the selected kind in the aimed cell and selects it', () => {
    const { store } = make()
    store.setAim(aimCell(2, 3))
    store.primary('computer')
    expect(store.get().topo.devices).toHaveLength(1)
    expect(store.get().topo.devices[0]).toMatchObject({ kind: 'computer', cx: 2, cz: 3 })
    expect(store.get().selected).toBe('d1')
    expect(store.get().notice).toMatchObject({ tone: 'ok', text: expect.stringMatching(/Placed PC-1/) })
  })
  it('refuses with a clear message when aiming outside the grid, at a boulder or at an occupied cell', () => {
    const { store } = make()
    store.primary('router')
    expect(store.get().notice).toMatchObject({ tone: 'bad', text: expect.stringMatching(/Aim at a cell/) })
    store.setAim(aimCell(YARD.obstacles[0][0], YARD.obstacles[0][1], store.previewProblem(YARD.obstacles[0][0], YARD.obstacles[0][1])))
    store.primary('router')
    expect(store.get().notice?.text).toMatch(/boulder/)
    expect(store.get().topo.devices).toHaveLength(0)
    store.setAim(aimCell(0, 0))
    store.primary('router')
    store.setAim(aimCell(0, 0, store.previewProblem(0, 0)))
    store.primary('switch')
    expect(store.get().notice?.text).toMatch(/occupied/)
    expect(store.get().topo.devices).toHaveLength(1)
  })
  it('rotation of the preview is used for the next device, and R on a device rotates that device', () => {
    const { store } = make()
    store.rotatePreview()
    store.rotatePreview()
    expect(store.get().rot).toBe(2)
    store.setAim(aimCell(1, 1))
    store.primary('router')
    expect(store.get().topo.devices[0].rot).toBe(2)
    store.setAim({ ...NO_AIM, device: 'd1', cell: { cx: 1, cz: 1 }, cellProblem: 'x' })
    store.rotatePreview()
    expect(store.get().topo.devices[0].rot).toBe(3)
    expect(store.get().rot).toBe(2)
  })
  it('a device can be picked up, moved, and cannot be dropped on an occupied cell', () => {
    const { store } = make()
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.setAim(aimCell(3, 0))
    store.primary('computer')
    store.pickUp('d1')
    expect(store.get().moving).toBe('d1')
    store.setAim(aimCell(3, 0))
    store.primary('computer')
    expect(store.get().notice?.tone).toBe('bad')
    expect(store.get().moving).toBe('d1')
    expect(findDevice(store.get().topo, 'd1')).toMatchObject({ cx: 0, cz: 0 })
    store.setAim(aimCell(5, 0))
    store.primary('computer')
    expect(findDevice(store.get().topo, 'd1')).toMatchObject({ cx: 5, cz: 0 })
    expect(store.get().moving).toBeNull()
  })
  it('right-click cancels a move and a cable in progress', () => {
    const { store } = make()
    expect(store.cancel()).toBe(false)
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.pickUp('d1')
    expect(store.cancel()).toBe(true)
    expect(store.get().moving).toBeNull()
  })
  it('X removes the device under the crosshair', () => {
    const { store } = make()
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    expect(store.removeAimed()).toBe(false)
    store.setAim({ ...NO_AIM, device: 'd1' })
    expect(store.removeAimed()).toBe(true)
    expect(store.get().topo.devices).toHaveLength(0)
  })
})

describe('cables with the crosshair', () => {
  const two = () => {
    const m = make()
    m.store.setAim(aimCell(0, 0))
    m.store.primary('computer')
    m.store.setAim(aimCell(4, 0))
    m.store.primary('computer')
    return m
  }
  const port = (device: string): Aim => ({ ...NO_AIM, port: { device, port: 'eth0' } })

  it('two clicks on two ports make a cable; a third click on a connected port unplugs it', () => {
    const { store } = two()
    store.setAim(port('d1'))
    store.primary('cable')
    expect(store.get().pendingPort).toEqual({ device: 'd1', port: 'eth0' })
    store.setAim(port('d2'))
    store.primary('cable')
    expect(store.get().topo.cables).toHaveLength(1)
    expect(store.get().pendingPort).toBeNull()
    store.setAim(port('d1'))
    store.primary('cable')
    expect(store.get().topo.cables).toHaveLength(0)
    expect(store.get().notice?.text).toMatch(/Unplugged/)
  })
  it('clicking the same port twice cancels, and aiming at nothing explains what to do', () => {
    const { store } = two()
    store.primary('cable')
    expect(store.get().notice?.text).toMatch(/Aim at a port/)
    store.setAim(port('d1'))
    store.primary('cable')
    store.primary('cable')
    expect(store.get().pendingPort).toBeNull()
  })
  it('refuses a second cable between the same two devices', () => {
    const { store } = two()
    store.setAim(port('d1'))
    store.primary('cable')
    store.setAim(port('d2'))
    store.primary('cable')
    expect(store.cableProblem({ device: 'd1', port: 'eth0' }, { device: 'd2', port: 'eth0' })).toMatch(/already has a cable/)
  })
  it('removing a device removes its cables and clears a pending cable from it', () => {
    const { store } = two()
    store.setAim(port('d1'))
    store.primary('cable')
    store.setAim(port('d2'))
    store.primary('cable')
    store.remove('d1')
    expect(store.get().topo.cables).toHaveLength(0)
  })
})

describe('undo, reset and saving', () => {
  it('undo walks back through placements, cables and settings, one step at a time', () => {
    const { store } = make()
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.configure('d1', { hostname: 'Alice' })
    expect(store.get().topo.devices[0].hostname).toBe('Alice')
    store.undo()
    expect(store.get().topo.devices[0].hostname).toBe('PC-1')
    store.undo()
    expect(store.get().topo.devices).toHaveLength(0)
    expect(store.undo()).toBe(false)
    expect(store.get().notice?.text).toMatch(/Nothing to undo/)
  })
  it('reset clears the yard, and undo brings the design back', () => {
    const { store } = make()
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.setAim(aimCell(2, 0))
    store.primary('switch')
    store.reset()
    expect(store.get().topo.devices).toHaveLength(0)
    store.undo()
    expect(store.get().topo.devices).toHaveLength(2)
  })
  it('refuses invalid settings with an error and keeps the old ones', () => {
    const { store } = make()
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    const r = store.configure('d1', { ifaces: { eth0: { ip: 'banana' } } })
    expect(r.ok).toBe(false)
    expect(store.get().topo.devices[0].ifaces.eth0.ip).toBe('')
    expect(store.get().notice?.tone).toBe('bad')
  })
  it('restores the custom topology when the game is opened again', () => {
    const storage = memory()
    const a = make(storage).store
    a.setAim(aimCell(1, 1))
    a.primary('router')
    a.configure('d1', { hostname: 'Core', ifaces: { eth0: { ip: '10.0.0.1' } } })
    const b = make(storage).store
    expect(b.get().topo.devices).toHaveLength(1)
    expect(b.get().topo.devices[0]).toMatchObject({ hostname: 'Core', cx: 1, cz: 1 })
    expect(b.get().topo.devices[0].ifaces.eth0.ip).toBe('10.0.0.1')
    expect(b.get().persistent).toBe(true)
  })
  it('starts empty and reports it when the saved data is damaged', () => {
    const { store } = make(memory('{broken'))
    expect(store.get().topo.devices).toHaveLength(0)
    expect(store.get().warning).toMatch(/could not be read/)
    store.dismissWarning()
    expect(store.get().warning).toBeUndefined()
  })
  it('keeps working when storage is unavailable', () => {
    const { store } = make(null)
    expect(store.get().persistent).toBe(false)
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    expect(store.get().topo.devices).toHaveLength(1)
  })
  it('does not rebuild history beyond its limit', () => {
    const { store } = make()
    for (let i = 0; i < 80; i++) store.configure('d1', {})
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    for (let i = 0; i < 80; i++) store.rotate('d1')
    expect(store.get().past.length).toBeLessThanOrEqual(60)
  })
})

describe('challenge mode', () => {
  it('loads a broken network, keeps the sandbox safe, and saves each separately', () => {
    const storage = memory()
    const { store } = make(storage)
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.setMode('diagnose-cable')
    expect(store.get().topo).toEqual(challengeTopology('diagnose-cable'))
    expect(store.get().objective).toBe('diagnose-cable')
    store.setMode('sandbox')
    expect(store.get().topo.devices).toHaveLength(1)
    const again = make(storage).store
    again.setMode('diagnose-cable')
    expect(again.get().topo.devices).toHaveLength(3)
  })
  it('reset restores the challenge to its starting state', () => {
    const { store } = make()
    store.setMode('repair-ip')
    store.remove('d1')
    store.reset()
    expect(store.get().topo).toEqual(challengeTopology('repair-ip'))
  })
  it('a failed test marks the failure as seen; after the repair, a delivered test records evidence the mission accepts', () => {
    const { store } = make()
    store.setMode('diagnose-cable')
    const spec = challengeSpec('diagnose-cable', store.get().topo)!
    expect(store.runTest(spec).delivered).toBe(false)
    expect(store.get().failureSeen['diagnose-cable']).toBe(true)
    expect(store.get().evidence['diagnose-cable']).toBeUndefined()
    store.connect({ device: 'd3', port: 'eth0' }, { device: 'd2', port: 'port3' })
    expect(store.runTest(spec).delivered).toBe(true)
    const ev = store.get().evidence['diagnose-cable']!
    expect(ev.failureSeen).toBe(true)
    expect(verifyBuildEvidence('diagnose-cable', ev)).toBe(true)
  })
  it('repairing without ever running the failing test gives evidence the mission rejects', () => {
    const { store } = make()
    store.setMode('diagnose-cable')
    store.connect({ device: 'd3', port: 'eth0' }, { device: 'd2', port: 'port3' })
    store.runTest(store.challengeTestSpec()!)
    const ev = store.get().evidence['diagnose-cable']!
    expect(ev.failureSeen).toBe(false)
    expect(verifyBuildEvidence('diagnose-cable', ev)).toBe(false)
  })
})

describe('running tests', () => {
  function pair() {
    const m = make()
    const { store } = m
    store.setAim(aimCell(0, 0))
    store.primary('computer')
    store.setAim(aimCell(4, 0))
    store.primary('computer')
    store.configure('d1', { ifaces: { eth0: { ip: '10.0.0.1' } } })
    store.configure('d2', { ifaces: { eth0: { ip: '10.0.0.2' } } })
    store.connect({ device: 'd1', port: 'eth0' }, { device: 'd2', port: 'eth0' })
    return m
  }
  const spec = { from: 'd1', to: 'd2', transport: 'TCP' as const, port: 5000, message: 'hi' }

  it('animates the packet device by device along the path, then stops', () => {
    const { store, t } = pair()
    const r = store.runTest(spec)
    expect(r.delivered).toBe(true)
    expect(store.get().test).toMatchObject({ index: 0, playing: true })
    expect(t.active()).toBe(true)
    t.tick()
    expect(store.get().test).toMatchObject({ index: 1, playing: false })
    expect(t.active()).toBe(false)
  })
  it('a failed test stops at the failing device and can be replayed', () => {
    const { store, t } = pair()
    store.runTest({ ...spec, port: 9999 })
    expect(store.get().test!.result.failure?.kind).toBe('port-closed')
    t.tick()
    expect(store.get().test!.index).toBe(store.get().test!.result.path.length - 1)
    store.replay()
    expect(store.get().test).toMatchObject({ index: 0, playing: true })
  })
  it('any change to the network discards the old test result', () => {
    const { store } = pair()
    store.runTest(spec)
    store.configure('d1', { hostname: 'Alice' })
    expect(store.get().test).toBeNull()
  })
  it('records evidence for sandbox missions only from a delivered test, and it verifies', () => {
    const { store } = pair()
    expect(store.get().evidence['build-two-pc']).toBeUndefined()
    store.runTest({ ...spec, port: 9999 })
    expect(store.get().evidence['build-two-pc']).toBeUndefined()
    store.runTest(spec)
    expect(store.get().evidence['build-two-pc']).toBeDefined()
    expect(verifyBuildEvidence('build-two-pc', store.get().evidence['build-two-pc'])).toBe(true)
    expect(store.get().evidence['build-switch']).toBeUndefined()
  })
  it('a test that cannot run is not counted as a failure of the network', () => {
    const { store } = pair()
    store.setMode('repair-ip')
    store.runTest({ from: 'd1', to: 'd1', transport: 'TCP', port: 80, message: 'x' })
    expect(store.get().failureSeen['repair-ip']).toBeUndefined()
  })
  it('stops its timer when disposed', () => {
    const { store, t } = pair()
    store.runTest(spec)
    store.dispose()
    expect(t.active()).toBe(false)
  })
  it('aiming at the same thing again does not notify listeners', () => {
    const { store } = make()
    let count = 0
    store.subscribe(() => count++)
    store.setAim(aimCell(1, 1))
    store.setAim(aimCell(1, 1))
    store.setAim(aimCell(2, 1))
    expect(count).toBe(2)
    store.clearAim()
    store.clearAim()
    expect(count).toBe(3)
  })
})
