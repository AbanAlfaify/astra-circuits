import * as T from 'three'
import { catalog } from '../catalog'
import type { Part } from '../types'
import {
  across,
  block,
  cylinder,
  finish,
  inscription,
  mesh,
  print,
  torus,
  tube,
  type Finishes,
} from './shapes'
import { leads } from './passives'

function diode(g: T.Group, m: Finishes, kind: Part['kind']) {
  const glass = kind === 'diode'
  const color = glass ? 0xeb652a : kind === 'schottky' ? 0x222329 : 0x3888b6
  const r = glass ? 0.62 : 0.81
  leads(g, m.solder, 1.55, 1)
  cylinder(g, [0, 1, 0], r, 3.7, finish(color, 0.27), across)
  for (const s of [-1, 1]) {
    cylinder(g, [1.74 * s, 1, 0], r + 0.014, 0.22, glass ? m.copper : m.dark, across)
    cylinder(g, [1.89 * s, 1, 0], r * 0.77, 0.105, m.steel, across)
  }
  cylinder(g, [1.05, 1, 0], r + 0.02, 0.47, glass ? m.resin : m.enamel, across)
  if (!glass) print(g, [-0.49, 1 + r + 0.005, 0], 1.9, 0.57, inscription(kind === 'zener' ? 'ZD' : 'SK'))
}

function semiconductor(g: T.Group, m: Finishes, p: Part) {
  const small = p.kind === 'npn' || p.kind === 'pnp'
  const regulator = p.kind === 'regulator'
  const tag = regulator ? String(p.values.voltage) + 'V' : p.kind.toUpperCase()
  const spacing = small ? 0.91 : 1.42
  // Bend each lead independently from its schematic pad to the package.
  const pins = catalog[p.kind].pins
  const order = regulator ? [0, 1, 2] : [1, 0, 2]
  order.forEach((n, i) => {
    const { x, y: z } = pins[n]
    const px = (i - 1) * spacing
    tube(
      g,
      [
        [x, -0.1, z],
        [x * 0.97, 0.48, z * 0.97],
        [x * 0.71 + px * 0.29, 0.76, z * 0.67],
        [px, 0.91, z * 0.11],
        [px, 1.3, 0],
        [px, 1.81, 0],
      ],
      0.106,
      m.solder,
    )
    block(g, [px, 1.59, 0], [0.32, 0.61, 0.205], m.solder)
  })
  if (small) {
    const profile = new T.Shape()
    profile.absarc(0, 0, 1.67, Math.PI * 0.84, Math.PI * 2.16, false)
    profile.closePath()
    mesh(
      g,
      new T.ExtrudeGeometry(profile, {
        bevelSize: 0.068,
        bevelThickness: 0.055,
        bevelSegments: 2,
        depth: 2.95,
      }),
      m.resin,
      [0, 4.76, 0],
      [Math.PI / 2, 0, 0],
    )
    print(g, [0, 3.43, 0.889], 2.39, 0.94, inscription(tag), [0, 0, 0])
    print(g, [0, 4.83, -0.28], 2.48, 0.94, inscription(tag, '#b2bab8'))
    return
  }
  const plate = new T.Shape()
  plate.moveTo(-2.12, 0)
  plate.lineTo(2.12, 0)
  plate.lineTo(2.12, 4.09)
  plate.lineTo(1.84, 4.37)
  plate.lineTo(-1.84, 4.37)
  plate.lineTo(-2.12, 4.09)
  plate.closePath()
  const eye = new T.Path()
  eye.absarc(0, 3.44, 0.54, 0, Math.PI * 2)
  plate.holes.push(eye)
  mesh(
    g,
    new T.ExtrudeGeometry(plate, {
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 1,
      depth: 0.39,
    }),
    m.steel,
    [0, 1.98, -0.98],
  )
  torus(g, [0, 5.42, -0.55], 0.59, 0.04, m.solder, [0, 0, 0])
  block(g, [0, 3.18, 0], [4.31, 2.8, 1.49], m.resin, 0.15)
  print(g, [0, 3.34, 0.755], 3.29, 1.14, inscription(tag), [0, 0, 0])
  print(g, [0, 4.59, 0.06], 3.23, 0.79, inscription(tag, '#acbaba'))
}

const chipCodes: Record<string, string> = {
  timer: 'NE555',
  lm386: 'LM386',
  comparator: 'COMP',
  opamp: 'OP AMP',
}

