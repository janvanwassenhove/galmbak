import { expect, test } from 'vitest'
import { findOffset, Timeline } from '../src/lib/align'
import { MelodyEar } from '../src/lib/melody'
import type { Line, Track } from '../src/lib/types'
import { mix } from './mix'

/** A made-up song: an intro with a solo in the middle, uneven lines, a break, and sloppy text times. */
function song(seed: number, o: { solo: boolean; gap: number; jitter: number }) {
  let s = seed * 7919 + 1
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const voice: Line = [], solo: Line = [], text: Track = []
  const intro = 5 + rnd() * 9, scale = [57, 60, 62, 64, 65, 67, 69]
  let t = intro
  for (let i = 0; i < 14; i++) {
    if (i === 7) t += 5 + rnd() * 5
    const start = t, n = 4 + Math.floor(rnd() * 6)
    for (let k = 0; k < n; k++) { const d = 0.18 + rnd() * 0.4; voice.push({ t, d: d * 0.92, pitch: scale[Math.floor(rnd() * 7)], text: 'la', type: 'normal' }); t += d }
    // The text knows roughly when a line starts, and only guesses the syllables.
    const a = start + (rnd() - 0.5) * 2 * o.jitter, step = Math.min(0.42, (t - start) / n * 1.15)
    text.push(Array.from({ length: n }, (_, k) => ({ t: a + k * step, d: step * 0.9, pitch: null, text: 'la', type: 'normal' as const })))
    t += o.gap * (0.3 + rnd() * 1.4)
  }
  if (o.solo) for (let x = 0.5; x < intro - 0.6; x += 0.5) solo.push({ t: x, d: 0.45, pitch: scale[Math.floor(rnd() * 7)] + 12, text: '', type: 'normal' })
  return { voice, solo, text, end: t + 4 }
}
function listen(x: ReturnType<typeof song>, until = 1e9) {
  const rate = 22050, size = 2048, a = mix(x.voice, rate, x.end), b = mix(x.solo, rate, x.end, 0), ear = new MelodyEar(rate, size), heard = new Timeline()
  for (let i = 0; i < a.l.length; i++) { a.l[i] += b.l[i] * 0.6; a.r[i] += b.r[i] * 0.6 }
  for (let i = 0; i + size < a.l.length && i / rate < until; i += 1102) { const tones = ear.hear(a.l.subarray(i, i + size), a.r.subarray(i, i + size)); heard.add((i + size / 2) / rate, ear.voice, tones) }
  return heard
}
const moved = (t: Track, s: number) => t.map(l => l.map(n => ({ ...n, t: n.t - s })))

const SLOW = { timeout: 90000 }

test('lays the text over the singing, whatever the shift', SLOW, () => {
  for (const [seed, s, o] of [[1, 2.5, { solo: true, gap: 1.2, jitter: 0.15 }], [3, -1.8, { solo: true, gap: 0.3, jitter: 0.15 }], [4, 6.2, { solo: true, gap: 0.8, jitter: 0.35 }]] as const) {
    const x = song(seed, o), f = findOffset(moved(x.text, s), listen(x))!
    expect(Math.abs(f.offset - s)).toBeLessThan(0.2)
    expect(f.sure).toBe(true)
  }
})

test('admits it when the text belongs to another song', SLOW, () => {
  const o = { solo: true, gap: 0.9, jitter: 0.2 }, heard = listen(song(1, o))
  for (const other of [2, 3, 4, 5, 6, 7, 8]) expect(findOffset(song(other, o).text, heard)?.sure ?? false).toBe(false)
})
