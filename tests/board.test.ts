import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { catalog, makePart } from '../src/catalog'
import { pinAt, terminalAt } from '../src/geometry'
import { kinds, type Circuit } from '../src/types'
import { examples } from '../src/examples'
import { blinker, firstLight, wires } from '../src/examples/starters'
import { simulate } from '../src/engine'
import { levelsFor } from '../src/signals'
import { Assembly } from '../src/board/assembly'
import { frame, home } from '../src/board/frame'
import { createPart, disposeObject, place, setOutput } from '../src/board/parts'
import { panelSize } from '../src/board/perfboard'
import { route } from '../src/board/routing'

test('Every model has finite geometry and follows all four schematic pin orientations', () => {
  for (const kind of kinds) {
    const p = makePart(kind, 'X1', 17, -3)
    const model = createPart(p)
    const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
    assert.ok(size.y > 0.5 && size.y < 8, kind)
    model.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return
      for (const key of ['position', 'normal', 'uv']) {
        const attribute = obj.geometry.getAttribute(key)
        assert.ok(attribute.array.every(Number.isFinite), kind + ' ' + key)
      }
    })
    for (const rotation of [0, 90, 180, 270] as const) {
      const rotated = { ...p, rotation }
      place(model, rotated)
      catalog[kind].pins.forEach((pin, i) => {
        const physical = model.getObjectByName('pin:' + i)!.getWorldPosition(new T.Vector3())
        const logical = pinAt(rotated, i)
        assert.ok(
          physical.distanceTo(new T.Vector3(logical.x, 0, logical.y)) < 1e-7,
          kind + ' ' + rotation + '° ' + pin.name,
        )
      })
    }
    disposeObject(model)
  }
})

test('The two switch contacts and rotary wiper follow the actual settings', () => {
  for (const kind of ['switch', 'spdt', 'pot'] as const) {
    const angle = (value: number) => {
      const model = createPart(makePart(kind, 'X1', 0, 0, { closed: value, position: value }))
      const angle =
        kind === 'pot'
          ? model.getObjectByName('wiper')!.rotation.y
          : model.getObjectByName('lever')!.rotation.z
      disposeObject(model)
      return angle
    }
    assert.ok(angle(0) > 0)
    assert.ok(angle(kind === 'pot' ? 100 : 1) < 0)
  }
})

test('Light and cone models respond to simulation output and return to rest', () => {
  for (const kind of ['led', 'lamp'] as const) {
    const model = createPart(makePart(kind, 'X1', 0, 0))
    const light = model.getObjectByName(kind === 'led' ? 'lens' : 'filament') as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >
    assert.equal(light.material.emissiveIntensity, 0)
    setOutput(model, 0.1)
    const dimmed = light.material.emissiveIntensity
    assert.ok(dimmed > 0)
    setOutput(model, 1)
    assert.ok(light.material.emissiveIntensity > dimmed)
    setOutput(model, 0)
    assert.equal(light.material.emissiveIntensity, 0)
    disposeObject(model)
  }
  const speaker = createPart(makePart('speaker', 'SP1', 0, 0))
  const cone = speaker.getObjectByName('membrane')!
  setOutput(speaker, 1)
  assert.ok(cone.position.y > 0.1)
  const full = cone.position.y
  setOutput(speaker, 0.5)
  assert.equal(cone.position.y, full / 2)
  setOutput(speaker, 0)
  assert.equal(cone.position.y, 0)
  disposeObject(speaker)
})

test('Routing uses explicit connections and respects the implicit common ground', () => {
  const circuit: Circuit = {
    parts: [
      makePart('junction', 'J1', -11, 0),
      makePart('junction', 'J2', 11, 0),
      makePart('timer', 'U1', 0, 0),
      makePart('ground', 'G1', -12, 13),
      makePart('ground', 'G2', 13, 13),
      makePart('ground', 'G3', 24, 13),
    ],
    wires: wires([
      ['J1:0', 'J2:0'],
      ['G1:0', 'G2:0'],
    ]),
  }
  const runs = route(circuit)
  assert.equal(runs.length, 3)
  assert.equal(runs[1].color, runs[2].color)
  assert.equal(runs[2].wire.from, 'G2:0')
  assert.equal(runs[2].wire.to, 'G3:0')
  const blocked = runs[0].points
  assert.ok(blocked.every(([x, y, z]) => Math.abs(x) > 5 || Math.abs(z) > 5.8 || y > 2.5))
  const clear = route({ ...circuit, parts: circuit.parts.filter((p) => p.kind !== 'timer') })[0].points
  assert.ok(clear.every(([, y, z]) => z === 0 && y < 2))
  assert.equal(circuit.wires.length, 2)
})

