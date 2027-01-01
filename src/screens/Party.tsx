import { useState } from 'react'
import { MODES } from '../lib/engine'
import { drawModes, micsPerTeam, roundPoints, shuffle, teamScores, type Team } from '../lib/party'
import type { Settings } from '../lib/store'
import { COLORS, type Mode, type Song } from '../lib/types'
import { Cover } from './Library'
import { Results } from './Results'
import { Stage, type Act } from './Stage'

const TEAM_NAMES = ['De Hese Hanen', 'Valse Noot', 'Douchezangers', 'Kopstem & Co']
type Step = 'teams' | 'draw' | 'ready' | 'sing' | 'score' | 'end'

export function Party({ songs, settings, onExit }: { songs: Song[]; settings: Settings; onExit(): void }) {
  const playable = songs.filter(s => s.source)
  const [step, setStep] = useState<Step>('teams')
  const [teams, setTeams] = useState<Team[]>(() => [0, 1].map(i => ({ name: TEAM_NAMES[i], color: COLORS[i], members: [], points: 0 })))
  const [texts, setTexts] = useState(['', '', '', ''])
  const [rounds, setRounds] = useState(5), [short, setShort] = useState(true)
  const [modes, setModes] = useState<Mode[]>(['classic', 'blind', 'memory', 'pass', 'race'])
  const [plan, setPlan] = useState<Mode[]>([]), [round, setRound] = useState(0)
  const [choices, setChoices] = useState<Song[]>([]), [used, setUsed] = useState<string[]>([]), [jokers, setJokers] = useState<number[]>([])
  const [song, setSong] = useState<Song | null>(null), [scores, setScores] = useState<number[]>([])

  const together = settings.mics.length >= teams.length
  // A race needs everyone on stage at once.
  const allowed = (Object.keys(MODES) as Mode[]).filter(m => MODES[m].party && (together || m !== 'race'))
  const mode = plan[round]
  const picker = round % teams.length

  const offer = (seen: string[]) => {
    const fresh = playable.filter(s => !seen.includes(s.id))
    setChoices(shuffle(fresh.length >= Math.min(3, playable.length) ? fresh : playable).slice(0, 3))
  }
  const start = () => {
    setTeams(ts => ts.map((t, i) => ({ ...t, points: 0, members: texts[i].split(/[,\n]/).map(s => s.trim()).filter(Boolean) })))
    setPlan(drawModes(modes.filter(m => allowed.includes(m)), rounds)); setRound(0); setUsed([]); setJokers(teams.map(() => 1)); offer([]); setStep('draw')
  }
  // Passing one mic around only works with one mic per team.
  const per = mode === 'pass' ? 1 : micsPerTeam(settings.mics.length, together ? teams.length : 1, teams.map(t => t.members.length))
  const act = (t: Team, mic: number, k: number): Act => {
    const who = t.members.length ? t.members[(round * per + k) % t.members.length] : t.name
    const names = mode === 'pass' ? t.members : [who]
    return { names, label: mode === 'pass' || !t.members.length ? t.name : who, color: t.color, mic }
  }
  const actsOf = (i: number) => Array.from({ length: per }, (_, k) => act(teams[i], together ? k * teams.length + i : k, k))
  // Interleaved, so each team keeps its own side of the screen.
  const acts = Array.from({ length: per }, (_, k) => teams.map((_, i) => actsOf(i)[k])).flat()
  const up = together ? acts : actsOf(Math.min(scores.length, teams.length - 1))
  const finished = (s: number[]) => {
    const perTeam = together ? teams.map((_, i) => s.filter((_, j) => j % teams.length === i)).flat() : s
    const all = [...scores, ...teamScores(perTeam, per)]
    setScores(all)
    if (all.length < teams.length) return setStep('ready')
    const p = roundPoints(all)
    setTeams(ts => ts.map((t, i) => ({ ...t, points: t.points + p[i] })))
    setStep('score')
  }
  const choose = (s: Song) => { setSong(s); setUsed(u => [...u, s.id]); setScores([]); setStep('ready') }
  const next = () => { if (round + 1 >= plan.length) return setStep('end'); setRound(round + 1); offer(used); setStep('draw') }

  if (!playable.length) return <main className="narrow"><h1>Feest</h1><p>Voeg eerst een nummer met video toe.</p></main>
  if (step === 'sing' && song) return <Stage key={`${round}-${scores.length}`} song={song} mode={mode} short={short} settings={settings}
    acts={up} onDone={finished} onQuit={() => setStep('ready')} />

  if (step === 'teams') return (
    <main className="narrow">
      <div className="head"><h1>Feest</h1></div>
      <h3>Ploegen</h3>
      <div className="row">{[2, 3, 4].map(n => <button key={n} aria-pressed={teams.length === n}
        onClick={() => setTeams(Array.from({ length: n }, (_, i) => teams[i] ?? { name: TEAM_NAMES[i], color: COLORS[i], members: [], points: 0 }))}>{n}</button>)}</div>
      <div className="teams">{teams.map((t, i) => (
        <div className="team" key={i} style={{ '--c': t.color } as React.CSSProperties}>
          <input aria-label={`Ploegnaam ${i + 1}`} value={t.name} onChange={e => setTeams(teams.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
          <textarea aria-label={`Zangers ${i + 1}`} rows={2} placeholder="Zangers, met komma’s ertussen" value={texts[i]} onChange={e => setTexts(texts.map((x, j) => j === i ? e.target.value : x))} />
        </div>))}</div>
      <p className="hint">{together ? 'Genoeg micro’s: de ploegen zingen tegelijk. Met twee micro’s per ploeg en genoeg zangers zingen er telkens twee, en telt hun gemiddelde.' : 'Minder micro’s dan ploegen: de ploegen zingen hetzelfde nummer na elkaar.'}</p>
      <h3>Rondes</h3>
      <div className="row">{[3, 5, 7, 10].map(n => <button key={n} aria-pressed={rounds === n} onClick={() => setRounds(n)}>{n}</button>)}</div>
      <h3>Opdrachten in de trommel</h3>
      <div className="modes">{allowed.map(m => (
        <button key={m} aria-pressed={modes.includes(m)} onClick={() => setModes(modes.includes(m) ? modes.filter(x => x !== m) : [...modes, m])}>
          <b>{MODES[m].name}</b><span>{MODES[m].rule}</span></button>))}</div>
      <label className="check"><input type="checkbox" checked={short} onChange={e => setShort(e.target.checked)} /> Korte versies (ruim een minuut per beurt)</label>
      <div className="row end"><button className="main" disabled={!modes.some(m => allowed.includes(m))} onClick={start}>Start het feest</button></div>
    </main>)

  const bar = <div className="standings">{teams.map((t, i) => <span key={i} style={{ '--c': t.color } as React.CSSProperties}>{t.name} <b>{t.points.toLocaleString("nl-BE")}</b></span>)}</div>
  if (step === 'draw') return (
    <main className="party">{bar}
      <p className="big-round">Ronde {round + 1} van {plan.length}</p>
      <div className="ticket"><h1>{MODES[mode].name}</h1><p>{MODES[mode].rule}</p></div>
      <h3>{teams[picker].name} kiest</h3>
      <div className="grid three">{choices.map(s => <button className="song" key={s.id} onClick={() => choose(s)}><Cover song={s} /><b>{s.title}</b><span>{s.artist}</span></button>)}</div>
      <button disabled={!jokers[picker] || playable.length <= 3} onClick={() => { setJokers(jokers.map((j, i) => i === picker ? j - 1 : j)); offer([...used, ...choices.map(c => c.id)]) }}>
        {jokers[picker] ? 'Zet joker in: andere nummers' : 'Joker is op'}</button>
    </main>)
  if (step === 'ready' && song) {
    return (
      <main className="party">{bar}
        <p className="big-round">{song.title} · {MODES[mode].name}</p>
        <h1>Neem de micro</h1>
        <div className="up">{up.map((a, i) => <div key={i} style={{ '--c': a.color } as React.CSSProperties}><b>{a.label}</b>
          <span>micro {a.mic + 1}{mode === 'pass' && a.names.length > 1 ? ` · ${a.names.join(', ')}` : ''}</span></div>)}</div>
        <div className="row center">{!scores.length && <button onClick={() => setStep('draw')}>Ander nummer</button>}<button className="main" onClick={() => setStep('sing')}>Zingen!</button></div>
      </main>)
  }
  if (step === 'score') return (
    <Results title={`Ronde ${round + 1}`} rows={teams.map((t, i) => ({ label: t.name, color: t.color, score: scores[i], extra: `+${roundPoints(scores)[i].toLocaleString("nl-BE")}` }))}>
      <button className="main" onClick={next}>{round + 1 >= plan.length ? 'Naar de finale-uitslag' : 'Volgende ronde'}</button></Results>)
  const best = Math.max(...teams.map(t => t.points)), winners = teams.filter(t => t.points === best)
  return (
    <Results title={winners.length > 1 ? 'Gelijkspel!' : `${winners[0].name} wint!`} unit=" ptn" rows={teams.map(t => ({ label: t.name, color: t.color, score: t.points }))}>
      <button onClick={onExit}>Naar de nummers</button><button className="main" onClick={() => setStep('teams')}>Nog een feest</button></Results>)
}
