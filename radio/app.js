import { Viewer } from './model.js'
import { simulate, nominalKHz, formatPower, cases } from './receiver.js'
import { AudioMonitor, programFor, lookup, noteAt } from './audio.js'
import { recoveredFigure, responseFigure, bindFigure } from './figures.js'
import reference from './data/measurements.json'
import { openReport, notesHTML, measurementHTML } from './report.js'
const el = (id) => document.getElementById(id)
const icon = (id, name) =>
  el(id)
    .querySelector('use')
    .setAttribute('href', '#' + name)
const text = (id, t) => {
  if (el(id).textContent !== String(t)) el(id).textContent = t
}
const pressed = (e, t) => e.setAttribute('aria-pressed', String(t))
const digits = (n, p = 0) => n.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p })
const meterV = (v, unit = '') =>
  v < 1e-6
    ? '<1 µV' + unit
    : v < 0.001
      ? digits(v * 1e6, 1) + ' µV' + unit
      : digits(v * 1000, v > 0.1 ? 0 : 2) + ' mV' + unit
const lowMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const audio = new AudioMonitor()
let settings = { ...cases.tuned },
  sourceKind = '1000',
  program = null,
  playing = false,
  viewer = null,
  selected = null
let showing3d = true,
  labels = true,
  animFrame = 0,
  applyFrame = 0,
  tour = 0,
  timer = 0,
  action = 0
