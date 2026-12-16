import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Component,
  Cuboid,
  Focus,
  LoaderCircle,
  Menu,
  Minus,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  Share2,
  SlidersHorizontal,
  Tags,
  Undo2,
  X,
} from 'lucide-react'
import { catalog, makePart, nextId } from './catalog'
import {
  addPart,
  addWire,
  channelKey,
  duplicate,
  extendRoute,
  maxChannels,
  movePart,
  reduce,
  remove,
  replacePart,
  rotated,
  splitWire,
  timeline,
  withChannel,
  type DraftWire,
  type Edit,
  type Tool,
} from './editor'
import { blank, examples, type Example } from './examples'
import { terminalAt } from './geometry'
import { fromHash, parseProject, project, saveProject, sizeLimit, start, type Project } from './projects'
import { levelsFor } from './signals'
import type { Channel, Design, Kind, Part, Point, Wire } from './types'
import { useCursor, useSimulation } from './useSimulation'
import { AnalysisSettings } from './ui/Analysis'
import { Button, Icon, Modal, Segments } from './ui/controls'
import { ChannelDialog, Connect, Gallery, Guide, Netlist, Projects, Sharing } from './ui/Dialogs'
import { Inspector } from './ui/Inspector'
import { Library } from './ui/Library'
import { Schematic } from './ui/Schematic'
import { Scope, type ScopeSize } from './ui/Scope'

const Board = lazy(() => import('./board/Board'))
type View = 'schematic' | 'board'
type Dialog =
  | 'examples'
  | 'analysis'
  | 'netlist'
  | 'projects'
  | 'guide'
  | 'share'
  | { channel: number }
  | { from: string; wire?: Wire }
  | null
type Drawer = 'library' | 'inspector' | null
const mobile = () => matchMedia('(max-width: 1039px)').matches
const readable = (e: unknown) => (e instanceof Error ? e.message : 'Could not complete that change.')
const blankExample = () => blank('Untitled circuit')
function fromExample(hash: string): Project | undefined {
  if (!hash.startsWith('#example=')) return
  const e = examples.find((ex) => encodeURIComponent(ex.design.name) === hash.slice(9))
  if (e) return project(e.design, e.design.name)
}
function initialState() {
  const record = fromExample(location.hash)
  return record ? { record, shared: false, message: '' } : start()
}
function clearFragment() {
  if (location.hash.startsWith('#c=') || location.hash.startsWith('#example=')) {
    history.replaceState(null, '', location.pathname + location.search)
  }
}

