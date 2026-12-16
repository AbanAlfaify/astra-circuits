import * as T from 'three'
import { catalog } from '../catalog'
import type { Part } from '../types'
import { footprint } from './routing'

type Rect = { x: number; y: number; w: number; h: number }
type Badge = { button: HTMLButtonElement; leader: HTMLDivElement }

function overlap(a: Rect, b: Rect) {
  const x = Math.max(0, a.w + b.w - Math.abs(a.x - b.x))
  const y = Math.max(0, a.h + b.h - Math.abs(a.y - b.y))
  return x * y
}

function projected(p: Part, matrix: T.Matrix4, width: number, height: number) {
  const { x, y, w, d, height: h } = footprint(p)
  const center = new T.Vector3(x, h * 0.5, y).applyMatrix4(matrix)
  const m = matrix.elements
  const extent = (axis: number) =>
    w * Math.abs(m[axis]) + h * 0.5 * Math.abs(m[axis + 4]) + d * Math.abs(m[axis + 8])
  return {
    x: (center.x + 1) * width * 0.5,
    y: (1 - center.y) * height * 0.5,
    w: extent(0) * width * 0.5,
    h: extent(1) * height * 0.5,
  }
}

function preferred(
  body: Rect,
  labelWidth: number,
  obstacles: Rect[],
  used: Rect[],
  width: number,
  height: number,
) {
  const { x, y } = body,
    w = labelWidth / 2,
    h = 10
  const dx = body.w + w + 6,
    dy = body.h + h + 4
  // Stick to one of four sides or a corner, with a slight preference for above.
  const candidates = [
    [0, -dy],
    [0, dy],
    [dx, 0],
    [-dx, 0],
    [dx * 0.83, -dy * 0.9],
    [-dx * 0.83, -dy * 0.9],
    [dx * 0.83, dy * 0.9],
    [-dx * 0.83, dy * 0.9],
  ]
  let score = Infinity,
    best: Rect | undefined
  for (const [i, [a, b]] of candidates.entries()) {
    const at = { x: x + a, y: y + b, w, h }
    if (at.x < w + 6 || at.x > width - w - 6 || at.y < h + 6 || at.y > height - h - 6) continue
    if (at.y + h > height - 46 && (at.x - w < 106 || at.x + w > width - 140)) continue
    if (used.some((rect) => overlap(at, rect) > 0)) continue
    const cost = obstacles.reduce((n, r) => n + overlap(at, r), i * 5)
    if (cost < score) {
      best = at
      score = cost
      if (score === 0) break
    }
  }
  return best
}

export class Labels {
  private badges = new Map<string, Badge>()
  private parts: Part[] = []
  private matrix = new T.Matrix4()

  constructor(
    private parent: HTMLDivElement,
    private select: (id: string) => void,
  ) {}

  load(parts: Part[]) {
    this.clear()
    this.parts = parts
    for (const p of parts) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = p.id
      button.title = p.id + ' · ' + catalog[p.kind].title
      button.setAttribute('aria-label', button.title)
      button.style.cssText =
        'position:absolute;left:0;top:0;min-height:0;height:19px;min-width:0;padding:0;' +
        'border-radius:5px;border:1px solid rgba(0,47,42,.16);pointer-events:auto;cursor:pointer;' +
        'box-shadow:0 1px 4px rgba(2,32,41,.18);font:600 11px/17px ui-monospace,monospace;z-index:1'
      button.onclick = () => this.select(p.id)
      const leader = document.createElement('div')
      leader.style.cssText =
        'position:absolute;left:0;top:0;height:1px;transform-origin:left center;' +
        'box-shadow:0 1px 1px rgba(0,13,20,.28);background:rgba(240,255,251,.85)'
      this.parent.append(leader, button)
      this.badges.set(p.id, { button, leader })
    }
  }

  draw(camera: T.Camera, width: number, height: number, selected: string | null, visible: boolean) {
    this.parent.hidden = !visible
    if (!visible) return
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const used: Rect[] = []
    const entries = this.parts.map((p) => ({
      p,
      rect: projected(p, this.matrix, width, height),
      active: p.id === selected,
    }))
    const obstacles = entries.map((entry) => entry.rect)
    const sharedGround = entries.filter((entry) => entry.p.kind === 'ground').length > 1
    for (const { p, rect, active } of entries.sort((a, b) => Number(b.active) - Number(a.active))) {
      const { button, leader } = this.badges.get(p.id)!
      const labelWidth = 12 + 7 * p.id.length
      // At overview scale, repeated ground badges otherwise obscure nearby devices.
      const common = sharedGround && p.kind === 'ground' && rect.w < 12
      const at =
        !active && (p.kind === 'junction' || common)
          ? undefined
          : preferred(rect, labelWidth, obstacles, used, width, height)
      button.hidden = leader.hidden = !at
      button.style.display = at ? 'block' : 'none'
      if (!at) continue
      used.push(at)
      button.style.width = labelWidth + 'px'
      button.style.backgroundColor = active ? '#93fadc' : '#f9fcfb'
      button.style.color = active ? '#064b3f' : '#193137'
      button.style.transform =
        'translate(' + Math.round(at.x - at.w) + 'px,' + Math.round(at.y - at.h) + 'px)'
      const dx = rect.x - at.x,
        dy = rect.y - at.y
      leader.style.width = Math.hypot(dx, dy) * 0.65 + 'px'
      leader.style.transform =
        'translate(' + at.x + 'px,' + at.y + 'px) rotate(' + Math.atan2(dy, dx) + 'rad)'
    }
  }

  clear() {
    this.parent.replaceChildren()
    this.badges.clear()
  }
}
