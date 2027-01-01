import type { ReactNode } from 'react'
export interface Row { label: string; color: string; score: number; extra?: string }
export function Results({ title, rows, children, unit = '' }: { title: string; rows: Row[]; children: ReactNode; unit?: string }) {
  const top = Math.max(...rows.map(r => r.score), 1)
  const sorted = [...rows].sort((a, b) => b.score - a.score)
  return (
    <main className="results">
      <h1>{title}</h1>
      <div className="podium">{sorted.map((r, i) => (
        <div key={i} className="place" style={{ '--c': r.color, '--h': `${18 + (r.score / top) * 82}%` } as React.CSSProperties}>
          <div className="pillar"><b>{r.score.toLocaleString("nl-BE", { useGrouping: false })}{unit}</b>{r.extra && <span>{r.extra}</span>}</div><strong>{r.label}</strong>
        </div>))}</div>
      <div className="row center">{children}</div>
    </main>
  )
}
