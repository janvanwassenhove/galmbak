import { findShift, roomFor, type Timeline } from './align'
import { searchLyrics, type LyricHit } from './lyrics'
import { MelodyBook, MelodyEar } from './melody'
import { mediaUrl } from './store'
import { forgetLearnt } from './sync'
import type { Song, Track } from './types'

export interface Learnt {
  song: Song
  /** sure: certainly right. likely: put in the best place, worth a look. unknown: nothing was changed. */
  state: 'sure' | 'likely' | 'unknown'
  /** How far the text moved, and in how many pieces. */
  moved: number; parts: number; tones: number
}

const canLearnTones = (s: Song) => s.autoMelody !== false && (!!s.autoMelody || s.tracks.flat(2).every(n => n.pitch === null))

/**
 * How long the recording is that the text was timed on. The same text stands in LRCLIB under
 * many lengths, because people upload it for clips as well, with the times of the album. The
 * length most of them agree on is the album's.
 */
export function albumLength(hits: LyricHit[], firstLine: number): number | undefined {
  const votes = new Map<number, number>()
  for (const h of hits) {
    const m = h.syncedLyrics?.match(/\[(\d+):(\d+(?:\.\d+)?)\][^\S\n]*\S/)
    if (!h.duration || !m || Math.abs(Number(m[1]) * 60 + Number(m[2]) - firstLine) > 0.4) continue
    const d = Math.round(h.duration)
    votes.set(d, (votes.get(d) ?? 0) + (/video|live|karaoke/i.test(`${h.albumName} ${h.trackName}`) ? 0.2 : 1))
  }
  // Lengths a second apart are the same recording.
  const near = (d: number) => [-1, 0, 1].reduce((s, k) => s + (votes.get(d + k) ?? 0), 0)
  return [...votes.keys()].sort((a, b) => near(b) - near(a) || (votes.get(b)! - votes.get(a)!) || a - b)[0]
}

/** Looks the album's length up for songs that were added before the app asked for it. */
export async function withTextLength(song: Song): Promise<Song> {
  if (song.textLength || !song.tracks[0]?.[0]) return song
  const hits = await searchLyrics(song.artist, song.title).catch(() => [])
  return { ...song, textLength: albumLength(hits, song.tracks[0][0][0].t) }
}

/** Moves every line by its own shift, keeping the first as the song's offset. */
function place(song: Song, shifts: number[]): Song {
  const first = shifts[0], move = (t: Track) => t.map((l, i) => {
    const d = (shifts[i] ?? shifts[shifts.length - 1]) - first
    return d ? l.map(n => ({ ...n, t: n.t + d })) : l
  })
  return { ...song, offset: first, tracks: shifts.some(s => s !== first) ? song.tracks.map(move) : song.tracks }
}

/** Puts the text in place and works out the tones from everything that was heard. */
export function finish(song: Song, heard: Timeline, o: { tones: boolean; length: number; offset?: number; keepOffset?: boolean }): Learnt {
  const grid = o.keepOffset ? null : heard.grid(), fit = grid && findShift(song.tracks[0], grid, roomFor(o.length, song.textLength))
  // With the album's length known there is so little room that the best place is usually right.
  const usable = !!fit && (fit.sure || (!!song.textLength && fit.gain > 0.4) || fit.parts > 1)
  const state = o.keepOffset || fit?.sure ? 'sure' : usable ? 'likely' : 'unknown'
  const before = o.offset ?? song.offset, shifts = usable ? fit!.shifts : [before], moved = Math.round((shifts[0] - song.offset) * 100) / 100
  const parts = usable ? fit!.parts : 1
  let out = place(Math.abs(moved) > 0.25 || parts > 1 ? forgetLearnt(song) : song, shifts)
  out = state === 'sure' ? { ...out, synced: o.keepOffset ? out.synced : 'app', check: undefined }
    : state === 'likely' ? { ...out, synced: 'app', check: parts > 1 ? 'De video heeft een extra stuk. De app heeft de tekst in delen gezet.' : 'De app heeft de tekst gezet, maar is niet helemaal zeker.' }
    : { ...out, synced: 'app', check: 'De app weet niet waar de tekst hoort.' }
  let tones = 0
  // Tones on text in the wrong place would be wrong as well.
  if (o.tones && state !== 'unknown' && canLearnTones(out)) {
    const done = out.tracks.map(t => {
      const b = new MelodyBook(t.flat())
      for (const f of heard.frames) if (f.tones) { const w = b.at(f.at - out.offset); if (w >= 0) b.add(w, f.tones) }
      return b.write(t)
    })
    tones = done.reduce((s, d) => s + d.found, 0)
    if (tones >= out.tracks.flat(2).length * 0.5) out = { ...out, autoMelody: true, tracks: done.map(d => d.track) }
    else tones = 0
  }
  return { song: out, state, moved, parts, tones }
}

const breathe = () => new Promise(r => setTimeout(r))

/** Hears a whole file of your own, much faster than it plays. Returns its length. */
export async function hearFile(song: Song, heard: Timeline, progress: (part: number) => void, alive: () => boolean): Promise<number> {
  if (song.source?.kind !== 'file') return 0
  const data = song.source.blob ? await song.source.blob.arrayBuffer() : await (await fetch(mediaUrl(song.id))).arrayBuffer()
  const rate = 22050, size = 2048, hop = 551
  const audio = await new OfflineAudioContext(2, 1, rate).decodeAudioData(data)
  const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left, ear = new MelodyEar(rate, size)
  for (let i = 0, n = 0; i + size < left.length; i += hop) {
    const tones = ear.hear(left.subarray(i, i + size), right.subarray(i, i + size))
    heard.add((i + size / 2) / rate, ear.sound, tones)
    if (++n % 100 === 0) { progress(i / left.length); await breathe(); if (!alive()) return 0 }
  }
  return audio.duration
}

/** Songs nobody has put in place yet, neither by hand nor by this version of the app. */
export const needsSync = (s: Song) => s.synced !== 'hand' && s.synced !== 'app' && (s.source?.kind === 'youtube' || s.source?.kind === 'file')
