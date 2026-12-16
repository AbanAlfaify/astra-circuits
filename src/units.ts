import { catalog } from './catalog'
import type { Part } from './types'

export const prefixes = [
  { name: 'f', n: 1e-15 },
  { name: 'p', n: 1e-12 },
  { name: 'n', n: 1e-9 },
  { name: 'µ', n: 1e-6 },
  { name: 'm', n: 1e-3 },
  { name: '', n: 1 },
  { name: 'k', n: 1e3 },
  { name: 'M', n: 1e6 },
  { name: 'G', n: 1e9 },
  { name: 'T', n: 1e12 },
]
export const scalable = (unit: string) => ['V', 'A', 'Ω', 'F', 'H', 'Hz', 's', 'W', 'lx'].includes(unit)
export function prefix(value: number, unit: string) {
  if (!value || !scalable(unit)) return prefixes[5]
  return [...prefixes].reverse().find((p) => p.n <= Math.abs(value) * (1 + 1e-12)) ?? prefixes[0]
}
export const precise = (n: number, digits = 4) => String(Number(n.toPrecision(digits)))
export function format(value: number, unit: string, digits = 4) {
  if (!Number.isFinite(value)) return '—'
  const rounded = +value.toPrecision(digits)
  const p = prefix(rounded, unit),
    u = p.name + unit
  return precise(rounded / p.n, digits) + (u && !['°', '%', '×'].includes(unit) ? ' ' : '') + u
}
export function partValue(p: Part) {
  const v = p.values,
    def = catalog[p.kind]
  const f = def.fields[0]
  switch (p.kind) {
    case 'sine':
    case 'triangle':
    case 'pulse':
      return format(v.frequency, 'Hz')
    case 'am':
      return format(v.carrier, 'Hz')
    case 'timer':
      return '555'
    case 'lm386':
      return 'LM386'
    case 'led':
      return 'LED'
    case 'diode':
      return '1N4148'
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
      return p.kind.toUpperCase()
    case 'pot':
      return format(v.resistance, 'Ω') + ' · ' + precise(v.position, 3) + '%'
    case 'thermistor':
      return format(v.temperature, '°C')
    case 'opamp':
    case 'comparator':
    case 'junction':
    case 'ground':
    case 'probe':
    case 'ammeter':
    case 'relay':
      return ''
    default:
      if (def.category === 'Logic' || !f) return ''
      return f.choices?.find((c) => c.value === v[f.key])?.label ?? format(v[f.key], f.unit)
  }
}

// A suffix can override the unit selector, including pasted values like 4.7k or 100 nF.
export function parseNumber(raw: string, unit: string, factor = 1) {
  let s = raw.trim().replace(/\s/g, '').replace('μ', 'µ').replace('−', '-').replace(',', '.')
  const hasUnit = unit && s.toLowerCase().endsWith(unit.toLowerCase())
  if (hasUnit) s = s.slice(0, -unit.length)
  const match = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([a-zA-Zµ]*)$/)
  if (!match) return NaN
  const suffix = match[2].replace(/^u$/, 'µ').replace(/^meg$/i, 'M').replace(/^K$/, 'k')
  if (suffix && !scalable(unit)) return NaN
  const multiplier = suffix ? prefixes.find((p) => p.name === suffix)?.n : hasUnit ? 1 : factor
  return +(+match[1] * (multiplier ?? NaN)).toPrecision(13)
}
