import type { Analysis, Circuit, SimResult } from '../types'
import { compile } from './compile'
export { buildNetlist } from './compile'

export async function simulate(circuit: Circuit, analysis: Analysis): Promise<SimResult> {
  const plan = compile(circuit, analysis)
  const { execute } = await import('./runtime')
  return execute(plan)
}
