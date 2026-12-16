import * as T from 'three'
import type { Part } from '../types'
import {
  bead,
  block,
  cylinder,
  finish,
  ink,
  lathe,
  rod,
  tau,
  torus,
  tube,
  type Finishes,
  type Triplet,
} from './shapes'
import { leads } from './passives'

const drivers = new WeakMap<T.Group, (level: number) => void>()
const lightColors = [0xff1115, 0x22ff64, 0x1885ff, 0xffa11c, 0xf6faff]
const shellColors = [0xf61a1a, 0x1aa440, 0x175cdb, 0xff8125, 0xb6d4ed]

function glow(g: T.Group, color: number, center: Triplet, diameter: number) {
  const map = ink(128, 128, (ctx, w, h) => {
    const r = w * 0.5
    const fade = ctx.createRadialGradient(r, r, 0, r, r, r)
    fade.addColorStop(0, '#fff')
    fade.addColorStop(0.23, 'rgba(255,255,255,.89)')
    fade.addColorStop(0.49, 'rgba(255,255,255,.28)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
  })
  if (!map) return
  const material = new T.SpriteMaterial({
    map,
    color,
    opacity: 0,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const halo = new T.Sprite(material)
  halo.scale.set(0, 0, 1)
  halo.userData.diameter = diameter
  halo.position.set(...center)
  halo.raycast = () => {}
  halo.renderOrder = 5
  g.add(halo)
  return halo
}

function led(g: T.Group, m: Finishes, index: number) {
  leads(g, m.solder, 0.62, 0.71)
  const color = lightColors[index]
  const shell = new T.MeshPhysicalMaterial({
    color: shellColors[index],
    roughness: 0.26,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    emissive: color,
    emissiveIntensity: 0,
    transparent: true,
    opacity: 0.79,
    depthWrite: false,
  })
  const lip = finish(shellColors[index], 0.24)
  lip.emissive.setHex(color)
  lip.emissiveIntensity = 0
  for (const side of [-1, 1]) {
    block(g, [side * 0.71, 1.91, 0], [0.321, 2.54, 0.33], m.solder)
    block(g, [side * 0.71, 1.31, 0], [0.515, 0.19, 0.42], m.solder)
  }
  cylinder(g, [0.27, 3.06, 0], 0.39, 0.6, m.solder, undefined, 0.725)
  cylinder(g, [0, 1.625, 0], 1.88, 0.39, lip)
  torus(g, [0, 1.81, 0], 1.785, 0.104, lip)
  const lens = lathe(
    g,
    [
      [0, 1.81],
      [1.69, 1.81],
      [1.69, 3.98],
      [1.66, 4.29],
      [1.58, 4.58],
      [1.42, 4.91],
      [1.19, 5.17],
      [0.91, 5.411],
      [0.64, 5.539],
      [0.326, 5.641],
      [0, 5.68],
    ],
    shell,
  )
  lens.name = 'lens'
  lens.castShadow = false
  const die = finish(0xfffbef, 0.24)
  die.emissive.setHex(color)
  die.emissiveIntensity = 0
  bead(g, [0.27, 3.39, 0], 0.465, die, [1, 0.45, 1])
  tube(
    g,
    [
      [-0.74, 3.09, 0],
      [-0.68, 3.62, 0],
      [-0.37, 3.89, 0],
      [0.18, 3.57, 0],
    ],
    0.035,
    m.brass,
    13,
    6,
  )
  const halo = glow(g, color, [0, 3.82, 0], 11.6)
  drivers.set(g, (intensity) => {
    die.emissiveIntensity = intensity * 6.8
    lip.emissiveIntensity = intensity * 0.7
    shell.emissiveIntensity = intensity * 2.6
    if (halo) {
      halo.visible = intensity > 0.0001
      halo.scale.setScalar(halo.visible ? halo.userData.diameter : 0)
      halo.material.opacity = intensity * 0.95
    }
  })
}

function lamp(g: T.Group, m: Finishes) {
  leads(g, m.solder, 1, 0.61)
  cylinder(g, [0, 0.65, 0], 1.6, 0.46, m.resin)
  cylinder(g, [0, 1.37, 0], 1.23, 1.23, m.brass)
  for (let i = 0; i < 4; i++) torus(g, [0, 0.95 + 0.29 * i, 0], 1.251, 0.144, m.solder)
  const glass = new T.MeshPhysicalMaterial({
    color: 0xaacbd8,
    opacity: 0.28,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    clearcoat: 1,
    clearcoatRoughness: 0.16,
    roughness: 0.23,
    emissive: 0xffb536,
    emissiveIntensity: 0,
  })
  const bulb = lathe(
    g,
    [
      [0, 1.87],
      [1.09, 1.87],
      [1.12, 2.23],
      [1.37, 2.61],
      [1.99, 3.45],
      [2.21, 3.99],
      [2.24, 4.55],
      [2.1, 5.21],
      [1.79, 5.8],
      [1.41, 6.154],
      [0.93, 6.463],
      [0.49, 6.617],
      [0, 6.67],
    ],
    glass,
  )
  bulb.castShadow = false
  for (const sign of [-1, 1]) rod(g, [sign * 0.28, 1.83, 0], [sign * 0.94, 4.26, 0], 0.062, m.steel)
  const filament = finish(0x9a633e)
  filament.emissive.setHex(0xffcf67)
  filament.emissiveIntensity = 0
  const helix: Triplet[] = []
  for (let i = 0; i <= 80; i++) {
    const t = i / 80
    helix.push([1.88 * t - 0.94, 4.26 + 0.17 * Math.cos(tau * 8 * t), 0.16 * Math.sin(tau * 8 * t)])
  }
  tube(g, helix, 0.069, filament, 80).name = 'filament'
  const halo = glow(g, 0xffae3b, [0, 4.27, 0], 13)
  drivers.set(g, (intensity) => {
    filament.emissiveIntensity = 19 * intensity
    glass.emissiveIntensity = 2.3 * intensity
    glass.opacity = 0.28 + 0.26 * intensity
    if (halo) {
      halo.visible = intensity > 0.0001
      halo.scale.setScalar(halo.visible ? halo.userData.diameter : 0)
      halo.material.opacity = intensity
    }
  })
}

function speaker(g: T.Group, m: Finishes) {
  leads(g, m.solder, 2.06, 1.12)
  cylinder(g, [0, 0.66, 0], 1.77, 0.99, m.dark)
  torus(g, [0, 0.99, 0], 1.757, 0.083, m.solder)
  lathe(
    g,
    [
      [1.89, 1.07],
      [3.15, 2.105],
    ],
    m.steel,
  )
  const rim = lathe(
    g,
    [
      [2.77, 1.95],
      [3.22, 1.95],
      [3.27, 2.05],
      [3.27, 2.23],
      [3.19, 2.29],
      [2.76, 2.29],
      [2.71, 2.16],
      [2.77, 1.95],
    ],
    m.brass,
  )
  rim.receiveShadow = true
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6,
      x = 3 * Math.cos(a),
      z = 3 * Math.sin(a)
    cylinder(g, [x, 2.29, z], 0.163, 0.051, m.dark, undefined, 0.147, 12)
    cylinder(g, [x, 2.32, z], 0.103, 0.022, m.resin, undefined, 0.103, 12)
  }
  torus(g, [0, 2.18, 0], 2.507, 0.264, m.resin)
  const cone = new T.Group()
  cone.name = 'membrane'
  g.add(cone)
  lathe(
    cone,
    [
      [2.57, 2.193],
      [2.319, 2.193],
      [0.85, 1.34],
      [0.71, 1.213],
      [0, 1.11],
    ],
    finish(0x32383e, 0.82),
  )
  for (let i = 0; i < 4; i++) torus(cone, [0, 1.81 + i * 0.087, 0], 1.659 + i * 0.149, 0.043, m.resin)
  bead(cone, [0, 1.51, 0], 0.989, m.dark, [1, 0.785, 1])
  const terminal = finish(0xcc2929)
  cylinder(g, [-3.39, 1.07, 0], 0.21, 0.246, terminal)
  // The display samples current magnitude. Hold that displacement until the
  // simulated value changes, including at a paused cursor or at steady DC.
  drivers.set(g, (level) => {
    cone.position.y = level * 0.237
  })
}

export function output(g: T.Group, m: Finishes, p: Part) {
  if (p.kind === 'speaker') speaker(g, m)
  else if (p.kind === 'led') led(g, m, p.values.color)
  else lamp(g, m)
  setOutput(g, 0)
}

export function setOutput(g: T.Group, level: number) {
  drivers.get(g)?.(Number.isFinite(level) ? T.MathUtils.clamp(level, 0, 1) : 0)
}
