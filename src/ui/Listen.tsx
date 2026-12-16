import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2, X } from 'lucide-react'
import type { Design, SimResult } from '../types'
import { signal, renderAudio } from '../signals'
import { channelName } from '../editor'
import { Button, Icon, Slider } from './controls'

type Playback = { ctx: AudioContext; gain: GainNode; source: AudioBufferSourceNode }
export function Listen({ design: d, result: r }: { design: Design; result: SimResult }) {
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [warning, setWarning] = useState('')
  const [channel, setChannel] = useState(0)
  const [volume, setVolume] = useState(22)
  const track = useRef<Playback | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const selected = Math.min(channel, d.channels.length - 1)
  const c = d.channels[selected]

  const stop = () => {
    const active = track.current
    track.current = null
    if (active) {
      active.gain.gain.setTargetAtTime(0, active.ctx.currentTime, 0.006)
      active.source.stop(active.ctx.currentTime + 0.034)
      setTimeout(() => {
        void active.ctx.close()
      }, 55)
    }
    setPlaying(false)
  }
  useEffect(() => {
    setWarning('')
    return stop
  }, [r, c])
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stop()
        setOpen(false)
      }
    }
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', outside)
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      document.removeEventListener('visibilitychange', hidden)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  async function play() {
    if (playing) {
      stop()
      return
    }
    let ctx: AudioContext | undefined
    try {
      setWarning('')
      const end = r.axis.at(-1)!
      const am = d.parts.find((p) => p.kind === 'am')
      const skip =
        am && end * am.values.message >= 2
          ? end - Math.max(1, Math.floor((end * am.values.message) / 2)) / am.values.message
          : 0
      const samples = renderAudio(r.axis, signal(r, c), c.current ? 'A' : 'V', 48000, skip)
      const silent = !samples.some((v) => Math.abs(v) > 1e-5)
      if (silent) setWarning('This trace has little or no audible variation.')
      ctx = new AudioContext()
      const gain = ctx.createGain()
      gain.gain.value = 0
      const buffer = ctx.createBuffer(1, samples.length, 48000)
      buffer.getChannelData(0).set(samples)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(gain).connect(ctx.destination)
      track.current = { source, ctx, gain }
      source.start()
      gain.gain.setTargetAtTime(volume / 100, ctx.currentTime, 0.012)
      setPlaying(true)
      await ctx.resume()
    } catch (error) {
      if (ctx && track.current?.ctx !== ctx) void ctx.close()
      stop()
      setWarning(error instanceof Error ? error.message : 'Audio could not start.')
    }
  }

  if (!c) return null
  return (
    <div className="listen" ref={root}>
      <Icon
        title={playing ? 'Stop audio' : 'Listen to a signal'}
        aria-pressed={playing}
        onClick={() => {
          if (playing && !open) {
            stop()
            return
          }
          setOpen(!open)
        }}
      >
        <Volume2 />
      </Icon>
      {open && (
        <div className="listen-pop">
          <div className="flex-line">
            <strong>Listen to a signal</strong>
            <Icon title="Close audio controls" onClick={() => setOpen(false)}>
              <X />
            </Icon>
          </div>
          <select aria-label="Audio signal" value={selected} onChange={(e) => setChannel(+e.target.value)}>
            {d.channels.map((ch, i) => (
              <option key={i} value={i}>
                {channelName(d, ch)}
              </option>
            ))}
          </select>
          <div className="sound-controls">
            <Button title={playing ? 'Pause audio' : 'Play audio'} className="primary" onClick={play}>
              {playing ? <Pause /> : <Play />}
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Slider
              value={volume}
              label="Playback volume"
              onChange={(n) => {
                setVolume(n)
                if (track.current)
                  track.current.gain.gain.setTargetAtTime(n / 100, track.current.ctx.currentTime, 0.012)
              }}
            />
            <output>{volume}%</output>
          </div>
          <p className="hint">
            {warning || 'Repeats the simulated signal at its original speed, with the DC component removed.'}
          </p>
        </div>
      )}
    </div>
  )
}
