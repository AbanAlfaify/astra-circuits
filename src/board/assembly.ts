import * as T from 'three'
import { catalog } from '../catalog'
import { pinAt } from '../geometry'
import type { Circuit, Part } from '../types'
import { panelSize, perfboard } from './perfboard'
import { createPart, disposeObject, place, setOutput } from './parts'
import { footprint, jacketRadius, route } from './routing'
import { finish, mesh, tube, up } from './shapes'

function base(circuit: Circuit) {
  const wires = route(circuit)
  const panel = panelSize(circuit, wires)
  const surface = perfboard(circuit, panel)
  const group = new T.Group()
  group.add(surface)
  const colors = new Map<number, T.MeshStandardMaterial>()
  for (const { points, color, wire } of wires) {
    let sleeve = colors.get(color)
    if (!sleeve) {
      sleeve = finish(color, 0.39, 0.06)
      colors.set(color, sleeve)
    }
    const dense = wires.length > 100
    const steps = Math.min(dense ? 80 : 128, points.length * (dense ? 3 : 4))
    const jumper = tube(group, points, jacketRadius, sleeve, steps, dense ? 7 : 10)
    jumper.name = wire.id
  }
  return { group, panel }
}

function brackets() {
  const g = new T.Group()
  const white = new T.MeshBasicMaterial({ color: 0x86ffdd, toneMapped: false })
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const arc = new T.RingGeometry(0.66, 0.845, 10, 1, Math.atan2(-b, a) - Math.PI / 4, Math.PI / 2)
      const corner = mesh(g, arc, white, [a, 0.08, b], up, false)
      corner.receiveShadow = false
    }
  g.visible = false
  return g
}

type Model = { part: Part; key: string; group: T.Group; level: number; bounds: T.Box3 }
const dynamic = (p: Part) => p.kind === 'led' || p.kind === 'lamp' || p.kind === 'speaker'

export class Assembly {
  readonly root = new T.Group()
  readonly models = new Map<string, Model>()
  private outputModels: Model[] = []
  private templates = new Map<string, T.Group>()
  private batches: T.InstancedMesh[] = []
  private marker = brackets()
  private base?: ReturnType<typeof base>
  private layout = ''

  constructor() {
    this.root.add(this.marker)
  }

  get panel() {
    return this.base!.panel
  }

  // Repeated packages share resources. On large boards render them in batches,
  // retaining their original groups as independent raycast targets.
  private batch(groups: Map<string, T.Group[]>) {
    for (const batch of this.batches) {
      this.root.remove(batch)
      batch.dispose()
    }
    this.batches = []
    const matrix = new T.Matrix4()
    for (const items of groups.values()) {
      const batched = items.length >= 4 && this.models.size > 36
      for (const item of items) {
        item.visible = !batched
        if (batched) item.updateMatrixWorld(true)
      }
      if (!batched) continue
      const inverse = items[0].matrixWorld.clone().invert()
      items[0].traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        const local = new T.Matrix4().multiplyMatrices(inverse, obj.matrixWorld)
        const batch = new T.InstancedMesh(obj.geometry, obj.material, items.length)
        batch.castShadow = obj.castShadow
        batch.receiveShadow = obj.receiveShadow
        batch.renderOrder = obj.renderOrder
        items.forEach((item, i) => batch.setMatrixAt(i, matrix.multiplyMatrices(item.matrix, local)))
        this.root.add(batch)
        this.batches.push(batch)
      })
    }
  }

  private remove(model: Model) {
    this.root.remove(model.group)
    if (dynamic(model.part)) disposeObject(model.group)
  }

  // Value edits rebuild only the changed device. Changing topology also replaces
  // the printed board and jumpers while keeping unaffected package geometries.
  load(circuit: Circuit) {
    const layout = JSON.stringify([
      circuit.parts.map((p) => [p.id, p.kind, p.x, p.y, p.rotation]),
      circuit.wires,
    ])
    let changed = false
    if (this.layout !== layout) {
      const next = base(circuit)
      if (this.base) {
        this.root.remove(this.base.group)
        disposeObject(this.base.group)
      }
      this.base = next
      this.root.add(next.group)
      this.layout = layout
      changed = true
    }
    const ids = new Set(circuit.parts.map((p) => p.id))
    for (const [id, model] of this.models) {
      if (!ids.has(id)) {
        this.remove(model)
        this.models.delete(id)
      }
    }
    const groups = new Map<string, T.Group[]>()
    for (const part of circuit.parts) {
      const key = JSON.stringify([part.kind, part.values])
      let model = this.models.get(part.id)
      if (model?.key !== key) {
        if (model) this.remove(model)
        const group = this.templates.get(key)?.clone() ?? createPart(part)
        group.userData.partId = group.name = part.id
        model = { part, key, group, level: 0, bounds: new T.Box3() }
        this.models.set(part.id, model)
        this.root.add(model.group)
        changed = true
      }
      model.part = part
      place(model.group, part)
      const { x, y, w, d, height } = footprint(part)
      model.bounds.set(new T.Vector3(x - w, 0, y - d), new T.Vector3(x + w, height, y + d))
      catalog[part.kind].pins.forEach((_, i) => {
        const pin = pinAt(part, i)
        model.bounds.expandByPoint(new T.Vector3(pin.x, 0, pin.y))
      })
      model.bounds.expandByScalar(0.51)
      if (!dynamic(part)) {
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key)!.push(model.group)
        this.templates.set(key, model.group)
      }
    }
    if (changed) {
      this.batch(groups)
      for (const [key, template] of this.templates) {
        if (!groups.has(key)) {
          disposeObject(template)
          this.templates.delete(key)
        }
      }
    }
    this.outputModels = Array.from(this.models.values()).filter((model) => dynamic(model.part))
    return changed
  }

  pick(ray: T.Raycaster): string | null {
    const targets: T.Group[] = []
    for (const model of this.models.values()) {
      if (ray.ray.intersectsBox(model.bounds)) targets.push(model.group)
    }
    const hit = ray.intersectObjects(targets, true)[0]
    let current: T.Object3D | null = hit?.object
    while (current) {
      const id = current.userData.partId
      if (typeof id === 'string') return id
      current = current.parent
    }
    return null
  }

  select(id: string | null) {
    const model = id ? this.models.get(id) : null
    this.marker.visible = Boolean(model)
    if (!model) return
    const { x, y, w, d } = footprint(model.part)
    this.marker.position.set(x, 0, y)
    this.marker.children.forEach((corner) => {
      corner.position.x = Math.sign(corner.position.x) * w
      corner.position.z = Math.sign(corner.position.z) * d
    })
  }

  update(levels: Record<string, number>) {
    let changed = false
    for (const model of this.outputModels) {
      const level = levels[model.part.id] || 0
      if (level === model.level) continue
      setOutput(model.group, level)
      model.level = level
      changed = true
    }
    return changed
  }
}
