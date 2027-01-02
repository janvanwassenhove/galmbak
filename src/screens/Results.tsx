import { useEffect, useRef, useState, type ReactNode } from 'react'
import { setMood } from '../lib/backdrop'
import { isCalm } from '../lib/look'
import { Mark } from '../ui'
import { applause, Particles } from '../lib/fx'

export interface Row { label: string; color: string; score: number; extra?: string }

const TITLES: [number, string][] = [[9000, 'Wereldster'], [7500, 'Hoofdact'], [5500, 'Voorprogramma'], [3500, 'Cafézanger'], [1500, 'Douchezanger'], [0, 'Playbacker']]
export const rank = (score: number) => TITLES.find(([min]) => score >= min)![1]

/** `full` is the most anyone could have; without it the best row fills the podium. */
export function Results({ title, rows, children, unit = '', full, ranks = false }: { title: string; rows: Row[]; children: ReactNode; unit?: string; full?: number; ranks?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [grow, setGrow] = useState(0)
  const best = Math.max(...rows.map(r => r.score)), top = full ?? Math.max(best, 1)
  const sorted = [...rows].sort((a, b) => b.score - a.score)
  // The winner belongs in the middle.
  const order = sorted.length > 2 ? [sorted[1], sorted[0], ...sorted.slice(2)] : sorted
  const party = best > 0 && (full === undefined || best / full > 0.35)

  useEffect(() => {
    setMood(sorted[0].color, sorted[1]?.color ?? '#ffc940', 0.9)
    const calm = isCalm()
    if (calm) setGrow(1)
    const bits = new Particles(), colors = rows.map(r => r.color).concat('#ffffff', '#ffc940')
    let raf = 0, start = 0, last = 0, cheered = false, rained = 0
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame)
      start ||= ms
      const s = (ms - start) / 1000, dt = Math.min(0.05, (ms - last) / 1000)
      last = ms
      if (!calm && s < 2) setGrow(1 - (1 - Math.min(1, s / 1.6)) ** 3)
      if (s > 1.3 && !cheered) { cheered = true; if (party) applause(full ? best / full : 0.8) }
      const el = canvas.current
      if (!el || calm) return
      if (el.width !== el.clientWidth || el.height !== el.clientHeight) { el.width = el.clientWidth; el.height = el.clientHeight }
      const c = el.getContext('2d')!
      c.clearRect(0, 0, el.width, el.height)
      if (party && s > 1.3 && s < 6 && s - rained > 0.05) { rained = s; bits.confetti(el.width, colors, 3) }
      bits.draw(c, dt)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line

  const show = (n: number) => (grow < 1 ? Math.round(n * grow) : n).toLocaleString('nl-BE', { useGrouping: false })
  return (
    <main className="results">
      <canvas className="confetti" ref={canvas} aria-hidden />
      <h1 tabIndex={-1}>{title}</h1>
      <ol className="sr">{sorted.map((r, i) => <li key={i}>{r.label}: {r.score}{unit || ' punten'}{r.extra || ranks ? `, ${r.extra ?? rank(r.score)}` : ''}</li>)}</ol>
      <div className="podium" aria-hidden>{order.map((r, i) => (
        <div key={i} className={`place ${r.score === best && best > 0 ? 'won' : ''}`} style={{ '--c': r.color, '--h': `${(20 + Math.min(1, r.score / top) * 80 * grow)}%` } as React.CSSProperties}>
          <strong><Mark color={r.color} />{r.label}</strong>
          <div className="pillar"><b>{show(r.score)}{unit}</b>{(r.extra || ranks) && <span>{r.extra ?? rank(r.score)}</span>}</div>
        </div>))}</div>
      <div className="row center">{children}</div>
    </main>
  )
}
