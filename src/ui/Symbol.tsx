import type { Part } from '../types'
import { catalog } from '../catalog'
import { partValue } from '../units'
import { ledColors } from './controls'

const wire = '#087d71',
  ink = '#20383f',
  paper = '#fbfcfc'
export const localInk = ink
export const wireColor = wire
const leads = <path d="M-4 0H-1.85M1.85 0H4" />
const plus = <path d="M-3.1 -1h1m-.5 -.5v1" strokeWidth={0.17} />
const band = <path d="M-4 0h1.6l.4 -.9 .8 1.8 .8 -1.8 .8 1.8 .8 -1.8 .8 1.8 .8 -1.8 .4 .9H4" />
const grounded = <path d="M0 0v.85m-1.3 0h2.6m-2.15 .52h1.7m-1.25 .52h.8" />
const arrow = <path d="M0 0l-.88 -.39v.78Z" fill="currentColor" strokeWidth={0.05} />
function mark(x: number, y: number, text: string, size = 1, fill = ink) {
  return (
    <text x={x} y={y} fill={fill} fontSize={size} fontWeight="750" textAnchor="middle" stroke="none">
      {text}
    </text>
  )
}
function diode(p: Part, level: number) {
  const led = p.kind === 'led'
  const color = ledColors[p.values.color]
  return (
    <>
      {led && level > 0.002 && (
        <g stroke="none" fill={color} opacity={Math.min(0.95, level)}>
          <circle r="3.1" opacity=".09" />
          <circle r="2.35" opacity=".14" />
          <circle r="1.75" opacity=".21" />
        </g>
      )}
      <path d="M-4 0H-1M1 0H4" />
      <path d="M-1 -1.2V1.2L1 0Z" fill={led ? color : paper} fillOpacity={led ? 0.3 + 0.7 * level : 1} />
      <path
        d={
          p.kind === 'zener'
            ? 'M.42 -1.55L1 -1.2V1.2L1.58 1.55'
            : p.kind === 'schottky'
              ? 'M.48 -.73v-.47H1V1.2h.52V.73'
              : 'M1 -1.2V1.2'
        }
      />
      {led && (
        <g strokeWidth={0.16} color={level > 0.02 ? color : ink} stroke="currentColor">
          <path d="M.05 -1.37l1.2 -1.04m-.02 1.04l1.2 -1.04" />
          <g transform="translate(1.25 -2.41) rotate(-41) scale(.8)">{arrow}</g>
          <g transform="translate(2.43 -2.41) rotate(-41) scale(.8)">{arrow}</g>
        </g>
      )}
    </>
  )
}
const sourceFrame = (
  <>
    {leads}
    <circle r="1.85" fill={paper} />
  </>
)
function shape(p: Part, level: number) {
  const { kind: k, values: v } = p
  switch (k) {
    case 'resistor':
      return band
    case 'ground':
      return grounded
    case 'junction':
      return <circle r=".35" fill={wire} stroke="none" />
    case 'battery':
      return (
        <>
          <path d="M-4 0H-1M1 0H4M-1 -1.58v3.16M.3 -1.58v3.16" />
          <path d="M-.32 -.83V.83M1 -.83V.83" strokeWidth=".38" />
          {plus}
          <path d="M2.15 -1h.95" strokeWidth={0.17} />
        </>
      )
    case 'dc':
      return (
        <>
          {sourceFrame}
          <path d="M-1.28 0h.95m-.475 -.475v.95M.43 0h.95" />
        </>
      )
    case 'current':
      return (
        <>
          {sourceFrame}
          <path d="M-1 0h2" />
          <g transform="translate(1.12 0)">{arrow}</g>
        </>
      )
    case 'pulse':
      return (
        <>
          {sourceFrame}
          <path d="M-1.3 .58h.65v-1.2H.64v1.2h.66" strokeWidth=".2" />
        </>
      )
    case 'sine':
      return (
        <>
          {sourceFrame}
          <path d="M-1.32 0Q-.66 -1.72 0 0T1.32 0" />
        </>
      )
    case 'triangle':
      return (
        <>
          {sourceFrame}
          <path d="M-1.33 .55l.89 -1.2 .89 1.2 .88-1.2" />
        </>
      )
    case 'am':
      return (
        <>
          {sourceFrame}
          {mark(0, 0.4, 'AM', 1.25)}
        </>
      )
    case 'ammeter':
      return (
        <>
          {sourceFrame}
          {plus}
          {mark(0, 0.58, 'A', 1.63)}
        </>
      )
    case 'capacitor':
    case 'polarized':
      return (
        <>
          <path d="M-4 0H-.39M.39 0H4M-.39 -1.45v2.9" />
          <path d={k === 'capacitor' ? 'M.39 -1.45v2.9' : 'M.88 -1.45Q-.09 0 .88 1.45'} />
          {k === 'polarized' && plus}
        </>
      )
    case 'inductor':
      return (
        <path d="M-4 0H-2.36c0-1.9 1.18-1.9 1.18 0 0-1.9 1.18-1.9 1.18 0 0-1.9 1.18-1.9 1.18 0 0-1.9 1.18-1.9 1.18 0H4" />
      )
    case 'crystal':
      return (
        <>
          <path d="M-4 0H-1M1 0H4M-1-1.1v2.2M1-1.1v2.2" />
          <rect x="-.5" y="-1.45" width="1" height="2.9" fill={paper} />
        </>
      )
    case 'thermistor':
      return (
        <>
          {band}
          <path d="M-2 1.8h.7l3.1 -3.6" />
        </>
      )
    case 'ldr':
      return (
        <>
          {band}
          <path d="M-1.8 -2.6l1 1.15m.34 -1.15l1 1.15" strokeWidth=".16" />
          <g transform="translate(-.8 -1.45) rotate(48) scale(.75)">{arrow}</g>
          <g transform="translate(.54 -1.45) rotate(48) scale(.75)">{arrow}</g>
        </>
      )
    case 'pot':
      return (
        <>
          {band}
          <path d="M0 4V1" />
          <g transform="translate(0 .91) rotate(-90)">{arrow}</g>
        </>
      )
    case 'transformer':
      return (
        <>
          <path d="M-4 -2H-1.72q2 0 0 1 2 0 0 1 2 0 0 1 2 0 0 1H-4M4 -2H1.72q-2 0 0 1 -2 0 0 1 -2 0 0 1 -2 0 0 1H4M-.25-2v4m.5-4v4" />
          <circle cx="-2.3" cy="-1.42" r=".11" fill={ink} />
          <circle cx="2.3" cy="-1.42" r=".11" fill={ink} />
        </>
      )
    case 'switch':
      return (
        <>
          <path d="M-4 0H-1.6M1.6 0H4" />
          <path d={v.closed ? 'M-1.6 0h3.2' : 'M-1.6 0L1.32 -1.55'} stroke={v.closed ? wire : ink} />
          <circle cx="-1.6" r=".27" fill={paper} />
          <circle cx="1.6" r=".27" fill={paper} />
        </>
      )
    case 'spdt':
      return (
        <>
          <path d="M-4 0H-1.8M1.65-2H4M1.65 2H4" />
          <path d={'M-1.8 0L1.65 ' + (v.position ? 2 : -2)} stroke={wire} />
          <circle cx="-1.8" r=".27" fill={paper} />
          <circle cx="1.65" cy="-2" r=".27" fill={paper} />
          <circle cx="1.65" cy="2" r=".27" fill={paper} />
        </>
      )
    case 'relay':
      return (
        <>
          <path d="M-4 -2H-1.72q2 0 0 1 2 0 0 1 2 0 0 1 2 0 0 1H-4M4 -2H1.72v.5M4 2H1.72L.32 -1.42" />
          <path d="M-.98 0H1" strokeDasharray=".2 .34" />
        </>
      )
    case 'led':
    case 'diode':
    case 'zener':
    case 'schottky':
      return diode(p, level)
    case 'pnp':
    case 'npn':
      return (
        <>
          <path d="M-4 0H-.65M2-4V-2.5L-.65-.75M-.65.75L2 2.5V4" />
          <path d="M-.65-2v4" strokeWidth=".39" />
          <g
            transform={
              k === 'npn'
                ? 'translate(1.88 2.4) rotate(33) scale(1.43)'
                : 'translate(-.51 .84) rotate(213) scale(1.4)'
            }
          >
            {arrow}
          </g>
        </>
      )
    case 'nmos':
    case 'pmos':
      return (
        <>
          <path d="M-4 0H-1M-1-1.8v3.6M-.34-1.95v.92m0 .59v.88m0 .59v.92M2-4v2.5H-.34M2 4V1.5H-.34M2 1.5V0H-.34" />
          <g transform={k === 'nmos' ? 'translate(-.27 0) rotate(180)' : 'translate(1.9 0)'}>{arrow}</g>
        </>
      )
    case 'lm386':
    case 'opamp':
    case 'comparator':
      return (
        <>
          {k === 'lm386' && <path d="M0-5V5" />}
          <path d="M-4-2H-2.8M-4 2h1.2M2.9 0H4M-2.8 -3.65V3.65L3.1 0Z" fill={paper} />
          <path d="M-2.25 -1.8h.8m-.4 -.4v.8m-.4 3.2h.8" strokeWidth=".16" />
          {k === 'comparator' && <path d="M-.88 .55h.6V-.55h.88" strokeWidth=".15" />}
        </>
      )
    case 'timer':
      return (
        <>
          <path d="M-2-7v2M2-7v2M-2 7V5M2 7V5M-6-3h2M-6 0h2M-6 2h2M6 0H4" />
          <rect x="-4" y="-5" width="8" height="10" rx=".45" fill="#ffffff" strokeWidth=".24" />
          {mark(-2, -3.96, 'VCC', 0.81)}
          {mark(1.94, -3.96, 'RST', 0.81)}
          {mark(-2.76, -2.7, 'DIS', 0.86)}
          {mark(-2.7, 0.3, 'THR', 0.86)}
          {mark(-2.58, 2.3, 'TRIG', 0.86)}
          {mark(2.69, 0.3, 'OUT', 0.87)}
          {mark(-2, 4.47, 'GND', 0.82)}
          {mark(2, 4.47, 'CTL', 0.82)}
          {mark(0.31, -1.48, '555', 1.68, '#006f63')}
          {mark(0.4, 2.35, p.id, 1.1, '#5a6e73')}
        </>
      )
    case 'regulator':
      return (
        <>
          <path d="M-4 0H4M0 0V4" />
          <rect x="-2.85" y="-2" width="5.7" height="4" rx=".36" fill={paper} />
          {mark(-1.84, 0.3, 'IN', 0.85)}
          {mark(1.65, 0.3, 'OUT', 0.85)}
          {mark(0, 1.62, 'GND', 0.7)}
        </>
      )
    case 'speaker':
      return (
        <>
          <path d="M-4 0H-1.6M.2 0H4M-1.6-1h1.4L1.28 -2.05v4.1L-.2 1h-1.4Z" fill={paper} />
          <path d="M1.83-.87q.72 .87 0 1.74M2.37-1.35q1.16 1.35 0 2.7" strokeWidth=".17" />
        </>
      )
    case 'lamp':
      return (
        <>
          {level > 0.002 && <circle r={3.05} opacity={0.18 * level} fill="#ffac26" stroke="none" />}
          {leads}
          <circle r="1.85" fill={level > 0.002 ? '#ffcf59' : paper} fillOpacity={0.34 + 0.66 * level} />
          <path d="M-1.25-1.25L1.25 1.25M-1.25 1.25L1.25-1.25" />
        </>
      )
    case 'probe':
      return (
        <>
          <path d="M0 0v-1.2" />
          <circle cy="-1.95" r=".78" fill={paper} />
          {mark(0, -1.62, 'V', 1)}
        </>
      )
    case 'buffer':
    case 'not':
      return (
        <>
          <path d="M-4 0H-2.1V-2.31L2.05 0L-2.1 2.31V0M2.05 0H4" fill={paper} />
          {k === 'not' && <circle r=".49" cx="2.54" fill={paper} />}
        </>
      )
    case 'and':
    case 'nand':
    case 'or':
    case 'nor':
    case 'xor':
    case 'xnor': {
      const isAnd = k.endsWith('and'),
        inv = ['nor', 'xnor', 'nand'].includes(k)
      return (
        <>
          <path d="M-4-2H-1M-4 2H-1M1.85 0H4" />
          <path
            d={
              isAnd
                ? 'M-2.5-2.6v5.2h1.95A2.6 2.6 0 0 0-.55-2.6Z'
                : 'M-2.35-2.6Q.85-2.65 2.25 0Q.85 2.65-2.35 2.6Q-.94 0-2.35-2.6Z'
            }
            fill={paper}
          />
          {k.startsWith('x') && <path d="M-2.96-2.6Q-1.48 0-2.96 2.6" />}
          {inv && <circle r=".44" cx={isAnd ? 2.49 : 2.69} fill={paper} />}
        </>
      )
    }
  }
}

