import { fold, Singer, turnOf } from './engine'
import type { Particles } from './fx'
import { isCalm, textScale } from './look'
import { COLORS, SHAPES, type Line, type Mode, type Note, type Track } from './types'

const WHITE = '#ffffff', INK = '#070a18', GOLD = '#ffc940'
const DISPLAY = '"Lexend Variable", sans-serif'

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

/** `live` is the mic right now: its loudness, and the tone when there is one. */
export interface Lane { singer: Singer; color: string; names: string[]; live?: { level: number; midi: number | null; at: number } }
export interface Group { track: Track; lanes: Lane[] }
export interface Fx { particles: Particles; dt: number }

const alpha = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0')

function pill(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.beginPath(); c.roundRect(x, y, Math.max(w, 3), h, Math.min(h, Math.max(w, 3)) / 2)
}
/** The shape that goes with a singer's colour. */
function mark(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const shape = SHAPES[Math.max(0, COLORS.indexOf(color))]
  c.fillStyle = color; c.beginPath()
  if (shape === 'circle') c.arc(x, y, r, 0, 7)
  else if (shape === 'square') c.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8)
  else if (shape === 'triangle') { c.moveTo(x, y - r); c.lineTo(x + r * 1.1, y + r * 0.9); c.lineTo(x - r * 1.1, y + r * 0.9) }
  else { c.moveTo(x, y - r * 1.2); c.lineTo(x + r * 1.2, y); c.lineTo(x, y + r * 1.2); c.lineTo(x - r * 1.2, y) }
  c.fill()
}
/** A lit tube: soft halo, body, and a highlight along the top. */
function tube(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, glow: number) {
  if (glow) {
    c.fillStyle = alpha(color, 0.1 * glow); pill(c, x - h * 0.5, y - h * 0.5, w + h, h * 2); c.fill()
    c.fillStyle = alpha(color, 0.18 * glow); pill(c, x - h * 0.22, y - h * 0.22, w + h * 0.44, h * 1.44); c.fill()
  }
  c.fillStyle = color; pill(c, x, y, w, h); c.fill()
  c.fillStyle = 'rgba(255,255,255,.38)'; pill(c, x + h * 0.25, y + h * 0.16, w - h * 0.5, h * 0.24)
  if (w > h) c.fill()
}

