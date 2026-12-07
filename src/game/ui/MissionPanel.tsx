import { AlertTriangle, CheckCircle2, Lock, PlayCircle, RotateCcw, Star } from 'lucide-react'
import { useState } from 'react'
import { FLOOR_CHALLENGES, MISSIONS, MISSION_BY_ID, type Mission } from '../progress/missions'
import type { CaseId } from '../journey/cases'
import { journeyStore } from '../journey/journeyStore'
import { MAX_XP, isCompleted, levelInfo, missingPrerequisites, missionState, unlockedFloors } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { closePanel, gameStore, openMission, openPanel, useGame } from '../store'
import { isBuildChallenge, type BuildMissionId } from '../build/objectives'
import { yardStore } from '../build/yardStore'
import { teleportToLocation } from '../nav/nav'
import { ChallengeRunner } from './ChallengeRunner'
import { Chips, Heading, Shell } from './PanelShell'

const DIFF_COLOR = { Easy: '#16a34a', Medium: '#d97706', Hard: '#dc2626' } as const

export function XpSummary() {
  const xp = useProgress((p) => p.xp)
  const info = levelInfo(xp)
  return (
    <div className="border-[3px] border-black/60 bg-white/60 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-pixel text-[10px]">LEVEL {info.level}</p>
        <p className="text-sm font-extrabold">{info.rank}</p>
        <p className="text-xs">{xp} XP total</p>
      </div>
      <div className="mt-2 h-4 border-2 border-black/70 bg-white/70" role="progressbar" aria-label="XP to next level" aria-valuemin={0} aria-valuemax={info.span} aria-valuenow={info.into}>
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(info.into / info.span) * 100}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-700">
        {info.into} / {info.span} XP to level {info.level + 1}
      </p>
    </div>
  )
}

function ConfirmReset({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-4" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-desc">
      <div className="pixel-panel max-w-sm p-5">
        <h3 id="reset-title" className="font-pixel mb-3 flex items-center gap-2 text-xs text-red-700">
          <AlertTriangle size={16} aria-hidden /> RESET PROGRESS?
        </h3>
        <p id="reset-desc" className="text-sm">
          This erases all XP, completed missions and unlocked tower floors. This cannot be undone.
        </p>
        <div className="mt-4 flex gap-3">
          <button type="button" className="pixel-btn" onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button type="button" className="pixel-btn !bg-red-700" onClick={onConfirm}>
            Erase everything
          </button>
        </div>
      </div>
    </div>
  )
}

/** Journey and case missions play out in the 3D world; quiz missions open their question panel. */
function startMission(mission: Mission): void {
  if (mission.kind === 'case') {
    journeyStore.startCase(mission.id as CaseId)
    openPanel('journey', gameStore.get().panelReturn)
  } else if (mission.kind === 'journey') {
    journeyStore.startFreePlay()
    openPanel('journey', gameStore.get().panelReturn)
  } else if (mission.kind === 'build') {
    yardStore.setObjective(mission.id as BuildMissionId)
    yardStore.setMode(isBuildChallenge(mission.id) ? mission.id : 'sandbox')
    teleportToLocation('construction-yard')
    closePanel()
  } else openMission(mission.id)
}

function MissionRow({ mission }: { mission: Mission }) {
  const state = useProgress((p) => missionState(p.state, mission))
  const progress = useProgress((p) => p.state)
  const record = useProgress((p) => p.state.completions[mission.id])
  const missing = state === 'locked' ? missingPrerequisites(progress, mission) : []
  return (
    <li className={`border-[3px] border-black/70 p-3 ${state === 'locked' ? 'bg-slate-300/70' : state === 'completed' ? 'bg-emerald-100' : 'bg-white/80'}`}>
      <div className="flex flex-wrap items-center gap-2">
        {state === 'locked' && <Lock size={16} aria-label="Locked" />}
        {state === 'completed' && <CheckCircle2 size={16} className="text-emerald-700" aria-label="Completed" />}
        {state === 'available' && <PlayCircle size={16} className="text-indigo-700" aria-label="Available" />}
        <h4 className="text-sm font-extrabold">{mission.title}</h4>
        <span className="border-2 border-black/60 px-1.5 text-[10px] font-bold text-white" style={{ background: DIFF_COLOR[mission.difficulty] }}>
          {mission.difficulty}
        </span>
        <span className="ml-auto text-xs font-bold">{state === 'completed' ? `Earned ${record?.xp ?? mission.xp} XP` : `+${mission.xp} XP`}</span>
      </div>
      <p className="mt-1 text-sm">{mission.description}</p>
      <p className="mt-1 text-xs font-semibold text-slate-700">Objective: {mission.objective}</p>
      {mission.kind !== undefined && mission.kind !== 'quiz' && <p className="mt-1 text-xs text-indigo-800">Plays out in the 3D world at the Packet Journey Plaza.</p>}
      {state === 'locked' && <p className="mt-1 text-xs font-semibold text-red-800">Locked. Complete first: {missing.map((m) => m.title).join(', ')}.</p>}
      <div className="mt-2">
        <button type="button" className="pixel-btn !px-3 !py-2 !text-[10px]" disabled={state === 'locked'} onClick={() => startMission(mission)}>
          {state === 'completed' ? 'Practice again' : state === 'locked' ? 'Locked' : 'Start mission'}
        </button>
      </div>
    </li>
  )
}

