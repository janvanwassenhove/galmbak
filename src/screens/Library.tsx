import { useMemo, useRef, useState } from 'react'
import { Cover, ModeIcon } from '../Art'
import { MODES } from '../lib/engine'
import { needsSync } from '../lib/learn'
import { hasSung, highScores, MAX_MICS, type Settings } from '../lib/store'
import { COLORS, type Mode, type Song } from '../lib/types'
import { Dialog, Icon, Mark } from '../ui'
import { Crate } from './Crate'
import type { Act } from './Stage'

const noTones = (s: Song) => s.tracks.flat(2).every(n => n.pitch === null)
const tags = (s: Song) => [
  !s.source && 'geen video',
  s.check && 'nakijken',
  s.tracks.length > 1 && 'duet',
  s.karaoke && 'karaoke',
  noTones(s) ? 'alleen ritme' : s.autoMelody && 'automatische melodie',
].filter(Boolean) as string[]

const FILTERS: [string, string, (s: Song) => boolean][] = [
  ['all', 'Alles', () => true], ['tones', 'Met melodie', s => !noTones(s)], ['karaoke', 'Karaoke', s => !!s.karaoke],
  ['duet', 'Duetten', s => s.tracks.length > 1], ['check', 'Nog te doen', s => !!s.check || !s.source],
]
const SORTS: Record<string, [string, (a: Song, b: Song) => number]> = {
  artist: ['Artiest', (a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)],
  title: ['Titel', (a, b) => a.title.localeCompare(b.title)],
  new: ['Nieuwste eerst', (a, b) => b.addedAt - a.addedAt],
}

interface Props {
  songs: Song[]; settings: Settings; onSettings(s: Settings): void; onSing(song: Song, acts: Act[], mode: Mode, short: boolean, karaoke: boolean): void
  onEdit(s: Song, tab?: string): void; onAdd(): void; onMics(): void; onParty(): void; onPrepare(s: Song[]): void; onRemove(s: Song[]): Promise<void>
}

