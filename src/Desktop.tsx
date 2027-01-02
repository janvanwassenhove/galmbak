import { useEffect, useState } from 'react'
import { Icon } from './ui'

interface Result { ok: boolean; error?: string; version?: string | null }
type State = { phase: 'available' | 'ready'; version: string } | { phase: 'downloading'; percent: number }
interface Bridge {
  version(): Promise<string>; openForCasting(): Promise<void>; quiet(on: boolean): Promise<void>; onUpdate(cb: (s: State) => void): void
  checkUpdate(): Promise<Result>; downloadUpdate(): Promise<Result>; installUpdate(): Promise<void>
}
/** Present in the installed app only, not in a browser tab. */
const bridge = (globalThis as unknown as { mitysing?: Bridge }).mitysing
const RELEASES = `https://github.com/janvanwassenhove/${import.meta.env.VITE_REPO ?? 'galmbak'}/releases/latest`

/** In the app, hearing our own window needs no question to the user. */
export const isDesktop = !!bridge
export const beQuiet = async (on: boolean) => { await bridge?.quiet(on) }

let state: State | null = null
let tell = (_: State) => {}
bridge?.onUpdate(s => { state = s; tell(s) })

export function DesktopButtons() {
  const [version, setVersion] = useState(''), [msg, setMsg] = useState('')
  useEffect(() => { void bridge?.version().then(setVersion) }, [])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(t) } }, [msg])
  if (!bridge) return null
  const check = async () => {
    setMsg('Even kijken…')
    const r = await bridge.checkUpdate()
    setMsg(!r.ok ? `Updates nakijken lukt niet: ${r.error}` : r.version ? '' : 'Je hebt de nieuwste versie.')
  }
  return <>
    <button onClick={() => void bridge.openForCasting()} title="Opent mITySing in Chrome, waar je het tabblad kunt casten. Laat dit venster open."><Icon name="tv" />Naar tv</button>
    <button className="version" onClick={() => void check()} title="Kijk of er een update is"><span role="status">{msg || `Versie ${version}`}</span></button>
  </>
}

export function UpdateBanner() {
  const [s, setS] = useState(state), [error, setError] = useState(''), [hidden, setHidden] = useState('')
  useEffect(() => { tell = setS; return () => { tell = () => {} } }, [])
  if (!bridge || !s || (s.phase === 'available' && hidden === s.version)) return null
  const download = async () => {
    setError(''); setS({ phase: 'downloading', percent: 0 })
    const r = await bridge.downloadUpdate()
    if (!r.ok) { setS(s); setError(r.error ?? '') }
  }
  return <div className="update" role="status">
    {s.phase === 'available' && <><span>mITySing {s.version} is er.{error && ` Downloaden mislukte: ${error}`}</span>
      {error ? <a className="button" href={RELEASES} target="_blank" rel="noreferrer">Haal hem zelf op</a> : <button className="main" onClick={() => void download()}>Download</button>}
      <button onClick={() => setHidden(s.version)}>Later</button></>}
    {s.phase === 'downloading' && <span>Update downloaden… {s.percent}%</span>}
    {s.phase === 'ready' && <><span>mITySing {s.version} staat klaar.</span><button className="main" onClick={() => void bridge.installUpdate()}>Herstart en installeer</button></>}
  </div>
}
