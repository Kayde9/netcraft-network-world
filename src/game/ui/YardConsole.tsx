import { Check, Circle, Play, Plus, RefreshCw, RotateCcw, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BUILD_CHALLENGE_BY_ID } from '../build/challenges'
import { SIMPLIFICATIONS, hostDevices } from '../build/connectivity'
import { prefixToMask } from '../build/ipmath'
import { DEVICE_KINDS, KIND_INFO, MAX_DEVICES, PORT_SPECS, ROUTED_PORTS, deviceWarnings, findDevice, type Device } from '../build/model'
import { BUILD_MISSION_IDS, defaultSpec, evaluateObjective, isBuildChallenge, type BuildMissionId } from '../build/objectives'
import { SLOT_TOOLS, useYard, yardStore, type YardMode } from '../build/yardStore'
import { teleportToLocation } from '../nav/nav'
import { missionState } from '../progress/progression'
import { MISSION_BY_ID } from '../progress/missions'
import { progressStore, useProgress } from '../progress/progressStore'
import { closePanel, gameStore, useGame } from '../store'
import { ChallengeRunner } from './ChallengeRunner'
import { Heading, Shell } from './PanelShell'

type Tab = 'build' | 'configure' | 'test' | 'missions'
const TABS: Array<[Tab, string]> = [
  ['build', 'Build'],
  ['configure', 'Configure'],
  ['test', 'Test'],
  ['missions', 'Missions'],
]

const field = 'w-full border-2 border-black/60 bg-white px-2 py-1 text-xs font-mono'
const selectAll = (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select()
const btn = 'pixel-btn !px-3 !py-2 !text-[10px] disabled:opacity-50'

/** The console for the Network Construction Yard: inventory, device settings, connectivity tests and construction missions. */
export function YardConsole() {
  const [tab, setTab] = useState<Tab>('build')
  const inYard = useGame((s) => s.inYard)
  const notice = useYard((s) => s.notice)
  const warning = useYard((s) => s.warning)
  const persistent = useYard((s) => s.persistent)
  const selected = useYard((s) => s.selected)
  // Inspecting a device with the crosshair jumps straight to its settings.
  useEffect(() => {
    if (selected) setTab((t) => (t === 'build' ? 'configure' : t))
    // only when the console opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <Shell title="Network Construction Yard" accent="#d97706" onClose={closePanel} wide>
      {!inYard && (
        <div className="mb-3 border-[3px] border-black/70 bg-amber-100 p-2 text-xs font-semibold">
          You are outside the yard, so you can read and test the design but not change it.{' '}
          <button type="button" className="underline" onClick={() => (teleportToLocation('construction-yard'), closePanel())}>
            Teleport to the yard
          </button>
        </div>
      )}
      {warning && <p className="mb-2 border-2 border-black/60 bg-amber-100 p-2 text-xs">{warning}</p>}
      {!persistent && <p className="mb-2 text-xs text-slate-600">Browser storage is unavailable, so this design will not be saved.</p>}
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`font-pixel border-[3px] border-black/70 px-3 py-1.5 text-[10px] ${tab === id ? 'bg-amber-500 text-white' : 'bg-white/80'}`}>
            {label}
          </button>
        ))}
      </div>
      {notice && (
        <p key={notice.id} className={`mb-3 border-2 border-black/70 px-2 py-1 text-xs font-bold ${notice.tone === 'ok' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`} aria-live="polite">
          {notice.text}
        </p>
      )}
      {tab === 'build' && <BuildTab />}
      {tab === 'configure' && <ConfigureTab />}
      {tab === 'test' && <TestTab />}
      {tab === 'missions' && <MissionsTab />}
    </Shell>
  )
}

/* ------------------------------------------------------------------ build */

