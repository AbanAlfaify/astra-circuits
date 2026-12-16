import { memo, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { colors, fractionToValue, nearest, valueToFraction, type Trace } from '../signals'
import type { SimResult } from '../types'
import { format } from '../units'

type Axis = { unit: string; min: number; max: number; ticks: number[]; color: string }

function axes(traces: Trace[], h: number) {
  const units = [...new Set(traces.map((t) => t.unit))]
  return units.map((unit): Axis => {
    const items = traces.filter((t) => t.unit === unit)
    let min = Math.min(...items.map((t) => t.min)),
      max = Math.max(...items.map((t) => t.max))
    if (min === max || Math.abs(min - max) < 1e-10) {
      const margin = Math.abs(min) * 0.08 || 1
      min -= margin
      max += margin
    }
    if (min > 0 && min < 0.35 * max) min = 0
    if (max < 0 && max > 0.35 * min) max = 0
    const target = (max - min) / Math.max(2, Math.min(6, Math.floor(h / 28)))
    const power = 10 ** Math.floor(Math.log10(target))
    const step = ([1, 2, 2.5, 5, 10].find((n) => power * n >= target * 0.92) ?? 10) * power
    const delta = (max - min) * 0.048
    min -= delta
    max += delta
    const ticks: number[] = []
    for (let n = Math.ceil(min / step); n <= max / step && ticks.length < 12; n++)
      ticks.push(Number((n * step).toPrecision(8)))
    return { unit, min, max, ticks, color: units.length === 1 ? '#9db4b9' : colors[traces.indexOf(items[0])] }
  })
}
function horizontal(r: SimResult, lo: number, hi: number, w: number) {
  const label = (f: number) => format(fractionToValue(r, f), r.mode === 'ac' ? 'Hz' : 's', 3)
  const m = Math.max(2, Math.floor(w / 89))
  const list: { f: number; text: string }[] = []
  if (r.mode === 'ac') {
    const low = fractionToValue(r, lo),
      high = fractionToValue(r, hi)
    if (high / low > 8) {
      const step = Math.max(1, Math.ceil(Math.log10(high / low) / m))
      for (let dex = Math.ceil(Math.log10(low)); dex <= Math.log10(high) + 0.0000001; dex += step) {
        const v = 10 ** dex
        list.push({ f: valueToFraction(r, v), text: format(v, 'Hz', 3) })
      }
      if (list.length >= 2) return list
    }
  }
  const n = Math.min(10, m)
  for (let i = 0; i <= n; i++) {
    const f = lo + ((hi - lo) * i) / n
    list.push({ f, text: label(f) })
  }
  return list
}

const toY = (s: Axis, v: number, h: number) => (h * (s.max - v)) / (s.max - s.min)
function series(r: SimResult, v: Float64Array, s: Axis, w: number, h: number, lo: number, hi: number) {
  const x = (i: number) => (w * (valueToFraction(r, r.axis[i]) - lo)) / (hi - lo)
  const first = Math.max(0, nearest(r.axis, fractionToValue(r, lo)) - 1)
  const last = Math.min(v.length - 1, nearest(r.axis, fractionToValue(r, hi)) + 1)
  const xy = (i: number) => x(i).toFixed(2) + ' ' + toY(s, v[i], h).toFixed(2)
  if (last - first < w * 4) {
    const points = []
    for (let i = first; i <= last; i++) points.push(xy(i))
    return { stroke: 'M' + points.join('L') }
  }
  // If many cycles fall into each display pixel, draw the actual min/max
  // envelope. An opaque zig-zag would hide every other signal on the scope.
  const path: string[] = [],
    lower: string[] = [],
    upper: string[] = []
  let dense = 0
  for (let i = first; i <= last; ) {
    const col = Math.floor(x(i))
    let j = i + 1,
      min = i,
      max = i
    while (j <= last && Math.floor(x(j)) === col) {
      if (v[j] < v[min]) min = j
      if (v[j] > v[max]) max = j
      j++
    }
    lower.push(xy(min))
    upper.push(xy(max))
    if (v[max] - v[min] > (s.max - s.min) * 0.11) dense++
    path.push(xy(i))
    if (min !== i && max !== i) path.push(xy(Math.min(min, max)))
    if (min !== max) path.push(xy(Math.max(min, max)))
    if (j - 1 > Math.max(min, max)) path.push(xy(j - 1))
    i = j
  }
  if (dense > path.length * 0.05) {
    return {
      stroke: 'M' + upper.join('L') + 'M' + lower.join('L'),
      envelope: 'M' + upper.join('L') + 'L' + lower.reverse().join('L') + 'Z',
    }
  }
  return { stroke: 'M' + path.join('L') }
}

type PlotProps = {
  result: SimResult
  traces: Trace[]
  index: number
  seek: (fraction: number) => void
  phase: boolean
}
const Grid = memo(function Grid({
  result: r,
  traces,
  scales,
  w,
  h,
  lo,
  hi,
}: {
  result: SimResult
  traces: Trace[]
  scales: Axis[]
  w: number
  h: number
  lo: number
  hi: number
}) {
  const labels = horizontal(r, lo, hi, w)
  return (
    <>
      <g stroke="#284348" strokeWidth=".8" shapeRendering="crispEdges">
        {Array.from({ length: Math.max(2, Math.round(w / 31)) }, (_, i) => i).map((_, i) => (
          <path key={i} d={'M' + (i * w) / Math.max(2, Math.round(w / 31)) + ' 0v' + h} opacity=".57" />
        ))}
        <path d={'M0 0H' + w + 'V' + h + 'H0Z'} fill="none" />
        {Array.from({ length: Math.max(2, Math.floor(h / 22)) }, (_, i) => (
          <path key={i} d={'M0 ' + (h * i) / Math.max(2, Math.floor(h / 22)) + 'H' + w} opacity=".57" />
        ))}
      </g>
      {labels.map(({ f, text }, i) => {
        const x = (w * (f - lo)) / (hi - lo)
        return (
          <g key={i}>
            <path d={'M' + x + ' 0V' + h} stroke="#345056" strokeWidth=".8" />
            <text
              x={x}
              y={h + 18}
              textAnchor={x > w - 18 ? 'end' : x < 18 ? 'start' : 'middle'}
              fill="#9db4b9"
            >
              {text}
            </text>
          </g>
        )
      })}
      {scales.map((a, i) =>
        a.ticks.map((v) => {
          const y = toY(a, v, h)
          return (
            <g key={a.unit + v}>
              {!i && (
                <path d={'M0 ' + y + 'H' + w} stroke={v === 0 ? '#527075' : '#345056'} strokeWidth=".9" />
              )}
              <text x={i ? w + 9 : -10} y={y + 3.6} textAnchor={i ? 'start' : 'end'} fill={a.color}>
                {format(v, a.unit, 3)}
              </text>
            </g>
          )
        }),
      )}
      <g clipPath="url(#plot-window)">
        {traces.map((t, i) => {
          const { stroke, envelope } = series(r, t.data, scales.find((s) => s.unit === t.unit)!, w, h, lo, hi)
          return (
            <g key={i}>
              {envelope && (
                <path d={envelope} fill={colors[i]} fillOpacity={0.16}>
                  <title>Minimum and maximum samples in each pixel</title>
                </path>
              )}
              <path
                fill="none"
                d={stroke}
                stroke={colors[i]}
                strokeWidth={envelope ? 1.45 : 1.95}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          )
        })}
      </g>
    </>
  )
})

export default function Plot({ result: r, traces, index, seek }: PlotProps) {
  const root = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 680, height: 162 })
  const [{ lo, hi }, setRange] = useState({ lo: 0, hi: 1 })
  const touch = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const el = root.current!
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => setRange({ lo: 0, hi: 1 }), [r])
  const h = Math.max(16, size.height - 34)
  const scales = useMemo(() => axes(traces, h), [traces, h])
  const compact = size.width < 510,
    left = compact ? 60 : 72
  const w = Math.max(35, size.width - left - (scales.length > 1 ? left : compact ? 14 : 24))
  const f = valueToFraction(r, r.axis[index]),
    x = (w * (f - lo)) / (hi - lo)
  const choose = (event: PointerEvent<SVGSVGElement>) => {
    const local = event.clientX - root.current!.getBoundingClientRect().left - left
    seek(lo + (hi - lo) * Math.max(0, Math.min(1, local / w)))
  }
  const zoom = (ratio: number) => {
    const span = Math.min(1, Math.max(0.001, (hi - lo) * ratio))
    const low = Math.min(1 - span, Math.max(0, f - span / 2))
    setRange({ lo: low, hi: low + span })
  }
  return (
    <div className="plot-window">
      <svg
        className="plot"
        ref={root}
        role="slider"
        aria-label={r.mode === 'ac' ? 'Frequency cursor' : 'Time cursor'}
        aria-valuemin={r.axis[0]}
        aria-valuemax={r.axis.at(-1)}
        aria-valuenow={r.axis[index]}
        tabIndex={0}
        aria-valuetext={format(r.axis[index], r.mode === 'ac' ? 'Hz' : 's')}
        onPointerDown={(e) => {
          touch.current = e.pointerId
          e.currentTarget.setPointerCapture(e.pointerId)
          choose(e)
        }}
        onPointerMove={(e) => {
          if (touch.current === e.pointerId) choose(e)
        }}
        onPointerUp={() => {
          touch.current = undefined
        }}
        onPointerCancel={() => {
          touch.current = undefined
        }}
        onDoubleClick={() => zoom(1e4)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            e.stopPropagation()
            seek(f + (e.key === 'ArrowLeft' ? -1 : 1) * (hi - lo) * (e.shiftKey ? 0.1 : 0.01))
          }
        }}
      >
        <defs>
          <clipPath id="plot-window">
            <rect width={w} height={h} />
          </clipPath>
        </defs>
        <g transform={'translate(' + left + ' 9)'}>
          <Grid result={r} traces={traces} scales={scales} w={w} h={h} lo={lo} hi={hi} />
          {x >= 0 && x <= w && (
            <g transform={'translate(' + x + ' 0)'}>
              <path d={'M0 0V' + h} stroke="#c6d8db" strokeWidth="1.05" opacity=".87" strokeDasharray="4 4" />
              <path d="M-4.5 -4.6H4.5L0 1.6Z" fill="#d4e6e6" />
              {traces.map((t, i) => (
                <circle
                  key={i}
                  r="4.1"
                  cy={toY(scales.find((s) => s.unit === t.unit)!, t.data[index], h)}
                  fill={colors[i]}
                  stroke="#10272b"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          )}
        </g>
      </svg>
      <div className="range-buttons">
        {hi - lo < 0.9999 && <button onClick={() => zoom(2000)}>Fit</button>}
        <button onClick={() => zoom(2)} title="Zoom out on plot" disabled={hi - lo >= 0.99999}>
          −
        </button>
        <button onClick={() => zoom(0.5)} title="Zoom in at cursor" disabled={hi - lo < 0.0011}>
          +
        </button>
      </div>
    </div>
  )
}
