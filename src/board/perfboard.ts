import * as T from 'three'
import { terminals } from '../geometry'
import type { Circuit } from '../types'
import { footprint, type Jumper } from './routing'
import { finish, ink, mesh, tau, torus, up, type Paint } from './shapes'

export function panelSize(c: Circuit, jumpers: Jumper[]) {
  const bounds = new T.Box2()
  for (const part of c.parts) {
    const { x, y, w, d } = footprint(part)
    bounds.expandByPoint(new T.Vector2(x - w, y - d))
    bounds.expandByPoint(new T.Vector2(x + w, y + d))
  }
  for (const point of terminals(c)) bounds.expandByPoint(new T.Vector2(point.x, point.y))
  for (const wire of jumpers) for (const [x, , z] of wire.points) bounds.expandByPoint(new T.Vector2(x, z))
  const center = bounds.getCenter(new T.Vector2()).round(),
    span = bounds.getSize(new T.Vector2())
  const w = c.parts.length ? Math.max(19, Math.ceil(span.x) + 7) : 44
  const d = c.parts.length ? Math.max(13, Math.ceil(span.y) + 7) : 27
  return { x: center.x, z: center.y, w, d }
}
export type Panel = ReturnType<typeof panelSize>

function silk(c: Circuit, board: Panel): Paint {
  return (ctx, width, height) => {
    const { w, d } = board
    ctx.scale(width / w, height / d)
    const shade = ctx.createLinearGradient(0, 0, w, d)
    shade.addColorStop(0, '#146a5e')
    shade.addColorStop(0.45, '#115c54')
    shade.addColorStop(1, '#084a45')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, d)
    const cols = Math.floor(w / 2) - 2,
      rows = Math.floor(d / 2) - 2
    const gap = Math.max(1, Math.ceil(Math.max(w, d) / 220))
    const pad = ctx.createLinearGradient(-0.21, -0.25, 0.25, 0.21)
    pad.addColorStop(0, '#a2844c')
    pad.addColorStop(0.19, '#d6c38a')
    pad.addColorStop(0.45, '#ead59f')
    pad.addColorStop(0.75, '#ba994f')
    pad.addColorStop(1, '#ebdba3')
    const circle = (r: number, fill: string | CanvasGradient, y = 0) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.arc(0, y, r, 0, tau)
      ctx.fill()
    }
    for (let i = -cols; i <= cols; i += gap)
      for (let j = -rows; j <= rows; j += gap) {
        if (Math.abs(i) > cols - 2 && Math.abs(j) > rows - 2) continue
        ctx.save()
        ctx.translate(w / 2 + i, d / 2 + j)
        ctx.scale(gap, gap)
        circle(0.288, '#0c403b', 0.024)
        circle(0.252, pad)
        circle(0.164, '#f7ecc5', 0.013)
        circle(0.141, '#765c28', -0.018)
        circle(0.116, '#102926')
        ctx.restore()
      }
    // A light silk border, registration ticks and reference numbers.
    ctx.strokeStyle = 'rgba(220,245,227,.68)'
    ctx.fillStyle = '#d4eee2'
    ctx.lineWidth = 0.044
    ctx.beginPath()
    ctx.roundRect(0.46, 0.46, w - 0.92, d - 0.92, 1.04)
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold .63px monospace'
    const step = w > 90 ? 10 : 5
    for (let i = 0; i <= cols * 2; i += gap) {
      const x = w / 2 + i - cols
      if (x < 4 || x > w - 4) continue
      const label = i % (step * gap) === 0
      if (label) ctx.fillText(String(i), x, 1.26)
      for (const z of [0.46, d - 0.46]) {
        if (z > 2 && x < 11) continue
        ctx.fillRect(x - 0.027, z, 0.054, (label ? 0.38 : 0.18) * (z > 2 ? -1 : 1))
      }
    }
    for (let i = 0; i <= rows * 2; i += gap) {
      const z = d / 2 + i - rows
      if (z < 4 || z > d - 4) continue
      if (i % (step * gap) === 0) ctx.fillText(String(i), 1.15, z)
      ctx.fillRect(w - 0.71, z, 0.25, 0.05)
    }
    ctx.save()
    ctx.translate(3.68, d - 1.12)
    ctx.beginPath()
    ctx.moveTo(0, 0.45)
    ctx.lineTo(0.55, -0.53)
    ctx.lineTo(1.12, 0.45)
    ctx.lineTo(0.77, 0.45)
    ctx.lineTo(0.55, 0.063)
    ctx.lineTo(0.34, 0.45)
    ctx.closePath()
    ctx.fill()
    ctx.font = 'bold 1.03px Arial'
    ctx.fillText('A S T R A', 4.08, 0.033, 4.86)
    ctx.restore()

    // Bake soft contact occlusion into the mask so it follows edited positions.
    for (const p of c.parts) {
      const body = footprint(p)
      ctx.save()
      ctx.translate(w / 2 + body.x - board.x, d / 2 + body.y - board.z)
      ctx.scale(body.w * 1.58 + 0.52, body.d * 1.58 + 0.52)
      const ao = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      ao.addColorStop(0, 'rgba(0,18,17,.77)')
      ao.addColorStop(0.54, 'rgba(0,16,16,.52)')
      ao.addColorStop(1, 'rgba(0,15,14,0)')
      circle(1, ao)
      ctx.restore()
    }
  }
}

