import type { Line, Track } from './types'

const VOWELS = 'aeiouyàáâäãåèéêëìíîïòóôöõùúûüýÿæœ'

/** Rough split on vowel groups. Good enough to spread a line over its syllables. */
export function syllables(word: string): string[] {
  const groups = [...word.matchAll(new RegExp(`[${VOWELS}]+`, 'gi'))]
  const parts: string[] = []
  let from = 0
  for (let i = 0; i < groups.length - 1; i++) {
    const end = groups[i].index + groups[i][0].length
    const next = groups[i + 1]
    // A lone trailing "e" is silent in English ("love"); in Dutch it usually follows two consonants.
    if (i === groups.length - 2 && next[0].toLowerCase() === 'e' && next.index + 1 === word.replace(/[^\p{L}]+$/u, '').length && next.index - end < 2) break
    const cut = next.index - end >= 2 ? end + 1 : end
    parts.push(word.slice(from, cut))
    from = cut
  }
  parts.push(word.slice(from))
  return parts.filter(Boolean)
}

function spread(text: string, start: number, room: number): Line {
  const parts = text.split(/\s+/).filter(Boolean)
    .flatMap((w, i) => syllables(w).map((s, j) => (i && !j ? ' ' : '') + s))
  const total = Math.min(Math.max(0.4, room), parts.length * 0.42 + 0.4)
  const step = total / parts.length
  return parts.map((text, i) => ({ t: start + i * step, d: step * 0.9, pitch: null, text, type: 'normal' }))
}

const STAMP = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g
export const looksLikeLrc = (s: string) => /^\s*\[\d+:\d+/m.test(s)

export function parseLrc(text: string): Track {
  const rows: { t: number; text: string }[] = []
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)]
    const words = raw.replace(STAMP, '').replace(/<[\d:.]+>/g, '').trim()
    for (const s of stamps) rows.push({ t: Number(s[1]) * 60 + Number(s[2].replace(':', '.')), text: words })
  }
  rows.sort((a, b) => a.t - b.t)
  return rows.flatMap((r, i) => {
    if (!/\p{L}/u.test(r.text)) return []
    const next = rows[i + 1]?.t ?? r.t + 6
    return [spread(r.text, r.t, (next - r.t) * 0.92)]
  })
}

/** Lyrics without any timing: a placeholder rhythm, to be tapped in afterwards. */
export function plainTrack(text: string): Track {
  let t = 5
  return text.split(/\r?\n/).map(s => s.trim()).filter(s => /\p{L}/u.test(s)).map(s => {
    const line = spread(s, t, 60)
    t = line[line.length - 1].t + 1
    return line
  })
}

export const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`

export interface LyricHit {
  id: number; trackName: string; artistName: string; albumName?: string
  duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null
}

export async function searchLyrics(artist: string, title: string): Promise<LyricHit[]> {
  const q = new URLSearchParams({ q: `${artist} ${title}`.trim() })
  const res = await fetch(`https://lrclib.net/api/search?${q}`)
  if (!res.ok) throw new Error(`LRCLIB antwoordde met ${res.status}`)
  const hits = (await res.json()) as LyricHit[]
  return hits.filter(h => h.syncedLyrics || h.plainLyrics)

}

/** "Artist - Title (Official Video)" → its two halves. */
export function splitVideoTitle(s: string): { artist: string; title: string } {
  const clean = s.replace(/[([][^)\]]*(official|video|audio|lyric|karaoke|remaster|hd|4k|clip|instrumental)[^)\]]*[)\]]/gi, '').replace(/\s+/g, ' ').trim()
  const m = clean.match(/^(.+?)\s+[-–—|]\s+(.+)$/)
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: clean }
}

/** Lyrics timed on a recording of the same length fit best; lyrics without timing come last. */
export const rankLyrics = (hits: LyricHit[], length: number): LyricHit[] => [...hits].sort((a, b) =>
  Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics) ||
  (length ? Math.abs((a.duration ?? 9999) - length) - Math.abs((b.duration ?? 9999) - length) : 0))

export function fitOf(hit: LyricHit, length: number): string {
  if (!hit.syncedLyrics) return 'zonder timing'
  if (!length || !hit.duration) return 'met timing'
  const d = Math.round(length - hit.duration)
  return Math.abs(d) <= 3 ? 'past bij je nummer' : `jouw versie is ${Math.abs(d)} s ${d > 0 ? 'langer' : 'korter'}`
}