const parts = {
  antenna: [
    'Antenna',
    'C15',
    'A simulated AM generator drives the antenna node through 15 kΩ. The signal level of an actual antenna depends on its surroundings.',
  ],
  battery: [
    'Battery',
    '9 V',
    'The battery powers the amplifier. A click when power is connected cannot tell you whether the radio is receiving a signal.',
  ],
  coil: [
    'Tuning coil',
    '100 µH',
    'The coil and the small capacitor select a frequency together. More capacitance lowers this frequency. The marking 101 represents 100 µH.',
  ],
  trim: [
    'Trimmer',
    '2.5–60 pF',
    'Moving the Trimmer control turns this screw. The small tuning capacitor and coil share both electrical nodes. The tuning range here is 2.5–60 picofarads.',
  ],
  extra: [
    'Parallel capacitor',
    '220 pF',
    'This is the one added tuning part, marked 221. Its capacitance adds to the trimmer, bringing 1,000 kHz into range.',
  ],
  detector: [
    'Diode & resistor',
    '1N4148 · 10 kΩ',
    'The diode conducts more in one direction. The signal across the resistor contains the recovered message plus radio-frequency ripple. The monitor displays the audio band separately.',
  ],
  leads: [
    'Signal and ground',
    'C21 to C26',
    'The yellow wire carries the detector output to pin 3. Separate dark wires connect pins 2 and 4 to the common return.',
  ],
  chip: [
    'Audio amplifier',
    'LM386',
    'The bare chip uses the 9 V battery to supply speaker power. Pins 1 and 8 are open for a nominal voltage gain of 20. The model uses a 300 kHz bandwidth.',
  ],
  output: [
    'Output capacitor',
    '150 µF · 63 V',
    'This large electrolytic blocks the amplifier’s DC bias. Its positive terminal faces pin 5. Its value is one million times 150 pF.',
  ],
  speaker: [
    'Speaker',
    '8 Ω · 0.5 W',
    'The two pads need reliable leads. The model calculates current through a voice coil. Motion is slowed and exaggerated. Actual loudness depends on the real speaker.',
  ],
  board: [
    'Breadboard',
    '63 rows',
    'In each numbered row, A–E are one connection and F–J another. The center gap keeps the two banks separate. You can select any part from the menu.',
  ],
}
const partPick = el('partpick')
for (const key in parts) partPick.add(new Option(parts[key][0], key))
function selectPart(k, focus = true) {
  if (k === 'extra' && !settings.extra) k = null
  if (k === 'board' && selected) k = null
  selected = k || null
  partPick.value = selected || ''
  el('inspect').hidden = !selected
  if (selected) {
    const [n, v, t] = parts[k]
    text('inspectName', n)
    text('inspectValue', v)
    text('inspectText', t)
  }
  if (focus) viewer?.focus(selected)
  if (viewer) locate(viewer)
}
const tags = [
  { key: 'antenna', pos: 0, text: 'Antenna', x: 0.228 },
  { key: 'output', pos: 0, text: '150 µF output', x: 0.55 },
  { key: 'speaker', pos: 0, text: '8 Ω speaker', x: 0.788 },
  { key: 'coil', pos: 1, text: '100 µH coil', x: 0.335 },
  { key: 'chip', pos: 1, text: 'LM386', x: 0.556 },
]
for (let t of tags) {
  const b = document.createElement('button')
  b.textContent = t.text
  b.setAttribute('aria-label', 'Inspect ' + t.text)
  b.onclick = () => {
    leaveTour()
    selectPart(t.key)
  }
  el('parts').appendChild(b)
  t.b = b
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path'),
    spot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  spot.setAttribute('r', '3.35')
  el('leaders').append(line, spot)
  t.line = line
  t.spot = spot
}
function locate(v) {
  text('zoom', v.zoom.toFixed(1) + '×')
  const w = v.width,
    h = v.height
  let show = labels && !selected && v.zoom <= 1.23 && v.width > 289 && showing3d
  el('parts').hidden = !show
  el('leaders').style.display = show ? 'block' : 'none'
  if (!show) return
  const defs = tags.map((t) => {
    const [ax, ay] = v.pos(t.key)
    const pos = Math.cos(v.yaw + 0.32) > 0.78 ? t.pos : ay / h < 0.55 ? 0 : 1
    const fx = Math.cos(v.yaw + 0.32) > 0.87 && v.zoom <= 1.02 ? t.x * w : ax
    return { ...t, ax, ay, pos, fx }
  })
  for (const side of [0, 1]) {
    const paths = defs.filter((d) => d.pos === side).sort((a, b) => a.fx - b.fx)
    const limit = w < 485 ? 2 : w < 630 ? 3 : 5
    let placed = 0,
      count = 0
    for (const p of paths) {
      const { ax, ay, b, line, spot, key } = p
      let allowed =
        !(side === 1 && tour) &&
        count < limit &&
        ax > 9 &&
        ax < w - 9 &&
        ay > 3 &&
        ay < h - 4 &&
        !(w < 493 && key === 'antenna')
      b.hidden = !allowed
      line.style.display = spot.style.display = allowed ? 'block' : 'none'
      if (!allowed) continue
      let minB = side === 0 ? (w < 480 ? 29 : 47) : w < 480 ? 24 : 36
      let bx = Math.max(12 + b.offsetWidth / 2, Math.min(w - b.offsetWidth / 2 - 12, p.fx))
      bx = Math.max(bx, placed + b.offsetWidth / 2 + 6)
      if (bx + b.offsetWidth / 2 > w - 6) {
        b.hidden = true
        line.style.display = spot.style.display = 'none'
        continue
      }
      let by =
        side === 0
          ? Math.max(minB, Math.min(h * 0.19, ay - 35))
          : Math.min(h - minB, Math.max(h * 0.84, ay + 35))
      if ((side === 0 && ay < by + 14) || (side === 1 && ay > by - 13)) {
        b.hidden = true
        line.style.display = spot.style.display = 'none'
        continue
      }
      b.style.left = bx + 'px'
      b.style.top = by + 'px'
      const yb = by + (side ? -10 : 10),
        yn = yb + (ay - yb) * 0.4
      line.setAttribute('d', 'M ' + ax + ' ' + ay + ' L ' + bx + ' ' + yn + ' V ' + yb)
      spot.setAttribute('cx', ax)
      spot.setAttribute('cy', ay)
      placed = bx + b.offsetWidth / 2
      count++
    }
  }
}
const stage = el('stage'),
  vp = el('viewport')
