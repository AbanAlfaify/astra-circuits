import { catalog } from './catalog'
import type { SimResult, Design, Channel, Part } from './types'
import { channelName } from './editor'
import { format } from './units'

export const colors = ['#60e7c4', '#ffb367', '#89baff', '#ed98d6']
export const accents = ['#007f6e', '#c65a06', '#2264cf', '#9d358a']

export function nearest(axis: Float64Array, x: number) {
  let lo = 0,
    hi = axis.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (axis[mid] < x) lo = mid + 1
    else hi = mid
  }
  return lo && x - axis[lo - 1] < axis[lo] - x ? lo - 1 : lo
}
export function interpolate(axis: Float64Array, v: Float64Array, x: number) {
  let i = nearest(axis, x)
  if (axis[i] > x) i--
  if (i < 0) return v[0]
  if (i === axis.length - 1) return v[i]
  return v[i] + ((v[i + 1] - v[i]) * (x - axis[i])) / (axis[i + 1] - axis[i])
}
export function fractionToValue(r: SimResult, f: number) {
  if (r.mode === 'op') return 0
  const l = r.axis[0],
    h = r.axis[r.axis.length - 1]
  return r.mode === 'ac' ? l * (h / l) ** f : l + (h - l) * f
}
export function valueToFraction(r: SimResult, v: number) {
  if (r.mode === 'op') return 0
  const l = r.axis[0],
    h = r.axis[r.axis.length - 1]
  return r.mode === 'ac' ? Math.log(v / l) / Math.log(h / l) : (v - l) / (h - l)
}

export function signal(r: SimResult, c: Channel, imag = false) {
  if (c.current) return (imag ? r.imaginaryCurrents! : r.currents)[c.positive.split(':')[0]]
  const source = imag ? r.imaginaryVoltages! : r.voltages
  const v = source[c.positive]
  if (!c.negative) return v
  const n = source[c.negative]
  return v.map((x, i) => x - n[i])
}

export function summarize(axis: Float64Array, v: Float64Array) {
  let min = Infinity,
    max = -Infinity,
    sum = 0,
    sq = 0,
    lateMin = Infinity,
    lateMax = -Infinity
  const halfway = (axis[0] + axis.at(-1)!) / 2
  for (let i = 0; i < v.length; i++) {
    if (axis[i] >= halfway) {
      lateMin = Math.min(lateMin, v[i])
      lateMax = Math.max(lateMax, v[i])
    }
    min = Math.min(min, v[i])
    max = Math.max(max, v[i])
    if (i > 0) {
      const dt = axis[i] - axis[i - 1],
        a = v[i - 1],
        b = v[i]
      sum += (dt * (a + b)) / 2
      sq += (dt * (a * a + a * b + b * b)) / 3
    }
  }
  const t = axis.at(-1)! - axis[0]
  const mean = t ? sum / t : v[0],
    rms = t ? Math.sqrt(sq / t) : Math.abs(v[0])
  // A timing capacitor starts at zero but then oscillates well above zero.
  // Use the later voltage range for crossings only, keeping the full record
  // for extrema and integrals. Discard the first interval to exclude startup.
  const span = lateMax - lateMin
  const mid = lateMin + span * 0.5
  if (span <= Math.max(1e-10, (max - min) * 0.01)) return { min, max, mean, rms, freq: 0 }
  let rise = -1,
    armed = false,
    cycles = 0,
    interval = 0,
    initialPeriod = 0
  for (let i = 1; i < v.length; i++) {
    if (v[i - 1] < mid - span * 0.12) armed = true
    if (armed && v[i] >= mid && v[i - 1] < mid) {
      const x = axis[i - 1] + ((mid - v[i - 1]) / (v[i] - v[i - 1])) * (axis[i] - axis[i - 1])
      if (rise >= 0) {
        if (!cycles) initialPeriod = x - rise
        cycles++
        interval += x - rise
      }
      rise = x
      armed = false
    }
  }
  return { min, max, mean, rms, freq: cycles > 1 ? (cycles - 1) / (interval - initialPeriod) : 0 }
}
export type Trace = ReturnType<typeof trace>
export function trace(r: SimResult, c: Channel, phase = false) {
  const real = signal(r, c)
  const imag = r.mode === 'ac' ? signal(r, c, true) : undefined
  const unit = c.current ? 'A' : 'V'
  const data = imag
    ? real.map((x, i) =>
        phase
          ? (Math.atan2(imag[i], x) * 180) / Math.PI
          : 20 * Math.log10(Math.max(1e-12, Math.hypot(x, imag[i]))),
      )
    : real
  const label = imag ? (phase ? '°' : 'dB' + unit) : unit
  return { data, real, imag, unit: label, ...summarize(r.axis, data) }
}

// A logic input and output have an implicit supply and ground, even on
// two-pin symbols. Only a true two-terminal branch has power Vab * Ia.
export function isBranch(p: Part) {
  const def = catalog[p.kind]
  return def.pins.length === 2 && def.category !== 'Logic'
}
export function partReading(p: Part, r: SimResult, i: number) {
  const id = p.id,
    a = id + ':0',
    b = id + ':1'
  const ac = r.mode === 'ac'
  const va = r.voltages[a][i],
    vb = r.voltages[b]?.[i] ?? 0
  const ia = r.imaginaryVoltages?.[a]?.[i] ?? 0,
    ib = r.imaginaryVoltages?.[b]?.[i] ?? 0
  const v = ac ? Math.hypot(va - vb, ia - ib) : va - vb
  const current = r.currents[id]?.[i]
  const amp =
    current === undefined ? undefined : ac ? Math.hypot(current, r.imaginaryCurrents![id][i]) : current
  const power = amp === undefined || ac || !isBranch(p) ? undefined : v * amp
  return { v, amp, power }
}

