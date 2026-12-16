import { cases, simulate, formatPower } from './receiver.js'
export const notesHTML =
  '<p class="lead"><strong>Goal</strong> &nbsp; Play a simple AM receiver through an 8 Ω speaker. There are two things to prove. The receiver must recover the message, and the amplifier must deliver enough power to the speaker.</p>' +
  '<h3>Try the three setups</h3><ol>' +
  '<li><strong>Original.</strong> A 100 µH coil and 60 pF trimmer resonate near 2,055 kHz. A 1,000 kHz signal barely gets through.</li>' +
  '<li><strong>Retuned.</strong> Keep the 1,000 kHz source. Add 220 pF in parallel and set the trimmer to 33.3 pF. The total is 253.3 pF. The only added tuning part is the orange disc marked 221.</li>' +
  '<li><strong>Lab signal.</strong> Remove that disc and put the trimmer back at 60 pF. A simulated 2,055 kHz source now matches those original parts. This is a generator test outside the usual medium-wave broadcast band.</li></ol>' +
  '<p>Try <b>No modulation</b> or <b>7 mV peak</b> while tuned. A carrier can be present without usable audio. A weak signal can also produce very little output even when the tuning is right.</p>' +
  '<h3>Why those parts?</h3><p>The frequency is set by <code>f₀ = 1 / (2π√LC)</code>. For 100 µH at 1 MHz, the ideal total is 253.303 pF. This model uses a 2.5–60 pF trimmer. Lead lengths, component tolerances, antenna loading and stray capacitance shift a physical receiver’s peak.</p>' +
  '<p>The <b>150 µF, 63 V</b> electrolytic blocks DC on the speaker output. It is a million times the capacitance of 150 pF. With 100 µH, a 150 pF capacitor would tune near 1,300 kHz. The same ideal calculation with 150 µF gives only 1.3 kHz.</p>' +
  '<div class="note"><b>Explore this circuit.</b> The <a href="/#example=AM%20radio">editable version</a> lets you change each electrical component and inspect its ngspice result. Here you can compare the complete receiver with the original tuning and a test generator.</div>' +
  '<h3>Using the model</h3><p>Drag to rotate. Scroll or pinch to zoom. Shift-drag to pan. Use the board icon for an overhead view and the target icon to refit. Select a part to see its role. The board also accepts the arrow keys, +, − and Home.</p>' +
  '<h3>Technical references</h3><p class="small"><a href="https://www.ti.com/lit/ds/symlink/lm386.pdf" target="_blank" rel="noopener noreferrer">TI LM386 datasheet</a> · <a href="https://course.ece.cmu.edu/~ee321/spring00/lab3.pdf" target="_blank" rel="noopener noreferrer">Carnegie Mellon AM radio lab</a> · <a href="https://wiki.analog.com/university/courses/alm1k/circuits1/alm-cir-envelope-detector" target="_blank" rel="noopener noreferrer">Analog Devices AM detector</a> · <a href="https://github.com/PySpice-org/PySpice/blob/master/examples/libraries/diode/switching/1N4148.lib" target="_blank" rel="noopener noreferrer">1N4148 model data</a> · <a href="https://courses.grainger.illinois.edu/ece110/fa2023/content/labs/Experiments/Skill_Debug.pdf" target="_blank" rel="noopener noreferrer">Illinois circuit debugging guide</a></p>'
export const measurementHTML =
  '<p class="lead">The browser solves a circuit driven by a synthetic AM signal. No broadcast, microphone, real battery or prerecorded reception is involved.</p>' +
  '<h3>Read the traces</h3><ul>' +
  '<li><strong>RF envelope</strong> shows the positive peak of each radio-frequency cycle, mirrored about zero. The orange area represents the slow outline of a fast carrier. Scale ±720 mV.</li>' +
  '<li><strong>After diode</strong> shows the detected audio with DC and radio-frequency ripple removed. The reading is the peak voltage of the selected message frequency. Scale ±34 mV.</li>' +
  '<li><strong>Speaker</strong> shows the drop across the 8 Ω resistive part of the voice coil. The figure is electrical power at the selected tone, <code>P = Vᵣₘₛ² / 8</code>. Scale ±530 mV. Real acoustic volume depends on the speaker and room.</li></ul>' +
  '<p>All traces use a four-millisecond window. The traces drift slowly when listening. The chime sequences steady-state recovered notes with short fades. The audio readings include each note’s fades. The RF trace shows its steady-state envelope. The 3D cone motion is slowed and exaggerated. The volume slider changes playback gain only.</p>' +
  '<h3>Model assumptions</h3><p>The open-circuit carrier is 700 mV peak through 15 kΩ by default. With 30% sinusoidal modulation, its envelope reaches 910 mV. The 100 µH coil has 7 Ω series loss. The diode uses 1N4148 junction parameters. The detector has a 10 kΩ load, 10 pF assumed node capacitance and 50 kΩ amplifier input resistance.</p>' +
  '<p>The LM386 approximation has gain 20, a 300 kHz pole, 0.3 Ω output resistance and a nominal 9 V supply. The speaker is 8 Ω in series with an assumed 100 µH voice-coil inductance. A 150 µF capacitor blocks DC. The live solver approximates the junction capacitance at zero bias and solves the RF stage at 128 time steps per carrier cycle and the linear audio stage in the frequency domain, through 12 kHz.</p>' +
  '<h3>Where the evidence ends</h3><p>The dial reports ideal LC resonance. Its green marker shows tuning and its orange triangle shows the carrier. The highest output may occur slightly to one side of the ideal setting. The program does not predict over-the-air coverage, noise, heating, supply faults, amplifier oscillation or mechanical sound pressure. Bench tests compare two circuit simulations under the same assumptions.</p>'
