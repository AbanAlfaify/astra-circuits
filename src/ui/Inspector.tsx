import { useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Cable,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Crosshair,
  Info,
  Lightbulb,
  LocateFixed,
  RotateCw,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { catalog } from '../catalog'
import { pathBetween, pinRef, terminalAt } from '../geometry'
import type { Channel, Design, Part, SimResult, Wire } from '../types'
import type { Example } from '../examples'
import { channelKey, replacePart, replaceWire, terminalLabel, type Edit } from '../editor'
import { isBranch, partReading } from '../signals'
import { format, partValue } from '../units'
import { Button, Icon, Parameter } from './controls'
import { Thumbnail } from './Library'
import { AnalysisSettings } from './Analysis'
import { wireColor } from './Symbol'

type Props = {
  design: Design
  edit: Edit
  selected: string | null
  select: (id: string | null, inspect?: boolean) => void
  close: () => void
  result?: SimResult
  error?: string
  index: number
  example?: Example
  reset: () => void
  connect: (from: string, wire?: Wire) => void
  measure: (c: Channel) => void
  focus: (id: string) => void
  remove: (id: string) => void
  rotate: () => void
  clone: () => void
  netlist: () => void
  analysis: () => void
  help: () => void
}
function PanelTitle({
  children,
  close,
  back = false,
}: {
  children: ReactNode
  close: () => void
  back?: boolean
}) {
  return (
    <div className="flex-line panel-title">
      <h2>{children}</h2>
      <Icon
        className={back ? '' : 'drawer-close'}
        title={back ? 'Deselect' : 'Close inspector'}
        onClick={close}
      >
        <X />
      </Icon>
    </div>
  )
}
function Notes({ result, error, part }: { result?: SimResult; error?: string; part?: string }) {
  if (error)
    return (
      <div className="issue">
        <CircleAlert />
        {error}
      </div>
    )
  return result?.warnings
    .filter((w) => !part || w.part === part)
    .map((w, i) => (
      <div className="issue note" key={i}>
        <Info />
        {w.message}
      </div>
    ))
}

function WireInspector({
  design: d,
  edit,
  selected,
  select,
  remove,
  measure,
  connect,
  result: r,
  index: i,
}: Props) {
  const w = d.wires.find((w) => w.id === selected)!
  const from = terminalAt(d, w.from),
    to = terminalAt(d, w.to)
  const palette = [wireColor, '#d85545', '#3a73cc', '#8762ce', '#d39308', '#364447']
  function reroute() {
    const vertical = w.via?.[0]?.x !== from.x
    const via = pathBetween(from, to, undefined, vertical).slice(1, -1)
    edit(replaceWire(d, { ...w, via }))
  }
  return (
    <>
      <PanelTitle close={() => select(null)} back>
        Wire
      </PanelTitle>
      <div className="inspector-scroll">
        <div className="panel-block">
          <div className="flex-line">
            <b>{w.id}</b>
            <Icon title="Delete wire" onClick={() => remove(w.id)}>
              <Trash2 />
            </Icon>
          </div>
          <button className="connection-card" onClick={() => connect(w.from, w)}>
            <span>
              {terminalLabel(d, w.from)} <ArrowRight /> {terminalLabel(d, w.to)}
            </span>
            <b>Change endpoints</b>
          </button>
          <div className="color-picks">
            {palette.map((color, i) => (
              <Button
                key={color}
                title={['Teal', 'Red', 'Blue', 'Violet', 'Gold', 'Charcoal'][i] + ' wire'}
                style={{ backgroundColor: color }}
                aria-pressed={(w.color ?? wireColor) === color}
                onClick={() => edit(replaceWire(d, { ...w, color }))}
              >
                {(w.color ?? wireColor) === color && <Check />}
              </Button>
            ))}
          </div>
          <Button
            className="bordered"
            onClick={reroute}
            disabled={!w.via?.length && (from.x === to.x || from.y === to.y)}
          >
            Reroute wire
          </Button>
          <p className="hint">
            Drag the round handles to move bends. Start a wire at a pin and finish on this wire to join them.
          </p>
        </div>
        <div className="panel-block">
          <h3>Voltage</h3>
          <output className="reading">
            {r
              ? format(
                  r.mode === 'ac'
                    ? Math.hypot(r.voltages[w.from][i], r.imaginaryVoltages![w.from][i])
                    : r.voltages[w.from][i],
                  'V',
                )
              : '—'}
          </output>
          <Button className="bordered" onClick={() => measure({ positive: w.from })}>
            <Crosshair /> Probe wire
          </Button>
        </div>
      </div>
    </>
  )
}

function PartInspector({
  design: d,
  edit,
  selected,
  select,
  remove,
  rotate,
  clone,
  result: r,
  error,
  index: i,
  measure,
  connect,
  focus,
  analysis,
}: Props) {
  const p = d.parts.find((p) => p.id === selected)!
  const def = catalog[p.kind]
  const reading = r ? partReading(p, r, i) : undefined
  const [expanded, setExpanded] = useState(false)
  const probe = (ch: Channel) => d.channels.some((c) => channelKey(c) === channelKey(ch))
  const update = (key: string, value: number) =>
    edit(replacePart(d, { ...p, values: { ...p.values, [key]: value } }), p.id + key)
  const pinA = pinRef(p, 0),
    pinB = pinRef(p, 1)
  return (
    <>
      <PanelTitle close={() => select(null)} back>
        Properties
      </PanelTitle>
      <div className="inspector-scroll">
        <div className="panel-block">
          <div className="part-name">
            <Thumbnail kind={p.kind} />
            <div>
              <div className="id-label">{p.id}</div>
              <h3>{def.title}</h3>
            </div>
            <Icon title={'Find ' + p.id} onClick={() => focus(p.id)}>
              <LocateFixed />
            </Icon>
          </div>
          <div className="part-tools">
            <Button title="Rotate (R)" onClick={rotate}>
              <RotateCw />
              Rotate
            </Button>
            <Button title="Duplicate (D)" onClick={clone}>
              <Copy />
              Copy
            </Button>
            <Icon title={'Delete ' + p.id} onClick={() => remove(p.id)}>
              <Trash2 />
            </Icon>
          </div>
          <p className="hint">{def.help}</p>
          {def.fields.map((field) => (
            <Parameter
              key={field.key}
              field={field}
              value={p.values[field.key]}
              onChange={(v) => update(field.key, v)}
            />
          ))}
          <Notes result={r} part={p.id} error={error} />
        </div>
        <div className="panel-block">
          <div className="flex-line">
            <h3>Measurements</h3>
            <Button className="inline" title="Analysis settings" onClick={analysis}>
              {d.analysis.mode === 'op' ? 'DC' : d.analysis.mode === 'ac' ? 'AC' : 'Time'} <ChevronRight />
            </Button>
          </div>
          {isBranch(p) && (
            <div className="reading-grid">
              <button
                title="Measure across this part"
                onClick={() => measure({ positive: pinA, negative: pinB })}
              >
                <span>Voltage</span>
                <output>{reading ? format(reading.v, 'V') : '—'}</output>
              </button>
              <button
                title="Measure current through this part"
                onClick={() => measure({ positive: pinA, current: true })}
              >
                <span>Current</span>
                <output>{reading?.amp !== undefined ? format(reading.amp, 'A') : '—'}</output>
              </button>
              {d.analysis.mode !== 'ac' && (
                <div>
                  <span>Power</span>
                  <output>{reading?.power !== undefined ? format(reading.power, 'W') : '—'}</output>
                </div>
              )}
            </div>
          )}
          {def.pins.length > 1 && !isBranch(p) && (
            <button className="link-line" onClick={() => measure({ positive: pinA, current: true })}>
              Current into {def.pins[0].name}
              <output>{reading?.amp !== undefined ? format(reading.amp, 'A') : '—'}</output>
            </button>
          )}
          <div className="term-list">
            {def.pins.map((pin, n) => {
              const ref = pinRef(p, n),
                c = { positive: ref }
              const connected = d.wires.some((w) => w.from === ref || w.to === ref)
              const value = r?.voltages[ref][i]
              return (
                <div key={ref} className="term">
                  <span>
                    <i className={connected ? 'joined' : ''} />
                    {pin.name}
                  </span>
                  <output>
                    {value === undefined
                      ? '—'
                      : format(
                          r?.mode === 'ac' ? Math.hypot(value, r.imaginaryVoltages![ref][i]) : value,
                          'V',
                        )}
                  </output>
                  <Icon title={'Connect ' + terminalLabel(d, ref)} onClick={() => connect(ref)}>
                    <Cable />
                  </Icon>
                  <Icon
                    title={'Probe ' + terminalLabel(d, ref)}
                    aria-pressed={probe(c)}
                    onClick={() => measure(c)}
                  >
                    <Crosshair />
                  </Icon>
                </div>
              )
            })}
          </div>
          <p className="hint">
            Pin voltages use ground as 0 V.{' '}
            {isBranch(p) ? 'Current is positive into ' + def.pins[0].name + '.' : ''}
          </p>
          {def.model && (
            <>
              <button className="link-line" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                Model details <Info size={15} />
              </button>
              {expanded && <p className="hint">{def.model}</p>}
            </>
          )}
        </div>
      </div>
    </>
  )
}
function partLabel(p: Part) {
  const value = partValue(p)
  return value && value !== catalog[p.kind].title ? value : catalog[p.kind].title
}

function CircuitInspector({
  design: d,
  edit,
  close,
  example: e,
  result: r,
  error,
  netlist,
  select,
  reset,
  connect,
  help,
}: Props) {
  const parts = d.parts.filter((p) => !['ground', 'junction'].includes(p.kind))
  const tipId = e?.tryIt.match(/\b[A-Z]{1,5}\d+\b/)?.[0]
  const target = parts.find((p) => p.id === tipId)
  return (
    <>
      <PanelTitle close={close}>Circuit</PanelTitle>
      <div className="inspector-scroll">
        <div className="panel-block overview">
          <div className="flex-line">
            <span className={'solution' + (error ? ' unsolved' : '')}>
              <i />
              {!d.parts.length ? 'Empty' : error ? 'Needs attention' : r ? 'Solved' : 'Solving…'}
            </span>
            <span className="ngspice">ngspice</span>
          </div>
          <h3>{d.name}</h3>
          {e ? (
            <>
              <p>{e.summary}</p>
              <div className="tip">
                <h4>
                  <Lightbulb />
                  Try this
                </h4>
                <p>{e.tryIt}</p>
                <div className="tip-links">
                  {target && (
                    <Button className="inline" onClick={() => select(target.id, true)}>
                      Select {target.id} <ArrowRight />
                    </Button>
                  )}
                  <Button className="inline reset" title="Reset example" onClick={reset}>
                    Reset
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <p>
                Choose a part and tap the grid to place it. Connect any two pins, then add a ground for the 0
                V reference.
              </p>
              <Button className="inline" onClick={help}>
                Read the guide <ArrowRight />
              </Button>
            </>
          )}
          {d.parts.length > 0 && <Notes result={r} error={error} />}
        </div>
        <div className="panel-block">
          <AnalysisSettings
            value={d.analysis}
            change={(analysis) => edit({ ...d, analysis })}
            netlist={netlist}
          />
        </div>
        <div className="panel-block board-list">
          <div className="flex-line">
            <h3>
              On the board <span className="count">{d.parts.length}</span>
            </h3>
            <Icon title="Connect by name" disabled={d.parts.length < 2} onClick={() => connect('')}>
              <Cable />
            </Icon>
          </div>
          {!d.parts.length && <p className="hint">Your parts will appear here.</p>}
          {[...parts, ...d.parts.filter((p) => !parts.includes(p))].map((p) => (
            <button
              key={p.id}
              title={'Inspect ' + p.id + ' ' + catalog[p.kind].title}
              onClick={() => select(p.id, true)}
            >
              <Thumbnail kind={p.kind} />
              <b>{p.id}</b>
              <span>{partLabel(p)}</span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </div>
      <div className="side-footer">
        <Button className="howto" onClick={help}>
          <Zap /> How it works <ArrowRight />
        </Button>
      </div>
    </>
  )
}
export function Inspector(props: Props) {
  const id = props.selected
  if (props.design.parts.some((p) => p.id === id)) return <PartInspector key={id!} {...props} />
  if (props.design.wires.some((w) => w.id === id)) return <WireInspector key={id!} {...props} />
  return <CircuitInspector {...props} />
}
