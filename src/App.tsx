import { ArrowLeft } from 'lucide-react'
import { Suspense, lazy } from 'react'
import { gameStore, useGame } from './game/store'

const GameApp = lazy(() => import('./game/GameApp'))
const ClassicApp = lazy(() => import('./ClassicApp'))

function Loading({ label }: { label: string }) {
  return (
    <div className="font-pixel flex h-full items-center justify-center bg-sky-300 text-xs text-white [text-shadow:2px_2px_0_#000]" role="status">
      {label}
    </div>
  )
}

/** NetCraft is the main experience. The original 2D simulator stays available as "Classic Lab". */
export default function App() {
  const screen = useGame((s) => s.screen)
  if (screen === 'classic') {
    return (
      <Suspense fallback={<Loading label="Loading Classic Lab..." />}>
        <button
          type="button"
          onClick={() => gameStore.set({ screen: 'menu' })}
          className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-slate-700"
        >
          <ArrowLeft size={16} aria-hidden /> Back to NetCraft
        </button>
        <ClassicApp />
      </Suspense>
    )
  }
  return (
    <Suspense fallback={<Loading label="Loading world..." />}>
      <GameApp />
    </Suspense>
  )
}
