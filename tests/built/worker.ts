import { readdirSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import type { Design, SimResult } from '../../src/types'

const files = readdirSync(new URL('../../dist/assets/', import.meta.url)).filter((file) =>
  /^worker-.*\.js$/.test(file),
)
assert.equal(files.length, 1, 'Build before running the compiled-worker checks')
const url = new URL('../../dist/assets/' + files[0], import.meta.url).href

export function thread() {
  return new Worker(new URL('./environment.mjs', import.meta.url), { execArgv: [], workerData: { url } })
}

type Answer = { result: SimResult; error?: never } | { result?: never; error: string }
export async function run(d: Design): Promise<Answer> {
  const solver = thread()
  try {
    const pending = once(solver, 'message', { signal: AbortSignal.timeout(25000) })
    solver.postMessage({ circuit: { parts: d.parts, wires: d.wires }, analysis: d.analysis })
    const [response] = await pending
    return response
  } finally {
    await solver.terminate()
  }
}
