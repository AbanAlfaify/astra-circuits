import assert from 'node:assert/strict'
import { test } from 'node:test'
import { simulate } from '../src/engine'
import { advanced } from '../src/examples/advanced'
import { pathFor, terminals } from '../src/geometry'
import type { SimResult } from '../src/types'

async function run(name: string, edits: Record<string, Record<string, number>> = {}) {
  const design = structuredClone(advanced.find((e) => e.design.name === name)?.design)
  assert.ok(design, name)
  for (const [id, values] of Object.entries(edits)) {
    const part = design.parts.find((p) => p.id === id)
    assert.ok(part, id)
    for (const key of Object.keys(values)) assert.ok(key in part.values, key)
    Object.assign(part.values, values)
  }
  const result = await simulate(design, design.analysis)
  assert.ok(result.axis.length && result.axis.every(Number.isFinite), name)
  for (const channel of design.channels) {
    const series = channel.current
      ? result.currents[channel.positive.split(':')[0]]
      : result.voltages[channel.positive]
    assert.equal(series.length, result.axis.length, channel.label)
    assert.ok(series.every(Number.isFinite), channel.label)
    if (channel.negative) assert.ok(result.voltages[channel.negative].every(Number.isFinite))
  }
  return result
}

function near(value: number, target: number, tolerance: number) {
  assert.ok(
    Math.abs(value - target) <= tolerance,
    'Expected ' + target + ' ± ' + tolerance + ', got ' + value,
  )
}

function span(values: Float64Array) {
  return Math.max(...values) - Math.min(...values)
}

test('all example pins are connected and wires meet only at terminals', () => {
  for (const { design } of advanced) {
    const wired = new Set(design.wires.flatMap((w) => [w.from, w.to]))
    const occupied = new Set<string>()
    function mark(x: number, y: number) {
      const key = x + ',' + y
      assert.ok(!occupied.has(key), design.name + ' has an overlap at ' + key)
      occupied.add(key)
    }
    for (const pin of terminals(design)) {
      assert.ok(wired.has(pin.ref), design.name + ' has an open pin ' + pin.ref)
      mark(pin.x, pin.y)
    }
    // Walk all interior grid points, counting each bend once and leaving the two endpoints free.
    for (const wire of design.wires) {
      const points = pathFor(design, wire)
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i]
        const dx = b.x - a.x,
          dy = b.y - a.y
        assert.ok((dx === 0) !== (dy === 0), design.name + ' invalid segment on ' + wire.id)
        for (let j = i === 1 ? 1 : 0; j < Math.abs(dx || dy); j++) {
          mark(a.x + j * Math.sign(dx), a.y + j * Math.sign(dy))
        }
      }
    }
  }
})

test('the volume knob increases speaker current', async () => {
  const quiet = await run('Volume knob')
  const loud = await run('Volume knob', { P1: { position: 75 } })
  assert.ok(span(quiet.currents.SP1) > 0.01)
  assert.ok(span(loud.currents.SP1) > 2 * span(quiet.currents.SP1))
})

test('the night light turns off in daylight', async () => {
  const dark = await run('Automatic night light')
  const bright = await run('Automatic night light', { LDR1: { lux: 500 } })
  assert.ok(dark.currents.D1[0] > 1e-3)
  assert.ok(Math.abs(bright.currents.D1[0]) < 1e-6)
})

test('the transistor switches LED current for the selected fraction of each cycle', async () => {
  for (const duty of [35, 80]) {
    const { axis, currents } = await run('Transistor LED dimmer', duty === 35 ? {} : { V1: { duty } })
    // The transient solver takes shorter steps at edges. Integrate elapsed time, not sample counts.
    let on = 0
    for (let i = 1; i < axis.length; i++) {
      if (currents.D1[i] > 1e-3) on += axis[i] - axis[i - 1]
    }
    near((100 * on) / axis[axis.length - 1], duty, 3)
  }
})

test('either staircase switch changes the LED state', async () => {
  for (const a of [0, 1])
    for (const b of [0, 1]) {
      const edits = a === 1 && b === 0 ? undefined : { S1: { position: a }, S2: { position: b } }
      const result = await run('Staircase switches', edits)
      near(result.voltages['U1:2'][0], a === b ? 0 : 5, 0.1)
      assert.equal(result.currents.D1[0] > 1e-3, a !== b)
    }
})