export function Library({ songs, settings, onSettings, onSing, onEdit, onAdd, onMics, onParty, onPrepare, onRemove }: Props) {
  const [q, setQ] = useState(''), [pick, setPick] = useState<Song | null>(null), [hotId, setHot] = useState('')
  const [filter, setFilter] = useState('all'), [sort, setSort] = useState('artist')
  const [chosen, setChosen] = useState<string[] | null>(null), [asking, setAsking] = useState(false)
  const grid = useRef<HTMLUListElement>(null), hover = useRef(0)
  const shown = useMemo(() => songs.filter(s => `${s.artist} ${s.title}`.toLowerCase().includes(q.trim().toLowerCase()) && FILTERS.find(f => f[0] === filter)![2](s)).sort(SORTS[sort][1]), [songs, q, filter, sort])
  const ready = shown.filter(s => s.source)
  const hot = shown.find(s => s.id === hotId) ?? shown[0]
  const record = hot && highScores(hot.id)[0]
  const crate = shown.length >= 4
  const mark = (id: string) => setChosen(c => c && (c.includes(id) ? c.filter(x => x !== id) : [...c, id]))
  const gone = songs.filter(s => chosen?.includes(s.id))
  const open = (s: Song) => s.source ? setPick(s) : onEdit(s)
  const arrows = (e: React.KeyboardEvent) => {
    const all = [...grid.current!.querySelectorAll<HTMLElement>('.song')], i = all.indexOf(document.activeElement as HTMLElement)
    const cols = all.filter(x => x.getBoundingClientRect().top === all[0].getBoundingClientRect().top).length
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key]
    if (i < 0 || !step || !all[i + step]) return
    e.preventDefault(); all[i + step].focus()
  }
  const steps: [boolean, string, string, () => void][] = [
    [settings.mics[0].deviceId !== 'default', 'Kies je micro’s', 'De app herkent ze vanzelf.', onMics],
    [hasSung(), 'Zing een proefnummer', 'Ode an die Freude zit er al in.', () => setPick(songs.find(s => s.id === 'demo-freude') ?? songs[0])],
    [songs.some(s => s.addedAt > 0), 'Voeg je eigen nummers toe', 'Plak een YouTube-link of een lijst.', onAdd],
  ]
  const loose = songs.filter(needsSync)
  const todo = steps.filter(s => !s[0]).length
  return (
    <main className="home">
      {hot && crate && <section className="crate-hero" aria-label="Platenbak">
        <h1 tabIndex={-1}>Wat zingen we?</h1>
        <Crate songs={shown} at={shown.indexOf(hot)} onAt={i => setHot(shown[i].id)} onPlay={open} />
        <div className="now"><h2 aria-live="polite">{hot.title}</h2><p className="artist">{hot.artist}</p>
          <p className="tags">{tags(hot).map(t => <span key={t}>{t}</span>)}{record && <span className="best"><Icon name="trophy" />{record.score} door {record.name}</span>}</p>
          <div className="row center"><button className="main big" onClick={() => open(hot)}><Icon name="play" />{hot.source ? 'Zing dit' : 'Koppel een video'}</button>
            <button className="big" onClick={() => onEdit(hot)}><Icon name="edit" />Bewerk</button></div></div></section>}
      {hot && !crate && <section className="hero" aria-label={`Uitgelicht: ${hot.title}`}>
        <div className="hero-art" key={hot.id}><Cover song={hot} big /></div>
        <div className="hero-text">
          <h1 tabIndex={-1}>Wat zingen we?</h1>
          <h2>{hot.title}</h2><p className="artist">{hot.artist}</p>
          <p className="tags">{tags(hot).map(t => <span key={t}>{t}</span>)}</p>
          <p className="record">{record ? <><Icon name="trophy" /> Record: <b>{record.score}</b> door {record.name}</> : 'Nog geen record. Zet jij het eerste?'}</p>
          <div className="row"><button className="main big" onClick={() => open(hot)}><Icon name="play" />{hot.source ? 'Zing dit' : 'Koppel een video'}</button>
            <button className="big" onClick={() => onEdit(hot)}><Icon name="edit" />Bewerk</button></div>
        </div></section>}
      {!hot && <h1 tabIndex={-1}>Wat zingen we?</h1>}

      {todo > 0 && !settings.started && <section className="start" aria-labelledby="start-title">
        <div className="start-head"><h2 id="start-title">Klaar in drie stappen</h2><button className="quiet" onClick={() => onSettings({ ...settings, started: true })}>Verberg</button></div>
        <ol>{steps.map(([done, title, text, go], i) => <li key={title} className={done ? 'done' : ''}>
          <span className="num" aria-hidden>{done ? <Icon name="check" /> : i + 1}</span><span><b>{title}</b><small>{done ? 'Klaar' : text}</small></span>
          {!done && <button className={steps.findIndex(s => !s[0]) === i ? 'main' : ''} onClick={go} aria-label={title}>Start</button>}</li>)}</ol>
      </section>}

      {loose.length > 0 && <div className="notice"><span><b>{loose.length === 1 ? 'Eén nummer is' : `${loose.length} nummers zijn`} nog niet nagekeken.</b> De app kan de tekst zelf gelijkzetten en de melodie leren.</span><button className="main" onClick={() => onPrepare(loose)}>Zet alles juist</button></div>}

      <section className="tiles" aria-label="Snel starten">
        <button className="tile a" onClick={onParty}><Icon name="party" /><b>Feest met ploegen</b><span>Rondes, opdrachten en jokers</span></button>
        <button className="tile b" disabled={!ready.length} onClick={() => setPick(ready[Math.floor(Math.random() * ready.length)])}><Icon name="dice" /><b>Verras me</b><span>De app kiest een nummer</span></button>
        <button className="tile c" onClick={onAdd}><Icon name="plus" /><b>Nummers toevoegen</b><span>Links, lijsten of je eigen mp3’s</span></button>
      </section>

      <section aria-labelledby="all-title">
        <div className="bar">
          <h2 id="all-title">Jouw nummers</h2>
          <div className="search"><Icon name="search" /><input type="search" placeholder="Titel of artiest" aria-label="Zoek een nummer" value={q} onChange={e => setQ(e.target.value)} /></div>
          <label className="inline">Sorteer op<select value={sort} onChange={e => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <button aria-pressed={!!chosen} onClick={() => setChosen(chosen ? null : [])}>{chosen ? 'Klaar' : 'Kies om te verwijderen'}</button>
        </div>
        {chosen && <div className="notice"><span role="status">{chosen.length ? `${chosen.length} gekozen` : 'Klik op de nummers die weg mogen.'}</span>
          <button onClick={() => setChosen(chosen.length === shown.length ? [] : shown.map(s => s.id))}>{chosen.length === shown.length ? 'Kies niets' : 'Kies alles'}</button>
          <button className="danger" disabled={!chosen.length} onClick={() => setAsking(true)}>Verwijder {chosen.length || ''}</button></div>}
        <div className="chips" role="group" aria-label="Filter">{FILTERS.filter(f => f[0] === 'all' || f[0] === filter || songs.some(f[2])).map(([id, name, f]) =>
          <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{name} <small>{songs.filter(f).length}</small></button>)}</div>
        <p className="sr" role="status">{q ? `${shown.length} nummers gevonden` : ''}</p>
        <ul className="grid" ref={grid} onKeyDown={arrows}>
          {shown.map(s => <li key={s.id}>
            <button className={`song ${chosen?.includes(s.id) ? 'chosen' : ''}`} aria-current={s === hot || undefined} aria-pressed={chosen ? chosen.includes(s.id) : undefined} onFocus={() => { if (!chosen) setHot(s.id) }}
              onMouseEnter={() => { clearTimeout(hover.current); if (!crate && !chosen) hover.current = window.setTimeout(() => setHot(s.id), 180) }} onMouseLeave={() => clearTimeout(hover.current)} onClick={() => chosen ? mark(s.id) : open(s)}>
              <span className="art"><Cover song={s} /><span className="go"><Icon name={chosen ? 'check' : s.source ? 'play' : 'edit'} /></span></span>
              <b>{s.title}</b><span>{s.artist}</span><span className="tags">{tags(s).map(t => <span key={t}>{t}</span>)}</span>
            </button></li>)}
        </ul>
        {!shown.length && <div className="empty"><p>{q ? `Niets gevonden voor “${q}”.` : 'Hier staat nog niets.'}</p><button className="main" onClick={onAdd}><Icon name="plus" />Nummers toevoegen</button></div>}
      </section>
      {asking && <Dialog alert label="Nummers verwijderen" onClose={() => setAsking(false)}>
        <h2>{gone.length === 1 ? `“${gone[0].title}” verwijderen?` : `${gone.length} nummers verwijderen?`}</h2>
        <p>Ook de melodie, de gelijkgezette tekst en een bewaard bestand gaan weg. Dit kan niet ongedaan gemaakt worden.</p>
        <div className="row end"><button data-first onClick={() => setAsking(false)}>Annuleer</button>
          <button className="danger" onClick={() => { setAsking(false); setChosen(null); void onRemove(gone) }}>Verwijder</button></div></Dialog>}
      {pick && <Setup song={pick} settings={settings} onSettings={onSettings} onClose={() => setPick(null)} onEdit={tab => onEdit(pick, tab)} onMics={onMics}
        onGo={(a, m, s, k) => onSing(pick, a, m, s, k)} />}
    </main>
  )
}

