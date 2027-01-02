import { useEffect, useRef, useState } from 'react'
import { Cover } from '../Art'
import { findShift, roomFor, Timeline } from '../lib/align'
import { finish, hearFile, withTextLength, type Learnt } from '../lib/learn'
import { clock } from '../lib/lyrics'
import { openMedia, type Media } from '../lib/media'
import { tapOwnSound, type Tap } from '../lib/melody'
import { audioContext } from '../lib/mics'
import { saveSong } from '../lib/store'
import type { Song } from '../lib/types'
import { Icon } from '../ui'

interface Row { song: Song; part: number; out?: Learnt; error?: string }

/** Lets the app play songs by itself, silently, and put their text and tones right. */
export function Prepare({ songs, onSaved, onOpen, onBack }: { songs: Song[]; onSaved(s: Song): void; onOpen(s: Song): void; onBack(): void }) {
  const [rows, setRows] = useState<Row[]>(() => songs.map(song => ({ song, part: 0 }))), [at, setAt] = useState(-1), [tones, setTones] = useState(true)
  const [left, setLeft] = useState(''), [error, setError] = useState('')
  const host = useRef<HTMLDivElement>(null), run = useRef(0), busy = at >= 0
  useEffect(() => () => { run.current = -1 }, [])
  const set = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...p } : r))

  /**
   * Plays one video and listens. Real songs taught us that the first lines alone are often not
   * enough, so it goes on until the place is certain, and to the end when that never comes.
   */
  const listen = async (song: Song, tap: Tap, alive: () => boolean, progress: (p: number, left: number) => void): Promise<{ heard: Timeline; length: number }> => {
    let failed = '', last = -1, quiet = performance.now(), tried = 0, guess: number | null = null
    const heard = new Timeline(), media: Media = await openMedia(song, host.current!, m => { failed = m }), first = song.tracks[0][0][0].t
    try {
      media.play()
      while (alive() && !failed && !media.ended()) {
        await new Promise(r => setTimeout(r, 20))
        const t = media.time(), at = t - tap.delay, length = media.duration()
        // During an advert the clock stands still: what sounds then is not the song.
        if (media.playing() && at > last + 0.005) { last = at; quiet = performance.now(); const x = tap.hear(); heard.add(at, tap.sound(), x) }
        else if (performance.now() - quiet > 90000) throw new Error('De video speelt niet verder.')
        if (length) progress(t / length, length - t)
        // An extra piece in the middle only shows at the end, so stopping early is for videos as long as the album.
        if (!tones && length && song.textLength && Math.abs(length - song.textLength) < 6 && t > first + 30 && t - tried > 4) {
          tried = t
          const g = heard.grid(), f = g && findShift(song.tracks[0], g, roomFor(length, song.textLength))
          if (f && f.gain > 2.5 && guess !== null && Math.abs(f.shifts[0] - guess) < 0.1) break
          guess = f && f.gain > 2.5 ? f.shifts[0] : null
        }
      }
      if (failed) throw new Error(failed)
      return { heard, length: media.duration() }
    } finally { media.destroy() }
  }

  const start = async () => {
    const id = ++run.current, alive = () => run.current === id
    let tap: Tap | null = null
    setError('')
    try {
      if (songs.some(s => s.source?.kind === 'youtube')) tap = await tapOwnSound(audioContext(), true)
      for (let i = 0; i < rows.length && alive(); i++) {
        if (rows[i].out) continue
        setAt(i); set(i, { error: undefined, part: 0 }); setLeft('')
        try {
          const song = await withTextLength(rows[i].song)
          let heard = new Timeline(), length = 0
          if (song.source?.kind === 'file') length = await hearFile(song, heard, part => set(i, { part }), alive)
          else {
            let shown = 0
            ;({ heard, length } = await listen(song, tap!, alive, (part, secs) => { if (performance.now() - shown > 500) { shown = performance.now(); set(i, { part }); setLeft(clock(secs)) } }))
          }
          if (!alive()) break
          const out = finish(song, heard, { tones: tones || song.source?.kind === 'file', length })
          await saveSong(out.song); onSaved(out.song)
          set(i, { out, part: 1 })
        } catch (e) { if (alive()) set(i, { error: (e as Error).message }) }
      }
    } catch (e) { setError((e as Error).message) }
    tap?.close()
    if (run.current === id) setAt(-1)
  }
  const stop = () => { run.current++; setAt(-1) }
  const done = rows.filter(r => r.out), todo = rows.filter(r => !r.out).length
  const text = (r: Row, i: number) => r.error ? r.error : i === at ? `Luisteren… ${Math.round(r.part * 100)}%${left && ` · nog ${left}`}` : !r.out ? 'Wacht'
    : r.out.state === 'unknown' ? 'De app weet het niet. Zet de tekst zelf gelijk met één druk.'
    : [Math.abs(r.out.moved) < 0.05 && r.out.parts === 1 ? 'Stond al juist' : r.out.parts > 1 ? `Tekst in ${r.out.parts} delen gezet, want de video heeft een extra stuk` : `Tekst ${Math.abs(r.out.moved).toFixed(2).replace('.', ',')} s ${r.out.moved > 0 ? 'later' : 'vroeger'} gezet`,
      r.out.tones > 0 && 'melodie geleerd', r.out.state === 'likely' && 'luister even of het klopt'].filter(Boolean).join(', ')
  return (
    <main className="narrow">
      <div className="head"><button className="quiet" onClick={() => { stop(); onBack() }}><Icon name="back" />Terug</button><h1 tabIndex={-1}>Zet alles juist</h1>
        <p className="lead">De app speelt je nummers zelf af, zonder geluid. Ze hoort waar er gezongen wordt en legt de tekst daarop.</p></div>
      <section className="box">
        <label className="check"><input type="checkbox" checked={tones} disabled={busy} onChange={e => setTones(e.target.checked)} /><span><b>Leer ook de melodie</b>
          <small>{tones ? 'Elk YouTube-nummer speelt één keer helemaal uit. Dat zet ook de tekst het nauwkeurigst.' : 'Stopt zodra de app zeker is van de tekst. Lukt dat niet, dan luistert ze toch verder.'} Eigen bestanden duren maar enkele seconden.</small></span></label>
        <div className="row">{busy ? <button className="big" onClick={stop}><Icon name="pause" />Stop</button>
          : todo > 0 && <button className="main big" onClick={() => void start()}><Icon name="play" />{done.length ? `Ga verder (${todo})` : `Start (${todo} ${todo === 1 ? 'nummer' : 'nummers'})`}</button>}
          {!busy && !todo && <button className="main big" onClick={onBack}><Icon name="check" />Klaar</button>}</div>
        <p className="hint">Laat dit venster open. Je kunt intussen iets anders doen op je pc.</p>
        {error && <p className="warn" role="alert">{error}</p>}
      </section>
      <div className={`auto-run ${busy ? '' : 'idle'}`}><div className="host" ref={host} /><p role="status">{busy && `${at + 1} van ${rows.length}: ${rows[at].song.title}`}</p></div>
      <ul className="auto-list">{rows.map((r, i) => <li key={r.song.id} className={r.error ? 'failed' : r.out ? r.out.state === 'sure' ? 'sure' : 'check' : ''}>
        <span className="thumb"><Cover song={r.song} /></span><span className="what"><b>{r.song.artist} – {r.song.title}</b><small>{text(r, i)}</small>{i === at && <progress value={r.part} max={1} aria-label="Voortgang" />}</span>
        {!busy && (r.error || r.out) && <button onClick={() => onOpen(r.out?.song ?? r.song)}>{r.out && r.out.state !== 'unknown' ? 'Open' : 'Zelf doen'}</button>}</li>)}</ul>
    </main>)
}
