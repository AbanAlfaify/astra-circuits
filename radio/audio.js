import { simulate } from './receiver.js'
export const score = [
  [0, 500, 0.27],
  [0.32, 750, 0.27],
  [0.64, 1000, 0.48],
  [1.23, 1250, 0.27],
  [1.55, 1000, 0.28],
  [1.88, 750, 0.51],
  [2.55, 625, 0.27],
  [2.87, 750, 0.27],
  [3.19, 1000, 0.45],
  [3.82, 500, 0.68],
]
export const period = 4.8,
  rate = 48000
export function lookup(arr, phase) {
  const j = (phase - Math.floor(phase)) * arr.length,
    k = j | 0
  return arr[k] + (arr[(k + 1) % arr.length] - arr[k]) * (j - k)
}
export function noteAt(seconds) {
  let t = ((seconds % period) + period) % period
  let i = score.length - 1
  while (i > 0 && score[i][0] > t) i--
  const [start, hz, length] = score[i],
    dt = t - start
  return {
    hz,
    dt,
    amp:
      dt >= length ? 0 : Math.min(1, dt / 0.015, (length - dt) / 0.067) * (0.39 + 0.61 * Math.exp(-7.5 * dt)),
  }
}
const cache = new Map()
export function solve(s) {
  const key = [s.trim, s.extra, s.source, s.carrier, s.tone, s.depth, s.passive].join('|')
  if (cache.has(key)) return cache.get(key)
  const data = simulate({ ...s })
  if (cache.size > 145) cache.delete(cache.keys().next().value)
  cache.set(key, data)
  return data
}
export function programFor(s, chime = false) {
  let waves = new Map([[s.tone, solve(s)]])
  if (chime) for (let [, tone] of score) if (!waves.has(tone)) waves.set(tone, solve({ ...s, tone }))
  const base = waves.get(s.tone)
  return { base, waves, chime }
}
export function samplesFor(prog, seconds = null, scale = 0.7) {
  const { chime, base, waves } = prog
  const n = Math.round((seconds ?? (chime ? period : 0.2)) * rate),
    a = new Float32Array(n)
  if (chime) {
    for (let o = 0; o < n; o += Math.round(period * rate)) {
      for (let [on, hz, length] of score) {
        let off = o + Math.round(on * rate),
          end = Math.min(n - off, Math.round(length * rate)),
          v = waves.get(hz).voice
        for (let j = 0; j < end; j++) {
          const dt = j / rate,
            env = Math.min(1, dt / 0.015, (length - dt) / 0.067) * (0.39 + 0.61 * Math.exp(-7.5 * dt))
          a[off + j] = scale * env * lookup(v, dt * hz)
        }
      }
    }
  } else {
    const hz = base.config.tone
    for (let i = 0; i < n; i++) a[i] = scale * lookup(base.voice, (i * hz) / rate)
  }
  return a
}
// Playback uses the calculated voltage across the resistive part of the voice coil.
// Use one gain for every setup, otherwise the quiet case would falsely sound loud.
export class AudioMonitor {
  constructor() {
    this.active = null
    this.ctx = null
    this.gain = 0.24
    this.epoch = 0
  }
  async enable() {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) throw new Error('Web Audio is unavailable in this browser.')
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new Ctx()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.gain
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state !== 'running') await this.ctx.resume()
    if (this.ctx.state !== 'running') throw new Error('Allow audio in this browser, then press Listen.')
  }
  volume(v) {
    this.gain = v
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.025)
  }
  play(program, phase = 0) {
    if (!this.ctx) return
    const c = this.ctx
    this.stop()
    const a = samplesFor(program),
      b = c.createBuffer(1, a.length, rate)
    b.copyToChannel(a, 0)
    const s = c.createBufferSource(),
      g = c.createGain()
    s.buffer = b
    s.loop = true
    s.connect(g)
    g.connect(this.master)
    const now = c.currentTime
    g.gain.setValueAtTime(0, now)
    g.gain.linearRampToValueAtTime(1, now + 0.027)
    s.onended = () => {
      s.disconnect()
      g.disconnect()
    }
    this.epoch = now - phase
    s.start(now, phase % b.duration)
    this.active = { s, g }
  }
  time() {
    return this.ctx ? Math.max(0, this.ctx.currentTime - this.epoch) : 0
  }
  stop() {
    if (!this.active) return
    const { s, g } = this.active,
      t = this.ctx.currentTime
    g.gain.cancelScheduledValues(t)
    g.gain.setValueAtTime(g.gain.value, t)
    g.gain.linearRampToValueAtTime(0, t + 0.026)
    s.stop(t + 0.03)
    this.active = null
  }
}