test('All starter wires follow their endpoints and the board fits mobile and desktop', () => {
  for (const { design } of examples) {
    const jumpers = route(design)
    for (const w of design.wires) {
      const a = terminalAt(design, w.from),
        b = terminalAt(design, w.to)
      const run = jumpers.find((j) => j.wire === w)
      if (a.x === b.x && a.y === b.y) {
        assert.equal(run, undefined)
        continue
      }
      assert.ok(run, design.name + ' ' + w.id)
      assert.ok(run.points.every((v) => v.every(Number.isFinite)))
      const first = run.points[0],
        last = run.points[run.points.length - 1]
      assert.ok(Math.hypot(first[0] - a.x, first[2] - a.y, last[0] - b.x, last[2] - b.y) < 1e-7)
    }
    const panel = panelSize(design, jumpers)
    const camera = new T.OrthographicCamera()
    home(camera, new T.Vector3(), panel)
    for (const [width, height] of [
      [390, 480],
      [648, 550],
      [720, 420],
      [1160, 630],
    ]) {
      frame(camera, panel, width, height)
      for (const x of [-1, 1])
        for (const z of [-1, 1])
          for (const y of [-1.1, 0]) {
            const corner = new T.Vector3(panel.x + (x * panel.w) / 2, y, panel.z + (z * panel.d) / 2).project(
              camera,
            )
            assert.ok(Math.abs(corner.x) < 0.9 && Math.abs(corner.y) < 0.86, design.name)
          }
    }
  }
})

test('Only edited devices rebuild and resource disposal is idempotent across identical inputs', () => {
  const assembly = new Assembly()
  assert.ok(assembly.load(blinker.design))
  assert.equal(assembly.load(structuredClone(blinker.design)), false)
  const old = assembly.models.get('R2')!.group
  const timer = assembly.models.get('U1')!.group
  let disposed = 0
  const firstMesh = old.children.find((obj) => obj instanceof T.Mesh) as T.Mesh
  firstMesh.geometry.addEventListener('dispose', () => disposed++)
  const changed = structuredClone(blinker.design)
  changed.parts.find((p) => p.id === 'R2')!.values.resistance = 22000
  assert.ok(assembly.load(changed))
  assert.equal(disposed, 1)
  assert.equal(assembly.models.get('U1')!.group, timer)
  assert.notEqual(assembly.models.get('R2')!.group, old)
  assert.ok(assembly.update({ D1: 0.6 }))
  assert.equal(assembly.update({ D1: 0.6 }), false)
  assert.ok(assembly.load({ parts: [], wires: [] }))
  assert.equal(assembly.models.size, 0)
  disposeObject(assembly.root)
  assert.equal(disposed, 1)
})

test('A dense board batches repeated packages but still picks their own IDs', () => {
  const assembly = new Assembly()
  const parts = Array.from({ length: 40 }, (_, i) =>
    makePart('timer', 'U' + (i + 1), (i % 8) * 17, Math.floor(i / 8) * 19, {}, i % 2 ? 90 : 0),
  )
  const design = { parts, wires: [] }
  assembly.load(design)
  assembly.root.updateMatrixWorld(true)
  const batches = assembly.root.children.filter((o) => o instanceof T.InstancedMesh)
  assert.ok(batches.length > 0)
  const cast = (x: number, z: number) =>
    assembly.pick(new T.Raycaster(new T.Vector3(x, 22, z), new T.Vector3(0, -1, 0)))
  for (const p of parts) assert.equal(cast(p.x, p.y), p.id)
  assert.equal(cast(-80, 72), null)
  const first = assembly.models.get('U1')!.group
  const geometry = (first.children.find((o) => o instanceof T.Mesh) as T.Mesh).geometry
  let releases = 0
  geometry.addEventListener('dispose', () => releases++)
  assembly.load({ parts: [parts[1]], wires: [] })
  assert.ok(assembly.models.get('U2')!.group.visible)
  assert.equal(cast(parts[0].x, parts[0].y), null)
  assert.equal(cast(parts[1].x, parts[1].y), 'U2')
  assert.equal(releases, 0)
  disposeObject(assembly.root)
  assert.equal(releases, 1)
})

