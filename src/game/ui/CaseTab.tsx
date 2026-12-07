import { CheckCircle2, Circle, Lightbulb, LogOut, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { CASE_BY_ID, wasRepaired } from '../journey/cases'
import { journeyStore, useJourney } from '../journey/journeyStore'
import { MISSION_BY_ID } from '../progress/missions'
import { missionState } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { ChallengeRunner } from './ChallengeRunner'

function Check({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-start gap-2 text-sm ${done ? 'font-semibold text-emerald-900' : ''}`}>
      {done ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-700" aria-label="done" /> : <Circle size={16} className="mt-0.5 shrink-0 text-slate-500" aria-label="to do" />}
      <span>{children}</span>
    </li>
  )
}

/** The troubleshooting case: see it fail, inspect devices, repair, deliver, then diagnose. */
export function CaseTab() {
  const id = useJourney((s) => s.activeCase)
  const failureSeen = useJourney((s) => s.failureSeen)
  const config = useJourney((s) => s.config)
  const env = useJourney((s) => s.env)
  const caseEvidence = useJourney((s) => s.caseEvidence)
  const lastRun = useJourney((s) => s.lastRun)
  const [hints, setHints] = useState(0)
  const missionStatus = useProgress((p) => (id ? missionState(p.state, MISSION_BY_ID[id]) : 'locked'))
  if (!id) return null
  const def = CASE_BY_ID[id]
  const mission = MISSION_BY_ID[id]
  const repaired = wasRepaired(def, config, env)
  const delivered = caseEvidence !== null
  const diagnosis = journeyStore.diagnosis()

  return (
    <div>
      <p className="text-sm leading-relaxed">{def.briefing}</p>

      <ol className="mt-3 space-y-1.5 border-[3px] border-black/50 bg-white/70 p-3" aria-label="Case progress">
        <Check done={failureSeen}>Send a message and watch it fail. Use Send Message at the sender computer, or Start Transmission here.</Check>
        <Check done={repaired}>Inspect the devices (press E next to each one) and repair what is wrong.</Check>
        <Check done={delivered}>Reset, send the message again and get it delivered.</Check>
        <Check done={missionStatus === 'completed'}>Diagnose the problem to finish the case (+{mission.xp} XP).</Check>
      </ol>

      {failureSeen && lastRun?.status === 'failed' && diagnosis && (
        <div className="mt-3 border-[3px] border-black/60 bg-red-100 p-3 text-sm" role="status">
          <p className="font-bold">What you observed</p>
          <p className="mt-1">{diagnosis.symptom}</p>
          <p className="mt-1 text-xs text-slate-700">Stopped at: {diagnosis.device === 'sender' ? 'the sender computer' : diagnosis.device === 'switch' ? 'the switch' : diagnosis.device === 'router' ? 'the router' : 'the receiver computer'}, layer step {diagnosis.stepIndex + 1}. Why it stopped is for you to find out.</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={() => setHints((h) => Math.min(def.hints.length, h + 1))} disabled={hints >= def.hints.length}>
          <span className="inline-flex items-center gap-1.5">
            <Lightbulb size={12} aria-hidden /> {hints === 0 ? 'Show a hint' : 'Another hint'}
          </span>
        </button>
        <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={() => journeyStore.startCase(id)}>
          <span className="inline-flex items-center gap-1.5">
            <RotateCcw size={12} aria-hidden /> Restart this case
          </span>
        </button>
        <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" onClick={() => journeyStore.startFreePlay()}>
          <span className="inline-flex items-center gap-1.5">
            <LogOut size={12} aria-hidden /> Leave case
          </span>
        </button>
      </div>
      {hints > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm" aria-label="Hints">
          {def.hints.slice(0, hints).map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}

      {delivered && (
        <div className="mt-4">
          <div className="mb-3 border-[3px] border-black/60 bg-emerald-100 p-3 text-sm">
            <p className="font-bold">Delivered! The message got through.</p>
            <p className="mt-1">{def.solution}</p>
          </div>
          <ChallengeRunner
            key={id}
            challenge={mission.challenge}
            title={mission.title}
            onPass={(answers) => progressStore.completeMission(id, answers, mission.title, caseEvidence ?? undefined)}
            describeUnlock={(r) => (r.unlockedMissions.length ? `A new case is available: ${r.unlockedMissions.map((m) => MISSION_BY_ID[m].title).join(', ')}.` : 'Case closed.')}
            onExit={() => journeyStore.startFreePlay()}
            exitLabel="Leave the case"
          />
        </div>
      )}
    </div>
  )
}
