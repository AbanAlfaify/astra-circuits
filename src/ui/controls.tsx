import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Check, ChevronDown, Minus, Plus, X } from 'lucide-react'
import { format, parseNumber, precise, prefix, prefixes, scalable } from '../units'
import type { Field } from '../types'

export function Button({
  children,
  title,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button title={title} aria-label={title} type="button" className={'btn ' + className} {...rest}>
      {children}
    </button>
  )
}
export function Icon({ children, title, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button title={title} className={'icon ' + className} {...rest}>
      {children}
    </Button>
  )
}

type Option<T extends string> = { label: ReactNode; value: T; title?: string }
export function Segments<T extends string>({
  options,
  value,
  onChange,
  name,
  className = '',
}: {
  options: Option<T>[]
  value: T
  onChange: (v: T) => void
  name: string
  className?: string
}) {
  return (
    <div className={'segments ' + className} role="group" aria-label={name}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={o.value === value}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

type NumberProps = {
  label: string
  unit: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
  stepper?: boolean
}
export function NumberField({ label, unit, value, min, max, onChange, stepper = false }: NumberProps) {
  const [factor, setFactor] = useState(() => prefix(value, unit).n)
  const [draft, setDraft] = useState<string>()
  const [error, setError] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const previous = useRef(value)
  const id = useId()
  const options = prefixes.filter((p) =>
    scalable(unit)
      ? (p.n <= Math.max(Math.abs(min), Math.abs(max)) && (min <= 0 ? p.n >= 1e-6 : p.n * 1000 > min)) ||
        p.n === factor
      : p.n === 1,
  )
  const numeric = precise(value / factor, 12)
  useEffect(() => {
    if (previous.current !== value) {
      setDraft(undefined)
      setFactor(prefix(value, unit).n)
      setError('')
    }
    previous.current = value
  }, [value, unit])
  function commit(n: number) {
    if (!Number.isFinite(n) || n < min || n > max) {
      setError('Enter a value from ' + format(min, unit) + ' to ' + format(max, unit) + '.')
      return false
    }
    previous.current = n
    setError('')
    setDraft(undefined)
    if (n !== value) onChange(n)
    return true
  }
  const finish = () => {
    if (draft === undefined) return
    if (commit(parseNumber(draft, unit, factor)) && /[a-zA-ZΩµμ]/.test(draft)) {
      setFactor(prefix(previous.current, unit).n)
    }
  }
  const step = (direction: number) => {
    const n = Number(numeric)
    const increment = n ? 10 ** (Math.floor(Math.log10(Math.abs(n))) - 1) : 1
    commit(Math.min(max, Math.max(min, +((n + increment * direction) * factor).toPrecision(12))))
  }
  return (
    <div className="num-field">
      <label htmlFor={id}>{label}</label>
      <div className={'number-control' + (error ? ' invalid' : '')}>
        {stepper && (
          <Icon title={'Decrease ' + label} disabled={value <= min} onClick={() => step(-1)}>
            <Minus />
          </Icon>
        )}
        <input
          ref={ref}
          type="text"
          autoComplete="off"
          id={id}
          inputMode={min < 0 ? 'text' : 'decimal'}
          spellCheck={false}
          value={draft ?? numeric}
          aria-invalid={!!error}
          onChange={(e) => {
            setDraft(e.target.value)
            setError('')
          }}
          onBlur={finish}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') ref.current?.blur()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft(undefined)
              setError('')
              ref.current?.select()
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              step(e.key === 'ArrowUp' ? 1 : -1)
            }
          }}
        />
        {options.length > 1 ? (
          <div className="unit-picker">
            <select
              aria-label={label + ' unit'}
              value={factor}
              onChange={(e) => {
                const n = +e.target.value
                if (commit(parseNumber(draft ?? numeric, unit, n))) setFactor(n)
              }}
            >
              {options.map((p) => (
                <option key={p.n} value={p.n}>
                  {p.name}
                  {unit}
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </div>
        ) : (
          unit && <span className="fixed-unit">{unit}</span>
        )}
        {stepper && (
          <Icon title={'Increase ' + label} disabled={value >= max} onClick={() => step(1)}>
            <Plus />
          </Icon>
        )}
      </div>
      {error && (
        <div className="error-text" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

export function Slider({
  min = 0,
  max = 100,
  step = 1,
  value,
  label,
  onChange,
}: {
  min?: number
  max?: number
  step?: number
  value: number
  label: string
  onChange: (n: number) => void
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      style={{ backgroundSize: ((value - min) / (max - min)) * 100 + '% 100%' }}
      onChange={(e) => onChange(e.target.valueAsNumber)}
    />
  )
}
export function Parameter({
  field: f,
  value,
  onChange,
}: {
  field: Field
  value: number
  onChange: (n: number) => void
}) {
  const control = f.choices ? (
    <div className="pick-field">
      <span>{f.label}</span>
      {f.key === 'color' ? (
        <div className="color-picks">
          {f.choices.map((o, i) => (
            <Button
              title={o.label}
              key={o.value}
              aria-pressed={value === o.value}
              style={{ backgroundColor: ledColors[i] }}
              onClick={() => onChange(o.value)}
            >
              {value === o.value && <Check size={15} />}
            </Button>
          ))}
        </div>
      ) : (
        <Segments
          name={f.label}
          value={String(value)}
          options={f.choices.map((o) => ({ value: String(o.value), label: o.label }))}
          onChange={(v) => onChange(+v)}
        />
      )}
    </div>
  ) : (
    <NumberField
      label={f.label}
      min={f.min}
      max={f.max}
      unit={f.unit}
      value={value}
      onChange={onChange}
      stepper
    />
  )
  const adjustable = f.step || f.key === 'temperature' || f.key === 'lux'
  return (
    <div className="parameter">
      {control}
      {adjustable && (
        <Slider
          min={f.min}
          max={f.max}
          step={f.step ?? 1}
          value={value}
          label={f.label + ' slider'}
          onChange={onChange}
        />
      )}
      {f.tip && <p className="hint">{f.tip}</p>}
    </div>
  )
}
export const ledColors = ['#ef4345', '#12b477', '#2c80e6', '#f4a425', '#f7faf9']

export function Modal({
  children,
  title,
  close,
  wide = false,
}: {
  children: ReactNode
  title: string
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2 id={id}>{title}</h2>
          <Icon title="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        <div className="dialog-body">{children}</div>
      </div>
    </dialog>
  )
}