export function partBox(p: Part) {
  const k = p.kind
  if (k === 'ground' || k === 'probe') return { x: -1.5, y: k === 'probe' ? -3 : -0.25, w: 3, h: 3.2 }
  const size =
    k === 'timer'
      ? [8.7, 10.7]
      : ['opamp', 'lm386', 'comparator'].includes(k)
        ? [6.5, 7.65]
        : k === 'junction'
          ? [1.55, 1.55]
          : catalog[k].pins.length >= 3
            ? [6.4, 5.9]
            : ['resistor', 'capacitor', 'polarized', 'battery', 'inductor', 'switch'].includes(k)
              ? [5.2, 3.3]
              : [5.6, 4.3]
  return { x: -size[0] / 2, y: -size[1] / 2, w: size[0], h: size[1] }
}
export function PartGraphic({
  part: p,
  selected = false,
  level = 0,
  labels = true,
  scale = 12,
}: {
  part: Part
  selected?: boolean
  level?: number
  labels?: boolean
  scale?: number
}) {
  const box = partBox(p)
  const vertical = p.rotation % 180
  const multi = catalog[p.kind].pins.length > 2
  const name = partValue(p)
  let x = 0,
    y = vertical ? 0 : -box.h / 2 - 0.68,
    anchor: 'middle' | 'start' = 'middle'
  if (vertical || ['npn', 'pnp', 'nmos', 'pmos', 'lm386'].includes(p.kind)) {
    x = vertical ? box.h / 2 + 0.61 : 2.83
    y = name ? -0.24 : 0.48
    anchor = 'start'
    if (!vertical && p.kind === 'lm386') {
      x = 1.04
      y = -3.52
    }
  } else if (p.kind === 'probe') {
    y = -3.55
  } else if (p.kind === 'led' || p.kind === 'ldr') y = -3.14
  else if (multi && p.kind !== 'pot') y -= 0.09
  const valY = anchor === 'start' ? y + 1.5 : box.h / 2 + 1.55
  const fs = Math.min(1.55, Math.max(1.24, 13.3 / scale))
  return (
    <>
      <g transform={'rotate(' + p.rotation + ')'}>
        {selected && (
          <rect
            x={box.x - 0.45}
            y={box.y - 0.45}
            width={box.w + 0.9}
            height={box.h + 0.9}
            rx=".67"
            fill="#c3f4eb"
            fillOpacity=".74"
            stroke={wire}
            strokeWidth=".14"
            strokeDasharray=".48 .29"
          />
        )}
        <g
          className="part-form"
          stroke={ink}
          color={ink}
          strokeWidth={Math.min(0.31, Math.max(0.18, 2.18 / scale))}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {shape(p, level)}
        </g>
      </g>
      {labels && !['junction', 'ground', 'timer'].includes(p.kind) && (
        <g
          className="part-caption"
          textAnchor={anchor}
          stroke={paper}
          strokeWidth=".46"
          paintOrder="stroke"
          strokeLinejoin="round"
        >
          {vertical !== 0 && (
            <rect
              x={box.h / 2 - 0.12}
              y={-1.55}
              width={Math.min(4.8, Math.max(2.4, fs * 0.6 * Math.max(name.length, p.id.length) + 0.7))}
              height={3.15}
              fill="transparent"
              stroke="none"
            />
          )}
          <text x={x} y={y} fontSize={fs} fill={selected ? wire : ink} fontWeight="800">
            {p.id}
          </text>
          {name && (
            <text
              x={x}
              y={p.kind === 'pot' && !vertical ? y - 1.45 : valY}
              fontSize={fs * 0.94}
              fontWeight="600"
              fill="#41585e"
            >
              {name}
            </text>
          )}
        </g>
      )}
    </>
  )
}
