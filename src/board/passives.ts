import * as T from 'three'
import type { Part } from '../types'
import {
  across,
  block,
  cylinder,
  finish,
  ink,
  inscription,
  lathe,
  print,
  smallNumber,
  tau,
  torus,
  tube,
  type Finishes,
  type Triplet,
} from './shapes'

/** Standard component leads bend from a pair of pads into an axial or radial package. */
export function leads(group: T.Group, mat: T.Material, x: number, height: number, diameter = 0.19) {
  for (const sign of [-1, 1]) {
    const bend = Math.min(0.58, height * 0.44)
    tube(
      group,
      [
        [sign * 4, -0.12, 0],
        [sign * 4, height - bend, 0],
        [sign * (4 - bend * 0.29), height - bend * 0.29, 0],
        [sign * (4 - bend), height, 0],
        [x * sign, height, 0],
      ],
      diameter / 2,
      mat,
    )
  }
}

const stripes = [
  0x171416, 0x734222, 0xcc3326, 0xf58226, 0xf2d450, 0x1d9049, 0x255ab5, 0x733989, 0x70747a, 0xf5f1e9,
]

function resistor(group: T.Group, mat: Finishes, resistance: number) {
  const y = 1.13
  leads(group, mat.solder, 2.1, y)
  const profile: [number, number][] = [
    [0, -2.43],
    [0.49, -2.43],
    [0.75, -2.33],
    [0.88, -2.16],
    [0.93, -1.96],
    [0.93, -1.71],
    [0.89, -1.5],
    [0.83, -1.29],
    [0.81, -1.12],
    [0.81, 1.12],
    [0.83, 1.29],
    [0.89, 1.5],
    [0.93, 1.71],
    [0.93, 1.96],
    [0.88, 2.16],
    [0.75, 2.33],
    [0.49, 2.43],
    [0, 2.43],
  ]
  lathe(group, profile, finish(0xe5c18b, 0.46), [0, y, 0], across)
  // A conventional four-band approximation, rounded to two significant digits.
  const [mantissa, exponent] = resistance.toExponential(1).split('e')
  const digits = Math.round(Number(mantissa) * 10)
  const power = Number(exponent) - 1
  const multiplier =
    power === -1 ? mat.brass : power === -2 ? mat.solder : finish(power === -3 ? 0xe576aa : stripes[power])
  const bands = [
    finish(stripes[Math.floor(digits / 10)]),
    finish(stripes[digits % 10]),
    multiplier,
    mat.brass,
  ]
  bands.forEach((m, i) =>
    cylinder(
      group,
      [[-1.84, -0.82, 0.13, 1.84][i], y, 0],
      i === 0 || i === 3 ? 0.942 : 0.825,
      0.305,
      m,
      across,
    ),
  )
}

function electrolytic(group: T.Group, m: Finishes, c: number) {
  leads(group, m.solder, 0.9, 0.57)
  const skin = finish(0x193654, 0.36, 0.1)
  const wrap = ink(768, 384, (ctx, w, h) => {
    ctx.fillStyle = '#152b45'
    ctx.fillRect(0, 0, w, h)
    // A conventional stripe marks the negative lead, local +X.
    ctx.fillStyle = '#d7ded7'
    ctx.fillRect(w * 0.18, 0, w * 0.14, h)
    for (const y of [69, 189, 305]) {
      ctx.fillStyle = '#333e53'
      ctx.fillRect(w * 0.21, y, w * 0.08, 13)
    }
    ctx.fillStyle = '#ede9d8'
    ctx.textAlign = 'center'
    ctx.font = 'bold 63px Arial'
    for (const x of [-21, 349, 548, 747]) {
      ctx.fillText(smallNumber(c, 'F'), x, 131, 200)
      ctx.fillText('AL', x, 242, 172)
    }
    ctx.font = '32px Arial'
    for (const x of [-21, 349, 548, 747]) ctx.fillText('105°C', x, 320)
  })
  if (wrap) {
    skin.map = wrap
    skin.color.setHex(0xffffff)
  }
  cylinder(group, [0, 0.62, 0], 1.39, 0.36, m.resin)
  cylinder(group, [0, 2.94, 0], 1.57, 4.45, skin)
  for (const h of [0.81, 5.11]) torus(group, [0, h, 0], 1.45, 0.13, m.dark)
  cylinder(group, [0, 5.19, 0], 1.32, 0.118, m.solder)
  for (const a of [-1, 1])
    block(group, [0, 5.25, 0], [2.23, 0.02, 0.055], m.steel, 0, [0, (Math.PI / 4) * a, 0])
}

export function winding(
  group: T.Group,
  core: T.Material,
  metal: T.Material,
  center: Triplet,
  radius: number,
  height: number,
  turns: number,
) {
  const [x, y, z] = center
  cylinder(group, center, radius * 0.9, height + 0.16, core)
  for (const s of [1, -1]) cylinder(group, [x, y + s * (height / 2 + 0.12), z], radius * 1.21, 0.3, core)
  const helix: Triplet[] = []
  for (let i = 0; i <= 22 * turns; i++) {
    const f = i / (22 * turns),
      angle = tau * turns * f
    helix.push([x + radius * Math.cos(angle), y + height * (f - 0.5), z + radius * Math.sin(angle)])
  }
  tube(group, helix, (height / turns) * 0.46, metal, 22 * turns)
}

