import { useEffect, useRef, useState } from 'react'
import { openMedia, type Media } from '../lib/media'
import { fitOf, looksLikeLrc, parseLrc, plainTrack, rankLyrics, searchLyrics, splitVideoTitle, type LyricHit } from '../lib/lyrics'
import { saveSong } from '../lib/store'
import type { Song, Source } from '../lib/types'
import { decodeText, looksLikeUltrastar, newId, parseUltrastar, youtubeId } from '../lib/ultrastar'

const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|webm|mkv)$/i.test(f.name)
const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`
const base = (s: string) => s.split(/[\\/]/).pop()!.toLowerCase()

/** A whole UltraStar folder in one go; media is matched by the names inside each .txt. */
async function importFiles(files: File[]): Promise<{ songs: Song[]; failed: string[] }> {
  const songs: Song[] = [], failed: string[] = []
  const dir = (f: File) => f.webkitRelativePath.split('/').slice(0, -1).join('/')
  for (const f of files.filter(f => /\.txt$/i.test(f.name))) {
    try {
      const { song, audioFile, videoFile } = parseUltrastar(decodeText(await f.arrayBuffer()))
      const find = (name?: string) => name ? files.find(x => dir(x) === dir(f) && base(x.name) === base(name)) : undefined
      // Notes are timed on the audio file, so it wins over a video that may be cut differently.
      const own = find(audioFile) ?? find(videoFile)
      if (own) { song.source = { kind: 'file', blob: own, isVideo: isVideo(own) }; song.offset = 0 }
      await saveSong(song)
      songs.push(song)
    } catch (e) { failed.push(`${f.name}: ${(e as Error).message}`) }
  }
  return { songs, failed }
}

export function AddSong({ onSaved, onImported, onBack }: { onSaved(s: Song, needsTiming: boolean): void; onImported(): void; onBack(): void }) {
  const [link, setLink] = useState(''), [artist, setArtist] = useState(''), [title, setTitle] = useState('')
  const [text, setText] = useState(''), [hits, setHits] = useState<LyricHit[] | null>(null)
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const [file, setFile] = useState<File | null>(null), [length, setLength] = useState(0), [check, setCheck] = useState('')
  const preview = useRef<HTMLDivElement>(null)
  const id = youtubeId(link)
  const source: Source | null = file ? { kind: 'file', blob: file, isVideo: isVideo(file) } : id ? { kind: 'youtube', videoId: id } : null

  // Plays the source for a moment, silently: that shows whether it may play here at all,
  // and how long it is, which tells the right lyrics from the wrong ones.
  useEffect(() => {
    setLength(0); setCheck('')
    if (!source) return
    let stop = false, media: Media | null = null, timer = 0, tries = 0
    setCheck('Even testen…')
    const song: Song = { id: 'preview', title: '', artist: '', source, offset: 0, tracks: [], addedAt: 0 }
    const fail = (m: string) => { if (!stop) { stop = true; clearInterval(timer); setCheck(m) } }
    openMedia(song, preview.current!, fail).then(m => {
      if (stop) return m.destroy()
      media = m
      m.mute(); m.play()
      timer = window.setInterval(() => {
        const s = m.duration()
        if (s) setLength(s)
        if (m.title()) { const v = splitVideoTitle(m.title()); setTitle(t => t || v.title); setArtist(a => a || v.artist) }
        if (m.playing() && m.time() > 1) { m.pause(); clearInterval(timer); setCheck('Speelt goed af.') }
        else if (++tries > 40) { clearInterval(timer); setCheck('De video start niet vanzelf. Klik erop om te kijken of hij speelt.') }
      }, 300)
    }, e => fail((e as Error).message))
    return () => { stop = true; clearInterval(timer); media?.destroy() }
  }, [id, file]) // eslint-disable-line

  const changeLink = async (v: string) => {
    setLink(v); setMsg(''); setFile(null)
    const vid = youtubeId(v)
    if (!vid || title) return
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}`)
      if (!r.ok) return
      const s = splitVideoTitle((await r.json()).title)
      setTitle(t => t || s.title); setArtist(a => a || s.artist)
    } catch { /* The title is a convenience: it can be typed as well. */ }
  }
  const search = async () => {
    setBusy(true); setMsg(''); setHits(null)
    try { setHits(await searchLyrics(artist, title)) }
    catch { setMsg('De tekstendienst LRCLIB antwoordt niet. Je kunt de tekst ook zelf plakken.') }
    setBusy(false)
  }
  const save = async () => {
    try {
      let song: Song, timing = false
      if (looksLikeUltrastar(text)) {
        song = parseUltrastar(text).song
        if (source) song.source = source
        if (title) song.title = title
        if (artist) song.artist = artist
      } else {
        const lrc = looksLikeLrc(text)
        const track = lrc ? parseLrc(text) : plainTrack(text)
        if (!track.length) return setMsg('Voeg eerst een tekst toe.')
        timing = !lrc
        song = { id: newId(), title: title || 'Zonder titel', artist: artist || 'Onbekend', source, offset: 0, tracks: [track], addedAt: Date.now() }
      }
      await saveSong(song)
      onSaved(song, timing)
    } catch (e) { setMsg((e as Error).message) }
  }
  const take = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true)
    const { songs, failed } = await importFiles([...list])
    setBusy(false)
    setMsg(`${songs.length} nummer${songs.length === 1 ? '' : 's'} toegevoegd.${failed.length ? ` Mislukt: ${failed.join('; ')}` : ''}`)
    if (songs.length) onImported()
  }

  const kind = looksLikeUltrastar(text) ? 'UltraStar-tekst: timing en melodie zitten erin.'
    : looksLikeLrc(text) ? 'Tekst met timing: je kunt meteen zingen. De melodie zing je later in.'
    : text.trim() ? 'Tekst zonder timing: die tik je hierna mee met de muziek.' : ''
  return (
    <main className="narrow">
      <div className="head"><h1>Nieuw nummer</h1><button onClick={onBack}>Terug</button></div>
      <label>YouTube-link
        <input autoFocus value={link} placeholder="https://www.youtube.com/watch?v=…" onChange={e => void changeLink(e.target.value)} />
      </label>
      {link && !id && <p className="hint warn">Dit is geen YouTube-link.</p>}
      <div className="row"><span className="hint">Geen goede video?</span><label className="button">Kies een mp3 of video van je pc<input hidden data-testid="own" type="file" accept="audio/*,video/*" onChange={e => {
        const f = e.target.files?.[0]
        if (!f) return
        setLink(''); setFile(f)
        const s = splitVideoTitle(f.name.replace(/\.[^.]+$/, '')); setTitle(t => t || s.title); setArtist(a => a || s.artist)
      }} /></label></div>
      {source && <div className={`preview ${file && !isVideo(file) ? 'sound' : ''}`}><div className="host" ref={preview} />
        <p className="hint" role="note">{file && <b>{file.name}<br /></b>}{check}{length > 0 && ` Lengte ${clock(length)}.`}{file && !isVideo(file) && ' Je krijgt een geanimeerde achtergrond.'}</p></div>}
      <div className="two">
        <label>Artiest<input value={artist} onChange={e => setArtist(e.target.value)} /></label>
        <label>Titel<input value={title} onChange={e => setTitle(e.target.value)} /></label>
      </div>
      <div className="row">
        <button className={text ? '' : 'main'} disabled={!title || busy} onClick={() => void search()}>{busy ? 'Bezig…' : 'Zoek de tekst'}</button>
        {title && !source && <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?${new URLSearchParams({ search_query: `${artist} ${title} official video` })}`}>Zoek op YouTube</a>}
      </div>
      {hits && (hits.length ? <ul className="hits">{rankLyrics(hits, length).slice(0, 12).map(h => (
        <li key={h.id}><button onClick={() => { setText(h.syncedLyrics || h.plainLyrics || ''); setHits(null); setTitle(title || h.trackName); setArtist(artist || h.artistName) }}>
          <b>{h.artistName} – {h.trackName}</b>
          <span className={fitOf(h, length).startsWith('past') ? 'fits' : ''}>{fitOf(h, length)}{h.duration ? ` · ${clock(h.duration)}` : ''}</span>
        </button></li>))}</ul> : <p className="hint">Geen tekst gevonden. Plak hem hieronder.</p>)}
      <label>Tekst
        <textarea rows={10} value={text} onChange={e => setText(e.target.value)} placeholder="Plak hier een UltraStar-txt, een LRC met tijden, of gewoon de tekst." />
      </label>
      {kind && <p className="hint">{kind}</p>}
      {msg && <p className="hint warn" role="status">{msg}</p>}
      <div className="row end"><button className="main" disabled={!text.trim() || busy} onClick={() => void save()}>Bewaar</button></div>
      <section className="box">
        <h3>Heb je al een UltraStar-map?</h3>
        <p>Kies de map. Alle nummers met hun mp3 of video komen in één keer binnen.</p>
        <div className="row">
          <label className="button">Kies map<input hidden type="file" {...{ webkitdirectory: '' }} onChange={e => void take(e.target.files)} /></label>
          <label className="button">Kies losse bestanden<input hidden data-testid="files" type="file" multiple accept=".txt,audio/*,video/*" onChange={e => void take(e.target.files)} /></label>
        </div>
      </section>
    </main>
  )
}
