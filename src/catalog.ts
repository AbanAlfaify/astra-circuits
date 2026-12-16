import {
  kinds,
  type Kind,
  type Definition,
  type Category,
  type Field,
  type Pin,
  type Part,
  type Rotation,
} from './types'

const pin = (name: string, x: number, y: number): Pin => ({ name, x, y })
const pair = (a = 'A', b = 'B') => [pin(a, -4, 0), pin(b, 4, 0)]
const source = () => pair('+', '−')
const inputs = (a = 'A', b = 'B') => [pin(a, -4, -2), pin(b, -4, 2), pin('OUT', 4, 0)]
const junction = (names: string[]) => [pin(names[0], 2, -4), pin(names[1], -4, 0), pin(names[2], 2, 4)]
const winding = (labels: string[]) => labels.map((n, i) => pin(n, i < 2 ? -4 : 4, i % 2 ? 2 : -2))
const field = (
  key: string,
  label: string,
  unit: string,
  initial: number,
  min: number,
  max: number,
  tip?: string,
): Field => ({ key, label, unit, initial, min, max, tip })
const pick = (key: string, label: string, names: string[], initial = 0): Field => ({
  ...field(key, label, '', initial, 0, names.length - 1),
  choices: names.map((name, value) => ({ label: name, value })),
})
const pct = (key: string, label: string, initial: number, min = 0, max = 100): Field => ({
  ...field(key, label, '%', initial, min, max),
  step: 1,
})
const volts = (initial = 5, min = 0.01, max = 100) => field('voltage', 'Voltage', 'V', initial, min, max)
const rate = (initial = 1000) => field('frequency', 'Frequency', 'Hz', initial, 0.01, 10e6)
const vpk = (initial = 2) => field('amplitude', 'Peak amplitude', 'V', initial, 1e-6, 50)
const wave = () => [vpk(), rate(), field('offset', 'DC offset', 'V', 0, -50, 50)]
const ohms = (initial = 1000, min = 0.01) => field('resistance', 'Resistance', 'Ω', initial, min, 1e10)
const henry = (initial = 1e-3) => field('inductance', 'Inductance', 'H', initial, 1e-9, 100)
const farads = (initial = 1e-6) => field('capacitance', 'Capacitance', 'F', initial, 1e-14, 10)
const def = (
  title: string,
  prefix: string,
  category: Category,
  pins: Pin[],
  fields: Field[],
  help: string,
  model?: string,
): Definition => ({ title, prefix, category, pins, fields, help, model })
const logic = (kind: string, description: string, unary = false) =>
  def(
    kind,
    'U',
    'Logic',
    unary ? pair('IN', 'OUT') : inputs(),
    [field('voltage', 'Logic high', 'V', 5, 0.1, 24)],
    description,
    'Ideal powered logic. The input threshold is half the logic high voltage.',
  )
const diode = () => pair('Anode', 'Cathode')
const amp = () => inputs('+', '−')

