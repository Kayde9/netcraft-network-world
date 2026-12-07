import { AnimatePresence, motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { OSI_BY_NUMBER } from '../../simulation/layers'
import { levelInfo, nextQuest } from '../progress/progression'
import { progressStore, useProgress } from '../progress/progressStore'
import { DestinationReadout } from './MapViews'

/** Level, rank and XP bar. */
export function XpBar() {
  const xp = useProgress((p) => p.xp)
  const info = levelInfo(xp)
  return (
    <div className="font-pixel w-60 border-4 border-black/80 bg-black/55 px-3 py-2 text-white">
      <div className="flex items-center justify-between text-[9px]">
        <span>LV {info.level}</span>
        <span className="text-emerald-300">{info.rank}</span>
      </div>
      <div className="mt-1.5 h-3 border-2 border-black bg-slate-800" role="progressbar" aria-label="XP to next level" aria-valuemin={0} aria-valuemax={info.span} aria-valuenow={info.into}>
        <div className="h-full bg-emerald-400 transition-all duration-500" style={{ width: `${(info.into / info.span) * 100}%` }} />
      </div>
      <p className="mt-1 text-[8px] text-white/75">
        {info.into} / {info.span} XP
      </p>
    </div>
  )
}

/** Shows the next thing worth doing. */
export function QuestTracker() {
  // Select the stable state object and derive the quest from it: a selector must not return a new object each call.
  const state = useProgress((p) => p.state)
  const quest = useMemo(() => nextQuest(state), [state])
  let heading = 'QUEST'
  let body = ''
  if (quest.kind === 'mission') {
    heading = 'MISSION'
    body = `${quest.mission.title}: ${quest.mission.objective}`
  } else if (quest.kind === 'floor') {
    heading = 'TOWER'
    body = `Pass the Layer ${quest.layer} (${OSI_BY_NUMBER[quest.layer].name}) challenge to climb higher.`
  } else {
    body = 'Every current quest is complete. More arrive in later updates.'
  }
  return (
    <div className="w-60 border-4 border-black/80 bg-black/55 px-3 py-2 text-white">
      <p className="font-pixel text-[9px] text-yellow-200">{heading}</p>
      <p className="mt-1 text-[11px] leading-snug">{body}</p>
      <DestinationReadout />
      <p className="font-pixel mt-1.5 text-[8px] text-white/70">M missions · G map</p>
    </div>
  )
}

/** Brief "+XP" banner after a reward. Auto-dismisses. */
export function RewardToast() {
  const reward = useProgress((p) => p.reward)
  useEffect(() => {
    if (!reward) return
    const t = setTimeout(() => progressStore.dismissReward(), 4500)
    return () => clearTimeout(t)
  }, [reward])
  return (
    <div className="pointer-events-none absolute left-1/2 top-16 z-40 -translate-x-1/2" aria-live="polite">
      <AnimatePresence>
        {reward && (
          <motion.div
            key={reward.id}
            initial={{ y: -30, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            className="font-pixel border-4 border-black/80 bg-emerald-300 px-4 py-3 text-center text-[11px] text-black shadow-lg"
          >
            +{reward.result.xpAwarded} XP
            <div className="mt-1 text-[9px] font-normal">{reward.label}</div>
            {reward.result.leveledUp && (
              <div className="mt-2 flex items-center justify-center gap-1.5 border-t-2 border-black/40 pt-2 text-[9px]">
                <Sparkles size={12} aria-hidden /> LEVEL {reward.result.level}: {reward.result.rank}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
