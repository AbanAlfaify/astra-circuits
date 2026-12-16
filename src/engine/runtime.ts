import ngspice from '@o.z/ngspice-wasm'
import type { SimResult } from '../types'
import { format } from '../units'
import type { Plan } from './compile'

const memoryLimit = 64 * 1024 * 1024
const memoryError = 'Too much waveform data. Shorten the simulation or lower the signal frequency.'
const convergenceError =
  'No stable solution. Check for floating pins, shorted supplies, or an oscillator that needs a time simulation.'

async function binaryOutput(plan: Plan): Promise<Uint8Array> {
  let problem = ''
  // Only diagnose known conditions. ngspice also prints harmless warnings about
  // missing OS files in the browser's in-memory filesystem.
  const log = (s: string) => {
    if (/timestep too small/i.test(s))
      problem = 'Simulation stopped at a sharp transition. Check the wiring and try a shorter time step.'
    if (/singular matrix|doanalyses:|simulation.*aborted/i.test(s) && !problem) problem = convergenceError
  }
  const module = await ngspice({ noInitialRun: true, print: log, printErr: log })
  const fs = module.FS
  fs.writeFile('/circuit.cir', plan.netlist)
  // Adaptive integration can create far more rows than the requested time
  // step suggests. Stop the private filesystem before it grows beyond budget.
  const write = fs.write
  fs.write = (
    stream: { path: string; position: number },
    buffer: Uint8Array,
    offset: number,
    length: number,
    position?: number,
    canOwn?: boolean,
  ) => {
    if (stream.path === '/output.raw' && (position ?? stream.position) + length > memoryLimit) {
      problem = memoryError
      throw Error(problem)
    }
    return write(stream, buffer, offset, length, position, canOwn)
  }
  // The package exports the Emscripten stack functions and _main directly.
  // This module instance handles only one job, including its virtual files.
  const args = ['ngspice', '-n', '-b', '-r', '/output.raw', '/circuit.cir']
  const argv = module.stackAlloc(4 * (args.length + 1))
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const at = module.stackAlloc(arg.length + 1)
    module.stringToUTF8(arg, at, arg.length + 1)
    module.HEAPU32[(argv >>> 2) + i] = at
  }
  module.HEAPU32[(argv >>> 2) + args.length] = 0
  let status: number
  try {
    status = module._main(args.length, argv)
  } catch (error) {
    // ngspice calls exit even on success in the Wasm build.
    if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 0) {
      throw Error(problem || convergenceError)
    }
    status = 0
  }
  if (status || problem) throw Error(problem || convergenceError)
  const raw = fs.analyzePath('/output.raw')
  if (!raw.exists) throw Error(convergenceError)
  if (fs.stat('/output.raw').size > memoryLimit) throw Error(memoryError)
  // Read a view of this single-use module's file, avoiding another full copy.
  return module.MEMFS.getFileDataAsTypedArray(raw.object)
}

const malformed = 'No complete waveform was produced. Check the circuit and analysis settings.'

function modelWarnings(plan: Plan, result: SimResult) {
  for (const check of plan.checks) {
    const { id } = check
    const a = result.voltages[id + ':0'],
      b = result.voltages[id + ':1']
    const current = result.currents[id]
    let message = ''
    if (check.kind === 'polarized') {
      let low = 0
      for (let i = 0; i < a.length; i++) low = Math.min(low, a[i] - b[i])
      if (low < -0.01)
        message =
          id +
          ' reaches ' +
          format(low, 'V', 3) +
          ' from + to −. Check polarity. This model omits reverse damage.'
    } else if (check.kind === 'lamp') {
      let peak = 0
      for (let i = 0; i < a.length; i++) peak = Math.max(peak, (a[i] - b[i]) * current[i])
      if (peak > check.power * 1.001)
        message =
          id +
          ' peaks at ' +
          format(peak, 'W', 3) +
          ', above its ' +
          format(check.power, 'W') +
          ' rating. The model uses fixed resistance.'
    } else {
      // Flag operation far beyond the model's 10 mA calibration point.
      // This is a modeling hint, not a device rating.
      const peak = current.reduce((max, value) => Math.max(max, value), 0)
      if (peak > 0.03)
        message =
          id +
          ' reaches ' +
          format(peak, 'A', 3) +
          '. This LED model is calibrated at 10 mA. Try a larger series resistor.'
    }
    if (message) result.warnings.push({ part: id, message })
  }
}

