import { AlertCircle, AlertTriangle } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import type { AppProtocol, ConfigField, SimulationConfig, TransportProtocol, ValidationIssue } from '../simulation/types'
import { DEFAULT_CONFIG, DEFAULT_PORT } from '../simulation/validation'
import { Button, cx } from './ui/ui'

interface Props {
  config: SimulationConfig
  issues: ValidationIssue[]
  disabled: boolean
  onChange: (c: SimulationConfig) => void
}

const DNS_EXAMPLE = 'example.com'

function Field({ label, issues, children, htmlFor, className }: { label: string; issues: ValidationIssue[]; children: ReactNode; htmlFor: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      {children}
      {issues.map((i, k) => (
        <p key={k} id={`${htmlFor}-msg-${k}`} className={cx('mt-1 flex gap-1.5 text-xs leading-snug', i.severity === 'error' ? 'text-red-600' : 'text-amber-700')}>
          {i.severity === 'error' ? <AlertCircle size={13} className="mt-px shrink-0" aria-hidden /> : <AlertTriangle size={13} className="mt-px shrink-0" aria-hidden />}
          <span>{i.message}</span>
        </p>
      ))}
    </div>
  )
}

function Segmented<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: T[]; onChange: (v: T) => void; disabled: boolean; label: string }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          disabled={disabled}
          onClick={() => onChange(o)}
          className={cx(
            'rounded-md px-4 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed',
            value === o ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

export function ConfigForm({ config, issues, disabled, onChange }: Props) {
  const uid = useId()
  const set = <K extends ConfigField>(k: K, v: SimulationConfig[K]) => onChange({ ...config, [k]: v })
  const forField = (f: ConfigField) => issues.filter((i) => i.field === f)
  const invalid = (f: ConfigField) => forField(f).some((i) => i.severity === 'error')

  const input = (f: ConfigField, extra?: { inputMode?: 'numeric'; placeholder?: string; maxLength?: number }) => {
    const id = `${uid}-${f}`
    return (
      <input
        id={id}
        value={config[f] as string}
        onChange={(e) => set(f, e.target.value as never)}
        disabled={disabled}
        aria-invalid={invalid(f)}
        aria-describedby={forField(f).map((_, k) => `${id}-msg-${k}`).join(' ') || undefined}
        autoComplete="off"
        spellCheck={false}
        {...extra}
        className={cx(
          'w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500',
          invalid(f) ? 'border-red-400 focus:border-red-500 focus:outline-red-500' : 'border-slate-300 focus:border-indigo-500 focus:outline-indigo-500',
        )}
      />
    )
  }

  const setProtocol = (p: AppProtocol) => {
    if (p === config.appProtocol) return
    const next: SimulationConfig = { ...config, appProtocol: p }
    next.transport = p === 'HTTP' ? 'TCP' : 'UDP'
    if (config.dstPort === String(DEFAULT_PORT[config.appProtocol])) next.dstPort = String(DEFAULT_PORT[p])
    if (p === 'DNS' && config.message === DEFAULT_CONFIG.message) next.message = DNS_EXAMPLE
    if (p === 'HTTP' && config.message === DNS_EXAMPLE) next.message = DEFAULT_CONFIG.message
    onChange(next)
  }

  const isDns = config.appProtocol === 'DNS'
  const id = (f: string) => `${uid}-${f}`

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500">Presets</span>
        <Button size="sm" disabled={disabled} onClick={() => onChange(DEFAULT_CONFIG)}>
          HTTP over TCP
        </Button>
        <Button size="sm" disabled={disabled} onClick={() => onChange({ ...DEFAULT_CONFIG, appProtocol: 'DNS', transport: 'UDP', dstPort: '53', srcPort: '53124', message: DNS_EXAMPLE })}>
          DNS over UDP
        </Button>
        {disabled && <span className="text-xs text-slate-400">Reset the simulation to edit the configuration.</span>}
      </div>

      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Sender name" htmlFor={id('senderName')} issues={forField('senderName')}>
          {input('senderName', { maxLength: 40 })}
        </Field>
        <Field label="Receiver name" htmlFor={id('receiverName')} issues={forField('receiverName')}>
          {input('receiverName', { maxLength: 40 })}
        </Field>
        <Field label="Application protocol" htmlFor={id('appProtocol')} issues={[]}>
          <Segmented<AppProtocol> label="Application protocol" value={config.appProtocol} options={['HTTP', 'DNS']} onChange={setProtocol} disabled={disabled} />
        </Field>
        <Field label="Transport protocol" htmlFor={id('transport')} issues={forField('transport')}>
          <Segmented<TransportProtocol> label="Transport protocol" value={config.transport} options={['TCP', 'UDP']} onChange={(v) => set('transport', v)} disabled={disabled} />
        </Field>

        <Field className="sm:col-span-2 lg:col-span-4" label={isDns ? 'Domain name to resolve (DNS query)' : 'Message (HTTP request body)'} htmlFor={id('message')} issues={forField('message')}>
          {input('message', { placeholder: isDns ? 'example.com' : 'Type a message to send' })}
        </Field>

        <Field label="Source IP" htmlFor={id('srcIp')} issues={forField('srcIp')}>
          {input('srcIp', { placeholder: '192.168.1.10' })}
        </Field>
        <Field label="Destination IP" htmlFor={id('dstIp')} issues={forField('dstIp')}>
          {input('dstIp', { placeholder: '10.0.0.5' })}
        </Field>
        <Field label="Source port" htmlFor={id('srcPort')} issues={forField('srcPort')}>
          {input('srcPort', { inputMode: 'numeric', placeholder: '49152' })}
        </Field>
        <Field label="Destination port" htmlFor={id('dstPort')} issues={forField('dstPort')}>
          {input('dstPort', { inputMode: 'numeric', placeholder: String(DEFAULT_PORT[config.appProtocol]) })}
        </Field>
      </div>
    </div>
  )
}