export function levelsFor(d: Design, r: SimResult | undefined, i: number) {
  const out: Record<string, number> = {}
  if (r && r.mode !== 'ac')
    for (const p of d.parts) {
      const current = r.currents[p.id]?.[i]
      if (current === undefined) continue
      if (p.kind === 'led') out[p.id] = Math.min(1, Math.sqrt(Math.max(0, current) / 0.009))
      if (p.kind === 'lamp')
        out[p.id] = Math.min(1, Math.sqrt(Math.abs(partReading(p, r, i).power ?? 0) / p.values.power))
      if (p.kind === 'speaker') out[p.id] = Math.min(1, Math.abs(current) * 20)
    }
  return out
}

// Integrate the piecewise-linear solution across each audio bin. ngspice time
// increments are nonuniform. Index-based playback would distort frequencies.
export function renderAudio(
  axis: Float64Array,
  values: Float64Array,
  unit: 'A' | 'V',
  rate = 48000,
  skip = 0,
) {
  const t0 = axis[0] + skip,
    t1 = axis.at(-1)!
  const length = Math.min(Math.floor((t1 - t0) * rate + 0.00001), rate * 8)
  if (length < 8) throw Error('Use a time window of at least 0.2 ms to listen.')
  const y = new Float32Array(length)
  let i = 0,
    total = 0
  for (let n = 0; n < length; n++) {
    let x = t0 + n / rate
    const end = t0 + (n + 1) / rate
    let area = 0
    while (x < end && i < axis.length - 1) {
      if (axis[i + 1] <= x) {
        i++
        continue
      }
      const stop = Math.min(end, axis[i + 1])
      const slope = (values[i + 1] - values[i]) / (axis[i + 1] - axis[i])
      area += (stop - x) * (values[i] + slope * ((stop + x) * 0.5 - axis[i]))
      x = stop
    }
    y[n] = area * rate
    total += y[n]
  }
  let peak = 0
  const mean = total / length
  for (const v of y) peak = Math.max(peak, Math.abs(v - mean))
  // Preserve amplitude comparisons at low levels, with a ceiling to avoid clipping.
  const gain = 0.5 / Math.max(unit === 'A' ? 0.05 : 1, peak)
  for (let j = 0; j < y.length; j++) y[j] = (y[j] - mean) * gain
  return y
}

const quoted = (s: string) => '"' + s.replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""') + '"'
export function csv(d: Design, r: SimResult) {
  const ac = r.mode === 'ac'
  const series = d.channels.map((c) => ({
    name: channelName(d, c),
    unit: c.current ? 'A' : 'V',
    real: signal(r, c),
    im: ac ? signal(r, c, true) : undefined,
  }))
  const columns = [ac ? 'Frequency (Hz)' : r.mode === 'op' ? 'Operating point' : 'Time (s)']
  for (const { name, unit } of series) {
    if (ac) columns.push(name + ' amplitude (' + unit + ')', name + ' phase (deg)')
    else columns.push(name + ' (' + unit + ')')
  }
  const lines = [columns.map(quoted).join(',')]
  for (let i = 0; i < r.axis.length; i++) {
    const row = [r.axis[i]]
    for (const { real, im } of series) {
      if (im) row.push(Math.hypot(real[i], im[i]), (Math.atan2(im[i], real[i]) * 180) / Math.PI)
      else row.push(real[i])
    }
    lines.push(row.join(','))
  }
  return lines.join('\r\n')
}
export function describeAxis(r: SimResult, i: number) {
  return r.mode === 'op' ? 'DC' : format(r.axis[i], r.mode === 'ac' ? 'Hz' : 's')
}

// A fixed-length loop containing a fractional number of cycles transposes a
// tone. Preserve the pitch by selecting whole cycles of a single source and
// compensating for rounding the playback buffer to an integer sample count.
export function audioLoop(d: Design, r: SimResult, ch: Channel) {
  if (r.mode !== 'tran') throw Error('Choose a time simulation to listen.')
  const end = r.axis.at(-1)!
  const sources = d.parts.filter((p) => ['am', 'sine', 'pulse', 'triangle', 'timer'].includes(p.kind))
  const source = sources.length === 1 ? sources[0] : undefined
  const hz = source?.kind === 'am' ? source.values.message : source?.values.frequency
  let rate = 48000,
    skip = 0
  if (hz && hz >= 20 && hz <= 20000 && end * hz >= 1 - 1e-7 && end * 48000 >= 8) {
    const seconds = Math.min(end * (source?.kind === 'am' ? 0.5 : 0.85), 8)
    const cycles = Math.max(1, Math.floor(seconds * hz + 1e-7))
    // For very short traces trimming startup can discard the second cycle.
    // Prefer the full cycles available, then resample to at least eight bins.
    const duration = Math.round((cycles / hz) * 48000) < 8 ? Math.floor(end * hz + 1e-7) / hz : cycles / hz
    skip = Math.max(0, end - duration)
    rate = Math.max(8, Math.round(duration * 48000)) / duration
  }
  const samples = renderAudio(r.axis, signal(r, ch), ch.current ? 'A' : 'V', rate, skip)
  return { samples, playbackRate: rate / 48000 }
}
