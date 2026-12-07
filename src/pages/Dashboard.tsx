import { ArrowRight, CheckCircle2, Layers, Network, Send, type LucideIcon } from 'lucide-react'
import { NAV_ITEMS, type PageId } from '../components/layout/Sidebar'
import { Card, PageHeader } from '../components/ui/ui'
import { OSI_LAYERS, TCPIP_LAYERS } from '../simulation/layers'

export interface Stats {
  packets: number
  completed: number
}

function StatCard({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: number; hint: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
          <Icon size={18} aria-hidden />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </Card>
  )
}

const MODULE_TEXT: Partial<Record<PageId, string>> = {
  osi: 'Explore the seven layers, their protocols and data units.',
  tcpip: 'Compare the four-layer model and see how it maps to OSI.',
  simulator: 'Step through encapsulation, forwarding and decapsulation.',
  analyzer: 'Inspect every header field and the raw bytes of a simulated frame.',
  faults: 'Break the network in five deterministic ways and find the cause.',
  quiz: 'Check your understanding with instant feedback.',
}

export function Dashboard({ stats, onNavigate }: { stats: Stats; onNavigate: (p: PageId) => void }) {
  const modules = NAV_ITEMS.filter((n) => n.id !== 'dashboard')
  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Protocol Stack Dashboard"
        description="Watch how a message is encapsulated by the sender, forwarded across a simulated network, and decapsulated by the receiver. Everything here is simulated locally; no real traffic is captured."
      />

      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Layers} label="OSI layers" value={OSI_LAYERS.length} hint="Physical to Application" />
        <StatCard icon={Network} label="TCP/IP layers" value={TCPIP_LAYERS.length} hint="Link to Application" />
        <StatCard icon={Send} label="Simulated packets" value={stats.packets} hint="Counted when a simulation starts" />
        <StatCard icon={CheckCircle2} label="Completed simulations" value={stats.completed} hint="Runs that reached the receiver application" />
      </section>

      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Modules</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className="group rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
          >
            <span className="inline-flex rounded-lg bg-indigo-50 p-2.5 text-indigo-600">
              <Icon size={20} aria-hidden />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">{label}</h3>
            <p className="mt-1 text-sm text-slate-600">{MODULE_TEXT[id]}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-indigo-600">
              Open <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </button>
        ))}
      </div>

      <Card className="mt-8 p-5">
        <h2 className="text-sm font-semibold text-slate-900">The journey of one message</h2>
        <ol className="mt-3 grid gap-3 text-sm text-slate-600 md:grid-cols-4">
          <li>
            <span className="font-semibold text-indigo-700">1. Encapsulate.</span> Each layer wraps the data from the layer above with its own header (and trailer at Layer 2).
          </li>
          <li>
            <span className="font-semibold text-indigo-700">2. Switch.</span> A switch forwards the frame using only the destination MAC address.
          </li>
          <li>
            <span className="font-semibold text-indigo-700">3. Route.</span> A router removes the Ethernet frame, forwards by IP address, and builds a new frame for the next network.
          </li>
          <li>
            <span className="font-semibold text-indigo-700">4. Decapsulate.</span> The receiver verifies and strips each header until the original payload reaches the application.
          </li>
        </ol>
      </Card>
    </div>
  )
}
