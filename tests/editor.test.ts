import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  addPart,
  addWire,
  reduce,
  remove,
  timeline,
  movePart,
  replacePart,
  rotated,
  splitWire,
  withChannel,
} from '../src/editor'
import { makePart, paletteOrder } from '../src/catalog'
import { pathFor, pinAt } from '../src/geometry'
import { linkedProject, fromHash, shareHash, validate, parseProject } from '../src/projects'
import { format, parseNumber } from '../src/units'
import { examples, blank } from '../src/examples'
import { blinker, divider } from '../src/examples/starters'
import { kinds } from '../src/types'
import { simulate } from '../src/engine'
import { renderAudio, summarize, trace, csv } from '../src/signals'

test('all gallery entries have an image and every example survives file and share round trips', () => {
  assert.deepEqual([...paletteOrder].sort(), [...kinds].sort())
  for (const k of kinds) assert.ok(existsSync('public/parts/' + k + '.webp'), k)
  assert.ok(examples.length >= 18)
  for (const { design } of examples) {
    const encoded = shareHash(design)
    assert.ok(encoded.length < 2000)
    assert.deepEqual(fromHash(encoded), design)
    assert.deepEqual(parseProject(JSON.stringify(design)), design)
  }
})
test('open links in the chosen view while keeping older schematic snapshots intact', () => {
  const edited = structuredClone(divider.design)
  edited.parts.find((p) => p.id === 'R2')!.values.resistance = 2000
  const basic = shareHash(edited)
  const board = shareHash(edited, true)
  assert.deepEqual(fromHash(board), edited)
  assert.deepEqual(linkedProject(board)?.record.design, edited)
  assert.equal(linkedProject(board)?.board, true)
  assert.equal(linkedProject(basic)?.board, false)
  assert.equal(linkedProject('#example=Blinking%20LED&view=3d')?.record.example, 'Blinking LED')
  assert.equal(linkedProject('#example=Blinking%20LED&view=3d')?.board, true)
  assert.equal(linkedProject('#example=AM%20radio')?.board, false)
  assert.equal(linkedProject('#example=missing&view=3d'), undefined)
  assert.throws(() => linkedProject(board + '&view=3d'), /incomplete/)
})

