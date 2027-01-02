import { useEffect, useRef, useState } from 'react'
import { probe } from '../lib/auto'
import { clock } from '../lib/lyrics'
import type { Song, Source } from '../lib/types'
import { youtubeId } from '../lib/ultrastar'
import { findVideos, youtubeKey, type Found } from '../lib/youtubeSearch'
import { isVideo } from './AutoAdd'

/** The second version of a song, for singing without the singer. */
export function Karaoke({ song, onChange, onTry }: { song: Song; onChange(p: Partial<Song>): void; onTry(): void }) {
  const [link, setLink] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [found, setFound] = useState<Found[] | null>(null)
  const host = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const k = song.karaoke, id = youtubeId(link), own = song.source?.kind === 'file'
  const set = (p: Partial<NonNullable<Song['karaoke']>>) => k && onChange({ karaoke: { ...k, ...p } })

  /** Checks that it plays, and whether it is as long as the original. */
  const use = async (source: Source) => {
    setBusy(true); setFound(null); setMsg('Even testen…')
    try {
      const mine = await probe(source, host.current!, () => alive.current)
      const first = song.source && song.source.kind !== 'synth' ? await probe(song.source, host.current!, () => alive.current, song.id).catch(() => null) : null
      if (!alive.current) return
      onChange({ karaoke: { source, offset: song.offset, animated: source.kind === 'youtube' ? true : undefined } })
      setLink('')
      const d = first?.length && mine.length ? Math.round(mine.length - first.length) : 0
      setMsg([!mine.plays && 'Hij startte niet vanzelf tijdens de test.',
        Math.abs(d) > 3 ? `Let op: deze versie duurt ${clock(mine.length)}, het origineel ${clock(first!.length)}. De tekst loopt misschien niet overal gelijk.` : 'Gekoppeld.'].filter(Boolean).join(' '))
    } catch (e) { setMsg((e as Error).message) }
    setBusy(false)
  }
  const search = async () => {
    setBusy(true); setMsg('')
    try { const f = await findVideos(song.artist, `${song.title} karaoke`); setFound(f); if (!f.length) setMsg('Niets gevonden.') } catch (e) { setMsg((e as Error).message) }
    setBusy(false)
  }
  const soft = k?.source.kind === 'file' && k.source.soft
  return (
    <section className="box">
      <h3>Karaokeversie</h3>
      <p>{!k ? 'Nog geen. Met een karaokeversie kies je voor het zingen of je de artiest hoort.'
        : soft ? 'Je eigen bestand, met de zang zachter.' : k.source.kind === 'youtube' ? `YouTube: ${k.source.videoId}` : 'Een apart bestand van je pc.'}</p>
      {k ? <>
        <div className="row">
          <label className="inline">Verschuif tekst (s)<input aria-label="Karaoke verschuiving" type="number" step="0.05" value={k.offset} onChange={e => set({ offset: Number(e.target.value) || 0 })} /></label>
          <label className="inline">Toonhoogte<select aria-label="Karaoke toonhoogte" value={k.transpose ?? 0} onChange={e => set({ transpose: Number(e.target.value) })}>
            {Array.from({ length: 13 }, (_, i) => i - 6).map(n => <option key={n} value={n}>{n === 0 ? 'zelfde als origineel' : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'halve toon' : 'halve tonen'} ${n > 0 ? 'hoger' : 'lager'}`}</option>)}</select></label>
        </div>
        {k.source.kind === 'youtube' && <label className="check"><input type="checkbox" checked={k.animated ?? true} onChange={e => set({ animated: e.target.checked })} /> Animatie tonen, video klein (karaokevideo’s hebben vaak zelf tekst)</label>}
        <div className="row"><button onClick={onTry}>Probeer karaoke</button><button onClick={() => { onChange({ karaoke: undefined }); setMsg('') }}>Haal weg</button></div>
      </> : <>
        <div className="row">
          <input className="grow" aria-label="Karaokelink" placeholder="Plak een YouTube-link" value={link} disabled={busy} onChange={e => setLink(e.target.value)} />
          <button disabled={!id || busy} onClick={() => void use({ kind: 'youtube', videoId: id! })}>Koppel karaoke</button>
        </div>
        <div className="row">
          {youtubeKey() ? <button disabled={busy} onClick={() => void search()}>Zoek karaokeversies</button>
            : <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?${new URLSearchParams({ search_query: `${song.artist} ${song.title} karaoke` })}`}>Zoek op YouTube</a>}
          <label className="button">Kies een bestand<input hidden data-testid="karaoke-file" type="file" accept="audio/*,video/*" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void use({ kind: 'file', blob: f, isVideo: isVideo(f) }) }} /></label>
          {own && <button disabled={busy} onClick={() => { onChange({ karaoke: { source: { kind: 'file', isVideo: (song.source as { isVideo: boolean }).isVideo, soft: true }, offset: song.offset } }); setMsg('Werkt alleen bij stereo, en je blijft de zanger zachtjes horen.') }}>Zet de zang zachter</button>}
        </div>
        {found && found.length > 0 && <ul className="hits">{found.map(f => <li key={f.videoId}><button onClick={() => void use({ kind: 'youtube', videoId: f.videoId })}><b>{f.title}</b><span>{clock(f.length)}</span></button></li>)}</ul>}
      </>}
      <div className={`auto-run ${busy ? '' : 'idle'}`}><div className="host" ref={host} /></div>
      {msg && <p className="hint" role="status">{msg}</p>}
      {k && song.tracks.flat(2).every(n => n.pitch === null) && <p className="hint warn">Dit nummer heeft nog geen melodie. Zing eerst één keer het origineel, dan leert de app ze.</p>}
    </section>)
}
