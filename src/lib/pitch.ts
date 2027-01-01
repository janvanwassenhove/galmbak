export interface Pitch { midi: number; clarity: number }

export const rms = (b: Float32Array) => {
  let s = 0
  for (let i = 0; i < b.length; i++) s += b[i] * b[i]
  return Math.sqrt(s / b.length)
}

const nsdf = new Float32Array(2048)

/** McLeod pitch method, on a half-rate copy: singing stays far below 1 kHz. */
export function detectPitch(input: Float32Array, sampleRate: number): Pitch | null {
  const n = input.length >> 1
  const x = new Float32Array(n)
  let mean = 0
  for (let i = 0; i < n; i++) { x[i] = (input[2 * i] + input[2 * i + 1]) / 2; mean += x[i] }
  mean /= n
  for (let i = 0; i < n; i++) x[i] -= mean
  const rate = sampleRate / 2
  const min = Math.floor(rate / 1100)
  const max = Math.min(n - 64, Math.ceil(rate / 75))

  for (let lag = 0; lag <= max; lag++) {
    let ac = 0, m = 0
    for (let i = 0; i < n - lag; i++) { ac += x[i] * x[i + lag]; m += x[i] * x[i] + x[i + lag] * x[i + lag] }
    nsdf[lag] = m > 0 ? (2 * ac) / m : 0
  }
  // Skip the peak at lag zero, then take the first peak nearly as good as the best one.
  let lag = 1
  while (lag < max && nsdf[lag] > 0) lag++
  const peaks: number[] = []
  let best = 0
  for (lag = Math.max(lag, min); lag < max; lag++) {
    if (nsdf[lag] > 0.3 && nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] > nsdf[lag + 1]) {
      peaks.push(lag)
      best = Math.max(best, nsdf[lag])
    }
  }
  if (best < 0.6) return null
  const p = peaks.find(i => nsdf[i] >= best * 0.9)!
  const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1]
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1)
  return { midi: 69 + 12 * Math.log2(rate / (p + shift) / 440), clarity: b }
}
