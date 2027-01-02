import type { Song, Track } from './types'

/** People press a moment after they hear. */
const REACTION = 0.12

/** The shift that makes a line start at the moment somebody pressed, in media time. */
export const offsetFrom = (lineStart: number, pressedAt: number) => Math.round((pressedAt - REACTION - lineStart) * 100) / 100

/**
 * Gives every line its own start. Syllables keep their proportions and are squeezed when the
 * next line comes sooner. Lines after the last press move along with it.
 */
export function retimeLines(track: Track, pressed: (number | null)[]): Track {
  let moved = 0
  const starts = track.map((l, i) => {
    const p = pressed[i]
    if (p != null) moved = p - REACTION - l[0].t
    return l[0].t + moved
  })
  return track.map((l, i) => {
    const last = l[l.length - 1], length = last.t + last.d - l[0].t
    const room = (starts[i + 1] ?? Infinity) - starts[i] - 0.05
    const k = length > 0 ? Math.min(1, Math.max(0.1, room / length)) : 1
    return l.map(n => ({ ...n, t: starts[i] + (n.t - l[0].t) * k, d: n.d * k }))
  })
}

/** Tones the app worked out belong to the old timing. Without them it will listen again. */
export const forgetLearnt = (song: Song): Song => !song.autoMelody ? song
  : { ...song, autoMelody: undefined, tracks: song.tracks.map(t => t.map(l => l.map(n => ({ ...n, pitch: null })))) }
