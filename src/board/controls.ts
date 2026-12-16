import * as T from 'three'
import type { Part } from '../types'
import {
  across,
  bead,
  block,
  cylinder,
  finish,
  inscription,
  print,
  rod,
  smallNumber,
  tau,
  torus,
  tube,
  type Finishes,
  type Paint,
} from './shapes'
import { winding } from './passives'

function battery(group: T.Group, m: Finishes, voltage: number) {
  // A two-terminal enclosed battery pack with a wrapped metal cap.
  block(group, [0, 1.49, 0], [5.73, 2.62, 3.8], finish(0x212e39, 0.35, 0.18), 0.35)
  block(group, [-1.91, 1.49, 0], [1.93, 2.64, 3.81], m.copper, 0.32)
  block(group, [-1.09, 1.49, 0], [0.33, 2.64, 3.81], m.copper, 0.11)
  block(group, [-0.92, 1.49, 0], [0.095, 2.66, 3.82], m.brass, 0.04)
  for (const side of [-1, 1]) {
    block(group, [side * 2.8, 1.49, 0], [0.23, 2.44, 3.62], m.dark, 0.09)
    cylinder(group, [side * 3.01, 1.49, 0], 0.58, 0.31, m.solder, across)
    tube(
      group,
      [
        [side * 3.16, 1.49, 0],
        [side * 3.67, 1.46, 0],
        [side * 4, 0.99, 0],
        [side * 4, -0.12, 0],
      ],
      0.145,
      side < 0 ? m.red : m.resin,
    )
  }
  print(group, [0.89, 2.81, 0], 3.3, 2.75, (ctx, w, h) => {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f7f9fc'
    ctx.font = 'bold 147px Arial'
    ctx.fillText(String(voltage) + ' V', w * 0.5, h * 0.55, w * 0.9)
    ctx.fillStyle = '#ffb25d'
    ctx.font = 'bold 46px Arial'
    ctx.fillText('A S T R A', w * 0.5, h * 0.84)
    ctx.fillRect(0.19 * w, 0.63 * h, 0.62 * w, 4)
  })
  print(group, [-1.89, 2.822, 0], 1.15, 1.45, inscription('+', '#312119'))
}

const screens: Record<string, string> = { dc: 'DC', current: 'I', ammeter: 'A' }

function trace(p: Part): Paint {
  return (ctx, w, h) => {
    const staticKey = screens[p.kind]
    ctx.fillStyle = '#0b262f'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#1c4445'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    for (let i = 0; i <= 18; i++) {
      ctx.moveTo((w * i) / 18, 0)
      ctx.lineTo((w * i) / 18, h)
      ctx.moveTo(0, (h * i) / 12)
      ctx.lineTo(w, (h * i) / 12)
    }
    ctx.stroke()
    if (staticKey) {
      ctx.fillStyle = '#96ffe0'
      ctx.font = 'bold ' + Math.round(h * 0.67) + 'px monospace'
      ctx.textAlign = 'center'
      const unit =
        p.kind === 'dc'
          ? smallNumber(p.values.voltage, 'V')
          : p.kind === 'current'
            ? smallNumber(p.values.current, 'A')
            : 'A'
      ctx.fillText(unit, w / 2, h * 0.73, w * 0.88)
      return
    }
    // The source's little screen is a normalized waveform icon. Retain the
    // chosen envelope depth and duty cycle, using a visible carrier density.
    const depth = p.values.depth / 100
    const pulseSign = Math.sign(p.values.high - p.values.low)
    ctx.strokeStyle = '#64ffcc'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 8
    ctx.beginPath()
    for (let x = 0; x <= w; x++) {
      const t = (x / w) * 1.85
      const phase = t % 1
      const amplitude =
        p.kind === 'am'
          ? (Math.sin(tau * t * 6) * (1 + depth * Math.sin(tau * t))) / (1 + depth)
          : p.kind === 'pulse'
            ? pulseSign * (phase < p.values.duty / 100 ? 1 : -1)
            : p.kind === 'triangle'
              ? 1 - 4 * Math.abs(phase - 0.5)
              : Math.sin(tau * t)
      ctx.lineTo(x, h * (0.5 - 0.37 * amplitude))
    }
    ctx.stroke()
  }
}

