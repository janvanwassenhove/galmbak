import { useEffect, useRef, useState } from 'react'
import { Cover, ModeIcon } from '../Art'
import { Icon, Mark } from '../ui'
import { HOUSE, setMood } from '../lib/backdrop'
import { isCalm } from '../lib/look'
import { MODES } from '../lib/engine'
import { mixFrom, type Piece } from '../lib/mix'
import { tick } from '../lib/fx'
import { drawModes, micsPerTeam, roundPoints, shuffle, teamScores, type Team } from '../lib/party'
import type { Settings } from '../lib/store'
import { COLORS, type Mode, type Song } from '../lib/types'
import { Results } from './Results'
import { Stage, type Act } from './Stage'

const TEAM_NAMES = ['De Hese Hanen', 'Valse Noot', 'Douchezangers', 'Kopstem & Co']
/** Runs through the modes like a slot machine and stops at the one that was drawn. */
function Reel({ mode, pool, onStop }: { mode: Mode; pool: Mode[]; onStop(): void }) {
  const [shown, setShown] = useState(pool[0])
  useEffect(() => {
    if (pool.length < 2 || isCalm()) { setShown(mode); onStop(); return }
    let i = 0, timer = 0
    const turn = () => {
      if (i++ > 16) { setShown(mode); tick(true); setMood('#ffc940', '#ff7ac6', 0.9); onStop(); return }
      setShown(pool[i % pool.length]); tick()
      timer = window.setTimeout(turn, 45 + i * i * 0.9)
    }
    turn()
    return () => clearTimeout(timer)
  }, []) // eslint-disable-line
  return <div className="ticket" key={shown}><ModeIcon mode={shown} /><h1>{MODES[shown].name}</h1><p>{MODES[shown].rule}</p></div>
}

/** One turn of a mix: the pieces one after the other, and their average as the score. */
function MixTurn({ pieces, onDone, ...stage }: { pieces: Piece[] } & Omit<React.ComponentProps<typeof Stage>, 'song' | 'piece' | 'caption'>) {
  const [at, setAt] = useState(0), got = useRef<number[][]>([])
  const p = pieces[at]
  return <Stage key={at} {...stage} song={p.song} piece={p} caption={`${at + 1} van ${pieces.length}: ${p.song.title}`} onDone={s => {
    got.current.push(s)
    if (at + 1 < pieces.length) setAt(at + 1)
    else onDone(s.map((_, i) => Math.round(got.current.reduce((t, g) => t + g[i], 0) / got.current.length)))
  }} />
}

type Step = 'teams' | 'draw' | 'ready' | 'sing' | 'score' | 'end'