function drawLane(c: CanvasRenderingContext2D, lane: Lane, line: Line, t: number, y: number, w: number, h: number, mode: Mode, fx?: Fx) {
  const from = line[0].t - 0.15, last = line[line.length - 1], to = last.t + last.d + 0.15
  const edge = w * 0.02, pad = w * 0.045
  const x = (s: number) => pad + ((s - from) / (to - from)) * (w - 2 * pad)
  const tones = line.flatMap(n => n.pitch === null ? [] : [n.pitch])
  const mid = tones.length ? (Math.min(...tones) + Math.max(...tones)) / 2 : 60
  const range = Math.max(14, tones.length ? Math.max(...tones) - Math.min(...tones) + 6 : 0)
  const bh = Math.max(9, Math.min(h / 6, 30))
  const py = (m: number | null) => y + h / 2 - (((m ?? mid) - mid) / range) * (h - bh) - bh / 2
  const clampTone = (m: number) => Math.max(mid - range / 2, Math.min(mid + range / 2, m))

  const bg = c.createLinearGradient(edge, 0, w - edge, 0)
  bg.addColorStop(0, alpha(lane.color, 0.26)); bg.addColorStop(0.25, 'rgba(7,10,24,.66)'); bg.addColorStop(1, 'rgba(7,10,24,.5)')
  c.fillStyle = bg
  c.beginPath(); c.roundRect(edge, y, w - 2 * edge, h, 14); c.fill()
  c.fillStyle = lane.color
  c.beginPath(); c.roundRect(edge, y, 6, h, 3); c.fill()
  mark(c, edge + 22, y + h / 2, Math.min(11, h / 4), lane.color)
  c.fillStyle = 'rgba(255,255,255,.055)'
  for (let i = 1; i < 6; i++) c.fillRect(pad, y + (h * i) / 6, w - 2 * pad, 1)

  const sung = lane.live?.at ?? t
  if (mode !== 'blind') {
    for (const n of line) {
      const nx = x(n.t), nw = x(n.t + n.d) - nx, ny = py(n.pitch)
      const gold = n.type === 'golden'
      c.fillStyle = gold ? alpha(GOLD, 0.34) : n.type === 'freestyle' ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.17)'
      pill(c, nx, ny, nw, bh); c.fill()
      c.lineWidth = 1.5
      c.strokeStyle = gold ? GOLD : 'rgba(255,255,255,.4)'
      c.stroke()
      if (gold) {
        // A glint running along golden notes.
        const g = nx + ((performance.now() / 900) % 1) * nw
        c.fillStyle = 'rgba(255,255,255,.7)'
        c.beginPath(); c.arc(g, ny + bh / 2, bh * 0.2, 0, 7); c.fill()
      }
    }
    for (let i = lane.singer.segments.length - 1; i >= 0; i--) {
      const s = lane.singer.segments[i]
      if (s.t1 < from) break
      const n = line.find(n => s.t0 >= n.t - 0.001 && s.t0 < n.t + n.d)
      if (!n) continue
      const sx = x(s.t0), sw = x(s.t1) - sx
      if (s.ok) tube(c, sx, py(n.pitch), sw, bh, n.type === 'golden' ? GOLD : lane.color, 1)
      else {
        // A miss shows how far off it was.
        c.fillStyle = alpha(lane.color, 0.4)
        pill(c, sx, py(n.pitch === null ? null : clampTone(fold(s.midi, n.pitch))) + bh * 0.3, sw, bh * 0.4); c.fill()
      }
    }
  }
  if (t >= from && t <= to) {
    const g = c.createLinearGradient(0, y, 0, y + h)
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g; c.fillRect(x(t) - 1, y, 2, h)
  }
  const live = lane.live
  if (live && live.midi !== null && sung >= from && sung <= to && mode !== 'blind') {
    // The singer's own voice as a ball: it lands in the note when the tone is right.
    const near = line.reduce<Note>((a, n) => Math.abs(n.t + n.d / 2 - sung) < Math.abs(a.t + a.d / 2 - sung) ? n : a, line[0])
    const s = lane.singer.segments[lane.singer.segments.length - 1]
    const hit = !!s?.ok && sung - s.t1 < 0.06
    const cy = py(near.pitch === null ? null : hit ? near.pitch : clampTone(fold(live.midi, near.pitch))) + bh / 2, cx = x(sung)
    const r = bh * (0.42 + Math.min(0.5, Math.sqrt(live.level) * 0.9))
    c.fillStyle = alpha(lane.color, 0.25); c.beginPath(); c.arc(cx, cy, r * 2.1, 0, 7); c.fill()
    c.fillStyle = hit ? WHITE : lane.color; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill()
    if (hit && fx && !isCalm() && Math.random() < fx.dt * 34) fx.particles.spark(cx, cy, near.type === 'golden' ? GOLD : lane.color, 2)
  }
}

