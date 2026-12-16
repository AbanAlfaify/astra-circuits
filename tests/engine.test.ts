import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, makePart } from '../src/catalog'
import { buildNetlist, simulate } from '../src/engine'
import { blinker } from '../src/examples/starters'
import { radio } from '../src/examples/radio'
import type { Analysis, Circuit, Kind } from '../src/types'

// Tuples use SPICE-style node labels, in the pin order defined by the catalog.
// Name a terminal's node just once to leave that terminal unconnected.
type Device = [id: string, kind: Kind, nodes: string, values?: Record<string, number>]

function network(...devices: Device[]): Circuit {
  const first = new Map<string, string>()
  const result: Circuit = { parts: [], wires: [] }
  devices.unshift(['G1', 'ground', '0'])
  for (const [id, kind, nodes, values] of devices) {
    result.parts.push(makePart(kind, id, 0, 0, values))
    const pins = nodes.split(' ')
    assert.equal(pins.length, catalog[kind].pins.length, id + ' pin count')
    pins.forEach((name, i) => {
      const from = first.get(name),
        to = id + ':' + i
      if (from) result.wires.push({ id: 'W' + (result.wires.length + 1), from, to })
      else first.set(name, to)
    })
  }
  return result
}

const op: Analysis = { mode: 'op', duration: 0.004, startHz: 10, endHz: 1e6 }
const tran: Analysis = { ...op, mode: 'tran' }
const sweep = (startHz: number, endHz = startHz * 10): Analysis => ({ ...op, mode: 'ac', startHz, endHz })
const battery: Device = ['BT1', 'battery', 'v 0']
const dcLoad: Device = ['R1', 'resistor', 'v 0']

function near(value: number, expected: number, tolerance: number) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' outside ' + expected + ' ± ' + tolerance)
}

function nearest(axis: Float64Array, target: number): number {
  return axis.reduce((best, t, i) => (Math.abs(t - target) < Math.abs(axis[best] - target) ? i : best), 0)
}

test('5 V divider and a changed resistor use the same nets and signed current convention', async () => {
  const c = network(
    battery,
    ['R1', 'resistor', 'v mid'],
    ['R2', 'resistor', 'mid ref'],
    ['TP1', 'probe', 'mid'],
    ['J1', 'junction', 'mid'],
    ['G2', 'ground', 'ref'],
  )
  const r = await simulate(c, op)
  assert.deepEqual(r.axis, new Float64Array([0]))
  near(r.voltages['TP1:0'][0], 2.5, 0.001)
  near(r.currents.R1[0], 0.0025, 1e-9)
  near(r.currents.BT1[0], -0.0025, 1e-9)
  assert.equal(r.voltages['J1:0'], r.voltages['TP1:0'])
  assert.equal(r.voltages['G2:0'], r.voltages['G1:0'])
  assert.equal(r.currents.TP1, undefined)
  assert.equal(r.netlist, buildNetlist(c, op))
  c.parts.find((p) => p.id === 'R2')!.values.resistance = 2000
  near((await simulate(c, op)).voltages['TP1:0'][0], 10 / 3, 0.001)
})

test('an ammeter in series reads 1 mA and adds the specified burden', async () => {
  const c = network(['I1', 'current', '0 supply'], ['A1', 'ammeter', 'supply v'], dcLoad)
  const r = await simulate(c, op)
  near(r.currents.A1[0], 0.001, 1e-9)
  near(r.voltages['A1:0'][0], 1.000001, 1e-8)
  near(r.voltages['R1:0'][0], 1, 1e-8)
})

test('a sine driving a low-pass RC has the analytical cutoff gain and phase', async () => {
  const c = network(['V1', 'sine', 'in 0'], ['R1', 'resistor', 'in out'], ['C1', 'capacitor', 'out 0'])
  const cutoff = 1 / (2 * Math.PI * 1000 * 100e-9)
  const r = await simulate(c, sweep(cutoff / 10, cutoff * 10))
  const i = nearest(r.axis, cutoff)
  const real = r.voltages['C1:0'][i],
    imag = r.imaginaryVoltages!['C1:0'][i]
  near(20 * Math.log10(Math.hypot(real, imag)), -3.0103, 0.2)
  near((Math.atan2(imag, real) * 180) / Math.PI, -45, 2)
  near(r.imaginaryCurrents!.C1[i], 0.0005, 1e-5)
  near(r.voltages['V1:0'][i], 1, 1e-8)
  assert.match(r.warnings[0].message, /V1.*1 V/)
})

