import { hearSinging } from './singing'
import type { Track } from './types'

const STEP = 0.05

/** What was heard, by the music's own clock. */
export class Timeline {
  readonly frames: { at: number; tones: Float32Array | null }[] = []
  private readonly sound = new Map<number, Float32Array>()
  add(at: number, sound: Float32Array, tones: Float32Array | null) {
    this.frames.push({ at, tones })
    const i = Math.round(at / STEP)
    if (i >= 0 && !this.sound.has(i)) this.sound.set(i, sound.slice())
  }
  /** Evenly spaced; gaps of a moment are filled, parts that were never played stay unheard. */
  grid(): Grid | null {
    const keys = [...this.sound.keys()].sort((a, b) => a - b)
    if (keys.length * STEP < 15) return null
    const from = keys[0], rows: number[] = [], index: number[] = []
    for (let k = 0; k < keys.length; k++) {
      const next = keys[k + 1] ?? keys[k] + 1, hold = next - keys[k] <= 6 ? next - keys[k] : 1
      for (let j = 0; j < hold; j++) { index.push(keys[k] + j - from); rows.push(...this.sound.get(keys[k])!) }
    }
    const { voice, start } = hearSinging(Float32Array.from(rows)), size = index[index.length - 1] + 1
    const g: Grid = { from: from * STEP, voice: new Float32Array(size), start: new Float32Array(size), heard: new Uint8Array(size) }
    index.forEach((i, r) => { g.voice[i] = voice[r]; g.start[i] = start[r]; g.heard[i] = 1 })
    return g
  }
}
export interface Grid { from: number; voice: Float32Array; start: Float32Array; heard: Uint8Array }

export interface Fit {
  /** Seconds to add, for each line. All the same unless the video has an extra piece. */
  shifts: number[]; parts: number; sure: boolean; gain: number
}

/**
 * How far the text can be off. It was timed on the album recording: a clip that is four
 * seconds longer can start four seconds later at most.
 */
export const roomFor = (length: number, textLength?: number): [number, number] => {
  if (!length || !textLength || Math.abs(length - textLength) > 90) return [-15, 15]
  const d = length - textLength
  return [Math.min(0, d) - 1.5, Math.max(0, d) + 1.5]
}

/** Lays the lines over the singing, within the room there is. */
export function findShift(track: Track, g: Grid, [lo, hi]: [number, number]): Fit | null {
  const n = g.voice.length
  const level = (x: Float32Array, top: number) => {
    let c = 0, m = 0, v = 0
    for (let i = 0; i < n; i++) if (g.heard[i]) { c++; m += x[i] }
    m /= c
    for (let i = 0; i < n; i++) if (g.heard[i]) v += (x[i] - m) ** 2
    const sd = Math.sqrt(v / c) || 1, total = new Float64Array(n + 1)
    for (let i = 0; i < n; i++) total[i + 1] = total[i] + (g.heard[i] ? Math.max(-2.5, Math.min(top, (x[i] - m) / sd)) : 0)
    return total
  }
  const voice = level(g.voice, 2.5), start = level(g.start, 4), count = new Uint32Array(n + 1)
  for (let i = 0; i < n; i++) count[i + 1] = count[i] + g.heard[i]
  const ix = (t: number) => Math.max(0, Math.min(n, Math.round((t - g.from) / STEP)))
  const mean = (total: Float64Array, a: number, b: number) => { const i = ix(a), j = ix(b), c = count[Math.max(i, j)] - count[i]; return c ? (total[j] - total[i]) / c : 0 }
  const lines = track.map(l => ({ a: l[0].t, b: l[l.length - 1].t + l[l.length - 1].d })), S = Math.round((hi - lo) / STEP) + 1, at = (s: number) => lo + s * STEP
  // fits[s][line]: a start where a line begins, a voice right after it, silence in the pause before.
  const fits = Array.from({ length: S }, (_, s) => Float32Array.from(lines, (l, i) => {
    const a = l.a + at(s), q = i ? lines[i - 1].b + 0.8 + at(s) : a - 8
    if (count[ix(a + 0.15)] - count[ix(a - 0.1)] < 3) return NaN
    return mean(start, a - 0.1, a + 0.15) + mean(voice, a, Math.min(l.b + at(s), a + 3)) - (a - 0.2 - q > 1 ? 0.5 * mean(voice, q, a - 0.2) : 0)
  }))
  const all = fits.map(f => { let v = 0, k = 0; for (const x of f) if (!Number.isNaN(x)) { v += x; k++ } return { v: k >= 4 ? v / k : -Infinity, k } })
  let best = 0
  all.forEach((x, s) => { if (x.v > all[best].v) best = s })
  if (all[best].v === -Infinity) return null
  const second = Math.max(-Infinity, ...all.filter((_, s) => Math.abs(s - best) * STEP > 0.6).map(x => x.v))
  const gain = (second === -Infinity ? 2.5 : all[best].v - second) * Math.sqrt(all[best].k), one = Math.round(at(best) * 100) / 100
  const single: Fit = { shifts: lines.map(() => one), parts: 1, sure: gain > 2, gain }
  if (hi - lo < 5.5 || lines.length < 12 || fits[best].some(Number.isNaN)) return single

  // A clip may pause the song for a scene. Then the text shifts again halfway: only ever
  // further, and only when the lines gain clearly by it.
  const later = hi > -lo, value = (s: number, i: number) => { const v = fits[later ? s : S - 1 - s][i]; return Number.isNaN(v) ? -1 : v }, JUMP = 8.5
  let cost = Float64Array.from({ length: S }, (_, s) => value(s, 0))
  const came: Uint16Array[] = []
  for (let i = 1; i < lines.length; i++) {
    const next = new Float64Array(S), from = new Uint16Array(S)
    let top = 0
    for (let s = 0; s < S; s++) {
      if (cost[s] > cost[top]) top = s
      const stay = cost[s] >= cost[top] - JUMP
      from[s] = stay ? s : top; next[s] = (stay ? cost[s] : cost[top] - JUMP) + value(s, i)
    }
    came.push(from); cost = next
  }
  let s = 0
  cost.forEach((v, k) => { if (v > cost[s]) s = k })
  const way = [s]
  for (let i = came.length - 1; i >= 0; i--) { s = came[i][s]; way.push(s) }
  const shifts = way.reverse().map(k => Math.round(at(later ? k : S - 1 - k) * 100) / 100), cuts = shifts.flatMap((x, i) => i && Math.abs(x - shifts[i - 1]) > 0.3 ? [i] : [])
  // A piece of a line or two is a mistake, not a scene.
  const sizes = [0, ...cuts, shifts.length].map((c, i, a) => i ? c - a[i - 1] : 99)
  return cuts.length && cuts.length <= 2 && Math.min(...sizes) >= 4 ? { shifts, parts: cuts.length + 1, sure: false, gain } : single
}
