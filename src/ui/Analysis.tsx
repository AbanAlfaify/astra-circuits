import { useState } from 'react'
import { ChevronDown, Code2, SlidersHorizontal } from 'lucide-react'
import type { Analysis, Mode } from '../types'
import { Button, NumberField, Segments } from './controls'
export function AnalysisSettings({
  value: a,
  change,
  netlist,
}: {
  value: Analysis
  change: (a: Analysis) => void
  netlist: () => void
}) {
  const [advanced, setAdvanced] = useState(!!a.step)
  return (
    <div className="analysis-settings">
      <div className="flex-line">
        <h3>
          <SlidersHorizontal />
          Analysis
        </h3>
        <Button className="inline" title="View SPICE netlist" onClick={netlist}>
          <Code2 /> SPICE
        </Button>
      </div>
      <Segments<Mode>
        value={a.mode}
        name="Analysis mode"
        onChange={(mode) => change({ ...a, mode })}
        options={[
          { label: 'DC', value: 'op', title: 'Steady readings' },
          { label: 'Time', value: 'tran', title: 'Transient response' },
          { label: 'AC sweep', value: 'ac', title: 'Frequency response' },
        ]}
      />
      {a.mode === 'tran' ? (
        <>
          <NumberField
            min={1e-12}
            max={1e5}
            unit="s"
            label="Duration"
            value={a.duration}
            onChange={(duration) => change({ ...a, duration })}
          />
          <button className="link-line" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
            Time step{' '}
            <span>
              {a.step ? 'Custom' : 'Automatic'} <ChevronDown size={13} />
            </span>
          </button>
          {advanced && (
            <div className="advanced">
              <NumberField
                label="Maximum step"
                min={1e-15}
                max={a.duration}
                unit="s"
                value={a.step ?? a.duration / 2000}
                onChange={(step) => change({ ...a, step })}
              />
              <p className="hint">The solver may take smaller steps at fast changes.</p>
              <Button className="inline" disabled={!a.step} onClick={() => change({ ...a, step: undefined })}>
                Use automatic steps
              </Button>
            </div>
          )}
        </>
      ) : a.mode === 'ac' ? (
        <>
          <NumberField
            min={1e-6}
            max={1e12}
            label="Start frequency"
            unit="Hz"
            value={a.startHz}
            onChange={(startHz) => change({ ...a, startHz })}
          />
          <NumberField
            min={1e-6}
            max={1e12}
            label="Stop frequency"
            unit="Hz"
            value={a.endHz}
            onChange={(endHz) => change({ ...a, endHz })}
          />
          <p className="hint">
            Sweep a small signal around the DC operating point. The graph shows magnitude or phase.
          </p>
        </>
      ) : (
        <p className="hint">Steady readings with capacitors open and inductors at their series resistance.</p>
      )}
    </div>
  )
}
