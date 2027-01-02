import type { Mode, Note, Track } from './types'

export type Difficulty = 'easy' | 'normal' | 'hard'
const TOLERANCE: Record<Difficulty, number> = { easy: 2.2, normal: 1.4, hard: 0.8 }
/** Nobody fills a note to the last millisecond; consonants eat part of it. */
const FULL = 0.8
export const RACE_TARGET = 3000
export const MAX_SCORE = 10000

/** What a mic hears in one frame. `midi` is null for a voice without a clear tone. */
export interface Heard { voiced: boolean; midi: number | null }
export interface Segment { t0: number; t1: number; midi: number; ok: boolean; note: number }

const weight = (n: Note) => n.type === 'freestyle' ? 0 : n.d * (n.type === 'golden' ? 2 : 1)

/** The sung tone moved to the octave nearest the note: a bass may sing a soprano's part. */
export const fold = (midi: number, target: number) => midi - 12 * Math.round((midi - target) / 12)

export function isHit(n: Note, h: Heard, difficulty: Difficulty): boolean {
  if (!h.voiced) return false
  if (n.pitch === null || n.type === 'rap') return true
  return h.midi !== null && Math.abs(fold(h.midi, n.pitch) - n.pitch) <= TOLERANCE[difficulty]
}

export class Singer {
  readonly notes: Note[]
  readonly hit: Float64Array
  segments: Segment[] = []
  score = 0
  /** Good lines in a row. Only for show: it scores nothing. */
  streak = 0
  lastLine: { index: number; quality: number } | null = null
  private readonly total: number
  private readonly lineOf: number[] = []
  private judged = 0
  private bonus = 0

  constructor(readonly track: Track, private difficulty: Difficulty) {
    this.notes = track.flat()
    track.forEach((l, i) => l.forEach(() => this.lineOf.push(i)))
    this.hit = new Float64Array(this.notes.length)
    this.total = this.notes.reduce((s, n) => s + weight(n), 0) || 1
  }

  noteAt(t: number): number {
    return this.notes.findIndex(n => t >= n.t && t < n.t + n.d)
  }

  hitsAt(t: number, h: Heard): boolean {
    const n = this.notes[this.noteAt(t)]
    return !!n && isHit(n, h, this.difficulty)
  }

  /** Credits what was heard between `from` and `to`, both in song time. */
  update(from: number, to: number, h: Heard, allowed = true) {
    if (to > from && to - from < 0.3) {
      for (let i = 0; i < this.notes.length; i++) {
        const n = this.notes[i]
        if (n.t >= to) break
        const a = Math.max(from, n.t), b = Math.min(to, n.t + n.d)
        if (b <= a || n.type === 'freestyle') continue
        const ok = allowed && isHit(n, h, this.difficulty)
        if (ok) this.hit[i] += b - a
        if (h.voiced) {
          const midi = n.pitch === null ? 0 : h.midi === null ? n.pitch : fold(h.midi, n.pitch)
          const last = this.segments[this.segments.length - 1]
          if (last && last.note === i && last.ok === ok && Math.abs(last.midi - midi) < 0.6 && a - last.t1 < 0.05) last.t1 = b
          else this.segments.push({ t0: a, t1: b, midi, ok, note: i })
        }
      }
    }
    while (this.judged < this.track.length) {
      const line = this.track[this.judged], end = line[line.length - 1]
      if (to < end.t + end.d) break
      const quality = this.quality(this.judged)
      this.bonus += quality >= 0.9 ? 1 : quality >= 0.6 ? 0.5 : 0
      this.streak = quality >= 0.8 ? this.streak + 1 : 0
      this.lastLine = { index: this.judged++, quality }
    }
    let sum = 0
    this.notes.forEach((n, i) => { sum += weight(n) * this.fraction(i) })
    this.score = Math.round((9000 * sum) / this.total + (1000 * this.bonus) / this.track.length)
  }

  private fraction(i: number) { return Math.min(1, this.hit[i] / (this.notes[i].d * FULL)) }

  private quality(line: number): number {
    let got = 0, all = 0
    this.notes.forEach((n, i) => {
      if (this.lineOf[i] !== line) return
      got += weight(n) * this.fraction(i)
      all += weight(n)
    })
    return all ? got / all : 0
  }
}

export const praise = (q: number) =>
  q >= 0.95 ? 'Perfect!' : q >= 0.8 ? 'Straf!' : q >= 0.6 ? 'Goed bezig' : q >= 0.35 ? 'Gaat wel' : q >= 0.1 ? 'Oei' : 'Hallo?'

/** Short rounds stop at the first line break after `seconds` of singing. */
export function shorten(track: Track, seconds: number): Track {
  const from = track[0]?.[0]?.t ?? 0
  const kept = track.filter(l => l[0].t < from + seconds)
  return kept.length ? kept : track
}

export const trackEnd = (t: Track) => { const n = t[t.length - 1]?.at(-1); return n ? n.t + n.d : 0 }

/** Which of a team's singers holds the mic. Swaps every four lines. */
export const turnOf = (line: number, singers: number) => Math.floor(line / 4) % Math.max(1, singers)

export const MODES: Record<Mode, { name: string; rule: string; party: boolean }> = {
  classic: { name: 'Klassiek', rule: 'Zing zo juist mogelijk. Hoogste score wint.', party: true },
  blind: { name: 'Blind', rule: 'Geen notenbalken. Je moet de melodie kennen.', party: true },
  memory: { name: 'Zwart gat', rule: 'Om de andere regel verdwijnt de tekst.', party: true },
  pass: { name: 'Geef door', rule: 'De micro wisselt van hand om de vier regels.', party: true },
  race: { name: 'Race', rule: `Wie eerst ${RACE_TARGET} punten heeft, wint meteen.`, party: true },
  mix: { name: 'Nummermix', rule: 'Vier nummers na elkaar, van elk een halve minuut.', party: true },
  coop: { name: 'Samen', rule: 'Punten tellen alleen als iedereen tegelijk juist zit.', party: false },
}