function resize() {
  if (viewer && showing3d) viewer.size(vp.clientWidth, vp.clientHeight)
  if (program) {
    dial(program.base.f0)
    updateScope()
  }
}
function showView(is3) {
  showing3d = !!(is3 && viewer)
  stage.classList.toggle('sch', !showing3d)
  vp.hidden = !showing3d
  el('circuit').hidden = showing3d
  pressed(el('view3'), showing3d)
  pressed(el('viewSch'), !showing3d)
  if (!showing3d) selectPart(null, !!selected)
  if (showing3d) {
    resize()
    viewer.setParts(settings.trim, settings.extra)
  }
}
try {
  viewer = new Viewer(
    el('model'),
    (key) => {
      leaveTour()
      selectPart(key)
    },
    locate,
  )
} catch (err) {
  console.warn('3D view unavailable', err)
  el('view3').disabled = true
  el('view3').textContent = 'WebGL 2 unavailable'
  showView(false)
}
el('view3').onclick = () => showView(true)
el('viewSch').onclick = () => showView(false)
el('labels').onclick = () => {
  labels = !labels
  pressed(el('labels'), labels)
  locate(viewer)
}
el('topview').onclick = () => {
  leaveTour()
  selectPart(null, false)
  viewer?.overhead()
}
el('home').onclick = () => {
  leaveTour()
  selectPart(null, false)
  viewer?.home()
}
el('out').onclick = () => viewer?.magnify(viewer.zoom / 1.24)
el('in').onclick = () => viewer?.magnify(viewer.zoom * 1.24)
partPick.onchange = () => {
  leaveTour()
  selectPart(partPick.value)
}
el('closePart').onclick = () => selectPart(null)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el('dialog').open) {
    if (tour) {
      stop()
      return
    }
    if (selected) selectPart(null)
    else if (playing) stop()
  }
})
function ctx2(id) {
  const c = el(id),
    w = c.clientWidth,
    h = c.clientHeight,
    d = Math.min(window.devicePixelRatio || 1, 3)
  if (!w || !h) return
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d)
    c.height = Math.round(h * d)
  }
  const g = c.getContext('2d')
  g.setTransform(d, 0, 0, d, 0, 0)
  g.clearRect(0, 0, w, h)
  return { w, h, g }
}
function dial(f) {
  const canvas = ctx2('dial')
  if (!canvas) return
  let { w, h, g } = canvas,
    fc = settings.carrier
  const end = f <= 2475 ? 2500 : f <= 4975 ? 5000 : 11000
  const ticks =
    end === 2500
      ? [500, 1000, 1500, 2000, 2500]
      : end === 5000
        ? [500, 1500, 2500, 3500, 5000]
        : [500, 3000, 6000, 9000, 11000]
  const px = (v) => 12 + ((w - 27) * (v - 500)) / (end - 500),
    baseline = h - 17
  g.fillStyle = '#dfeae9'
  g.fillRect(0, baseline - 0.5, w, 1)
  g.font = '10px Plex,monospace'
  g.textAlign = 'center'
  for (let j = 0; j <= 40; j++) {
    let u = px(500 + ((end - 500) * j) / 40),
      t = j % 5 === 0 ? 14 : 7
    g.fillStyle = j % 5 === 0 ? '#8c9da0' : '#c0cdcf'
    g.fillRect(Math.round(u), baseline - t, 1, t)
  }
  g.fillStyle = '#586b71'
  for (let lab of ticks) {
    if (w < 222 && lab !== ticks[0] && lab !== ticks[2] && lab !== ticks[4]) continue
    g.fillText(lab, Math.max(11, Math.min(w - 16, px(lab))), h - 3)
  }
  let lx = px(f),
    a = px(fc)
  g.fillStyle = '#df8935'
  g.beginPath()
  g.moveTo(a - 4, 0)
  g.lineTo(a, 7)
  g.lineTo(a + 4, 0)
  g.closePath()
  g.fill()
  g.fillStyle = '#007e72'
  g.fillRect(lx - 1.25, 6, 2.5, baseline - 4)
  g.beginPath()
  g.arc(lx, baseline, 3.25, 0, 2 * Math.PI)
  g.fill()
  el('dial').setAttribute('aria-label', 'Source ' + fc + ' kHz. Nominal tuning ' + f.toFixed(2) + ' kHz.')
}
function trace(index, arr, scale, cycles, shift, amplitude = 1, envelope = false) {
  const c = ctx2('ch' + index)
  if (!c) return
  const { g, w, h } = c,
    mid = h * 0.5
  const color = ['#ffb566', '#90beff', '#67e7c3'][index]
  g.strokeStyle = '#31474c'
  g.lineWidth = 0.7
  g.beginPath()
  for (let i = 0; i <= 12; i++) {
    let z = Math.round(((w - 1) * i) / 12) + 0.5
    g.moveTo(z, 0)
    g.lineTo(z, h)
  }
  for (let i = 0; i <= 4; i++) {
    let z = Math.round(((h - 1) * i) / 4) + 0.5
    g.moveTo(0, z)
    g.lineTo(w, z)
  }
  g.stroke()
  g.strokeStyle = '#456066'
  g.beginPath()
  g.moveTo(0, mid + 0.5)
  g.lineTo(w, mid + 0.5)
  g.stroke()
  const ordinate = (q) => (envelope ? lookup(arr, q) * scale : lookup(arr, q) * scale * amplitude)
  const y = (x, d) => mid - d * mid * 0.9 * Math.min(1.1, Math.max(-1.1, ordinate((x / w) * cycles + shift)))
  g.beginPath()
  for (let x = 0; x <= w; x++) g.lineTo(x, y(x, 1))
  g.strokeStyle = color
  g.lineJoin = 'round'
  g.lineWidth = 1.7
  g.stroke()
  if (envelope) {
    for (let x = w; x >= 0; x--) g.lineTo(x, y(x, -1))
    g.closePath()
    g.fillStyle = '#ffb56624'
    g.fill()
    g.beginPath()
    for (let x = 0; x <= w; x++) g.lineTo(x, y(x, -1))
    g.strokeStyle = color
    g.lineWidth = 1.45
    g.stroke()
  }
}
function updateScope(t = 0) {
  if (!program) return
  const note = program.chime ? noteAt(t) : null
  const r = note ? program.waves.get(note.hz) : program.base
  const amp = note && playing ? note.amp : 1,
    cycles = r.config.tone * 0.004,
    phase = lowMotion.matches ? 0 : -(t * 0.66)
  let peak = r.tankMax,
    det = r.detectorToneVpk,
    watts = r.toneW
  text('m0', meterV(peak, ' pk'))
  text('m1', meterV(det * amp, ' pk'))
  text('m2', formatPower(watts * amp * amp))
  text(
    'scopeMeta',
    (settings.depth === 0
      ? 'Carrier only'
      : !settings.source
        ? 'Source off'
        : program.chime && playing && amp < 0.001
          ? 'Rest'
          : r.config.tone + ' Hz') + ' · 4 ms',
  )
  trace(0, r.rfEnv, 1 / 0.72, cycles, phase, 1, true)
  trace(1, r.demod, 1 / 0.034, cycles, phase, amp)
  trace(2, r.voice, 1 / 0.53, cycles, phase, amp)
  return Math.min(1, Math.sqrt(watts / 0.0165) * amp)
}
function why(r) {
  const s = r.config,
    matched = Math.round(r.f0) === s.carrier
  let title = matched ? 'On frequency' : 'Off frequency',
    note = '',
    kind = matched ? '' : 'off'
  if (s.source === 0) {
    title = 'Source off'
    kind = 'muted'
    note = 'The source is off. The receiver has no message to recover.'
  } else if (s.depth === 0) {
    title = 'Carrier only'
    kind = 'muted'
    note = 'A steady carrier has no audio message. The radio-frequency signal can still be present.'
  } else if (s.source < 0.1) {
    title = 'Weak input'
    kind = 'off'
    note = 'A 7 mV input leaves almost no audio. Tuning alone cannot fix a weak signal.'
  } else if (s.carrier === 1000 && !s.extra) {
    note = 'Even at 60 pF, this coil tunes above 2 MHz. Select Retuned to hear the 1 MHz signal.'
  } else if (s.carrier === 2055 && s.extra) {
    note = 'The extra capacitor drops the tuning below this signal. Select Lab signal to match it.'
  } else if (s.carrier === 2055 && matched) {
    note =
      'The original parts can recover audio from a 2,055 kHz lab signal, outside the usual AM broadcast band.'
  } else if (matched) {
    note = 'The extra 220 pF brings 1 MHz into range. Compare Original to hear the difference.'
  } else if (r.toneW > 0.0001) {
    note = 'The signal still passes near resonance. Adjust the trimmer and watch the speaker power.'
  } else {
    note =
      s.carrier === 1000
        ? 'Adjust the trimmer toward 33.3 pF to center the circuit on 1,000 kHz.'
        : 'At 2,055 kHz, move the trimmer toward 60 pF for a stronger signal.'
  }
  text('why', note)
  text('lock', title)
  el('lock').className = kind
}
function fillSlide(s) {
  s.style.setProperty('--pct', ((s.valueAsNumber - +s.min) / (s.max - s.min)) * 100 + '%')
}
function updateReadout() {
  const s = settings,
    f = nominalKHz(s.trim, s.extra)
  text('tuned', digits(f, 1))
  dial(f)
  el('trim').value = s.trim
  if (document.activeElement !== el('trimNum')) el('trimNum').value = +s.trim.toFixed(1)
  fillSlide(el('trim'))
  el('extra').checked = s.extra
  el('carrier').value = s.carrier
  el('source').value = s.source
  el('program').value = sourceKind
  for (let b of document.querySelectorAll('[data-mode]')) {
    let c = cases[b.dataset.mode]
    pressed(b, c.carrier === s.carrier && Math.abs(c.trim - s.trim) < 0.001 && c.extra === s.extra)
  }
  partPick.querySelector('[value="extra"]').disabled = !s.extra
  if (!s.extra && selected === 'extra') selectPart(null)
  if (showing3d) viewer?.setParts(s.trim, s.extra)
  text('schSource', s.carrier / 1000 + ' MHz')
  text('schC', +s.trim.toFixed(1) + ' pF')
  for (let id of ['extraDiagram', 'extraGnd', 'schExtra']) el(id).style.display = s.extra ? '' : 'none'
  text(
    'schSummary',
    '100 µH in parallel with ' +
      digits(s.trim + (s.extra ? 220 : 0), 1) +
      ' pF    ·    Nominal resonance ' +
      digits(f, 1) +
      ' kHz',
  )
}