function transformer(group: T.Group, m: Finishes) {
  for (const sign of [-1, 1]) {
    for (const z of [-2, 2]) {
      tube(
        group,
        [
          [4 * sign, -0.1, z],
          [4 * sign, 0.43, z],
          [3.55 * sign, 0.67, z],
          [2.4 * sign, 0.67, 0.65 * z],
        ],
        0.12,
        m.solder,
      )
    }
    winding(group, m.resin, m.copper, [sign * 1.57, 2.26, 0], 1.13, 2.4, 10)
  }
  for (const h of [0.66, 3.94]) {
    block(group, [0, h, 0], [5.91, 0.4, 3.2], m.dark, 0.1)
    for (let layer = 0; layer < 8; layer++) {
      block(group, [0, h + 0.1, (layer - 3.5) * 0.39], [5.94, 0.29, 0.36], m.steel, 0.04)
    }
  }
  block(group, [0, 4.22, 0], [1.85, 0.14, 3.21], m.resin, 0.05)
  for (const sign of [-1, 1])
    cylinder(group, [0, 4.32, sign * 1.07], 0.29, 0.19, m.solder, undefined, 0.29, 6)
}

function quartz(group: T.Group, m: Finishes, frequency: number) {
  leads(group, m.solder, 1.52, 0.56)
  block(group, [0, 0.66, 0], [5.32, 0.42, 2.21], m.steel, 0.2)
  block(group, [0, 2.03, 0], [4.88, 2.58, 1.97], m.solder, 0.54)
  print(group, [0, 3.33, 0], 3.84, 0.79, inscription(smallNumber(frequency, 'Hz'), '#263645'))
}

function disc(group: T.Group, m: Finishes, mark: string, color: number) {
  for (const sign of [-1, 1]) {
    tube(
      group,
      [
        [sign * 4, -0.1, 0],
        [sign * 3.94, 0.46, 0],
        [sign * 3.3, 0.61, 0],
        [sign * 1.35, 0.61, 0],
        [sign * 0.93, 0.88, 0],
        [sign * 0.91, 1.74, 0],
      ],
      0.095,
      m.solder,
    )
  }
  const resin = finish(color, 0.32)
  const carrier = new T.Group()
  group.add(carrier)
  carrier.position.y = 2.57
  carrier.rotation.x = -0.36
  cylinder(carrier, [0, 0, 0], 1.93, 0.91, resin, [Math.PI / 2, 0, 0])
  torus(carrier, [0, 0, 0], 1.9, 0.46, resin, [0, 0, 0])
  print(carrier, [0, 0, 0.47], 3.25, 1.05, inscription(mark, '#312212'), [0, 0, 0])
}

function ldr(group: T.Group, m: Finishes) {
  leads(group, m.solder, 1.2, 0.66)
  cylinder(group, [0, 0.91, 0], 1.88, 0.73, finish(0x984937))
  cylinder(group, [0, 1.29, 0], 1.76, 0.12, finish(0xf0cfb8))
  torus(group, [0, 1.35, 0], 1.78, 0.1, m.solder)
  print(group, [0, 1.365, 0], 3.31, 3.31, (ctx, w, h) => {
    ctx.strokeStyle = '#ad3320'
    ctx.lineWidth = 19
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(32, h / 2)
    for (let i = 0; i < 8; i++) {
      const x = 52 + 40 * i
      const extent = Math.sqrt((0.439 * w) ** 2 - (x - 0.5 * w) ** 2)
      const turn = 0.5 * h + (i % 2 ? 1 : -1) * extent * 0.8
      ctx.lineTo(x, turn)
      ctx.lineTo(x + 17, turn)
      ctx.lineTo(x + 17, 0.5 * h)
    }
    ctx.lineTo(w - 24, h / 2)
    ctx.stroke()
  })
}

export function passive(group: T.Group, m: Finishes, p: Part) {
  const v = p.values
  switch (p.kind) {
    case 'resistor':
      return resistor(group, m, v.resistance)
    case 'polarized':
      return electrolytic(group, m, v.capacitance)
    case 'capacitor':
      return disc(group, m, smallNumber(v.capacitance, 'F'), 0xf68a30)
    case 'thermistor':
      return disc(group, m, 'NTC', 0x4eade0)
    case 'ldr':
      return ldr(group, m)
    case 'inductor':
      leads(group, m.solder, 1, 0.68)
      winding(group, m.resin, m.copper, [0, 2.25, 0], 1.6, 2.85, 11)
      print(group, [0, 3.967, 0], 2.99, 1.16, inscription(smallNumber(v.inductance, 'H')))
      break
    case 'crystal':
      return quartz(group, m, v.frequency)
    case 'transformer':
      return transformer(group, m)
  }
}
