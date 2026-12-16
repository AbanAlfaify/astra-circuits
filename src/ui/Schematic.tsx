import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as PEvent,
  type ReactNode,
} from 'react'
import {
  Cable,
  Crosshair,
  Eraser,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  RotateCw,
  X,
} from 'lucide-react'
import { catalog, makePart } from '../catalog'
import { bounds, distance, minus, pathFor, pinAt, plus, snap, terminals } from '../geometry'
import type { Design, Part, Point, Wire, Kind } from '../types'
import {
  clampPoint,
  extendRoute,
  maxBends,
  movePart,
  replaceWire,
  rotated,
  terminalLabel,
  type DraftWire,
  type Edit,
  type Tool,
} from '../editor'
import { accents } from '../signals'
import { PartGraphic, partBox, wireColor } from './Symbol'
import { Icon } from './controls'

export type SchematicProps = {
  design: Design
  edit: Edit
  selected: string | null
  select: (id: string | null, inspect?: boolean) => void
  tool: Tool
  changeTool: (tool: Tool) => void
  draft: DraftWire | null
  setDraft: (d: DraftWire | null) => void
  placing: Part | null
  setPlacing: (part: Part | null) => void
  place: (part: Part, at: Point) => void
  pin: (ref: string, vertical?: boolean) => void
  wire: (wire: Wire, p: Point, vertical?: boolean) => void
  erase: (id: string) => void
  levels: Record<string, number>
  message: (s: string) => void
  openParts: () => void
  openExamples: () => void
  focus: { id?: string; key: number }
  labels: boolean
  quick: (p: Part) => void
}
type Size = { w: number; h: number }
type Camera = { x: number; y: number; scale: number }
type Target = { part?: string; pin?: string; wire?: string; bend?: string }
type Drag = {
  id: number
  at: Point
  local: Point
  cam: Camera
  target: Target
  changed: boolean
  pan: boolean
  fromPin?: string
}
type Pinch = { at: Point; distance: number; cam: Camera }
const tools: { id: Tool; title: string; glyph: ReactNode }[] = [
  { id: 'select', title: 'Select and move (V)', glyph: <MousePointer2 /> },
  { id: 'pan', title: 'Pan (H)', glyph: <Hand /> },
  { id: 'wire', title: 'Draw wire (W)', glyph: <Cable /> },
  { id: 'probe', title: 'Probe voltage (P)', glyph: <Crosshair /> },
  { id: 'erase', title: 'Erase (E)', glyph: <Eraser /> },
]
const capScale = (n: number) => Math.min(44, Math.max(0.04, n))
const coords = (p: Point) => p.x + ',' + p.y
const origin = (size: Size, cam: Camera) => ({
  x: size.w / 2 - cam.x * cam.scale,
  y: size.h / 2 - cam.y * cam.scale,
})
const toWorld = (p: Point, s: Size, c: Camera) => ({
  x: (p.x - s.w / 2) / c.scale + c.x,
  y: (p.y - s.h / 2) / c.scale + c.y,
})
function fit(d: Design, s: Size): Camera {
  const b = bounds(d)
  const compact = s.w < 560
  const padX = compact ? 23 : 50,
    padY = s.h < 330 ? 76 : 112
  const scale = d.parts.length
    ? Math.min(19, (s.w - padX) / (b.width + 4), Math.max(80, s.h - padY) / (b.height + 1))
    : compact
      ? 9
      : 12
  return { x: b.x - 0.35, y: b.y - (compact ? 1 : 3) / scale, scale: capScale(scale) }
}
function zoomAt(size: Size, cam: Camera, multiplier: number, at: Point, moved = at) {
  const p = toWorld(at, size, cam)
  const scale = capScale(cam.scale * multiplier)
  return { x: p.x - (moved.x - size.w / 2) / scale, y: p.y - (moved.y - size.h / 2) / scale, scale }
}
function readTarget(el: EventTarget | null): Target {
  if (!(el instanceof Element)) return {}
  const element = el.closest<SVGElement>('[data-pin],[data-part],[data-wire],[data-bend]')
  if (!element) return {}
  const { part, pin, wire, bend } = element.dataset
  return { part, pin, wire, bend }
}
const centered = (s: Size) => ({ x: s.w / 2, y: s.h / 2 })

