import { distance, pathBetween, pinRef, same, terminalAt } from '../geometry'
import type { Circuit, Kind, Part, Point, Terminal, Wire } from '../types'
import type { Triplet } from './shapes'

export const jacketRadius = 0.179
const maxArch = 0.61
// Even a short wire in the next layer must clear the longest wire at its apex.
const laneStep = maxArch + 2 * jacketRadius + 0.12

// Half-extents of the package above its leads, plus its approximate height.
// Routing reserves these footprints in the same units as the schematic.
function size(kind: Kind): Triplet {
  switch (kind) {
    case 'timer':
      return [4.71, 5.53, 2.1]
    case 'lm386':
    case 'opamp':
    case 'comparator':
    case 'buffer':
    case 'not':
    case 'and':
    case 'or':
    case 'nor':
    case 'nand':
    case 'xor':
    case 'xnor':
      return [3.08, 3.17, 2.1]
    case 'battery':
      return [2.96, 1.93, 2.85]
    case 'resistor':
      return [2.44, 0.96, 2.1]
    case 'diode':
    case 'zener':
    case 'schottky':
      return [2.01, 0.84, 1.9]
    case 'capacitor':
    case 'thermistor':
      return [2.37, 1.24, 4.95]
    case 'polarized':
      return [1.6, 1.6, 5.3]
    case 'inductor':
      return [1.96, 1.96, 4]
    case 'crystal':
      return [2.68, 1.13, 3.39]
    case 'transformer':
      return [3, 1.65, 4.44]
    case 'pot':
      return [2.46, 2.33, 3.42]
    case 'switch':
    case 'spdt':
      return [2.44, 1.51, 5.3]
    case 'relay':
      return [3.05, 2.46, 4.7]
    case 'ldr':
      return [1.91, 1.91, 1.5]
    case 'speaker':
      return [3.28, 3.28, 2.5]
    case 'led':
      return [1.95, 1.95, 5.72]
    case 'lamp':
      return [2.27, 2.27, 6.7]
    case 'npn':
    case 'pnp':
      return [1.77, 1.77, 4.84]
    case 'nmos':
    case 'pmos':
    case 'regulator':
      return [2.19, 1.06, 6.41]
    case 'ground':
      return [0.84, 0.84, 0.74]
    case 'probe':
      return [0.91, 0.71, 3.11]
    case 'junction':
      return [0.42, 0.42, 0.91]
    default:
      return [2.78, 2.18, 2.57]
  }
}

export function footprint(p: Part) {
  const [x, z, height] = size(p.kind)
  const rotated = p.rotation % 180 !== 0
  return { x: p.x, y: p.y, w: rotated ? z : x, d: rotated ? x : z, height }
}
type Body = ReturnType<typeof footprint>
type Segment = { a: Point; b: Point }

function intersects(a: Point, b: Point, box: Body) {
  let low = 0,
    high = 1
  for (const axis of ['x', 'y'] as const) {
    const r = (axis === 'x' ? box.w : box.d) + 0.61
    const from = box[axis] - a[axis]
    const delta = b[axis] - a[axis]
    if (!delta) {
      if (Math.abs(from) > r) return false
      continue
    }
    const t = (from - r) / delta,
      u = (from + r) / delta
    low = Math.max(low, Math.min(t, u))
    high = Math.min(high, Math.max(t, u))
    if (low > high) return false
  }
  return true
}

function turns(path: Point[]) {
  const points: Point[] = []
  for (const pt of path) {
    const end = points.at(-1)
    if (end && same(end, pt)) continue
    // Backtracking can expose another collinear segment or return exactly to
    // an earlier point. Neither should reach the curve's tangent calculation.
    while (points.length > 1) {
      const a = points[points.length - 2],
        b = points[points.length - 1]
      if ((b.x - a.x) * (pt.y - a.y) !== (b.y - a.y) * (pt.x - a.x)) break
      points.pop()
    }
    if (!points.length || !same(points[points.length - 1], pt)) points.push(pt)
  }
  return points
}

