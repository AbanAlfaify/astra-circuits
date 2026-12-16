import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Cable,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileUp,
  FolderOpen,
  Github,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react'
import { channelKey, terminalLabel } from '../editor'
import { examples, type Example } from '../examples'
import { terminals } from '../geometry'
import { catalog } from '../catalog'
import {
  deleteProject,
  displayName,
  download,
  listProjects,
  serialize,
  shareHash,
  type Project,
} from '../projects'
import type { Design, Channel, Wire, Kind } from '../types'
import { Thumbnail } from './Library'
import { Button, Modal, Segments } from './controls'

const repo = 'https://github.com/AbanAlfaify/astra-circuits'
const groups = ['All', 'Basics', 'Signals', 'Analog', 'Digital', 'Radio'] as const
const hero: Partial<Record<string, Kind>> = {
  'Blinking LED': 'timer',
  'First light': 'led',
  'Voltage divider': 'resistor',
  'AM radio': 'speaker',
  'Low-pass filter': 'capacitor',
  'Capacitor charging': 'pulse',
  'Volume knob': 'pot',
  'Automatic night light': 'ldr',
  'Transistor LED dimmer': 'npn',
  'Staircase switches': 'spdt',
  'MOSFET inverter': 'nmos',
  'Binary half adder': 'xor',
  'Bridge rectifier': 'diode',
  'Frequency selector': 'inductor',
  'Regulated lamp': 'lamp',
  'Relay control': 'relay',
  'Temperature bridge': 'thermistor',
  'Threefold amplifier': 'opamp',
}
export function Gallery({
  close,
  choose,
  create,
}: {
  close: () => void
  choose: (e: Example) => void
  create: () => void
}) {
  const [category, setCategory] = useState<(typeof groups)[number]>('All')
  const items = examples.filter((e) => category === 'All' || category === e.group)
  return (
    <Modal title="Examples" close={close} wide>
      <p className="subhead">
        Open a working circuit and change any part. You can return to your current project from My circuits.
      </p>
      <div className="gallery-filter">
        {groups.map((g) => (
          <button key={g} aria-pressed={category === g} onClick={() => setCategory(g)}>
            {g}
          </button>
        ))}
      </div>
      <div className="gallery">
        {category === 'All' && (
          <button className="example-card new" onClick={create}>
            <div>
              <Plus />
              <b>Blank circuit</b>
            </div>
            <p>Start from an empty grid and choose your own parts.</p>
          </button>
        )}
        {items.map((e) => (
          <button
            key={e.design.name}
            className="example-card"
            onClick={() => choose(e)}
            title={'Open ' + e.design.name}
          >
            <div>
              <Thumbnail kind={hero[e.design.name] ?? e.design.parts[0].kind} />
              <b>{e.design.name}</b>
            </div>
            <p>{e.summary}</p>
            <span>
              {e.group} <ArrowRight />
            </span>
          </button>
        ))}
      </div>
      {(category === 'All' || category === 'Radio') && (
        <a className="radio-card" href="/radio/">
          <Radio /> Guided AM radio lab <ArrowRight />
        </a>
      )}
    </Modal>
  )
}

