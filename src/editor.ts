import { catalog, makePart, nextId } from './catalog'
import { closestOnSegment, distance, pathFor, pinRef, plus, same, snap, terminalAt } from './geometry'
import type { Channel, Design, Part, Point, Rotation, Wire } from './types'

export const maxParts = 200,
  maxWires = 500,
  maxChannels = 4,
  maxBends = 30
export type Tool = 'select' | 'pan' | 'wire' | 'probe' | 'erase'
export type DraftWire = { from: string; via: Point[] }
export type Edit = (next: Design, group?: string) => void

export function uniqueWireId(wires: Wire[]) {
  const ids = new Set(wires.map((w) => w.id))
  let i = 1
  while (ids.has('W' + i)) i++
  return 'W' + i
}
export function clampPoint({ x, y }: Point): Point {
  return snap({ x: Math.max(-4900, Math.min(x, 4900)), y: Math.max(-4900, Math.min(y, 4900)) })
}
export function addPart(d: Design, part: Part): Design {
  if (d.parts.length >= maxParts) throw Error('This circuit already has 200 parts.')
  const channels =
    part.kind === 'probe' && d.channels.length < maxChannels
      ? [...d.channels, { positive: pinRef(part, 0), label: part.id }]
      : d.channels
  return { ...d, parts: [...d.parts, part], channels }
}
export function remove(d: Design, id: string) {
  const belongs = (ref?: string) => ref?.split(':')[0] === id
  return {
    ...d,
    parts: d.parts.filter((p) => p.id !== id),
    wires: d.wires.filter((w) => w.id !== id && !belongs(w.from) && !belongs(w.to)),
    channels: d.channels.filter((c) => !belongs(c.positive) && !belongs(c.negative)),
  }
}
export function replacePart(d: Design, part: Part): Design {
  return { ...d, parts: d.parts.map((p) => (p.id === part.id ? part : p)) }
}
export function replaceWire(d: Design, wire: Wire): Design {
  return { ...d, wires: d.wires.map((w) => (w.id === wire.id ? wire : w)) }
}
export function rotated(p: Part): Part {
  return { ...p, rotation: ((p.rotation + 90) % 360) as Rotation }
}
export function addWire(d: Design, from: string, to: string, via: Point[] = [], color?: string): Design {
  if (d.wires.length >= maxWires) throw Error('This circuit already has 500 wires.')
  if (from === to) throw Error('Choose a different pin to finish the wire.')
  if (d.wires.some((w) => (w.from === from && w.to === to) || (w.to === from && w.from === to)))
    throw Error('These pins are already connected.')
  const points = [terminalAt(d, from), ...via, terminalAt(d, to)]
  const bends = simplify(points).slice(1, -1)
  if (bends.length > maxBends) throw Error('A wire can have up to 30 bends. Add a junction to keep going.')
  const wire = {
    id: uniqueWireId(d.wires),
    from,
    to,
    ...(bends.length ? { via: bends } : {}),
    ...(color ? { color } : {}),
  }
  return { ...d, wires: [...d.wires, wire] }
}
export function simplify(points: Point[]) {
  const out: Point[] = []
  for (const p of points) {
    const a = out.at(-2),
      b = out.at(-1)
    if (b && same(b, p)) continue
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop()
    out.push(p)
  }
  return out
}

