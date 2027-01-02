import { useMemo, useRef, useState } from 'react'
import { Cover, ModeIcon } from '../Art'
import { MODES } from '../lib/engine'
import { highScores, MAX_MICS, type Settings } from '../lib/store'
import { COLORS, type Mode, type Song } from '../lib/types'
import type { Act } from './Stage'

const tags = (s: Song) => [
  !s.source && 'geen video',
  s.check && 'nakijken',
  s.tracks.length > 1 && 'duet',
  s.karaoke && 'karaoke',
  s.tracks.flat(2).every(n => n.pitch === null) ? 'alleen ritme' : s.autoMelody && 'automatische melodie',
].filter(Boolean) as string[]

interface Props {
  songs: Song[]; settings: Settings; onSettings(s: Settings): void
  onSing(song: Song, acts: Act[], mode: Mode, short: boolean, karaoke: boolean): void; onEdit(s: Song): void; onAdd(): void; onMics(): void
}

export function Library({ songs, settings, onSettings, onSing, onEdit, onAdd, onMics }: Props) {
  const [q, setQ] = useState(''), [pick, setPick] = useState<Song | null>(null), [hotId, setHot] = useState('')
  const grid = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => songs.filter(s => `${s.artist} ${s.title}`.toLowerCase().includes(q.toLowerCase())), [songs, q])
  const ready = shown.filter(s => s.source)
  const hot = shown.find(s => s.id === hotId) ?? shown[0]
  const open = (s: Song) => s.source ? setPick(s) : onEdit(s)
  const arrows = (e: React.KeyboardEvent) => {
    const all = [...grid.current!.querySelectorAll<HTMLElement>('.song')], i = all.indexOf(document.activeElement as HTMLElement)
    const cols = all.filter(x => x.offsetTop === all[0].offsetTop).length
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key]
    if (i < 0 || !step || !all[i + step]) return
    e.preventDefault(); all[i + step].focus()
  }
  return (
    <main>
      <div className="head">
        <h1>Wat zingen we?</h1>
        <input type="search" placeholder="Zoek op titel of artiest" aria-label="Zoek" value={q} onChange={e => setQ(e.target.value)} />
        <button disabled={!ready.length} onClick={() => setPick(ready[Math.floor(Math.random() * ready.length)])}>Verras me</button>
        <button className="main" onClick={onAdd}>Nummer toevoegen</button>
      </div>
      {settings.mics[0].deviceId === 'default' && <div className="notice"><span>Nog geen micro’s gekozen. Dat duurt een halve minuut.</span><button className="main" onClick={onMics}>Kies je micro’s</button></div>}
      {hot && <section className="hero" key={hot.id}>
        <div className="hero-art"><Cover song={hot} big /></div>
        <div className="hero-text"><h2>{hot.title}</h2><p>{hot.artist}</p>
          <span className="tags">{tags(hot).map(t => <i key={t}>{t}</i>)}</span>
          {highScores(hot.id)[0] && <p className="record">Record: <b>{highScores(hot.id)[0].score}</b> door {highScores(hot.id)[0].name}</p>}
          <div className="row"><button className="main big" onClick={() => open(hot)}>{hot.source ? 'Zing dit' : 'Koppel een video'}</button><button onClick={() => onEdit(hot)}>Bewerk</button></div>
        </div></section>}
      <div className="grid" ref={grid} onKeyDown={arrows}>
        {shown.map(s => (
          <button className="song" key={s.id} aria-current={s === hot} onFocus={() => setHot(s.id)} onMouseEnter={() => setHot(s.id)} onClick={() => open(s)}>
            <Cover song={s} /><b>{s.title}</b><span>{s.artist}</span>
            <span className="tags">{tags(s).map(t => <i key={t}>{t}</i>)}</span>
          </button>
        ))}
      </div>
      {!shown.length && <p className="empty">Niets gevonden. Voeg het nummer zelf toe met een YouTube-link.</p>}
      {pick && <Setup song={pick} settings={settings} onSettings={onSettings} onClose={() => setPick(null)} onEdit={() => onEdit(pick)}
        onGo={(a, m, s, k) => onSing(pick, a, m, s, k)} />}
    </main>
  )
}

