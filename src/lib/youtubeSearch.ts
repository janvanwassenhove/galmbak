/** YouTube's own search service. It needs a free key, kept in this browser only. */
const SLOT = 'mitysing.youtubeKey'
export const youtubeKey = () => localStorage.getItem(SLOT) ?? ''
export const setYoutubeKey = (k: string) => k.trim() ? localStorage.setItem(SLOT, k.trim()) : localStorage.removeItem(SLOT)

export interface Found { videoId: string; title: string; length: number; /** The label's own upload of the album recording. */ album: boolean }

/** "PT3M32S" → 212 */
export const isoSeconds = (s: string) => {
  const m = s.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0
}

async function call(path: string, params: Record<string, string>) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: youtubeKey() })}`)
  if (r.ok) return r.json()
  const reason: string = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason ?? ''
  throw new Error(/quota|limit/i.test(reason) ? 'YouTube laat vandaag geen zoekopdrachten meer toe. Probeer het morgen opnieuw.'
    : r.status === 400 || r.status === 403 ? 'YouTube weigert je zoeksleutel. Kijk na of hij klopt en of “YouTube Data API v3” aanstaat.' : `YouTube zoeken mislukte (${r.status}).`)
}

const SLOT2 = 'mitysing.albumFirst'
/** Rather the album recording, whose lyrics fit best, than the clip. */
export const albumFirst = () => localStorage.getItem(SLOT2) === '1'
export const setAlbumFirst = (on: boolean) => localStorage.setItem(SLOT2, on ? '1' : '0')

/** Videos that may play outside YouTube, with their length. */
export async function findVideos(artist: string, title: string): Promise<Found[]> {
  const s = await call('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '10', q: `${artist} ${title}`.trim() })
  const ids: string[] = (s.items ?? []).map((i: any) => i.id.videoId).filter(Boolean)
  if (!ids.length) return []
  const d = await call('videos', { part: 'contentDetails,snippet', id: ids.join(',') })
  const byId = new Map<string, any>((d.items ?? []).map((i: any) => [i.id, i]))
  return ids.flatMap(id => { const v = byId.get(id); return v ? [{ videoId: id, title: v.snippet.title, length: isoSeconds(v.contentDetails.duration), album: / - Topic$/.test(v.snippet.channelTitle ?? '') }] : [] })
}