// Preserve the first and last segment direction as endpoints move.
function adjustRoute(d: Design, w: Wire, updated: Design) {
  if (!w.via?.length) return w
  const points = pathFor(d, w)
  if (points.length < 3) return { ...w, via: undefined }
  for (const ref of [w.from, w.to]) {
    const [a, b] = points,
      target = terminalAt(updated, ref)
    if (!same(a, target)) {
      points[0] = target
      if (points.length === 3) {
        const end = points[2]
        if (a.x === b.x && b.y === end.y) points[1] = { x: target.x, y: end.y }
        else if (a.y === b.y && b.x === end.x) points[1] = { x: end.x, y: target.y }
      } else if (a.x === b.x) points[1] = { ...b, x: target.x }
      else if (a.y === b.y) points[1] = { ...b, y: target.y }
    }
    points.reverse()
  }
  return { ...w, via: simplify(points).slice(1, -1) }
}
export function movePart(d: Design, part: Part): Design {
  const next = replacePart(d, part)
  const prefix = part.id + ':'
  next.wires = d.wires.map((w) =>
    w.from.startsWith(prefix) || w.to.startsWith(prefix) ? adjustRoute(d, w, next) : w,
  )
  return next
}
export function closestWirePoint(d: Design, w: Wire, p: Point) {
  const line = pathFor(d, w)
  let closest = { point: line[0], segment: 0, dist: Infinity }
  for (let i = 1; i < line.length; i++) {
    const point = closestOnSegment(line[i - 1], line[i], p)
    const dist = distance(point, p)
    if (dist < closest.dist) closest = { segment: i - 1, point, dist }
  }
  return { ...closest, point: snap(closest.point) }
}
export function splitWire(d: Design, w: Wire, point: Point) {
  const hit = closestWirePoint(d, w, point)
  const path = pathFor(d, w)
  if (same(hit.point, path[0])) return { design: d, ref: w.from }
  if (same(hit.point, path.at(-1)!)) return { design: d, ref: w.to }
  const part = makePart('junction', nextId('junction', d.parts), hit.point.x, hit.point.y)
  const ref = pinRef(part, 0)
  let design = addPart(remove(d, w.id), part)
  design = addWire(design, w.from, ref, path.slice(1, hit.segment + 1), w.color)
  design = addWire(design, ref, w.to, path.slice(hit.segment + 1, -1), w.color)
  return { design, ref }
}
export function channelKey(c: Channel) {
  return c.current ? 'I' + c.positive.split(':')[0] : 'V' + c.positive + '−' + (c.negative || '')
}
export function channelName(d: Design, c: Channel) {
  if (c.label) return c.label
  const id = c.positive.split(':')[0]
  return c.current
    ? 'I(' + id + ')'
    : terminalLabel(d, c.positive) + (c.negative ? ' − ' + terminalLabel(d, c.negative) : '')
}
export function terminalLabel(d: Design, ref: string) {
  const [id, i] = ref.split(':')
  const part = d.parts.find((p) => p.id === id)
  if (!part) return ref
  const pins = catalog[part.kind].pins
  return pins.length === 1 ? id : id + ' ' + pins[+i].name
}
export function withChannel(d: Design, c: Channel, index = d.channels.length) {
  if (index >= maxChannels) throw Error('The scope has four channels. Remove one first.')
  if (d.channels.some((s, i) => i !== index && channelKey(s) === channelKey(c)))
    throw Error('That signal is already on the scope.')
  const channels = d.channels.slice()
  channels[index] = c
  return { ...d, channels }
}
export function duplicate(d: Design, part: Part) {
  const id = nextId(part.kind, d.parts)
  let delta = { x: 4, y: 5 }
  for (let i = 0; i < d.parts.length; i++) {
    const target = plus(part, delta)
    if (!d.parts.some((p) => distance(target, p) < 4)) break
    delta = plus(delta, { x: 4, y: 5 })
  }
  return { ...part, ...clampPoint(plus(part, delta)), id }
}

export type Timeline = { current: Design; past: Design[]; future: Design[]; group?: string; time?: number }
export type Action =
  | { type: 'open'; design: Design }
  | { type: 'commit'; design: Design; group?: string; time: number }
  | { type: 'undo' | 'redo' }
export const timeline = (design: Design): Timeline => ({ current: design, past: [], future: [] })
export function reduce(t: Timeline, a: Action): Timeline {
  switch (a.type) {
    case 'open':
      return timeline(a.design)
    case 'commit': {
      if (t.current === a.design) return t
      const merge = a.group && a.group === t.group && a.time - (t.time ?? 0) < 650
      return {
        current: a.design,
        past: merge ? t.past : [...t.past.slice(-79), t.current],
        future: [],
        group: a.group,
        time: a.time,
      }
    }
    case 'undo':
      return t.past.length
        ? { current: t.past.at(-1)!, past: t.past.slice(0, -1), future: [t.current, ...t.future] }
        : t
    case 'redo':
      return t.future.length
        ? { current: t.future[0], past: [...t.past, t.current], future: t.future.slice(1) }
        : t
  }
}

export function extendRoute(d: Design, draft: DraftWire, target: Point, verticalFirst = false) {
  const start = terminalAt(d, draft.from)
  const last = draft.via.at(-1) ?? start
  const via = verticalFirst ? { x: last.x, y: target.y } : { x: target.x, y: last.y }
  return simplify([start, ...draft.via, via, target])
}
