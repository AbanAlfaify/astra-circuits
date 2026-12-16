import { catalog } from './catalog'
import type { Circuit, Part, Point, Rotation, Terminal, Wire } from './types'

export function rotate(v: Point, a: Rotation): Point {
  switch (a) {
    case 0:
      return { x: v.x, y: v.y }
    case 90:
      return { x: -v.y, y: v.x }
    case 180:
      return { x: -v.x, y: -v.y }
    case 270:
      return { x: v.y, y: -v.x }
  }
}
export const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const snap = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) })
export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export function pinAt(part: Part, index: number): Point {
  return plus(part, rotate(catalog[part.kind].pins[index], part.rotation))
}
export function pinRef(part: Part, index: number): Terminal {
  return part.id + ':' + index
}
export function terminalAt(c: Circuit, ref: Terminal): Point {
  const [id, pin] = ref.split(':')
  const part = c.parts.find((p) => p.id === id)
  if (!part || !catalog[part.kind].pins[+pin])
    throw new Error('The connection to ' + ref + ' needs a valid terminal.')
  return pinAt(part, +pin)
}
export function terminals(c: Circuit) {
  return c.parts.flatMap((p) =>
    catalog[p.kind].pins.map((pin, i) => ({
      ...pinAt(p, i),
      ref: pinRef(p, i),
      name: pin.name,
      id: p.id,
      index: i,
    })),
  )
}
export function pathBetween(start: Point, end: Point, via?: Point[], vertical = false): Point[] {
  if (via?.length) return [start, ...via, end].filter((p, i, all) => !i || !same(p, all[i - 1]))
  const mid = vertical ? { x: start.x, y: end.y } : { x: end.x, y: start.y }
  return start.x === end.x || start.y === end.y ? [start, end] : [start, mid, end]
}
export function pathFor(c: Circuit, w: Wire): Point[] {
  return pathBetween(terminalAt(c, w.from), terminalAt(c, w.to), w.via)
}

export function bounds(c: Circuit) {
  if (!c.parts.length) return { x: 0, y: 0, width: 52, height: 30 }
  const points = c.parts
    .flatMap((p) => {
      const tiny = catalog[p.kind].pins.length === 1,
        tall = p.rotation % 180
      const wid = tiny ? 1.5 : tall ? 4.5 : 4,
        ht = tiny ? 2.5 : tall ? 4 : 3
      return [
        plus(p, { x: -wid, y: -ht }),
        plus(p, { x: wid, y: ht }),
        ...catalog[p.kind].pins.map((_, i) => pinAt(p, i)),
      ]
    })
    .concat(c.wires.flatMap((w) => w.via ?? []))
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    x1 = Math.max(...xs),
    y1 = Math.max(...ys)
  return { x: (x1 + x0) / 2, y: (y1 + y0) / 2, width: x1 - x0, height: y1 - y0 }
}

export function closestOnSegment(a: Point, b: Point, p: Point): Point {
  const d = minus(b, a),
    len = d.x * d.x + d.y * d.y
  if (!len) return a
  const f = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / len))
  return { x: a.x + d.x * f, y: a.y + d.y * f }
}