let lastDraw = 0
function animate(ms) {
  if (!playing) return
  if (ms - lastDraw > 32) {
    const t = audio.time(),
      level = updateScope(t)
    if (viewer && showing3d && !lowMotion.matches) viewer.audio(t, level || 0)
    if (tour)
      el('demoProgress').style.transform = 'scaleX(' + Math.min(1, t / sequence[tour - 1].length) + ')'
    lastDraw = ms
  }
  animFrame = requestAnimationFrame(animate)
}
function apply() {
  if (applyFrame) {
    cancelAnimationFrame(applyFrame)
    applyFrame = 0
  }
  try {
    settings.tone = sourceKind === '500' ? 500 : 1000
    settings.depth = sourceKind === 'none' ? 0 : 0.3
    const oldTime = program?.chime && sourceKind === 'chime' && playing && !tour ? audio.time() : 0
    program = programFor(settings, sourceKind === 'chime')
    updateReadout()
    why(program.base)
    updateScope(oldTime)
    if (playing) audio.play(program, oldTime)
    el('audioError').hidden = true
  } catch (e) {
    stop()
    el('audioError').hidden = false
    text('audioError', e.message)
  }
}
function chooseMode(mode, reset = false) {
  let s = cases[mode]
  if (!s) return
  settings = { ...s, source: reset ? s.source : settings.source }
  if (reset) sourceKind = s.depth === 0 ? 'none' : String(s.tone)
  apply()
}
function reflectAudio() {
  icon('listen', playing ? 'pause' : 'play')
  textInside(el('listen'), playing ? 'Pause' : 'Listen')
  icon('tour', tour ? 'stop' : 'play')
  textInside(el('tour'), tour ? 'End demo' : 'Play demo')
  el('demostep').hidden = !tour
  el('tour').setAttribute('aria-pressed', String(!!tour))
  el('listen').setAttribute('aria-pressed', String(playing))
}
function textInside(button, t) {
  button.querySelector('span').textContent = t
}
function leaveTour() {
  if (!tour) return
  clearTimeout(timer)
  tour = 0
  reflectAudio()
  if (viewer) {
    viewer.anim = null
    locate(viewer)
  }
}
function stop() {
  ++action
  leaveTour()
  audio.stop()
  playing = false
  cancelAnimationFrame(animFrame)
  reflectAudio()
  updateScope()
  if (viewer && showing3d) viewer.audio(0, 0)
}
async function start(demo = false) {
  const a = ++action
  try {
    await audio.enable()
    if (a !== action) return
    el('audioError').hidden = true
    playing = true
    if (demo) {
      selectPart(null, false)
      if (viewer) {
        showView(true)
        viewer.home()
      }
      nextStep(0)
    } else audio.play(program)
    reflectAudio()
    cancelAnimationFrame(animFrame)
    animFrame = requestAnimationFrame(animate)
  } catch (e) {
    stop()
    el('audioError').hidden = false
    text('audioError', e.message)
  }
}
const sequence = [
  { key: 'tuned', msg: 'chime', length: 3.76, txt: 'This melody comes from the modeled speaker output.' },
  {
    key: 'original',
    msg: '1000',
    length: 3.5,
    txt: 'A 1 MHz signal barely gets through the original tuning.',
  },
  {
    key: 'tuned',
    msg: '1000',
    length: 3.25,
    txt: 'Add 220 pF and trim to 33.3 pF. The 1 kHz tone comes through.',
  },
  { key: 'tuned', msg: '500', length: 2.55, txt: 'Halve the message frequency. The speaker follows it.' },
  {
    key: 'carrier',
    msg: 'none',
    length: 2.65,
    txt: 'Remove the message. The carrier stays, but the audio disappears.',
  },
  {
    key: 'bench',
    msg: 'chime',
    length: 4.8,
    txt: 'The original parts work with a strong 2,055 kHz lab signal.',
  },
]
function nextStep(i) {
  if (i === sequence.length) {
    stop()
    settings = { ...cases.tuned }
    sourceKind = '1000'
    apply()
    viewer?.home()
    return
  }
  const spec = sequence[i]
  tour = i + 1
  settings = { ...cases[spec.key] }
  sourceKind = spec.msg
  text('demoCount', tour + ' / ' + sequence.length)
  text('demoText', spec.txt)
  el('demoProgress').style.transform = 'scaleX(0)'
  reflectAudio()
  apply()
  const cam = [
    [-0.48, 0.94, 1.005],
    [0.02, 1.22, 1.035],
    [0.23, 0.84, 1.006],
    [-0.16, 0.8, 1.04],
    [-0.28, 1.12, 1.03],
    [-0.34, 0.91, 1.012],
  ][i]
  if (viewer) viewer.easeTo(...cam, viewer.target.clone().set(0, 5, -2.25), spec.length * 920)
  timer = setTimeout(() => {
    if (tour === i + 1) nextStep(i + 1)
  }, spec.length * 1000)
}
el('listen').onclick = () => (playing ? stop() : start(false))
el('tour').onclick = () => {
  if (tour) {
    stop()
    return
  }
  stop()
  start(true)
}
function changeVolume() {
  const field = el('volume')
  audio.volume(field.valueAsNumber / 100)
  field.setAttribute('aria-valuetext', field.value + ' percent')
  text('volumeReadout', field.value + '%')
  fillSlide(field)
}
el('volume').addEventListener('input', changeVolume)
el('volume').addEventListener('change', changeVolume)
changeVolume()
for (let b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    leaveTour()
    chooseMode(b.dataset.mode)
  }