test('A shared model color does not couple independent output levels', () => {
  const assembly = new Assembly()
  assembly.load({ parts: [makePart('led', 'D1', -6, 0), makePart('led', 'D2', 6, 0)], wires: [] })
  assembly.update({ D1: 0.6 })
  const glow = (id: string) => {
    const lens = assembly.models.get(id)!.group.getObjectByName('lens') as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >
    return lens.material.emissiveIntensity
  }
  assert.ok(glow('D1') > 0)
  assert.equal(glow('D2'), 0)
  assembly.update({ D2: 0.8 })
  assert.ok(glow('D2') > 0)
  assert.equal(glow('D1'), 0)
  disposeObject(assembly.root)
})

test('Actual ngspice LED current drives the same lens through switch and resistance edits', async () => {
  const design = structuredClone(firstLight.design)
  const assembly = new Assembly()
  assembly.load(design)
  const led = assembly.models.get('D1')!.group
  const lens = led.getObjectByName('lens') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  const measure = async (closed: number, resistance: number) => {
    design.parts.find((p) => p.id === 'S1')!.values.closed = closed
    design.parts.find((p) => p.id === 'R1')!.values.resistance = resistance
    assembly.load(design)
    const result = await simulate(design, design.analysis)
    assembly.update(levelsFor(design, result, 0))
    assert.equal(assembly.models.get('D1')!.group, led)
    return { current: result.currents.D1[0], brightness: lens.material.emissiveIntensity }
  }
  const bright = await measure(1, 330)
  const dim = await measure(1, 2200)
  const open = await measure(0, 330)
  assert.ok(bright.current > 0.005 && bright.brightness > 1)
  assert.ok(dim.current < bright.current / 3 && dim.brightness < bright.brightness * 0.65)
  assert.ok(open.current < 1e-6 && open.brightness < dim.brightness * 0.01)
  assembly.update(levelsFor(design, undefined, 0))
  assert.equal(lens.material.emissiveIntensity, 0)
  disposeObject(assembly.root)
})

test('Scrubbing across the solved 555 trace turns the 3D LED both on and off', async () => {
  const design = blinker.design
  const result = await simulate(design, design.analysis)
  const assembly = new Assembly()
  assembly.load(design)
  const lens = assembly.models.get('D1')!.group.getObjectByName('lens') as T.Mesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
  const current = result.currents.D1
  const high = current.findIndex((i) => i > 0.005),
    low = current.findIndex((i, n) => i < 1e-7 && n > high)
  assert.ok(high >= 0 && low > high)
  assembly.update(levelsFor(design, result, high))
  assert.ok(lens.material.emissiveIntensity > 1)
  assembly.update(levelsFor(design, result, low))
  assert.ok(lens.material.emissiveIntensity < 0.02)
  disposeObject(assembly.root)
})

test('Crossing jumpers of different spans leave room for both insulating sleeves', () => {
  const parts = [
    makePart('junction', 'J1', -10, 0),
    makePart('junction', 'J2', 10, 0),
    makePart('junction', 'J3', 0, -3),
    makePart('junction', 'J4', 0, 3),
  ]
  const links = wires([
    ['J1:0', 'J2:0'],
    ['J3:0', 'J4:0'],
  ])
  for (const order of [links, [...links].reverse()]) {
    const centers = route({ parts, wires: order }).map((run) =>
      new T.CatmullRomCurve3(run.points.map((v) => new T.Vector3(...v))).getPointAt(0.5),
    )
    assert.ok(centers[0].distanceTo(centers[1]) > 0.37, 'Insulation intersects at the crossing.')
  }
})

test('A backtracked wire bend cannot introduce a zero-length curve or break framing', () => {
  const parts = [makePart('junction', 'J1', 0, 0), makePart('junction', 'J2', 2, 1)]
  const cases = [
    wires([['J1:0', 'J2:0', [1, 0], [0, 0]]]),
    wires([['J1:0', 'J2:0', [1, 1], [0, 0], [0, 0], [0, 1]]]),
    wires([['J1:0', 'J2:0', [0, 3], [2, 3]]]),
  ]
  for (const [i, links] of cases.entries()) {
    const circuit = { parts, wires: links }
    const runs = route(circuit)
    assert.equal(runs.length, 1)
    assert.ok(runs[0].points.every((p) => p.every(Number.isFinite)))
    assert.ok(Object.values(panelSize(circuit, runs)).every(Number.isFinite))
    if (i === 2) assert.ok(runs[0].points.some(([, , z]) => z === 3))
  }
})
