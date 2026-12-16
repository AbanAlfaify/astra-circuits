import type { Analysis, Circuit, Issue, Part, Terminal } from '../types'
import { format } from '../units'
import { connect, type Network } from './connect'
import { model } from './models'

type Check = { id: string; kind: 'polarized' | 'led' } | { id: string; kind: 'lamp'; power: number }

export type Plan = {
  netlist: string
  terminals: Map<Terminal, string>
  currents: Map<string, string>
  warnings: Issue[]
  checks: Check[]
  analysis: Analysis
}

const waveforms = ['pulse', 'sine', 'triangle', 'am']
const isVoltageSource = (p: Part) => ['battery', 'dc', 'pulse', 'sine', 'triangle'].includes(p.kind)
const isDriver = (p: Part) => isVoltageSource(p) || p.kind === 'current'
const positive = (value: number) => Number.isFinite(value) && value > 0

// A 555 can switch much faster than any external source. For conventional
// astable and one-shot wiring, estimate its timing RC directly from the nets.
// Only the step limit comes from this estimate. SPICE still solves the latch.
function timerStep(nets: Network['nets']) {
  let limit = Infinity
  for (const [part, pins] of nets) {
    if (part.kind !== 'timer') continue
    const [ground, trigger] = pins
    const threshold = pins[5],
      discharge = pins[6],
      supply = pins[7]
    if (threshold === ground || threshold === supply) continue
    if (trigger !== threshold && threshold !== discharge) continue
    const through = threshold === discharge ? supply : discharge
    let capacitance = 0,
      conductance = 0
    for (const [p, [a, b]] of nets) {
      if (a !== threshold && b !== threshold) continue
      const other = a === threshold ? b : a
      if (other === ground && (p.kind === 'polarized' || p.kind === 'capacitor'))
        capacitance += p.values.capacitance
      if (other === through && p.kind === 'resistor') conductance += 1 / p.values.resistance
    }
    if (capacitance && conductance) limit = Math.min(limit, capacitance / (100 * conductance))
  }
  return limit
}

function command(analysis: Analysis, nets: Network['nets'], columns: number) {
  if (analysis?.mode === 'op') return '.op'
  if (analysis?.mode === 'ac') {
    const { startHz, endHz } = analysis
    if (!positive(startHz) || !positive(endHz) || startHz < 1e-6 || startHz >= endHz || endHz > 1e12) {
      throw Error('Set two positive frequencies in increasing order, from 1 µHz to 1 THz.')
    }
    if (endHz - startHz < startHz * 1e-11)
      throw Error('Widen the frequency range to resolve individual samples.')
    // Use a linear sweep for a narrow range so the curve still has enough points.
    return (endHz / startHz < 2 ? '.ac lin 101 ' : '.ac dec 100 ') + startHz + ' ' + endHz
  }
  if (analysis?.mode !== 'tran') throw Error('Choose a time, DC, or frequency analysis.')
  const { duration, step } = analysis
  if (!positive(duration) || duration < 1e-12 || duration > 1e5) {
    throw Error('Set a positive simulation duration between 1 ps and 100,000 s.')
  }
  if (step !== undefined && (!positive(step) || step > duration)) {
    throw Error('The time step must be positive and no longer than the simulation duration.')
  }
  const fastest = Math.max(
    0,
    ...[...nets.keys()].map((p) =>
      p.kind === 'am' ? p.values.carrier : waveforms.includes(p.kind) ? p.values.frequency : 0,
    ),
  )
  // ngspice can take additional steps at switching edges. A user step is
  // an upper bound. Preserve both fast waveforms and a useful screen density.
  const sourceLimit = fastest ? 1 / (40 * fastest) : Infinity
  const timerLimit = timerStep(nets)
  const dt = Math.min(step ?? duration / 2000, duration / 100, sourceLimit, timerLimit)
  const maxSteps = Math.min(400000, Math.floor(6e6 / columns))
  if (duration / dt > maxSteps * 1.000001) {
    const alternative =
      dt === timerLimit
        ? 'increase the 555 timing resistance or capacitance'
        : dt === sourceLimit
          ? 'lower the signal frequency'
          : 'increase the time step'
    throw Error(
      'This time window needs too many samples. Try a duration below ' +
        format(dt * maxSteps * 0.8, 's', 3) +
        ' or ' +
        alternative +
        '.',
    )
  }
  return `.tran ${dt} ${duration} 0 ${dt}`
}

export function compile(circuit: Circuit, analysis: Analysis): Plan {
  const { terminals, nets } = connect(circuit)
  const currents = new Map<string, string>()
  const nodes = new Set(terminals.values())
  nodes.delete('0')
  const warnings: Issue[] = []
  const checks: Check[] = []
  const { parts } = circuit
  const measured = [...nets.values()].filter((pins) => pins.length > 1).length
  const run = command(analysis, nets, 1 + nodes.size + measured)
  const driver = parts.find((p) => waveforms.includes(p.kind)) ?? parts.find(isDriver)
  if (analysis?.mode === 'ac' && driver) {
    const unit = driver.kind === 'current' ? '1 A' : '1 V'
    warnings.push({
      message:
        'Small-signal sweep. ' + driver.id + ' supplies ' + unit + ' AC. Other sources keep their DC bias.',
      part: driver.id,
    })
  }
  if (analysis?.mode !== 'tran' && parts.some((p) => p.kind === 'timer')) {
    warnings.push({ message: 'A 555 oscillator needs a time simulation to show switching.' })
  }
  const lines = [
    'Astra Circuits - ngspice',
    '* Batch command  ngspice -n -b -r result.raw circuit.cir',
    '* Current is positive into the first pin of each component.',
    '* The 0 V sense sources measure branch current without changing voltage.',
  ]
  for (const [part, connections] of nets) {
    const { id, kind } = part
    // AC vectors are phasors about the bias point, not absolute voltages.
    if (analysis.mode !== 'ac') {
      if (kind === 'polarized' || kind === 'led') checks.push({ id, kind })
      if (kind === 'lamp') checks.push({ id, kind, power: part.values.power })
    }
    const pinNodes = [...connections]
    lines.push('', `* ${id} ${kind} : ${connections.join(' ')}`)
    if (connections.length === 1) continue
    if (isVoltageSource(part)) {
      currents.set(id, 'v_' + id.toLowerCase())
    } else {
      const sense = 'vsense_' + id.toLowerCase()
      currents.set(id, sense)
      pinNodes[0] = 'pin_' + id
      lines.push(`${sense} ${connections[0]} ${pinNodes[0]} 0`)
    }
    lines.push(...model(part, pinNodes, analysis.mode, part === driver))
  }
  lines.push('', '.options reltol=0.0002 vntol=1e-8 abstol=1e-13 temp=27 tnom=27')
  for (const node of nodes) lines.push('.save v(' + node + ')')
  for (const sense of currents.values()) lines.push('.save i(' + sense + ')')
  lines.push(run, '.end', '')
  return { netlist: lines.join('\n'), terminals, currents, warnings, checks, analysis: { ...analysis } }
}

export function buildNetlist(circuit: Circuit, analysis: Analysis) {
  return compile(circuit, analysis).netlist
}
