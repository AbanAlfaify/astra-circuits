// Electrical units are SI unless explicitly indicated. No rendered values feed back into this solver.
const TAU = 2 * Math.PI
export const original = {
  carrier: 1000,
  trim: 60,
  extra: false,
  tone: 1000,
  source: 0.7,
  depth: 0.3,
  passive: false,
}
export const cases = {
  original,
  bench: { ...original, carrier: 2055 },
  tuned: { ...original, extra: true, trim: 33.3 },
}
cases.carrier = { ...cases.tuned, depth: 0 }
cases.half = { ...cases.tuned, tone: 500 }
cases.weak = { ...cases.tuned, source: 0.007 }
cases.passive = { ...cases.tuned, passive: true }
cases.no_source = { ...cases.tuned, source: 0 }
cases.off_peak = { ...cases.tuned, trim: 40 }
export const notes = [1000, 500, 625, 750, 1250]
export function nominalKHz(trim, extra) {
  return 1e-3 / (TAU * Math.sqrt(100e-6 * (trim + (extra ? 220 : 0)) * 1e-12))
}
function valid(s) {
  return (
    [1000, 2055].includes(s.carrier) &&
    notes.includes(s.tone) &&
    Number.isFinite(s.trim) &&
    s.trim >= 2.5 &&
    s.trim <= 60 &&
    [0, 0.007, 0.7].includes(s.source) &&
    [0, 0.3].includes(s.depth) &&
    typeof s.extra === 'boolean' &&
    typeof s.passive === 'boolean'
  )
}
function gcd(a, b) {
  while (b) {
    let t = a % b
    a = b
    b = t
  }
  return a
}
// A trapezoidal companion model reduces the two tank/detector nodes and the coil
// to a single nonlinear equation for junction voltage at each RF time step.
export function simulate(s, steps = 128) {
  if (!valid(s) || !Number.isInteger(steps) || steps < 24 || steps > 512)
    throw new RangeError('Outside the supported receiver settings')
  const fc = s.carrier * 1000,
    fm = s.tone,
    cycleCount = fc / gcd(fc, fm),
    warm = Math.ceil(fc * 0.00032)
  const h = 1 / (fc * steps),
    g = 2 / h,
    gs = 1 / 15000,
    gl = 1 / (g * 100e-6 + 7),
    kl = 1 - 14 * gl
  const gc = g * (s.trim + (s.extra ? 220 : 0)) * 1e-12,
    gt = 1 / (gc + gs + gl),
    kt = gc - gs - gl
  const gv = s.passive ? 1 / (g * 100e-6 + 8) : 0,
    kv = 1 - 16 * gv
  const gd = 1 / 1e4 + (s.passive ? 0 : 1 / 5e4),
    gcdet = g * 10e-12,
    rd = 1 / (gcdet + gd + gv),
    kd = gcdet - gd - gv
  const rs = 0.6458,
    Rt = gt + rd + rs,
    Is = 4.352e-9,
    invV = 1 / (1.906 * 8.617333262145e-5 * 300.15)
  // First-order correction for the small junction capacitance near zero bias.
  const cj = g * 0.7048e-12,
    fwd = 1 + g * 3.48e-9,
    prev = 1 - g * 3.48e-9
  const expSlope = Rt * fwd,
    constSlope = 1 + Rt * cj
  const sinTable = new Float64Array(steps)
  for (let k = 0; k < steps; k++) sinTable[k] = Math.sin((TAU * (k + 1)) / steps)
  const det = new Float64Array(cycleCount),
    envelope = new Float64Array(cycleCount)
  const rawT = new Float32Array(3 * steps),
    rawD = new Float32Array(3 * steps)
  const mFreq = (TAU * fm) / fc,
    dw = mFreq / steps,
    sd = Math.sin(dw),
    cd = Math.cos(dw)
  let tank = 0,
    out = 0,
    il = 0,
    ic = 0,
    di = 0,
    vj = 0,
    junctionCurrent = 0,
    source = 0
  let detMax = 0,
    tankMax = 0,
    chargeI = 0
  for (let cy = -warm; cy < cycleCount; cy++) {
    let sm = Math.sin(cy * mFreq),
      cm = Math.cos(cy * mFreq),
      acc = 0,
      pk = 0
    for (let k = 0; k < steps; k++) {
      const cc = cm * cd - sm * sd
      sm = sm * cd + cm * sd
      cm = cc
      const vin = s.source * (1 + s.depth * sm) * sinTable[k]
      const vtOpen = gt * (kt * tank + gs * (vin + source) - (1 + kl) * il)
      const vdOpen = rd * (kd * out - (1 + kv) * ic)
      const offset = vtOpen - vdOpen + rs * di
      const u = offset - Rt * (prev * junctionCurrent - cj * vj)
      let x = vj,
        ni = 0
      for (let iter = 0; iter < 9; iter++) {
        let a = Is * Math.exp(x * invV)
        ni = a - Is
        const ex = (constSlope * x + expSlope * ni - u) / (constSlope + expSlope * a * invV)
        x -= ex
        if (Math.abs(ex) < 2e-11) break
      }
      const ii = (offset - x) / Rt
      const vt = vtOpen - gt * ii,
        vd = vdOpen + rd * ii
      il = kl * il + gl * (vt + tank)
      ic = kv * ic + gv * (vd + out)
      di = ii - di
      vj = x
      junctionCurrent = ni
      tank = vt
      out = vd
      source = vin
      acc += vd
      if (vt > pk) pk = vt
      if (vd > detMax) detMax = vd
      if (cy >= 0 && cy < 3) {
        rawT[cy * steps + k] = vt
        rawD[cy * steps + k] = vd
      }
    }
    if (cy >= 0) {
      det[cy] = acc / steps
      envelope[cy] = pk
      chargeI += acc / steps
      if (pk > tankMax) tankMax = pk
    }
  }
  // Project the nonlinear detector's steady output onto the audio harmonics.
  // For each harmonic, solve the one-pole amplifier, output capacitor and voice coil in complex form.
  const samples = 240,
    voice = new Float64Array(samples),
    demod = new Float64Array(samples)
  const rfEnv = new Float64Array(samples),
    spectrum = []
  let total = 0,
    detectorToneVpk = 0,
    toneW = 0
  for (let j = 0; j < samples; j++)
    rfEnv[j] = envelope[Math.min(cycleCount - 1, Math.floor(((fc / fm) * j) / samples))]
  for (let n = 1; n * fm <= 12000; n++) {
    const w = TAU * n * fm,
      theta = w / fc
    let re = 0,
      im = 0
    for (let i = 0; i < cycleCount; i++) {
      const a = (i + 0.5 + 0.5 / steps) * theta
      re += det[i] * Math.cos(a)
      im -= det[i] * Math.sin(a)
    }
    re *= 2 / cycleCount
    im *= 2 / cycleCount
    if (n === 1) detectorToneVpk = Math.hypot(re, im)
    const p = s.passive ? 0 : w / TAU / 300000,
      gain = s.passive ? 1 : 20 / (1 + p * p)
    const ar = gain * (re + p * im),
      ai = gain * (im - p * re)
    const R = 8 + (s.passive ? 0 : 0.3),
      X = w * 100e-6 - (s.passive ? 0 : 1 / (w * 150e-6))
    const A = (ar * R + ai * X) / (R * R + X * X),
      B = (ai * R - ar * X) / (R * R + X * X)
    const pwr = 4 * (A * A + B * B)
    if (n === 1) toneW = pwr
    total += pwr
    spectrum.push({ hz: n * fm, w: pwr })
    for (let k = 0; k < samples; k++) {
      const c = Math.cos((TAU * n * k) / samples),
        sn = Math.sin((TAU * n * k) / samples)
      voice[k] += 8 * (c * A - sn * B)
      demod[k] += c * re - sn * im
    }
  }
  if (!Number.isFinite(toneW) || detMax > 0.4) throw new Error('Model outside the input range')
  const peak = spectrum.reduce((a, b) => (a.w >= b.w ? a : b))
  return {
    toneW,
    audioW: total,
    toneVrms: Math.sqrt(toneW * 8),
    detectorToneVpk,
    peakHz: peak.w > 1e-12 ? peak.hz : 0,
    detDC: chargeI / cycleCount,
    detMax,
    tankMax,
    spectrum,
    voice,
    demod,
    rfEnv,
    rawT,
    rawD,
    f0: nominalKHz(s.trim, s.extra),
    cycles: cycleCount,
    steps,
    config: s,
  }
}
export function formatPower(w, precision = 2) {
  if (w < 1e-12) return '<1 pW'
  const [scale, unit] =
    w >= 0.001 ? [1e3, 'mW'] : w >= 0.000001 ? [1e6, 'µW'] : w >= 1e-9 ? [1e9, 'nW'] : [1e12, 'pW']
  return (
    (w * scale).toFixed(w * scale >= 100 ? 0 : w * scale >= 10 ? Math.min(precision, 2) : precision) +
    ' ' +
    unit
  )
}
