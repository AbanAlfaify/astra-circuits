import { useMemo, useRef, useState, useEffect } from 'react'
import { ArrowRight, Box, ChevronDown, CircleHelp, Grid2X2, LayoutList, Search, X } from 'lucide-react'
import { catalog, paletteOrder } from '../catalog'
import type { Category, Kind } from '../types'
import { Button, Icon } from './controls'
const groups = [...new Set(paletteOrder.map((k) => catalog[k].category))]
const terms: Partial<Record<Kind, string>> = {
  battery: 'voltage cell power 5v',
  dc: 'voltage power source',
  sine: 'AC sinusoid generator oscillator voltage source',
  pulse: 'square clock pwm voltage',
  triangle: 'sawtooth oscillator voltage',
  am: 'radio signal amplitude modulation voltage wave',
  polarized: 'electrolytic polarized capacitor',
  pot: 'variable resistor potentiometer knob',
  inductor: 'coil choke',
  ldr: 'photoresistor ldr light sensor',
  thermistor: 'ntc resistor temperature',
  lamp: 'lamp incandescent',
  led: 'light emitting diode bulb',
  opamp: 'amplifier operational op amp',
  spdt: 'double throw switch spdt',
  timer: 'ne555 oscillator chip',
  regulator: 'ldo',
  resistor: 'ohms resistance',
  probe: 'voltmeter test point',
  junction: 'wire dot node',
  ground: 'earth gnd return reference',
  npn: 'bjt',
  pnp: 'bjt',
  nmos: 'transistor nmos n mosfet',
  pmos: 'transistor pmos p mosfet',
  speaker: 'loudspeaker audio',
}
export function Thumbnail({ kind }: { kind: Kind }) {
  return (
    <img
      draggable={false}
      className="thumbnail"
      src={'/parts/' + kind + '.webp'}
      width="100"
      height="60"
      alt=""
    />
  )
}
type Props = {
  choose: (kind: Kind) => void
  current?: Kind
  close: () => void
  help: () => void
  focusKey: number
}
export function Library({ choose, current, close, help, focusKey }: Props) {
  const [query, search] = useState('')
  const [group, filter] = useState<Category | 'All'>('All')
  const [list, setList] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusKey) {
      input.current?.focus()
      input.current?.select()
    }
  }, [focusKey])
  const matches = useMemo(
    () =>
      paletteOrder.filter((k) => {
        const p = catalog[k]
        const haystack = [k, p.title, p.category, p.prefix, terms[k], ...p.fields.map((f) => f.label)]
          .join(' ')
          .toLowerCase()
        return (
          (group === 'All' || group === p.category) &&
          query
            .toLowerCase()
            .trim()
            .split(/\s+/)
            .every((word) => haystack.includes(word))
        )
      }),
    [query, group],
  )
  useEffect(() => {
    if (area.current) area.current.scrollTop = 0
  }, [group, query])
  return (
    <>
      <div className="library-head">
        <div className="flex-line">
          <h2>
            <Box />
            Parts <span className="count">{paletteOrder.length}</span>
          </h2>
          <div className="toolrow">
            <Icon title={list ? 'Grid view' : 'List view'} onClick={() => setList(!list)}>
              {list ? <Grid2X2 /> : <LayoutList />}
            </Icon>
            <Icon className="drawer-close" title="Close parts" onClick={close}>
              <X />
            </Icon>
          </div>
        </div>
        <div className="search">
          <Search size={16} />
          <input
            ref={input}
            value={query}
            placeholder="Search parts"
            aria-label="Search parts"
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches.length) {
                choose(matches[0])
                input.current?.blur()
              }
              if (e.key === 'Escape') {
                search('')
                input.current?.blur()
                e.stopPropagation()
              }
            }}
          />
          {query ? (
            <Icon title="Clear search" onClick={() => search('')}>
              <X />
            </Icon>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <div className="filter-row">
          <div className="filter-group">
            <select
              aria-label="Part category"
              value={group}
              onChange={(e) => filter(e.target.value as Category | 'All')}
            >
              <option value="All">All components</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <ChevronDown size={15} />
          </div>
          {(query || group !== 'All') && <small>{matches.length} found</small>}
        </div>
      </div>
      <div className="library-scroll" ref={area}>
        <div className={'library-grid' + (list ? ' list' : '')}>
          {matches.map((k) => (
            <button
              key={k}
              draggable
              title={'Place ' + catalog[k].title}
              className="part-card"
              aria-pressed={current === k}
              onClick={() => choose(k)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy'
                e.dataTransfer.setData('application/astra-part', k)
              }}
            >
              <Thumbnail kind={k} />
              <span>{catalog[k].title}</span>
            </button>
          ))}
        </div>
        {!matches.length && (
          <div className="no-results">
            No matching parts.
            <Button
              onClick={() => {
                filter('All')
                search('')
              }}
            >
              Show all
            </Button>
          </div>
        )}
      </div>
      <div className="side-footer">
        <Button className="howto" onClick={help}>
          <CircleHelp /> How to build <ArrowRight />
        </Button>
      </div>
    </>
  )
}
