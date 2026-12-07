// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './ClassicApp'
import { QUIZ_QUESTIONS } from './simulation/quiz'

beforeEach(() => {
  window.scrollTo = vi.fn() as never
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const nav = (name: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name }))
const btn = (name: RegExp | string) => screen.getByRole('button', { name })
const click = (name: RegExp | string) => fireEvent.click(btn(name))
const tick = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })
const statValue = (label: string) => screen.getByText(label).closest('div')!.parentElement!.querySelector('p.text-3xl')!.textContent

describe('navigation and explorer', () => {
  it('shows summary cards and opens every page', () => {
    render(<App />)
    expect(statValue('OSI layers')).toBe('7')
    expect(statValue('TCP/IP layers')).toBe('4')
    for (const name of ['OSI Model', 'TCP/IP Model', 'Data Flow Simulator', 'Packet Analyzer', 'Fault Simulator', 'Quiz', 'Dashboard']) {
      nav(name)
      expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1)
    }
  })

  it('selecting a layer and toggling the model works', () => {
    render(<App />)
    nav('OSI Model')
    fireEvent.click(screen.getByRole('button', { name: /^4\s*Transport/ }))
    expect(screen.getByText('Layer 4: Transport')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /TCP\/IP/ }))
    fireEvent.click(screen.getByRole('button', { name: /^4\s*Application/ }))
    expect(screen.getByText(/Where did Session and Presentation go/)).toBeTruthy()
  })
})

describe('data flow simulator', () => {
  it('runs through all controls and counts the completed run', () => {
    render(<App />)
    nav('Data Flow Simulator')
    expect((btn(/Previous/) as HTMLButtonElement).disabled).toBe(true)

    click('Start')
    expect(screen.getByText('Alice-PC: Application layer')).toBeTruthy()
    click('Pause')
    tick(10_000)
    expect(screen.getByText(/Step 1 of 16 · Paused/)).toBeTruthy()
    click('Resume')
    tick(1600)
    expect(screen.getByText('Alice-PC: Presentation layer')).toBeTruthy()
    click(/Previous/)
    expect(screen.getByText('Alice-PC: Application layer')).toBeTruthy()
    click(/Next Step/)
    click(/Next Step/)
    expect(screen.getByText('Alice-PC: Session layer')).toBeTruthy()

    for (let i = 0; i < 13; i++) click(/Next Step/)
    expect(screen.getByText('Bob-PC: Application layer')).toBeTruthy()
    expect(screen.getByText(/Step 16 of 16 · Finished/)).toBeTruthy()
    expect((btn(/Next Step/) as HTMLButtonElement).disabled).toBe(true)

    click('Reset')
    expect(screen.getByText('Not started')).toBeTruthy()
    nav('Dashboard')
    expect(statValue('Simulated packets')).toBe('1')
    expect(statValue('Completed simulations')).toBe('1')
  })

  it('autoplays to the end on its own timer', () => {
    render(<App />)
    nav('Data Flow Simulator')
    click('Start')
    for (let i = 0; i < 15; i++) tick(1600)
    expect(screen.getByText(/Step 16 of 16 · Finished/)).toBeTruthy()
  })

  it('Next Step from idle starts paused at step 1', () => {
    render(<App />)
    nav('Data Flow Simulator')
    click(/Next Step/)
    tick(10_000)
    expect(screen.getByText(/Step 1 of 16 · Paused/)).toBeTruthy()
  })

  it('shows validation errors and blocks Start', () => {
    render(<App />)
    nav('Data Flow Simulator')
    fireEvent.change(screen.getByLabelText('Destination IP'), { target: { value: '10.0.0.300' } })
    expect(screen.getByText(/Destination IP must be a dotted IPv4 address/)).toBeTruthy()
    expect((btn('Start') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Destination IP'), { target: { value: '10.0.0.5' } })
    fireEvent.click(screen.getByRole('radio', { name: 'UDP' }))
    expect(screen.getByText(/HTTP\/1.1 requires a reliable byte stream/)).toBeTruthy()
    expect((btn('Start') as HTMLButtonElement).disabled).toBe(true)
  })

  it('switching to DNS adapts port, transport and message', () => {
    render(<App />)
    nav('Data Flow Simulator')
    fireEvent.click(screen.getByRole('radio', { name: 'DNS' }))
    expect((screen.getByLabelText('Destination port') as HTMLInputElement).value).toBe('53')
    expect((screen.getByLabelText(/Domain name/) as HTMLInputElement).value).toBe('example.com')
    expect(screen.getByRole('radio', { name: 'UDP' }).getAttribute('aria-checked')).toBe('true')
    click('Start')
    expect(screen.getByText('Alice-PC: Application layer')).toBeTruthy()
  })
})

describe('packet analyzer', () => {
  it('shows relevant headers only and the simulated-data notice', () => {
    render(<App />)
    nav('Packet Analyzer')
    expect(screen.getByText('Simulated data')).toBeTruthy()
    fireEvent.click(btn('Expand all'))
    expect(screen.getByText('TCP header')).toBeTruthy()
    expect(screen.queryByText('UDP header')).toBeNull()
    expect(screen.getAllByText('Destination MAC').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: /Router to Bob-PC/ }))
    fireEvent.click(btn('Expand all'))
    expect(screen.getAllByText('TTL').length).toBeGreaterThan(0)
  })
})

