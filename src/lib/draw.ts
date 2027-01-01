import { fold, Singer, turnOf } from './engine'
import type { Line, Mode, Track } from './types'

const CREAM = '#fff3d6', DIM = 'rgba(255,243,214,.42)', GOLD = '#ffc233'
const DISPLAY = '"Bowlby One", sans-serif'

/** A line stays up for a moment after its last note, then makes way for the next. */
export function lineAt(track: Track, t: number): number {
  let i = 0
  while (i < track.length - 1) {
    const last = track[i][track[i].length - 1], end = last.t + last.d
    const next = track[i + 1][0].t
    if (t < end + Math.min(0.5, Math.max(0, next - end) / 2)) break
    i++
  }
  return i
}

const bar = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
  c.beginPath(); c.roundRect(x, y, Math.max(w, 2), h, Math.min(h / 2, Math.max(w, 2) / 2)); c.fill()
}

export interface Lane { singer: Singer; color: string; names: string[] }
export interface Group { track: Track; lanes: Lane[] }

function drawLane(c: CanvasRenderingContext2D, lane: Lane, line: Line, t: number, y: number, w: number, h: number, mode: Mode) {
  const from = line[0].t - 0.15, last = line[line.length - 1], to = last.t + last.d + 0.15
  const pad = w * 0.04
  const x = (s: number) => pad + ((s - from) / (to - from)) * (w - 2 * pad)
  const tones = line.flatMap(n => n.pitch === null ? [] : [n.pitch])
  const mid = tones.length ? (Math.min(...tones) + Math.max(...tones)) / 2 : 60
  const range = Math.max(14, tones.length ? Math.max(...tones) - Math.min(...tones) + 6 : 0)
  const bh = Math.min(h / 7, 26)
  const py = (m: number | null) => y + h / 2 - (((m ?? mid) - mid) / range) * (h - bh) - bh / 2

  c.fillStyle = 'rgba(255,243,214,.07)'
  for (let i = 0; i < 5; i++) c.fillRect(pad, y + (h * (i + 0.5)) / 5, w - 2 * pad, 1)
  if (mode !== 'blind') {
    for (const n of line) {
      c.fillStyle = n.type === 'golden' ? GOLD : n.type === 'freestyle' ? 'rgba(255,243,214,.12)' : 'rgba(255,243,214,.34)'
      bar(c, x(n.t), py(n.pitch), x(n.t + n.d) - x(n.t), bh)
    }
    for (let i = lane.singer.segments.length - 1; i >= 0; i--) {
      const s = lane.singer.segments[i]
      if (s.t1 < from) break
      const n = line.find(n => s.t0 >= n.t - 0.001 && s.t0 < n.t + n.d)
      if (!n) continue
      c.globalAlpha = s.ok ? 1 : 0.45
      c.fillStyle = lane.color
      // A hit sits exactly in its note; a miss shows how far off it was.
      const tone = n.pitch === null || s.ok ? n.pitch : Math.max(mid - range / 2, Math.min(mid + range / 2, fold(s.midi, n.pitch)))
      const hh = s.ok ? bh : bh * 0.5
      bar(c, x(s.t0), py(tone) + (bh - hh) / 2, x(s.t1) - x(s.t0), hh)
      c.globalAlpha = 1
    }
  }
  if (t >= from && t <= to) { c.fillStyle = CREAM; c.fillRect(x(t) - 1.5, y, 3, h) }
}

function drawText(c: CanvasRenderingContext2D, line: Line | undefined, t: number, y: number, size: number, w: number, color: string, active: boolean) {
  if (!line) return
  const texts = line.map((n, i) => (i ? n.text : n.text.trimStart()).replace(/^~/, ''))
  c.font = `${size}px ${DISPLAY}`
  const full = c.measureText(texts.join('')).width
  if (full > w * 0.94) { size *= (w * 0.94) / full; c.font = `${size}px ${DISPLAY}` }
  const widths = texts.map(s => c.measureText(s).width)
  let x = (w - widths.reduce((a, b) => a + b, 0)) / 2
  texts.forEach((s, i) => {
    const n = line[i]
    c.fillStyle = active ? CREAM : DIM
    c.fillText(s, x, y)
    const done = active ? Math.max(0, Math.min(1, (t - n.t) / n.d)) : 0
    if (done) {
      c.save()
      c.beginPath(); c.rect(x, y - size * 1.2, widths[i] * done, size * 1.8); c.clip()
      c.fillStyle = color
      c.fillText(s, x, y)
      c.restore()
    }
    x += widths[i]
  })
}

export function drawStage(canvas: HTMLCanvasElement, groups: Group[], t: number, mode: Mode) {
  const c = canvas.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  const w = canvas.clientWidth, H = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(H * dpr)
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, H)
  c.textBaseline = 'alphabetic'
  const gh = H / groups.length
  groups.forEach((g, gi) => {
    const top = gi * gh
    const size = Math.min(gh * (groups.length > 1 ? 0.2 : 0.17), w / 20)
    const lanesH = gh - size * 3
    const i = lineAt(g.track, t), line = g.track[i]
    const laneH = lanesH / Math.max(1, g.lanes.length)
    g.lanes.forEach((l, li) => {
      drawLane(c, l, line, t, top + li * laneH + 6, w, laneH - 12, mode)
      if (mode === 'pass' && l.names.length > 1) {
        const now = turnOf(i, l.names.length), next = turnOf(i + 1, l.names.length)
        c.font = `${Math.min(24, laneH * 0.2)}px ${DISPLAY}`
        c.fillStyle = l.color
        c.fillText(now === next || i === g.track.length - 1 ? l.names[now] : `${l.names[now]} → ${l.names[next]}`, w * 0.04, top + li * laneH + 30)
      }
    })
    const ty = top + lanesH + size * 1.15
    const color = g.lanes.length === 1 ? g.lanes[0].color : GOLD
    const hidden = (n: number) => mode === 'memory' && n % 2 === 1
    if (hidden(i)) {
      c.font = `${size}px ${DISPLAY}`; c.fillStyle = DIM
      const s = '? ? ?'; c.fillText(s, (w - c.measureText(s).width) / 2, ty)
    } else drawText(c, line, t, ty, size, w, color, true)
    if (!hidden(i + 1)) drawText(c, g.track[i + 1], t, ty + size * 1.25, size * 0.62, w, color, false)
    // A shrinking bar counts down to the first word after a pause.
    const wait = line[0].t - t
    if (wait > 0.1 && wait < 4) { c.fillStyle = color; const bw = (w * 0.3 * wait) / 4; bar(c, w / 2 - bw / 2, ty - size * 1.2, bw, 6) }
  })
}
