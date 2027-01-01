import { useEffect, useMemo, useRef, useState } from 'react'
import { drawStage, lineAt, type Group } from '../lib/draw'
import { MODES, praise, RACE_TARGET, shorten, Singer, trackEnd, type Heard } from '../lib/engine'
import { openMedia, type Media } from '../lib/media'
import { openMics, type MicSet } from '../lib/mics'
import { gateOf, saveSong, type Settings } from '../lib/store'
import type { Mode, Song } from '../lib/types'

/** One mic on stage. Several names share it in "Geef door". */
export interface Act { names: string[]; label: string; color: string; mic: number }

interface Props {
  song: Song; acts: Act[]; mode: Mode; short: boolean; settings: Settings
  onDone(scores: number[]): void; onQuit(): void
}

const SILENT: Heard = { voiced: false, midi: null }

export function Stage({ song, acts, mode, short, settings, onDone, onQuit }: Props) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const scoreEls = useRef<(HTMLElement | null)[]>([]), praiseEls = useRef<(HTMLElement | null)[]>([])
  const media = useRef<Media | null>(null)
  const offset = useRef(song.offset)
  const [error, setError] = useState(''), [noMic, setNoMic] = useState(false)
  const [note, setNote] = useState(''), [waiting, setWaiting] = useState(true), [paused, setPaused] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const done = useRef(onDone); done.current = onDone

  const tracks = useMemo(() => song.tracks.map(t => short ? shorten(t, 75) : t), [song, short])
  const firstNote = Math.min(...tracks.map(t => t[0][0].t))

  useEffect(() => {
    let stop = false, raf = 0, mics: MicSet | null = null
    const singers = acts.map((_, i) => new Singer(tracks[i % tracks.length], settings.difficulty))
    const groups: Group[] = tracks.flatMap((track, ti) => {
      const lanes = acts.flatMap((a, i) => i % tracks.length === ti ? [{ singer: singers[i], color: a.color, names: a.names }] : [])
      return lanes.length ? [{ track, lanes }] : []
    })
    const end = Math.max(...groups.map(g => trackEnd(g.track))) + 1.2
    setError('')
    void (async () => {
      try {
        if (!noMic) mics = await openMics(acts.map(a => settings.mics[a.mic]))
        if (stop) return mics?.close()
        const m = await openMedia(song, host.current!, setError)
        if (stop) { m.destroy(); return mics?.close() }
        media.current = m
        m.play()
        let prev = -1, seen = acts.map(() => -1)
        const frame = () => {
          if (stop) return
          raf = requestAnimationFrame(frame)
          const t = m.time() - offset.current
          const on = m.playing()
          if (on) setWaiting(false)
          // What the mic hears now was sung to what the speakers played `latency` ago.
          const sung = t - settings.latency
          const heard = mics ? mics.mics.map((x, i) => x.hear(gateOf(settings, acts[i].mic))) : acts.map(() => SILENT)
          const together = mode !== 'coop' || singers.every((s, i) => s.noteAt(sung) < 0 || s.hitsAt(sung, heard[i]))
          singers.forEach((s, i) => {
            if (on && prev >= 0) s.update(prev, sung, heard[i], together)
            const el = scoreEls.current[i]
            if (el) el.textContent = String(s.score)
            const p = praiseEls.current[i]
            if (p && s.lastLine && s.lastLine.index !== seen[i] && mics) {
              seen[i] = s.lastLine.index
              p.textContent = praise(s.lastLine.quality)
              p.getAnimations().forEach(a => a.cancel())
              p.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 1500)
            }
          })
          prev = sung
          drawStage(canvas.current!, groups, t, mode)
          const race = mode === 'race' && singers.some(s => s.score >= RACE_TARGET)
          if (race || m.ended() || sung > end) { stop = true; done.current(singers.map(s => s.score)) }
        }
        frame()
      } catch (e) { mics?.close(); mics = null; if (!stop) setError((e as Error).message) }
    })()
    return () => { stop = true; cancelAnimationFrame(raf); mics?.close(); media.current?.destroy(); media.current = null }
  }, [noMic, attempt]) // eslint-disable-line

  const skip = () => {
    const m = media.current
    if (!m) return
    const t = m.time() - offset.current
    const g = tracks[0][lineAt(tracks[0], t)]
    const next = t < firstNote ? firstNote : g[0].t
    if (next - t > 4) m.seek(next - 3 + offset.current)
  }
  const nudge = (d: number) => {
    offset.current = Math.round((offset.current + d) * 100) / 100
    void saveSong({ ...song, offset: offset.current })
    setNote(`Tekst ${offset.current >= 0 ? '+' : '−'}${Math.abs(offset.current).toFixed(2)} s`)
  }
  const toggle = () => { const m = media.current; if (!m) return; if (m.playing()) { m.pause(); setPaused(true) } else { m.play(); setPaused(false) } }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onQuit()
      else if (e.key === ' ') toggle()
      else if (e.key === 's') skip()
      else if (e.key === 'ArrowLeft') nudge(-0.05)
      else if (e.key === 'ArrowRight') nudge(0.05)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 1500); return () => clearTimeout(t) } }, [note])

  const side = (right: boolean) => acts.map((a, i) => (i % 2 === 1) === right && (
    <div className="act" key={i} style={{ '--c': a.color } as React.CSSProperties}>
      <span className="act-name">{a.label}</span>
      <b className="act-score" data-testid={`score-${i}`} ref={e => { scoreEls.current[i] = e }}>0</b>
      <span className="act-praise" ref={e => { praiseEls.current[i] = e }} />
    </div>
  ))

  return (
    <div className="stage">
      <div className="stage-top">
        <div className="acts">{side(false)}</div>
        <div className={`screen ${song.source?.kind ?? ''}`}>
          <div className="host" ref={host} />
          {song.source?.kind !== 'youtube' && <div className="title-card"><h2>{song.title}</h2><p>{song.artist}</p></div>}
        </div>
        <div className="acts right">{side(true)}</div>
      </div>
      <canvas ref={canvas} className="notes" />
      <div className="stage-bar">
        <span><b>{MODES[mode].name}</b> {note || (waiting && !error ? 'Video laden…' : MODES[mode].rule)}</span>
        {waiting && <button onClick={() => media.current?.play()}>Start video</button>}
        <button onClick={toggle}>{paused ? 'Verder' : 'Pauze'}</button>
        <button onClick={skip}>Sla intro over</button>
        <button onClick={() => nudge(-0.05)} title="Pijltje links">Tekst vroeger</button>
        <button onClick={() => nudge(0.05)} title="Pijltje rechts">Tekst later</button>
        <button onClick={onQuit}>Stop</button>
      </div>
      {error && (
        <div className="veil"><div className="card" role="alert">
          <h2>Dat lukt niet</h2><p>{error}</p>
          <div className="row">
            <button className="main" onClick={() => setAttempt(a => a + 1)}>Opnieuw</button>
            {/micro/i.test(error) && <button onClick={() => setNoMic(true)}>Zingen zonder score</button>}
            <button onClick={onQuit}>Terug</button>
          </div>
        </div></div>
      )}
    </div>
  )
}
