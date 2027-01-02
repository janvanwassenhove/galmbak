import type { Note, NoteType, Song, Track } from './types'

const TYPES: Record<string, NoteType> = { ':': 'normal', '*': 'golden', F: 'freestyle', R: 'rap', G: 'rap' }
const SYMBOLS: Record<NoteType, string> = { normal: ':', golden: '*', freestyle: 'F', rap: 'R' }

export const newId = () => crypto.randomUUID()

/** Accepts a full link, a short link or a bare id. */
export function youtubeId(input: string): string | null {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/)
  return m ? m[1] : null
}

/** Only for links to a list itself: a video copied out of a list is just that video. */
export const playlistId = (s: string) => s.match(/youtube\.com\/playlist\?(?:.*&)?list=([\w-]{10,})/)?.[1] ?? null

export const looksLikeUltrastar = (s: string) => /^#BPM:/im.test(s) && /^[:*FRG] *-?\d+ /m.test(s)

const num = (s: string | undefined) => Number((s ?? '0').replace(',', '.')) || 0

export interface Parsed { song: Song; audioFile?: string; videoFile?: string }

export function parseUltrastar(text: string): Parsed {
  const head: Record<string, string> = {}
  const tracks: Track[] = [[[]]]
  let track = 0
  let base = 0
  let beat = 60 / 1200
  let gap = 0
  let ready = false

  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (raw.startsWith('#')) {
      const i = raw.indexOf(':')
      if (i > 0) head[raw.slice(1, i).trim().toUpperCase()] = raw.slice(i + 1).trim()
      continue
    }
    if (!ready) {
      const bpm = num(head.BPM)
      if (bpm <= 0) { if (!raw.trim()) continue; throw new Error('Geen geldige #BPM in dit bestand.') }
      // UltraStar counts four beats per quarter note.
      beat = 60 / (bpm * 4)
      gap = num(head.GAP) / 1000
      ready = true
    }
    const p = raw.match(/^P\s*([12])/)
    if (p) { track = Number(p[1]) - 1; tracks[track] ??= [[]]; base = 0; continue }
    if (raw.startsWith('E')) break
    const lines = tracks[track]
    if (raw.startsWith('-')) {
      if (lines[lines.length - 1].length) lines.push([])
      if (/yes/i.test(head.RELATIVE ?? '')) {
        const n = raw.slice(1).trim().split(/\s+/).map(Number)
        base += n[1] ?? n[0] ?? 0
      }
      continue
    }
    const m = raw.match(/^([:*FRG])\s*(-?\d+)\s+(\d+)\s+(-?\d+)(?: (.*))?$/)
    if (!m) continue
    const type = TYPES[m[1]]
    lines[lines.length - 1].push({
      t: gap + (base + Number(m[2])) * beat,
      d: Number(m[3]) * beat,
      pitch: type === 'rap' ? null : 60 + Number(m[4]),
      text: m[5] ?? '',
      type,
    })
  }

  const clean = tracks.filter(Boolean).map(t => t.filter(l => l.length)).filter(t => t.length)
  if (!clean.length) throw new Error('Geen noten gevonden in dit bestand.')

  // USDB writes "v=ID" for a video and "a=ID" for a separate, better timed audio upload.
  const video = head.VIDEO ?? ''
  const tag = (k: string) => video.match(new RegExp(`(?:^|,)\\s*${k}=([\\w-]{11})(?![\\w-])`))?.[1]
  const audioId = tag('a') ?? youtubeId(head.AUDIOURL ?? '')
  const videoId = tag('v') ?? youtubeId(head.VIDEOURL ?? '') ?? youtubeId(video)
  const id = audioId ?? videoId
  return {
    song: {
      id: newId(),
      title: head.TITLE || 'Zonder titel',
      artist: head.ARTIST || 'Onbekend',
      source: id ? { kind: 'youtube', videoId: id } : null,
      offset: !audioId && videoId ? num(head.VIDEOGAP) : 0,
      tracks: clean,
      addedAt: Date.now(),
    },
    audioFile: head.AUDIO || head.MP3,
    videoFile: videoId ? undefined : head.VIDEO,
  }
}

export function toUltrastar(song: Song): string {
  const bpm = 600
  const beat = 60 / (bpm * 4)
  const clean = (s: string) => s.replace(/[\r\n]/g, ' ')
  const out = [`#TITLE:${clean(song.title)}`, `#ARTIST:${clean(song.artist)}`]
  if (song.source?.kind === 'youtube') out.push(`#VIDEO:v=${song.source.videoId}`)
  out.push(`#BPM:${bpm}`, '#GAP:0')
  const start = (n: Note) => Math.round((n.t + song.offset) / beat)
  song.tracks.forEach((track, i) => {
    if (song.tracks.length > 1) out.push(`P${i + 1}`)
    track.forEach((line, j) => {
      if (j) out.push(`- ${start(line[0])}`)
      for (const n of line) {
        // Without a melody, "rap" is what UltraStar calls a note scored on timing only.
        const symbol = n.pitch === null && n.type !== 'freestyle' ? 'R' : SYMBOLS[n.type]
        out.push(`${symbol} ${start(n)} ${Math.max(1, Math.round(n.d / beat))} ${Math.round(n.pitch ?? 60) - 60} ${n.text}`)
      }
    })
  })
  return out.concat('E', '').join('\n')
}

/** Old song files are Windows-1252, newer ones UTF-8. */
export function decodeText(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) }
  catch { return new TextDecoder('windows-1252').decode(buf) }
}