test('an RC step reaches 1 − exp(−1) after one time constant', async () => {
  const c = network(
    ['V1', 'pulse', 'in 0', { frequency: 100 }],
    ['R1', 'resistor', 'in out'],
    ['C1', 'capacitor', 'out 0', { capacitance: 1e-6 }],
  )
  const r = await simulate(c, tran)
  near(r.voltages['C1:0'][nearest(r.axis, 0.001)], 5 * (1 - Math.exp(-1)), 0.06)
  near(r.axis.at(-1)!, tran.duration, 1e-12)
})

test('triangle hits its extrema and midpoint every period', async () => {
  const r = await simulate(network(['V1', 'triangle', 'v 0'], dcLoad), tran)
  for (const [time, expected] of [
    [0, -2],
    [0.00025, 0],
    [0.0005, 2],
    [0.001, -2],
  ]) {
    near(r.voltages['R1:0'][nearest(r.axis, time)], expected, 0.012)
  }
})

test('potentiometer position is measured from A, including both endpoints', async () => {
  for (const position of [0, 25, 100]) {
    const r = await simulate(network(battery, ['P1', 'pot', 'v 0 w', { position }]), op)
    near(r.voltages['P1:2'][0], 5 * (1 - position / 100), 0.00001)
  }
})

test('an open switch removes lamp power and a changeover routes current', async () => {
  for (const closed of [0, 1]) {
    const c = network(
      battery,
      ['S1', 'switch', 'v a', { closed }],
      ['LA1', 'lamp', 'a 0', { voltage: 5, power: 1 }],
      ['S2', 'spdt', 'v b c', { position: closed }],
      ['R1', 'resistor', 'b 0'],
      ['R2', 'resistor', 'c 0'],
    )
    const r = await simulate(c, op)
    near(r.currents.LA1[0] * r.voltages['LA1:0'][0], closed, 0.001)
    near(r.voltages['S2:1'][0], closed ? 0 : 5, 0.001)
    near(r.voltages['S2:2'][0], closed ? 5 : 0, 0.001)
  }
})

test('a relay separates coil and load current and opens below its threshold', async () => {
  for (const voltage of [2, 5]) {
    const c = network(
      battery,
      ['V1', 'dc', 'coil 0', { voltage }],
      ['K1', 'relay', 'coil 0 v out'],
      ['R1', 'resistor', 'out 0'],
    )
    const r = await simulate(c, op)
    near(r.currents.K1[0], voltage / 180, 1e-7)
    near(r.voltages['R1:0'][0], voltage > 3 ? 5 : 0, 0.001)
  }
})

test('sensor currents increase with illuminance and NTC temperature', async () => {
  for (const [lux, temperature] of [
    [10, 25],
    [500, 70],
  ]) {
    const c = network(battery, ['LDR1', 'ldr', 'v 0', { lux }], ['RT1', 'thermistor', 'v 0', { temperature }])
    const r = await simulate(c, op)
    near(r.currents.LDR1[0], (5 / 10000) * (lux / 10) ** 0.7, 1e-8)
    near(r.currents.RT1[0], (5 / 10000) * Math.exp(3950 * (1 / 298.15 - 1 / (273.15 + temperature))), 1e-8)
  }
})

test('silicon, Schottky and reverse-biased Zener diodes give different voltage drops', async () => {
  const c = network(
    ['V1', 'dc', 'v 0', { voltage: 12 }],
    ['R1', 'resistor', 'v a'],
    ['D1', 'diode', 'a 0'],
    ['R2', 'resistor', 'v b'],
    ['D2', 'schottky', 'b 0'],
    ['R3', 'resistor', 'v c'],
    ['D3', 'zener', '0 c'],
  )
  const r = await simulate(c, op)
  near(r.voltages['D1:0'][0], 0.74, 0.08)
  near(r.voltages['D2:0'][0], 0.31, 0.07)
  near(r.voltages['D3:1'][0], 5.1, 0.15)
  assert.ok(r.currents.D3[0] < -0.006)
})

test('LED colors reproduce their model forward drops at 10 mA', async () => {
  const expected = [1.9, 2.2, 3.1, 2, 3.2]
  for (const [color, voltage] of expected.entries()) {
    const c = network(['I1', 'current', '0 anode', { current: 0.01 }], ['D1', 'led', 'anode 0', { color }])
    const r = await simulate(c, op)
    near(r.voltages['D1:0'][0], voltage, 0.01)
  }
})

