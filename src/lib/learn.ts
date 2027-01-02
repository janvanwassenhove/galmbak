import { findOffset, type Timeline } from './align'
import { MelodyBook, MelodyEar } from './melody'
import { mediaUrl } from './store'
import { forgetLearnt } from './sync'
import type { Song } from './types'

export interface Learnt { song: Song; /** The app is certain where the text belongs. */ sure: boolean; /** How far the text moved. */ moved: number; tones: number }

const canLearnTones = (s: Song) => s.autoMelody !== false && (!!s.autoMelody || s.tracks.flat(2).every(n => n.pitch === null))

/** Puts the text in place and works out the tones from everything that was heard. */
export function finish(song: Song, heard: Timeline, o: { tones: boolean; offset?: number; keepOffset?: boolean }): Learnt {
  const before = o.offset ?? song.offset, fit = o.keepOffset ? null : findOffset(song.tracks[0], heard)
  const sure = o.keepOffset || !!fit?.sure, offset = fit?.sure ? fit.offset : before, moved = Math.round((offset - song.offset) * 100) / 100
  let out: Song = { ...(Math.abs(moved) > 0.25 ? forgetLearnt(song) : song), offset }
  if (sure) out = { ...out, synced: true, check: undefined }
  else out = { ...out, check: 'De app weet niet zeker waar de tekst hoort.' }
  let tones = 0
  // Tones on text in the wrong place would be wrong as well.
  if (o.tones && sure && canLearnTones(out)) {
    const done = out.tracks.map(t => {
      const b = new MelodyBook(t.flat())
      for (const f of heard.frames) if (f.tones) { const w = b.at(f.at - offset); if (w >= 0) b.add(w, f.tones) }
      return b.write(t)
    })
    tones = done.reduce((s, d) => s + d.found, 0)
    if (tones >= out.tracks.flat(2).length * 0.5) out = { ...out, autoMelody: true, tracks: done.map(d => d.track) }
    else tones = 0
  }
  return { song: out, sure, moved, tones }
}

const breathe = () => new Promise(r => setTimeout(r))

/** Hears a whole file of your own, much faster than it plays. */
export async function hearFile(song: Song, heard: Timeline, progress: (part: number) => void, alive: () => boolean): Promise<void> {
  if (song.source?.kind !== 'file') return
  const data = song.source.blob ? await song.source.blob.arrayBuffer() : await (await fetch(mediaUrl(song.id))).arrayBuffer()
  const rate = 22050, size = 2048, hop = 661
  const audio = await new OfflineAudioContext(2, 1, rate).decodeAudioData(data)
  const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left, ear = new MelodyEar(rate, size)
  for (let i = 0, n = 0; i + size < left.length; i += hop) {
    const tones = ear.hear(left.subarray(i, i + size), right.subarray(i, i + size))
    heard.add((i + size / 2) / rate, ear.voice, tones)
    if (++n % 100 === 0) { progress(i / left.length); await breathe(); if (!alive()) return }
  }
}

/** Songs nobody has put in place yet, neither by hand nor by the app. */
export const needsSync = (s: Song) => !s.synced && (s.source?.kind === 'youtube' || s.source?.kind === 'file')