function segments(points: Point[]): Segment[] {
  return points.slice(1).map((b, i) => ({ a: points[i], b }))
}

function pickPath(a: Point, b: Point, via: Point[] | undefined, obstacles: Body[], placed: Segment[]) {
  let best: Point[] = [],
    min = Infinity,
    lift = 0
  const colliding = new Set<Body>()
  function consider(path: Point[], biased = false) {
    const simple = turns(path)
    if (simple.length < 2) return
    const parts = segments(simple)
    const length = parts.reduce((n, { a, b }) => n + distance(a, b), 0)
    let cost = length + 0.55 * (parts.length - 1)
    if (cost >= min) return
    let raised = 0
    for (const { a, b } of parts) {
      for (const box of obstacles) {
        if (!intersects(a, b, box)) continue
        colliding.add(box)
        raised = Math.max(raised, box.height + 0.7)
      }
      for (const { a: c, b: d } of placed) {
        // Discourage running down the same row as an existing jumper.
        const horizontal = a.y === b.y && b.y === c.y && c.y === d.y
        const vertical = a.x === b.x && b.x === c.x && c.x === d.x
        if (!horizontal && !vertical) continue
        const k = horizontal ? 'x' : 'y'
        const overlap =
          Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) -
          Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]))
        if (overlap > 0) cost += overlap * 1.7
      }
    }
    cost += raised * 5
    if (biased && !raised) cost = 0
    if (cost < min) {
      min = cost
      best = simple
      lift = raised
    }
  }
  if (via?.length) consider([a, ...via, b], true)
  if (min !== 0) {
    consider(pathBetween(a, b))
    consider(pathBetween(a, b, undefined, true))
    const middle = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }
    const horizontal = (y: number) => consider([a, { x: a.x, y }, { x: b.x, y }, b])
    const vertical = (x: number) => consider([a, { x, y: a.y }, { x, y: b.y }, b])
    horizontal(middle.y)
    vertical(middle.x)
    if (min > Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + 1.2) {
      for (const sign of [-1, 1]) {
        horizontal(middle.y + sign)
        vertical(middle.x + sign)
        for (const box of Array.from(colliding).slice(0, 9)) {
          horizontal(box.y + sign * Math.ceil(box.d + 0.82))
          vertical(box.x + sign * Math.ceil(box.w + 0.82))
        }
      }
    }
  }
  return { path: best, lift }
}

function touches({ a, b }: Segment, { a: c, b: d }: Segment) {
  if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) {
    // A shared pad is fine. Collinear leads departing in the same direction
    // still need separation for the rest of their common run.
    const k = a.x === b.x && c.x === d.x ? 'y' : a.y === b.y && c.y === d.y ? 'x' : null
    if (!k) return false
    return (
      Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) >
      Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]))
    )
  }
  for (const axis of ['x', 'y'] as const) {
    if (
      Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
      Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])
    )
      return false
  }
  return true
}

/** Round corners and ease up from the metal terminals into an insulated arch. */
function arch(path: Point[], lane: number): Triplet[] {
  const points: Point[] = [path[0]]
  const towards = (from: Point, to: Point, d: number) => ({
    x: from.x + ((to.x - from.x) * d) / distance(from, to),
    y: from.y + ((to.y - from.y) * d) / distance(from, to),
  })
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1],
      b = path[i],
      c = path[i + 1]
    const r = Math.min(1.55, distance(a, b) * 0.32, distance(b, c) * 0.32)
    const start = towards(b, a, r),
      end = towards(b, c, r)
    points.push(start, { x: (start.x + b.x * 2 + end.x) / 4, y: (start.y + b.y * 2 + end.y) / 4 }, end)
  }
  points.push(path[path.length - 1])
  const length = segments(points).reduce((n, { a, b }) => n + distance(a, b), 0)
  const height = lane > 0 ? 0.87 + lane * laneStep : Math.min(0.87, 0.37 + 0.057 * length)
  let offset = 0
  const out: Triplet[] = [[points[0].x, 0.175, points[0].y]]
  for (const { a, b } of segments(points)) {
    const len = distance(a, b)
    const count = Math.min(22, Math.max(1, Math.ceil(len / 1.56)))
    const distances = Array.from({ length: count }, (_, i) => (len * (i + 1)) / count)
    if (!offset) distances.push(Math.min(0.07, len * 0.09), Math.min(0.38, len * 0.24))
    if (offset + len === length)
      distances.push(len - Math.min(0.38, len * 0.24), len - Math.min(0.07, len * 0.09))
    for (const d of distances.sort((a, b) => a - b)) {
      const point = towards(a, b, d)
      const fraction = (offset + d) / length
      const rise = Math.min(1, Math.min(offset + d, length - offset - d) / Math.min(0.68, length / 2))
      const arch = Math.min(maxArch, length * 0.027) * Math.sin(Math.PI * fraction)
      out.push([point.x, 0.175 + Math.sqrt(Math.max(0, rise)) * height + arch, point.y])
    }
    offset += len
  }
  return out
}