export function Party({ songs, settings, onExit }: { songs: Song[]; settings: Settings; onExit(): void }) {
  const playable = songs.filter(s => s.source)
  const [step, setStep] = useState<Step>('teams')
  const [teams, setTeams] = useState<Team[]>(() => [0, 1].map(i => ({ name: TEAM_NAMES[i], color: COLORS[i], members: [], points: 0 })))
  const [texts, setTexts] = useState(['', '', '', ''])
  const [rounds, setRounds] = useState(5), [short, setShort] = useState(true), [karaoke, setKaraoke] = useState(false)
  const [modes, setModes] = useState<Mode[]>(['classic', 'blind', 'memory', 'pass', 'race', 'mix'])
  const [plan, setPlan] = useState<Mode[]>([]), [round, setRound] = useState(0)
  const [choices, setChoices] = useState<Song[]>([]), [used, setUsed] = useState<string[]>([]), [jokers, setJokers] = useState<number[]>([])
  const [song, setSong] = useState<Song | null>(null), [scores, setScores] = useState<number[]>([])

  const together = settings.mics.length >= teams.length
  // A race needs everyone on stage at once.
  const allowed = (Object.keys(MODES) as Mode[]).filter(m => MODES[m].party && (together || m !== 'race') && (m !== 'mix' || playable.length >= 3))
  const mode = plan[round]
  const [stopped, setStopped] = useState(-1)
  useEffect(() => { if (step === 'draw' || step === 'teams') setMood(...HOUSE) }, [step, round])
  const picker = round % teams.length

  const [mix, setMix] = useState<Piece[]>([])
  const offer = (seen: string[]) => {
    setMix(mixFrom(playable, 4, shuffle))
    const fresh = playable.filter(s => !seen.includes(s.id))
    setChoices(shuffle(fresh.length >= Math.min(3, playable.length) ? fresh : playable).slice(0, 3))
  }
  const start = () => {
    setTeams(ts => ts.map((t, i) => ({ ...t, points: 0, members: texts[i].split(/[,\n]/).map(s => s.trim()).filter(Boolean) })))
    setPlan(drawModes(modes.filter(m => allowed.includes(m)), rounds)); setRound(0); setUsed([]); setJokers(teams.map(() => 1)); setStopped(-1); offer([]); setStep('draw')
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
  if (step === 'sing' && mode === 'mix') return <MixTurn key={`${round}-${scores.length}`} pieces={mix} karaoke={karaoke} mode={mode} short={false} settings={settings} acts={up} onDone={finished} onQuit={() => setStep('ready')} />
  if (step === 'sing' && song) return <Stage key={`${round}-${scores.length}`} song={song} karaoke={karaoke} mode={mode} short={short} settings={settings}
    acts={up} onDone={finished} onQuit={() => setStep('ready')} />

  if (step === 'teams') return (
    <main className="narrow">
      <div className="head"><h1 tabIndex={-1}>Feest</h1><p className="lead">Maak ploegen, trek een opdracht en zing om de punten.</p></div>
      <h2 className="sub">Ploegen</h2>
      <div className="row">{[2, 3, 4].map(n => <button key={n} aria-pressed={teams.length === n}
        onClick={() => setTeams(Array.from({ length: n }, (_, i) => teams[i] ?? { name: TEAM_NAMES[i], color: COLORS[i], members: [], points: 0 }))}>{n}</button>)}</div>
      <div className="teams">{teams.map((t, i) => (
        <div className="team" key={i} style={{ '--c': t.color } as React.CSSProperties}>
          <input aria-label={`Ploegnaam ${i + 1}`} value={t.name} onChange={e => setTeams(teams.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
          <textarea aria-label={`Zangers ${i + 1}`} rows={2} placeholder="Zangers, met komma’s ertussen" value={texts[i]} onChange={e => setTexts(texts.map((x, j) => j === i ? e.target.value : x))} />
        </div>))}</div>
      <p className="hint">{together ? 'Genoeg micro’s: de ploegen zingen tegelijk. Met twee micro’s per ploeg en genoeg zangers zingen er telkens twee, en telt hun gemiddelde.' : 'Minder micro’s dan ploegen: de ploegen zingen hetzelfde nummer na elkaar.'}</p>
      <h2 className="sub">Rondes</h2>
      <div className="row">{[3, 5, 7, 10].map(n => <button key={n} aria-pressed={rounds === n} onClick={() => setRounds(n)}>{n}</button>)}</div>
      <h2 className="sub">Opdrachten in de trommel</h2>
      <div className="modes">{allowed.map(m => (
        <button key={m} aria-pressed={modes.includes(m)} onClick={() => setModes(modes.includes(m) ? modes.filter(x => x !== m) : [...modes, m])}>
          <b><ModeIcon mode={m} />{MODES[m].name}</b><span>{MODES[m].rule}</span></button>))}</div>
      <label className="check"><input type="checkbox" checked={short} onChange={e => setShort(e.target.checked)} /> Korte versies (ruim een minuut per beurt)</label>
      {playable.some(s => s.karaoke) && <label className="check"><input type="checkbox" checked={karaoke} onChange={e => setKaraoke(e.target.checked)} /> Zonder zang, als het nummer een karaokeversie heeft</label>}
      <div className="row end"><button className="main big" disabled={!modes.some(m => allowed.includes(m))} onClick={start}><Icon name="party" />Start het feest</button></div>
    </main>)

  const bar = <div className="standings">{teams.map((t, i) => <span key={i} style={{ '--c': t.color } as React.CSSProperties}><Mark color={t.color} />{t.name} <b>{t.points.toLocaleString("nl-BE")}</b></span>)}</div>
  if (step === 'draw') return (
    <main className="party">{bar}
      <p className="big-round">Ronde {round + 1} van {plan.length}</p>
      <Reel key={round} mode={mode} pool={[...new Set(plan)]} onStop={() => setStopped(round)} />
      <p className="sr" role="status">{stopped === round ? `Opdracht: ${MODES[mode].name}. ${MODES[mode].rule}` : ''}</p>
      <div className={`after ${stopped === round ? 'in' : ''}`} inert={stopped !== round}>
      {mode === 'mix' ? <>
        <h2 className="sub">Deze vier komen eraan</h2>
        <ul className="grid three">{mix.map(p => <li key={p.song.id} className="song"><Cover song={p.song} /><b>{p.song.title}</b><span>{p.song.artist}</span></li>)}</ul>
        <button className="main big mix-go" onClick={() => { setSong(mix[0].song); setScores([]); setStep('ready') }}><Icon name="mic" />Zing deze mix</button>
      </> : <>
      <h2 className="sub">{teams[picker].name} kiest</h2>
      <div className="grid three">{choices.map(s => <button className="song" key={s.id} onClick={() => choose(s)}><Cover song={s} /><b>{s.title}</b><span>{s.artist}</span></button>)}</div>
      </>}
      <button disabled={!jokers[picker] || playable.length <= 3} onClick={() => { setJokers(jokers.map((j, i) => i === picker ? j - 1 : j)); offer([...used, ...choices.map(c => c.id)]) }}>
        {jokers[picker] ? 'Zet joker in: andere nummers' : 'Joker is op'}</button></div>
    </main>)
  if (step === 'ready' && song) {
    return (
      <main className="party">{bar}
        <p className="big-round">{mode === 'mix' ? `${mix.length} nummers` : song.title} · {MODES[mode].name}</p>
        <h1 tabIndex={-1}>Neem de micro</h1>
        <div className="up">{up.map((a, i) => <div key={i} style={{ '--c': a.color } as React.CSSProperties}><b><Mark color={a.color} />{a.label}</b>
          <span>micro {a.mic + 1}{mode === 'pass' && a.names.length > 1 ? ` · ${a.names.join(', ')}` : ''}</span></div>)}</div>
        <div className="row center">{!scores.length && <button onClick={() => setStep('draw')}>Ander nummer</button>}<button className="main big" onClick={() => setStep('sing')}><Icon name="mic" />Zingen!</button></div>
      </main>)
  }
  if (step === 'score') return (
    <Results key="round" full={10000} title={`Ronde ${round + 1}`} rows={teams.map((t, i) => ({ label: t.name, color: t.color, score: scores[i], extra: `+${roundPoints(scores)[i].toLocaleString("nl-BE")}` }))}>
      <button className="main" onClick={next}>{round + 1 >= plan.length ? 'Naar de finale-uitslag' : 'Volgende ronde'}</button></Results>)
  const best = Math.max(...teams.map(t => t.points)), winners = teams.filter(t => t.points === best)
  return (
    <Results key="end" title={winners.length > 1 ? 'Gelijkspel!' : `${winners[0].name} wint!`} unit=" ptn" rows={teams.map(t => ({ label: t.name, color: t.color, score: t.points }))}>
      <button onClick={onExit}>Naar de nummers</button><button className="main" onClick={() => setStep('teams')}>Nog een feest</button></Results>)
}
