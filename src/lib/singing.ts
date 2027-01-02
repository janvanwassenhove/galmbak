import { HIDDEN, INPUTS, SCALES, WEIGHTS } from './singing.generated'

/** Loudness per band, 24 of the middle and 24 of the sides, and then how clear the strongest tone is. */
export const BANDS = 24, SOUND = 2 * BANDS + 1

let net: { w1: Float32Array; b1: Float32Array; w2: Float32Array; b2: Float32Array } | null = null
function load() {
  if (net) return net
  const raw = Uint8Array.from(atob(WEIGHTS), c => c.charCodeAt(0)), all = new Int16Array(raw.buffer)
  let at = 0
  const take = (n: number, k: number) => Float32Array.from(all.subarray(at, at += n), v => v * k)
  return net = { w1: take(INPUTS * HIDDEN, SCALES[0]), b1: take(HIDDEN, SCALES[1]), w2: take(HIDDEN * 2, SCALES[2]), b2: take(2, SCALES[3]) }
}

/** Mean over `r` rows to either side, for each of `w` columns. */
function smooth(x: Float32Array, w: number, r: number): Float32Array {
  const n = x.length / w, out = new Float32Array(x.length), sum = new Float64Array(w)
  let a = 0, b = 0
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - r), to = Math.min(n, i + r + 1)
    while (b < to) { for (let k = 0; k < w; k++) sum[k] += x[b * w + k]; b++ }
    while (a < from) { for (let k = 0; k < w; k++) sum[k] -= x[a * w + k]; a++ }
    for (let k = 0; k < w; k++) out[i * w + k] = sum[k] / (b - a)
  }
  return out
}

/**
 * For evenly spaced rows of sound, 50 ms apart: how likely somebody sings, and how likely a
 * line begins. Both as log-odds.
 */
export function hearSinging(rows: Float32Array): { voice: Float32Array; start: Float32Array } {
  const n = rows.length / SOUND, { w1, b1, w2, b2 } = load()
  const part = (from: number, w: number) => { const p = new Float32Array(n * w); for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) p[i * w + k] = rows[i * SOUND + from + k]; return p }
  // What counts is how a moment differs from the rest of the song, not how loud the song is.
  const centred = (p: Float32Array) => { for (let k = 0; k < BANDS; k++) { let m = 0; for (let i = 0; i < n; i++) m += p[i * BANDS + k]; m /= n; for (let i = 0; i < n; i++) p[i * BANDS + k] -= m } return p }
  const mid = centred(part(0, BANDS)), side = centred(part(BANDS, BANDS)), clear = part(2 * BANDS, 1), sq = mid.map(v => v * v)
  const spread = (mean: Float32Array, r: number) => smooth(sq, BANDS, r).map((v, i) => Math.sqrt(Math.max(0, v - mean[i] * mean[i])))
  const a = smooth(mid, BANDS, 3), b = spread(a, 3), c = smooth(mid, BANDS, 15), d = spread(c, 15), e = smooth(side, BANDS, 3), g = smooth(clear, 1, 3), h = smooth(clear, 1, 15)
  const voice = new Float32Array(n), start = new Float32Array(n), x = new Float32Array(INPUTS)
  for (let i = 0; i < n; i++) {
    let p = 0
    for (const f of [a, b, c, d, e]) { x.set(f.subarray(i * BANDS, (i + 1) * BANDS), p); p += BANDS }
    x[p++] = g[i]; x[p++] = h[i]
    const back = Math.max(0, i - 5), ahead = Math.min(n - 1, i + 5)
    for (let k = 0; k < BANDS; k++) x[p++] = a[ahead * BANDS + k] - a[back * BANDS + k]
    let v = b2[0], s = b2[1]
    for (let j = 0; j < HIDDEN; j++) { let t = b1[j]; for (let k = 0; k < INPUTS; k++) t += w1[j * INPUTS + k] * x[k]; if (t > 0) { v += w2[j] * t; s += w2[HIDDEN + j] * t } }
    voice[i] = v; start[i] = s
  }
  return { voice, start }
}
