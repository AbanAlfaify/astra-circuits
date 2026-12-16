import { strToU8, strFromU8, zlibSync, unzlibSync } from 'fflate'
import { catalog } from './catalog'
import { maxParts, maxWires, maxChannels, maxBends, channelKey } from './editor'
import { examples } from './examples'
import type { Design, Kind, Mode, Point, Rotation } from './types'

type Obj = Record<string, unknown>
export const sizeLimit = 1024 * 1024
const check = (valid: unknown, reason: string) => {
  if (!valid) throw Error(reason)
}
const obj = (v: unknown) => {
  check(v && typeof v === 'object' && !Array.isArray(v), 'Expected a circuit object.')
  return v as Obj
}
const list = (v: unknown, max: number, name: string) => {
  check(Array.isArray(v) && v.length <= max, 'Check the list of ' + name + '. The limit is ' + max + '.')
  return v as unknown[]
}
const num = (v: unknown, min: number, max: number, key: string) => {
  check(typeof v === 'number' && Number.isFinite(v) && min <= v && v <= max, 'Invalid ' + key + '.')
  return v as number
}
const text = (v: unknown, max: number) => {
  check(
    typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\x00-\x1f\x7f]/.test(v),
    'Check the circuit name or label.',
  )
  return (v as string).trim()
}
const point = (v: unknown): Point => {
  const { x, y } = obj(v)
  check(Number.isInteger(x) && Number.isInteger(y), 'Circuit points must be on the grid.')
  return { x: num(x, -5000, 5000, 'position'), y: num(y, -5000, 5000, 'position') }
}

