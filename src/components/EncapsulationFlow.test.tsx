// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePlayback } from '../hooks/usePlayback'
import { runSimulation } from '../simulation/steps'
import { DEFAULT_CONFIG } from '../simulation/validation'
import { EncapsulationFlow, type FlowControls } from './EncapsulationFlow'

const controls = (index: number, status: FlowControls['status'] = 'paused'): FlowControls => ({ status, index, canStart: true, onStart: vi.fn(), onPause: vi.fn(), onResume: vi.fn(), onNext: vi.fn(), onPrev: vi.fn(), onReset: vi.fn() })
const result = runSimulation(DEFAULT_CONFIG)
const at = (layer: number, device: string) => result.steps.findIndex((s) => s.layer === layer && s.device === device)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('EncapsulationFlow', () => {
  it('shows the ready state before the run starts', () => {
    render(<EncapsulationFlow result={result} controls={controls(-1, 'idle')} />)
    expect(screen.getByText('Ready.')).toBeTruthy()
    expect((screen.getByRole('button', { name: /play the encapsulation/i }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('labels the sender stages as encapsulation with the unit name and permanent layer name', () => {
    render(<EncapsulationFlow result={result} controls={controls(at(4, 'sender'))} />)
    expect(screen.getByRole('heading', { name: 'Segment' })).toBeTruthy()
    expect(screen.getByText(/Layer 4 · Transport/)).toBeTruthy()
    expect(screen.getAllByText(/ENCAPSULATION/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('added').length).toBeGreaterThan(0)
    expect(screen.getAllByText('TCP header').length).toBeGreaterThan(0)
  })

  it('shows the receiver stages as decapsulation, with the header being removed', () => {
    render(<EncapsulationFlow result={result} controls={controls(at(3, 'receiver'))} />)
    expect(screen.getByRole('heading', { name: 'Packet' })).toBeTruthy()
    expect(screen.getByText(/Layer 3 · Network/)).toBeTruthy()
    expect(screen.getByText('inspect, then remove')).toBeTruthy()
    expect(screen.getByText(/Ethernet header \(14 B\)/)).toBeTruthy()
  })

  it('shows the bits of the frame at the physical layer', () => {
    render(<EncapsulationFlow result={result} controls={controls(at(1, 'sender'))} />)
    expect(screen.getByRole('heading', { name: 'Bits' })).toBeTruthy()
    expect(screen.getByRole('img', { name: /frame as \d+ bits/ })).toBeTruthy()
  })

  it('wires the playback buttons', () => {
    const c = controls(at(2, 'sender'), 'playing')
    render(<EncapsulationFlow result={result} controls={c} />)
    fireEvent.click(screen.getByRole('button', { name: /pause the encapsulation/i }))
    fireEvent.click(screen.getByRole('button', { name: /step forward/i }))
    fireEvent.click(screen.getByRole('button', { name: /step backward/i }))
    fireEvent.click(screen.getByRole('button', { name: /reset the encapsulation/i }))
    expect([c.onPause, c.onNext, c.onPrev, c.onReset].map((f) => (f as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([1, 1, 1, 1])
  })

  it('reports a lost frame and renders nothing for an invalid configuration', () => {
    const lost = runSimulation(DEFAULT_CONFIG, 'packet-loss')
    render(<EncapsulationFlow result={lost} controls={controls(lost.steps.length - 1, 'finished')} />)
    expect(screen.getByRole('alert').textContent).toMatch(/lost here/)
    const bad = runSimulation(DEFAULT_CONFIG, 'invalid-config')
    const { container } = render(<EncapsulationFlow result={bad} controls={controls(0)} />)
    expect(container.innerHTML).toBe('')
  })
})

/** The component driven by the real playback hook, as the Classic Lab does it. */
function Harness({ sim }: { sim: ReturnType<typeof runSimulation> }) {
  const pb = usePlayback({ stepCount: sim.steps.length, speed: 'fast' })
  return <EncapsulationFlow result={sim} controls={{ status: pb.status, index: pb.index, canStart: true, onStart: pb.start, onPause: pb.pause, onResume: pb.resume, onNext: pb.next, onPrev: pb.prev, onReset: pb.reset }} />
}
const click = (re: RegExp) => act(() => void fireEvent.click(screen.getByRole('button', { name: re })))
const heading = () => document.querySelector('h3.text-2xl')?.textContent
const banner = () => (document.body.textContent ?? '').match(/(ENCAPSULATION|DECAPSULATION|FORWARDING) ·/)?.[1]

describe('EncapsulationFlow with real playback', () => {
  beforeEach(() => vi.useFakeTimers())

  it('step forward walks Data, Segment, Packet, Frame, Bits, router, Bits, Frame, Packet, Segment, Data; step backward undoes it', () => {
    render(<Harness sim={result} />)
    const seen: string[] = []
    click(/step forward/i)
    seen.push(`${banner()}:${heading()}`)
    for (let i = 1; i < result.steps.length; i++) {
      click(/step forward/i)
      const label = `${banner()}:${heading()}`
      if (seen[seen.length - 1] !== label) seen.push(label)
    }
    expect(seen).toEqual([
      'ENCAPSULATION:Data', 'ENCAPSULATION:Segment', 'ENCAPSULATION:Packet', 'ENCAPSULATION:Frame', 'ENCAPSULATION:Bits',
      'FORWARDING:Frame', 'FORWARDING:Router: new frame, same packet',
      'DECAPSULATION:Bits', 'DECAPSULATION:Frame', 'DECAPSULATION:Packet', 'DECAPSULATION:Segment', 'DECAPSULATION:Data',
    ])
    expect(screen.getByText(/Finished: .* recovered the original message/)).toBeTruthy()
    click(/step backward/i)
    expect(heading()).toBe('Data')
    click(/step backward/i)
    expect(banner()).toBe('DECAPSULATION')
  })

  it('play advances on its own, pause holds, resume continues, reset returns to ready', () => {
    render(<Harness sim={result} />)
    click(/play the encapsulation/i)
    expect(heading()).toBe('Data')
    const tick = () => act(() => void vi.advanceTimersByTime(800)) // one step per tick at fast speed
    tick()
    expect(heading()).toBe('Data') // layers 7-5 are three steps of one stage
    for (let i = 0; i < 3; i++) tick()
    const moved = heading()
    expect(moved).not.toBe('Data')
    click(/pause the encapsulation/i)
    for (let i = 0; i < 4; i++) tick()
    expect(heading()).toBe(moved)
    click(/resume the encapsulation/i)
    tick()
    expect(heading()).not.toBe(moved)
    click(/reset the encapsulation/i)
    expect(screen.getByText('Ready.')).toBeTruthy()
  })

  it('shows the router removing the incoming frame and building a new one', () => {
    render(<Harness sim={result} />)
    const router = result.steps.findIndex((s) => s.device === 'router' && s.phase === 'transit')
    for (let i = 0; i <= router; i++) click(/step forward/i)
    expect(screen.getByText(/1\. Frame that arrived/)).toBeTruthy()
    expect(screen.getByText(/The IP packet is forwarded/)).toBeTruthy()
    expect(screen.getByText(/3\. New frame for the next link/)).toBeTruthy()
    expect(screen.getAllByText('removed').length).toBeGreaterThan(0)
  })

  it('names the layer 4 unit a Datagram for UDP and notes that layers 7-5 are simplified', () => {
    const udp = runSimulation({ ...DEFAULT_CONFIG, transport: 'UDP', appProtocol: 'TEXT', dstPort: '5300' })
    render(<Harness sim={udp} />)
    click(/step forward/i)
    expect(screen.getByText(/Simplified:/)).toBeTruthy()
    for (let i = 0; i < 3; i++) click(/step forward/i)
    expect(heading()).toBe('Datagram')
    expect(screen.getAllByText('UDP header').length).toBeGreaterThan(0)
    expect(screen.queryByText('TCP header')).toBeNull()
  })

  it('a lost frame stops the timeline at the cable', () => {
    const lost = runSimulation(DEFAULT_CONFIG, 'packet-loss')
    render(<Harness sim={lost} />)
    for (let i = 0; i < lost.steps.length; i++) click(/step forward/i)
    expect(banner()).toBe('FORWARDING')
    expect(screen.getByRole('alert').textContent).toMatch(/lost here/)
    expect(screen.getAllByText('not reached').length).toBe(5)
  })
})