function saveFile(d: Design) {
  download(d.name + '.json', serialize(d), 'application/json')
}
export function Projects({
  current,
  close,
  create,
  open,
  rename,
  copy,
  load,
  saved,
}: {
  current: Project
  close: () => void
  create: () => void
  open: (p: Project) => void
  rename: (name: string) => void
  copy: () => void
  load: () => void
  saved: boolean
}) {
  const [name, setName] = useState(current.design.name)
  const [removing, askRemove] = useState('')
  const [message, setMessage] = useState('')
  const [items, setItems] = useState(() => {
    try {
      return listProjects()
    } catch {
      return []
    }
  })
  const save = () => {
    if (displayName(name)) {
      rename(displayName(name))
      close()
    }
  }
  return (
    <Modal title="My circuits" close={close}>
      <div className="name-group">
        <label htmlFor="project-name">Project name</label>
        <div>
          <input
            id="project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
            }}
            onFocus={(e) => e.target.select()}
          />
          <Button
            className="bordered"
            disabled={!displayName(name) || displayName(name) === current.design.name}
            onClick={save}
          >
            Rename
          </Button>
        </div>
      </div>
      <div className="project-buttons">
        <Button className="primary" onClick={create}>
          <Plus />
          New circuit
        </Button>
        <Button className="bordered" onClick={copy}>
          <Copy />
          Make a copy
        </Button>
        <Button className="bordered" onClick={load}>
          <FileUp />
          Import JSON
        </Button>
        <Button className="bordered" onClick={() => saveFile(current.design)}>
          <FileDown />
          Export JSON
        </Button>
      </div>
      <p className="hint">
        {saved
          ? 'Autosaved in this browser. Download a JSON file to keep a separate copy.'
          : 'Projects stay in this tab only. Download a copy before reloading or leaving.'}
      </p>
      <h3 className="recent-title">Other projects</h3>
      {message && <span role="alert">{message}</span>}
      {!items.some((p) => p.id !== current.id) && (
        <p className="hint">Your other circuits will appear here.</p>
      )}
      {items
        .filter((p) => p.id !== current.id)
        .map((p) => (
          <div key={p.id} className="project-line">
            {removing === p.id ? (
              <>
                <span>Delete “{p.design.name}” from this browser?</span>
                <Button className="bordered" onClick={() => askRemove('')}>
                  Cancel
                </Button>
                <Button
                  className="danger"
                  onClick={() => {
                    try {
                      deleteProject(p.id)
                      setItems(items.filter((item) => item !== p))
                      askRemove('')
                    } catch {
                      setMessage('Could not remove this project. Check browser storage.')
                    }
                  }}
                >
                  Delete
                </Button>
              </>
            ) : (
              <>
                <button onClick={() => open(p)}>
                  <FolderOpen />
                  <div>
                    <b>{p.design.name}</b>
                    <small>
                      {p.design.parts.length} parts · {new Date(p.updated).toLocaleString()}
                    </small>
                  </div>
                </button>
                <IconTrash title={'Delete ' + p.design.name} onClick={() => askRemove(p.id)} />
              </>
            )}
          </div>
        ))}
    </Modal>
  )
}
function IconTrash({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <Button className="icon" title={title} onClick={onClick}>
      <Trash2 />
    </Button>
  )
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return (
    <>
      <Button className="primary" onClick={copy}>
        {state === 'copied' ? <Check /> : <Copy />}
        {state === 'copied' ? 'Copied' : 'Copy'}
      </Button>
      {state === 'manual' && <small>Select the text and copy it using your browser.</small>}
    </>
  )
}

export function Sharing({ design: d, board, close }: { design: Design; board: boolean; close: () => void }) {
  const info = useMemo(() => {
    try {
      return { link: location.origin + location.pathname + shareHash(d, board) }
    } catch (e) {
      return { message: (e as Error).message }
    }
  }, [d, board])
  return (
    <Modal title="Share circuit" close={close}>
      <p className="subhead">
        Anyone with this link can open an editable copy of <b>{d.name}</b>. It includes the project name,
        parts, wiring and measurement setup. It opens in {board ? '3D board view' : 'schematic view'}.
      </p>
      {info.link ? (
        <div className="copy-field">
          <input
            value={info.link}
            aria-label="Circuit link"
            readOnly
            onClick={(e) => e.currentTarget.select()}
          />
          <CopyButton text={info.link} />
        </div>
      ) : (
        <p>{info.message}</p>
      )}
      <p className="hint">The circuit is encoded in the link. Future edits stay on your device.</p>
      <div className="dialog-actions">
        <Button className="bordered" onClick={() => saveFile(d)}>
          <Download />
          Download JSON
        </Button>
      </div>
    </Modal>
  )
}
export function Netlist({
  netlist,
  error,
  design: d,
  close,
}: {
  netlist: string
  error?: string
  design: Design
  close: () => void
}) {
  return (
    <Modal title="SPICE netlist" close={close} wide>
      {!netlist ? (
        <div className="issue">{error}</div>
      ) : (
        <>
          <p className="subhead">
            This is the input for ngspice. A zero-volt source at the first pin measures current without adding
            a voltage drop.
          </p>
          <pre className="deck" tabIndex={0}>
            {netlist}
          </pre>
          <div className="dialog-actions">
            <Button className="bordered" onClick={() => download(d.name + '.cir', netlist)}>
              <Download />
              Download .cir
            </Button>
            <CopyButton text={netlist} />
          </div>
        </>
      )}
    </Modal>
  )
}

