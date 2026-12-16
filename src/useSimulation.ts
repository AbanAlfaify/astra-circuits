import { useEffect, useMemo, useRef, useState } from 'react'
import { buildNetlist } from './engine/compile'
import type { Design, RequestData, SimResult } from './types'
import { fractionToValue, nearest } from './signals'

type Answer = { result?: SimResult; error?: string }
type Snapshot = Answer & { key: string; attempt: number }

// Geometry, labels, scope channels and wire colors never change the solution.
export function electricalKey(d: Design) {
  return JSON.stringify([
    d.analysis,
    d.parts.map((p) => [p.id, p.kind, p.values]),
    d.wires.map((w) => [w.from, w.to]),
  ])
}

export function useSimulation(design: Design) {
  const [attempt, retry] = useState(0)
  const key = useMemo(() => electricalKey(design), [design])
  const [answer, setAnswer] = useState<Snapshot>()
  const plan = useMemo(() => {
    try {
      return { netlist: buildNetlist(design, design.analysis), error: undefined }
    } catch (error) {
      return { error: (error as Error).message, netlist: '' }
    }
  }, [key])

  useEffect(() => {
    if (plan.error) return
    let worker: Worker | undefined
    let finished = false
    let timeout = 0
    const finish = (data: Answer) => {
      if (finished) return
      finished = true
      worker?.terminate()
      clearTimeout(timeout)
      setAnswer({ ...data, key, attempt })
    }
    const debounce = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./engine/worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }: MessageEvent<Answer>) => finish(data)
        worker.onmessageerror = () => finish({ error: 'The result could not be read. Please run again.' })
        worker.onerror = () =>
          finish({ error: 'Could not load the simulation engine. Check your connection and run again.' })
        const request: RequestData = {
          circuit: { parts: design.parts, wires: design.wires },
          analysis: design.analysis,
        }
        worker.postMessage(request)
        timeout = window.setTimeout(
          () => finish({ error: 'The solve took too long. Try a shorter time window or a simpler circuit.' }),
          30000,
        )
      } catch {
        finish({
          error:
            'This browser could not start the simulation. Use a browser with Web Workers and WebAssembly enabled.',
        })
      }
    }, 100)
    return () => {
      finished = true
      clearTimeout(debounce)
      clearTimeout(timeout)
      worker?.terminate()
    }
  }, [plan, key, attempt])
  const current = answer?.key === key && answer.attempt === attempt ? answer : undefined
  const error = plan.error || current?.error
  const result = current?.result
  return { netlist: plan.netlist, error, result, busy: !error && !result, rerun: () => retry((a) => a + 1) }
}

export function useCursor(result?: SimResult) {
  const [running, setRunning] = useState(false)
  const [position, setPosition] = useState(0.137)
  const latest = useRef(position)
  latest.current = position
  useEffect(() => {
    if (!running || !result || result.mode === 'op') return
    const initial = latest.current
    const start = performance.now()
    let last = 0,
      frame = 0
    const sweep = (now: number) => {
      if (now - last > 1000 / 30) {
        last = now
        setPosition((initial + (now - start) / 6000) % 1)
      }
      frame = requestAnimationFrame(sweep)
    }
    frame = requestAnimationFrame(sweep)
    return () => cancelAnimationFrame(frame)
  }, [running, result])
  const seek = (fraction: number) => {
    setRunning(false)
    setPosition(Math.max(0, Math.min(1, fraction)))
  }
  const index = result ? nearest(result.axis, fractionToValue(result, position)) : 0
  return { running, setRunning, position, index, seek }
}