function outline(w: number, d: number, mounts: number[][]) {
  const x = w / 2,
    z = d / 2,
    r = 1.39
  const shape = new T.Shape()
  shape.moveTo(-x + r, -z)
  shape.lineTo(x - r, -z)
  shape.quadraticCurveTo(x, -z, x, -z + r)
  shape.lineTo(x, z - r)
  shape.quadraticCurveTo(x, z, x - r, z)
  shape.lineTo(-x + r, z)
  shape.quadraticCurveTo(-x, z, -x, z - r)
  shape.lineTo(-x, -z + r)
  shape.quadraticCurveTo(-x, -z, -x + r, -z)
  for (const [mx, mz] of mounts) {
    const hole = new T.Path()
    hole.absarc(mx, mz, 0.588, 0, tau, true)
    shape.holes.push(hole)
  }
  return shape
}

function shadow(g: T.Group, panel: Panel) {
  const { w, d } = panel,
    border = Math.min(w, d) * 0.18
  const width = w + border * 2,
    depth = d + border * 2
  const map = ink(768, 512, (ctx, sx, sz) => {
    ctx.scale(sx / width, sz / depth)
    for (let i = 0; i < 32; i++) {
      const spread = border * (i / 32) ** 1.62 * 0.97
      ctx.fillStyle = 'rgba(0,28,33,' + 0.0213 * (1 - i / 32) + ')'
      ctx.beginPath()
      ctx.roundRect(border - spread, border - spread, w + spread * 2, d + spread * 2, 1.49 + spread)
      ctx.fill()
    }
  })
  if (!map) return
  const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
  const plane = mesh(g, new T.PlaneGeometry(width, depth), mat, [0.51, -1.37, 0.35], up, false)
  plane.renderOrder = -3
}

export function perfboard(circuit: Circuit, panel: Panel) {
  const g = new T.Group()
  const { x, z, w, d } = panel
  g.position.set(x, 0, z)
  const mounts = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (w / 2 - 1.98), b * (d / 2 - 1.98)]))
  const shape = outline(w, d, mounts)
  const side = finish(0x104438, 0.57)
  const core = new T.ExtrudeGeometry(shape, {
    depth: 0.872,
    bevelSize: 0.079,
    bevelThickness: 0.071,
    bevelSegments: 2,
  })
  mesh(g, core, side, [0, -0.96, 0], up, false)
  const surface = new T.ShapeGeometry(shape)
  const pos = surface.attributes.position
  for (let i = 0; i < pos.count; i++) {
    surface.attributes.uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / d + 0.5)
  }
  const density = Math.min(65, 3072 / Math.max(w, d), Math.sqrt(4_350_000 / w / d))
  const mask = ink(Math.ceil(w * density), Math.ceil(d * density), silk(circuit, panel))
  const material = finish(mask ? 0xffffff : 0x13574c, 0.61, 0.04)
  material.map = mask
  mesh(g, surface, material, [0, 0, 0], up, false)
  const metal = finish(0xe3c784, 0.38, 0.7)
  const inner = finish(0xb99954, 0.36, 0.58)
  for (const [a, b] of mounts) {
    mesh(g, new T.RingGeometry(0.555, 1.035, 36), metal, [a, 0.023, b], up, false)
    torus(g, [a, 0.025, b], 0.591, 0.065, metal)
    torus(g, [a, 0.016, b], 0.981, 0.041, inner)
    const wall = new T.CylinderGeometry(0.563, 0.563, 1.029, 36, 1, true)
    inner.side = T.DoubleSide
    mesh(g, wall, inner, [a, -0.49, b])
  }
  shadow(g, panel)
  return g
}
