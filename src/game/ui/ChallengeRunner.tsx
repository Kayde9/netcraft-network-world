import { motion } from 'framer-motion'
import { ArrowRight, Check, RotateCcw, Sparkles, Trophy, X } from 'lucide-react'
import { useState } from 'react'
import type { Challenge } from '../progress/missions'
import { gradeQuestion, type Answers, type CompletionResult } from '../progress/progression'

interface Props {
  challenge: Challenge
  /** Shown on the completion screen. */
  title: string
  /** Called once every question is answered correctly. The caller records progress and returns the outcome. */
  onPass: (answers: Answers) => CompletionResult
  /** Describes what a successful, first-time completion unlocked. */
  describeUnlock?: (r: CompletionResult) => string | null
  onExit: () => void
  exitLabel: string
}

type Phase = 'answering' | 'correct' | 'incorrect' | 'done'

/** Multiple-choice runner with instant feedback and retry. Used by missions and floor challenges. */
export function ChallengeRunner({ challenge, title, onPass, describeUnlock, onExit, exitLabel }: Props) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [phase, setPhase] = useState<Phase>('answering')
  const [accepted, setAccepted] = useState<Answers>({})
  const [firstTry, setFirstTry] = useState(0)
  const [missed, setMissed] = useState(false)
  const [result, setResult] = useState<CompletionResult | null>(null)

  const total = challenge.questions.length
  const q = challenge.questions[index]
  const multi = q?.correct.length > 1

  const restart = () => {
    setIndex(0)
    setSelected([])
    setPhase('answering')
    setAccepted({})
    setFirstTry(0)
    setMissed(false)
    setResult(null)
  }

  const toggle = (id: string) => {
    if (phase !== 'answering') return
    setSelected((s) => (multi ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]))
  }

  const check = () => {
    if (gradeQuestion(q, selected)) {
      setAccepted((a) => ({ ...a, [q.id]: selected }))
      if (!missed) setFirstTry((n) => n + 1)
      setPhase('correct')
    } else {
      setMissed(true)
      setPhase('incorrect')
    }
  }

  const next = () => {
    if (index + 1 < total) {
      setIndex(index + 1)
      setSelected([])
      setMissed(false)
      setPhase('answering')
    } else {
      setResult(onPass(accepted))
      setPhase('done')
    }
  }

  if (phase === 'done' && result) {
    const unlock = result.ok ? describeUnlock?.(result) : null
    return (
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center" role="status">
        <Trophy size={44} className="mx-auto text-amber-500" aria-hidden />
        <h3 className="font-pixel mt-3 text-sm">{result.ok ? 'COMPLETE!' : result.reason === 'already-completed' ? 'PRACTICE COMPLETE' : 'NOT RECORDED'}</h3>
        <p className="mt-2 text-sm font-semibold">{title}</p>
        <p className="mt-1 text-sm">
          {firstTry} of {total} correct on the first try.
        </p>
        {result.ok && (
          <p className="font-pixel mx-auto mt-3 inline-block border-4 border-black/70 bg-emerald-300 px-3 py-2 text-xs">+{result.xpAwarded} XP</p>
        )}
        {result.ok && result.leveledUp && (
          <p className="mt-3 flex items-center justify-center gap-2 text-sm font-bold text-indigo-800">
            <Sparkles size={16} aria-hidden /> Level up! You are now level {result.level}: {result.rank}
          </p>
        )}
        {unlock && <p className="mt-2 text-sm font-semibold text-emerald-800">{unlock}</p>}
        {!result.ok && result.reason === 'already-completed' && <p className="mt-2 text-sm">You already earned the reward for this one, so there is no extra XP. Replaying is just practice.</p>}
        {!result.ok && result.reason === 'locked' && <p className="mt-2 text-sm text-red-700">This challenge is still locked. Finish its prerequisites first.</p>}
        {!result.ok && result.reason === 'journey-incomplete' && <p className="mt-2 text-sm text-red-700">The packet journey has not been followed to the receiver yet. Finish it first, then answer again.</p>}
        {!result.ok && result.reason === 'wrong-answers' && <p className="mt-2 text-sm text-red-700">The answers could not be verified.</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button type="button" className="pixel-btn" onClick={restart}>
            <span className="inline-flex items-center gap-2">
              <RotateCcw size={14} aria-hidden /> Play again
            </span>
          </button>
          <button type="button" className="pixel-btn" onClick={onExit}>
            {exitLabel}
          </button>
        </div>
      </motion.div>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="font-pixel text-[10px]">
          QUESTION {index + 1} / {total}
        </p>
        <div className="h-3 flex-1 border-2 border-black/70 bg-white/60" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index}>
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(index / total) * 100}%` }} />
        </div>
      </div>
      {index === 0 && phase === 'answering' && <p className="mt-3 text-xs text-slate-700">{challenge.intro}</p>}

      <h3 className="mt-4 text-base font-bold leading-snug">{q.prompt}</h3>
      {multi && <p className="mt-1 text-xs font-semibold text-indigo-800">Select all that apply.</p>}

      <div className="mt-3 grid gap-2 sm:grid-cols-2" role={multi ? 'group' : 'radiogroup'} aria-label="Answers">
        {q.options.map((o) => {
          const on = selected.includes(o.id)
          const isRight = q.correct.includes(o.id)
          const reveal = phase === 'correct'
          const wrongPick = phase === 'incorrect' && on && !isRight
          const cls = reveal && isRight ? 'bg-emerald-300' : wrongPick ? 'bg-red-300' : on ? 'bg-yellow-200' : 'bg-white/70 hover:bg-white'
          return (
            <button
              key={o.id}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => toggle(o.id)}
              disabled={phase !== 'answering'}
              className={`flex items-center gap-2 border-[3px] border-black/70 px-3 py-2 text-left text-sm font-semibold disabled:cursor-default ${cls}`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center border-2 border-black/70 bg-white text-[10px]" aria-hidden>
                {on && <Check size={12} />}
              </span>
              <span className="flex-1">{o.label}</span>
              {reveal && isRight && <Check size={16} className="text-emerald-800" aria-label="Correct" />}
              {wrongPick && <X size={16} className="text-red-800" aria-label="Incorrect" />}
            </button>
          )
        })}
      </div>

      {phase !== 'answering' && (
        <motion.div initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="status" className={`mt-4 border-[3px] border-black/70 p-3 text-sm ${phase === 'correct' ? 'bg-emerald-100' : 'bg-red-100'}`}>
          <p className="font-bold">{phase === 'correct' ? 'Correct!' : 'Not quite. Have another look.'}</p>
          <p className="mt-0.5">{q.explanation}</p>
        </motion.div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {phase === 'answering' && (
          <button type="button" className="pixel-btn" disabled={selected.length === 0} onClick={check}>
            Check answer
          </button>
        )}
        {phase === 'incorrect' && (
          <button
            type="button"
            className="pixel-btn"
            onClick={() => {
              setSelected([])
              setPhase('answering')
            }}
          >
            <span className="inline-flex items-center gap-2">
              <RotateCcw size={14} aria-hidden /> Try again
            </span>
          </button>
        )}
        {phase === 'correct' && (
          <button type="button" className="pixel-btn" onClick={next}>
            <span className="inline-flex items-center gap-2">
              {index + 1 < total ? 'Next question' : 'Finish'} <ArrowRight size={14} aria-hidden />
            </span>
          </button>
        )}
        <button type="button" className="ml-auto text-xs font-semibold underline underline-offset-2" onClick={onExit}>
          {exitLabel}
        </button>
      </div>
    </div>
  )
}