el('extra').onchange = (e) => {
  leaveTour()
  settings.extra = e.target.checked
  apply()
}
el('carrier').onchange = (e) => {
  leaveTour()
  settings.carrier = +e.target.value
  apply()
}
el('source').onchange = (e) => {
  leaveTour()
  settings.source = +e.target.value
  apply()
}
el('program').onchange = (e) => {
  leaveTour()
  sourceKind = e.target.value
  apply()
}
el('trim').oninput = (e) => {
  leaveTour()
  settings.trim = +e.target.value
  updateReadout()
  if (!applyFrame) applyFrame = requestAnimationFrame(apply)
}
el('trim').onchange = () => apply()
function updateNumber() {
  let field = el('trimNum'),
    n = field.valueAsNumber
  if (!Number.isFinite(n) || n < 2.5 || n > 60) {
    field.value = settings.trim
    return
  }
  leaveTour()
  field.value = settings.trim = Math.round(n * 10) / 10
  apply()
}
el('trimNum').onchange = updateNumber
el('trimNum').onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.target.blur()
  }
}
const dialog = el('dialog')
function showDialog(title, content) {
  stop()
  text('dTitle', title)
  el('dContent').innerHTML = content
  dialog.showModal()
  dialog.scrollTop = 0
}
function report() {
  openReport(
    reference,
    showDialog,
    (model) => {
      dialog.close()
      selectPart(null)
      chooseMode(model, true)
    },
    recoveredFigure(),
  )
}
el('results').onclick = report
el('guide').onclick = () => showDialog('Lab notes', notesHTML)
el('guide').setAttribute('aria-label', 'Lab notes')
el('method').onclick = () => {
  showDialog('What the model can show', responseFigure() + measurementHTML)
  bindFigure()
}
el('scopeExpand').onclick = () => showDialog('Signal monitor', measurementHTML)
el('closeD').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target !== dialog) return
  const r = dialog.getBoundingClientRect()
  if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) dialog.close()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) stop()
})
window.addEventListener('pagehide', stop)
apply()
resize()
reflectAudio()
new ResizeObserver(resize).observe(el('stage'))
new ResizeObserver(() => {
  if (program) dial(program.base.f0)
}).observe(el('dial'))
new ResizeObserver(() => updateScope()).observe(el('chan2'))
document.fonts.ready.then(resize)
