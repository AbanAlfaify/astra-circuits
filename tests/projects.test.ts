import test from 'node:test'
import assert from 'node:assert/strict'
import { makePart as part } from '../src/catalog'
import { blank } from '../src/examples'
import { divider } from '../src/examples/starters'
import {
  deleteProject,
  displayName,
  listProjects,
  parseProject,
  project,
  saveProject,
  serialize,
  sizeLimit,
  start,
} from '../src/projects'

test('tab storage survives disabled localStorage, later recovers and keeps the newest edit', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const items = new Map<string, string>()
  const storage = {
    key: (i: number) => [...items.keys()][i],
    get length() {
      return items.size
    },
    setItem: (k: string, v: string) => {
      items.set(k, v)
    },
    getItem: (k: string) => items.get(k) ?? null,
    removeItem: (k: string) => items.delete(k),
  }
  const setStorage = (source: unknown) =>
    Object.defineProperty(globalThis, 'localStorage', { value: source, configurable: true })
  const saved = project(divider.design)
  setStorage(storage)
  assert.equal(saveProject(saved), true)
  const changed = { ...saved, design: { ...saved.design, name: 'My edited divider' } }
  setStorage({
    ...storage,
    get length() {
      return items.size
    },
    setItem: () => {
      throw Error('Quota')
    },
  })
  assert.equal(saveProject(changed), false)
  assert.deepEqual(
    listProjects().map((p) => p.design.name),
    ['My edited divider'],
  )
  Object.defineProperty(globalThis, 'localStorage', {
    get() {
      throw Error('Not available')
    },
    configurable: true,
  })
  const other = project(blank('Another design'))
  assert.equal(saveProject(other), false)
  assert.equal(listProjects().length, 2)
  assert.deepEqual(listProjects().find((p) => p.id === changed.id)?.design, changed.design)
  deleteProject(other.id)
  setStorage(storage)
  assert.equal(saveProject(changed), true)
  // start() only needs a URL fragment. Use an empty one in Node.
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', { value: { hash: '' }, configurable: true })
  try {
    assert.deepEqual(start().record.design, changed.design)
  } finally {
    if (prev) Object.defineProperty(globalThis, 'location', prev)
    else Reflect.deleteProperty(globalThis, 'location')
  }
  deleteProject(saved.id)
  assert.equal(listProjects().length, 0)
})
test('pasted tabs are normalized before saving a project or a channel name', () => {
  const d = {
    ...divider.design,
    name: displayName(' My\tcircuit '),
    channels: [{ positive: 'TP1:0', label: displayName('Voltage\tpoint') }],
  }
  const result = parseProject(serialize(d))
  assert.equal(result.name, 'My circuit')
  assert.equal(result.channels[0].label, 'Voltage point')
})
test('even a large complete export can be opened within the import size cap', () => {
  const d = blank('Many resistors')
  d.parts.push(part('battery', 'BT1', -4100, -3950), part('ground', 'GND1', -3980, -4050))
  for (let i = 1; i <= 198; i++) d.parts.push(part('resistor', 'R' + i, -3900 + i * 12, -4330))
  function link(from: string, to: string) {
    const via = Array.from({ length: 30 }, (_, i) => ({
      x: -4100 + Math.ceil(i / 2),
      y: -4000 + Math.floor(i / 2),
    }))
    d.wires.push({ id: 'W' + (d.wires.length + 1), from, to, color: '#123456', via })
  }
  link('GND1:0', 'BT1:1')
  for (let i = 1; i <= 198; i++) {
    link('BT1:0', 'R' + i + ':0')
    link('GND1:0', 'R' + i + ':1')
  }
  for (let i = 1; d.wires.length < 500; i++) link('R' + i + ':1', 'R' + (i + 1) + ':1')
  assert.ok(JSON.stringify(d, null, 2).length > sizeLimit)
  const output = serialize(d)
  assert.ok(Buffer.byteLength(output) < sizeLimit)
  assert.deepEqual(parseProject(output), d)
})
