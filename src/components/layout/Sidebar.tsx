import { BookOpen, Bug, Gauge, Layers, Menu, Network, PackageSearch, Route, X, Zap, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../ui/ui'

export type PageId = 'dashboard' | 'osi' | 'tcpip' | 'simulator' | 'analyzer' | 'faults' | 'quiz'

interface NavItem {
  id: PageId
  label: string
  icon: LucideIcon
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'osi', label: 'OSI Model', icon: Layers },
  { id: 'tcpip', label: 'TCP/IP Model', icon: Network },
  { id: 'simulator', label: 'Data Flow Simulator', icon: Route },
  { id: 'analyzer', label: 'Packet Analyzer', icon: PackageSearch },
  { id: 'faults', label: 'Fault Simulator', icon: Bug },
  { id: 'quiz', label: 'Quiz', icon: BookOpen },
]

function NavList({ page, onNavigate }: { page: PageId; onNavigate: (p: PageId) => void }) {
  return (
    <nav className="flex flex-col gap-1 px-3" aria-label="Main">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onNavigate(id)}
          aria-current={page === id ? 'page' : undefined}
          className={cx(
            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors',
            page === id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
          )}
        >
          <Icon size={18} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-6 py-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <Zap size={18} aria-hidden />
      </span>
      <div>
        <p className="text-sm font-bold leading-tight text-slate-900">NetStack Lab</p>
        <p className="text-xs text-slate-500">OSI and TCP/IP visualizer</p>
      </div>
    </div>
  )
}

export function Sidebar({ page, onNavigate }: { page: PageId; onNavigate: (p: PageId) => void }) {
  const [open, setOpen] = useState(false)
  const go = (p: PageId) => {
    onNavigate(p)
    setOpen(false)
  }
  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0">
          <Brand />
          <NavList page={page} onNavigate={go} />
          <p className="mt-6 px-6 text-xs leading-relaxed text-slate-400">
            All traffic is simulated in your browser. No real packets are captured or sent.
          </p>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Zap size={16} aria-hidden />
          </span>
          <span className="text-sm font-bold text-slate-900">NetStack Lab</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
        >
          <Menu size={20} />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <div className="animate-fade-up absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <div className="flex items-center justify-between pr-3">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>
            <NavList page={page} onNavigate={go} />
          </div>
        </div>
      )}
    </>
  )
}
