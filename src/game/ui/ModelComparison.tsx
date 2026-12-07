import { Info } from 'lucide-react'
import { useState } from 'react'
import { LAYER_STYLES, OSI_BY_NUMBER, OSI_LAYERS, TCPIP_LAYERS } from '../../simulation/layers'
import { MAPPING_DISCLAIMER, SESSION_PRESENTATION_NOTE, osiToTcpip, tcpipToOsi } from '../../simulation/mapping'
import type { LayerNumber, TcpIpLayerId } from '../../simulation/types'
import { layerCss } from '../world/structures'
import { Chips, Heading } from './PanelShell'

type Selection = { model: 'osi'; layer: LayerNumber } | { model: 'tcpip'; id: TcpIpLayerId }

const TCPIP_COLOR: Record<TcpIpLayerId, string> = { application: '#4f46e5', transport: '#2563eb', internet: '#0284c7', link: '#0d9488' }
export const tcpipName = (id: TcpIpLayerId): string => (id === 'link' ? 'Network Access / Link' : TCPIP_LAYERS.find((t) => t.id === id)!.name)

/** Side-by-side OSI (7 rows) and TCP/IP (4 boxes spanning the matching rows). Selecting either side highlights the other. */
export function ModelComparison() {
  const [sel, setSel] = useState<Selection>({ model: 'osi', layer: 7 })

  const tcpActive: TcpIpLayerId = sel.model === 'tcpip' ? sel.id : osiToTcpip(sel.layer).id
  // Every OSI layer that shares the selected layer's TCP/IP layer stays lit, so OSI 7, 6 and 5 light up together.
  const osiActive: LayerNumber[] = tcpipToOsi(tcpActive).map((l) => l.number)

  const selectedOsi = sel.model === 'osi' ? OSI_BY_NUMBER[sel.layer] : null
  const selectedTcp = sel.model === 'tcpip' ? TCPIP_LAYERS.find((t) => t.id === sel.id)! : null
  const showSessionNote = tcpActive === 'application' && (sel.model === 'tcpip' || (sel.model === 'osi' && sel.layer >= 5))

  return (
    <div>
      <p className="text-sm leading-relaxed">
        The OSI model has seven layers. The TCP/IP model has four. Select any layer to see how the two models line up.
      </p>

      <div className="mt-4 grid grid-cols-[1fr_1fr] gap-x-3 gap-y-1.5 sm:gap-x-8" role="group" aria-label="OSI and TCP/IP layers side by side">
        <div className="font-pixel col-start-1 row-start-1 text-[9px]" aria-hidden>
          OSI (7)
        </div>
        <div className="font-pixel col-start-2 row-start-1 text-[9px]" aria-hidden>
          TCP/IP (4)
        </div>
        {OSI_LAYERS.map((l, i) => {
          const on = osiActive.includes(l.number)
          return (
            <button
              key={l.number}
              type="button"
              aria-pressed={sel.model === 'osi' && sel.layer === l.number}
              onClick={() => setSel({ model: 'osi', layer: l.number })}
              className="col-start-1 flex items-center gap-2 border-[3px] border-black/80 px-2 py-2 text-left text-sm font-bold text-white transition-all"
              style={{ gridRow: i + 2, background: layerCss(l.number), opacity: on ? 1 : 0.7, outline: sel.model === 'osi' && sel.layer === l.number ? '3px solid #fde047' : 'none', outlineOffset: 1 }}
            >
              <span className="font-pixel w-4 text-xs">{l.number}</span>
              {l.name}
            </button>
          )
        })}
        {TCPIP_LAYERS.map((t) => {
          const start = Math.min(...t.osiLayers.map((n) => 9 - n)) // OSI 7 sits in grid row 2 (row 1 holds the headings), OSI 1 in row 8
          const span = t.osiLayers.length
          const on = tcpActive === t.id
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={sel.model === 'tcpip' && sel.id === t.id}
              onClick={() => setSel({ model: 'tcpip', id: t.id })}
              className="col-start-2 flex flex-col items-start justify-center border-[3px] border-black/80 px-3 py-2 text-left text-sm font-bold text-white transition-all"
              style={{ gridRow: `${start} / span ${span}`, background: TCPIP_COLOR[t.id], opacity: on ? 1 : 0.7, outline: sel.model === 'tcpip' && sel.id === t.id ? '3px solid #fde047' : 'none', outlineOffset: 1 }}
            >
              <span className="font-pixel text-xs">{t.number}</span>
              <span>{tcpipName(t.id)}</span>
              <span className="text-[11px] font-medium opacity-90">OSI {t.osiLayers.join(', ')}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-4 border-[3px] border-black/60 bg-white/60 p-3 sm:p-4" aria-live="polite">
        {selectedOsi && (
          <>
            <p className="text-lg font-extrabold">
              OSI Layer {selectedOsi.number}: {selectedOsi.name}
            </p>
            <p className="mt-1 text-sm leading-relaxed">{selectedOsi.purpose}</p>
            <div className="grid gap-x-4 sm:grid-cols-2">
              <div>
                <Heading>Protocols</Heading>
                <Chips items={selectedOsi.protocols} />
              </div>
              <div>
                <Heading>PDU terminology</Heading>
                <Chips items={[selectedOsi.pdu]} />
              </div>
            </div>
            <Heading>Examples</Heading>
            <ul className="list-disc pl-5 text-sm">
              {selectedOsi.examples.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <Heading>Corresponding TCP/IP layer</Heading>
            <p className="text-sm font-bold">{tcpipName(osiToTcpip(selectedOsi.number).id)}</p>
          </>
        )}
        {selectedTcp && (
          <>
            <p className="text-lg font-extrabold">
              TCP/IP Layer {selectedTcp.number}: {tcpipName(selectedTcp.id)}
            </p>
            <p className="mt-1 text-sm leading-relaxed">{selectedTcp.purpose}</p>
            <div className="grid gap-x-4 sm:grid-cols-2">
              <div>
                <Heading>Protocols</Heading>
                <Chips items={selectedTcp.protocols} />
              </div>
              <div>
                <Heading>PDU terminology</Heading>
                <Chips items={[selectedTcp.pdu]} />
              </div>
            </div>
            <Heading>Examples</Heading>
            <ul className="list-disc pl-5 text-sm">
              {selectedTcp.examples.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <Heading>Corresponding OSI layers</Heading>
            <div className="flex flex-wrap gap-2">
              {tcpipToOsi(selectedTcp.id).map((l) => (
                <span key={l.number} className={`border-2 px-2 py-1 text-xs font-bold ${LAYER_STYLES[l.number].soft} ${LAYER_STYLES[l.number].text} ${LAYER_STYLES[l.number].border}`}>
                  {l.number}. {l.name}
                </span>
              ))}
            </div>
          </>
        )}
        {showSessionNote && (
          <p className="mt-3 border-l-4 border-amber-500 bg-amber-100 p-2 text-sm">{SESSION_PRESENTATION_NOTE}</p>
        )}
      </div>

      <p className="mt-3 flex gap-2 text-xs leading-relaxed text-slate-700">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        {MAPPING_DISCLAIMER}
      </p>
    </div>
  )
}