function PinPicker({
  design: d,
  value,
  change,
  label,
  ground = false,
  exclude,
}: {
  design: Design
  value: string
  change: (ref: string) => void
  label: string
  ground?: boolean
  exclude?: string
}) {
  return (
    <label className="control-label">
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {ground && <option value="">Ground (0 V)</option>}
        {!ground && (
          <option value="" disabled>
            Choose terminal
          </option>
        )}
        {terminals(d)
          .filter((p) => p.ref !== exclude)
          .map((p) => (
            <option key={p.ref} value={p.ref}>
              {p.id} · {p.name} — {catalog[d.parts.find((part) => part.id === p.id)!.kind].title}
            </option>
          ))}
      </select>
    </label>
  )
}
function FormActions({
  error,
  close,
  submit,
  disabled,
  children,
}: {
  error?: string
  close: () => void
  submit: () => void
  disabled: boolean
  children: ReactNode
}) {
  return (
    <>
      {error && (
        <div className="issue" role="alert">
          {error}
        </div>
      )}
      <div className="dialog-actions">
        <Button className="bordered" onClick={close}>
          Cancel
        </Button>
        <Button className="primary" onClick={submit} disabled={disabled}>
          {children}
        </Button>
      </div>
    </>
  )
}
export function Connect({
  design: d,
  from: initial,
  wire,
  submit,
  close,
}: {
  design: Design
  from: string
  wire?: Wire
  submit: (from: string, to: string) => void
  close: () => void
}) {
  const [from, setFrom] = useState(initial)
  const [to, setTo] = useState(wire?.to ?? '')
  const [error, setError] = useState('')
  const connect = () => {
    try {
      submit(from, to)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal title={wire ? 'Reconnect ' + wire.id : 'Connect terminals'} close={close}>
      <p className="subhead">
        Connect two terminal dots. You can also draw a wire directly on the schematic.
      </p>
      <PinPicker
        design={d}
        value={from}
        change={(ref) => {
          setFrom(ref)
          if (ref === to) setTo('')
        }}
        label="From"
      />
      <PinPicker design={d} value={to} change={setTo} label="To" exclude={from} />
      <FormActions error={error} close={close} submit={connect} disabled={!from || !to || from === to}>
        <Cable />
        Connect
      </FormActions>
    </Modal>
  )
}
export function ChannelDialog({
  design: d,
  index,
  save,
  remove,
  close,
}: {
  design: Design
  index: number
  save: (ch: Channel) => void
  remove: () => void
  close: () => void
}) {
  const old = d.channels[index] as Channel | undefined
  const [pos, setPos] = useState(old?.positive ?? '')
  const [neg, setNeg] = useState(old?.negative ?? '')
  const [label, setLabel] = useState(old?.label ?? '')
  const [mode, setMode] = useState<'v' | 'i'>(old?.current ? 'i' : 'v')
  const [error, setError] = useState('')
  const parts = d.parts.filter((p) => catalog[p.kind].pins.length > 1)
  const submit = () => {
    const channel: Channel = {
      positive: pos,
      ...(mode === 'i' ? { current: true } : neg ? { negative: neg } : {}),
      ...(displayName(label) ? { label: displayName(label) } : {}),
    }
    if (d.channels.some((c, i) => index !== i && channelKey(c) === channelKey(channel)))
      return setError('That signal already has a channel.')
    try {
      save(channel)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal title={old ? 'Edit channel' : 'Add channel'} close={close}>
      <Segments
        name="Signal type"
        options={[
          { label: 'Voltage', value: 'v' },
          { label: 'Current', value: 'i' },
        ]}
        value={mode}
        onChange={(v) => {
          setMode(v)
          setPos('')
          setNeg('')
          setLabel('')
          setError('')
        }}
      />
      {mode === 'i' ? (
        <>
          <label className="control-label">
            Component
            <select value={pos} onChange={(e) => setPos(e.target.value)}>
              <option value="" disabled>
                Choose component
              </option>
              {parts.map((p) => (
                <option key={p.id} value={p.id + ':0'}>
                  {p.id} · {catalog[p.kind].title} · into {catalog[p.kind].pins[0].name}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">Positive current enters the first pin of the selected part.</p>
        </>
      ) : (
        <>
          <PinPicker
            label="Positive terminal"
            design={d}
            value={pos}
            change={(r) => {
              setPos(r)
              if (neg === r) setNeg('')
            }}
          />
          <PinPicker label="Reference terminal" design={d} value={neg} change={setNeg} ground exclude={pos} />
        </>
      )}
      <label className="control-label">
        Label (optional)
        <input
          placeholder={pos ? terminalLabel(d, pos) : 'Signal name'}
          maxLength={32}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      {old && (
        <Button className="danger-text" onClick={remove}>
          <Trash2 />
          Remove channel
        </Button>
      )}
      <FormActions error={error} close={close} submit={submit} disabled={!pos}>
        {old ? 'Save changes' : 'Add channel'}
      </FormActions>
    </Modal>
  )
}

export function Guide({ close, examples: show }: { close: () => void; examples: () => void }) {
  return (
    <Modal title="How to build" close={close}>
      <div className="guide">
        <p>
          New to circuits? Start with <b>First light</b>. Open the switch, close it again and change the
          resistor. Watch the LED and its current.
        </p>
        <Button className="primary" onClick={show}>
          Browse examples <ArrowRight />
        </Button>
        <h3>Build a circuit</h3>
        <ol>
          <li>
            Open the project name and choose <b>New circuit</b>. Select a part, then tap the grid. You can
            also drag from the parts list.
          </li>
          <li>
            Tap two terminal dots to connect them. Tap empty grid points along the way to add bends. End a
            wire on an existing wire to add a junction.
          </li>
          <li>
            Include a ground symbol. All grounds connect together. Crossing wires stay separate unless joined
            at a dot. Moving a part onto another pin leaves them disconnected.
          </li>
          <li>
            Select a part to change its value. The cable button beside each pin also lets you connect by name.
            Double-click a switch to toggle it.
          </li>
        </ol>
        <h3>Measure and listen</h3>
        <p>
          ngspice recalculates when the circuit changes. <b>DC</b> gives steady readings. <b>Time</b> shows
          changing signals. <b>AC sweep</b> tests a range of frequencies at the DC operating point with one
          unit of AC excitation.
        </p>
        <p>
          Choose <b>Run</b> to replay the solved samples over six seconds. Use the scope cursor or arrow keys
          to inspect a moment. Choose the probe to add a voltage or the channel button to measure a difference
          or a current. Click a signal name to edit or remove it.
        </p>
        <p>
          In Time mode, the speaker button plays a loop at the signal’s original rate. It removes the DC
          level, limits peaks and uses up to eight seconds. Playback volume does not change the circuit.
        </p>
        <h3>Keyboard and mouse</h3>
        <dl>
          {[
            ['V / H', 'Select or pan'],
            ['W / P / E', 'Wire, probe or erase'],
            ['R / D', 'Rotate or duplicate'],
            ['F / + / −', 'Fit, zoom in or out'],
            ['Backspace', 'Remove selection'],
            ['Esc', 'Cancel or deselect'],
            ['⌘ or Ctrl + Z', 'Undo, add Shift to redo'],
            ['/', 'Search parts'],
          ].map(([keys, label]) => (
            <div key={keys}>
              <dt>{keys}</dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
        <p>
          Drag the 3D board to orbit it and Shift-drag to pan. Pinch or scroll to zoom. Switch back to the
          schematic to place parts and edit wiring.
        </p>
        <h3>Model limits</h3>
        <p>
          These are educational simulations. The 3D board illustrates the circuit. It is not a layout for
          manufacturing. The scope shades the range between the lowest and highest samples when a fast signal
          would fill the graph. Zoom in at the cursor to inspect individual cycles. The solver uses explicit
          electrical connections and simplified models for chips, sensors and logic. An ideal battery does not
          drain. Hardware faults, stray coupling and heating are outside the model.
        </p>
        <p>
          Each project supports up to 200 parts, 500 wires and four measured signals. The solver bounds the
          time and memory per run. Reduce the time window if a fast signal needs too many samples.
        </p>
        <a className="radio-card" href="/radio/">
          <Radio /> Guided AM radio lab <ArrowRight />
        </a>
        <div className="project-links">
          <a href={repo} target="_blank" rel="noreferrer">
            <Github /> GitHub
          </a>
          <a href="/notices.txt" target="_blank" rel="noreferrer">
            Third-party notices <ExternalLink />
          </a>
        </div>
      </div>
    </Modal>
  )
}
