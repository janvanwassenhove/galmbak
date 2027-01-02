import { parseLrc, searchLyrics, splitVideoTitle, type LyricHit } from './lyrics'
import { Timeline } from './align'
import { albumLength, finish, hearFile } from './learn'
import { openMedia, type Media } from './media'
import { newId } from './ultrastar'
import { albumFirst, findVideos, youtubeKey, type Found } from './youtubeSearch'
import type { Song, Source } from './types'

export interface Wanted { artist: string; title: string; length: number }
export interface Match { hit: LyricHit; sure: boolean; why: string; /** Length of the album recording the text belongs to. */ textLength?: number }

const words = (s: string) => new Set(s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\b(feat|ft|featuring)\b.*$/, '').replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean))

/** Share of words two names have in common, 0 to 1. */
export function alike(a: string, b: string): number {
  const x = words(a), y = words(b)
  if (!x.size || !y.size) return 0
  const both = [...x].filter(w => y.has(w)).length
  return (2 * both) / (x.size + y.size)
}

/**
 * The best timed lyrics for a recording, or null. Sure means: the same song, and the same
 * length within three seconds, so the lines will fall where they should.
 */
export function pickLyrics(hits: LyricHit[], want: Wanted): Match | null {
  const rated = hits.filter(h => h.syncedLyrics).map(hit => {
    const title = alike(hit.trackName, want.title), artist = want.artist ? alike(hit.artistName, want.artist) : 0
    const off = want.length && hit.duration ? Math.abs(hit.duration - want.length) : 999
    return { hit, title, artist, off, score: title * 2 + artist * 2 - Math.min(off, 60) / 20 }
  }).filter(r => r.title >= 0.5 && (!want.artist || r.artist >= 0.3)).sort((a, b) => b.score - a.score)
  const best = rated[0]
  if (!best) return null
  const named = best.title >= 0.6 && best.artist >= 0.5
  const first = parseLrc(best.hit.syncedLyrics!)[0]?.[0].t, textLength = first === undefined ? undefined : albumLength(rated.map(r => r.hit), first) ?? best.hit.duration
  return {
    hit: best.hit, sure: named && best.off <= 3, textLength,
    why: !named ? 'Is dit het juiste nummer?' : best.off > 3 ? 'De tekst hoort bij een versie met een andere lengte. Loopt hij gelijk?' : '',
  }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Plays a source silently for a moment: may it play here, how long is it, what is it called? */
export async function probe(source: Source, host: HTMLElement, alive: () => boolean, id = 'preview'): Promise<{ length: number; title: string; plays: boolean }> {
  let error = '', media: Media | null = null
  const song: Song = { id, title: '', artist: '', source, offset: 0, tracks: [], addedAt: 0 }
  try {
    media = await openMedia(song, host, m => { error = m })
    media.mute(); media.play()
    let length = 0, plays = false
    for (let i = 0; i < 40 && alive() && !error && !(length && plays); i++) {
      await pause(200)
      length = media.duration() || length
      plays = media.playing() && media.time() > 0.3
    }
    if (error) throw new Error(error)
    return { length, title: media.title(), plays }
  } finally { media?.destroy() }
}

async function nameOf(videoId: string): Promise<{ title: string; author: string }> {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`)
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'De eigenaar laat deze video niet buiten YouTube afspelen.' : 'Deze video bestaat niet of is privé.')
  const j = await r.json()
  return { title: j.title ?? '', author: String(j.author_name ?? '').replace(/\s*-\s*Topic$|VEVO$|\s+Official$/i, '') }
}

export type Job = { kind: 'title'; artist: string; title: string } | { kind: 'link'; videoId: string } | { kind: 'file'; file: File; isVideo: boolean }
export type Outcome = { state: 'sure' | 'check'; song: Song; why: string } | { state: 'failed'; why: string; artist: string; title: string }

/** One line of a typed list: "3. ABBA - Waterloo" */
export function parseTitleLine(line: string): { artist: string; title: string } | null {
  const s = line.replace(/^\s*(?:[-*•]\s+|\d{1,3}[.)]\s+)/, '').trim()
  return /\p{L}|\p{N}/u.test(s) ? splitVideoTitle(s) : null
}

const quietly = async <T,>(f: () => Promise<T>): Promise<T> => {
  try { return await f() } catch {
    await pause(1500)
    return f().catch(() => { throw new Error('De tekstendienst LRCLIB antwoordt niet. Probeer het straks opnieuw.') })
  }
}

type Rated = { v: Found; m: Match | null }
/** Sure before unsure, then (if wanted) the album recording, then the closest in length. */
export const bestFirst = (r: Rated[], album: boolean): Rated[] => {
  const off = (x: Rated) => Math.abs(x.v.length - (x.m!.hit.duration ?? 0))
  return [...r].sort((a, b) => Number(b.m!.sure) - Number(a.m!.sure) || (album ? Number(b.v.album) - Number(a.v.album) : 0) || off(a) - off(b))
}

/** From a title alone: the video whose length fits the lyrics wins over the first one found. */
async function addTitle(job: { artist: string; title: string }, host: HTMLElement, alive: () => boolean): Promise<Outcome> {
  const { artist, title } = job, failed = (why: string): Outcome => ({ state: 'failed', why, artist, title })
  if (!youtubeKey()) return failed('Zoek zelf een video, of stel hierboven een zoeksleutel in.')
  const album = albumFirst(), videos = await findVideos(artist, album ? `${title} topic` : title)
  if (!videos.length) return failed('Geen video gevonden die hier mag spelen.')
  const hits = await quietly(() => searchLyrics(artist, title))
  const rated = videos.map(v => ({ v, m: pickLyrics(hits, { artist, title, length: v.length }) })).filter(r => r.m)
  if (!rated.length) return failed('Geen tekst met timing gevonden.')
  let why = ''
  for (const { v, m } of bestFirst(rated, album).slice(0, 3)) {
    if (!alive()) break
    let plays: boolean
    try { ({ plays } = await probe({ kind: 'youtube', videoId: v.videoId }, host, alive)) } catch (e) { why = (e as Error).message; continue }
    const out = toSong(heardIt(m!, plays), { kind: 'youtube', videoId: v.videoId }, artist, title)
    // Album uploads show a still picture.
    if (out.state !== 'failed' && v.album) out.song.animated = true
    return out
  }
  return failed(why)
}

/** Nothing is sure about a video that never started. */
const heardIt = (m: Match, plays: boolean): Match => plays ? m : { ...m, sure: false, why: `De video startte niet tijdens de test. ${m.why}`.trim() }

function toSong(m: Match, source: Source, artist: string, title: string): Outcome {
  const track = parseLrc(m.hit.syncedLyrics!)
  if (!track.length) return { state: 'failed', why: 'De gevonden tekst is leeg.', artist, title }
  const song: Song = { id: newId(), title: m.hit.trackName, artist: m.hit.artistName, source, offset: 0, tracks: [track], addedAt: Date.now(), textLength: m.textLength, ...(m.sure ? {} : { check: m.why }) }
  return { state: m.sure ? 'sure' : 'check', song, why: m.why }
}

/** One song from start to finish, without asking anything. */
export async function addOne(job: Job, host: HTMLElement, alive: () => boolean, onName: (s: string) => void): Promise<Outcome> {
  if (job.kind === 'title') return addTitle(job, host, alive).catch(e => ({ state: 'failed', why: (e as Error).message, artist: job.artist, title: job.title }))
  const source: Source = job.kind === 'link' ? { kind: 'youtube', videoId: job.videoId } : { kind: 'file', blob: job.file, isVideo: job.isVideo }
  let artist = '', title = ''
  try {
    if (job.kind === 'link') {
      const n = await nameOf(job.videoId);
      ({ artist, title } = splitVideoTitle(n.title))
      artist ||= n.author
    } else ({ artist, title } = splitVideoTitle(job.file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+/, '')))
    onName([artist, title].filter(Boolean).join(' – '))
    const { length, plays } = await probe(source, host, alive)
    const search = async () => {
      // "Title - Artist" exists too, and a channel is not always the artist.
      const tries: [string, string][] = artist ? [[artist, title], [title, artist], ['', title]] : [['', title]]
      let doubt: Match | null = null
      for (const [a, t] of tries) {
        const m = pickLyrics(await searchLyrics(a, t), { artist: a, title: t, length })
        if (m?.sure) return m
        doubt ??= m
      }
      return doubt
    }
    const m = await quietly(search)
    if (m && job.kind === 'file') {
      const out = toSong(heardIt(m, plays), source, artist, title)
      if (out.state !== 'failed') {
        onName(`${artist} – ${title}: luisteren…`)
        // Without this the song still works, on rhythm and with the text as it came.
        const heard = new Timeline()
        await hearFile(out.song, heard, () => {}, alive).catch(() => {})
        const learnt = finish(out.song, heard, { tones: true, length })
        if (learnt.state !== 'unknown') return { state: learnt.state === 'sure' ? 'sure' : 'check', song: learnt.song, why: learnt.song.check ?? '' }
      }
      return out
    }
    return m ? toSong(heardIt(m, plays), source, artist, title) : { state: 'failed', why: 'Geen tekst met timing gevonden.', artist, title }
  } catch (e) { return { state: 'failed', why: (e as Error).message, artist, title } }
}
