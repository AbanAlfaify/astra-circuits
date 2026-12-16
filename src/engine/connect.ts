import { catalog } from '../catalog'
import type { Circuit, Kind, Part, Terminal } from '../types'

/** Wires and repeated ground symbols are the only implicit electrical joins. */
class Groups {
  private readonly parent = new Map<string, string>()

  root(node: string): string {
    const path = []
    while (this.parent.has(node)) {
      path.push(node)
      node = this.parent.get(node)!
    }
    for (const item of path) this.parent.set(item, node)
    return node
  }

  join(a: string, b: string): boolean {
    const x = this.root(a),
      y = this.root(b)
    if (x === y) return false
    this.parent.set(x, y)
    return true
  }
}

const terminal = (part: Part, index: number) => part.id + ':' + index

// Validate the input just before generating SPICE text. No design name, arbitrary
// user string, or property outside the known electrical schema enters the deck.
function checkPart(part: Part, ids: Set<string>) {
  if (
    !part ||
    typeof part.id !== 'string' ||
    !/^[A-Z]{1,6}[1-9][0-9]{0,4}$/.test(part.id) ||
    typeof part.kind !== 'string' ||
    !Object.hasOwn(catalog, part.kind)
  ) {
    throw Error('Unknown part or invalid part ID. Please check the design.')
  }
  if (ids.has(part.id)) throw Error('Two components use ID ' + part.id + '. Give each part its own ID.')
  ids.add(part.id)
  for (const field of catalog[part.kind].fields) {
    const n = part.values?.[field.key]
    if (
      !Number.isFinite(n) ||
      n < field.min ||
      n > field.max ||
      (field.choices && !field.choices.some((c) => c.value === n))
    ) {
      throw Error(part.id + ' needs a valid ' + field.label.toLowerCase() + ' setting.')
    }
  }
}

const optional: Partial<Record<Kind, number[]>> = {
  timer: [2, 4, 6],
  lm386: [2],
  regulator: [2],
  opamp: [2],
  comparator: [2],
  not: [1],
  buffer: [1],
  and: [2],
  or: [2],
  nand: [2],
  nor: [2],
  xor: [2],
  xnor: [2],
}

function checkPins(part: Part, connected: Set<string>) {
  if (part.kind === 'ground') return
  const { pins } = catalog[part.kind]
  const unused = pins.map((_, i) => i).filter((i) => !connected.has(terminal(part, i)))
  if (part.kind === 'pot' && unused.length < 2) return
  if (part.kind === 'spdt' && !unused.includes(0) && unused.length < 2) return
  const missing = unused.find((i) => !optional[part.kind]?.includes(i))
  if (missing !== undefined) {
    throw Error(
      'Connect ' + part.id + ' (' + pins[missing].name + ') to another pin, or remove the unused part.',
    )
  }
}

export type Network = {
  terminals: Map<Terminal, string>
  nets: Map<Part, string[]>
}

// Ideal voltage sources define an exact constraint on a pair of nodes. Even
// matching sources in parallel do not define how the branch current splits.
function checkTopology(nets: Map<Part, string[]>) {
  const branches = new Groups()
  const ideal = new Groups()
  for (const [part, nodes] of nets) {
    const [a, b, c, d] = nodes
    const { kind, id } = part
    if (kind === 'ground' || kind === 'junction' || kind === 'probe') continue
    if (nodes.length === 2 && a === b) {
      throw Error(
        id + ' is shorted. Both pins are on the same wire. Remove the bypass or move one connection.',
      )
    }
    if (
      ['dc', 'battery', 'sine', 'triangle', 'pulse'].includes(kind) ||
      (kind === 'inductor' && part.values.resistance === 0)
    ) {
      if (!ideal.join(a, b)) {
        throw Error(
          'An ideal source loop includes ' + id + '. Remove a parallel supply or add series resistance.',
        )
      }
    }
    // Every analysis starts at a DC operating point. A current source fixes
    // its current but leaves the voltage undefined without another branch.
    // Both branches of the crystal model contain a series capacitor.
    if (['current', 'capacitor', 'polarized', 'crystal'].includes(kind)) continue
    if (kind === 'transformer' || kind === 'relay') {
      branches.join(a, b)
      branches.join(c, d)
    } else {
      for (const node of nodes.slice(1)) branches.join(a, node)
    }
  }
  const ground = branches.root('0')
  for (const [part, nodes] of nets) {
    const i = nodes.findIndex((node) => branches.root(node) !== ground)
    if (i >= 0)
      throw Error(
        'The section at ' +
          part.id +
          ' (' +
          catalog[part.kind].pins[i].name +
          ') has no DC ground reference. Connect a return path to ground.',
      )
  }
}

export function connect(circuit: Circuit): Network {
  if (!circuit || !Array.isArray(circuit.parts) || !Array.isArray(circuit.wires) || !circuit.parts.length) {
    throw Error('Add a source, a load, and a ground to start a circuit.')
  }
  const { parts, wires } = circuit
  if (parts.length > 200 || wires.length > 500)
    throw Error('Use at most 200 parts and 500 wires per simulation.')
  const ids = new Set<string>(),
    ports = new Set<string>(),
    connected = new Set<string>()
  const links = new Groups()
  let ground: string | undefined
  for (const part of parts) {
    checkPart(part, ids)
    catalog[part.kind].pins.forEach((_, i) => ports.add(terminal(part, i)))
    if (part.kind === 'ground') {
      const pin = terminal(part, 0)
      if (ground) links.join(ground, pin)
      ground = pin
    }
  }
  if (!ground)
    throw Error('Add a Ground and wire it to the circuit’s return. The simulator needs a 0 V reference.')
  if (!parts.some((p) => catalog[p.kind].category === 'Sources')) {
    throw Error('Add a battery or signal source and wire it into your circuit.')
  }
  for (const wire of wires) {
    if (!wire || !ports.has(wire.from) || !ports.has(wire.to) || wire.from === wire.to) {
      throw Error('A wire has an invalid endpoint. Reconnect it to two different pins.')
    }
    links.join(wire.from, wire.to)
    connected.add(wire.from)
    connected.add(wire.to)
  }
  const names = new Map([[links.root(ground), '0']])
  const terminals = new Map<Terminal, string>(),
    nets = new Map<Part, string[]>()
  for (const part of parts) {
    checkPins(part, connected)
    const nodes = catalog[part.kind].pins.map((_, i) => {
      const pin = terminal(part, i)
      const root = links.root(pin)
      const name = names.get(root) ?? 'n' + names.size
      names.set(root, name)
      terminals.set(pin, name)
      return name
    })
    nets.set(part, nodes)
  }
  checkTopology(nets)
  return { terminals, nets }
}
