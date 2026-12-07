import { ChevronRight, FlaskConical, Settings2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { FieldTable } from '../components/FieldTable'
import { HexDump } from '../components/HexDump'
import { PduDiagram } from '../components/PduDiagram'
import { Badge, Button, Callout, Card, CardHeader, PageHeader, cx } from '../components/ui/ui'
import type { PageId } from '../components/layout/Sidebar'
import { toBinary, toHex } from '../simulation/bytes'
import { LAYER_STYLES } from '../simulation/layers'
import { buildPacketBundle } from '../simulation/packet'
import { hasErrors, validateConfig } from '../simulation/validation'
import type { HeaderView, PacketStage, SimulationConfig } from '../simulation/types'

function TreeNode({ id, open, onToggle, title, summary, layer, depth, children }: { id: string; open: boolean; onToggle: (id: string) => void; title: string; summary?: string; layer: HeaderView['layer']; depth: number; children?: ReactNode }) {
  const s = LAYER_STYLES[layer]
  return (
    <div className={cx('rounded-lg border bg-white', s.border)} style={{ marginLeft: depth * 12 }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onToggle(id)}
        className={cx('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left', open && s.soft)}
      >
        <ChevronRight size={16} className={cx('shrink-0 text-slate-400 transition-transform', open && 'rotate-90')} aria-hidden />
        <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white', s.bg)}>{layer}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">{title}</span>
          {summary && <span className="block truncate font-mono text-[11px] text-slate-500">{summary}</span>}
        </span>
      </button>
      {open && <div className="border-t border-slate-100 p-3">{children}</div>}
    </div>
  )
}

function fieldValue(h: HeaderView, name: string): string {
  return h.fields.find((f) => f.name === name)?.value ?? ''
}

function Inspector({ stage, config }: { stage: PacketStage; config: SimulationConfig }) {
  const [eth, ip, transport] = stage.headers
  const nodeIds = ['frame', 'eth', 'ip', 'transport', 'app', 'fcs']
  const [open, setOpen] = useState<Set<string>>(new Set(['frame']))
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const isTcp = config.transport === 'TCP'
  const appPart = stage.parts.find((p) => p.layer === 7)!
  const appStart = stage.parts.slice(0, stage.parts.indexOf(appPart)).reduce((n, p) => n + p.bytes, 0)
  const app = stage.bytes.slice(appStart, appStart + appPart.bytes)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setOpen(new Set(nodeIds))}>
          Expand all
        </Button>
        <Button size="sm" onClick={() => setOpen(new Set())}>
          Collapse all
        </Button>
      </div>

      <div className="space-y-2">
        <TreeNode
          id="frame"
          open={open.has('frame')}
          onToggle={toggle}
          layer={2}
          depth={0}
          title={`Frame: ${stage.bytes.length} bytes on the wire (${stage.bytes.length * 8} bits)`}
          summary={stage.description}
        >
          <PduDiagram parts={stage.parts} />
          <p className="mt-2 text-xs text-slate-500">
            Hierarchy, outermost first: Ethernet II frame, IPv4 packet, {isTcp ? 'TCP segment' : 'UDP datagram'}, {config.appProtocol} message. Each layer treats everything inside it as opaque payload.
          </p>
        </TreeNode>

        <TreeNode id="eth" open={open.has('eth')} onToggle={toggle} layer={2} depth={1} title={eth.title} summary={`${fieldValue(eth, 'Source MAC')} to ${fieldValue(eth, 'Destination MAC')}`}>
          <FieldTable fields={eth.fields} />
        </TreeNode>
        <TreeNode id="ip" open={open.has('ip')} onToggle={toggle} layer={3} depth={2} title={ip.title} summary={`${fieldValue(ip, 'Source IP')} to ${fieldValue(ip, 'Destination IP')}, TTL ${fieldValue(ip, 'TTL')}`}>
          <FieldTable fields={ip.fields} />
        </TreeNode>
        <TreeNode
          id="transport"
          open={open.has('transport')}
          onToggle={toggle}
          layer={4}
          depth={3}
          title={transport.title}
          summary={`${fieldValue(transport, 'Source Port')} to ${fieldValue(transport, 'Destination Port')}${isTcp ? `, flags ${fieldValue(transport, 'Flags')}` : `, length ${fieldValue(transport, 'Length')}`}`}
        >
          <FieldTable fields={transport.fields} />
        </TreeNode>
        <TreeNode id="app" open={open.has('app')} onToggle={toggle} layer={7} depth={4} title={`Application payload: ${stage.payload.title}`} summary={`${app.length} bytes`}>
          <FieldTable fields={stage.payload.fields} />
          <div className="mt-3 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payload bytes</p>
            <p className="break-all rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              <span className="text-slate-500">hex </span>
              {toHex(app)}
            </p>
            <p className="break-all rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              <span className="text-slate-500">bin </span>
              {toBinary(app.slice(0, 32))}
              {app.length > 32 && <span className="text-slate-500"> ... ({app.length - 32} more bytes)</span>}
            </p>
          </div>
        </TreeNode>
        <TreeNode id="fcs" open={open.has('fcs')} onToggle={toggle} layer={2} depth={1} title={stage.fcs.title} summary={fieldValue(stage.fcs, 'FCS (CRC-32)')}>
          <FieldTable fields={stage.fcs.fields} />
        </TreeNode>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Frame bytes</h3>
        <HexDump bytes={stage.bytes} parts={stage.parts} />
      </div>
    </div>
  )
}