function source(group: T.Group, m: Finishes, p: Part) {
  const meter = p.kind === 'ammeter'
  block(group, [0, 1.1, 0], [5.44, 1.98, 4.24], finish(meter ? 0xf6af28 : 0x47627c, 0.36), 0.27)
  block(group, [0, 2.01, -0.36], [4.73, 0.39, 2.68], m.resin, 0.16)
  const lcd = finish(0x0e292a)
  block(group, [0, 2.206, -0.36], [4.37, 0.015, 2.35], lcd)
  print(group, [0, 2.224, -0.36], 4.26, 2.28, trace(p))
  print(
    group,
    [0, 2.11, 1.39],
    2.18,
    0.69,
    inscription(screens[p.kind] ?? p.kind.toUpperCase(), meter ? '#353535' : '#ffffff'),
  )
  for (const s of [-1, 1]) {
    cylinder(group, [s * 1.75, 2.189, 1.38], 0.41, 0.29, s < 0 ? m.red : m.dark)
    cylinder(group, [s * 1.75, 2.392, 1.38], 0.25, 0.17, m.solder)
    torus(group, [s * 1.75, 2.46, 1.38], 0.19, 0.048, m.steel)
    cylinder(group, [s * 1.75, 2.485, 1.38], 0.149, 0.021, m.resin)
    tube(
      group,
      [
        [s * 2.62, 0.54, 0],
        [s * 3.5, 0.54, 0],
        [s * 3.92, 0.35, 0],
        [s * 4, -0.11, 0],
      ],
      0.112,
      m.solder,
    )
  }
}

function knob(group: T.Group, m: Finishes, position: number) {
  block(group, [0, 1.05, 0], [4.81, 1.91, 4.56], finish(0x117bd0, 0.38), 0.25)
  cylinder(group, [0, 2.08, 0], 2.03, 0.31, m.enamel)
  torus(group, [0, 2.21, 0], 1.89, 0.15, m.steel)
  cylinder(group, [0, 2.68, 0], 1.41, 1.09, m.dark)
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24
    cylinder(group, [1.41 * Math.sin(a), 2.7, 1.41 * Math.cos(a)], 0.085, 0.99, m.resin, undefined, 0.085, 6)
  }
  cylinder(group, [0, 3.24, 0], 1.22, 0.16, m.solder)
  torus(group, [0, 3.32, 0], 1.07, 0.035, m.steel)
  const marker = new T.Group()
  marker.name = 'wiper'
  group.add(marker)
  marker.rotation.y = (0.5 - position / 100) * 5
  block(marker, [0, 3.33, -0.78], [0.16, 0.04, 0.85], m.resin)
  for (const s of [-1, 1]) rod(group, [s * 4, -0.09, 0], [s * 2.28, 0.53, 0], 0.11, m.solder)
  rod(group, [0, -0.09, 4], [0, 0.54, 2.09], 0.11, m.solder)
}