// Rebuild only the supported schema. Unfinished but editable circuits are valid projects.
export function validate(v: unknown): Design {
  const d = obj(v),
    analysis = obj(d.analysis)
  check(d.version === 1, 'This is not an Astra Circuits version 1 project.')
  const name = text(d.name, 80),
    mode = analysis.mode as Mode
  check(['op', 'ac', 'tran'].includes(mode), 'Unknown simulation mode.')
  const duration = num(analysis.duration, 1e-12, 1e5, 'duration')
  const startHz = num(analysis.startHz, 1e-6, 1e12, 'start frequency')
  const endHz = num(analysis.endHz, 1e-6, 1e12, 'end frequency')
  const step = analysis.step !== undefined ? num(analysis.step, 1e-15, 1e5, 'step') : undefined
  const ids = new Set<string>(),
    terminals = new Set<string>(),
    currentPins = new Set<string>()
  const parts = list(d.parts, maxParts, 'components').map((item) => {
    const p = obj(item)
    const kind = p.kind as Kind,
      id = text(p.id, 11),
      rotation = p.rotation as Rotation
    check(typeof kind === 'string' && Object.hasOwn(catalog, kind), 'Unknown component type.')
    const def = catalog[kind]
    check(
      /^[A-Z]{1,6}[1-9][0-9]{0,4}$/.test(id) && !/^W[0-9]/.test(id) && !ids.has(id),
      'Duplicate or invalid component ID.',
    )
    check([0, 90, 180, 270].includes(rotation), 'Invalid rotation for ' + id + '.')
    const data = obj(p.values)
    const values = Object.fromEntries(
      def.fields.map((f) => {
        const value = num(data[f.key], f.min, f.max, id + ' ' + f.label)
        check(!f.choices || f.choices.some((c) => c.value === value), 'Invalid setting for ' + id + '.')
        return [f.key, value]
      }),
    )
    ids.add(id)
    def.pins.forEach((_, i) => terminals.add(id + ':' + i))
    if (def.pins.length > 1) currentPins.add(id + ':0')
    return { id, kind, ...point(p), values, rotation }
  })
  const terminal = (input: unknown) => {
    check(typeof input === 'string' && terminals.has(input), 'A connection points to a missing pin.')
    return input as string
  }
  const pairs = new Set<string>()
  const wires = list(d.wires, maxWires, 'wires').map((item) => {
    const w = obj(item)
    const id = text(w.id, 6)
    check(/^W[1-9][0-9]{0,4}$/.test(id) && !ids.has(id), 'Duplicate or invalid wire ID.')
    ids.add(id)
    const from = terminal(w.from),
      to = terminal(w.to)
    const pair = [from, to].sort().join('/')
    check(from !== to && !pairs.has(pair), 'A wire is duplicated or goes back to the same pin.')
    pairs.add(pair)
    const via = w.via === undefined ? undefined : list(w.via, maxBends, 'wire bends').map(point)
    const color = w.color === undefined ? undefined : text(w.color, 7)
    check(!color || /^#[\da-f]{6}$/i.test(color), 'Invalid wire color.')
    return { id, from, to, ...(via?.length ? { via } : {}), ...(color ? { color } : {}) }
  })
  const keys = new Set<string>()
  const channels = list(d.channels, maxChannels, 'scope channels').map((item) => {
    const c = obj(item)
    const positive = terminal(c.positive)
    const negative = c.negative === undefined ? undefined : terminal(c.negative)
    const label = c.label === undefined ? undefined : text(c.label, 32)
    check(c.current === undefined || typeof c.current === 'boolean', 'Unknown channel mode.')
    const current = c.current === true
    check(!current || (!negative && currentPins.has(positive)), 'Invalid current probe.')
    check(positive !== negative, 'Choose two different scope pins.')
    const channel = {
      positive,
      ...(negative ? { negative } : {}),
      ...(current ? { current } : {}),
      ...(label ? { label } : {}),
    }
    check(!keys.has(channelKey(channel)), 'The same signal is listed twice.')
    keys.add(channelKey(channel))
    return channel
  })
  return {
    version: 1,
    name,
    parts,
    wires,
    channels,
    analysis: { mode, duration, startHz, endHz, ...(step ? { step } : {}) },
  }
}
export function parseProject(json: string): Design {
  check(json.length <= sizeLimit, 'Open a circuit file smaller than 1 MB.')
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw Error('Choose a valid Astra Circuits JSON file.')
  }
  return validate(data)
}
const boardSuffix = '&view=3d'
const payload = (hash: string) => (hash.endsWith(boardSuffix) ? hash.slice(0, -boardSuffix.length) : hash)
export function shareHash(design: Design, board = false) {
  const bytes = zlibSync(strToU8(JSON.stringify(validate(design))), { level: 9 })
  if (bytes.length > 23000) throw Error('This circuit is too large for a link. Share its JSON file instead.')
  let str = ''
  for (const b of bytes) str += String.fromCharCode(b)
  return (
    '#c=' +
    btoa(str).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') +
    (board ? boardSuffix : '')
  )
}
export function fromHash(hash: string) {
  if (!hash.startsWith('#c=')) return
  hash = payload(hash)
  try {
    if (hash.length > 32000 || !/^#c=[\w-]+$/.test(hash)) throw Error()
    const b = atob(hash.slice(3).replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(b, (v) => v.charCodeAt(0))
    const data = unzlibSync(bytes, { out: new Uint8Array(sizeLimit + 1) })
    if (data.length > sizeLimit) throw Error()
    // Also verify the Adler-32 trailer so a truncated share cannot silently change a component.
    let a = 1,
      z = 0
    for (const v of data) {
      a = (a + v) % 65521
      z = (z + a) % 65521
    }
    if (new DataView(bytes.buffer).getUint32(bytes.length - 4) !== z * 65536 + a) throw Error()
    return parseProject(strFromU8(data))
  } catch {
    throw Error('That circuit link is incomplete or unsupported. Your saved project is unchanged.')
  }
}

export type Project = { id: string; design: Design; updated: number; example?: string }
const key = 'astra.projects.1.'
const active = 'astra.active.1'
export const project = (design: Design, example?: string): Project => ({
  id: crypto.randomUUID(),
  design,
  updated: Date.now(),
  example,
})
// Retain unsaved designs in the tab if storage is blocked or at quota.
// A newer in-memory copy always wins over an older persisted revision.
const temporary = new Map<string, Project>()

export const displayName = (s: string) => s.replace(/[\x00-\x1f\x7f]/g, ' ').trim()
export function serialize(design: Design) {
  return JSON.stringify(validate(design))
}
export function saveProject(p: Project) {
  try {
    const json = JSON.stringify({ ...p, design: validate(p.design) })
    check(json.length <= sizeLimit, 'Circuit too large to autosave. Download a copy.')
    localStorage.setItem(key + p.id, json)
    localStorage.setItem(active, p.id)
    temporary.delete(p.id)
    return true
  } catch {
    temporary.set(p.id, p)
    return false
  }
}
function loadProject(id: string): Project | undefined {
  const json = localStorage.getItem(key + id)
  if (!json) return
  const data = obj(JSON.parse(json))
  return {
    id,
    design: validate(data.design),
    updated: num(data.updated, 0, 1e15, 'date'),
    example: examples.find((e) => e.design.name === data.example)?.design.name,
  }
}
export function listProjects() {
  const projects = new Map(temporary)
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i)
      if (!storageKey?.startsWith(key)) continue
      const id = storageKey.slice(key.length)
      if (projects.has(id)) continue
      try {
        const p = loadProject(id)
        if (p) projects.set(id, p)
      } catch {
        /* An unreadable entry must not hide other projects. */
      }
    }
  } catch {
    /* Storage can be completely disabled. Keep this tab usable. */
  }
  return [...projects.values()].sort((a, b) => b.updated - a.updated)
}
export function deleteProject(id: string) {
  try {
    localStorage.removeItem(key + id)
  } catch (error) {
    if (!temporary.has(id)) throw error
  }
  temporary.delete(id)
}
type Opening = { record: Project; message?: string; board?: boolean }
export function linkedProject(hash: string): Opening | undefined {
  const board = hash.endsWith(boardSuffix)
  if (hash.startsWith('#example=')) {
    const name = payload(hash).slice(9)
    const e = examples.find((ex) => encodeURIComponent(ex.design.name) === name)
    if (e) return { record: project(e.design, e.design.name), board }
    return
  }
  const shared = fromHash(hash)
  if (shared)
    return {
      record: project(shared),
      board,
      message: 'Opened a shared copy. Your other projects are still on this device.',
    }
}

export function start(): Opening {
  let message: string | undefined
  try {
    const linked = linkedProject(location.hash)
    if (linked) return linked
  } catch (e) {
    message = (e as Error).message
  }
  try {
    const id = localStorage.getItem(active)
    const record = id && loadProject(id)
    if (record) return { record, message }
  } catch {
    message ??= 'Could not read local storage. Download your work to keep it.'
  }
  const design = examples[0].design
  return { record: project(design, design.name), message }
}

export function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.download = name.replace(/[\\/:*?"<>|]/g, '-')
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