export function MissionList() {
  const completed = useProgress((p) => MISSIONS.filter((m) => isCompleted(p.state, m.id)).length)
  const floors = useProgress((p) => unlockedFloors(p.state).length)
  const floorsDone = useProgress((p) => FLOOR_CHALLENGES.filter((f) => isCompleted(p.state, `floor-${f.layer}`)).length)
  const xp = useProgress((p) => p.xp)
  const persistent = useProgress((p) => p.persistent)
  const warning = useProgress((p) => p.warning)
  const [confirm, setConfirm] = useState(false)

  return (
    <div className="relative">
      <XpSummary />
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
        <span className="flex items-center gap-1 border-2 border-black/60 bg-white/70 px-2 py-1">
          <Star size={12} aria-hidden /> Missions {completed} / {MISSIONS.length}
        </span>
        <span className="border-2 border-black/60 bg-white/70 px-2 py-1">Tower floors unlocked {floors} / 7</span>
        <span className="border-2 border-black/60 bg-white/70 px-2 py-1">Floor challenges {floorsDone} / 7</span>
        <span className="border-2 border-black/60 bg-white/70 px-2 py-1">
          {xp} / {MAX_XP} XP available so far
        </span>
      </div>
      {warning && (
        <p className="mt-3 flex items-start gap-2 border-l-4 border-amber-500 bg-amber-100 p-2 text-sm" role="status">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span className="flex-1">{warning}</span>
          <button type="button" className="text-xs font-bold underline" onClick={() => progressStore.dismissWarning()}>
            Dismiss
          </button>
        </p>
      )}
      {!persistent && <p className="mt-3 border-l-4 border-amber-500 bg-amber-100 p-2 text-sm">Browser storage is unavailable, so progress will be lost when you close this page.</p>}

      <Heading>Missions</Heading>
      <ul className="space-y-2.5">
        {MISSIONS.map((m) => (
          <MissionRow key={m.id} mission={m} />
        ))}
      </ul>

      <Heading>OSI tower</Heading>
      <p className="text-sm">
        Climb the tower floor by floor. Each floor has a short challenge that unlocks the next. Visit the OSI Layer Tower in the world and press E.
      </p>

      <div className="mt-5 flex flex-wrap gap-3 border-t-2 border-black/20 pt-3">
        <button type="button" className="pixel-btn" onClick={() => openPanel('tcpip', gameStore.get().panelReturn)}>
          TCP/IP model
        </button>
        <button type="button" className="pixel-btn !bg-red-800" onClick={() => setConfirm(true)}>
          <span className="inline-flex items-center gap-2">
            <RotateCcw size={14} aria-hidden /> Reset progress
          </span>
        </button>
      </div>

      {confirm && (
        <ConfirmReset
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            progressStore.reset()
            setConfirm(false)
          }}
        />
      )}
    </div>
  )
}

export function MissionsPanel() {
  return (
    <Shell title="Missions and Progress" accent="#7c3aed" onClose={closePanel} wide>
      <MissionList />
    </Shell>
  )
}

export function MissionRun() {
  const id = useGame((s) => s.activeMission)
  const mission = id ? MISSION_BY_ID[id] : null
  if (!mission) return null
  const back = () => openPanel('missions', gameStore.get().panelReturn)
  return (
    <Shell title={`Mission: ${mission.title}`} accent="#7c3aed" onClose={closePanel} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chips items={[mission.difficulty, `+${mission.xp} XP`]} />
        <span className="text-xs font-semibold">{mission.objective}</span>
      </div>
      <ChallengeRunner
        key={mission.id}
        title={mission.title}
        challenge={mission.challenge}
        onPass={(answers) => progressStore.completeMission(mission.id, answers, mission.title)}
        describeUnlock={(r) => (r.unlockedMissions.length ? `New missions available: ${r.unlockedMissions.map((m) => MISSION_BY_ID[m].title).join(', ')}.` : null)}
        onExit={back}
        exitLabel="Back to missions"
      />
    </Shell>
  )
}
