import { useEffect, useMemo, useRef, useState } from 'react'
import { setEnergy, setMood } from '../lib/backdrop'
import { drawStage, lineAt, type Group, type Lane } from '../lib/draw'
import { hasClip, Scene } from '../Art'
import { isDesktop } from '../Desktop'
import { cutTo } from '../lib/mix'
import { MAX_SCORE, MODES, praise, RACE_TARGET, shorten, Singer, trackEnd, type Heard } from '../lib/engine'
import { Particles } from '../lib/fx'
import { forgetLearnt, offsetFrom } from '../lib/sync'
import { asKaraoke, withOffset } from '../lib/version'
import { Dialog, Icon, Mark } from '../ui'
import { openMedia, type Media } from '../lib/media'
import { findShift, roomFor, Timeline } from '../lib/align'
import { finish, needsSync } from '../lib/learn'
import { tapOwnSound, type Tap } from '../lib/melody'
import { audioContext, openMics, type MicSet } from '../lib/mics'
import { gateOf, saveSong, type Settings } from '../lib/store'
import type { Mode, Song } from '../lib/types'

/** One mic on stage. Several names share it in "Geef door". */
export interface Act { names: string[]; label: string; color: string; mic: number }

interface Props {
  song: Song; /** Without the singer, when the song has such a version. */ karaoke?: boolean; acts: Act[]; mode: Mode; short: boolean; settings: Settings
  /** Only this stretch of the song, for a mix. */
  piece?: { from: number; to: number }; caption?: string
  onDone(scores: number[]): void; onQuit(): void; onEdit?(): void
}

const SILENT: Heard = { voiced: false, midi: null }

