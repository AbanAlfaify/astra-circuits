import tuned from './data/traces/tuned.csv?raw'
import half from './data/traces/half.csv?raw'
import carrier from './data/traces/carrier.csv?raw'
import sensitivity from './data/sensitivity.csv?raw'

// Read the reference output, independent of the browser solver.
const rows = (s) =>
  s
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(','))
const n = (x) => Number(x.toFixed(2))
function grid(ticks, w, h) {
  let path = ''
  for (let k = 0; k <= ticks; k++) path += 'M' + n((w * k) / ticks) + ' 0V' + h
  for (let k = 0; k <= 4; k++) path += 'M0 ' + n((h * k) / 4) + 'H' + w
  return (
    '<path d="' +
    path +
    '" stroke="currentColor" stroke-width=".8" vector-effect="non-scaling-stroke" fill="none"/>'
  )
}
function trace(caption, source, color) {
  const data = rows(source).map((a) => +a[3])
  let points = data
    .concat(data[0])
    .map((a, i) => n((i * 400) / data.length) + ',' + n(25 - (25 * a) / 0.41))
    .join(' ')
  return (
    '<div><span>' +
    caption +
    '</span><svg role="img" aria-label="' +
    caption +
    ' input, 4 milliseconds of simulated speaker voltage" viewBox="0 0 400 50" preserveAspectRatio="none">' +
    grid(16, 400, 50) +
    '<polyline points="' +
    points +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>'
  )
}
export function recoveredFigure() {
  return (
    '<figure class="reference-traces"><figcaption>Speaker voltage over 4 ms <small>ngspice · fixed scale</small></figcaption>' +
    trace('1,000 Hz', tuned, '#6de4c3') +
    trace('500 Hz', half, '#90beff') +
    trace('Carrier only', carrier, '#ffbd7d') +
    '</figure>'
  )
}
const run = rows(sensitivity).map(([id, trim, stray, source, step, kHz, W]) => ({
  id,
  trim: +trim,
  stray: +stray,
  source: +source,
  kHz: +kHz,
  mW: 1000 * W,
}))
const sweep = run.filter((d) => d.id === 'sweep'),
  points = ['baseline', 'added_20pF', 'adjusted'].map((id) => run.find((d) => d.id === id))
const share = (d) => 220 + d.trim + d.stray
const cx = (d) => n(10 * (share(d) - 220)),
  cy = (d) => n(180 - 20 * d.mW)
export function responseFigure() {
  const path = sweep.map((d) => cx(d) + ',' + cy(d)).join(' ')
  return (
    '<h3>What if the wiring adds capacitance?</h3>' +
    '<p>Try a hypothetical 20 pF across the tuner. The wiring on a real breadboard can shift its tuning. The actual value on this board is unknown.</p>' +
    '<figure class="response"><div class="modebar" aria-label="Tuning example"><button data-example="0">Nominal</button><button data-example="1">+20 pF stray</button><button data-example="2">Readjusted</button></div>' +
    '<div class="response-head"><span>1 kHz tone power</span><output id="responseW"></output></div>' +
    '<div class="graph"><span class="tickY">9 mW</span><span class="tickY">0</span>' +
    '<svg role="img" aria-label="Calculated speaker power versus total tuning capacitance. Maximum sampled output near 252 pF at 1 MHz." viewBox="0 0 600 180" preserveAspectRatio="none">' +
    grid(6, 600, 180) +
    '<polygon points="25,180 ' +
    path +
    ' 600,180" fill="#00857115" />' +
    '<polyline points="' +
    path +
    '" fill="none" vector-effect="non-scaling-stroke" stroke="#00786d" stroke-linejoin="round" stroke-width="2.6"/></svg>' +
    '<i id="cursorY"></i><i id="cursorDot"></i>' +
    '<div class="ticks"><span>220</span><span>240</span><span>260</span><span>280 pF</span></div></div>' +
    '<figcaption aria-live="polite" id="exampleText"></figcaption></figure>' +
    '<p class="small">The line connects 28 ngspice runs at 1 MHz with the same 700 mV source. The horizontal axis shows the sum of the fixed capacitor, trimmer and any assumed wiring capacitance. These runs use a 4 ns step limit and an 8 ms measurement window, so the last digit can differ from Bench tests. These controls leave your receiver settings unchanged.</p>'
  )
}
export function bindFigure() {
  const $ = (s) => document.getElementById(s)
  const btns = [...document.querySelectorAll('[data-example]')]
  function update(index) {
    const p = points[index]
    btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === index)))
    $('responseW').textContent = p.mW.toFixed(p.mW < 1 ? 3 : 2) + ' mW'
    for (let id of ['cursorY', 'cursorDot']) {
      const e = $(id)
      e.style.left = cx(p) / 6 + '%'
      e.style.top = cy(p) / 1.8 + '%'
    }
    $('exampleText').innerHTML =
      '<b>' +
      share(p).toFixed(1) +
      ' pF total</b> · ' +
      p.kHz.toLocaleString('en-US', { maximumFractionDigits: 1 }) +
      ' kHz<br>' +
      [
        'The 220 pF part and 33.3 pF trimmer put the receiver on target.',
        'Leave the trimmer at 33.3 pF. The extra 20 pF shifts the resonance below the signal.',
        'Keep the extra 20 pF. Reducing the trimmer to 13.3 pF restores the original total.',
      ][index]
  }
  btns.forEach((b, k) => (b.onclick = () => update(k)))
  update(0)
}
