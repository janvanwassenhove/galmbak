import type { Track } from './types'

const STEP = 0.05

/** What was heard, by the music's own clock. */
export class Timeline {
  readonly frames: { at: number; voice: number; tones: Float32Array | null }[] = []
  add(at: number, voice: number, tones: Float32Array | null) { this.frames.push({ at, voice, tones }) }
}

export interface Fit { offset: number; sure: boolean; gain: number }

/**
 * Finds the shift that lays the lines over the singing. A line should begin where the voice
 * comes up, be sung through, and have less voice just before it; before the first line there
 * should be none. One line proves little, all of them together usually leave one answer.
 */
export function findOffset(track: Track, heard: Timeline, limit = 15): Fit | null {
  if (!heard.frames.length || track.length < 5) return null
  const from = Math.min(...heard.frames.map(f => f.at)), size = Math.ceil((Math.max(...heard.frames.map(f => f.at)) - from) / STEP) + 1
  const sum = new Float64Array(size), n = new Uint16Array(size)
  for (const f of heard.frames) { const i = Math.round((f.at - from) / STEP); if (i >= 0 && i < size) { sum[i] += f.voice; n[i]++ } }
  const level = Array.from(sum, (v, i) => n[i] ? v / n[i] : NaN), known = level.filter(v => !Number.isNaN(v)).sort((a, b) => a - b)
  if (known.length * STEP < 20) return null
  const mid = known[known.length >> 1], spread = (known[Math.floor(known.length * 0.85)] - known[Math.floor(known.length * 0.15)]) / 2 || 1
  // Running totals make the mean over any stretch a single subtraction.
  const total = new Float64Array(size + 1), count = new Float64Array(size + 1)
  level.forEach((v, i) => {
    const ok = !Number.isNaN(v)
    total[i + 1] = total[i] + (ok ? Math.max(-1.5, Math.min(1.5, (v - mid) / spread)) : 0); count[i + 1] = count[i] + Number(ok)
  })
  const mean = (a: number, b: number): number | null => {
    const i = Math.max(0, Math.min(size, Math.round((a - from) / STEP))), j = Math.max(0, Math.min(size, Math.round((b - from) / STEP)))
    return j - i > 2 && count[j] - count[i] > (b - a) / STEP / 2 ? (total[j] - total[i]) / (count[j] - count[i]) : null
  }
  const lines = track.map(l => ({ a: l[0].t, b: l[l.length - 1].t + l[l.length - 1].d }))
  const score = (s: number, only?: (i: number) => boolean): number | null => {
    let v = 0, used = 0
    lines.forEach((l, i) => {
      if (only && !only(i)) return
      const before = i ? Math.min(0.5, Math.max(0.2, l.a - lines[i - 1].b)) : 1.5
      const quiet = mean(l.a + s - before, l.a + s - 0.03), start = mean(l.a + s, l.a + s + 0.45), body = mean(l.a + s, Math.min(l.b, l.a + 2.5) + s)
      if (quiet === null || start === null || body === null) return
      used++
      v += (start - quiet) + 0.8 * body
      // Long pauses say more than short ones.
      if (i && l.a - lines[i - 1].b > 2) { const pause = mean(lines[i - 1].b + s + 0.8, l.a + s - 0.1); if (pause !== null) v -= 1.2 * pause }
    })
    if (only) return used < 4 ? null : v / used
    if (used < 5 || used < lines.filter(l => l.a + s > from && l.a + s < from + size * STEP).length * 0.6) return null
    const intro = mean(Math.max(from, lines[0].a + s - 12), lines[0].a + s - 0.1)
    return v / used - (intro === null ? 0 : 0.35 * intro)
  }
  const all: { s: number; v: number }[] = []
  for (let s = -limit; s <= limit + 1e-9; s += STEP) { const v = score(s); if (v !== null) all.push({ s, v }) }
  if (all.length < 40) return null
  const best = all.reduce((a, b) => b.v > a.v ? b : a), rest = all.filter(x => Math.abs(x.s - best.s) > 0.8)
  const avg = all.reduce((t, x) => t + x.v, 0) / all.length, dev = Math.sqrt(all.reduce((t, x) => t + (x.v - avg) ** 2, 0) / all.length) || 1
  const second = Math.max(...rest.map(x => x.v)), gain = (best.v - second) / dev
  // The start and the end of the song must each back the answer: another song, or a version
  // that is cut differently, pleases one of them only.
  const inside = lines.flatMap((l, i) => l.a + best.s > from && l.a + best.s < from + size * STEP ? [i] : []), cut = inside[inside.length >> 1]
  const backs = (only: (i: number) => boolean) => {
    const at = score(best.s, only)
    if (at === null) return true
    const vs = all.map(x => score(x.s, only)).filter(v => v !== null), m = vs.reduce((a, b) => a + b, 0) / vs.length, d = Math.sqrt(vs.reduce((a, b) => a + (b - m) ** 2, 0) / vs.length) || 1
    return (at - m) / d > 1.5
  }
  return { offset: Math.round(best.s * 100) / 100, sure: gain > 1.5 && (best.v - avg) / dev > 2.4 && backs(i => i < cut) && backs(i => i >= cut), gain }
}
