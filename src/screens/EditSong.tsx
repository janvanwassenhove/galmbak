import { useEffect, useRef, useState } from 'react'
import { Cover, hasClip, Scene, sceneOf } from '../Art'
import { Dialog, Icon, Panel, Tabs } from '../ui'
import { Karaoke } from './Karaoke'
import { SCENES } from '../lib/backdrop'
import { drawStage } from '../lib/draw'
import { openMedia, type Media } from '../lib/media'
import { median, openMics } from '../lib/mics'
import { forgetLearnt, retimeLines } from '../lib/sync'
import { deleteSong, gateOf, saveSong, type Settings } from '../lib/store'
import type { Note, Song, Track } from '../lib/types'
import { toUltrastar, youtubeId } from '../lib/ultrastar'

type Job = 'lines' | 'tap' | 'melody'

export function EditSong({ song, settings, tapFirst, tab: first, onChange, onBack, onTry, onPrepare }: {
  tab?: string; song: Song; settings: Settings; tapFirst: boolean; onChange(s: Song): void; onBack(): void; onTry(s: Song, karaoke?: boolean): void; onPrepare(): void
}) {
  const [job, setJob] = useState<Job | null>(null), [link, setLink] = useState(''), [sure, setSure] = useState(false)
  const [tab, setTab] = useState(tapFirst ? 'text' : first ?? 'song')
  const own = song.addedAt > 0
  const change = (p: Partial<Song>) => { const s = { ...song, ...p }; void saveSong(s); onChange(s) }
  if (job) return <Record song={song} settings={settings} job={job} onBack={() => setJob(null)} onSave={tracks => {
    // New timing makes tones that were worked out from the old one worthless.
    const timed = job === 'lines' || job === 'tap'
    change(timed ? { ...forgetLearnt({ ...song, tracks }), synced: 'hand', check: undefined } : { tracks, autoMelody: undefined }); setJob(null)
  }} />
  const notes = song.tracks.flat(2), sung = notes.filter(n => n.pitch !== null).length
  const id = youtubeId(link)
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toUltrastar(song)], { type: 'text/plain' }))
    a.download = `${song.artist} - ${song.title}.txt`.replace(/[\\/:*?"<>|]/g, '')
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <main className="narrow">
      <div className="head"><button className="quiet" onClick={onBack}><Icon name="back" />Terug</button></div>
      <div className="edit-head"><Cover song={song} /><div><h1 tabIndex={-1}>{song.title}</h1><p className="lead">{song.artist}</p></div>
        {song.source && <button className="main big" onClick={() => onTry(song)}><Icon name="mic" />Zingen</button>}</div>
      {song.check && <div className="notice"><span><b>Nakijken:</b> {song.check} Zing een stukje en schuif met ← → als de tekst niet gelijk loopt.</span>
        <button onClick={() => onTry(song)}>Probeer</button><button className="main" onClick={() => change({ check: undefined, synced: 'hand' })}>Klopt</button></div>}
      <Tabs label="Onderdelen van dit nummer" at={tab} onAt={setTab} tabs={[['song', 'Nummer'], ['look', 'Achtergrond'], ['text', 'Tekst en melodie'], ['karaoke', 'Karaoke']]} />
      <Panel id={tab}>
      {tab === 'song' && <>
      <div className="two">
        <label>Artiest<input value={song.artist} onChange={e => change({ artist: e.target.value })} /></label>
        <label>Titel<input value={song.title} onChange={e => change({ title: e.target.value })} /></label>
      </div>
      <section className="box">
        <h2 className="sub">Video</h2>
        <p>{song.source?.kind === 'youtube' ? `YouTube: ${song.source.videoId}` : song.source?.kind === 'file' ? 'Een bestand van je pc.' : song.source ? 'Ingebouwd voorbeeld.' : 'Nog geen video gekoppeld.'}</p>
        <div className="row">
          <input className="grow" aria-label="Andere YouTube-link" placeholder="Plak een YouTube-link" value={link} onChange={e => setLink(e.target.value)} />
          <button disabled={!id} onClick={() => { change({ source: { kind: 'youtube', videoId: id! } }); setLink('') }}>Koppel</button>
        </div>
      </section>
      <div className="row end">
        {own && <button className="danger" onClick={() => sure ? void deleteSong(song.id).then(onBack) : setSure(true)}>{sure ? 'Zeker? Klik nog eens' : 'Verwijder'}</button>}
        <button onClick={download}>Exporteer als UltraStar</button>
      </div></>}
      {tab === 'look' && (song.source ? <>{song.source && <section className="box">
        <h2 className="sub">Achtergrond</h2>
        <div className="row">
          {(song.source.kind === 'youtube' || (song.source.kind === 'file' && song.source.isVideo)) &&
            <button aria-pressed={hasClip(song)} onClick={() => change({ animated: false })}>Originele video</button>}
          {SCENES.map((n, i) => <button key={n} aria-pressed={!hasClip(song) && sceneOf(song) === i} onClick={() => change({ animated: true, scene: i })}>{n}</button>)}
        </div>
        {!hasClip(song) && <div className="scene-preview"><Scene song={song} /></div>}
        {song.animated && song.source.kind === 'youtube' && <p className="hint">De YouTube-video blijft klein in beeld: daar komt het geluid vandaan.</p>}
      </section>}</> : <p className="hint box">Koppel eerst een video bij Nummer.</p>)}
      {tab === 'karaoke' && (song.source ? <Karaoke song={song} onChange={change} onTry={() => onTry(song, true)} /> : <p className="hint box">Koppel eerst een video bij Nummer.</p>)}
      {tab === 'text' && (song.source ? <>
        <section className="box">
          <h2 className="sub">Loopt de tekst niet gelijk?</h2>
          <ul className="help">{song.source.kind !== 'synth' && <li><b>Automatisch:</b> de app luistert en zet de tekst zelf op zijn plaats.</li>}<li><b>Overal evenveel te vroeg of te laat:</b> zing het nummer en druk op <kbd>T</kbd>. Eén druk zet alles gelijk.</li>
            <li><b>Eerst juist, later niet meer:</b> zet elke regel apart gelijk. Dat duurt één keer het nummer.</li></ul>
          <div className="row">{song.source.kind !== 'synth' && <button className="main" onClick={onPrepare}>Zet automatisch juist</button>}<button onClick={() => onTry(song)}>Zing en zet gelijk</button><button onClick={() => setJob('lines')}>Zet per regel gelijk</button></div>
        </section>
        <section className={`box ${tapFirst ? 'next' : ''}`}>
          <h2 className="sub">Per lettergreep</h2>
          <p>{tapFirst ? 'Deze tekst heeft nog geen timing. Tik één keer mee met de muziek.' : 'Loopt de tekst niet per lettergreep mee? Tik hem opnieuw in.'}</p>
          <div className="row">
            <button className={tapFirst ? 'main' : ''} onClick={() => setJob('tap')}>Tik de timing mee</button>
            <label className="inline">Verschuif tekst (s)
              <input type="number" step="0.05" value={song.offset} onChange={e => change({ offset: Number(e.target.value) || 0, synced: 'hand' })} /></label>
          </div>
        </section>
        <section className="box">
          <h2 className="sub">Melodie</h2>
          <p>{sung ? `${sung} van ${notes.length} lettergrepen hebben een toon.` : 'Nog geen melodie: nu telt alleen of je op het juiste moment zingt.'} </p>
          <p className="hint">De app kan de melodie uit de muziek halen. Dat is een experiment: het werkt alleen als er gezongen wordt, dus niet met een karaokeversie, en er blijven fouten in. Voorzingen is juister.</p>
          <div className="row">
            {song.source.kind !== 'synth' && <button onClick={onPrepare}>Laat de app de melodie leren</button>}
            <button onClick={() => setJob('melody')}>Zing de melodie in</button>
            {sung > 0 && <button onClick={() => change({ autoMelody: false, tracks: song.tracks.map(t => t.map(l => l.map(n => ({ ...n, pitch: null })))) })}>Wis melodie</button>}
          </div>
        </section>
      </> : <p className="hint box">Koppel eerst een video bij Nummer.</p>)}
      </Panel>
    </main>
  )
}