function harness(c: Circuit) {
  // Use connectivity only for color continuity and the implicit common returns.
  // No proximity-based joins or hidden changes to the electrical design.
  const parents = new Map<Terminal, Terminal>()
  function root(ref: Terminal) {
    let current = ref
    while (parents.has(current)) current = parents.get(current)!
    if (ref !== current) parents.set(ref, current)
    return current
  }
  function join(a: Terminal, b: Terminal) {
    const aRoot = root(a),
      bRoot = root(b)
    if (aRoot === bRoot) return false
    parents.set(aRoot, bRoot)
    return true
  }
  for (const w of c.wires) join(w.from, w.to)
  const wires = [...c.wires]
  const grounds = c.parts.filter((p) => p.kind === 'ground')
  const returns = grounds.flatMap((a, i) =>
    grounds.slice(i + 1).map((b) => ({
      distance: distance(a, b),
      from: pinRef(a, 0),
      to: pinRef(b, 0),
    })),
  )
  for (const { from, to } of returns.sort((a, b) => a.distance - b.distance)) {
    if (join(from, to)) wires.push({ id: 'return-' + wires.length, from, to })
  }
  const colors = new Map<Terminal, number>()
  for (const p of c.parts) {
    if (p.kind === 'battery' || p.kind === 'dc') colors.set(root(pinRef(p, 0)), 0xdf332a)
  }
  if (grounds.length) colors.set(root(pinRef(grounds[0], 0)), 0x26313c)
  const palette = [0xf2b431, 0x239ff0, 0x9b79ff, 0x32c499, 0xf06c39, 0xe9e8d2]
  let colorIndex = 0
  function color(w: Wire) {
    if (w.color && /^#[0-9a-f]{6}$/i.test(w.color)) return Number.parseInt(w.color.slice(1), 16)
    const id = root(w.from)
    if (!colors.has(id)) colors.set(id, palette[colorIndex++ % palette.length])
    return colors.get(id)!
  }
  return { wires, color }
}

export type Jumper = { wire: Wire; color: number; points: Triplet[] }

export function route(circuit: Circuit) {
  const bodies = circuit.parts.map(footprint)
  const { wires, color } = harness(circuit)
  const placed: Array<Segment & { lane: number }> = []
  const jumpers: Jumper[] = []
  for (const wire of wires) {
    const a = terminalAt(circuit, wire.from),
      b = terminalAt(circuit, wire.to)
    if (same(a, b)) continue
    const obstacles = bodies.filter((box) => !same(box, a) && !same(box, b))
    const { path, lift } = pickPath(a, b, wire.via, obstacles, placed)
    const legs = segments(path)
    const lanes = new Set(placed.filter((seg) => legs.some((leg) => touches(seg, leg))).map((s) => s.lane))
    const minimum = Math.max(0, Math.ceil((lift - 0.87) / laneStep))
    let lane = minimum
    while (lanes.has(lane) && lane < minimum + 6) lane++
    placed.push(...legs.map((leg) => ({ ...leg, lane })))
    jumpers.push({ wire, color: color(wire), points: arch(path, lane) })
  }
  return jumpers
}
