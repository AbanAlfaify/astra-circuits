import * as T from 'three'
import { catalog } from '../catalog'
import type { Part } from '../types'
import { control } from './controls'
import { output } from './outputs'
import { passive } from './passives'
import { active } from './semiconductors'
import { cylinder, finishes, lathe, type Finishes } from './shapes'

export { disposeObject } from './shapes'
export { setOutput } from './outputs'

function pad(g: T.Group, m: Finishes, index: number, x: number, z: number) {
  const pin = new T.Group()
  pin.name = 'pin:' + index
  pin.position.set(x, 0, z)
  g.add(pin)
  cylinder(pin, [0, 0.043, 0], 0.405, 0.073, m.brass, undefined, 0.397, 18)
  lathe(
    pin,
    [
      [0.34, 0.077],
      [0.306, 0.105],
      [0.242, 0.148],
      [0.18, 0.25],
      [0.128, 0.29],
      [0, 0.29],
    ],
    m.solder,
  )
}

/** Unplaced local model, with +Y up and +Z towards the bottom of the schematic. */
export function createPart(part: Part) {
  const group = new T.Group()
  group.name = part.id
  group.userData.partId = part.id
  const m = finishes()
  const kind = part.kind
  switch (kind) {
    case 'resistor':
    case 'polarized':
    case 'capacitor':
    case 'inductor':
    case 'transformer':
    case 'ldr':
    case 'thermistor':
    case 'crystal':
      passive(group, m, part)
      break
    case 'battery':
    case 'current':
    case 'dc':
    case 'sine':
    case 'pulse':
    case 'triangle':
    case 'am':
    case 'switch':
    case 'spdt':
    case 'pot':
    case 'relay':
    case 'ammeter':
    case 'ground':
    case 'probe':
    case 'junction':
      control(group, m, part)
      break
    case 'led':
    case 'speaker':
    case 'lamp':
      output(group, m, part)
      break
    case 'diode':
    case 'schottky':
    case 'zener':
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
    case 'regulator':
    case 'opamp':
    case 'comparator':
    case 'timer':
    case 'lm386':
    case 'not':
    case 'buffer':
    case 'and':
    case 'nand':
    case 'or':
    case 'nor':
    case 'xor':
    case 'xnor':
      active(group, m, part)
      break
    default:
      throw new Error('No model for ' + (kind satisfies never))
  }
  catalog[kind].pins.forEach(({ x, y }, i) => pad(group, m, i, x, y))
  return group
}

export function place(group: T.Group, part: Part) {
  group.rotation.y = (-part.rotation * Math.PI) / 180
  group.position.set(part.x, 0, part.y)
  return group
}
