import { test } from 'node:test'
import assert from 'node:assert/strict'
import { divider, lowPass, blinker } from '../../src/examples/starters'
import { radio } from '../../src/examples/radio'
import { nearest, signal, audioLoop } from '../../src/signals'
import { run } from './worker'

test('the production worker preserves shared nodes and solved voltages in transit', async () => {
  const d = structuredClone(divider.design)
  const { result: r, error } = await run(d)
  assert.ok(r, error)
  assert.equal(r.voltages['J1:0'], r.voltages['TP1:0'])
  assert.ok(Math.abs(r.voltages['TP1:0'][0] - 2.5) < 0.000001)
  d.parts.find((p) => p.id === 'R2')!.values.resistance = 2000
  const next = await run(d)
  assert.ok(next.result, next.error)
  const v = next.result.voltages['TP1:0'][0]
  assert.ok(Math.abs(v - 10 / 3) < 0.000001)
  console.log('Divider ' + r.voltages['TP1:0'][0].toFixed(3) + ' V to ' + v.toFixed(3) + ' V')
})
test('an incomplete netlist returns an actionable error and no measurements', async () => {
  const d = structuredClone(divider.design)
  d.wires = d.wires.filter((w) => w.id !== 'W1')
  const data = await run(d)
  assert.match(data.error ?? '', /Connect BT1/)
  assert.equal(data.result, undefined)
  console.log('Missing connection at ' + data.error!.split(' ')[1] + ', result ' + String(data.result))
})
test('a filter sweep transfers real and imaginary components at the cutoff', async () => {
  const d = structuredClone(lowPass.design)
  const cutoff = 1 / (2 * Math.PI * 1000 * 1e-7)
  d.analysis.startHz = cutoff * 0.9
  d.analysis.endHz = cutoff * 1.1
  const { result: r, error } = await run(d)
  assert.ok(r, error)
  const i = nearest(r.axis, cutoff)
  const x = signal(r, d.channels[0])[i],
    y = signal(r, d.channels[0], true)[i]
  assert.ok(Math.abs(x - 0.5) < 0.0001)
  assert.ok(Math.abs(y + 0.5) < 0.0001)
  console.log(
    'Filter ' +
      (20 * Math.log10(Math.hypot(x, y))).toFixed(2) +
      ' dB at ' +
      ((Math.atan2(y, x) * 180) / Math.PI).toFixed(1) +
      ' degrees',
  )
})
test('the production timer and AM receiver transfer finite transient and audio data', async () => {
  const timer = structuredClone(blinker.design)
  timer.analysis.duration = 0.6
  const { result: r, error } = await run(timer)
  assert.ok(r, error)
  const y = r.currents.D1
  const edges = y.filter((v, i) => i > 0 && v > 0.004 && y[i - 1] < 0.004)
  assert.equal(edges.length, 4)
  const d = structuredClone(radio.design)
  d.parts[0].values.message = 1500
  const am = await run(d)
  assert.ok(am.result, am.error)
  const { samples, playbackRate } = audioLoop(d, am.result, d.channels[0])
  assert.ok(samples.every(Number.isFinite))
  const crossings = samples.filter((v, i) => v >= 0 && samples[(i + samples.length - 1) % samples.length] < 0)
  const hz = (crossings.length * 48000 * playbackRate) / samples.length
  assert.equal(hz, 1500)
  console.log('Timer edges ' + edges.length + ', AM playback ' + hz + ' Hz')
})
