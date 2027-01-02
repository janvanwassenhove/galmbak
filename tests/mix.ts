import type { Line } from '../src/lib/types'

/** A small band: a vibrato voice and bass in the middle, chords left and right, drums on top. */
export function mix(line: Line, rate: number, secs: number, band = 1) {
  const n = Math.floor(rate * secs), l = new Float32Array(n), r = new Float32Array(n)
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)
  const put = (from: number, d: number, f: number, harmonics: number[], level: number, pan: number, vib = 0) => {
    let phase = 0
    for (let i = Math.floor(from * rate), e = Math.min(n, Math.floor((from + d) * rate)); i < e; i++) {
      const t = i / rate - from, env = Math.min(1, t / 0.03, (d - t) / 0.04)
      phase += (2 * Math.PI * f * (1 + vib * Math.sin(2 * Math.PI * 5.5 * t))) / rate
      let v = 0
      harmonics.forEach((a, h) => { v += a * Math.sin(phase * (h + 1)) })
      l[i] += v * env * level * Math.min(1, 1 - pan); r[i] += v * env * level * Math.min(1, 1 + pan)
    }
  }
  for (const w of line) put(w.t, w.d, hz(w.pitch!), [1, 0.8, 0.9, 0.5, 0.45, 0.3, 0.2, 0.15], 0.13, 0, 0.012)
  const chords = [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]]
  for (let b = 0; b * 2 < secs; b++) {
    const c = chords[b % 4]
    c.forEach((m, i) => put(b * 2, 2, hz(m), [1, 0.5, 0.33, 0.25, 0.2], 0.08 * band, [-0.8, 0.7, -0.5][i]))
    for (let k = 0; k < 4; k++) put(b * 2 + k / 2, 0.45, hz(c[0] - 24), [1, 0.6, 0.3, 0.15], 0.2 * band, 0)
  }
  for (let b = 0; b * 0.25 < secs; b++) for (let i = 0; i < rate * 0.05; i++) {
    const at = Math.floor(b * 0.25 * rate) + i, v = noise() * 0.16 * band * Math.exp(-i / (rate * 0.012))
    if (at < n) { l[at] += v; r[at] += v }
  }
  return { l, r }
}