test('complementary bipolar and MOS switches pull loads to opposite rails', async () => {
  const c = network(
    battery,
    ['R1', 'resistor', 'v n'],
    ['R2', 'resistor', 'p 0'],
    ['R3', 'resistor', 'v nb', { resistance: 10000 }],
    ['R4', 'resistor', 'pb 0', { resistance: 10000 }],
    ['Q1', 'npn', 'n nb 0'],
    ['Q2', 'pnp', 'p pb v'],
    ['R5', 'resistor', 'v nd'],
    ['R6', 'resistor', 'pd 0'],
    ['M1', 'nmos', 'nd v 0'],
    ['M2', 'pmos', 'pd 0 v'],
  )
  const r = await simulate(c, op)
  for (const [n, p] of [
    ['Q1', 'Q2'],
    ['M1', 'M2'],
  ]) {
    near(r.voltages[n + ':0'][0], 0, 0.25)
    near(r.voltages[p + ':0'][0], 5, 0.25)
    near(r.currents[n][0], 0.005, 0.00025)
    near(r.currents[p][0], -0.005, 0.00025)
  }
})

test('op-amp feedback sets gain, comparator output clips to a rail', async () => {
  const c = network(
    ['V1', 'dc', 'v 0', { voltage: 1 }],
    ['U1', 'opamp', 'v fb out'],
    ['R1', 'resistor', 'out fb', { resistance: 2000 }],
    ['R2', 'resistor', 'fb 0'],
    ['U2', 'comparator', 'out v high'],
    ['U3', 'comparator', 'v out low'],
  )
  const r = await simulate(c, op)
  near(r.voltages['U1:2'][0], 3, 0.002)
  near(r.voltages['U2:2'][0], 5, 0.002)
  near(r.voltages['U3:2'][0], 0, 0.002)
})

test('series regulator drops out and supplies the load from its input', async () => {
  for (const voltage of [6, 12]) {
    const c = network(
      ['V1', 'dc', 'v 0', { voltage }],
      ['U1', 'regulator', 'v 0 out'],
      ['R1', 'resistor', 'out 0'],
    )
    const r = await simulate(c, op)
    near(r.voltages['U1:2'][0], voltage === 6 ? 4 : 5, 0.002)
    near(r.currents.U1[0], r.currents.R1[0], 1e-9)
  }
})

test('all eight gate models reproduce their truth tables', async () => {
  for (const a of [0, 1])
    for (const b of [0, 1]) {
      const c = network(
        ['V1', 'dc', 'a 0', { voltage: a * 5 }],
        ['V2', 'dc', 'b 0', { voltage: b * 5 }],
        ['U1', 'not', 'a q1'],
        ['U2', 'buffer', 'a q2'],
        ['U3', 'and', 'a b q3'],
        ['U4', 'or', 'a b q4'],
        ['U5', 'nand', 'a b q5'],
        ['U6', 'nor', 'a b q6'],
        ['U7', 'xor', 'a b q7'],
        ['U8', 'xnor', 'a b q8'],
      )
      const r = await simulate(c, op)
      const expected = [!a, a, a && b, a || b, !(a && b), !(a || b), a !== b, a === b]
      expected.forEach((state, i) =>
        near(r.voltages['U' + (i + 1) + (i < 2 ? ':1' : ':2')][0], state ? 5 : 0, 0.001),
      )
    }
})

test('mutual inductance transfers a sine to the loaded secondary', async () => {
  const c = network(['V1', 'sine', 'in 0'], ['T1', 'transformer', 'in 0 out 0'], ['R1', 'resistor', 'out 0'])
  const r = await simulate(c, sweep(1000))
  near(Math.hypot(r.voltages['R1:0'][0], r.imaginaryVoltages!['R1:0'][0]), 2 * 0.995, 0.005)
})

test('a crystal passes more current at its motional series resonance than off resonance', async () => {
  const c = network(
    ['V1', 'sine', 'v 0'],
    ['R1', 'resistor', 'v out', { resistance: 100 }],
    ['X1', 'crystal', 'out 0'],
  )
  const r = await simulate(c, sweep(32768, 32769))
  near(r.currents.X1[0], 1 / 120, 0.0001)
  assert.ok(Math.abs(r.currents.X1.at(-1)!) < 0.001)
})

test('555 astable approaches ln(2) × (RA + 2RB) × C and slows when RB increases', async () => {
  const c = structuredClone(blinker.design)
  c.analysis.duration = 0.6 // Fixed reference interval independent of the example's display window.
  const r = await simulate(c, c.analysis)
  const v = r.voltages['U1:2']
  const rise = r.axis.filter((_, i) => v[i] > 2.5 && v[i - 1] <= 2.5)
  assert.equal(rise.length, 4)
  near(rise[3] - rise[2], Math.LN2 * (4700 + 2 * 10000) * 10e-6, 0.002)
  near(Math.max(...r.currents.D1), 0.0091, 0.0005)
  const lit = nearest(r.axis, 0.1)
  assert.ok(-r.currents.BT1[lit] > r.currents.D1[lit])
  c.parts.find((p) => p.id === 'R2')!.values.resistance = 22000
  const slow = await simulate(c, c.analysis)
  const output = slow.voltages['U1:2']
  assert.equal(output.filter((v, i) => v > 2.5 && output[i - 1] <= 2.5).length, 2)
})

