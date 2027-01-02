import { expect, test } from 'vitest'
import { demoSongs } from '../src/lib/demo'
import { MelodyBook, MelodyEar } from '../src/lib/melody'
import type { Note } from '../src/lib/types'
import { mix } from './mix'

function learn(notes: Note[], band: number, late = 0) {
  const rate = 22050, size = 2048, end = notes.at(-1)!.t + 2
  const { l, r } = mix(notes, rate, end, band)
  const given = notes.map(n => ({ ...n, t: n.t + late })), ear = new MelodyEar(rate, size), book = new MelodyBook(given)
  for (let i = 0; i + size < l.length; i += 441) {
    const w = book.at((i + size / 2) / rate), tones = w >= 0 ? ear.hear(l.subarray(i, i + size), r.subarray(i, i + size)) : null
    if (tones) book.add(w, tones)
  }
  const got = book.tones(), off = (a: number, b: number) => { const d = Math.abs(a - b) % 12; return Math.min(d, 12 - d) }
  return { right: got.filter((g, i) => g !== null && off(g, notes[i].pitch!) < 1).length / notes.length, wrong: got.filter((g, i) => g !== null && off(g, notes[i].pitch!) >= 1).length / notes.length }
}

const CASES = [['alone', 0, 0, 0], ['band', 0, 1, 0], ['low voice', -9, 1, 0], ['loud band', 3, 1.6, 0], ['text 80 ms late', 0, 1, 0.08]] as const

// Minutes of music per test: slow build machines need more than the usual five seconds.
for (const song of demoSongs) for (const [name, shift, band, late] of CASES) test(`finds the sung tones: ${song.title}, ${name}`, { timeout: 30000 }, () => {
  const notes = song.tracks[0].flat().map(n => ({ ...n, pitch: n.pitch! + shift }))
  expect(learn(notes, band, late).right).toBeGreaterThan(name === 'alone' ? 0.95 : 0.8)
})

test('leaves syllables without any sound open', () => {
  const ear = new MelodyEar(22050, 2048), quiet = new Float32Array(2048)
  expect(ear.hear(quiet, quiet)).toBeNull()
  expect(new MelodyBook(demoSongs[0].tracks[0].flat()).tones().every(t => t === null)).toBe(true)
})