function toggle(group: T.Group, m: Finishes, p: Part) {
  const single = p.kind === 'switch'
  const right = single ? p.values.closed : p.values.position
  block(group, [0, 0.95, 0], [4.65, 1.65, 2.96], finish(0x185da5), 0.21)
  block(group, [0, 1.86, 0], [4.84, 0.37, 3], m.steel, 0.09)
  for (const s of [-1, 1]) {
    cylinder(group, [s * 1.86, 2.08, 0], 0.246, 0.14, m.solder)
    print(
      group,
      [s * 1.67, 2.066, 0.88],
      1.04,
      0.62,
      inscription(single ? (s < 0 ? 'O' : 'I') : s < 0 ? 'A' : 'B'),
    )
  }
  cylinder(group, [0, 2.21, 0], 1.04, 0.39, m.solder, undefined, 1.04, 6)
  for (let h = 0; h < 4; h++) torus(group, [0, 2.43 + 0.12 * h, 0], 0.65, 0.083, m.steel)
  cylinder(group, [0, 2.59, 0], 0.58, 0.5, m.resin)
  const handle = new T.Group()
  handle.name = 'lever'
  group.add(handle)
  handle.position.y = 2.72
  handle.rotation.z = right ? -0.43 : 0.43
  cylinder(handle, [0, 0.98, 0], 0.215, 2.13, m.solder, undefined, 0.29)
  cylinder(handle, [0, 1.97, 0], 0.333, 1.24, m.red, undefined, 0.38)
  bead(handle, [0, 2.57, 0], 0.38, m.red, [1, 0.28, 1])
  tube(
    group,
    [
      [-4, -0.13, 0],
      [-3.92, 0.5, 0],
      [-3.45, 0.72, 0],
      [-2.24, 0.72, 0],
    ],
    0.11,
    m.solder,
  )
  for (const z of single ? [0] : [-2, 2]) {
    tube(
      group,
      [
        [4, -0.13, z],
        [3.91, 0.5, z],
        [3.37, 0.7, z * 0.78],
        [2.24, 0.7, z * 0.48],
      ],
      0.11,
      m.solder,
    )
  }
}

function relay(group: T.Group, m: Finishes) {
  block(group, [0, 0.54, 0], [6.05, 0.67, 4.89], m.resin, 0.21)
  for (const x of [-4, 4])
    for (const z of [-2, 2]) rod(group, [x, -0.11, z], [x * 0.65, 0.56, z * 0.85], 0.12, m.solder)
  winding(group, m.dark, m.copper, [-0.97, 2.46, 0], 1.28, 2.38, 12)
  block(group, [0.15, 4.1, 0], [4.24, 0.18, 1.83], m.steel, 0.07, [0, 0, -0.06])
  for (const x of [1.04, 2.14]) block(group, [x, 2.44, 0], [0.18, 3.61, 1.49], m.brass)
  for (const x of [1.23, 1.95]) cylinder(group, [x, 3.08, 0], 0.37, 0.31, m.solder, across)
  const cover = finish(0xa8daee, 0.16, 0.06)
  cover.transparent = true
  cover.opacity = 0.27
  cover.depthWrite = false
  block(group, [0, 2.45, 0], [5.97, 4.28, 4.78], cover, 0.2).castShadow = false
  print(group, [0, 4.61, 1.63], 3.18, 0.66, inscription('RELAY'))
}

export function control(group: T.Group, m: Finishes, p: Part) {
  switch (p.kind) {
    case 'battery':
      return battery(group, m, p.values.voltage)
    case 'sine':
    case 'pulse':
    case 'triangle':
    case 'am':
    case 'current':
    case 'dc':
    case 'ammeter':
      return source(group, m, p)
    case 'pot':
      return knob(group, m, p.values.position)
    case 'switch':
    case 'spdt':
      return toggle(group, m, p)
    case 'relay':
      return relay(group, m)
    case 'ground':
      cylinder(group, [0, 0.33, 0], 0.82, 0.59, m.resin, undefined, 0.81, 8)
      cylinder(group, [0, 0.66, 0], 0.71, 0.095, m.steel)
      print(group, [0, 0.718, 0], 1.14, 1.1, (ctx, w, h) => {
        ctx.fillStyle = '#1a2324'
        ctx.fillRect(0.44 * w, 0, 0.12 * w, 0.6 * h)
        for (let i = 0; i < 3; i++)
          ctx.fillRect(w * (0.07 + 0.14 * i), (0.4 + 0.21 * i) * h, w * (0.86 - 0.28 * i), h * 0.12)
      })
      break
    case 'probe':
      cylinder(group, [0, 0.67, 0], 0.68, 1.24, m.red, undefined, 0.68, 10)
      cylinder(group, [0, 1.38, 0], 0.57, 0.35, m.solder)
      torus(group, [0, 2.18, 0], 0.73, 0.163, m.brass, [0, 0, 0])
      break
    case 'junction':
      cylinder(group, [0, 0.37, 0], 0.39, 0.52, m.solder, undefined, 0.33)
      bead(group, [0, 0.64, 0], 0.34, m.solder, [1, 0.55, 1])
      break
  }
}