test('long time windows resolve a faster 555 and reject impractical sample counts', async () => {
  const c = structuredClone(blinker.design)
  const capacitor = c.parts.find((p) => p.id === 'C1')!
  capacitor.values.capacitance = 100e-9
  const r = await simulate(c, c.analysis)
  const output = r.voltages['U1:2']
  const edges = r.axis.filter((_, i) => output[i] > 2.5 && output[i - 1] <= 2.5)
  const period = (edges.at(-1)! - edges[1]) / (edges.length - 2)
  near(period / (Math.LN2 * (4700 + 2 * 10000) * 100e-9), 1, 0.02)
  capacitor.values.capacitance = 1e-9
  assert.throws(() => buildNetlist(c, c.analysis), /too many samples.*555/)
})

test('a grounded 555 reset keeps the output low even with a small control capacitor', async () => {
  const c = network(
    battery,
    ['U1', 'timer', '0 rc output 0 control rc dis v'],
    ['R1', 'resistor', 'v dis', { resistance: 4700 }],
    ['R2', 'resistor', 'dis rc', { resistance: 10000 }],
    ['C1', 'capacitor', 'rc 0', { capacitance: 10e-6 }],
    ['C2', 'capacitor', 'control 0', { capacitance: 1e-12 }],
  )
  const r = await simulate(c, { ...tran, duration: 0.6 })
  assert.ok(r.voltages['U1:2'].every((v) => Math.abs(v) < 0.001))
  assert.ok(r.axis.length < 3000)
})

// Project current onto the 1 kHz fundamental over the last two complete periods.
// Integrate by elapsed time because ngspice adapts the step near nonlinear edges.
function tonePower(axis: Float64Array, current: Float64Array): number {
  let real = 0,
    imag = 0
  for (let i = 1; i < axis.length; i++) {
    if (axis[i] < 0.002) continue
    const phase = Math.PI * 1000 * (axis[i] + axis[i - 1])
    const integral = ((axis[i] - axis[i - 1]) * (current[i] + current[i - 1])) / 2
    real += integral * Math.cos(phase)
    imag += integral * Math.sin(phase)
  }
  const rms = (Math.SQRT2 * Math.hypot(real, imag)) / 0.002
  return 8 * rms * rms
}

test('1 MHz AM produces a 1 kHz tone through the diode, amplifier and speaker, and retuning removes it', async () => {
  const c = structuredClone(radio.design)
  const tuned = await simulate(c, c.analysis)
  const power = tonePower(tuned.axis, tuned.currents.SP1)
  // Same deck and measurement in native ngspice 47 with ngspice -n -b -r result.raw radio.cir.
  near(power, 0.00832058, 0.0002)
  assert.ok(tuned.axis.length >= 160000)
  const peak = tuned.currents.SP1.reduce((a, b) => Math.max(a, b))
  near(-tuned.currents.BT1[tuned.currents.SP1.indexOf(peak)], peak, 1e-6)
  c.parts.find((p) => p.id === 'C2')!.values.capacitance = 1e-12
  const off = await simulate(c, c.analysis)
  assert.ok(tonePower(off.axis, off.currents.SP1) < power / 10000)
})

test('removing one wire causes a useful error and replacing it restores the result', async () => {
  const c = network(battery, dcLoad)
  const removed = c.wires.pop()!
  await assert.rejects(simulate(c, op), /Connect R1 \(B\)/)
  c.wires.push(removed)
  near((await simulate(c, op)).currents.R1[0], 0.005, 1e-8)
})

test('bad topology is diagnosed before a simulation', () => {
  const missingGround = network(battery, dcLoad)
  missingGround.parts.shift()
  assert.throws(() => buildNetlist(missingGround, op), /Ground/)
  assert.throws(() => buildNetlist(network(dcLoad), op), /source/)
  const short = network(battery, dcLoad)
  short.wires.push({ id: 'W8', from: 'R1:0', to: 'R1:1' })
  assert.throws(() => buildNetlist(short, op), /shorted/)
  const floating = network(battery, dcLoad, ['V1', 'sine', 'a b'], ['R2', 'resistor', 'a b'])
  assert.throws(() => buildNetlist(floating, op), /ground reference/)
  const loop = network(battery, ['V1', 'dc', 'a 0'], ['V2', 'dc', 'v a'])
  assert.throws(() => buildNetlist(loop, op), /ideal source loop/)
  assert.throws(
    () => buildNetlist(network(battery, ['L1', 'inductor', 'v 0', { resistance: 0 }]), op),
    /series resistance/,
  )
  assert.throws(() => buildNetlist(network(battery, dcLoad, dcLoad), op), /ID R1/)
})

