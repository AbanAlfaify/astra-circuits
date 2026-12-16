export const kinds = [
  'battery',
  'dc',
  'current',
  'sine',
  'pulse',
  'triangle',
  'am',
  'ground',
  'resistor',
  'capacitor',
  'polarized',
  'inductor',
  'pot',
  'transformer',
  'crystal',
  'switch',
  'spdt',
  'relay',
  'ldr',
  'thermistor',
  'diode',
  'zener',
  'schottky',
  'led',
  'npn',
  'pnp',
  'nmos',
  'pmos',
  'opamp',
  'comparator',
  'timer',
  'lm386',
  'regulator',
  'lamp',
  'speaker',
  'probe',
  'ammeter',
  'not',
  'buffer',
  'and',
  'or',
  'nand',
  'nor',
  'xor',
  'xnor',
  'junction',
] as const
export type Kind = (typeof kinds)[number]
export type Point = { x: number; y: number }
export type Rotation = 0 | 90 | 180 | 270
export type Part = Point & {
  id: string
  kind: Kind
  rotation: Rotation
  values: Record<string, number>
}
export type Pin = Point & { name: string }
export type Field = {
  key: string
  label: string
  unit: string
  initial: number
  min: number
  max: number
  choices?: { label: string; value: number }[]
  tip?: string
  step?: number
}
export type Category =
  | 'Sources'
  | 'Passives'
  | 'Controls'
  | 'Semiconductors'
  | 'Chips'
  | 'Outputs'
  | 'Logic'
  | 'Connections'
export type Definition = {
  title: string
  prefix: string
  category: Category
  help: string
  pins: Pin[]
  fields: Field[]
  model?: string
}
// A terminal is "partId:zeroBasedPinIndex". An explicit junction can connect multiple wires.
export type Terminal = string
export type Wire = { id: string; from: Terminal; to: Terminal; via?: Point[]; color?: string }
export type Circuit = { parts: Part[]; wires: Wire[] }
export type Mode = 'op' | 'tran' | 'ac'
export type Analysis = {
  mode: Mode
  duration: number
  startHz: number
  endHz: number
  step?: number
}
export type Channel = { positive: Terminal; negative?: Terminal; current?: boolean; label?: string }
export type Design = Circuit & {
  version: 1
  name: string
  analysis: Analysis
  channels: Channel[]
}
export type Issue = { message: string; part?: string }
export type SimResult = {
  mode: Mode
  axis: Float64Array
  // In AC analysis these are real parts. Imaginary parts have corresponding keys.
  voltages: Record<Terminal, Float64Array>
  currents: Record<string, Float64Array> // part ID, signed INTO pin 0
  imaginaryVoltages?: Record<Terminal, Float64Array>
  imaginaryCurrents?: Record<string, Float64Array>
  warnings: Issue[]
  netlist: string
}
export type RequestData = { circuit: Circuit; analysis: Analysis }