function Setup({ song, settings, onSettings, onClose, onEdit, onMics, onGo }: {
  song: Song; settings: Settings; onSettings(s: Settings): void; onClose(): void; onEdit(tab?: string): void; onMics(): void
  onGo(a: Act[], m: Mode, short: boolean, karaoke: boolean): void
}) {
  const max = Math.max(1, Math.min(MAX_MICS, settings.mics.length))
  const [count, setCount] = useState(Math.min(max, Math.max(1, song.tracks.length)))
  const [mode, setMode] = useState<Mode>('classic'), [short, setShort] = useState(false), [karaoke, setKaraoke] = useState(false)
  const [held, setHeld] = useState(() => settings.mics.map((_, i) => i))
  // Taking someone's mic hands them yours, so nobody ends up sharing one.
  const hold = (player: number, mic: number) => setHeld(h => h.map((m, i) => i === player ? mic : m === mic ? h[player] : m))
  const scores = highScores(song.id)
  const modes = (Object.keys(MODES) as Mode[]).filter(m => m !== 'pass' && m !== 'mix' && (count > 1 || (m !== 'coop' && m !== 'race')))
  const active = modes.includes(mode) ? mode : 'classic'
  const go = () => onGo(Array.from({ length: count }, (_, i) => {
    const name = settings.names[i].trim() || `Speler ${i + 1}`
    return { names: [name], label: name, color: COLORS[i], mic: held[i] }
  }), active, short, karaoke)
  return (
    <Dialog label={`${song.title} zingen`} className="setup" onClose={onClose}>
      <button className="x" aria-label="Sluit" onClick={onClose}><Icon name="close" /></button>
      <div className="setup-side"><Cover song={song} /><h2>{song.title}</h2><p>{song.artist}</p>
        {scores.length > 0 && <><h3>Beste scores</h3><ol className="scores">{scores.map((s, i) => <li key={i}><span>{s.name}</span><b>{s.score}</b></li>)}</ol></>}
        <button className="quiet" onClick={() => onEdit()}><Icon name="edit" />Bewerk</button></div>
      <div className="setup-main">
        <h3 id="who">Wie zingt?</h3>
        {max > 1 && <div className="seg" role="group" aria-labelledby="who">{Array.from({ length: max }, (_, i) => <button key={i} aria-label={`${i + 1} ${i ? 'spelers' : 'speler'}`} aria-pressed={count === i + 1} onClick={() => setCount(i + 1)}>{i + 1}</button>)}</div>}
        <div className="players">{Array.from({ length: count }, (_, i) => (
          <div className="player" key={i} style={{ '--c': COLORS[i] } as React.CSSProperties}><Mark color={COLORS[i]} /><input aria-label={`Naam ${i + 1}`} value={settings.names[i]}
            onChange={e => onSettings({ ...settings, names: settings.names.map((n, j) => j === i ? e.target.value : n) })} />
            {max > 1 && <select aria-label={`Micro van speler ${i + 1}`} value={held[i]} onChange={e => hold(i, Number(e.target.value))}>
              {settings.mics.slice(0, max).map((m, j) => <option key={j} value={j}>{j + 1}. {m.label}</option>)}</select>}</div>))}
        </div>
        {max === 1 && <p className="hint">Er is één micro ingesteld. <button className="link" onClick={onMics}>Meer micro’s toevoegen</button></p>}
        <h3 id="how">Spelvorm</h3>
        <div className="picks" role="group" aria-labelledby="how">{modes.map(m => <button key={m} aria-pressed={active === m} onClick={() => setMode(m)}><ModeIcon mode={m} />{MODES[m].name}</button>)}</div>
        <p className="hint" role="status">{MODES[active].rule}</p>
        <h3 id="voice">Zang van de artiest</h3>
        {song.karaoke ? <div className="seg" role="group" aria-labelledby="voice"><button aria-pressed={!karaoke} onClick={() => setKaraoke(false)}>Origineel</button><button aria-pressed={karaoke} onClick={() => setKaraoke(true)}>Karaoke</button></div>
          : <p className="hint">Je hoort het origineel. <button className="link" onClick={() => onEdit('karaoke')}>Karaokeversie toevoegen</button></p>}
        <label className="check"><input type="checkbox" checked={short} onChange={e => setShort(e.target.checked)} /> Korte versie (ruim een minuut)</label>
      </div>
      <div className="setup-go"><button onClick={onClose}>Annuleer</button><button className="main big" data-first onClick={go}><Icon name="mic" />Zingen!</button></div>
    </Dialog>
  )
}