export function Schematic(props: SchematicProps) {
  const {
    design: d,
    edit,
    selected,
    select,
    tool,
    changeTool,
    draft,
    setDraft,
    placing,
    setPlacing,
    place,
    erase,
    message,
    levels,
    openParts,
    openExamples,
    focus,
    labels,
    quick,
  } = props
  const svg = useRef<SVGSVGElement>(null)
  const [size, resize] = useState<Size>({ w: 750, h: 480 })
  const [cam, setCam] = useState(() => fit(d, size))
  const manual = useRef(false)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [vertical, setVertical] = useState(false)
  const drag = useRef<Drag | null>(null)
  const pinch = useRef<Pinch | null>(null)
  const active = useRef(new Map<number, Point>())
  const [preview, setPreview] = useState<Design | null>(null)
  const [moving, setMoving] = useState(false)

  const shown = preview ?? d
  const pins = useMemo(() => terminals(shown), [shown.parts])
  const links = useMemo(() => {
    const counts = new Map<string, number>()
    for (const w of shown.wires) for (const ref of [w.from, w.to]) counts.set(ref, (counts.get(ref) ?? 0) + 1)
    return counts
  }, [shown.wires])
  const graph = useMemo(() => shown.wires.map((w) => ({ wire: w, line: pathFor(shown, w) })), [shown])

  useLayoutEffect(() => {
    const root = svg.current!
    const measure = () => resize({ w: root.clientWidth || 1, h: root.clientHeight || 1 })
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    measure()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!manual.current) setCam(fit(d, size))
  }, [size])
  useLayoutEffect(() => {
    if (!focus.key) return
    const p = d.parts.find((p) => p.id === focus.id)
    manual.current = !!p
    if (p) setCam((prev) => ({ x: p.x, y: p.y, scale: Math.max(13, prev.scale) }))
    else setCam(fit(d, size))
  }, [focus])
  const reset = () => {
    manual.current = false
    setCam(fit(d, size))
  }
  const zoom = (multiple: number, at = centered(size)) => {
    manual.current = true
    setCam((c) => zoomAt(size, c, multiple, at))
  }
  const location = (event: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: event.clientX - r.left, y: event.clientY - r.top }
  }
  useEffect(() => {
    const root = svg.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const dy = e.deltaY * (e.deltaMode ? 16 : 1)
      zoom(Math.exp(Math.max(-0.55, Math.min(0.55, -dy * (e.ctrlKey ? 0.01 : 0.0022)))), location(e))
    }
    root.addEventListener('wheel', wheel, { passive: false })
    return () => root.removeEventListener('wheel', wheel)
  }, [size])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        (e.target as Element)?.closest('input,textarea,select,dialog') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return
      if (e.key === 'f' || e.key === 'F' || e.key === 'Home') {
        e.preventDefault()
        reset()
      }
      if (e.key === '+' || e.key === '=') zoom(1.2)
      if (e.key === '-') zoom(1 / 1.2)
      if (e.key === 'Escape') {
        drag.current = null
        setPreview(null)
        setMoving(false)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [size, d])
  const nearby = (p: Point) => {
    let found: string | undefined
    let min = Math.min(1.76, Math.max(0.63, 12 / cam.scale))
    for (const pin of pins) {
      const dist = distance(pin, p)
      if (dist < min) {
        found = pin.ref
        min = dist
      }
    }
    return found
  }
  const hit = cursor && nearby(cursor)
  const pointerDown = (e: PEvent<SVGSVGElement>) => {
    if (e.button === 2) return
    const at = location(e),
      local = toWorld(at, size, cam)
    const target = readTarget(e.target)
    if (e.pointerType === 'touch' && !target.pin && !target.bend && (!target.part || draft))
      target.pin = nearby(local)
    svg.current!.setPointerCapture(e.pointerId)
    active.current.set(e.pointerId, at)
    if (active.current.size >= 2) {
      const [a, b] = [...active.current.values()]
      pinch.current = {
        at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        distance: Math.max(1, distance(a, b)),
        cam,
      }
      if (drag.current?.fromPin) setDraft(null)
      drag.current = null
      setPreview(null)
      setMoving(false)
      return
    }
    const pan =
      tool === 'pan' ||
      e.button === 1 ||
      (!target.part && !target.pin && !target.wire && !target.bend && !placing && !draft)
    const fromPin =
      !draft && !pan && !placing && (tool === 'select' || tool === 'wire') ? target.pin : undefined
    drag.current = { id: e.pointerId, at, local, cam, target, changed: false, pan, fromPin }
    if (fromPin) {
      setDraft({ from: fromPin, via: [] })
      select(null)
    }
    setCursor(local)
    setVertical(e.shiftKey)
  }
  function dragResult(g: Drag, current: Point) {
    const offset = snap(minus(current, g.local))
    if (g.target.bend !== undefined && selected) {
      const w = d.wires.find((w) => w.id === selected)
      if (w) {
        const via = pathFor(d, w).slice(1, -1),
          i = +g.target.bend
        via[i] = clampPoint(plus(via[i], offset))
        return replaceWire(d, { ...w, via })
      }
    }
    const part = d.parts.find((p) => p.id === g.target.part)
    if (part) return movePart(d, { ...part, ...clampPoint(plus(part, offset)) })
    return null
  }
  const pointerMove = (e: PEvent<SVGSVGElement>) => {
    const at = location(e)
    if (active.current.has(e.pointerId)) active.current.set(e.pointerId, at)
    const gesture = pinch.current
    if (gesture) {
      if (active.current.size >= 2) {
        const [a, b] = [...active.current.values()]
        manual.current = true
        setCam(
          zoomAt(size, gesture.cam, distance(a, b) / gesture.distance, gesture.at, {
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
          }),
        )
      }
      return
    }
    const g = drag.current
    const local = toWorld(at, size, cam)
    if (draft || placing || g?.fromPin || tool === 'probe') {
      setCursor(local)
      setVertical(e.shiftKey)
    }
    if (!g || g.id !== e.pointerId) return
    if (!g.changed && distance(at, g.at) < 4) return
    g.changed = true
    if (g.pan) {
      setMoving(true)
      manual.current = true
      setCam({
        ...g.cam,
        x: g.cam.x + (g.at.x - at.x) / g.cam.scale,
        y: g.cam.y + (g.at.y - at.y) / g.cam.scale,
      })
    } else if (!draft && !g.fromPin && !placing && tool === 'select' && (g.target.part || g.target.bend)) {
      setMoving(true)
      setPreview(dragResult(g, local))
    }
  }
  const pointerUp = (e: PEvent<SVGSVGElement>) => {
    active.current.delete(e.pointerId)
    if (pinch.current) {
      if (!active.current.size) pinch.current = null
      return
    }
    const g = drag.current
    if (!g || g.id !== e.pointerId) return
    drag.current = null
    setPreview(null)
    setMoving(false)
    const local = toWorld(location(e), size, cam),
      at = clampPoint(local)
    if (e.pointerType === 'touch') setCursor(null)
    if (g.pan && (g.changed || tool === 'pan' || e.button === 1)) return
    if (placing) {
      place(placing, at)
      setCursor(null)
      return
    }
    if (g.fromPin && !g.changed) return
    if (g.changed && !draft && !g.fromPin && tool === 'select') {
      const next = dragResult(g, local)
      if (next) {
        edit(next)
        if (g.target.part) select(g.target.part)
      }
      return
    }
    const t = g.changed ? readTarget(document.elementFromPoint(e.clientX, e.clientY)) : g.target
    const pin = t.pin ?? (draft ? nearby(local) : undefined)
    if (tool === 'erase') {
      const id = t.part ?? t.wire ?? pin?.split(':')[0]
      if (id) erase(id)
      return
    }
    if (pin) {
      if (pin === draft?.from) {
        if (!g.changed) setDraft(null)
        return
      }
      props.pin(pin, e.shiftKey)
      return
    }
    const wire = d.wires.find((w) => w.id === t.wire)
    if (wire) {
      props.wire(wire, local, e.shiftKey)
      return
    }
    if (draft) {
      if (draft.via.length >= maxBends - 1) {
        message('Choose a pin to finish this wire.')
        return
      }
      const via = extendRoute(d, draft, at, e.shiftKey).slice(1)
      if (!via.length) setDraft(null)
      else setDraft({ ...draft, via })
      return
    }
    if (t.part && tool === 'probe') {
      message('Choose a terminal dot or wire to measure the voltage.')
      return
    }
    if (t.part && tool === 'wire') {
      message('Tap a terminal dot to start a wire.')
      return
    }
    if (t.bend === undefined) select(t.part ?? null, !!t.part)
  }
  const pinKey = (ref: string) => {
    if (tool === 'erase') erase(ref.split(':')[0])
    else props.pin(ref)
  }
  const { scale } = cam,
    offset = origin(size, cam)
  const grid =
    scale * (scale < 0.4 ? 100 : scale < 2 ? 20 : scale < 5 ? 6 : scale < 9 ? 3 : scale < 15 ? 2 : 1)
  const to = cursor && (pins.find((p) => p.ref === hit) ?? clampPoint(cursor))
  const temp = draft && to ? extendRoute(d, draft, to, vertical) : []
  const instruction = placing
    ? 'Place ' + catalog[placing.kind].title
    : draft
      ? terminalLabel(d, draft.from) + ' → Choose a pin or add a bend'
      : tool === 'wire'
        ? 'Choose a terminal to start'
        : tool === 'probe'
          ? 'Choose a wire or pin to measure'
          : tool === 'pan'
            ? 'Drag to pan'
            : tool === 'erase'
              ? 'Tap a part or wire to remove it'
              : ''
  return (
    <div className="schematic-wrap">
      <svg
        ref={svg}
        role="group"
        aria-label="Circuit schematic"
        className={
          'schematic mode-' + tool + (placing || draft ? ' pending' : '') + (moving ? ' moving' : '')
        }
        onPointerDown={pointerDown}
        onPointerUp={pointerUp}
        onPointerMove={pointerMove}
        onPointerCancel={(e) => {
          active.current.delete(e.pointerId)
          if (!active.current.size) pinch.current = null
          if (drag.current?.fromPin) setDraft(null)
          drag.current = null
          setMoving(false)
          setPreview(null)
        }}
        onPointerLeave={() => {
          if (!drag.current) setCursor(null)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          changeTool('select')
        }}
        onDoubleClick={(e) => {
          if (tool !== 'select' || placing || draft) return
          // Captured pointer events target the root SVG. Hit-test the release
          // position so the switch underneath still receives its shortcut.
          const target = readTarget(document.elementFromPoint(e.clientX, e.clientY))
          const p = d.parts.find((p) => p.id === target.part)
          if (p) quick(p)
          else if (!target.pin && !target.wire && !draft && !placing) reset()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(e) => {
          e.preventDefault()
          const k = e.dataTransfer.getData('application/astra-part') as Kind
          if (Object.hasOwn(catalog, k))
            place(makePart(k, '', 0, 0), clampPoint(toWorld(location(e), size, cam)))
        }}
      >
        <defs>
          <pattern
            id="dots"
            patternUnits="userSpaceOnUse"
            width={grid}
            height={grid}
            x={offset.x - grid / 2}
            y={offset.y - grid / 2}
          >
            <circle cx={grid / 2} cy={grid / 2} r="1.02" fill="#ccd9da" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#dots)" />
        <g transform={'translate(' + coords(offset) + ') scale(' + scale + ')'}>
          {graph.map(({ wire: w, line }) => {
            const points = line.map(coords).join(' ')
            const active = selected === w.id
            return (
              <g
                key={w.id}
                data-wire={w.id}
                className={'connection' + (active ? ' selected' : '')}
                role="button"
                tabIndex={0}
                aria-label={w.id + ' wire, ' + terminalLabel(d, w.from) + ' to ' + terminalLabel(d, w.to)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') props.wire(w, line[0])
                }}
              >
                <polyline
                  points={points}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="13"
                  fill="none"
                  stroke="transparent"
                />
                {active && (
                  <polyline
                    points={points}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="8"
                    fill="none"
                    stroke="#97e5d6"
                  />
                )}
                <polyline
                  className="trace-path"
                  points={points}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={active ? 3 : 2.1}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  fill="none"
                  stroke={w.color ?? wireColor}
                />
              </g>
            )
          })}
          {shown.parts.map((p) => {
            const box = partBox(p)
            return (
              <g
                key={p.id}
                transform={'translate(' + coords(p) + ')'}
                className="part"
                role="button"
                tabIndex={0}
                aria-label={p.id + ' ' + catalog[p.kind].title}
                aria-pressed={p.id === selected}
                data-part={p.id}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') select(p.id, true)
                }}
              >
                <rect
                  transform={'rotate(' + p.rotation + ')'}
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  fill="transparent"
                />
                <PartGraphic
                  part={p}
                  selected={selected === p.id}
                  level={levels[p.id]}
                  scale={scale}
                  labels={labels}
                />
              </g>
            )
          })}
          {pins.map((p) => {
            const count = links.get(p.ref) ?? 0
            const hot = draft?.from === p.ref || ((!!draft || tool === 'probe') && hit === p.ref)
            const channel = d.channels.findIndex((c) => !c.current && c.positive === p.ref)
            const dot = d.parts.find((x) => x.id === p.id)?.kind === 'junction'
            const target = dot && !draft && tool === 'select'
            const radius = Math.max(0.18, Math.min(0.58, 3.1 / scale))
            return (
              <g
                key={p.ref}
                transform={'translate(' + coords(p) + ')'}
                data-pin={target ? undefined : p.ref}
                data-part={target ? p.id : undefined}
                className={'terminal' + (hot ? ' hot' : '')}
                tabIndex={target ? undefined : 0}
                role={target ? undefined : 'button'}
                aria-label={target ? undefined : 'Pin ' + p.id + ' ' + p.name}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') pinKey(p.ref)
                }}
              >
                <title>{p.id + ' · ' + p.name}</title>
                <circle className="hit" r={Math.max(0.64, Math.min(1.35, 10 / scale))} fill="transparent" />
                {!target && (
                  <circle
                    className="pin-ring"
                    r={radius * (count > 1 || dot ? 1.28 : 1)}
                    fill={!count ? '#fff' : wireColor}
                    stroke={!count ? '#df780d' : wireColor}
                    strokeWidth={1.4}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {channel >= 0 && (
                  <circle
                    r={radius * 1.8}
                    vectorEffect="non-scaling-stroke"
                    stroke={accents[channel]}
                    strokeWidth="1.9"
                    fill="none"
                  />
                )}
              </g>
            )
          })}
          {!draft &&
            graph
              .find((g) => g.wire.id === selected)
              ?.line.slice(1, -1)
              .map((v, i) => (
                <g key={i} data-bend={i} transform={'translate(' + coords(v) + ')'} className="bend">
                  <circle r={0.92} fill="transparent" />
                  <circle r={0.43} stroke={wireColor} fill="#fff" strokeWidth=".18" />
                </g>
              ))}
          {!!draft && temp.length > 1 && (
            <polyline
              points={temp.map(coords).join(' ')}
              vectorEffect="non-scaling-stroke"
              stroke="#009887"
              fill="none"
              strokeDasharray="5 4"
              strokeWidth="2.6"
              pointerEvents="none"
            />
          )}
          {placing && cursor && (
            <g transform={'translate(' + coords(clampPoint(cursor)) + ')'} opacity=".67" pointerEvents="none">
              <PartGraphic part={placing} scale={scale} labels={false} selected />
              {catalog[placing.kind].pins.map((_, i) => {
                const xy = pinAt({ ...placing, x: 0, y: 0 }, i)
                return <circle key={i} cx={xy.x} cy={xy.y} r=".28" fill={wireColor} />
              })}
            </g>
          )}
        </g>
      </svg>
      <div className="floatbar draw-tools" role="toolbar" aria-label="Drawing tools">
        {tools.map(({ id, glyph, title }) => (
          <Icon key={id} title={title} aria-pressed={tool === id && !placing} onClick={() => changeTool(id)}>
            {glyph}
          </Icon>
        ))}
      </div>
      <div className="floatbar zoom-tools">
        <Icon title="Zoom out (−)" onClick={() => zoom(1 / 1.2)}>
          <Minus />
        </Icon>
        <button className="zoom-value" title="Reset zoom" onClick={reset}>
          {Math.round((scale / 12) * 100)}%
        </button>
        <Icon title="Zoom in (+)" onClick={() => zoom(1.2)}>
          <Plus />
        </Icon>
        <i />
        <Icon title="Fit circuit (F)" onClick={reset}>
          <Maximize />
        </Icon>
      </div>
      {instruction && (
        <div className="tool-instruction" role="status">
          <span>{instruction}</span>
          {placing && (
            <Icon title="Rotate before placing (R)" onClick={() => setPlacing(rotated(placing))}>
              <RotateCw />
            </Icon>
          )}
          <Icon title="Cancel tool (Esc)" onClick={() => changeTool('select')}>
            <X />
          </Icon>
        </div>
      )}
      {!d.parts.length && !placing && (
        <div className="empty-board">
          <img src="/parts/battery.webp" alt="" />
          <h2>Build your first circuit</h2>
          <p>Place a battery, a resistor and a ground. Tap two terminal dots to connect them.</p>
          <div>
            <button className="btn primary" onClick={openParts}>
              <Plus /> Add part
            </button>
            <button className="btn bordered" onClick={openExamples}>
              Examples
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