test('no user strings can reach the SPICE deck through component IDs or numeric fields', () => {
  const c = network(battery, dcLoad)
  c.parts[1].id = 'V1\n.end'
  assert.throws(() => buildNetlist(c, op), /invalid part ID/)
  for (const value of [NaN, Infinity, 0, -5, '1000\n.end']) {
    const invalid = network(battery, ['R1', 'resistor', 'v 0', { resistance: value as number }])
    assert.throws(() => buildNetlist(invalid, op), /resistance/)
  }
  assert.throws(() => buildNetlist(network(battery, ['D1', 'led', 'v 0', { color: 1.5 }]), op), /color/)
  const badWire = network(battery, dcLoad)
  badWire.wires[0].to = 'R1:2'
  assert.throws(() => buildNetlist(badWire, op), /endpoint/)
})

test('analysis and source limits are checked before allocating a plot', () => {
  const c = network(battery, dcLoad)
  assert.throws(() => buildNetlist(c, undefined as unknown as Analysis), /analysis/)
  assert.throws(() => buildNetlist(c, { ...tran, duration: Infinity }), /duration/)
  assert.throws(() => buildNetlist(c, { ...tran, step: -1 }), /time step/)
  assert.throws(() => buildNetlist(c, { ...tran, step: 1e-12 }), /too many samples/)
  assert.throws(() => buildNetlist(c, sweep(500, 100)), /increasing/)
  assert.throws(
    () => buildNetlist(network(['V1', 'pulse', 'v 0', { rise: 0.1 }], dcLoad), tran),
    /shorter edges/,
  )
  assert.throws(() => buildNetlist(network(['V1', 'am', 'v 0', { carrier: 500 }], dcLoad), tran), /carrier/)
  assert.throws(() => buildNetlist(radio.design, { ...tran, duration: 1 }), /too many samples/)
})

test('a current source needs a DC path, and adding one repairs the failure', async () => {
  const drive: Device = ['I1', 'current', '0 v']
  const cap: Device = ['C1', 'capacitor', 'v 0']
  await assert.rejects(simulate(network(drive, cap), op), /stable solution|return path/)
  const r = await simulate(network(drive, cap, dcLoad), op)
  near(r.voltages['C1:0'][0], 1, 0.001)
})

test('a floating capacitive midpoint needs a bias path even in a small-signal sweep', async () => {
  const source: Device = ['V1', 'sine', 'in 0']
  const capacitors: Device[] = [
    ['C1', 'capacitor', 'in out'],
    ['C2', 'capacitor', 'out 0'],
  ]
  const ac = sweep(1000)
  assert.throws(() => buildNetlist(network(source, ...capacitors), ac), /DC ground reference/)
  const c = network(source, ...capacitors, ['R1', 'resistor', 'out 0', { resistance: 1e6 }])
  near((await simulate(c, ac)).voltages['C2:0'][0], 0.5, 0.001)
})

test('model warnings track actual bias and disappear after correcting the circuit', async () => {
  const circuit = (fixed: boolean) =>
    network(
      battery,
      ['C1', 'polarized', fixed ? 'v 0' : '0 v'],
      ['LA1', 'lamp', 'v 0', { voltage: fixed ? 5 : 3 }],
      ['R1', 'resistor', 'v anode', { resistance: fixed ? 330 : 10 }],
      ['D1', 'led', 'anode 0'],
    )
  for (const analysis of [op, tran]) {
    const r = await simulate(circuit(false), analysis)
    const messages = Object.fromEntries(r.warnings.map((w) => [w.part, w.message]))
    assert.match(messages.C1, /-5 V.*polarity/)
    assert.match(messages.LA1, /1.39 W.*rating/)
    assert.match(messages.D1, /10 mA.*series resistor/)
    const corrected = await simulate(circuit(true), analysis)
    assert.deepEqual(corrected.warnings, [])
  }
  // A phasor is not an absolute terminal voltage or a power waveform.
  const ac = await simulate(circuit(false), sweep(100))
  assert.deepEqual(
    ac.warnings.map((w) => w.part),
    ['BT1'],
  )
})
