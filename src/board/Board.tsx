import { useEffect, useRef } from 'react'
import { BoardView, type BoardProps } from './view'

export type { BoardProps } from './view'

export default function Board(props: BoardProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const view = useRef<BoardView | null>(null)
  const latest = useRef(props)

  useEffect(() => {
    latest.current = props
    view.current?.sync(props)
  })

  useEffect(() => {
    // Defer GPU allocation until the canvas is mounted and has its final CSS size.
    const pending = requestAnimationFrame(() => {
      try {
        view.current = new BoardView(canvas.current!, overlay.current!)
        view.current.sync(latest.current)
      } catch (error) {
        view.current?.dispose()
        view.current = null
        console.warn('3D preview unavailable.', error)
        latest.current.onFallback()
      }
    })
    return () => {
      cancelAnimationFrame(pending)
      view.current?.dispose()
      view.current = null
    }
  }, [])

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        position: 'relative',
        isolation: 'isolate',
      }}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="3D circuit board. Drag or press arrow keys to orbit, hold Shift to pan, use plus and minus to zoom, or press Home to fit."
        style={{ display: 'block', width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' }}
      />
      <div ref={overlay} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    </div>
  )
}