export function Stage({ song: original, karaoke: wanted = false, acts, mode, short, settings, piece, caption, onDone, onQuit, onEdit }: Props) {
  const karaoke = wanted && !!original.karaoke
  const song = useMemo(() => karaoke ? asKaraoke(original) : original, [original, karaoke])
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const scoreEls = useRef<(HTMLElement | null)[]>([]), praiseEls = useRef<(HTMLElement | null)[]>([])
  const cardEls = useRef<(HTMLElement | null)[]>([])
  const media = useRef<Media | null>(null)
  const offset = useRef(song.offset), byHand = useRef(original.synced === 'hand')
  const [error, setError] = useState(''), [noMic, setNoMic] = useState(false)
  const [note, setNote] = useState(''), [tip, setTip] = useState(''), [waiting, setWaiting] = useState(true), [menu, setMenu] = useState(false), [sync, setSync] = useState<number | null>(null), [idle, setIdle] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const done = useRef(onDone); done.current = onDone

  const tracks = useMemo(() => piece ? [cutTo(song.tracks[0], piece)] : song.tracks.map(t => short ? shorten(t, 75) : t), [song, short, piece])
  const firstNote = Math.min(...tracks.map(t => t[0][0].t))

  useEffect(() => {
    let stop = false, raf = 0, ear = 0, tap: Tap | null = null, mics: MicSet | null = null
    const singers = acts.map((_, i) => new Singer(tracks[i % tracks.length], settings.difficulty))
    const groups: Group[] = tracks.flatMap((track, ti) => {
      const lanes = acts.flatMap((a, i) => i % tracks.length === ti ? [{ singer: singers[i], color: a.color, names: a.names }] : [])
      return lanes.length ? [{ track, lanes }] : []
    })
    const lanes: Lane[] = singers.map(s => groups.flatMap(g => g.lanes).find(l => l.singer === s)!)
    const particles = new Particles(), shown = acts.map(() => 0)
    let clock = performance.now(), energy = 0.3
    setMood(acts[0].color, acts[1]?.color ?? '#ffc940', 0.3)
    const end = Math.max(...groups.map(g => trackEnd(g.track))) + 1.2
    setError('')
    void (async () => {
      try {
        // First time round, a YouTube song has no melody yet: work it out while it plays.
        // `false` means somebody wiped it, and does not want it back.
        const learning = isDesktop && !karaoke && !piece && song.autoMelody !== false && song.source?.kind === 'youtube' && (needsSync(original) || song.tracks.flat(2).every(n => n.pitch === null))
        // It hears everything this window plays, so the singers must not come out of the speakers then.
        const aloud = acts.some(a => (settings.mics[a.mic]?.voice ?? 0) > 0)
        if (!noMic) {
          mics = await openMics(acts.map(a => settings.mics[a.mic]), aloud && !learning)
          mics.mics.forEach((m, i) => m.voice?.set(settings.mics[acts[i].mic].voice ?? 0, settings.reverb))
          if (aloud && learning) setTip('Deze keer leert de app de melodie. Je stem komt pas de volgende keer door de boxen.')
        }
        if (stop) return mics?.close()
        const m = await openMedia(song, host.current!, setError)
        if (stop) { m.destroy(); return mics?.close() }
        media.current = m
        // Kept by the music's own clock: the text may still be shifted while we listen.
        const listened = new Timeline()
        let lastTry = 0, guess: number | null = null
        if (learning) tapOwnSound(audioContext()).then(x => { if (stop) x.close(); else tap = x }, e => console.warn(e))
        const keep = async () => {
          if (!tap) return
          const { song: out, tones } = finish(original, listened, { tones: true, length: m.duration(), offset: offset.current, keepOffset: byHand.current || original.synced === 'app' })
          // A short round hears only part of the text, so it may not decide about the rest.
          if (!short || (tones && byHand.current)) await saveSong(out)
        }
        /** Moves the text during the song as soon as two looks in a row agree. */
        const place = (now: number) => {
          if (byHand.current || original.synced === 'app' || now < firstNote + 20 || now - lastTry < 4) return
          lastTry = now
          const grid = listened.grid(), f = grid && findShift(original.tracks[0], grid, roomFor(m.duration(), original.textLength))
          if (f?.sure && guess !== null && Math.abs(f.shifts[0] - guess) < 0.15 && Math.abs(f.shifts[0] - offset.current) > 0.15) {
            offset.current = f.shifts[0]
            setTip('De app heeft de tekst gelijkgezet.')
          }
          guess = f?.sure ? f.shifts[0] : null
        }
        if (piece) m.seek(Math.max(0, firstNote - 3.5 + offset.current))
        m.play()
        let prev = -1, seen = acts.map(() => -1)
        let t = 0, sung = 0, on = false, heard = acts.map(() => SILENT)
        // Listening and scoring run on their own clock: a stuttering picture costs nobody points.
        const listen = () => {
          if (stop) return
          t = m.time() - offset.current
          on = m.playing()
          // What the mic hears now was sung to what the speakers played `latency` ago.
          sung = t - settings.latency
          if (mics) heard = mics.mics.map((x, i) => x.hear(gateOf(settings, acts[i].mic)))
          const together = mode !== 'coop' || singers.every((s, i) => s.noteAt(sung) < 0 || s.hitsAt(sung, heard[i]))
          if (tap && on) {
            const at = m.time() - tap.delay, last = listened.frames[listened.frames.length - 1]
            // During an advert the clock stands still: what sounds then is not the song.
            if (!last || at > last.at + 0.015 || at < last.at - 1) { const x = tap.hear(); listened.add(at, tap.sound(), x); place(at) }
          }
          if (on && prev >= 0) singers.forEach((s, i) => s.update(prev, sung, heard[i], together))
          prev = sung
          const race = mode === 'race' && singers.some(s => s.score >= RACE_TARGET)
          if (race || m.ended() || sung > end) { stop = true; void keep().catch(e => console.warn(e)).then(() => done.current(singers.map(s => s.score))) }
        }
        const frame = () => {
          if (stop) return
          raf = requestAnimationFrame(frame)
          const ms = performance.now(), dt = Math.min(0.1, (ms - clock) / 1000)
          clock = ms
          if (on) setWaiting(false)
          singers.forEach((s, i) => {
            const el = scoreEls.current[i]
            // The counter rolls towards the real score instead of jumping.
            shown[i] = s.score - shown[i] < 3 ? s.score : shown[i] + (s.score - shown[i]) * Math.min(1, dt * 7)
            if (el) el.textContent = String(Math.round(shown[i]))
            const card = cardEls.current[i], level = mics?.mics[i].level ?? 0
            lanes[i].live = mics ? { level, midi: heard[i].midi, at: sung } : undefined
            if (card) {
              card.style.setProperty('--score', String(s.score / MAX_SCORE))
              card.style.setProperty('--level', Math.min(1, Math.sqrt(level) * 1.6).toFixed(2))
              card.classList.toggle('leads', acts.length > 1 && s.score > 0 && singers.every(o => o === s || o.score < s.score))
            }
            const p = praiseEls.current[i]
            if (p && s.lastLine && s.lastLine.index !== seen[i] && mics) {
              seen[i] = s.lastLine.index
              p.textContent = s.streak > 2 ? `${s.streak} op rij!` : praise(s.lastLine.quality)
              const c = canvas.current!
              if (s.lastLine.quality >= 0.8) for (let k = 0; k < 4; k++) particles.spark(c.clientWidth * (0.2 + k * 0.2), c.clientHeight * 0.3, acts[i].color, 9, 190)
              if (s.lastLine.quality >= 0.8) energy = 1
              p.getAnimations().forEach(a => a.cancel())
              p.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 1500)
            }
          })
          const loud = on ? heard.some((h, i) => h.midi !== null && singers[i].noteAt(sung) >= 0) : false
          energy += ((loud ? 0.65 : on ? 0.35 : 0.15) - energy) * Math.min(1, dt * 1.5)
          setEnergy(energy)
          drawStage(canvas.current!, groups, t, mode, { particles, dt })
        }
        ear = window.setInterval(listen, 16)
        frame()
      } catch (e) { mics?.close(); mics = null; if (!stop) setError((e as Error).message) }
    })()
    return () => { stop = true; cancelAnimationFrame(raf); clearInterval(ear); tap?.close(); mics?.close(); media.current?.destroy(); media.current = null }
  }, [noMic, attempt]) // eslint-disable-line

  const skip = () => {
    const m = media.current
    if (!m) return
    const t = m.time() - offset.current
    const g = tracks[0][lineAt(tracks[0], t)]
    const next = t < firstNote ? firstNote : g[0].t
    if (next - t > 4) m.seek(next - 3 + offset.current)
  }
  const nudge = (d: number) => shift(Math.round((offset.current + d) * 100) / 100)
  const shift = (to: number) => {
    offset.current = to; byHand.current = true
    const changed = { ...withOffset(original, karaoke, to), ...(karaoke ? {} : { synced: 'hand' as const, check: undefined }) }
    // Tones learnt with the text in the wrong place are wrong too; small steps do no harm.
    void saveSong(!karaoke && Math.abs(to - original.offset) > 0.25 ? forgetLearnt(changed) : changed)
    setNote(`Tekst ${to >= 0 ? '+' : '−'}${Math.abs(to).toFixed(2)} s`)
  }
  const startSync = () => {
    const m = media.current
    if (!m) return
    setMenu(false); m.play()
    setSync(Math.min(tracks[0].length - 1, lineAt(tracks[0], m.time() - offset.current) + 1))
  }
  const press = () => {
    if (sync === null || !media.current) return
    shift(offsetFrom(tracks[0][sync][0].t, media.current.time()))
    setSync(null)
  }
  const other = (d: number) => setSync(l => l === null ? l : Math.max(0, Math.min(tracks[0].length - 1, l + d)))
  const openMenu = () => { media.current?.pause(); setMenu(true) }
  const goOn = () => { setMenu(false); media.current?.play() }
  const restart = () => { setMenu(false); setWaiting(true); setAttempt(a => a + 1) }

  // The buttons step aside while people sing, and return on any sign of life.
  useEffect(() => {
    let timer = 0
    const wake = () => { setIdle(false); clearTimeout(timer); timer = window.setTimeout(() => setIdle(true), 3500) }
    wake()
    for (const e of ['pointermove', 'keydown', 'focusin']) addEventListener(e, wake)
    return () => { clearTimeout(timer); for (const e of ['pointermove', 'keydown', 'focusin']) removeEventListener(e, wake) }
  }, [])

  // One listener for the whole song. Renewing it on every render lost the key that caused the render.
  const onKey = useRef((_: KeyboardEvent) => {})
  onKey.current = (e: KeyboardEvent) => {
    // A focused button keeps its own space bar.
    if (menu || (e.key === ' ' && (e.target as HTMLElement).closest?.('button'))) return
    if (sync !== null) {
      if (e.key === ' ' || e.key === 't') press()
      else if (e.key === 'Escape') setSync(null)
      else if (e.key === 'ArrowUp') other(-1)
      else if (e.key === 'ArrowDown') other(1)
      else return
    } else if (e.key === 't') startSync()
    else if (e.key === 'Escape' || e.key === ' ') openMenu()
    else if (e.key === 's') skip()
    else if (e.key === 'ArrowLeft') nudge(-0.05)
    else if (e.key === 'ArrowRight') nudge(0.05)
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => onKey.current(e)
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 1500); return () => clearTimeout(t) } }, [note])

  const side = (right: boolean) => acts.map((a, i) => (i % 2 === 1) === right && (
    <div className="act" key={i} ref={e => { cardEls.current[i] = e }} style={{ '--c': a.color } as React.CSSProperties}>
      <span className="act-name"><Mark color={a.color} />{a.label}</span>
      <b className="act-score" data-testid={`score-${i}`} ref={e => { scoreEls.current[i] = e }}>0</b>
      <span className="act-bar" /><span className="act-level" />
      <span className="act-praise" ref={e => { praiseEls.current[i] = e }} />
    </div>
  ))

  return (
    <main className={`stage ${idle && !waiting && sync === null ? 'idle' : ''}`}>
      <h1 className="sr" tabIndex={-1}>{song.title} van {song.artist}</h1>
      <div className="stage-top">
        <div className="acts">{side(false)}</div>
        <div className={`screen ${song.source?.kind ?? ''} ${hasClip(song) ? '' : 'animated'}`}>
          <div className="host" ref={host} />
          {!hasClip(song) && <div className="title-card"><Scene song={song} /><h2>{song.title}</h2><p>{song.artist}</p></div>}
        </div>
        <div className="acts right">{side(true)}</div>
      </div>
      {caption && <p className="caption">{caption}</p>}
      <canvas ref={canvas} className="notes" role="img" aria-label="Notenbalken en songtekst" />
      <div className="stage-bar">
        <span><b>{MODES[mode].name}{karaoke && ' · karaoke'}</b> {note || (waiting && !error ? 'Video laden…' : tip || MODES[mode].rule)}</span>
        {waiting && <button onClick={() => media.current?.play()}>Start video</button>}
        <button onClick={openMenu}><Icon name="pause" />Pauze</button>
        <button onClick={skip}><Icon name="skip" />Sla intro over</button>
        <button onClick={startSync} title="Toets T">Zet tekst gelijk</button>
        <button onClick={() => nudge(-0.05)} title="Pijltje links">Tekst vroeger</button>
        <button onClick={() => nudge(0.05)} title="Pijltje rechts">Tekst later</button>
      </div>
      {sync !== null && <div className="sync" role="region" aria-label="Tekst gelijkzetten">
        <p>Druk op <kbd>spatie</kbd> zodra je <b>het eerste woord</b> hiervan hoort:</p>
        <p className="sync-line" aria-live="polite">{tracks[0][sync].map(n => n.text).join('').trim()}</p>
        <div className="row center"><button className="main big" onClick={press}>Nu!</button><button onClick={() => other(-1)}>Vorige regel</button><button onClick={() => other(1)}>Volgende regel</button><button onClick={() => setSync(null)}>Annuleer</button></div>
        <p className="hint">Is deze regel al voorbij? Kies de volgende met ↓.</p>
      </div>}
      {menu && !error && <Dialog label="Pauze" className="pause" onClose={goOn}>
        <h2>Pauze</h2><p>{song.title} · {song.artist}</p>
        <button className="main big" data-first onClick={goOn}><Icon name="play" />Verder zingen</button>
        <button className="big" onClick={restart}><Icon name="again" />Opnieuw beginnen</button>
        <div className="shift"><span>Loopt de tekst niet gelijk?</span><div className="row center"><button onClick={() => nudge(-0.05)}>Vroeger</button><output>{offset.current.toFixed(2)} s</output><button onClick={() => nudge(0.05)}>Later</button></div><button className="main" onClick={startSync}>Zet gelijk met één druk</button></div>
        <button className="big" onClick={onQuit}><Icon name="close" />Stoppen</button>
      </Dialog>}
      {error && (
        <Dialog alert label="Dat lukt niet" onClose={onQuit}>
          <h2>Dat lukt niet</h2><p>{error}</p>
          <div className="row">
            <button className="main" onClick={() => setAttempt(a => a + 1)}>Opnieuw</button>
            {/micro/i.test(error) && <button onClick={() => setNoMic(true)}>Zingen zonder score</button>}
            {onEdit && /video|youtube/i.test(error) && <button onClick={onEdit}>Kies een andere video</button>}
            <button onClick={onQuit}>Terug</button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