test('malformed project, missing pins, modified payload and impossible component values are rejected', () => {
  const d = divider.design
  assert.throws(() => parseProject('{"version":'), /JSON/)
  assert.throws(() => validate({ ...d, parts: [...d.parts, d.parts[1]] }), /Duplicate/)
  assert.throws(() => validate({ ...d, wires: [{ from: 'BT1:0', to: 'R1:2', id: 'W3' }] }), /missing pin/)
  assert.throws(() => validate({ ...d, parts: [{ ...d.parts[0], values: { voltage: NaN } }] }), /Invalid/)
  assert.throws(() => validate({ ...d, parts: [{ ...d.parts[0], kind: 'constructor' }] }), /Unknown/)
  assert.throws(() => validate({ ...d, channels: [{ positive: 'TP1:0', current: true }] }), /current probe/)
  assert.throws(
    () => validate({ ...d, wires: [{ ...d.wires[0], via: Array(31).fill({ x: 0, y: 0 }) }] }),
    /bends/,
  )
  assert.throws(() => validate({ ...d, version: 2 }), /version/)
  const link = shareHash(d)
  assert.throws(() => fromHash(link.slice(0, -5) + 'aaa'), /incomplete/)
  assert.throws(() => fromHash('#c=' + 'a'.repeat(32000)), /unsupported/)
  assert.equal(fromHash('#other'), undefined)
  assert.equal(d.parts[0].values.voltage, 5)
})
test('blank to real DC loop, remove a wire, undo and redo', async () => {
  let d = blank()
  for (const part of [
    makePart('battery', 'BT1', -6, 0, {}, 90),
    makePart('resistor', 'R1', 6, 0, {}, 90),
    makePart('ground', 'GND1', 0, 7),
  ])
    d = addPart(d, part)
  d = addWire(d, 'BT1:0', 'R1:0')
  d = addWire(d, 'R1:1', 'GND1:0', [{ x: 6, y: 7 }])
  d = addWire(d, 'GND1:0', 'BT1:1', [{ x: -6, y: 7 }])
  d = withChannel(d, { positive: 'R1:0', current: true })
  assert.throws(() => addWire(d, 'BT1:0', 'R1:0'), /already connected/)
  assert.throws(() => addWire(d, 'BT1:0', 'BT1:0'), /different/)
  const solved = await simulate(d, d.analysis)
  assert.ok(Math.abs(solved.currents.R1[0] - 0.005) < 1e-8)
  let t = reduce(timeline(d), { type: 'commit', design: remove(d, 'W1'), time: 0 })
  await assert.rejects(() => simulate(t.current, d.analysis), /Connect/)
  t = reduce(t, { type: 'undo' })
  assert.deepEqual(t.current, d)
  t = reduce(t, { type: 'redo' })
  assert.equal(t.current.wires.length, 2)
  const deleted = remove(d, 'R1')
  assert.equal(deleted.wires.length, 1)
  assert.equal(deleted.channels.length, 0)
})
test('parameter changes have a numerical effect and share a single undo step during a drag', async () => {
  const d = divider.design,
    r = d.parts.find((p) => p.id === 'R2')!
  let t = timeline(d)
  for (const resistance of [1200, 1400, 1600, 1800, 2000]) {
    t = reduce(t, {
      type: 'commit',
      time: resistance,
      group: r.id,
      design: replacePart(d, { ...r, values: { resistance } }),
    })
  }
  const result = await simulate(t.current, d.analysis)
  assert.ok(Math.abs(result.voltages['TP1:0'][0] - 10 / 3) < 1e-6)
  assert.equal(reduce(t, { type: 'undo' }).current, d)
})
test('inserting a tap and moving and rotating a part keep the same electrical nodes', async () => {
  const d = divider.design,
    w = d.wires[0]
  const cut = splitWire(d, w, { x: -7, y: -12 })
  assert.equal(cut.design.wires.length, d.wires.length + 1)
  assert.deepEqual(pathFor(cut.design, cut.design.wires.at(-2)!).at(-1), { x: -7, y: -12 })
  const probe = makePart('probe', 'TP2', -7, -19)
  const wired = addWire(addPart(cut.design, probe), 'TP2:0', cut.ref)
  const supply = rotated({ ...d.parts[0], x: -17, y: 5 })
  const moved = movePart(wired, supply)
  const first = moved.wires.find((x) => x.from === 'BT1:0')!
  assert.deepEqual(pathFor(moved, first)[0], pinAt(supply, 0))
  const result = await simulate(validate(moved), d.analysis)
  assert.equal(result.voltages['TP2:0'][0], 5)
  assert.equal(result.voltages['TP1:0'][0], 2.5)
})
test('engineering units keep their prefixes and reject unsupported suffixes', () => {
  assert.equal(format(0.000000033, 'F'), '33 nF')
  assert.equal(format(10000, 'Ω'), '10 kΩ')
  assert.equal(parseNumber('0.033µF', 'F', 1e-9), 33e-9)
  assert.equal(parseNumber('4.7k', 'Ω', 1), 4700)
  assert.equal(parseNumber('2MΩ', 'Ω', 1e3), 2e6)
  assert.equal(parseNumber('3m', 'V', 1e3), 0.003)
  assert.equal(parseNumber('2.6 V', 'V', 0.001), 2.6)
  assert.equal(parseNumber('100', 's', 1e-3), 0.1)
  assert.ok(isNaN(parseNumber('100F', 'V')))
  assert.ok(isNaN(parseNumber('10k', '%')))
})
test('adaptive time steps yield the integral of a ramp and an audible 1 kHz tone', () => {
  const ramp = summarize(
    new Float64Array([0, 0.005, 0.09, 0.75, 1]),
    new Float64Array([0, 0.005, 0.09, 0.75, 1]),
  )
  assert.ok(Math.abs(ramp.rms - 1 / Math.sqrt(3)) < 1e-8)
  const axis = Float64Array.from({ length: 10001 }, (_, i) => 1e-2 * (i / 1e4) ** 1.5)
  const tone = axis.map((t) => 0.05 * Math.sin(2 * Math.PI * t * 1000) + 0.1)
  const samples = renderAudio(axis, tone, 'A')
  assert.equal(samples.length, 480)
  assert.ok(Math.max(...samples) > 0.49 && Math.max(...samples) <= 0.5)
  assert.equal(samples.filter((v, i) => v > 0 && samples[i - 1] <= 0).length, 9)
  assert.ok(Math.abs(samples.reduce((a, b) => a + b, 0)) < 1e-6)
  const quieter = renderAudio(
    axis,
    tone.map((v) => v / 2),
    'A',
  )
  assert.ok(Math.abs(quieter[10] / samples[10] - 0.5) < 0.001)
  assert.ok(
    renderAudio(
      axis,
      axis.map(() => 2),
      'V',
    ).every((a) => Math.abs(a) < 1e-9),
  )
})
test('transient cursor data and CSV come from the real SPICE calculation', async () => {
  const d = blinker.design,
    r = await simulate(d, d.analysis)
  const signal = trace(r, d.channels[0])
  assert.ok(signal.max > 4.8 && signal.min < 0.01)
  assert.ok(Math.abs(signal.freq - 5.83) < 0.02, 'reject the long startup interval and count steady pulses')
  const lines = csv(d, r).split('\r\n')
  assert.equal(lines.length, r.axis.length + 1)
  assert.deepEqual(lines[24].split(',').map(Number), [
    r.axis[23],
    r.voltages['U1:2'][23],
    r.voltages['C1:0'][23],
  ])
})