// ngspice outputs one binary plot. Its header lists column order. Each row
// holds real doubles (op/tran) or pairs of doubles (AC), little-endian in Wasm.
export function parsePlot(bytes: Uint8Array, plan: Plan): SimResult {
  const prefix = new TextDecoder('ascii').decode(bytes.subarray(0, 65536))
  const marker = 'Binary:\n'
  const binary = prefix.indexOf(marker)
  if (binary < 0 || bytes.byteLength > memoryLimit) throw Error(malformed)
  const header = prefix.slice(0, binary)
  const offset = binary + marker.length
  const rows = Number(header.match(/No\. Points:\s+(\d+)/)?.[1])
  const count = Number(header.match(/No\. Variables:\s+(\d+)/)?.[1])
  const names = [...header.matchAll(/^\s*\d+\s+(\S+)\s+\S+/gm)].map((m) => m[1].toLowerCase())
  const { mode } = plan.analysis
  const complex = mode === 'ac'
  const stride = complex ? 16 : 8
  if (
    count !== names.length ||
    new Set(names).size !== count ||
    !(rows > 0 && count > 0) ||
    offset + stride * rows * count !== bytes.byteLength ||
    complex !== /Flags:\s+complex/.test(header) ||
    (mode === 'op' && rows !== 1) ||
    (mode === 'tran' && names[0] !== 'time') ||
    (mode === 'ac' && names[0] !== 'frequency')
  )
    throw Error(malformed)
  const body = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset)
  function vector(name: string, component = 0): Float64Array {
    const col = names.indexOf(name)
    if (col === -1) throw Error(malformed)
    const values = new Float64Array(rows)
    for (let i = 0; i < rows; i++) {
      const n = body.getFloat64((i * count + col) * stride + component, true)
      if (!Number.isFinite(n)) throw Error(convergenceError)
      values[i] = n
    }
    return values
  }
  const axis = mode === 'op' ? new Float64Array(1) : vector(names[0])
  for (let i = 1; i < axis.length; i++) if (axis[i] <= axis[i - 1]) throw Error(malformed)
  if (mode === 'tran' && (axis[0] !== 0 || Math.abs(axis[rows - 1] / plan.analysis.duration - 1) > 1e-6))
    throw Error(malformed)
  // A logarithmic sweep may stop just short of the target between two samples.
  if (
    mode === 'ac' &&
    (rows < 2 ||
      Math.abs(axis[0] / plan.analysis.startHz - 1) > 1e-6 ||
      axis[rows - 1] < plan.analysis.endHz * 0.97 ||
      axis[rows - 1] > plan.analysis.endHz * 1.000001)
  )
    throw Error(malformed)

  const zero = new Float64Array(rows)
  function voltages(component: number) {
    const unique = new Map<string, Float64Array>([['0', zero]])
    const result: Record<string, Float64Array> = {}
    for (const [pin, node] of plan.terminals) {
      const v = unique.get(node) ?? vector('v(' + node + ')', component)
      unique.set(node, v)
      result[pin] = v
    }
    return result
  }
  function currents(component: number) {
    return Object.fromEntries(
      [...plan.currents].map(([part, name]) => [part, vector('i(' + name + ')', component)]),
    )
  }
  const result: SimResult = {
    axis,
    mode,
    netlist: plan.netlist,
    warnings: [...plan.warnings],
    voltages: voltages(0),
    currents: currents(0),
    ...(complex && { imaginaryVoltages: voltages(8), imaginaryCurrents: currents(8) }),
  }
  modelWarnings(plan, result)
  return result
}

export async function execute(plan: Plan): Promise<SimResult> {
  return parsePlot(await binaryOutput(plan), plan)
}
