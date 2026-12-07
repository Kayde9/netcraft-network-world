import { Check, Circle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { KIND_INFO, findDevice } from '../build/model'
import { evaluateObjective } from '../build/objectives'
import { PLACE_KINDS, SLOT_TOOLS, useYard, yardStore, type YardTool } from '../build/yardStore'
import { MISSION_BY_ID } from '../progress/missions'
import { useGame } from '../store'

/** What each hotbar item does inside the yard. */
export const YARD_TOOL_HINTS: Record<YardTool, string> = {
  computer: 'Click a free cell to place a computer. R turns it.',
  server: 'Click a free cell to place a server. R turns it.',
  switch: 'Click a free cell to place an Ethernet switch. R turns it.',
  router: 'Click a free cell to place a router. R turns it.',
  cable: 'Click a port, then another port. Click a cabled port to unplug it.',
  firewall: 'Click a free cell to place a firewall. R turns it.',
  ap: 'Click a free cell to place a wireless access point. R turns it.',
  inspect: 'Click a device to open its settings.',
  hint: 'Click for the next step of the current mission.',
}

function keysFor(tool: YardTool, moving: boolean, pending: boolean): string {
  if (moving) return 'Click: put it down   Right click: cancel   R: turn'
  if (pending) return 'Click: finish cable   Right click: cancel'
  const base = 'Shift+click: move   X: remove   Z: undo   R: rotate'
  return PLACE_KINDS[tool] || tool === 'cable' ? `Click: use tool   ${base}` : base
}

/** Shown while the player stands in the yard: the active tool, key hints, the latest message and the mission checklist. */
export function YardHud() {
  const inYard = useGame((s) => s.inYard && s.screen === 'playing')
  const slot = useGame((s) => s.selectedSlot)
  const notice = useYard((s) => s.notice)
  const aim = useYard((s) => s.aim)
  const topo = useYard((s) => s.topo)
  const moving = useYard((s) => s.moving)
  const pending = useYard((s) => s.pendingPort)
  const objective = useYard((s) => s.objective)
  // A message stays for a few seconds, then makes way for the view.
  const [shownId, setShownId] = useState(0)
  useEffect(() => {
    if (!notice) return
    setShownId(notice.id)
    const t = setTimeout(() => setShownId(0), 4500)
    return () => clearTimeout(t)
  }, [notice])
  if (!inYard) return null
  const tool = SLOT_TOOLS[slot]
  const checks = objective ? evaluateObjective(objective, topo) : null
  const dev = aim.device ? findDevice(topo, aim.device) : undefined
  const readout = aim.port && dev ? `${dev.hostname} · ${aim.port.port}` : dev ? `${dev.hostname} (${KIND_INFO[dev.kind].label})` : aim.cell && aim.cellProblem ? aim.cellProblem : null
  return (
    <>
      {readout && (
        <p className={`font-pixel absolute left-1/2 top-[calc(50%+22px)] -translate-x-1/2 whitespace-nowrap border-2 border-black/70 px-2 py-1 text-[9px] ${!dev && aim.cellProblem ? 'bg-red-700/85' : 'bg-black/70'} text-white`}>{readout}</p>
      )}
      <div className="absolute left-1/2 top-3 flex w-[min(34rem,60vw)] -translate-x-1/2 flex-col items-center gap-1.5">
        <p className="font-pixel w-full border-4 border-black/80 bg-amber-600/90 px-2 py-1.5 text-center text-[9px] text-white">YARD · {YARD_TOOL_HINTS[tool]}</p>
        <p className="font-pixel bg-black/60 px-2 py-1 text-center text-[8px] text-yellow-100">{keysFor(tool, !!moving, !!pending)}</p>
        {notice && shownId === notice.id && (
          <p key={notice.id} className={`border-2 border-black/80 px-3 py-1 text-center text-xs font-bold text-white ${notice.tone === 'ok' ? 'bg-emerald-600/90' : 'bg-red-600/90'}`} aria-live="polite">
            {notice.text}
          </p>
        )}
      </div>
      {objective && checks && (
        <div className="absolute left-3 top-[8.5rem] w-60 border-4 border-black/80 bg-black/60 p-2 text-white">
          <p className="font-pixel mb-1 text-[8px] text-amber-300">{MISSION_BY_ID[objective].title}</p>
          <ul className="space-y-0.5">
            {checks.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-1.5 text-[11px] leading-tight">
                {c.done ? <Check size={12} className="mt-0.5 shrink-0 text-emerald-400" aria-label="Done" /> : <Circle size={12} className="mt-0.5 shrink-0 text-slate-400" aria-label="Not done" />}
                <span className={c.done ? 'text-emerald-200' : ''}>{c.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[10px] text-slate-300">{topo.devices.length} devices · {topo.cables.length} cables · E: console</p>
        </div>
      )}
      {!objective && <p className="font-pixel absolute left-3 top-[8.5rem] bg-black/55 px-2 py-1 text-[8px] text-slate-200">{topo.devices.length} devices · {topo.cables.length} cables · E: console</p>}
    </>
  )
}

export { yardStore }