function Setup({ song, settings, onSettings, onClose, onEdit, onGo }: {
  song: Song; settings: Settings; onSettings(s: Settings): void; onClose(): void; onEdit(): void
  onGo(a: Act[], m: Mode, short: boolean, karaoke: boolean): void
}) {
  const max = Math.max(1, Math.min(MAX_MICS, settings.mics.length))
  const [count, setCount] = useState(Math.min(max, Math.max(1, song.tracks.length)))
  const [mode, setMode] = useState<Mode>('classic'), [short, setShort] = useState(false), [karaoke, setKaraoke] = useState(false)
  const [held, setHeld] = useState(() => settings.mics.map((_, i) => i))
  // Taking someone's mic hands them yours, so nobody ends up sharing one.
  const hold = (player: number, mic: number) => setHeld(h => h.map((m, i) => i === player ? mic : m === mic ? h[player] : m))
  const scores = highScores(song.id)
  const modes = (Object.keys(MODES) as Mode[]).filter(m => m !== 'pass' && (count > 1 || (m !== 'coop' && m !== 'race')))
  const active = modes.includes(mode) ? mode : 'classic'
  const go = () => onGo(Array.from({ length: count }, (_, i) => {
    const name = settings.names[i].trim() || `Speler ${i + 1}`
    return { names: [name], label: name, color: COLORS[i], mic: held[i] }
  }), active, short, karaoke)
  return (
    <div className="veil" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="card wide" role="dialog" aria-label={song.title}>
        <div className="setup-head"><Cover song={song} /><div><h2>{song.title}</h2><p>{song.artist}</p></div></div>
        <h3>Wie zingt?</h3>
        <div className="row">{Array.from({ length: max }, (_, i) => <button key={i} aria-pressed={count === i + 1} onClick={() => setCount(i + 1)}>{i + 1}</button>)}</div>
        <div className="row">{Array.from({ length: count }, (_, i) => (
          <div className="singer" key={i}><input aria-label={`Naam ${i + 1}`} style={{ borderColor: COLORS[i] }} value={settings.names[i]}
            onChange={e => onSettings({ ...settings, names: settings.names.map((n, j) => j === i ? e.target.value : n) })} />
            {max > 1 && <select aria-label={`Micro van speler ${i + 1}`} value={held[i]} onChange={e => hold(i, Number(e.target.value))}>
              {settings.mics.slice(0, max).map((m, j) => <option key={j} value={j}>{j + 1}. {m.label}</option>)}</select>}</div>))}
        </div>
        {max === 1 && <p className="hint">Er is één micro ingesteld. Meer spelers? Voeg ze toe bij Micro’s.</p>}
        <h3>Hoe?</h3>
        <div className="row">{modes.map(m => <button key={m} aria-pressed={active === m} onClick={() => setMode(m)}><ModeIcon mode={m} />{MODES[m].name}</button>)}</div>
        <p className="hint">{MODES[active].rule}</p>
        <h3>Met of zonder zang?</h3>
        {song.karaoke ? <div className="row"><button aria-pressed={!karaoke} onClick={() => setKaraoke(false)}>Origineel</button><button aria-pressed={karaoke} onClick={() => setKaraoke(true)}>Karaoke</button></div>
          : <p className="hint">Origineel, met zang. <button className="link" onClick={onEdit}>Karaokeversie toevoegen</button></p>}
        <label className="check"><input type="checkbox" checked={short} onChange={e => setShort(e.target.checked)} /> Korte versie (ruim een minuut)</label>
        {scores.length > 0 && <><h3>Beste scores</h3><ol className="scores">{scores.map((s, i) => <li key={i}><span>{s.name}</span><b>{s.score}</b></li>)}</ol></>}
        <div className="row end"><button onClick={onEdit}>Bewerk</button><button onClick={onClose}>Sluit</button><button className="main" onClick={go}>Zingen!</button></div>
      </div>
    </div>
  )
}