/** Plays the song once while timing is tapped, or while a voice fills in the tones. */
function Record({ song, settings, job, onSave, onBack }: { song: Song; settings: Settings; job: Job; onSave(t: Track[]): void; onBack(): void }) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const media = useRef<Media | null>(null)
  const [part, setPart] = useState(0)
  const [notes, setNotes] = useState<Note[]>(() => song.tracks[0].flat().map(n => ({ ...n })))
  const at = useRef(0), held = useRef<number | null>(null)
  const samples = useRef<Map<number, number[]>>(new Map())
  const [cursor, setCursor] = useState(0), [error, setError] = useState(''), [filled, setFilled] = useState(0)
  const track = song.tracks[part]
  const live = useRef(notes); live.current = notes

  useEffect(() => {
    let stop = false, raf = 0, close = () => {}
    void (async () => {
      try {
        const mics = job === 'melody' ? await openMics([settings.mics[0]]) : null
        if (mics) close = mics.close
        if (stop) return close()
        const m = await openMedia(song, host.current!, setError)
        if (stop) return m.destroy()
        media.current = m
        m.play()
        const frame = () => {
          if (stop) return
          raf = requestAnimationFrame(frame)
          const t = m.time() - song.offset
          if (mics && m.playing()) {
            const h = mics.mics[0].hear(gateOf(settings, 0)), sung = t - settings.latency
            const i = live.current.findIndex(n => sung >= n.t && sung < n.t + n.d)
            if (i >= 0 && h.midi !== null) {
              const list = samples.current.get(i) ?? []
              list.push(h.midi)
              samples.current.set(i, list)
              if (list.length === 4) setFilled(f => f + 1)
            }
          }
          if (canvas.current) drawStage(canvas.current, [{ track, lanes: [] }], t, 'classic')
        }
        frame()
      } catch (e) { close(); if (!stop) setError((e as Error).message) }
    })()
    return () => { stop = true; cancelAnimationFrame(raf); close(); media.current?.destroy(); media.current = null }
  }, [part]) // eslint-disable-line

  // Tapped times are only rhythm of the hand: no mic involved, so no mic delay either.
  const now = () => media.current!.time() - song.offset
  const lineTimes = useRef<(number | null)[]>([])
  const pressLine = () => {
    if (!media.current?.playing() || cursor >= track.length) return
    lineTimes.current[cursor] = now(); setCursor(cursor + 1)
  }
  const down = () => { if (held.current !== null || at.current >= live.current.length || !media.current?.playing()) return; held.current = now() }
  const up = () => {
    if (held.current === null) return
    const i = at.current, t = held.current, d = Math.max(0.08, now() - t)
    held.current = null
    setNotes(ns => ns.map((n, j) => j === i ? { ...n, t, d } : n))
    at.current = i + 1; setCursor(i + 1)
  }
  const starts = track.map((_, i) => track.slice(0, i).reduce((s, l) => s + l.length, 0))
  const line = Math.max(0, starts.findLastIndex(s => s <= Math.min(cursor, notes.length - 1)))
  const back = () => {
    const l = cursor > starts[line] ? line : Math.max(0, line - 1)
    const i = starts[l]
    media.current?.seek((i ? live.current[i - 1].t : live.current[0].t) - 2 + song.offset)
    held.current = null; at.current = i; setCursor(i)
  }
  useEffect(() => {
    if (job === 'lines') {
      const key = (e: KeyboardEvent) => {
        if (e.key === ' ' && !e.repeat) { e.preventDefault(); pressLine() }
        else if (e.key === 'Backspace') { e.preventDefault(); backLine() }
      }
      addEventListener('keydown', key)
      return () => removeEventListener('keydown', key)
    }
    if (job !== 'tap') return
    const kd = (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); if (!e.repeat) down() } else if (e.key === 'Backspace') { e.preventDefault(); back() } }
    const ku = (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); up() } }
    addEventListener('keydown', kd); addEventListener('keyup', ku)
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku) }
  })

  const backLine = () => {
    const to = Math.max(0, cursor - 1), before = lineTimes.current[to - 1]
    media.current?.seek((before ?? (lineTimes.current[to] ?? track[to][0].t) - 3) + song.offset)
    lineTimes.current.length = to; setCursor(to)
  }
  const finish = () => {
    if (job === 'lines') return onSave(song.tracks.map((t, i) => i === part ? retimeLines(t, lineTimes.current) : t))
    let out = notes
    if (job === 'tap') {
      // Untouched syllables after the last tap move along with it, so the song stays in order.
      const last = at.current
      if (last > 0 && last < out.length) {
        const shift = out[last - 1].t + out[last - 1].d + 0.1 - track.flat()[last].t
        out = out.map((n, i) => i >= last ? { ...n, t: n.t + Math.max(0, shift) } : n)
      }
      // A tap held too long must not run into the next syllable.
      out = out.map((n, i) => out[i + 1] && n.t + n.d > out[i + 1].t ? { ...n, d: Math.max(0.05, out[i + 1].t - n.t) } : n)
    } else {
      out = out.map((n, i) => {
        const s = samples.current.get(i)
        return s && s.length >= 4 ? { ...n, pitch: Math.round(median(s)), type: n.type === 'rap' ? 'normal' : n.type } : n
      })
    }
    const tracks = song.tracks.map((t, i) => i === part ? starts.map((s, j) => out.slice(s, s + track[j].length)) : t)
    onSave(tracks)
  }
  const choose = (i: number) => { samples.current.clear(); setFilled(0); at.current = 0; lineTimes.current = []; setCursor(0); setNotes(song.tracks[i].flat().map(n => ({ ...n }))); setPart(i) }

  return (
    <div className="stage">
      <div className="stage-top single"><div className={`screen ${song.source?.kind}`}><div className="host" ref={host} />
        {song.source?.kind !== 'youtube' && <div className="title-card"><Cover song={song} big /><h2>{song.title}</h2></div>}</div></div>
      {job === 'lines' ? <div className="tap" data-testid="lines" onPointerDown={pressLine}>
        <p className="tap-next">Druk op spatie bij het eerste woord van:</p><p className="tap-line">{track[cursor]?.map(n => n.text).join('').trim() ?? 'Klaar!'}</p>
        <p className="tap-next">{track[cursor + 1]?.map(n => n.text).join('').trim() ?? ''}</p></div>
        : job !== 'tap' ? <canvas className="notes" ref={canvas} /> : (
        <div className="tap" data-testid="tap" onPointerDown={down} onPointerUp={up}>
          <p className="tap-line">{track[line].map((n, i) => {
            const k = starts[line] + i
            return <span key={k} className={k < cursor ? 'past' : k === cursor ? 'now' : ''}>{n.text}</span>
          })}</p>
          <p className="tap-next">{track[line + 1]?.map(n => n.text).join('') ?? ''}</p>
        </div>)}
      <div className="stage-bar">
        <span><b>{job === 'tap' || job === 'lines' ? 'Timing' : 'Melodie'}</b> {job === 'lines' ? `Backspace: vorige regel opnieuw. ${cursor}/${track.length} regels. Je mag vroeger bewaren: de rest schuift mee.` : job === 'tap'
          ? `Houd spatie in zolang je een lettergreep hoort. Backspace: regel opnieuw. ${cursor}/${notes.length}`
          : `Zing mee, liefst met hoofdtelefoon. ${filled}/${notes.length} lettergrepen gehoord.`}</span>
        {song.tracks.length > 1 && song.tracks.map((_, i) => <button key={i} aria-pressed={part === i} onClick={() => choose(i)}>Stem {i + 1}</button>)}
        {job === 'tap' && <button onClick={back}>Regel opnieuw</button>}
        <button onClick={onBack}>Annuleer</button>
        <button className="main" disabled={job === 'tap' || job === 'lines' ? !cursor : !filled} onClick={finish}>Bewaar</button>
      </div>
      {error && <Dialog alert label="Dat lukt niet" onClose={onBack}><h2>Dat lukt niet</h2><p>{error}</p><button className="main" onClick={onBack}>Terug</button></Dialog>}
    </div>
  )
}