function chip(g: T.Group, m: Finishes, p: Part) {
  const timer = p.kind === 'timer'
  const boardWidth = timer ? 9.4 : 6.16
  const boardLength = timer ? 11.02 : 6.34
  const width = timer ? 4.93 : 3.25
  const length = timer ? 8.36 : 4.7
  const span = timer ? 0.99 : 0.59
  const shoulder = width / 2
  const mask = finish(timer ? 0x114953 : p.kind === 'lm386' ? 0x225981 : 0x22506e)
  const trace = finish(0x69988a, 0.39, 0.4)
  // The miniature carrier fans out to the schematic terminals. Its exposed contacts
  // follow the logical symbol even when these differ from a physical DIP pinout.
  block(g, [0, 0.49, 0], [boardWidth, 0.42, boardLength], mask, 0.18)
  for (const pin of catalog[p.kind].pins) {
    const { x, y: z } = pin
    const tx = x === 0 ? 0 : Math.sign(x) * Math.min(Math.abs(x), boardWidth / 2 - 0.4)
    const tz = z === 0 ? 0 : Math.sign(z) * Math.min(Math.abs(z), boardLength / 2 - 0.4)
    tube(
      g,
      [
        [x, -0.08, z],
        [x, 0.36, z],
        [(x + tx) / 2, 0.79, (z + tz) / 2],
        [tx, 0.82, tz],
      ],
      0.112,
      m.solder,
      10,
    )
    cylinder(g, [tx, 0.744, tz], 0.29, 0.1, m.brass, undefined, 0.28, 16)
    const alongX = Math.abs(x) > Math.abs(z)
    const run = alongX ? Math.abs(tx) - shoulder + 0.2 : Math.abs(tz) - length / 2 + 0.2
    block(
      g,
      [tx - (alongX ? (Math.sign(x) * run) / 2 : 0), 0.71, tz - (alongX ? 0 : (Math.sign(z) * run) / 2)],
      [alongX ? run : 0.135, 0.02, alongX ? 0.135 : run],
      trace,
    )
    if (timer) {
      const edgeX = alongX ? tx : x * 1.67
      const edgeZ = alongX ? tz + 0.57 : tz * 0.92
      print(g, [edgeX, 0.727, edgeZ], 1.39, 0.52, inscription(pin.name, '#d9eee9'))
    }
  }
  block(g, [0, 1.48, 0], [width, 1.19, length], m.resin, 0.17)
  block(g, [0, 1.46, 0], [width + 0.052, 0.119, length + 0.04], m.dark, 0.05)
  for (const side of [-1, 1])
    for (let n = 0; n < 4; n++) {
      const z = (n - 1.5) * length * 0.228
      const lead = timer ? 0.63 : 0.34
      const x = side * (shoulder + 0.65 * span)
      block(g, [x, 0.763, z], [span * 0.89, 0.114, lead + 0.15], m.brass, 0.046)
      block(g, [x, 0.836, z], [span * 0.85, 0.125, lead], m.solder, 0.05)
      block(g, [x - side * 0.118, 1.132, z], [0.144, 0.741, lead], m.solder, 0.038, [0, 0, side * 0.21])
      block(g, [side * (shoulder + span * 0.14), 1.458, z], [span * 0.68, 0.145, lead], m.solder, 0.059)
    }
  cylinder(g, [0, 2.078, -0.451 * length], width * 0.089, 0.012, m.dark)
  cylinder(g, [-width * 0.344, 2.084, -0.378 * length], width * 0.048, 0.025, m.enamel)
  print(
    g,
    [0, 2.087, -0.053 * length],
    width * 0.91,
    width * 0.308,
    inscription(chipCodes[p.kind] ?? p.kind.toUpperCase(), '#d9ddd9'),
  )
  if (timer || p.kind === 'lm386') {
    print(g, [0, 2.087, 0.126 * length], width * 0.82, width * 0.136, inscription('A S T R A', '#96a1a0'))
  }
}

export function active(g: T.Group, m: Finishes, p: Part) {
  switch (p.kind) {
    case 'diode':
    case 'schottky':
    case 'zener':
      return diode(g, m, p.kind)
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
    case 'regulator':
      return semiconductor(g, m, p)
    default:
      return chip(g, m, p)
  }
}
