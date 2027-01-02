import { useEffect, useRef } from 'react'
import { Cover } from '../Art'
import type { Song } from '../lib/types'
import { Icon } from '../ui'

const REACH = 5

/** A crate of records to flick through: the one in front has its disc half out and turning. */
export function Crate({ songs, at, onAt, onPlay }: { songs: Song[]; at: number; onAt(i: number): void; onPlay(s: Song): void }) {
  const box = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; at: number; moved: boolean } | null>(null), wheel = useRef(0)
  const go = (i: number) => onAt(Math.max(0, Math.min(songs.length - 1, i)))
  const latest = useRef({ at, go }); latest.current = { at, go }
  useEffect(() => {
    const el = box.current!
    // Not through React, whose wheel listener cannot keep the page from scrolling along.
    const turn = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) && !e.shiftKey) return
      e.preventDefault()
      wheel.current += e.deltaX || e.deltaY
      if (Math.abs(wheel.current) > 50) { latest.current.go(latest.current.at + Math.sign(wheel.current)); wheel.current = 0 }
    }
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  }, [])
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, PageUp: at - 10, PageDown: at + 10, Home: 0, End: songs.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault(); go(to)
  }
  return (
    <div className="crate" ref={box} role="group" aria-roledescription="platenbak" aria-label={`Platenbak, ${songs.length} nummers. Blader met de pijltjes.`} onKeyDown={key}
      onPointerDown={e => { drag.current = { x: e.clientX, at, moved: false } }}
      onPointerMove={e => { const d = drag.current; if (!d || !e.buttons) return; const steps = Math.round((d.x - e.clientX) / 110); if (steps) d.moved = true; if (d.moved) go(d.at + steps) }}
      onPointerUp={() => { setTimeout(() => { drag.current = null }) }}>
      <button className="flick prev" aria-label="Vorige plaat" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="back" /></button>
      <div className="records">
        {songs.slice(Math.max(0, at - REACH), at + REACH + 1).map(s => {
          const i = songs.indexOf(s), d = i - at
          return <button key={s.id} className={`record-sleeve ${d ? '' : 'front'}`} tabIndex={d ? -1 : 0} aria-hidden={d !== 0 || undefined}
            aria-label={`${s.title} van ${s.artist}, ${i + 1} van ${songs.length}. Druk om te zingen.`}
            style={{ '--d': d, '--a': Math.abs(d), zIndex: 20 - Math.abs(d) } as React.CSSProperties}
            onClick={() => { if (drag.current?.moved) return; if (d) go(i); else onPlay(s) }}>
            <span className="disc" aria-hidden><Cover song={s} /></span><Cover song={s} big={!d} /></button>
        })}
      </div>
      <button className="flick next" aria-label="Volgende plaat" disabled={at === songs.length - 1} onClick={() => go(at + 1)}><Icon name="back" /></button>
    </div>)
}
