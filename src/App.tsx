import { useCallback, useEffect, useState } from 'react'
import { addHighScores, loadSettings, loadSongs, saveSettings, type Settings } from './lib/store'
import type { Mode, Song } from './lib/types'
import { DesktopButtons, UpdateBanner } from './Desktop'
import { AddSong } from './screens/AddSong'
import { EditSong } from './screens/EditSong'
import { Library } from './screens/Library'
import { Mics } from './screens/Mics'
import { Party } from './screens/Party'
import { Results } from './screens/Results'
import { Stage, type Act } from './screens/Stage'

interface Gig { song: Song; acts: Act[]; mode: Mode; short: boolean }
type View = { at: 'songs' } | { at: 'party' } | { at: 'mics' } | { at: 'add' } | { at: 'edit'; song: Song; tap: boolean }
  | { at: 'sing'; gig: Gig } | { at: 'result'; gig: Gig; scores: number[] }

export function App() {
  const [view, setView] = useState<View>({ at: 'songs' })
  const [songs, setSongs] = useState<Song[]>([]), [failed, setFailed] = useState('')
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const refresh = useCallback(() => loadSongs().then(setSongs, e => setFailed(`De nummers laden niet: ${e}`)), [])
  useEffect(() => { void refresh() }, [refresh])
  const change = (s: Settings) => { setSettings(s); saveSettings(s) }
  const home = () => { void refresh(); setView({ at: 'songs' }) }
  const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()

  if (view.at === 'sing') {
    const { gig } = view
    return <Stage {...gig} settings={settings} onQuit={home} onDone={scores => {
      // Scores from a short, a race or a joint effort are not comparable with a full song.
      if (!gig.short && gig.mode !== 'race' && gig.mode !== 'coop') void addHighScores(gig.song.id, scores.map((score, i) => ({ name: gig.acts[i].label, score }))).catch(e => setFailed((e as Error).message))
      setView({ at: 'result', gig, scores })
    }} />
  }
  return (
    <>
      <nav>
        <b className="logo">mITySing</b>
        {([['songs', 'Nummers'], ['party', 'Feest'], ['mics', 'Micro’s']] as const).map(([at, l]) =>
          <button key={at} aria-current={view.at === at ? 'page' : undefined} onClick={() => { void refresh(); setView({ at }) }}>{l}</button>)}
        <span className="push" /><DesktopButtons />
        <button onClick={() => void full()}>Volledig scherm</button>
      </nav>
      <UpdateBanner />
      {failed && <p className="hint warn">{failed}</p>}
      {view.at === 'songs' && <Library songs={songs} settings={settings} onSettings={change} onAdd={() => setView({ at: 'add' })}
        onEdit={song => setView({ at: 'edit', song, tap: false })} onSing={(song, acts, mode, short) => setView({ at: 'sing', gig: { song, acts, mode, short } })} />}
      {view.at === 'party' && <Party songs={songs} settings={settings} onExit={home} />}
      {view.at === 'mics' && <Mics settings={settings} onSettings={change} />}
      {view.at === 'add' && <AddSong onBack={home} onImported={() => void refresh()} onSaved={(song, tap) => setView({ at: 'edit', song, tap })} />}
      {view.at === 'edit' && <EditSong song={view.song} settings={settings} tapFirst={view.tap} onBack={home}
        onChange={song => setView(v => v.at === 'edit' ? { ...v, song, tap: v.tap && song.tracks === v.song.tracks } : v)}
        onTry={song => setView({ at: 'sing', gig: { song, mode: 'classic', short: false, acts: [{ names: [settings.names[0]], label: settings.names[0], color: '#ff6a45', mic: 0 }] } })} />}
      {view.at === 'result' && <Results title={view.gig.song.title} rows={view.gig.acts.map((a, i) => ({ label: a.label, color: a.color, score: view.scores[i] }))}>
        <button onClick={() => setView({ at: 'sing', gig: view.gig })}>Nog eens</button><button className="main" onClick={home}>Volgend nummer</button></Results>}
    </>
  )
}
