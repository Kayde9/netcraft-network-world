import { CheckCircle2, RotateCcw, Trophy, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, PageHeader, cx } from '../components/ui/ui'
import { QUIZ_CATEGORIES, QUIZ_QUESTIONS } from '../simulation/quiz'
import type { QuizCategory } from '../simulation/types'

type Filter = QuizCategory | 'All'

export function Quiz() {
  const [filter, setFilter] = useState<Filter>('All')
  const [started, setStarted] = useState(false)
  const [current, setCurrent] = useState(0)
  /** answers[i] is the chosen option index for question i, or undefined if unanswered. */
  const [answers, setAnswers] = useState<number[]>([])

  const questions = useMemo(() => (filter === 'All' ? QUIZ_QUESTIONS : QUIZ_QUESTIONS.filter((q) => q.category === filter)), [filter])
  const finished = started && current >= questions.length
  const score = answers.reduce((n, a, i) => n + (a === questions[i]?.answer ? 1 : 0), 0)

  const restart = () => {
    setStarted(false)
    setCurrent(0)
    setAnswers([])
  }

  if (!started) {
    return (
      <div className="animate-fade-up">
        <PageHeader title="Quiz" description="Multiple-choice questions on layers, protocols, PDUs, encapsulation, TCP vs UDP, IP vs MAC addressing and fault diagnosis. You get feedback after every answer." />
        <Card className="p-5">
          <p className="text-sm font-medium text-slate-800">Choose a topic</p>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Quiz topic">
            {(['All', ...QUIZ_CATEGORIES] as Filter[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={filter === c}
                onClick={() => setFilter(c)}
                className={cx('rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 ring-inset', filter === c ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50')}
              >
                {c}
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm text-slate-500">{questions.length} questions</p>
          <Button variant="primary" className="mt-4" onClick={() => setStarted(true)}>
            Start quiz
          </Button>
        </Card>
      </div>
    )
  }

  if (finished) {
    const pct = Math.round((score / questions.length) * 100)
    const byCategory = QUIZ_CATEGORIES.map((c) => {
      const idx = questions.map((q, i) => (q.category === c ? i : -1)).filter((i) => i >= 0)
      return { c, total: idx.length, right: idx.filter((i) => answers[i] === questions[i].answer).length }
    }).filter((r) => r.total > 0)
    return (
      <div className="animate-fade-up">
        <PageHeader title="Quiz results" description="Review the topics below and restart to try again." />
        <Card className="p-6">
          <div className="flex items-center gap-4">
            <span className="rounded-full bg-indigo-50 p-4 text-indigo-600">
              <Trophy size={28} aria-hidden />
            </span>
            <div>
              <p className="text-3xl font-bold text-slate-900">
                {score} / {questions.length}
              </p>
              <p className="text-sm text-slate-500">{pct}% correct</p>
            </div>
          </div>
          <ul className="mt-5 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {byCategory.map((r) => (
              <li key={r.c} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-slate-700">{r.c}</span>
                <Badge tone={r.right === r.total ? 'green' : r.right === 0 ? 'red' : 'amber'}>
                  {r.right} / {r.total}
                </Badge>
              </li>
            ))}
          </ul>
          <Button variant="primary" className="mt-5" onClick={restart}>
            <RotateCcw size={16} aria-hidden /> Restart quiz
          </Button>
        </Card>
      </div>
    )
  }

  const q = questions[current]
  const chosen = answers[current]
  const answered = chosen !== undefined
  const choose = (i: number) => {
    if (answered) return
    setAnswers((a) => {
      const next = [...a]
      next[current] = i
      return next
    })
  }

  return (
    <div className="animate-fade-up">
      <PageHeader title="Quiz" description="Select an answer to see instant feedback and an explanation." />
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="indigo">{q.category}</Badge>
          <p className="text-xs text-slate-500" aria-live="polite">
            Question {current + 1} of {questions.length} · Score {score}
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${(current / questions.length) * 100}%` }} />
        </div>

        <h2 className="mt-5 text-lg font-semibold leading-snug text-slate-900">{q.question}</h2>
        <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Answers">
          {q.options.map((o, i) => {
            const isRight = i === q.answer
            const isChosen = chosen === i
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={isChosen}
                disabled={answered}
                onClick={() => choose(i)}
                className={cx(
                  'flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors disabled:cursor-default',
                  !answered && 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50',
                  answered && isRight && 'border-emerald-400 bg-emerald-50 text-emerald-900',
                  answered && isChosen && !isRight && 'border-red-400 bg-red-50 text-red-900',
                  answered && !isRight && !isChosen && 'border-slate-200 bg-white text-slate-400',
                )}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold">{String.fromCharCode(65 + i)}</span>
                <span className="flex-1">{o}</span>
                {answered && isRight && <CheckCircle2 size={18} className="text-emerald-600" aria-label="Correct answer" />}
                {answered && isChosen && !isRight && <XCircle size={18} className="text-red-600" aria-label="Your answer, incorrect" />}
              </button>
            )
          })}
        </div>

        {answered && (
          <div className={cx('animate-fade-up mt-4 rounded-lg px-4 py-3 text-sm leading-relaxed', chosen === q.answer ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')} role="status">
            <p className="font-semibold">{chosen === q.answer ? 'Correct' : `Not quite. The correct answer is ${String.fromCharCode(65 + q.answer)}.`}</p>
            <p className="mt-0.5">{q.explanation}</p>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between">
          <Button variant="ghost" onClick={restart}>
            <RotateCcw size={16} aria-hidden /> Restart
          </Button>
          <Button variant="primary" disabled={!answered} onClick={() => setCurrent((c) => c + 1)}>
            {current === questions.length - 1 ? 'See results' : 'Next question'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
