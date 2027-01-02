import { useEffect, useRef, useState } from 'react'
import { addOne, parseTitleLine, type Job, type Outcome } from '../lib/auto'
import { playlistVideos } from '../lib/media'
import { loadSongs, saveSong } from '../lib/store'
import { FilePick } from '../ui'
import { albumFirst, setAlbumFirst, setYoutubeKey, youtubeKey } from '../lib/youtubeSearch'
import type { Song } from '../lib/types'
import { playlistId, youtubeId } from '../lib/ultrastar'

export const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|webm|mkv)$/i.test(f.name)

interface Row { job: Job; name: string; out?: Outcome }

export function AutoAdd({ onSaved, onOpen, onManual, onPrepare }: { onPrepare(): void; onSaved(): void; onOpen(s: Song): void; onManual(job: Job, artist: string, title: string): void }) {
  const [text, setText] = useState(''), [rows, setRows] = useState<Row[]>([]), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [key, setKey] = useState(youtubeKey), [album, setAlbum] = useState(albumFirst)
  const host = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const run = async (files: File[]) => {
    setBusy(true); setMsg(''); setRows([])
    try {
      const ids: string[] = [], titles: Job[] = [], unknown: string[] = []
      if (!files.length) for (const line of text.split(/\r?\n/)) {
        const links = line.match(/(?:https?:\/\/|www\.|youtu\.be\/)\S+/g)
        if (!links) { const t = parseTitleLine(line); if (t) titles.push({ kind: 'title', ...t }); continue }
        for (const part of links) {
          const list = playlistId(part), id = youtubeId(part)
          if (list) { setMsg('Afspeellijst ophalen…'); ids.push(...await playlistVideos(host.current!, list)); setMsg('') }
          else if (id) ids.push(id)
          else unknown.push(part)
        }
      }
      const have = new Set((await loadSongs()).flatMap(s => s.source?.kind === 'youtube' ? [s.source.videoId] : []))
      const fresh = [...new Set(ids)].filter(i => !have.has(i)), known = new Set(ids).size - fresh.length
      const jobs: Job[] = files.length ? files.map(file => ({ kind: 'file', file, isVideo: isVideo(file) })) : [...fresh.map((videoId): Job => ({ kind: 'link', videoId })), ...titles]
      const notes = [known && `${known} stond${known > 1 ? 'en' : ''} er al in.`, unknown.length && `Geen YouTube-link: ${unknown.join(', ')}.`].filter(Boolean)
      if (!jobs.length && !notes.length) notes.push('Hier staat geen link of titel in.')
      setMsg(notes.join(' '))
      setRows(jobs.map(job => ({ job, name: job.kind === 'file' ? job.file.name : job.kind === 'link' ? job.videoId : [job.artist, job.title].filter(Boolean).join(' – ') })))
      // One at a time: every video has to play for a moment.
      for (let i = 0; i < jobs.length && alive.current; i++) {
        const set = (p: Partial<Row>) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...p } : r))
        let out = await addOne(jobs[i], host.current!, () => alive.current, name => set({ name }))
        if (!alive.current) return
        if (out.state !== 'failed') {
          try { await saveSong(out.song); onSaved() } catch (e) { out = { state: 'failed', why: (e as Error).message, artist: out.song.artist, title: out.song.title } }
        }
        set({ out })
      }
      if (!files.length) setText('')
    } catch (e) { setMsg((e as Error).message) }
    setBusy(false)
  }
  const done = rows.filter(r => r.out).length, count = (s: Outcome['state']) => rows.filter(r => r.out?.state === s).length
  return (
    <section className="auto box" aria-label="Automatisch toevoegen">
      <label>Plak YouTube-links, een afspeellijst of een lijst met titels
        <textarea autoFocus rows={5} value={text} disabled={busy} onChange={e => setText(e.target.value)} placeholder={'https://www.youtube.com/watch?v=…\nhttps://www.youtube.com/playlist?list=…\nABBA - Waterloo\nStromae - Papaoutai'} /></label>
      <div className="row">
        <button className="main big" disabled={busy || !text.trim()} onClick={() => void run([])}>{busy ? `Bezig… ${done}/${rows.length || '?'}` : 'Voeg automatisch toe'}</button>
        <FilePick multiple disabled={busy} data-testid="auto-files" accept="audio/*,video/*" onFiles={f => void run(f)}>Of kies mp3’s en video’s</FilePick>
      </div>
      <details><summary>Titels zonder link: {key ? 'zoeksleutel ingesteld' : 'eenmalig een gratis zoeksleutel nodig'}</summary>
        <p>Met een sleutel zoekt de app zelf de video bij elke titel, tot ongeveer 100 per dag.</p>
        <ol><li>Open <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">YouTube Data API v3</a> in Google Cloud, maak een project en klik Enable.</li>
          <li>Ga naar <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a> en kies Create credentials → API key. Beperk de sleutel tot YouTube Data API v3.</li><li>Plak hem hier. Hij blijft op deze pc.</li></ol>
        <input aria-label="Zoeksleutel" type="password" autoComplete="off" value={key} onChange={e => { setKey(e.target.value); setYoutubeKey(e.target.value) }} /></details>
      {key && <label className="check"><input type="checkbox" checked={album} onChange={e => { setAlbum(e.target.checked); setAlbumFirst(e.target.checked) }} /><span><b>Liever een juiste tekst dan de clip</b><small>Kiest bij titels de albumopname. De tekst loopt dan meestal meteen gelijk; je ziet een animatie in plaats van de videoclip.</small></span></label>}
      {msg && <p className="hint" role="status">{msg}</p>}
      <div className={`auto-run ${busy ? '' : 'idle'}`}>
        <div className="host" ref={host} />
        <p className="hint">Elk nummer speelt even stil af, om te zien of het hier mag spelen en hoe lang het duurt.</p>
      </div>
      {rows.length > 0 && <>
        {!busy && <p><b>{count('sure')} klaar</b>{count('check') > 0 && `, ${count('check')} na te kijken`}{count('failed') > 0 && `, ${count('failed')} niet gelukt`}.</p>}
        {!busy && rows.some(r => r.job.kind !== 'file' && r.out && r.out.state !== 'failed') && <div className="notice"><span><b>Nog één stap:</b> laat de app de tekst gelijkzetten met de video en de melodie leren.</span><button className="main" onClick={onPrepare}>Zet alles juist</button></div>}
        <ul className="auto-list">{rows.map((r, i) => <li key={i} className={r.out?.state ?? 'wait'}>
          <span className="state">{!r.out ? (i === done && busy ? 'Bezig…' : 'Wacht') : { sure: 'Klaar', check: 'Nakijken', failed: 'Niet gelukt' }[r.out.state]}</span>
          <span className="what"><b>{r.out && r.out.state !== 'failed' ? `${r.out.song.artist} – ${r.out.song.title}` : r.name}</b>{r.out?.why && <small>{r.out.why}</small>}</span>
          {!busy && r.out && (r.out.state === 'failed'
            ? <span className="row">{r.job.kind === 'title' && <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?${new URLSearchParams({ search_query: `${r.job.artist} ${r.job.title}` })}`}>Zoek video</a>}<button onClick={() => { const o = r.out as Extract<Outcome, { state: 'failed' }>; onManual(r.job, o.artist, o.title) }}>Zelf doen</button></span>
            : <button onClick={() => onOpen((r.out as { song: Song }).song)}>{r.out.state === 'check' ? 'Kijk na' : 'Open'}</button>)}
        </li>)}</ul></>}
    </section>)
}
