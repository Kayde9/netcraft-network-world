import { useCallback, useState } from 'react'
import { Sidebar, type PageId } from './components/layout/Sidebar'
import { Dashboard, type Stats } from './pages/Dashboard'
import { ModelExplorer } from './pages/ModelExplorer'
import { FaultSimulator } from './pages/FaultSimulator'
import { PacketAnalyzer } from './pages/PacketAnalyzer'
import { Quiz } from './pages/Quiz'
import { Simulator } from './pages/Simulator'
import { DEFAULT_CONFIG } from './simulation/validation'
import type { SimulationConfig } from './simulation/types'

export default function ClassicApp() {
  const [page, setPage] = useState<PageId>('dashboard')
  const [stats, setStats] = useState<Stats>({ packets: 0, completed: 0 })
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG)
  const packetStarted = useCallback(() => setStats((s) => ({ ...s, packets: s.packets + 1 })), [])
  const simulationCompleted = useCallback(() => setStats((s) => ({ ...s, completed: s.completed + 1 })), [])

  const navigate = useCallback((p: PageId) => {
    setPage(p)
    window.scrollTo({ top: 0 })
  }, [])

  return (
    <div className="flex min-h-full flex-col bg-slate-50 lg:flex-row">
      <Sidebar page={page} onNavigate={navigate} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">
          {page === 'dashboard' && <Dashboard stats={stats} onNavigate={navigate} />}
          {(page === 'osi' || page === 'tcpip') && <ModelExplorer model={page} onModelChange={navigate} />}
          {page === 'simulator' && (
            <Simulator config={config} onConfigChange={setConfig} onPacketStarted={packetStarted} onSimulationCompleted={simulationCompleted} />
          )}
          {page === 'analyzer' && <PacketAnalyzer config={config} onNavigate={navigate} />}
          {page === 'faults' && <FaultSimulator config={config} onNavigate={navigate} onPacketStarted={packetStarted} />}
          {page === 'quiz' && <Quiz />}
        </div>
      </main>
    </div>
  )
}
