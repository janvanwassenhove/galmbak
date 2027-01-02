import { useEffect, useRef, useState } from 'react'
import type { Difficulty } from '../lib/engine'
import { asMics, listMics, measureLatency, openMics, suggestMics, type MicSet } from '../lib/mics'
import { gateOf, MAX_MICS, type Settings } from '../lib/store'
import { COLORS } from '../lib/types'

const NOTES = ['do', 'do#', 're', 're#', 'mi', 'fa', 'fa#', 'sol', 'sol#', 'la', 'la#', 'si']

export function Mics({ settings, onSettings }: { settings: Settings; onSettings(s: Settings): void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState(''), [measuring, setMeasuring] = useState(''), [round, setRound] = useState(0)
  const set = useRef<MicSet | null>(null), busy = useRef(false)
  const bars = useRef<(HTMLElement | null)[]>([]), tones = useRef<(HTMLElement | null)[]>([]), warns = useRef<(HTMLElement | null)[]>([])
  const live = useRef(settings); live.current = settings
  const key = JSON.stringify(settings.mics.map(m => [m.deviceId, m.channel]))
  const all = (d: MediaDeviceInfo[]) => { const mics = suggestMics(d); if (mics.length) onSettings({ ...live.current, mics }) }

  useEffect(() => {
    const load = () => listMics().then(d => {
      setDevices(d); setError('')
      if (live.current.mics[0].deviceId === 'default') all(d)
    }, () => setError('Ik kan geen micro openen. Is hij aangesloten, en mag de browser hem gebruiken?'))
    void load()
    const again = () => { void load(); setRound(r => r + 1) }
    navigator.mediaDevices?.addEventListener('devicechange', again)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', again)
  }, [])

  const speak = (on = true) => set.current?.mics.forEach((m, i) => m.voice?.set(on ? live.current.mics[i]?.voice ?? 0 : 0, live.current.reverb))
  useEffect(() => speak(), [settings]) // eslint-disable-line

  useEffect(() => {
    let stop = false, raf = 0
    openMics(settings.mics, true).then(s => {
      if (stop) return s.close()
      set.current = s
      speak()
      const frame = () => {
        raf = requestAnimationFrame(frame)
        if (busy.current) return
        s.mics.forEach((m, i) => {
          const h = m.hear(gateOf(live.current, i))
          const b = bars.current[i], t = tones.current[i]
          if (b) b.style.transform = `scaleX(${Math.min(1, Math.sqrt(m.level) * 1.6)})`
          const w = warns.current[i]
          if (w) w.textContent = m.voice?.howling ? 'Rondzingen! Even gedempt. Zet hem zachter of ga verder van de boxen.' : ''
          if (t) t.textContent = h.midi === null ? '–' : NOTES[((Math.round(h.midi) % 12) + 12) % 12]
        })
      }
      frame()
    }, e => setError((e as Error).message))
    return () => { stop = true; cancelAnimationFrame(raf); set.current?.close(); set.current = null }
  }, [key, round]) // eslint-disable-line

  const use = (d: MediaDeviceInfo, n: number) => {
    const rest = settings.mics.filter(m => m.deviceId !== d.deviceId && m.deviceId !== 'default')
    const mics = [...rest, ...asMics(d, n)]
    if (mics.length > MAX_MICS) return setError(`Er kunnen hoogstens ${MAX_MICS} micro’s tegelijk mee. Zet er eerst een uit.`)
    setError('')
    onSettings({ ...settings, mics: mics.length ? mics : [{ deviceId: 'default', label: 'Standaardmicro', channel: 'mono' }] })
  }
  const measure = async () => {
    if (!set.current) return
    // Otherwise the beeps would come back out of the speakers and be measured twice.
    busy.current = true; setError(''); speak(false)
    try {
      const s = await measureLatency(set.current.mics[0], gateOf(live.current, 0), i => setMeasuring(`Piep ${i + 1} van 5`))
      onSettings({ ...settings, latency: Math.round(s * 100) / 100 })
    } catch (e) { setError((e as Error).message) }
    busy.current = false; setMeasuring(''); speak()
  }

  return (
    <main className="narrow">
      <div className="head"><h1>Micro’s</h1></div>
      {error && <p className="hint warn" role="alert">{error}</p>}
      <section className="box">
        <h3>Wat is er aangesloten?</h3>
        {devices.map(d => {
          const n = settings.mics.filter(m => m.deviceId === d.deviceId).length
          return <div className="device" key={d.deviceId}><span>{d.label || 'Micro'}</span>
            <div className="row">{['Uit', '1 micro', '2 micro’s'].map((l, i) => <button key={l} aria-pressed={n === i} onClick={() => use(d, i)}>{l}</button>)}</div></div>
        })}
        <button onClick={() => all(devices)}>Gebruik alles wat aangesloten is</button>
        <p className="hint">Hoogstens vier micro’s tegelijk. Kies “2 micro’s” voor SingStar-micro’s: die zitten met z’n tweeën op één USB-stekker.</p>
      </section>
      <section className="box">
        <h3>Zing eens iets</h3>
        {settings.mics.map((m, i) => (
          <div className="meter" key={i} style={{ '--c': COLORS[i] } as React.CSSProperties}>
            <span>{i + 1}. {m.label}</span><div className="track"><i ref={e => { bars.current[i] = e }} /><u style={{ left: `${Math.min(1, Math.sqrt(gateOf(settings, i)) * 1.6) * 100}%` }} /></div>
            <b ref={e => { tones.current[i] = e }}>–</b>
            <input type="range" aria-label={`Drempel micro ${i + 1}`} min={0.002} max={0.12} step={0.001} value={gateOf(settings, i)}
              onChange={e => onSettings({ ...settings, mics: settings.mics.map((x, j) => j === i ? { ...x, gate: Number(e.target.value) } : x) })} />
          </div>))}
        <p className="hint">Schuif per micro de drempel: alles links van het streepje telt als stilte. Zet hem net boven de tv en de stem van je buur.</p>
      </section>
      <section className="box">
        <h3>Vertraging</h3>
        <p>Casten vertraagt beeld en geluid, een HDMI-kabel bijna niet. Cast eerst dit tabblad naar de tv, houd micro 1 bij de luidspreker en meet. Meet opnieuw als je van tv of verbinding wisselt.</p>
        <div className="row">
          <button className="main" disabled={!!measuring} onClick={() => void measure()}>{measuring || 'Meet automatisch'}</button>
          <label className="inline">Vertraging (s)<input data-testid="latency" type="number" min={0} max={3} step={0.01} value={settings.latency} onChange={e => onSettings({ ...settings, latency: Math.max(0, Number(e.target.value) || 0) })} /></label>
        </div>
      </section>
      <section className="box">
        <h3>Stem door de boxen</h3>
        <p>Voor een tv met HDMI of boxen aan de pc. Cast je, laat dit dan op 0: je hoort jezelf dan te laat.</p>
        {settings.mics.map((m, i) => (
          <div className="voice" key={i} style={{ '--c': COLORS[i] } as React.CSSProperties}>
            <span>{i + 1}. {m.label}</span>
            <input type="range" aria-label={`Stem micro ${i + 1}`} min={0} max={1} step={0.05} value={m.voice ?? 0}
              onChange={e => onSettings({ ...settings, mics: settings.mics.map((x, j) => j === i ? { ...x, voice: Number(e.target.value) } : x) })} />
            <b>{m.voice ? `${Math.round(m.voice * 100)}%` : 'uit'}</b><small ref={e => { warns.current[i] = e }} />
          </div>))}
        <div className="voice"><span>Galm</span><input type="range" aria-label="Galm" min={0} max={1} step={0.05} value={settings.reverb} onChange={e => onSettings({ ...settings, reverb: Number(e.target.value) })} /><b>{Math.round(settings.reverb * 100)}%</b></div>
        {settings.latency > 0.18 && settings.mics.some(m => m.voice) && <p className="hint warn">De gemeten vertraging is groot ({settings.latency.toFixed(2)} s). Hoor je jezelf te laat, zet de tv dan in spelmodus.</p>}
        <p className="hint">Begin zacht en schuif omhoog terwijl je zingt. Piept het, dan dempt de app die micro even vanzelf.</p>
      </section>
      <section className="box">
        <h3>Hoe streng?</h3>
        <div className="row">{([['easy', 'Feest'], ['normal', 'Zanger'], ['hard', 'Conservatorium']] as [Difficulty, string][]).map(([d, l]) =>
          <button key={d} aria-pressed={settings.difficulty === d} onClick={() => onSettings({ ...settings, difficulty: d })}>{l}</button>)}</div>
      </section>
    </main>
  )
}