export const catalog: Record<Kind, Definition> = {
  battery: def(
    'Battery',
    'BT',
    'Sources',
    source(),
    [volts()],
    'Supplies steady voltage. Connect the negative terminal to ground.',
    'Ideal DC supply without battery drain or internal resistance.',
  ),
  dc: def(
    'DC supply',
    'V',
    'Sources',
    source(),
    [volts(5, -100)],
    'Holds a fixed voltage across its terminals. A negative setting reverses polarity.',
  ),
  current: def(
    'Current source',
    'I',
    'Sources',
    pair('From', 'To'),
    [field('current', 'Current', 'A', 0.001, -5, 5)],
    'Pushes a fixed current in the arrow direction. Add a return path.',
  ),
  sine: def(
    'Sine wave',
    'V',
    'Sources',
    source(),
    wave(),
    'A smooth repeating signal. Try it with a filter or amplifier.',
  ),
  pulse: def(
    'Pulse generator',
    'V',
    'Sources',
    source(),
    [
      field('high', 'High level', 'V', 5, -100, 100),
      field('low', 'Low level', 'V', 0, -100, 100),
      rate(),
      pct('duty', 'Duty cycle', 50, 1, 99),
      field('rise', 'Edge time', 's', 1e-6, 1e-10, 1),
    ],
    'Switches between two voltage levels. Duty cycle sets how long it stays high.',
  ),
  triangle: def(
    'Triangle wave',
    'V',
    'Sources',
    source(),
    wave(),
    'Rises and falls in straight lines. Useful for comparing thresholds.',
  ),
  am: def(
    'AM signal',
    'V',
    'Sources',
    source(),
    [
      vpk(0.7),
      field('carrier', 'Carrier', 'Hz', 1e6, 100, 5e6),
      field('message', 'Message', 'Hz', 1000, 1, 1e5),
      pct('depth', 'Modulation', 30),
      field('resistance', 'Source resistance', 'Ω', 15000, 0.01, 1e9),
    ],
    'Carries a slower message by varying the amplitude of a faster wave.',
    'Synthetic generator with a series resistance. The peak amplitude is for the unmodulated carrier.',
  ),
  ground: def(
    'Ground',
    'GND',
    'Connections',
    [pin('0 V', 0, 0)],
    [],
    'The zero-volt reference. Every ground symbol connects to the same point.',
  ),
  resistor: def(
    'Resistor',
    'R',
    'Passives',
    pair(),
    [ohms()],
    'Limits current. A larger resistance lets less current through at the same voltage.',
  ),
  capacitor: def(
    'Capacitor',
    'C',
    'Passives',
    pair(),
    [farads(100e-9)],
    'Stores charge. Its voltage changes gradually as it charges or discharges.',
  ),
  polarized: def(
    'Electrolytic',
    'C',
    'Passives',
    source(),
    [farads(10e-6)],
    'A polarized capacitor often used for timing or smoothing. Keep the marked positive terminal at the higher voltage.',
    'Ideal capacitance. Reverse damage and breakdown are outside this model.',
  ),
  inductor: def(
    'Inductor',
    'L',
    'Passives',
    pair(),
    [henry(), field('resistance', 'Series resistance', 'Ω', 1, 0, 1e6)],
    'Stores energy in a magnetic field. It resists sudden changes in current.',
  ),
  pot: def(
    'Potentiometer',
    'P',
    'Passives',
    [...pair(), pin('Wiper', 0, 4)],
    [ohms(10e3, 1), pct('position', 'Wiper from A', 50)],
    'An adjustable voltage divider. At 0% the wiper is closest to A.',
  ),
  transformer: def(
    'Transformer',
    'T',
    'Passives',
    winding(['P+', 'P−', 'S+', 'S−']),
    [
      field('inductance', 'Primary', 'H', 0.1, 1e-7, 100),
      field('ratio', 'Turns S / P', '×', 2, 0.01, 100),
      field('coupling', 'Coupling', '', 0.995, 0.01, 0.99999),
    ],
    'Transfers a changing signal between two coils. Reference both sides of the circuit.',
    'Coupled inductors with no core saturation.',
  ),
  crystal: def(
    'Quartz crystal',
    'X',
    'Passives',
    pair(),
    [field('frequency', 'Resonance', 'Hz', 32768, 100, 20e6)],
    'A narrow resonance used for clocks and frequency selection.',
    'Equivalent electrical resonator.',
  ),
  switch: def(
    'Switch',
    'S',
    'Controls',
    pair(),
    [pick('closed', 'State', ['Open', 'Closed'], 1)],
    'Open to break a path. Close to let current flow. You can also double-click it on the schematic.',
  ),
  spdt: def(
    'Changeover',
    'S',
    'Controls',
    [pin('Common', -4, 0), pin('A', 4, -2), pin('B', 4, 2)],
    [pick('position', 'Connect to', ['A', 'B'])],
    'Routes the common terminal to A or B.',
  ),
  relay: def(
    'Relay',
    'K',
    'Controls',
    winding(['Coil +', 'Coil −', 'A', 'B']),
    [
      field('resistance', 'Coil resistance', 'Ω', 180, 1, 1e6),
      field('threshold', 'Pull-in voltage', 'V', 3, 0.01, 100),
    ],
    'A voltage across the coil closes the separate contact.',
    'Simplified voltage-operated switch.',
  ),
  ldr: def(
    'Light sensor',
    'LDR',
    'Controls',
    pair(),
    [field('lux', 'Light level', 'lx', 100, 0, 1e5)],
    'A light-dependent resistor. Brighter light lowers its resistance.',
    'Illustrative response set by the light level.',
  ),
  thermistor: def(
    'Thermistor',
    'RT',
    'Controls',
    pair(),
    [
      field('temperature', 'Temperature', '°C', 25, -50, 180),
      field('resistance', 'Resistance at 25°C', 'Ω', 10e3, 1, 1e8),
      field('beta', 'Beta', 'K', 3950, 100, 1e4),
    ],
    'An NTC temperature sensor. Warm it up and its resistance falls.',
    'Beta model without self-heating.',
  ),
  diode: def(
    'Diode',
    'D',
    'Semiconductors',
    diode(),
    [],
    'Conducts mainly from anode to cathode. The bar marks the cathode.',
    '1N4148-style silicon junction.',
  ),
  zener: def(
    'Zener diode',
    'D',
    'Semiconductors',
    diode(),
    [field('voltage', 'Breakdown', 'V', 5.1, 1, 100)],
    'Conducts in reverse above its breakdown voltage. Use a series resistor to limit current.',
  ),
  schottky: def(
    'Schottky diode',
    'D',
    'Semiconductors',
    diode(),
    [],
    'A diode with a low forward drop, useful for weak signals.',
  ),
  led: def(
    'LED',
    'D',
    'Outputs',
    diode(),
    [pick('color', 'Light color', ['Red', 'Green', 'Blue', 'Amber', 'White'])],
    'Lights when forward current flows. Add a resistor in series to limit current.',
    'Color-dependent diode approximation. Brightness illustrates simulated current.',
  ),
  npn: def(
    'NPN transistor',
    'Q',
    'Semiconductors',
    junction(['C', 'B', 'E']),
    [],
    'Base current controls a larger current from collector to emitter.',
  ),
  pnp: def(
    'PNP transistor',
    'Q',
    'Semiconductors',
    junction(['C', 'B', 'E']),
    [],
    'A bipolar transistor often used to switch the positive supply.',
  ),
  nmos: def(
    'N-channel MOSFET',
    'M',
    'Semiconductors',
    junction(['D', 'G', 'S']),
    [],
    'A positive gate voltage relative to the source opens a conducting channel.',
  ),
  pmos: def(
    'P-channel MOSFET',
    'M',
    'Semiconductors',
    junction(['D', 'G', 'S']),
    [],
    'Pull the gate below the source to turn the channel on.',
  ),
  opamp: def(
    'Op-amp',
    'U',
    'Chips',
    amp(),
    [field('rail', 'Output limit ±', 'V', 12, 0.1, 50), field('gain', 'Open-loop gain', '×', 1e5, 1, 1e6)],
    'Amplifies the difference between its inputs. Feedback sets the circuit gain.',
    'Behavioral amplifier with implicit symmetric supplies.',
  ),
  comparator: def(
    'Comparator',
    'U',
    'Chips',
    amp(),
    [field('rail', 'High output', 'V', 5, 0.1, 50), field('gain', 'Gain', '×', 1e4, 1, 1e6)],
    'Drives its output high when the + input is above the − input.',
    'Behavioral comparator with an implicit supply.',
  ),
  timer: def(
    '555 timer',
    'U',
    'Chips',
    [
      pin('GND', -2, 7),
      pin('TRIG', -6, 2),
      pin('OUT', 6, 0),
      pin('RESET', 2, -7),
      pin('CTRL', 2, 7),
      pin('THR', -6, 0),
      pin('DIS', -6, -3),
      pin('VCC', -2, -7),
    ],
    [],
    'Generates timing pulses. A capacitor charges and discharges between two thresholds.',
    'Behavioral 555 with trigger, threshold, discharge and reset.',
  ),
  lm386: def(
    'LM386 audio amp',
    'U',
    'Chips',
    [...amp(), pin('VCC', 0, -5), pin('GND', 0, 5)],
    [field('gain', 'Gain', '×', 20, 1, 200)],
    'Amplifies small audio signals. Use an output capacitor to block the DC bias.',
    'Simplified audio amplifier with mid-supply output bias.',
  ),
  regulator: def(
    'Voltage regulator',
    'U',
    'Chips',
    [pin('IN', -4, 0), pin('GND', 0, 4), pin('OUT', 4, 0)],
    [field('voltage', 'Output', 'V', 5, 0.1, 50)],
    'Holds the output near its set voltage when the input is high enough.',
    'Simplified series regulator.',
  ),
  lamp: def(
    'Light bulb',
    'LA',
    'Outputs',
    pair(),
    [
      field('voltage', 'Rated voltage', 'V', 6, 0.1, 100),
      field('power', 'Rated power', 'W', 0.5, 0.001, 100),
    ],
    'The filament lights as it dissipates power.',
    'Fixed hot resistance derived from the nameplate rating.',
  ),
  speaker: def(
    'Speaker',
    'SP',
    'Outputs',
    source(),
    [ohms(8, 0.1), field('inductance', 'Voice coil', 'H', 100e-6, 0, 1)],
    'Converts a varying current into sound. Use the scope to listen to a transient signal.',
    'Series resistance and inductance. Electrical power is independent of playback volume.',
  ),
  probe: def(
    'Voltage probe',
    'TP',
    'Connections',
    [pin('Sense', 0, 0)],
    [],
    'A high-impedance test point. Choose it as a scope input to watch its voltage.',
  ),
  ammeter: def(
    'Ammeter',
    'A',
    'Connections',
    source(),
    [],
    'Connect in series to measure the current entering the + terminal.',
  ),
  not: logic('NOT', 'Inverts a logic signal. Low becomes high and high becomes low.', true),
  buffer: logic('Buffer', 'Restores a logic signal to a clear high or low.', true),
  and: logic('AND', 'Goes high only when both inputs are high.'),
  or: logic('OR', 'Goes high when either input is high.'),
  nand: logic('NAND', 'Goes low only when both inputs are high.'),
  nor: logic('NOR', 'Goes high only when both inputs are low.'),
  xor: logic('XOR', 'Goes high when exactly one input is high.'),
  xnor: logic('XNOR', 'Goes high when both inputs match.'),
  junction: def(
    'Junction',
    'J',
    'Connections',
    [pin('Node', 0, 0)],
    [],
    'Connect several wires at a shared dot. Crossing wires without a junction stay separate.',
  ),
}

export function makePart(
  kind: Kind,
  id: string,
  x: number,
  y: number,
  values: Record<string, number> = {},
  rotation: Rotation = 0,
): Part {
  const defaults = Object.fromEntries(catalog[kind].fields.map((f) => [f.key, f.initial]))
  return { id, kind, x, y, rotation, values: { ...defaults, ...values } }
}

export function nextId(kind: Kind, parts: Part[]) {
  const prefix = catalog[kind].prefix
  const ids = new Set(parts.map((p) => p.id))
  let i = 1
  while (ids.has(prefix + i)) i++
  return prefix + i
}

export const paletteOrder: Kind[] = Array.from(
  new Set<Kind>([
    'resistor',
    'capacitor',
    'led',
    'battery',
    'ground',
    'switch',
    'sine',
    'inductor',
    'diode',
    'timer',
    'pot',
    'speaker',
    'npn',
    'nmos',
    'opamp',
    'pulse',
    'probe',
    'junction',
    ...kinds,
  ]),
)
