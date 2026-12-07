import { Info } from 'lucide-react'
import { useState } from 'react'
import { Badge, Callout, Card, CardHeader, PageHeader, cx } from '../components/ui/ui'
import { LAYER_STYLES, OSI_BY_NUMBER, OSI_LAYERS, TCPIP_LAYERS } from '../simulation/layers'
import type { LayerNumber, TcpIpLayerId } from '../simulation/types'

export type ModelId = 'osi' | 'tcpip'

const TCPIP_STYLE: Record<TcpIpLayerId, LayerNumber> = { application: 7, transport: 4, internet: 3, link: 2 }

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-sm text-slate-700">
      {items.map((i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-slate-400" aria-hidden />
          {i}
        </li>
      ))}
    </ul>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      {children}
    </div>
  )
}

export function ModelExplorer({ model, onModelChange }: { model: ModelId; onModelChange: (m: ModelId) => void }) {
  const [osiSel, setOsiSel] = useState<LayerNumber>(7)
  const [tcpSel, setTcpSel] = useState<TcpIpLayerId>('application')

  const selectedOsi = OSI_BY_NUMBER[osiSel]
  const selectedTcp = TCPIP_LAYERS.find((l) => l.id === tcpSel)!

  // Which layers of the *other* model correspond to the current selection.
  const highlightedOsi: LayerNumber[] = model === 'osi' ? [osiSel] : selectedTcp.osiLayers
  const highlightedTcp: TcpIpLayerId = model === 'osi' ? selectedOsi.tcpIp : tcpSel

  return (
    <div className="animate-fade-up">
      <PageHeader
        title={model === 'osi' ? 'OSI Reference Model' : 'TCP/IP Model'}
        description="Select any layer to see its purpose, protocols, data unit (PDU), examples and how it maps onto the other model."
      />

      <div className="mb-5 inline-flex rounded-lg bg-slate-200/70 p-1" role="tablist" aria-label="Model">
        {(['osi', 'tcpip'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={model === m}
            onClick={() => onModelChange(m)}
            className={cx(
              'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              model === m ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {m === 'osi' ? 'OSI (7 layers)' : 'TCP/IP (4 layers)'}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title={model === 'osi' ? 'OSI layers' : 'TCP/IP layers'}
              subtitle={model === 'osi' ? 'Top of the stack first' : 'Highlighted OSI layers show the mapping'}
            />
            <div className="space-y-2 p-4">
              {model === 'osi'
                ? OSI_LAYERS.map((l) => {
                    const s = LAYER_STYLES[l.number]
                    const active = osiSel === l.number
                    return (
                      <button
                        key={l.number}
                        type="button"
                        onClick={() => setOsiSel(l.number)}
                        aria-pressed={active}
                        className={cx(
                          'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-all',
                          s.border,
                          active ? `${s.soft} ring-2 ${s.ring}` : 'bg-white hover:bg-slate-50',
                        )}
                      >
                        <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white', s.bg)}>
                          {l.number}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-900">{l.name}</span>
                          <span className="block truncate text-xs text-slate-500">PDU: {l.pdu}</span>
                        </span>
                        <span className="hidden text-xs text-slate-400 sm:block">
                          {TCPIP_LAYERS.find((t) => t.id === l.tcpIp)!.name}
                        </span>
                      </button>
                    )
                  })
                : TCPIP_LAYERS.map((l) => {
                    const s = LAYER_STYLES[TCPIP_STYLE[l.id]]
                    const active = tcpSel === l.id
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setTcpSel(l.id)}
                        aria-pressed={active}
                        className={cx(
                          'flex w-full items-center gap-3 rounded-lg border px-3 py-3.5 text-left transition-all',
                          s.border,
                          active ? `${s.soft} ring-2 ${s.ring}` : 'bg-white hover:bg-slate-50',
                        )}
                      >
                        <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white', s.bg)}>
                          {l.number}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-900">{l.name}</span>
                          <span className="block text-xs text-slate-500">
                            OSI layer{l.osiLayers.length > 1 ? 's' : ''} {l.osiLayers.join(', ')}
                          </span>
                        </span>
                      </button>
                    )
                  })}
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              {model === 'osi' ? (
                <>
                  Maps to TCP/IP layer: <strong className="text-slate-700">{TCPIP_LAYERS.find((t) => t.id === highlightedTcp)!.name}</strong>
                </>
              ) : (
                <>
                  Covers OSI layers:{' '}
                  <strong className="text-slate-700">{highlightedOsi.map((n) => `${n} ${OSI_BY_NUMBER[n].name}`).join(', ')}</strong>
                </>
              )}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-3">
          <Card key={model === 'osi' ? osiSel : tcpSel} className="animate-fade-up">
            {model === 'osi' ? (
              <>
                <CardHeader
                  title={`Layer ${selectedOsi.number}: ${selectedOsi.name}`}
                  action={<Badge tone="indigo">PDU: {selectedOsi.pdu}</Badge>}
                />
                <div className="space-y-5 p-5">
                  <p className="text-sm leading-relaxed text-slate-700">{selectedOsi.purpose}</p>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Section title="Key functions">
                      <List items={selectedOsi.functions} />
                    </Section>
                    <Section title="Typical devices">
                      <List items={selectedOsi.devices} />
                    </Section>
                  </div>
                  <Section title="Protocols">
                    <div className="flex flex-wrap gap-1.5">
                      {selectedOsi.protocols.map((p) => (
                        <Badge key={p} tone="blue">
                          {p}
                        </Badge>
                      ))}
                    </div>
                  </Section>
                  <Section title="Examples">
                    <List items={selectedOsi.examples} />
                  </Section>
                  <Section title="Corresponding TCP/IP layer">
                    <button
                      type="button"
                      onClick={() => {
                        setTcpSel(selectedOsi.tcpIp)
                        onModelChange('tcpip')
                      }}
                      className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                    >
                      {TCPIP_LAYERS.find((t) => t.id === selectedOsi.tcpIp)!.name} layer. View in TCP/IP model
                    </button>
                  </Section>
                  {selectedOsi.number >= 5 && selectedOsi.number <= 6 && (
                    <Callout tone="amber" title="In TCP/IP systems">
                      Presentation and Session functions are generally handled by application protocols and libraries, so there is no separate layer for them.
                    </Callout>
                  )}
                </div>
              </>
            ) : (
              <>
                <CardHeader
                  title={`Layer ${selectedTcp.number}: ${selectedTcp.name}`}
                  action={<Badge tone="indigo">PDU: {selectedTcp.pdu}</Badge>}
                />
                <div className="space-y-5 p-5">
                  <p className="text-sm leading-relaxed text-slate-700">{selectedTcp.purpose}</p>
                  <Section title="Key functions">
                    <List items={selectedTcp.functions} />
                  </Section>
                  <Section title="Protocols">
                    <div className="flex flex-wrap gap-1.5">
                      {selectedTcp.protocols.map((p) => (
                        <Badge key={p} tone="blue">
                          {p}
                        </Badge>
                      ))}
                    </div>
                  </Section>
                  <Section title="Examples">
                    <List items={selectedTcp.examples} />
                  </Section>
                  <Section title="Corresponding OSI layers">
                    <div className="flex flex-wrap gap-2">
                      {selectedTcp.osiLayers.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setOsiSel(n)
                            onModelChange('osi')
                          }}
                          className={cx(
                            'rounded-lg border px-3 py-2 text-sm hover:brightness-95',
                            LAYER_STYLES[n].soft,
                            LAYER_STYLES[n].text,
                            LAYER_STYLES[n].border,
                          )}
                        >
                          {n}. {OSI_BY_NUMBER[n].name}
                        </button>
                      ))}
                    </div>
                  </Section>
                  {selectedTcp.note && (
                    <Callout tone="amber" title="Where did Session and Presentation go?">
                      {selectedTcp.note}
                    </Callout>
                  )}
                </div>
              </>
            )}
          </Card>

          <div className="mt-4 flex gap-2 rounded-lg bg-indigo-50 px-4 py-3 text-xs leading-relaxed text-indigo-900">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
            <p>
              OSI is a conceptual reference model; TCP/IP is the protocol suite the Internet actually uses. The mapping is approximate:
              OSI Physical and Data Link are usually treated together as the TCP/IP link layer, and Application, Presentation and Session
              collapse into one application layer.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
