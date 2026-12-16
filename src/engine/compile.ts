import type { Analysis, Circuit, Issue, Part, Terminal } from '../types'
import { connect } from './connect'
import { model } from './models'

export type Plan = {
  netlist: string
  terminals: Map<Terminal,string>
  currents: Map<string,string>
  warnings: Issue[]
  analysis: Analysis
}

const waveforms = ['pulse','sine','triangle','am']
const isVoltageSource = (p: Part) => ['battery','dc','pulse','sine','triangle'].includes(p.kind)
const isDriver = (p: Part) => isVoltageSource(p) || p.kind === 'current'
const positive = (value: number) => Number.isFinite(value) && value > 0

function command(analysis: Analysis, parts: Part[], columns: number) {
  if (analysis?.mode === 'op') return '.op'
  if (analysis?.mode === 'ac') {
    const { startHz, endHz } = analysis
    if (!positive(startHz) || !positive(endHz) || startHz < 1e-6 || startHz >= endHz || endHz > 1e12) {
      throw Error('Set two positive frequencies in increasing order, from 1 µHz to 1 THz.')
    }
    if (endHz-startHz < startHz*1e-11) throw Error('Widen the frequency range to resolve individual samples.')
    // Use a linear sweep for a narrow range so the curve still has enough points.
    return (endHz/startHz < 2 ? '.ac lin 101 ' : '.ac dec 100 ') + startHz + ' ' + endHz
  }
  if (analysis?.mode !== 'tran') throw Error('Choose a time, DC, or frequency analysis.')
  const {duration, step} = analysis
  if (!positive(duration) || duration < 1e-12 || duration > 1e5) {
    throw Error('Set a positive simulation duration between 1 ps and 100,000 s.')
  }
  if (step !== undefined && (!positive(step) || step > duration)) {
    throw Error('The time step must be positive and no longer than the simulation duration.')
  }
  const fastest = Math.max(0,...parts.map(p=>p.kind==='am' ? p.values.carrier :
    waveforms.includes(p.kind) ? p.values.frequency : 0))
  // ngspice can take additional steps at switching edges. A user step is
  // an upper bound. Preserve both fast waveforms and a useful screen density.
  const dt = Math.min(step ?? duration/2000, duration/100, fastest ? 1/(40*fastest) : Infinity)
  const maxSteps = Math.min(400000,Math.floor(6e6/columns))
  if (duration / dt > maxSteps * 1.000001) {
    throw Error('This time window needs too many samples. Try a duration below ' +
      (dt*maxSteps*.95).toPrecision(3) + ' s, reduce the source frequency or use a larger time step.')
  }
  return `.tran ${dt} ${duration} 0 ${dt}`
}

export function compile(circuit: Circuit, analysis: Analysis): Plan {
  const {terminals,nets} = connect(circuit)
  const currents = new Map<string,string>()
  const nodes = new Set(terminals.values())
  nodes.delete('0')
  const warnings: Issue[] = []
  const {parts} = circuit
  const measured = [...nets.values()].filter(pins=>pins.length>1).length
  const run = command(analysis,parts,1+nodes.size+measured)
  const driver = parts.find(p=>waveforms.includes(p.kind)) ?? parts.find(isDriver)
  if (analysis?.mode === 'ac' && driver) {
    const unit = driver.kind==='current' ? '1 A' : '1 V'
    warnings.push({message:'Small-signal sweep. '+driver.id+' supplies '+unit+' AC. Other sources keep their DC bias.', part:driver.id})
  }
  if (analysis?.mode !== 'tran' && parts.some(p=>p.kind==='timer')) {
    warnings.push({message:'A 555 oscillator needs a time simulation to show switching.'})
  }
  const lines = [
    'Astra Circuits - ngspice',
    '* Current is positive into the first pin of each component.',
    '* The 0 V sense sources measure branch current without changing voltage.',
  ]
  for (const [part,connections] of nets) {
    const {id,kind} = part
    const pinNodes = [...connections]
    lines.push('', `* ${id} ${kind} : ${connections.join(' ')}`)
    if (connections.length === 1) continue
    if (isVoltageSource(part)) {
      currents.set(id,'v_'+id.toLowerCase())
    } else {
      const sense = 'vsense_'+id.toLowerCase()
      currents.set(id,sense)
      pinNodes[0] = 'pin_'+id
      lines.push(`${sense} ${connections[0]} ${pinNodes[0]} 0`)
    }
    lines.push(...model(part,pinNodes,analysis.mode,part===driver))
  }
  lines.push('', '.options reltol=0.0002 vntol=1e-8 abstol=1e-13 temp=27 tnom=27')
  for (const node of nodes) lines.push('.save v('+node+')')
  for (const sense of currents.values()) lines.push('.save i('+sense+')')
  lines.push(run,'.end','')
  return {netlist:lines.join('\n'),terminals,currents,warnings,analysis:{...analysis}}
}

export function buildNetlist(circuit: Circuit, analysis: Analysis) {
  return compile(circuit, analysis).netlist
}