describe('fault simulator', () => {
  it('shows a diagnosis and reaches the failure for each scenario', () => {
    render(<App />)
    nav('Fault Simulator')
    const scenarios: Array<[string, RegExp, number]> = [
      ['Incorrect destination IP', /ARP for 10\.0\.0\.6/, 9],
      ['Closed destination port', /no socket listening on TCP port 81/, 13],
      ['Simulated packet loss', /frame never arrives/, 10],
      ['Corrupted Ethernet frame', /FCS mismatch/, 12],
      ['Invalid input configuration', /configuration is rejected/, 1],
    ]
    for (const [title, failure, steps] of scenarios) {
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(title) }))
      expect(screen.getAllByText(failure).length).toBeGreaterThan(0)
      expect(screen.getByText('Step through to reach the failure')).toBeTruthy()
      for (let i = 0; i < steps; i++) click(/Next Step/)
      expect(screen.getByText('Failure reached in the simulation')).toBeTruthy()
      expect((btn(/Next Step/) as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it('does not count the faulty run as a completed simulation', () => {
    render(<App />)
    nav('Fault Simulator')
    for (let i = 0; i < 9; i++) click(/Next Step/)
    nav('Dashboard')
    expect(statValue('Simulated packets')).toBe('1')
    expect(statValue('Completed simulations')).toBe('0')
  })
})

describe('quiz', () => {
  it('gives instant feedback, tracks the score and can restart', () => {
    render(<App />)
    nav('Quiz')
    click('Start quiz')
    for (let i = 0; i < QUIZ_QUESTIONS.length; i++) {
      const q = QUIZ_QUESTIONS[i]
      const wrong = i === 0
      const pick = wrong ? (q.answer + 1) % 4 : q.answer
      fireEvent.click(screen.getAllByRole('radio')[pick])
      expect(screen.getByRole('status').textContent).toContain(wrong ? 'Not quite' : 'Correct')
      expect(screen.getByRole('status').textContent).toContain(q.explanation)
      click(i === QUIZ_QUESTIONS.length - 1 ? 'See results' : 'Next question')
    }
    expect(screen.getByText(`${QUIZ_QUESTIONS.length - 1} / ${QUIZ_QUESTIONS.length}`)).toBeTruthy()
    click(/Restart quiz/)
    expect(screen.getByText('Choose a topic')).toBeTruthy()
  })

  it('every question has four distinct options and a valid answer', () => {
    for (const q of QUIZ_QUESTIONS) {
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.answer).toBeGreaterThanOrEqual(0)
      expect(q.answer).toBeLessThan(4)
    }
    expect(new Set(QUIZ_QUESTIONS.map((q) => q.category)).size).toBe(7)
  })
})
