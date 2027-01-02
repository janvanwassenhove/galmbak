import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { HOUSE, setMood, startBackdrop } from './lib/backdrop'
import { addHighScores, deleteSong, loadSettings, loadSongs, saveSettings, type Settings } from './lib/store'
import { MAX_SCORE, RACE_TARGET } from './lib/engine'
import type { Mode, Song } from './lib/types'
import { DesktopButtons, UpdateBanner } from './Desktop'
import { needsSync } from './lib/learn'
import { applyLook } from './lib/look'
import { Icon, Logo } from './ui'
import { AddSong } from './screens/AddSong'
import { EditSong } from './screens/EditSong'
import { Library } from './screens/Library'
import { Preferences } from './screens/Preferences'
import { Prepare } from './screens/Prepare'
import { Party } from './screens/Party'
import { Results } from './screens/Results'
import { Stage, type Act } from './screens/Stage'

interface Gig { song: Song; acts: Act[]; mode: Mode; short: boolean; karaoke?: boolean }
type View = { at: 'songs' } | { at: 'party' } | { at: 'settings' } | { at: 'add' } | { at: 'prepare'; songs: Song[] } | { at: 'edit'; song: Song; tap: boolean; tab?: string }
  | { at: 'sing'; gig: Gig } | { at: 'result'; gig: Gig; scores: number[] }

export function App() {
  const lights = useRef<HTMLCanvasElement>(null)
  useEffect(() => startBackdrop(lights.current!), [])
  return <><canvas className="lights" ref={lights} aria-hidden /><Screens /></>
}

function Screens() {
  const [view, setView] = useState<View>({ at: 'songs' })
  const [songs, setSongs] = useState<Song[]>([]), [failed, setFailed] = useState('')
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const refresh = useCallback(() => loadSongs().then(setSongs, e => setFailed(`De nummers laden niet: ${e}`)), [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { if (view.at !== 'sing' && view.at !== 'result' && view.at !== 'party') setMood(...HOUSE) }, [view.at])
  useLayoutEffect(() => applyLook(settings), [settings])
  // A new screen starts at its heading, for the eye, the keyboard and the screen reader alike.
  const first = useRef(true)
  useEffect(() => {
    document.title = `${{ songs: 'Nummers', party: 'Feest', settings: 'Instellingen', add: 'Nummers toevoegen', prepare: 'Zet alles juist', edit: 'Bewerk', sing: 'Zingen', result: 'Uitslag' }[view.at]} · mITySing`
    if (first.current) { first.current = false; return }
    scrollTo(0, 0); document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [view.at])
  const shown = useMemo(() => songs.filter(s => !settings.hidden.includes(s.id)), [songs, settings.hidden])
  const remove = async (gone: Song[]) => {
    const builtIn = gone.filter(s => !s.addedAt).map(s => s.id)
    if (builtIn.length) change({ ...settings, hidden: [...settings.hidden, ...builtIn] })
    try { for (const s of gone) if (s.addedAt) await deleteSong(s.id) } catch (e) { setFailed((e as Error).message) }
    await refresh()
  }
  const change = (s: Settings) => { setSettings(s); saveSettings(s) }
  const home = () => { void refresh(); setView({ at: 'songs' }) }
  const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()

  if (view.at === 'sing') {
    const { gig } = view
    return <Stage {...gig} settings={settings} onQuit={home} onEdit={() => setView({ at: 'edit', song: gig.song, tap: false })} onDone={scores => {
      // Scores from a short, a race or a joint effort are not comparable with a full song.
      if (!gig.short && gig.mode !== 'race' && gig.mode !== 'coop') void addHighScores(gig.song.id, scores.map((score, i) => ({ name: gig.acts[i].label, score }))).catch(e => setFailed((e as Error).message))
      setView({ at: 'result', gig, scores })
    }} />
  }
  return (
    <>
      <header className="top">
        <a className="skip" href="#inhoud">Naar de inhoud</a>
        <Logo />
        <nav aria-label="Hoofdmenu">{([['songs', 'Nummers', 'songs'], ['party', 'Feest', 'party'], ['settings', 'Instellingen', 'settings']] as const).map(([at, l, icon]) =>
          <button key={at} aria-current={view.at === at ? 'page' : undefined} onClick={() => { void refresh(); setView({ at }) }}><Icon name={icon} />{l}</button>)}</nav>
        <div className="tools"><DesktopButtons /><button onClick={() => void full()}><Icon name="full" />Volledig scherm</button></div>
      </header>
      <UpdateBanner />
      <div id="inhoud" tabIndex={-1}>
      {failed && <p className="hint warn" role="alert">{failed}</p>}
      {view.at === 'songs' && <Library onRemove={remove} songs={shown} settings={settings} onSettings={change} onAdd={() => setView({ at: 'add' })} onMics={() => setView({ at: 'settings' })} onParty={() => setView({ at: 'party' })} onPrepare={songs => setView({ at: 'prepare', songs })}
        onEdit={(song, tab) => setView({ at: 'edit', song, tap: false, tab })} onSing={(song, acts, mode, short, karaoke) => setView({ at: 'sing', gig: { song, acts, mode, short, karaoke } })} />}
      {view.at === 'party' && <Party songs={shown} settings={settings} onExit={home} />}
      {view.at === 'settings' && <Preferences settings={settings} onSettings={change} />}
      {view.at === 'add' && <AddSong onPrepare={() => void loadSongs().then(all => { setSongs(all); setView({ at: 'prepare', songs: all.filter(needsSync) }) })} onBack={home} onImported={() => void refresh()} onSaved={(song, tap) => setView({ at: 'edit', song, tap })} />}
      {view.at === 'prepare' && <Prepare songs={view.songs} onBack={home} onSaved={song => setSongs(all => all.map(s => s.id === song.id ? song : s))} onOpen={song => setView({ at: 'edit', song, tap: false, tab: 'text' })} />}
      {view.at === 'edit' && <EditSong onPrepare={() => setView({ at: 'prepare', songs: [view.song] })} song={view.song} settings={settings} tapFirst={view.tap} tab={view.tab} onBack={home}
        onChange={song => { setSongs(all => all.map(s => s.id === song.id ? song : s)); setView(v => v.at === 'edit' ? { ...v, song, tap: v.tap && song.tracks === v.song.tracks } : v) }}
        onTry={(song, karaoke) => setView({ at: 'sing', gig: { song, karaoke, mode: 'classic', short: false, acts: [{ names: [settings.names[0]], label: settings.names[0], color: '#ff5d3b', mic: 0 }] } })} />}
      {view.at === 'result' && <Results ranks full={view.gig.mode === 'race' ? RACE_TARGET : MAX_SCORE} title={view.gig.song.title} rows={view.gig.acts.map((a, i) => ({ label: a.label, color: a.color, score: view.scores[i] }))}>
        <button className="big" onClick={() => setView({ at: 'sing', gig: view.gig })}><Icon name="again" />Nog eens</button><button className="main big" onClick={home}>Volgend nummer</button></Results>}
      </div>
    </>
  )
}
