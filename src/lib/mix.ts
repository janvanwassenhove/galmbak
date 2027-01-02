import type { Song, Track } from './types'

export interface Piece { song: Song; from: number; to: number }

/** A stretch of whole lines from the middle of a song, where the chorus tends to be. */
export function pieceOf(song: Song, secs = 28, rnd = Math.random): Piece {
  const t = song.tracks[0], start = (i: number) => t[i][0].t, last = t[t.length - 1].at(-1)!, end = last.t + last.d
  const long = t.flatMap((_, i) => i >= t.length * 0.15 && end - start(i) > secs * 0.8 ? [i] : [])
  // Starting after a pause gives singers time to find their feet.
  const calm = long.filter(i => i === 0 || start(i) - (t[i - 1].at(-1)!.t + t[i - 1].at(-1)!.d) > 0.6), from = calm.length > 2 ? calm : long
  const i = from.length ? from[Math.floor(rnd() * Math.max(1, from.length * 0.8))] : 0
  let j = i
  while (j < t.length - 1 && start(j + 1) - start(i) < secs) j++
  return { song, from: start(i), to: start(j) + 0.01 }
}
export const cutTo = (t: Track, p: { from: number; to: number }): Track => t.filter(l => l[0].t >= p.from - 0.01 && l[0].t <= p.to)

/** Songs whose text is known to fit come first; a mix leaves no time to put it right. */
export const mixFrom = (songs: Song[], n: number, shuffle: (s: Song[]) => Song[]): Piece[] =>
  [...shuffle(songs.filter(s => !s.check)), ...shuffle(songs.filter(s => s.check))].slice(0, n).map(s => pieceOf(s))
