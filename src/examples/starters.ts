import { makePart as p } from '../catalog'
import type { Analysis, Design, Wire } from '../types'

export type Example = {
  design: Design
  summary: string
  tryIt: string
  group: 'Basics' | 'Signals' | 'Analog' | 'Digital' | 'Radio'
}

export const defaultAnalysis: Analysis = { mode: 'tran', duration: 0.004, startHz: 10, endHz: 1e6 }
export function blank(name = 'Untitled circuit'): Design {
  return {
    version: 1,
    name,
    analysis: { ...defaultAnalysis, mode: 'op' },
    parts: [],
    wires: [],
    channels: [],
  }
}

export type Link = [string, string, ...[number, number][]]
export const wires = (links: Link[]): Wire[] =>
  links.map(([from, to, ...turns], i) => ({
    id: 'W' + (i + 1),
    from,
    to,
    ...(turns.length ? { via: turns.map(([x, y]) => ({ x, y })) } : {}),
  }))
const ground = (n: number, x: number, y: number) => p('ground', 'GND' + n, x, y)
const node = (n: number, x: number, y: number) => p('junction', 'J' + n, x, y)

export const blinker: Example = {
  group: 'Basics',
  summary: 'Watch a 555 timer switch an LED as the capacitor charges and discharges.',
  tryIt: 'Change R2 from 10 kΩ to 22 kΩ. Count how many flashes fit in the same time.',
  design: {
    ...blank('Blinking LED'),
    analysis: { ...defaultAnalysis, duration: 0.6 },
    parts: [
      p('battery', 'BT1', -25, 0, { voltage: 5 }, 90),
      p('timer', 'U1', 2, 0),
      p('resistor', 'R1', -15, -9, { resistance: 4700 }, 90),
      p('resistor', 'R2', -15, 2, { resistance: 10000 }, 90),
      p('polarized', 'C1', -15, 11, { capacitance: 10e-6 }, 90),
      p('capacitor', 'C2', 4, 12, { capacitance: 10e-9 }, 90),
      p('resistor', 'R3', 15, 0, { resistance: 330 }),
      p('led', 'D1', 23, 7, { color: 0 }, 90),
      node(1, -15, -14),
      node(2, -15, -3),
      node(3, -8, 2),
      node(4, 0, -14),
      node(5, -15, 17),
      node(6, 0, 17),
      node(7, 4, 17),
      ground(1, 0, 19),
    ],
    wires: wires([
      ['BT1:0', 'J1:0', [-25, -14]],
      ['J1:0', 'J4:0'],
      ['J1:0', 'R1:0'],
      ['J4:0', 'U1:7'],
      ['J4:0', 'U1:3', [4, -14]],
      ['R1:1', 'J2:0'],
      ['J2:0', 'U1:6'],
      ['J2:0', 'R2:0'],
      ['R2:1', 'C1:0'],
      ['R2:1', 'J3:0', [-8, 6]],
      ['J3:0', 'U1:5', [-8, 0]],
      ['J3:0', 'U1:1'],
      ['C1:1', 'J5:0'],
      ['BT1:1', 'J5:0', [-25, 17]],
      ['J5:0', 'J6:0'],
      ['U1:0', 'J6:0'],
      ['J6:0', 'GND1:0'],
      ['J6:0', 'J7:0'],
      ['U1:4', 'C2:0'],
      ['C2:1', 'J7:0'],
      ['U1:2', 'R3:0'],
      ['R3:1', 'D1:0', [23, 0]],
      ['D1:1', 'J7:0', [23, 17]],
    ]),
    channels: [
      { positive: 'U1:2', label: 'Output' },
      { positive: 'C1:0', label: 'Capacitor' },
    ],
  },
}

export const divider: Example = {
  group: 'Basics',
  summary: 'Two equal resistors split a 5 V supply in half.',
  tryIt: 'Double R2 to 2 kΩ. The middle point rises from 2.5 V to about 3.33 V.',
  design: {
    ...blank('Voltage divider'),
    parts: [
      p('battery', 'BT1', -12, 0, {}, 90),
      p('resistor', 'R1', 2, -6, {}, 90),
      p('resistor', 'R2', 2, 6, {}, 90),
      node(1, 2, 0),
      p('probe', 'TP1', 13, 0),
      ground(1, 2, 13),
    ],
    wires: wires([
      ['BT1:0', 'R1:0', [-12, -12], [2, -12]],
      ['R1:1', 'J1:0'],
      ['J1:0', 'TP1:0'],
      ['J1:0', 'R2:0'],
      ['R2:1', 'GND1:0'],
      ['BT1:1', 'GND1:0', [-12, 13]],
    ]),
    channels: [
      { positive: 'TP1:0', label: 'Midpoint' },
      { positive: 'R1:0', current: true, label: 'Current' },
    ],
  },
}

export const firstLight: Example = {
  group: 'Basics',
  summary: 'A battery, a switch, a resistor and a light.',
  tryIt: 'Toggle S1 to turn the light off. Close it again, then increase the resistance.',
  design: {
    ...blank('First light'),
    parts: [
      p('battery', 'BT1', -14, 0, {}, 90),
      p('switch', 'S1', -7, -8),
      p('resistor', 'R1', 6, -8, { resistance: 330 }),
      p('led', 'D1', 14, 0, { color: 1 }, 90),
      ground(1, 0, 8),
    ],
    wires: wires([
      ['BT1:0', 'S1:0', [-14, -8]],
      ['S1:1', 'R1:0'],
      ['R1:1', 'D1:0', [14, -8]],
      ['D1:1', 'GND1:0', [14, 8]],
      ['BT1:1', 'GND1:0', [-14, 8]],
    ]),
    channels: [
      { positive: 'D1:0', current: true, label: 'LED current' },
      { positive: 'D1:0', label: 'LED voltage' },
    ],
  },
}

export const lowPass: Example = {
  group: 'Signals',
  summary: 'Combine a resistor and capacitor to quiet higher frequencies.',
  tryIt: 'Move the cursor to 1.59 kHz. Increase C1 to move the cutoff to the left.',
  design: {
    ...blank('Low-pass filter'),
    analysis: { ...defaultAnalysis, mode: 'ac' },
    parts: [
      p('sine', 'V1', -14, 0, { amplitude: 1 }, 90),
      p('resistor', 'R1', -4, -9),
      node(1, 5, -9),
      p('capacitor', 'C1', 5, 0, { capacitance: 1e-7 }, 90),
      p('probe', 'TP1', 15, -9),
      ground(1, 5, 8),
    ],
    wires: wires([
      ['V1:0', 'R1:0', [-14, -9]],
      ['R1:1', 'J1:0'],
      ['J1:0', 'TP1:0'],
      ['J1:0', 'C1:0'],
      ['C1:1', 'GND1:0'],
      ['V1:1', 'GND1:0', [-14, 8]],
    ]),
    channels: [
      { positive: 'TP1:0', label: 'Filtered' },
      { positive: 'V1:0', label: 'Input' },
    ],
  },
}
export const charge: Example = {
  group: 'Signals',
  summary: 'A square wave repeatedly charges and drains a capacitor.',
  tryIt: 'Change C1 to 220 nF. The orange trace takes longer to catch up.',
  design: {
    ...lowPass.design,
    name: 'Capacitor charging',
    analysis: { ...defaultAnalysis },
    parts: lowPass.design.parts.map((part) => (part.id === 'V1' ? p('pulse', 'V1', -14, 0, {}, 90) : part)),
    channels: [
      { positive: 'V1:0', label: 'Input' },
      { positive: 'C1:0', label: 'Capacitor' },
    ],
  },
}