function App() {
  const [initial] = useState(initialState)
  const [record, setRecord] = useState(initial.record)
  const [historyStack, dispatch] = useReducer(reduce, initial.record.design, timeline)
  const { current: d, past, future } = historyStack
  const [saved, saveStatus] = useState(true)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<View>('schematic')
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [dialog, show] = useState<Dialog>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [draft, setDraft] = useState<DraftWire | null>(null)
  const [placing, setPlacing] = useState<Part | null>(null)
  const [labels, toggleLabels] = useState(true)
  const [searchKey, search] = useState(0)
  const [camera, focusCamera] = useState<{ id?: string; key: number }>({ key: 0 })
  const [zoomKey, setZoom] = useState(0)
  const [scopeSize, setScope] = useState<ScopeSize>('normal')
  const [toast, notify] = useState<{ message: string } | null>(
    initial.message ? { message: initial.message } : null,
  )
  const file = useRef<HTMLInputElement>(null)
  const p = d.parts.find((p) => p.id === selected)
  const example = examples.find((e) => e.design.name === record.example)
  const { result, error, busy, netlist, rerun } = useSimulation(d)
  const cursor = useCursor(result)
  const { index, seek, running, setRunning } = cursor
  const levels = useMemo(() => levelsFor(d, result, index), [d, result, index])
  const message = (s: string) => notify({ message: s })
  const close = () => show(null)
  const menu = (next: Dialog) => {
    setDrawer(null)
    show(next)
  }
  const focus = (id?: string) => focusCamera((a) => ({ id, key: a.key + 1 }))

  useEffect(() => {
    document.title = d.name + ' · Astra Circuits'
    try {
      saveProject({ ...record, design: d, updated: Date.now() })
      saveStatus(true)
      clearFragment()
    } catch {
      saveStatus(false)
    }
  }, [record, d])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(null), 4600)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const mq = matchMedia('(max-width: 1039px)')
    const resize = () => {
      if (!mq.matches) setDrawer(null)
    }
    mq.addEventListener('change', resize)
    return () => mq.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    if (error || d.analysis.mode === 'op') setRunning(false)
  }, [error, d.analysis.mode, setRunning])
  const edit: Edit = (design, group) => {
    dispatch({ type: 'commit', design, group, time: performance.now() })
  }
  const changeTool = (next: Tool = 'select') => {
    setTool(next)
    setDraft(null)
    setPlacing(null)
    if (next !== 'select') setSelected(null)
    setDrawer(null)
  }
  const select = (id: string | null, inspect = false) => {
    setSelected(id)
    if (inspect && id && mobile()) setDrawer('inspector')
    if (!id && drawer === 'inspector') setDrawer(null)
  }
  const changeView = (v: View) => {
    changeTool()
    setView(v)
    if (v === 'board') focus()
  }
  const openParts = (searchNow = false) => {
    if (view === 'board') changeView('schematic')
    if (mobile()) setDrawer('library')
    if (searchNow) search((k) => k + 1)
  }
  const open = (next: Project) => {
    if (!saved && record.design !== d) {
      message('Browser storage is unavailable. Export this project before switching.')
      return
    }
    changeView('schematic')
    setSelected(null)
    seek(0.137)
    setScope('normal')
    close()
    focus()
    setRecord(next)
    dispatch({ type: 'open', design: next.design })
  }
  const create = () => open(project(blankExample()))
  const chooseExample = (e: Example) => open(project(e.design, e.design.name))
  const reset = () => {
    if (!example) return
    edit({ ...example.design, name: d.name })
    seek(0.137)
    changeTool()
    setSelected(null)
    focus()
    message('Example reset. Undo restores your edits.')
  }
  useEffect(() => {
    function hashChange() {
      try {
        const shared = fromHash(location.hash)
        const incoming = shared ? project(shared) : fromExample(location.hash)
        if (incoming) open(incoming)
      } catch (e) {
        message(readable(e))
      }
    }
    window.addEventListener('hashchange', hashChange)
    return () => window.removeEventListener('hashchange', hashChange)
  })
  const undo = (redo = false) => {
    if ((redo ? future : past).length) {
      changeTool()
      setSelected(null)
      dispatch({ type: redo ? 'redo' : 'undo' })
    }
  }
  const choose = (kind: Kind) => {
    changeView('schematic')
    setSelected(null)
    setPlacing(makePart(kind, nextId(kind, d.parts), 0, 0))
    notify(null)
  }
  function place(part: Part, at: Point) {
    try {
      const id = nextId(part.kind, d.parts)
      edit(addPart(d, { ...part, ...at, id }))
      changeTool()
      select(id)
    } catch (e) {
      message(readable(e))
    }
  }
  const erase = (id: string) => {
    edit(remove(d, id))
    setPlacing(null)
    setDraft(null)
    if (selected === id) {
      setSelected(null)
      setDrawer(null)
    }
  }
  function rotate() {
    if (placing) {
      setPlacing(rotated(placing))
      return
    }
    if (p) {
      edit(movePart(d, rotated(p)))
    }
  }
  function clone() {
    if (!p) return
    try {
      const copy = duplicate(d, p)
      edit(addPart(d, copy))
      select(copy.id)
      setDrawer(null)
      changeTool()
      message('Copied ' + p.id + ' as ' + copy.id + '. Drag it into place.')
    } catch (e) {
      message(readable(e))
    }
  }
  const quick = (part: Part) => {
    if (part.kind === 'switch' || part.kind === 'spdt') {
      const key = part.kind === 'switch' ? 'closed' : 'position'
      edit(replacePart(d, { ...part, values: { ...part.values, [key]: 1 - part.values[key] } }))
      setDrawer(null)
    }
  }
  const expandedScope = () => {
    if (scopeSize === 'closed') setScope('normal')
  }
  const measure = (ch: Channel) => {
    const existing = d.channels.findIndex((c) => channelKey(c) === channelKey(ch))
    expandedScope()
    if (existing >= 0) {
      menu({ channel: existing })
      return
    }
    if (d.channels.length >= maxChannels) {
      message('Four channels are active. Select a signal name to replace or remove it.')
      return
    }
    edit(withChannel(d, ch))
    changeTool()
    message('Added a scope channel.')
  }
  function finish(base: Design, ref: string, vertical = false) {
    if (!draft) {
      setDraft({ from: ref, via: [] })
      select(null)
      return
    }
    if (draft.from === ref) {
      setDraft(null)
      return
    }
    const via = extendRoute(base, draft, terminalAt(base, ref), vertical).slice(1, -1)
    const next = addWire(base, draft.from, ref, via)
    edit(next)
    setDraft(null)
    setSelected(null)
  }
  const pin = (ref: string, vertical = false) => {
    if (tool === 'probe') {
      measure({ positive: ref })
      return
    }
    try {
      finish(d, ref, vertical)
    } catch (e) {
      message(readable(e))
      setDraft(null)
    }
  }
  const wire = (w: Wire, at: Point, vertical = false) => {
    if (tool === 'probe') {
      measure({ positive: w.from })
      return
    }
    if (tool === 'wire' || draft) {
      try {
        const { design, ref } = splitWire(d, w, at)
        if (!draft && design !== d) edit(design)
        finish(design, ref, vertical)
      } catch (e) {
        message(readable(e))
        setDraft(null)
      }
      return
    }
    select(w.id, true)
  }
  const focusError = () => {
    const part = d.parts.find((part) => error?.match(new RegExp('\\b' + part.id + '\\b')))
    if (!d.parts.length || error?.startsWith('Add a ')) {
      openParts(true)
      message(
        error?.startsWith('Add a Ground')
          ? 'Search for Ground, then place it on the grid.'
          : 'Choose a part to start building.',
      )
    } else {
      if (part) focus(part.id)
      select(part?.id ?? null)
      if (mobile()) setDrawer('inspector')
      else if (!part) menu('analysis')
    }
  }
  function run() {
    expandedScope()
    if (!d.parts.length) {
      openParts(true)
      return
    }
    if (error) {
      if (netlist) rerun()
      else focusError()
      return
    }
    if (d.analysis.mode === 'op') {
      rerun()
      return
    }
    if (!d.channels.length) {
      menu({ channel: 0 })
      return
    }
    setRunning(!running)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (dialog || (e.target as Element)?.closest('input,select,textarea,[contenteditable],dialog')) return
      const cmd = e.metaKey || e.ctrlKey,
        k = e.key.toLowerCase()
      if (cmd) {
        if (k === 'z' || k === 'y') {
          e.preventDefault()
          undo(e.shiftKey || k === 'y')
        }
        if (k === 's') {
          e.preventDefault()
          menu('projects')
        }
        return
      }
      if (e.altKey) return
      if (k === 'escape') {
        e.preventDefault()
        if (drawer) setDrawer(null)
        else {
          changeTool()
          select(null)
          notify(null)
        }
        return
      }
      if (drawer) return
      if (k === '/') {
        e.preventDefault()
        openParts(true)
      }
      if (k === '?') menu('guide')
      if (k === ' ' && !(e.target as Element)?.closest('button,a')) {
        e.preventDefault()
        run()
      }
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault()
        if (draft) setDraft(draft.via.length ? { ...draft, via: draft.via.slice(0, -1) } : null)
        else if (placing) changeTool()
        else if (selected) erase(selected)
        return
      }
      if (k === 'r') rotate()
      if (k === 'd') clone()
      if (view === 'schematic') {
        const tools: Record<string, Tool> = { v: 'select', h: 'pan', w: 'wire', p: 'probe', e: 'erase' }
        if (Object.hasOwn(tools, k)) changeTool(tools[k])
        if (p && k.startsWith('arrow') && !(e.target as Element)?.closest('[role=slider]')) {
          e.preventDefault()
          const step = e.shiftKey ? 5 : 1
          const x = p.x + (k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0)
          const y = p.y + (k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0)
          if (Math.abs(x) < 4900 && Math.abs(y) < 4900) edit(movePart(d, { ...p, x, y }), p.id + 'move')
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const toggleDrawer = (which: Drawer) => setDrawer(drawer === which ? null : which)
  const simulationStatus = busy ? 'Solving' : running ? 'Pause' : 'Run'
  const controls = (
    <Segments<View>
      name="Circuit view"
      value={view}
      onChange={changeView}
      options={[
        {
          value: 'schematic',
          label: (
            <>
              <Component />
              Schematic
            </>
          ),
        },
        {
          value: 'board',
          label: (
            <>
              <Cuboid />
              3D board
            </>
          ),
        },
      ]}
    />
  )
  const addChannel = (channel: number) => {
    menu({ channel })
    expandedScope()
  }
  const analysis = () => menu('analysis')
  const net = () => menu('netlist')
  const help = () => menu('guide')
  const gallery = () => menu('examples')
  const guiFailed = () => {
    changeView('schematic')
    message('3D needs WebGL 2. You can still edit and simulate the schematic.')
  }
  return (
    <div className="app">
      <header className="main-head">
        <div className="brand-block">
          <button className="wordmark" onClick={() => menu('projects')} title="My circuits">
            <img src="/astra.svg" alt="" />
            <b>
              Astra <span>Circuits</span>
            </b>
          </button>
          <i className="head-divider" />
          <button className="project-name" onClick={() => menu('projects')} title="Project menu">
            <span>{d.name}</span>
            <ChevronDown />
          </button>
          <span
            className={'save-state' + (!saved ? ' failed' : '')}
            title={saved ? 'Saved on this device' : 'Autosave unavailable. Export your project.'}
          >
            {saved ? <Check /> : <CircleAlert />}
            {saved ? 'Saved' : 'Unsaved'}
          </span>
          <div className="history">
            <Icon title="Undo" onClick={() => undo()} disabled={!past.length}>
              <Undo2 />
            </Icon>
            <Icon title="Redo" onClick={() => undo(true)} disabled={!future.length}>
              <Redo2 />
            </Icon>
          </div>
        </div>
        <div className="view-switch">{controls}</div>
        <div className="main-actions">
          <Icon title="How to build" className="help-action" onClick={help}>
            <CircleHelp />
          </Icon>
          <Button onClick={gallery} className="examples-action">
            <BookOpen /> Examples
          </Button>
          <Button title="Share circuit" className="bordered share-action" onClick={() => menu('share')}>
            <Share2 />
            <span>Share</span>
          </Button>
          <Button
            className={'primary run' + (running ? ' playing' : '')}
            disabled={busy}
            onClick={run}
            title={
              busy
                ? 'Solving'
                : running
                  ? 'Pause playback'
                  : d.analysis.mode === 'op'
                    ? 'Run DC analysis'
                    : 'Run simulation'
            }
          >
            {busy ? (
              <LoaderCircle className="spinning" />
            ) : running ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
            <span>{simulationStatus}</span>
          </Button>
        </div>
      </header>
      <div className="mobile-tools">
        <Button title="Parts" aria-pressed={drawer === 'library'} onClick={() => toggleDrawer('library')}>
          <Box />
          <span>Parts</span>
        </Button>
        <div className="compact-view">{controls}</div>
        <div className="toolrow">
          <Icon title="Examples" onClick={gallery}>
            <BookOpen />
          </Icon>
          <Button
            title="Inspector"
            aria-pressed={drawer === 'inspector'}
            onClick={() => toggleDrawer('inspector')}
          >
            <PanelRight />
            <span>Inspector</span>
          </Button>
        </div>
      </div>
      <main className="workspace">
        {drawer && (
          <button className="drawer-shade" onClick={() => setDrawer(null)} aria-label="Close panel" />
        )}
        <aside
          className={'sidebar left-col' + (drawer === 'library' ? ' shown' : '')}
          aria-label="Parts library"
        >
          <Library
            choose={choose}
            current={placing?.kind}
            close={() => setDrawer(null)}
            help={help}
            focusKey={searchKey}
          />
        </aside>
        <section className={'workspace-center size-' + scopeSize} aria-label="Workbench">
          <div className={'viewport ' + view}>
            {view === 'schematic' ? (
              <Schematic
                key={record.id}
                design={d}
                edit={edit}
                selected={selected}
                select={select}
                tool={tool}
                changeTool={changeTool}
                draft={draft}
                setDraft={setDraft}
                placing={placing}
                setPlacing={setPlacing}
                place={place}
                pin={pin}
                wire={wire}
                erase={erase}
                quick={quick}
                levels={levels}
                message={message}
                openParts={() => openParts(true)}
                openExamples={gallery}
                focus={camera}
                labels={labels}
              />
            ) : d.parts.length ? (
              <Suspense
                fallback={
                  <div className="loading-board">
                    <LoaderCircle className="spinning" />
                    Building the board…
                  </div>
                }
              >
                <Board
                  circuit={d}
                  selected={selected}
                  onSelect={(id) => select(id, !!id)}
                  levels={levels}
                  labels={labels}
                  resetKey={camera.key}
                  zoomKey={zoomKey}
                  onFallback={guiFailed}
                />
              </Suspense>
            ) : (
              <div className="empty-board">
                <h2>Your board is empty</h2>
                <Button className="primary" onClick={() => openParts(true)}>
                  <ArrowLeft />
                  Add parts in the schematic
                </Button>
              </div>
            )}
            {view === 'board' && !!d.parts.length && (
              <div className="floatbar zoom-tools">
                <Icon title="Zoom out" onClick={() => setZoom((k) => k - 1)}>
                  <Minus />
                </Icon>
                <Icon title="Zoom in" onClick={() => setZoom((k) => k + 1)}>
                  <Plus />
                </Icon>
                <i />
                <Icon title="Fit board" onClick={() => focus()}>
                  <Focus />
                </Icon>
              </div>
            )}
            {!draft && !placing && tool === 'select' && (
              <div className="floatbar label-tools">
                <Icon
                  title={labels ? 'Hide labels' : 'Show labels'}
                  aria-pressed={labels}
                  onClick={() => toggleLabels(!labels)}
                >
                  <Tags />
                </Icon>
                <Icon title="Simulation settings" onClick={analysis}>
                  <SlidersHorizontal />
                </Icon>
                <Icon title="Help and shortcuts" onClick={help} className="mobile-help">
                  <CircleHelp />
                </Icon>
              </div>
            )}
            {view === 'board' && <div className="orbit-hint">Drag to orbit · Shift to pan</div>}
            {p && !drawer && (
              <button className="selected-part" onClick={() => setDrawer('inspector')}>
                {p.id} · {catalog[p.kind].title}
                <Menu size={14} />
              </button>
            )}
          </div>
          <Scope
            design={d}
            result={result}
            error={error}
            index={index}
            seek={seek}
            size={scopeSize}
            setSize={setScope}
            add={addChannel}
            settings={analysis}
            retry={rerun}
            focusError={focusError}
          />
        </section>
        <aside
          className={'sidebar right-col' + (drawer === 'inspector' ? ' shown' : '')}
          aria-label="Inspector"
        >
          <Inspector
            design={d}
            edit={edit}
            selected={selected}
            select={select}
            result={result}
            index={index}
            error={error}
            example={example}
            reset={reset}
            measure={measure}
            connect={(from, wire) => menu({ from, wire })}
            close={() => setDrawer(null)}
            focus={(id) => {
              if (view === 'board') changeView('schematic')
              focus(id)
              setDrawer(null)
            }}
            remove={erase}
            rotate={rotate}
            clone={clone}
            netlist={net}
            analysis={analysis}
            help={help}
          />
        </aside>
      </main>
      <input
        hidden
        type="file"
        ref={file}
        accept=".json,application/json"
        aria-label="Import circuit file"
        onChange={async (event) => {
          const f = event.target.files?.[0]
          event.target.value = ''
          if (!f) return
          try {
            if (f.size > sizeLimit) throw Error('Choose a circuit JSON file under 1 MB.')
            const design = parseProject(await f.text())
            open(project(design))
            message('Imported ' + design.name + '.')
          } catch (e) {
            close()
            message(readable(e))
          }
        }}
      />
      {dialog === 'projects' && (
        <Projects
          current={{ ...record, design: d }}
          close={close}
          create={create}
          open={open}
          saved={saved}
          load={() => file.current?.click()}
          rename={(name) => edit({ ...d, name })}
          copy={() => open(project({ ...d, name: d.name.slice(0, 73) + ' copy' }, record.example))}
        />
      )}
      {dialog === 'examples' && <Gallery close={close} choose={chooseExample} create={create} />}
      {dialog === 'netlist' && <Netlist netlist={netlist} error={error} design={d} close={close} />}
      {dialog === 'analysis' && (
        <Modal title="Simulation settings" close={close}>
          <AnalysisSettings
            value={d.analysis}
            change={(analysis) => edit({ ...d, analysis })}
            netlist={net}
          />
          {error && <div className="issue">{error}</div>}
          {result?.warnings.map((w, i) => (
            <div className="issue note" key={i}>
              {w.message}
            </div>
          ))}
          <div className="dialog-actions">
            <Button className="primary" onClick={close}>
              Done
            </Button>
          </div>
        </Modal>
      )}
      {dialog === 'guide' && <Guide close={close} examples={gallery} />}
      {dialog === 'share' && <Sharing design={d} close={close} />}
      {dialog &&
        typeof dialog === 'object' &&
        ('channel' in dialog ? (
          <ChannelDialog
            design={d}
            index={dialog.channel}
            close={close}
            save={(c) => {
              edit(withChannel(d, c, dialog.channel))
              close()
            }}
            remove={() => {
              edit({ ...d, channels: d.channels.filter((_, i) => i !== dialog.channel) })
              close()
            }}
          />
        ) : (
          <Connect
            design={d}
            from={dialog.from}
            wire={dialog.wire}
            close={close}
            submit={(from, to) => {
              const base = dialog.wire ? remove(d, dialog.wire.id) : d
              const changed = addWire(base, from, to, [], dialog.wire?.color)
              edit(changed)
              changeTool()
              select(changed.wires.at(-1)!.id)
              close()
            }}
          />
        ))}
      {toast && (
        <div className="toast" role="status">
          {toast.message}
          <Icon title="Dismiss" onClick={() => notify(null)}>
            <X />
          </Icon>
        </div>
      )}
    </div>
  )
}
export default App