function BuildTab() {
  const topo = useYard((s) => s.topo)
  const selected = useYard((s) => s.selected)
  const slot = useGame((s) => s.selectedSlot)
  const editable = useYard((s) => s.editable)
  const canUndo = useYard((s) => s.past.length > 0)
  const [confirm, setConfirm] = useState(false)
  const choose = (tool: string) => gameStore.set({ selectedSlot: SLOT_TOOLS.indexOf(tool as (typeof SLOT_TOOLS)[number]) })
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <Heading>Inventory (hotbar 1 to 7)</Heading>
        <ul className="grid grid-cols-2 gap-1.5">
          {DEVICE_KINDS.map((k) => (
            <li key={k}>
              <button type="button" onClick={() => choose(k)} className={`w-full border-[3px] border-black/70 p-2 text-left text-xs ${SLOT_TOOLS[slot] === k ? 'bg-amber-200' : 'bg-white/80'}`}>
                <b>{KIND_INFO[k].label}</b>
                <span className="block text-[10px] text-slate-600">{KIND_INFO[k].blurb}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => choose('cable')} className={`w-full border-[3px] border-black/70 p-2 text-left text-xs ${SLOT_TOOLS[slot] === 'cable' ? 'bg-amber-200' : 'bg-white/80'}`}>
              <b>Network cable</b>
              <span className="block text-[10px] text-slate-600">Click one port, then another.</span>
            </button>
          </li>
        </ul>
        <p className="mt-2 text-xs text-slate-700">Build inside the fenced grid in the world: aim at a cell, click to place. Cells with boulders are blocked.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={!canUndo || !editable} onClick={() => yardStore.undo()}>
            <Undo2 size={12} className="mr-1 inline" /> Undo
          </button>
          {!confirm ? (
            <button type="button" className={btn} disabled={!editable} onClick={() => setConfirm(true)}>
              <RotateCcw size={12} className="mr-1 inline" /> Reset construction
            </button>
          ) : (
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              Clear everything?
              <button type="button" className={btn} onClick={() => (yardStore.reset(), setConfirm(false))}>
                Yes, reset
              </button>
              <button type="button" className={btn} onClick={() => setConfirm(false)}>
                Keep
              </button>
            </span>
          )}
        </div>
      </div>
      <div>
        <Heading>
          Devices ({topo.devices.length}/{MAX_DEVICES}) · Cables ({topo.cables.length})
        </Heading>
        {topo.devices.length === 0 && <p className="text-xs text-slate-600">Nothing built yet.</p>}
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {topo.devices.map((d) => (
            <li key={d.id} className={`flex items-center justify-between gap-2 border-2 border-black/60 px-2 py-1 text-xs ${selected === d.id ? 'bg-amber-100' : 'bg-white/80'}`}>
              <button type="button" className="text-left" onClick={() => yardStore.select(d.id)}>
                <b>{d.hostname}</b> <span className="text-slate-600">{KIND_INFO[d.kind].label} · cell {d.cx},{d.cz}</span>
              </button>
              <span className="flex gap-1">
                <button type="button" aria-label={`Rotate ${d.hostname}`} disabled={!editable} onClick={() => yardStore.rotate(d.id)}>
                  <RefreshCw size={14} />
                </button>
                <button type="button" aria-label={`Remove ${d.hostname}`} disabled={!editable} onClick={() => yardStore.remove(d.id)}>
                  <Trash2 size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
        {topo.cables.length > 0 && (
          <>
            <Heading>Cables</Heading>
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {topo.cables.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 border-2 border-black/60 bg-white/80 px-2 py-1 text-xs">
                  <span>
                    {findDevice(topo, c.a.device)?.hostname}:{c.a.port} ↔ {findDevice(topo, c.b.device)?.hostname}:{c.b.port}
                  </span>
                  <button type="button" aria-label="Unplug cable" disabled={!editable} onClick={() => yardStore.disconnect(c.id)}>
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- configure */

function ConfigureTab() {
  const topo = useYard((s) => s.topo)
  const selected = useYard((s) => s.selected)
  const d = selected ? findDevice(topo, selected) : undefined
  if (!d) {
    return (
      <div>
        <p className="mb-2 text-sm">Choose a device to configure it.</p>
        <ul className="flex flex-wrap gap-1.5">
          {topo.devices.map((x) => (
            <li key={x.id}>
              <button type="button" className={btn} onClick={() => yardStore.select(x.id)}>
                {x.hostname}
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  // Remount the form when the device or its saved settings change (undo, reset, another device).
  return <ConfigForm key={`${d.id}:${JSON.stringify([d.hostname, d.gateway, d.mac, d.ifaces, d.routes, d.services, d.blockedPorts])}`} d={d} />
}

const routeText = (d: Device) => d.routes.map((r) => ({ dest: r.dest, prefix: String(r.prefix), nextHop: r.nextHop }))

function ConfigForm({ d }: { d: Device }) {
  const topo = useYard((s) => s.topo)
  const editable = useYard((s) => s.editable)
  const [hostname, setHostname] = useState(d.hostname)
  const [gateway, setGateway] = useState(d.gateway)
  const [mac, setMac] = useState(d.mac)
  const [ifaces, setIfaces] = useState(() => Object.fromEntries(Object.entries(d.ifaces).map(([k, v]) => [k, { ip: v.ip, prefix: v.ip || v.prefix ? prefixToMask(v.prefix) : '255.255.255.0', mac: v.mac }])))
  const [routes, setRoutes] = useState(routeText(d))
  const [services, setServices] = useState(d.services.map((s) => `${s.transport} ${s.port}`).join(', '))
  const [blocked, setBlocked] = useState(d.blockedPorts.join(', '))
  const [errors, setErrors] = useState<string[]>([])
  const info = KIND_INFO[d.kind]
  const routed = !!ROUTED_PORTS[d.kind]
  const warnings = deviceWarnings(topo, d)

  const save = () => {
    const patch = {
      hostname,
      ...(info.host ? { gateway, services } : {}),
      ...(!routed ? { mac } : {}),
      ...(routed ? { ifaces } : {}),
      ...(d.kind === 'router' ? { routes } : {}),
      ...(d.kind === 'firewall' ? { blockedPorts: blocked } : {}),
    }
    const r = yardStore.configure(d.id, patch)
    setErrors(r.ok ? [] : r.errors)
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <p className="text-sm">
        <b>{d.hostname}</b> · {info.label} · cell {d.cx},{d.cz} · ports: {PORT_SPECS[d.kind].map((p) => p.id).join(', ')}
      </p>
      {!editable && <p className="text-xs font-semibold text-red-800">Walk into the yard to change settings.</p>}
      <label className="block text-xs font-bold">
        Hostname
        <input className={field} onFocus={selectAll} value={hostname} onChange={(e) => setHostname(e.target.value)} />
      </label>
      {!routed && (
        <label className="block text-xs font-bold">
          MAC address
          <input className={field} onFocus={selectAll} value={mac} onChange={(e) => setMac(e.target.value)} />
        </label>
      )}
      {routed &&
        Object.keys(ifaces).map((port) => (
          <fieldset key={port} className="border-2 border-black/50 p-2">
            <legend className="px-1 text-[10px] font-bold uppercase">Interface {port}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs font-bold">
                IP address
                <input className={field} onFocus={selectAll} value={ifaces[port].ip} placeholder="10.0.0.1" onChange={(e) => setIfaces({ ...ifaces, [port]: { ...ifaces[port], ip: e.target.value } })} />
              </label>
              <label className="text-xs font-bold">
                Subnet mask
                <input className={field} onFocus={selectAll} value={ifaces[port].prefix} placeholder="255.255.255.0" onChange={(e) => setIfaces({ ...ifaces, [port]: { ...ifaces[port], prefix: e.target.value } })} />
              </label>
              <label className="text-xs font-bold">
                MAC
                <input className={field} onFocus={selectAll} value={ifaces[port].mac} onChange={(e) => setIfaces({ ...ifaces, [port]: { ...ifaces[port], mac: e.target.value } })} />
              </label>
            </div>
          </fieldset>
        ))}
      {info.host && (
        <>
          <label className="block text-xs font-bold">
            Default gateway (the router for other subnets; leave empty if none)
            <input className={field} onFocus={selectAll} value={gateway} onChange={(e) => setGateway(e.target.value)} />
          </label>
          <label className="block text-xs font-bold">
            Open ports (for example TCP 80, UDP 53)
            <input className={field} onFocus={selectAll} value={services} onChange={(e) => setServices(e.target.value)} />
          </label>
        </>
      )}
      {d.kind === 'router' && (
        <div>
          <p className="text-xs font-bold">Static routes (directly connected networks are added automatically)</p>
          {routes.map((r, i) => (
            <div key={i} className="mt-1 flex gap-1.5">
              <input aria-label="Destination network" className={field} onFocus={selectAll} placeholder="10.0.2.0" value={r.dest} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, dest: e.target.value } : x)))} />
              <input aria-label="Mask" className={field} onFocus={selectAll} placeholder="255.255.255.0" value={r.prefix} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, prefix: e.target.value } : x)))} />
              <input aria-label="Next hop" className={field} onFocus={selectAll} placeholder="next hop" value={r.nextHop} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, nextHop: e.target.value } : x)))} />
              <button type="button" aria-label="Remove route" onClick={() => setRoutes(routes.filter((_, j) => j !== i))}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button type="button" className={`${btn} mt-1.5`} onClick={() => setRoutes([...routes, { dest: '', prefix: '255.255.255.0', nextHop: '' }])}>
            <Plus size={12} className="mr-1 inline" /> Add route
          </button>
        </div>
      )}
      {d.kind === 'firewall' && (
        <label className="block text-xs font-bold">
          Blocked destination ports (for example 80, 443)
          <input className={field} onFocus={selectAll} value={blocked} onChange={(e) => setBlocked(e.target.value)} />
        </label>
      )}
      {errors.length > 0 && (
        <ul className="border-2 border-red-700 bg-red-50 p-2 text-xs text-red-900" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="border-2 border-amber-600 bg-amber-50 p-2 text-xs text-amber-900">
          {warnings.map((w) => (
            <li key={w}>Warning: {w}</li>
          ))}
        </ul>
      )}
      <button type="submit" className={btn} disabled={!editable}>
        Save settings
      </button>
    </form>
  )
}

/* ------------------------------------------------------------------- test */

function TestTab() {
  const topo = useYard((s) => s.topo)
  const run = useYard((s) => s.test)
  const hosts = hostDevices(topo)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  // Empty until the player changes them: then they follow the first open service of the destination.
  const [transportPick, setTransport] = useState<'TCP' | 'UDP' | null>(null)
  const [portPick, setPort] = useState<string | null>(null)
  const [message, setMessage] = useState('Hello from NetCraft')
  const src = hosts.find((h) => h.id === from) ?? hosts[0]
  const dst = hosts.find((h) => h.id === to) ?? hosts.find((h) => h.id !== src?.id)
  const auto = src && dst ? defaultSpec(src, dst) : null
  const transport = transportPick ?? auto?.transport ?? 'TCP'
  const port = portPick ?? String(auto?.port ?? 80)
  if (hosts.length < 2) return <p className="text-sm">Build at least two computers or servers to run a test message.</p>
  const go = () => {
    if (!src || !dst) return
    const base = defaultSpec(src, dst)
    yardStore.runTest({ ...base, transport, port: Number(port) || base.port, message })
  }
  const r = run?.result
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-5">
        <label className="text-xs font-bold">
          From
          <select className={field} value={src?.id} onChange={(e) => (setFrom(e.target.value), setTransport(null), setPort(null))}>
            {hosts.map((h) => (
              <option key={h.id} value={h.id}>
                {h.hostname}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold">
          To
          <select className={field} value={dst?.id} onChange={(e) => (setTo(e.target.value), setTransport(null), setPort(null))}>
            {hosts.filter((h) => h.id !== src?.id).map((h) => (
              <option key={h.id} value={h.id}>
                {h.hostname}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold">
          Transport
          <select className={field} value={transport} onChange={(e) => setTransport(e.target.value as 'TCP' | 'UDP')}>
            <option>TCP</option>
            <option>UDP</option>
          </select>
        </label>
        <label className="text-xs font-bold">
          Port
          <input className={field} onFocus={selectAll} value={port} onChange={(e) => setPort(e.target.value)} inputMode="numeric" />
        </label>
        <label className="text-xs font-bold">
          Message
          <input className={field} onFocus={selectAll} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={60} />
        </label>
      </div>
      <button type="button" className={btn} onClick={go}>
        <Play size={12} className="mr-1 inline" /> Send test message
      </button>
      {r && (
        <div className="space-y-2">
          <p className={`border-[3px] border-black/70 p-2 text-sm font-bold ${r.delivered ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`} role="status">
            {r.summary}
          </p>
          <ol className="space-y-1">
            {r.hops.map((h) => (
              <li key={h.index} className={`border-2 border-black/50 p-1.5 text-xs ${h.status === 'fail' ? 'bg-red-50' : 'bg-white/80'}`}>
                <b>
                  {h.index + 1}. {h.deviceName}
                </b>{' '}
                <span className="text-slate-600">Layer {h.layer} · {KIND_INFO[h.kind].label}</span>
                <br />
                {h.action} <span className="text-slate-600">{h.detail}</span>
              </li>
            ))}
          </ol>
          {r.failure && (
            <div className="border-[3px] border-red-700 bg-red-50 p-2 text-xs">
              <p className="font-bold">
                {r.failure.title} at {findDevice(topo, r.failure.deviceId)?.hostname ?? 'a device'}
              </p>
              <p>{r.failure.explanation}</p>
              <ul className="mt-1 list-disc pl-4">
                {r.failure.fixes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )}
          {r.segments.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-bold">Frames on the wire ({r.segments.length})</summary>
              <ul className="mt-1 space-y-1 font-mono">
                {r.segments.map((s, i) => (
                  <li key={i}>
                    {findDevice(topo, s.fromId)?.hostname} → {findDevice(topo, s.toId)?.hostname}: {s.srcMac} → {s.dstMac}, {s.srcIp} → {s.dstIp}, TTL {s.ttl}, {s.bytes.length} bytes, checksum {s.fcsOk ? 'ok' : 'bad'}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button type="button" className={btn} onClick={() => yardStore.replay()}>
            Replay in the yard
          </button>
        </div>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer font-bold">Simplified: what this test does not simulate</summary>
        <ul className="mt-1 list-disc pl-4">
          {SIMPLIFICATIONS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}

/* --------------------------------------------------------------- missions */

function MissionsTab() {
  const mode = useYard((s) => s.mode)
  const objective = useYard((s) => s.objective)
  const topo = useYard((s) => s.topo)
  const evidence = useYard((s) => s.evidence)
  const progress = useProgress((p) => p.state)
  const [running, setRunning] = useState<BuildMissionId | null>(null)
  const start = (id: BuildMissionId) => {
    yardStore.setObjective(id)
    yardStore.setMode((isBuildChallenge(id) ? id : 'sandbox') as YardMode)
  }
  if (running) {
    const m = MISSION_BY_ID[running]
    return (
      <ChallengeRunner
        key={running}
        title={m.title}
        challenge={m.challenge}
        onPass={(answers) => progressStore.completeMission(running, answers, m.title, yardStore.get().evidence[running])}
        describeUnlock={(r) => (r.unlockedMissions.length ? `New missions available: ${r.unlockedMissions.map((x) => MISSION_BY_ID[x].title).join(', ')}.` : null)}
        onExit={() => setRunning(null)}
        exitLabel="Back to construction missions"
      />
    )
  }
  return (
    <div className="space-y-3">
      <p className="text-xs">
        Design: <b>{mode === 'sandbox' ? 'your own network' : BUILD_CHALLENGE_BY_ID[mode].title}</b>
        {mode !== 'sandbox' && (
          <button type="button" className="ml-2 underline" onClick={() => yardStore.setMode('sandbox')}>
            Back to my design
          </button>
        )}
      </p>
      <ul className="space-y-2">
        {BUILD_MISSION_IDS.map((id) => {
          const m = MISSION_BY_ID[id]
          const st = missionState(progress, m)
          const status = evaluateObjective(id, topo)
          const proved = !!evidence[id]
          const live = objective === id
          return (
            <li key={id} className={`border-[3px] border-black/70 p-2 ${st === 'completed' ? 'bg-emerald-100' : st === 'locked' ? 'bg-slate-300/70' : 'bg-white/80'}`}>
              <p className="text-sm font-bold">
                {m.title} <span className="text-xs font-normal">+{m.xp} XP · {st}</span>
              </p>
              <p className="text-xs">{m.objective}</p>
              {live && st !== 'locked' && (
                <ul className="mt-1">
                  {status.checks.map((c) => (
                    <li key={c.label} className="flex items-center gap-1.5 text-xs">
                      {c.done ? <Check size={12} className="text-emerald-600" aria-label="Done" /> : <Circle size={12} className="text-slate-400" aria-label="Not done" />}
                      {c.label}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-1.5 flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={st === 'locked'} onClick={() => start(id)}>
                  {live ? 'Selected' : st === 'completed' ? 'Practice' : 'Start in the yard'}
                </button>
                {st === 'available' && live && (
                  <button type="button" className={btn} disabled={!proved} onClick={() => setRunning(id)} title={proved ? '' : 'Build it and deliver a test message first'}>
                    {proved ? 'Answer the questions to finish' : 'Deliver a test message to finish'}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