export function PacketAnalyzer({ config, onNavigate }: { config: SimulationConfig; onNavigate: (p: PageId) => void }) {
  const issues = useMemo(() => validateConfig(config), [config])
  const bundle = useMemo(() => (hasErrors(issues) ? null : buildPacketBundle(config)), [config, issues])
  const [stageId, setStageId] = useState<PacketStage['id']>('hop1')

  return (
    <div className="animate-fade-up space-y-5">
      <PageHeader
        title="Packet Analyzer"
        description="Inspect the structure of the simulated frame: every header field, the frame hierarchy and the raw bytes. The packet is generated from the current Data Flow Simulator configuration."
      />

      <Callout tone="amber" title="Simulated data">
        These bytes are generated by this application from your configuration. Nothing here was captured from a real network, and the MAC addresses are made-up locally administered values derived from the IPs.
      </Callout>

      <Card>
        <CardHeader
          title="Current configuration"
          action={
            <Button size="sm" onClick={() => onNavigate('simulator')}>
              <Settings2 size={14} aria-hidden /> Edit in simulator
            </Button>
          }
        />
        <div className="flex flex-wrap gap-2 p-4 text-xs">
          <Badge tone="indigo">{config.appProtocol}</Badge>
          <Badge tone="blue">{config.transport}</Badge>
          <Badge>
            {config.srcIp}:{config.srcPort}
          </Badge>
          <Badge>
            {config.dstIp}:{config.dstPort}
          </Badge>
          <Badge>{config.senderName.trim()} to {config.receiverName.trim()}</Badge>
        </div>
      </Card>

      {!bundle ? (
        <Callout tone="red" title="The current configuration is invalid, so no packet can be built">
          <ul className="mt-1 list-disc pl-5">
            {issues.filter((i) => i.severity === 'error').map((i, k) => (
              <li key={k}>{i.message}</li>
            ))}
          </ul>
          <Button size="sm" className="mt-3" onClick={() => onNavigate('simulator')}>
            <FlaskConical size={14} aria-hidden /> Fix it in the simulator
          </Button>
        </Callout>
      ) : (
        <Card>
          <div className="flex flex-wrap gap-1 border-b border-slate-100 p-3" role="tablist" aria-label="Capture point">
            {bundle.stages.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={stageId === s.id}
                onClick={() => setStageId(s.id)}
                className={cx('rounded-lg px-3 py-1.5 text-sm font-medium', stageId === s.id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100')}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="p-5">
            <Inspector key={`${stageId}-${JSON.stringify(config)}`} stage={bundle.stages.find((s) => s.id === stageId)!} config={config} />
          </div>
        </Card>
      )}
    </div>
  )
}
