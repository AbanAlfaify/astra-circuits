import { useMemo, useState } from 'react'
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Download,
  Expand,
  Minimize2,
  Plus,
  SlidersHorizontal,
  CircleAlert,
  LoaderCircle,
  Radio,
  ScanLine,
} from 'lucide-react'
import type { Design, SimResult } from '../types'
import { channelName, maxChannels } from '../editor'
import { colors, csv, describeAxis, trace } from '../signals'
import { format } from '../units'
import { download } from '../projects'
import { Button, Icon } from './controls'
import { Listen } from './Listen'
import Plot from './Plot'

export type ScopeSize = 'closed' | 'normal' | 'large'
type Props = {
  design: Design
  result?: SimResult
  error?: string
  index: number
  seek: (fraction: number) => void
  size: ScopeSize
  setSize: (size: ScopeSize) => void
  add: (i: number) => void
  settings: () => void
  retry: () => void
  focusError: () => void
}
const names = { op: 'DC readings', tran: 'Oscilloscope', ac: 'Frequency response' }
export function Scope({
  design: d,
  result: r,
  error,
  index,
  seek,
  size,
  setSize,
  add,
  settings,
  retry,
  focusError,
}: Props) {
  const [phase, setPhase] = useState(false)
  const [details, setDetails] = useState(false)
  const traces = useMemo(() => (r ? d.channels.map((c) => trace(r, c, phase)) : []), [d.channels, r, phase])
  const channels = d.channels.map((c) => channelName(d, c))
  const mode = d.analysis.mode
  const closed = size === 'closed'
  return (
    <section className={'scope scope-' + size} aria-label="Measurements">
      <header className="scope-head">
        <button className="scope-heading" title="Analysis settings" onClick={settings}>
          <Activity />
          {names[mode]}
          <ChevronDown />
        </button>
        {mode === 'ac' && (
          <div className="scope-tabs">
            <button onClick={() => setPhase(false)} aria-pressed={!phase}>
              dB
            </button>
            <button onClick={() => setPhase(true)} aria-pressed={phase}>
              °
            </button>
          </div>
        )}
        <div className="scope-actions">
          {r && r.mode === 'tran' && !!traces.length && <Listen design={d} result={r} />}
          <Button
            className="add-signal"
            title="Add channel"
            onClick={() => add(d.channels.length)}
            disabled={d.channels.length >= maxChannels || !d.parts.length}
          >
            <Plus />
            <span>Channel</span>
          </Button>
          {r && !!traces.length && (
            <>
              {mode !== 'op' && (
                <Icon
                  title="Signal statistics"
                  aria-pressed={details}
                  onClick={() => {
                    setDetails(!details)
                    if (closed) setSize('normal')
                  }}
                >
                  <ScanLine />
                </Icon>
              )}
              <Icon title="Download CSV" onClick={() => download(d.name + '.csv', csv(d, r), 'text/csv')}>
                <Download />
              </Icon>
            </>
          )}
          {!closed && (
            <Icon
              title={size === 'large' ? 'Restore scope' : 'Expand scope'}
              onClick={() => setSize(size === 'large' ? 'normal' : 'large')}
            >
              {size === 'large' ? <Minimize2 /> : <Expand />}
            </Icon>
          )}
          <Icon
            title={closed ? 'Show measurements' : 'Collapse measurements'}
            onClick={() => setSize(closed ? 'normal' : 'closed')}
          >
            {closed ? <ChevronUp /> : <ChevronDown />}
          </Icon>
        </div>
      </header>
      {!closed &&
        (!r ? (
          <div className="scope-message" role="status">
            {!d.parts.length ? (
              <>
                <Radio />
                <div>
                  <b>Waiting for a circuit</b>
                  <p>Measurements will appear here once you connect the parts.</p>
                </div>
              </>
            ) : error ? (
              <>
                <CircleAlert />
                <div>
                  <b>Check your circuit</b>
                  <p>{error}</p>
                </div>
                <Button onClick={focusError} className="on-dark">
                  Inspect
                </Button>
                <Button onClick={retry} title="Retry solve" className="on-dark retry">
                  Retry
                </Button>
              </>
            ) : (
              <>
                <LoaderCircle className="spinning" />
                <p>Solving in ngspice…</p>
              </>
            )}
          </div>
        ) : !traces.length ? (
          <div className="scope-message">
            <SlidersHorizontal />
            <div>
              <b>Circuit solved</b>
              <p>Add a channel or use the probe on any wire.</p>
            </div>
            <Button className="on-dark" onClick={() => add(0)}>
              Add channel
            </Button>
          </div>
        ) : mode === 'op' ? (
          <div className="dc-readings">
            {traces.map((t, i) => (
              <button key={i} onClick={() => add(i)} title={'Edit ' + channels[i]}>
                <span>
                  <i style={{ backgroundColor: colors[i] }} />
                  {channels[i]}
                </span>
                <strong style={{ color: colors[i] }}>{format(t.data[0], t.unit, 5)}</strong>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="trace-info">
              <div className="trace-list">
                {traces.map((t, i) => (
                  <button key={i} onClick={() => add(i)} title={'Edit ' + channels[i]}>
                    <i style={{ backgroundColor: colors[i] }} />
                    <span>{channels[i]}</span>
                    <b style={{ color: colors[i] }}>{format(t.data[index], t.unit, 3)}</b>
                  </button>
                ))}
              </div>
              <output className="axis-position">{describeAxis(r, index)}</output>
            </div>
            {details ? (
              <div className="stats">
                <table data-mode={mode}>
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th>Min</th>
                      <th>Max</th>
                      {mode === 'tran' ? (
                        <>
                          <th>RMS</th>
                          <th>Mean</th>
                          <th title="Estimated after the first interval. At least three rising edges are needed.">
                            Rate ≈
                          </th>
                        </>
                      ) : (
                        <>
                          <th>Amplitude</th>
                          <th>Phase</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {traces.map((t, i) => (
                      <tr key={i}>
                        <td style={{ color: colors[i] }}>{channels[i]}</td>
                        <td data-label="Min">{format(t.min, t.unit)}</td>
                        <td data-label="Max">{format(t.max, t.unit)}</td>
                        {t.imag ? (
                          <>
                            <td data-label="Amplitude">
                              {format(
                                Math.hypot(t.real[index], t.imag[index]),
                                d.channels[i].current ? 'A' : 'V',
                              )}
                            </td>
                            <td data-label="Phase">
                              {format((Math.atan2(t.imag[index], t.real[index]) * 180) / Math.PI, '°')}
                            </td>
                          </>
                        ) : (
                          <>
                            <td data-label="RMS">{format(t.rms, t.unit)}</td>
                            <td data-label="Mean">{format(t.mean, t.unit)}</td>
                            <td
                              data-label="Rate ≈"
                              title={
                                t.freq ? undefined : 'No repeating signal detected. Try a longer duration.'
                              }
                            >
                              {t.freq ? format(t.freq, 'Hz') : '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button onClick={() => setDetails(false)}>Back to graph</button>
              </div>
            ) : (
              <Plot result={r} traces={traces} phase={phase} index={index} seek={seek} />
            )}
          </>
        ))}
    </section>
  )
}
