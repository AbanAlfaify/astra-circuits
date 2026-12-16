import type { RequestData } from '../types'
import { compile } from './compile'
import { execute } from './runtime'

self.onmessage = async (event: MessageEvent<RequestData>) => {
  try {
    const { circuit, analysis } = event.data
    const result = await execute(compile(circuit, analysis))
    // Terminals on one net share the same typed array. Transfer each buffer once.
    const buffers = new Set<ArrayBufferLike>([result.axis.buffer])
    for (const values of [
      result.voltages,
      result.currents,
      result.imaginaryVoltages,
      result.imaginaryCurrents,
    ]) {
      if (values) for (const vector of Object.values(values)) buffers.add(vector.buffer)
    }
    postMessage({ result }, { transfer: [...buffers].filter((b) => b instanceof ArrayBuffer) })
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : 'The circuit could not be solved.' })
  }
}