const labels = {
  original: 'Original',
  bench: 'Lab signal',
  tuned: 'Retuned',
  half: '500 Hz message',
  carrier: 'No modulation',
  weak: 'Weak source',
  passive: 'Passive speaker',
  no_source: 'Source off',
  off_peak: '40 pF trim',
}
const order = ['original', 'tuned', 'bench', 'half', 'carrier', 'weak', 'no_source', 'off_peak', 'passive']
const number = (n, d = 1) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
export function verdict(a, r) {
  if (![a.toneW, r.toneW].every((w) => Number.isFinite(w) && w >= 0)) return false
  return a.toneW < 1e-12 ? r.toneW < 1e-12 : Math.abs(r.toneW / a.toneW - 1) < 0.05 && r.peakHz === a.peakHz
}
export function openReport(ref, show, move, figure) {
  const get = (id) => ref.find((r) => r.id === id),
    W = (k) => get(k).toneW
  const delta = 10 * Math.log10(W('tuned') / W('original'))
  const rows = order
    .map((id) => {
      const a = get(id)
      const title =
        id === 'passive'
          ? '<b>Passive speaker</b>'
          : '<button data-load="' +
            id +
            '" title="Load this case in the lab">' +
            labels[id] +
            ' <svg class="icon"><use href="#arrow"/></svg></button>'
      return (
        '<tr><td>' +
        title +
        '</td><td class="widecell">' +
        number(a.carrierKHz, 0) +
        '</td><td class="widecell">' +
        number(a.trimPF + a.parallelPF) +
        '</td><td>' +
        formatPower(a.toneW) +
        '</td><td id="live-' +
        id +
        '">—</td><td class="outcome" id="res-' +
        id +
        '">—</td></tr>'
      )
    })
    .join('')
  show(
    'Bench tests',
    '<p class="lead"><strong>' +
      number(delta) +
      ' dB more tone power</strong> at the same 1 MHz source level after retuning. The reference is a separate ngspice 47 transient simulation of the modeled circuit.</p>' +
      '<div class="tablewrap"><table class="testtable"><thead><tr><th>Setup</th><th class="widecell">RF, kHz</th><th class="widecell">C, pF</th><th>ngspice</th><th>Live</th><th>Check</th></tr></thead><tbody>' +
      rows +
      '</tbody></table></div>' +
      '<div class="tests"><button class="solid" id="rerun"><svg class="icon"><use href="#play"/></svg>Run again</button><button id="saveCSV"><svg class="icon"><use href="#download"/></svg>Save CSV</button><span role="status" id="teststatus"></span></div>' +
      '<p class="small">Select a green setup name to load it. The browser recomputes the Live column. A check passes when the dominant audio frequency matches and tone power agrees within 5%, or when both powers are below 1 pW. The reference column stays fixed.</p>' +
      '<h3>What establishes reception in the model?</h3><p>Count the waves in the same 4 milliseconds. A 1,000 Hz message makes four cycles. A 500 Hz message makes two. Leave the carrier on and remove the message. The trace goes flat, with less than 1 pW at 1,000 Hz. A power-on click would fail this test.</p>' +
      figure +
      '<p>Each row gives power in the 8 Ω winding at the message frequency. We test the 1 kHz bin for the silent controls. The passive case bypasses the amplifier and connects the speaker across the detector, even with the 1 MHz tuner corrected. All powered cases use the same amplifier model.</p>' +
      '<div class="note"><b>Repeatability.</b> The reference uses a frequency analysis (FFT) of the final 4 ms of a 16 ms run with a 6 ns maximum time step. Halving that step changes the two main working results by less than 0.4%. The 700 mV lab signal is deliberately strong. These values describe the simulation only.</div>',
  )
  const $ = (id) => document.getElementById(id),
    status = $('teststatus'),
    button = $('rerun'),
    save = $('saveCSV')
  let csv = ''
  document.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => move(b.dataset.load)))
  async function run() {
    if (button.disabled) return
    button.disabled = save.disabled = true
    let good = 0
    let out = [
      'setup,carrier_kHz,trimmer_pF,additional_pF,source_peak_V,modulation_fraction,test_frequency_Hz,spice_tone_W,live_tone_W,spice_3ns_tone_W,live_resistive_rms_V,check',
    ]
    for (let id of order) {
      if (!status.isConnected || !$('dialog').open) return
      status.textContent = 'Testing ' + labels[id].toLowerCase() + '…'
      const row = get(id),
        s = cases[id]
      await new Promise((y) => requestAnimationFrame(y))
      if (!status.isConnected || !$('dialog').open) return
      const r = simulate(s)
      const ok = verdict(row, r)
      good += Number(ok)
      $('live-' + id).textContent = formatPower(r.toneW)
      const cell = $('res-' + id)
      cell.textContent = ok ? 'Pass' : 'Review'
      cell.className = ok ? 'pass' : 'fail'
      out.push(
        [
          id,
          s.carrier,
          s.trim,
          s.extra ? 220 : 0,
          s.source,
          s.depth,
          s.tone,
          row.toneW,
          r.toneW,
          row.fineW,
          r.toneVrms,
          ok ? 'pass' : 'review',
        ].join(','),
      )
    }
    csv = out.join('\r\n') + '\r\n'
    status.textContent = good + ' of ' + order.length + ' checks passed'
    button.disabled = save.disabled = false
  }
  save.onclick = () => {
    const a = document.createElement('a'),
      uri = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.href = uri
    a.download = 'Astra-AM-tests.csv?raw'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(uri), 2000)
  }
  button.onclick = run
  run()
}
