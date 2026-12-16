import assert from 'node:assert/strict'
import test from 'node:test'
import { compile } from '../src/engine/compile'
import { parsePlot } from '../src/engine/runtime'
import { divider } from '../src/examples/starters'

// Minimal binary-format fixtures isolate validation of incomplete solver output.
// All electrical tests in engine.test.ts use the actual ngspice Wasm module.
const plan = compile(divider.design, { ...divider.design.analysis, mode: 'tran', duration: 0.002 })
const columns = ['time', 'v(n1)', 'v(n2)', 'i(v_bt1)', 'i(vsense_r1)', 'i(vsense_r2)']

function plot(time: number[], names = columns): Uint8Array {
  const text = [
    'Title: Test plot',
    'Plotname: Transient Analysis',
    'Flags: real',
    'No. Variables: ' + names.length,
    'No. Points: ' + time.length,
    'Variables:',
    ...names.map((name, i) =>
      [i, name, i === 0 ? 'time' : name[0] === 'v' ? 'voltage' : 'current'].join('\t'),
    ),
    'Binary:',
    '',
  ].join('\n')
  const header = new TextEncoder().encode(text)
  const data = new Uint8Array(header.length + time.length * names.length * 8)
  data.set(header)
  const view = new DataView(data.buffer, header.length)
  time.forEach((t, i) => view.setFloat64(i * names.length * 8, t, true))
  return data
}

test('plot parser handles views with a nonzero byte offset and retains shared nodes', () => {
  const valid = plot([0, 0.001, 0.002])
  const envelope = new Uint8Array(valid.length + 12)
  envelope.set(valid, 6)
  const r = parsePlot(envelope.subarray(6, -6), plan)
  assert.deepEqual(r.axis, Float64Array.of(0, 0.001, 0.002))
  assert.equal(r.voltages['R2:0'], r.voltages['R1:1'])
})

test('plot parser refuses missing or duplicated columns, NaNs and partial data', () => {
  const valid = plot([0, 0.001, 0.002])
  const nan = valid.slice()
  new DataView(nan.buffer).setFloat64(nan.length - 8, NaN, true)
  assert.throws(() => parsePlot(nan, plan), /stable solution/)
  for (const bad of [
    valid.slice(0, 100),
    valid.slice(0, -8),
    plot([0, 0.001, 0.002], columns.slice(0, -1)),
    plot([0, 0.001, 0.002], [...columns, 'v(n2)']),
    plot([0, 0.001]),
    plot([0, 0.001, 0.001, 0.002]),
    plot([0, 0.001, 0.0005, 0.002]),
    plot([0.001, 0.002]),
    plot([]),
  ])
    assert.throws(() => parsePlot(bad, plan), /complete waveform/)
})
