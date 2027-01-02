import type { Song } from './types'

/** The file of a karaoke version is kept beside the song's own. */
export const karaokeFileId = (id: string) => `${id}-k`

/** The song as it plays without the singer: other music, own shift and key, same lyrics and tones. */
export function asKaraoke(song: Song): Song {
  const k = song.karaoke
  if (!k) return song
  const up = k.transpose ?? 0
  return {
    ...song, source: k.source, offset: k.offset, animated: k.animated ?? song.animated,
    // Softening the singer in your own file plays that same file.
    id: k.source.kind === 'file' && !k.source.soft ? karaokeFileId(song.id) : song.id,
    tracks: up ? song.tracks.map(t => t.map(l => l.map(n => ({ ...n, pitch: n.pitch === null ? null : n.pitch + up })))) : song.tracks,
  }
}

/** Keeps a shift with the version it was made for. */
export const withOffset = (song: Song, karaoke: boolean, offset: number): Song =>
  karaoke && song.karaoke ? { ...song, karaoke: { ...song.karaoke, offset } } : { ...song, offset }
