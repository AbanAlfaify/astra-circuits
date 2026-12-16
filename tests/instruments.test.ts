import test from 'node:test'
import assert from 'node:assert/strict'
import { makePart } from '../src/catalog'
import { simulate } from '../src/engine'
import { blank, examples } from '../src/examples'
import { wires } from '../src/examples/starters'
import { trace, audioLoop, partReading, isBranch, renderAudio, signal } from '../src/signals'

test('only two-terminal branches show power, including when a powered gate has two pins', async () => {
  for (const kind of ['not', 'buffer'] as const) {
    const gate = makePart(kind, 'U1', 2, 0)
    const d = {
      ...blank(),
      parts: [
        makePart('dc', 'V1', -10, 0, { voltage: kind === 'not' ? 0 : 5 }),
        gate,
        makePart('resistor', 'R1', 10, 0),
        makePart('ground', 'GND1', 0, 10),
      ],
      wires: wires([
        ['V1:0', 'U1:0'],
        ['U1:1', 'R1:0'],
        ['V1:1', 'GND1:0'],
        ['R1:1', 'GND1:0'],
      ]),
    }
    const r = await simulate(d, d.analysis)
    assert.equal(isBranch(gate), false)
    assert.equal(partReading(gate, r, 0).power, undefined)
    assert.ok(Math.abs(r.currents.R1[0] - 0.0049505) < 1e-7)
    assert.ok(Math.abs(partReading(d.parts[2], r, 0).power! - 0.02451) < 1e-5)
  }
})

// Inspect the spectrum of the repeated playback buffer at its real loop duration.
function peak(samples: Float32Array, playbackRate: number) {
  let largest = 0,
    frequency = 0
  const fundamental = (48000 * playbackRate) / samples.length
  for (let k = 1; k <= Math.min(samples.length / 2, Math.ceil(21000 / fundamental)); k++) {
    let x = 0,
      y = 0
    for (let i = 0; i < samples.length; i++) {
      const angle = (2 * Math.PI * i * k) / samples.length
      x += samples[i] * Math.cos(angle)
      y += samples[i] * Math.sin(angle)
    }
    const amp = (2 * Math.hypot(x, y)) / samples.length
    if (amp > largest) {
      largest = amp
      frequency = k * fundamental
    }
  }
  assert.ok(largest > 0.003)
  return frequency
}
test('the knob reproduces the selected pitch, including a 440 Hz, 4.4-cycle recording', async () => {
  for (const [frequency, duration] of [
    [440, 0.01],
    [440, 0.025],
    [723, 0.012],
    [8000, 0.00025],
    [10000, 0.00025],
    [14000, 0.0002],
    [100, 0.012],
  ]) {
    const d = structuredClone(examples.find((e) => e.design.name === 'Volume knob')!.design)
    d.analysis.duration = duration
    d.parts.find((p) => p.kind === 'sine')!.values.frequency = frequency
    const r = await simulate(d, d.analysis)
    const c = d.channels.find((ch) => ch.label === 'Speaker')!
    if (duration === 0.01) {
      const old = renderAudio(r.axis, signal(r, c), 'V')
      assert.ok(Math.abs(peak(old, 1) - 400) < 0.01, 'an untrimmed loop produces the wrong pitch')
    }
    const { samples, playbackRate } = audioLoop(d, r, c)
    assert.ok(Math.abs(peak(samples, playbackRate) - frequency) < 0.01, 'pitch at ' + frequency + ' Hz')
    if (frequency === 8000) assert.equal(samples.length, 12)
  }
})

test('a 555 rate needs repeated edges, and both traces show the settled rate across an R2 change', async () => {
  const d = structuredClone(examples.find((e) => e.design.name === 'Blinking LED')!.design)
  const r2 = d.parts.find((p) => p.id === 'R2')!
  r2.values.resistance = 22000
  const start = await simulate(d, { ...d.analysis, duration: 0.6 })
  assert.equal(trace(start, d.channels[0]).freq, 0, 'one interval including startup is insufficient')
  for (const resistance of [10000, 22000]) {
    r2.values.resistance = resistance
    const solved = await simulate(d, d.analysis)
    const expected = 1 / (Math.LN2 * (4700 + 2 * resistance) * 1e-5)
    for (const ch of d.channels) {
      const hz = trace(solved, ch).freq
      assert.ok(
        Math.abs(hz / expected - 1) < 0.015,
        ch.label + ' at ' + resistance + ' measured ' + hz + ' Hz',
      )
    }
  }
})