function drawText(c: CanvasRenderingContext2D, line: Line | undefined, t: number, y: number, size: number, w: number, color: string, active: boolean) {
  if (!line) return
  const texts = line.map((n, i) => (i ? n.text : n.text.trimStart()).replace(/^~/, ''))
  c.font = `800 ${size}px ${DISPLAY}`
  const full = c.measureText(texts.join('')).width
  if (full > w * 0.92) { size *= (w * 0.92) / full; c.font = `800 ${size}px ${DISPLAY}` }
  const widths = texts.map(s => c.measureText(s).width)
  const left = (w - widths.reduce((a, b) => a + b, 0)) / 2
  c.lineJoin = 'round'
  if (active) {
    c.strokeStyle = alpha(INK, 0.85); c.lineWidth = size * 0.16
    c.strokeText(texts.join(''), left, y)
  }
  let x = left
  texts.forEach((s, i) => {
    const n = line[i], done = active ? Math.max(0, Math.min(1, (t - n.t) / n.d)) : 0
    // The syllable being sung hops up a little.
    const lift = !isCalm() && done > 0 && done < 1 ? Math.sin(done * Math.PI) * size * 0.07 : 0
    c.fillStyle = active ? WHITE : 'rgba(255,255,255,.5)'
    c.fillText(s, x, y - lift)
    if (done) {
      c.save()
      c.beginPath(); c.rect(x - 1, y - size * 1.3, widths[i] * done + 1, size * 2); c.clip()
      c.fillStyle = color
      c.fillText(s, x, y - lift)
      c.restore()
    }
    x += widths[i]
  })
}

export function drawStage(canvas: HTMLCanvasElement, groups: Group[], t: number, mode: Mode, fx?: Fx) {
  const c = canvas.getContext('2d')!
  const dpr = Math.min(2, window.devicePixelRatio || 1)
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
    const size = Math.min(gh * (groups.length > 1 ? 0.2 : 0.17), w / 20) * textScale()
    const lanesH = gh - size * 3
    const i = lineAt(g.track, t), line = g.track[i]
    const laneH = lanesH / Math.max(1, g.lanes.length)
    g.lanes.forEach((l, li) => {
      const y = top + li * laneH + 4, h = laneH - 8
      drawLane(c, l, line, t, y, w, h, mode, fx)
      if (mode === 'pass' && l.names.length > 1) {
        const now = turnOf(i, l.names.length), next = turnOf(i + 1, l.names.length)
        const change = now !== next && i < g.track.length - 1
        const s = Math.max(15, Math.min(26, laneH * 0.2)), text = change ? `${l.names[now]} → ${l.names[next]}` : l.names[now]
        c.font = `800 ${s}px ${DISPLAY}`
        const tw = c.measureText(text).width
        c.fillStyle = change ? l.color : alpha(INK, 0.8); c.beginPath(); c.roundRect(w * 0.03, y + 6, tw + s, s * 1.5, s * 0.5); c.fill()
        c.fillStyle = change ? INK : l.color; c.fillText(text, w * 0.03 + s / 2, y + 6 + s * 1.1)
      }
    })
    const ty = top + lanesH + size * 1.2
    const color = g.lanes.length === 1 ? g.lanes[0].color : GOLD
    const hidden = (n: number) => mode === 'memory' && n % 2 === 1
    if (hidden(i)) {
      c.font = `800 ${size}px ${DISPLAY}`; c.fillStyle = 'rgba(255,255,255,.5)'
      const s = '? ? ?'; c.fillText(s, (w - c.measureText(s).width) / 2, ty)
    } else drawText(c, line, t, ty, size, w, color, true)
    if (!hidden(i + 1)) drawText(c, g.track[i + 1], t, ty + size * 1.25, size * 0.6, w, color, false)
    // Three, two, one before the first word after a pause.
    const wait = line[0].t - t
    if (wait > 0 && wait < 3 && (i === 0 || line[0].t - (g.track[i - 1].at(-1)!.t + g.track[i - 1].at(-1)!.d) > 3)) {
      const k = Math.ceil(wait), part = k - wait, s = size * (2.2 - part * 0.7)
      c.font = `800 ${s}px ${DISPLAY}`; c.globalAlpha = Math.min(1, (1 - part) * 2)
      c.strokeStyle = INK; c.lineWidth = s * 0.14; c.lineJoin = 'round'
      const nx = (w - c.measureText(String(k)).width) / 2, ny = top + lanesH / 2 + s * 0.36
      c.strokeText(String(k), nx, ny); c.fillStyle = color; c.fillText(String(k), nx, ny)
      c.globalAlpha = 1
    }
  })
  fx?.particles.draw(c, fx.dt)
}