test('the MOSFET pulls the drain low only with enough gate voltage', async () => {
  const { voltages } = await run('MOSFET inverter')
  const gate = voltages['M1:1'],
    drain = voltages['TP1:0']
  assert.ok(drain[gate.indexOf(Math.min(...gate))] > 4.9)
  assert.ok(drain[gate.indexOf(Math.max(...gate))] < 0.5)
  const shifted = await run('MOSFET inverter', { V1: { offset: -1.5 } })
  assert.ok(Math.min(...shifted.voltages['TP1:0']) > 4.9)
})

test('the half adder adds all four input combinations and equal inputs always give zero sum', async () => {
  for (const frequency of [50, 100]) {
    const { axis, voltages } = await run('Binary half adder', frequency === 50 ? {} : { V2: { frequency } })
    const seen = new Set<string>()
    for (let i = 0; i < axis.length; i++) {
      // Ignore switching edges spaced in 5 ms increments.
      const phase = axis[i] % 0.005
      if (phase < 0.0001 || phase > 0.0049) continue
      const a = Number(voltages['V1:0'][i] > 2.5),
        b = Number(voltages['V2:0'][i] > 2.5)
      seen.add(String(a) + b)
      near(voltages['U1:2'][i], 5 * (a ^ b), 0.1)
      near(voltages['U2:2'][i], 5 * (a & b), 0.1)
    }
    assert.equal(seen.size, frequency === 50 ? 4 : 2)
  }
})

test('the bridge rectifies both half cycles and the larger capacitor reduces ripple', async () => {
  const plain = await run('Bridge rectifier')
  const smooth = await run('Bridge rectifier', { C1: { capacitance: 100e-6 } })
  const output = plain.voltages['R1:0']
  const input = plain.voltages['V1:0'].map((v, i) => v - plain.voltages['V1:1'][i])
  assert.ok(Math.min(...output) > -1e-3)
  for (const peak of [Math.min(...input), Math.max(...input)]) {
    near(Math.abs(peak), 6, 0.01)
    near(output[input.indexOf(peak)], 4.5, 1)
  }
  const ripple = (r: SimResult) => span(r.voltages['R1:0'].slice(r.axis.findIndex((t) => t > 0.02)))
  assert.ok(ripple(smooth) < 0.5 * ripple(plain))
})

test('quadrupling the capacitance halves the resonant frequency', async () => {
  for (const capacitance of [1e-6, 4e-6]) {
    const result = await run('Frequency selector', capacitance === 1e-6 ? {} : { C1: { capacitance } })
    const imaginary = result.imaginaryVoltages?.['R1:0']
    assert.ok(imaginary)
    const amplitude = result.voltages['R1:0'].map((v, i) => Math.hypot(v, imaginary[i]))
    const peak = Math.max(...amplitude)
    near(peak, 22 / (22 + 4), 0.01)
    const predicted = 1 / (2 * Math.PI * Math.sqrt(0.01 * capacitance))
    near(result.axis[amplitude.indexOf(peak)], predicted, predicted * 0.04)
  }
})

test('the lamp loses regulation when the battery falls below the dropout margin', async () => {
  const full = await run('Regulated lamp')
  const low = await run('Regulated lamp', { BT1: { voltage: 5.5 } })
  near(full.voltages['LA1:0'][0], 5, 0.05)
  near(low.voltages['LA1:0'][0], 3.5, 0.05)
})

test('the relay needs a closed switch and enough coil voltage', async () => {
  const closed = await run('Relay control')
  const open = await run('Relay control', { S1: { closed: 0 } })
  const weak = await run('Relay control', { BT1: { voltage: 2 } })
  near(closed.voltages['LA1:0'][0], 12, 0.2)
  near(open.voltages['LA1:0'][0], 0, 0.01)
  near(weak.voltages['LA1:0'][0], 0, 0.01)
})

test('the temperature bridge balances at 25 °C', async () => {
  const difference = (r: SimResult) => r.voltages['R2:0'][0] - r.voltages['RT1:0'][0]
  assert.ok(difference(await run('Temperature bridge')) > 0.5)
  near(difference(await run('Temperature bridge', { RT1: { temperature: 25 } })), 0, 1e-3)
})

test('the feedback resistor controls non-inverting gain', async () => {
  const gain = (r: SimResult) => span(r.voltages['U1:2']) / span(r.voltages['V1:0'])
  near(gain(await run('Threefold amplifier')), 3, 0.06)
  near(gain(await run('Threefold amplifier', { R2: { resistance: 10e3 } })), 2, 0.04)
})
